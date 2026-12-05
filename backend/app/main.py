# app/main.py
from fastapi import FastAPI, HTTPException, Depends, WebSocket, WebSocketDisconnect, BackgroundTasks, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session
from pydantic import BaseModel
from typing import List, Optional
import asyncio
import hashlib
import websockets
import json
import random
import numpy as np
import pandas as pd
import math
import os
import secrets
import joblib
import heapq

from sklearn.ensemble import RandomForestRegressor
from sklearn.cluster import DBSCAN # 🔥 STRIKE 1: Import DBSCAN
from datetime import datetime, timedelta
from . import models, database, pathfinder
from .database import engine, get_db, Base
from .models import User, Shipment
from .auth import (
    get_password_hash,
    verify_password,
    create_access_token,
    get_current_user,
    require_admin,
    normalize_role,
)

# --- PRE-TRAINED ML ENGINES ---
print("🧠 Booting WharfIntel Predictive ML Engines...")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))

# Safely load the Transit model
try:
    transit_rf_model = joblib.load(os.path.join(BASE_DIR, "transit_rf_model.joblib"))
    transit_rf_model.n_jobs = None
except:
    transit_rf_model = None


def predict_transit_hours(distance_nm: float, weight_kg: float, weather_risk: float) -> float:
    """Runs transit_rf_model with explicit feature names to eliminate scikit-learn warnings."""
    if transit_rf_model is None:
        return max(1.5, float(distance_nm) / 14.2 + (float(weight_kg) / 25000.0) * 1.5 + float(weather_risk) * 8.0)
    cols = list(getattr(transit_rf_model, "feature_names_in_", ["distance_nm", "weight_kg", "weather_risk"]))
    df_in = pd.DataFrame([[float(distance_nm), float(weight_kg), float(weather_risk)]], columns=cols)
    return float(transit_rf_model.predict(df_in)[0])

# Safely load all 3 Congestion Models into a dictionary
CONGESTION_BRAINS = {}
try:
    CONGESTION_BRAINS["low"] = joblib.load(os.path.join(BASE_DIR, "low_density_rf_model.joblib"))
    CONGESTION_BRAINS["low"].n_jobs = None
    
    CONGESTION_BRAINS["medium"] = joblib.load(os.path.join(BASE_DIR, "medium_density_rf_model.joblib"))
    CONGESTION_BRAINS["medium"].n_jobs = None
    
    CONGESTION_BRAINS["high"] = joblib.load(os.path.join(BASE_DIR, "global_hub_rf_model.joblib"))
    CONGESTION_BRAINS["high"].n_jobs = None
    
    print("✅ All 3 Context-Aware Congestion Engines Loaded")
except Exception as e:
    print(f"❌ WARNING: Multi-Brain loading failed! Error: {e}")

# --- BACKEND SIMULATION CONSTANTS ---
DESTINATION_PRICING = {
    "Panabo Wharf": 500, "Davao City Port": 800,
    "Manila, Philippines": 5000, "Cebu Port": 3500,
    "Batangas Terminal": 4200, "Singapore": 20000,
    "Ho Chi Minh, Vietnam": 12000, "Bangkok, Thailand": 15000,
    "Jakarta, Indonesia": 19000, "Muara, Brunei": 11000, 
    "Yangon, Myanmar": 17000, "Dili, Timor-Leste": 6000,
    "Port Klang, Malaysia": 18000, "Sihanoukville, Cambodia": 13500,
    "Vientiane, Laos": 16000
}

# Initialize Database & apply safe idempotent column migrations
Base.metadata.create_all(bind=engine)


def _ensure_schema_columns():
    """Ensure additive columns/FKs exist on pre-existing PostgreSQL tables."""
    statements = [
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS incoterm VARCHAR DEFAULT 'CIF';",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS teu_count INTEGER DEFAULT 1;",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS vgm_status VARCHAR DEFAULT 'VERIFIED';",
        "ALTER TABLE shipments ADD COLUMN IF NOT EXISTS berth_cleared BOOLEAN DEFAULT FALSE;",
        "ALTER TABLE system_logs ADD COLUMN IF NOT EXISTS user_id INTEGER REFERENCES users(id) ON DELETE SET NULL;",
    ]
    with engine.connect() as conn:
        for stmt in statements:
            try:
                conn.execute(text(stmt))
            except Exception as exc:
                print(f"⚠️ Schema sync skipped ({stmt}): {exc}")
        conn.commit()


_ensure_schema_columns()

app = FastAPI(title="WharfIntel Command Center API")


def _assert_username_access(target_username: str, current_user: User) -> None:
    if normalize_role(getattr(current_user, "role", None), current_user.username) == "admin":
        return
    if current_user.username != target_username:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: you can only access your own account resources",
        )


def _assert_ship_access(ship: Shipment, current_user: User) -> None:
    if normalize_role(getattr(current_user, "role", None), current_user.username) == "admin":
        return
    if ship.user_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access denied: consignment belongs to another commander",
        )


def _is_pre_departure_editable(ship: Shipment) -> bool:
    """Option A: shipments are editable/cancellable only before berth clearance / sea transit."""
    if bool(getattr(ship, "berth_cleared", False)):
        return False
    if ship.status in ("Loading", "Arrived", "Failed", "Sheltered"):
        return False
    if bool(getattr(ship, "storm_event_handled", False)) or (getattr(ship, "shelter_count", 0) or 0) > 0:
        return False
    return True

# ==========================================
# 🔥 TERMINAL PRIORITY QUEUE (MIN-HEAP)
# ==========================================
TERMINAL_HEAP_QUEUE = []
ACTIVE_BERTH_SHIPMENT_ID = None
HEAP_COUNTER = 0
QUEUED_TIMESTAMPS = {}  # ship_id -> datetime.utcnow() when cargo enters yard queue
CUTOFF_TIMESTAMPS = {}  # ship_id -> datetime.utcnow() when consolidation cut-off expires
CUTOFF_SKIPPED = set()  # ship_ids whose cut-off timer was manually skipped
DISPATCH_MODE = "HEAP"  # "HEAP" (Min-Heap Priority) | "FIFO" (Manual First-In, First-Out)

def calculate_terminal_priority(shipment, wait_seconds):
    cat = getattr(shipment, "category", "") or ""
    if "Perishable" in cat:
        perishability = 95
    elif "Hazardous" in cat:
        perishability = 65
    elif "Electronic" in cat:
        perishability = 55
    else:
        perishability = 30

    wait_bonus = (max(0.0, float(wait_seconds)) / 60.0) * 0.3
    weight_val = getattr(shipment, "weight_kg", 0) or 0
    demurrage = 90 if weight_val >= 15000 else 65

    perishability_pts = round(perishability * 0.5, 1)
    wait_pts = round(wait_bonus, 2)
    demurrage_pts = round(demurrage * 0.2, 1)
    total_score = round(perishability_pts + wait_pts + demurrage_pts, 2)

    breakdown = {
        "perishability_pts": perishability_pts,
        "wait_pts": wait_pts,
        "demurrage_pts": demurrage_pts
    }
    return total_score, breakdown

import threading
HEAP_LOCK = threading.RLock()
MAX_BATCH_SLOTS = 3

def _prune_and_dedupe_heap(db: Session):
    """Idempotent guard: removes duplicate ship_ids and non-Queued entries."""
    global TERMINAL_HEAP_QUEUE
    seen_ids = set()
    cleaned = []
    for neg_score, counter, s_id in TERMINAL_HEAP_QUEUE:
        if s_id in seen_ids:
            continue
        ship = db.query(Shipment).filter(Shipment.id == s_id).first()
        if not ship or ship.status != "Queued":
            QUEUED_TIMESTAMPS.pop(s_id, None)
            CUTOFF_TIMESTAMPS.pop(s_id, None)
            CUTOFF_SKIPPED.discard(s_id)
            continue
        seen_ids.add(s_id)
        cleaned.append((neg_score, counter, s_id))
    TERMINAL_HEAP_QUEUE[:] = cleaned

def _active_berth_ships(db: Session):
    """Returns all shipments currently occupying Berth 02 ('Loading')."""
    return db.query(Shipment).filter(Shipment.status == "Loading").order_by(Shipment.id.asc()).all()

def _sync_active_berth_id(db: Session):
    """Reconciles ACTIVE_BERTH_SHIPMENT_ID against actual 'Loading' rows in DB."""
    global ACTIVE_BERTH_SHIPMENT_ID
    loading_ships = _active_berth_ships(db)
    ACTIVE_BERTH_SHIPMENT_ID = loading_ships[0].id if loading_ships else None
    return loading_ships

def refresh_terminal_heap(db: Session):
    """Refreshes starvation wait-aging scores individually without overwriting cargo scores."""
    global TERMINAL_HEAP_QUEUE
    with HEAP_LOCK:
        if not TERMINAL_HEAP_QUEUE:
            return
        _prune_and_dedupe_heap(db)
        now = datetime.utcnow()
        valid_entries = []

        for _, counter, s_id in TERMINAL_HEAP_QUEUE:
            ship = db.query(Shipment).filter(Shipment.id == s_id).first()
            if not ship or ship.status != "Queued":
                continue
            q_time = QUEUED_TIMESTAMPS.get(s_id, now)
            QUEUED_TIMESTAMPS[s_id] = q_time
            wait_seconds = max(0.0, (now - q_time).total_seconds())
            indiv_score, _ = calculate_terminal_priority(ship, wait_seconds)
            valid_entries.append((-indiv_score, counter, s_id))

        TERMINAL_HEAP_QUEUE[:] = valid_entries
        heapq.heapify(TERMINAL_HEAP_QUEUE)

def try_promote_heap_root(db: Session, background_tasks: BackgroundTasks = None, mode: Optional[str] = None):
    global ACTIVE_BERTH_SHIPMENT_ID, TERMINAL_HEAP_QUEUE, QUEUED_TIMESTAMPS, CUTOFF_TIMESTAMPS, CUTOFF_SKIPPED, DISPATCH_MODE
    with HEAP_LOCK:
        active_mode = (mode or DISPATCH_MODE or "HEAP").upper()
        loading_ships = _sync_active_berth_id(db)
        refresh_terminal_heap(db)

        if loading_ships or not TERMINAL_HEAP_QUEUE:
            return None

        now = datetime.utcnow()
        if active_mode == "FIFO":
            ordered_candidates = sorted(
                TERMINAL_HEAP_QUEUE,
                key=lambda item: (QUEUED_TIMESTAMPS.get(item[2], now), item[1], item[2])
            )
        else:
            # Break priority ties deterministically by Gate-In counter
            ordered_candidates = sorted(TERMINAL_HEAP_QUEUE, key=lambda item: (item[0], item[1]))

        # Pick the highest-priority / earliest candidate whose cohort has an expired or skipped cut-off
        root_id = None
        root_ship = None
        same_batch_entries = []
        cohort_ids = []

        for candidate_entry in ordered_candidates:
            cand_id = candidate_entry[2]
            cand_ship = db.query(Shipment).filter(Shipment.id == cand_id).first()
            if not cand_ship or cand_ship.status != "Queued":
                continue

            companions = []
            for entry in sorted(TERMINAL_HEAP_QUEUE, key=lambda item: item[1]):
                c_id = entry[2]
                if c_id == cand_id:
                    continue
                c_ship = db.query(Shipment).filter(Shipment.id == c_id).first()
                if (
                    c_ship
                    and c_ship.status == "Queued"
                    and c_ship.user_id == cand_ship.user_id
                    and c_ship.destination_country == cand_ship.destination_country
                ):
                    companions.append((entry, c_ship))

            cand_cohort_ids = [cand_id] + [c_ship.id for _, c_ship in companions[:MAX_BATCH_SLOTS - 1]]
            cand_ready = any(
                now >= CUTOFF_TIMESTAMPS.get(cid, now) or cid in CUTOFF_SKIPPED
                for cid in cand_cohort_ids
            )
            if cand_ready:
                root_id = cand_id
                root_ship = cand_ship
                same_batch_entries = companions
                cohort_ids = cand_cohort_ids
                break

        if not root_ship or not cohort_ids:
            return None

        # Promote entire cohort atomically (capped at 3 slots)
        cohort_set = set(cohort_ids)
        TERMINAL_HEAP_QUEUE[:] = [item for item in TERMINAL_HEAP_QUEUE if item[2] not in cohort_set]
        heapq.heapify(TERMINAL_HEAP_QUEUE)

        ACTIVE_BERTH_SHIPMENT_ID = root_id
        for cid in cohort_ids:
            QUEUED_TIMESTAMPS.pop(cid, None)
            CUTOFF_TIMESTAMPS.pop(cid, None)
            CUTOFF_SKIPPED.discard(cid)

        root_ship.status = "Loading"
        for _, c_ship in same_batch_entries[:MAX_BATCH_SLOTS - 1]:
            c_ship.status = "Loading"

        db.commit()
        if background_tasks is not None:
            for p_id in cohort_ids:
                background_tasks.add_task(manager.broadcast, {"event": "BERTH_GRANTED", "ship_id": f"TRK-{p_id}"})
            background_tasks.add_task(manager.broadcast, {"event": "QUEUE_UPDATED"})
        return root_id

# ==========================================
# 🔥 GLOBAL MULTIPLAYER WEBSOCKET ENGINE
# ==========================================
class ConnectionManager:
    def __init__(self):
        self.active_connections: list[WebSocket] = []

    async def connect(self, websocket: WebSocket):
        await websocket.accept()
        self.active_connections.append(websocket)

    def disconnect(self, websocket: WebSocket):
        self.active_connections.remove(websocket)

    async def broadcast(self, message: dict):
        for connection in self.active_connections:
            try:
                await connection.send_json(message)
            except Exception:
                pass

manager = ConnectionManager()

@app.websocket("/ws/simulation")
async def websocket_endpoint(websocket: WebSocket):
    await manager.connect(websocket)
    try:
        while True:
            data = await websocket.receive_text()
    except WebSocketDisconnect:
        manager.disconnect(websocket)

raw_allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").strip()
if raw_allowed_origins == "*":
    cors_origins = ["*"]
    cors_credentials = False
else:
    cors_origins = [origin.strip() for origin in raw_allowed_origins.split(",") if origin.strip()]
    cors_credentials = True

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=cors_credentials,
    allow_methods=["*"],
    allow_headers=["*"],
)

BOOSTER_PRICING = {
    "boost_speed": 15000,  # Eco-Routing Algorithm (formerly Speed)
    "boost_bribe": 25000,  # Priority Customs Clearance (formerly Bribe)
    "boost_radar": 50000   # Advanced Sonar
}

# --- AISStream Live Traffic Engine ---
LIVE_VESSELS = {}
MAX_LIVE_VESSELS = int(os.getenv("MAX_LIVE_VESSELS", "1500"))

async def fetch_ais_stream():
    api_key = os.getenv("AISSTREAM_API_KEY", "9b10e83852926e663e32eb347078171bae11e0bc").strip()
    if not api_key or api_key.lower() == "disabled":
        print("📡 AISStream telemetry disabled via AISSTREAM_API_KEY.")
        return
    bounding_box = [[[-11.0, 92.0], [21.0, 141.0]]]
    subscribe_message = {
        "APIKey": api_key,
        "BoundingBoxes": bounding_box,
        "FilterMessageTypes": ["PositionReport", "ShipStaticData"]
    }

    while True:
        try:
            async with websockets.connect("wss://stream.aisstream.io/v0/stream") as websocket:
                await websocket.send(json.dumps(subscribe_message))
                print("📡 RADAR ACTIVE: Monitoring real-world AIS traffic & static voyage data...")
                async for message_json in websocket:
                    message = json.loads(message_json)
                    msg_type = message.get("MessageType")
                    meta = message.get("MetaData", {})
                    mmsi = meta.get("MMSI")
                    if not mmsi:
                        continue

                    # 1. LIVE KINEMATICS & POSITIONAL UPDATES (Message 1, 2, 3)
                    if msg_type == "PositionReport":
                        report = message["Message"]["PositionReport"]
                        lat, lng = report.get("Latitude", 0), report.get("Longitude", 0)
                        
                        if -11.0 <= lat <= 21.0 and 92.0 <= lng <= 141.0:
                            raw_name = meta.get("ShipName")
                            sog = round(float(report.get("Sog", 0.0)), 1)
                            cog = round(float(report.get("Cog", 0.0)), 1)
                            hdg = report.get("TrueHeading", 0)
                            if hdg == 511:
                                hdg = int(cog)

                            existing = LIVE_VESSELS.get(mmsi, {})
                            if mmsi not in LIVE_VESSELS and len(LIVE_VESSELS) >= MAX_LIVE_VESSELS:
                                oldest_key = next(iter(LIVE_VESSELS))
                                LIVE_VESSELS.pop(oldest_key, None)
                            LIVE_VESSELS[mmsi] = {
                                "id": str(mmsi),
                                "mmsi": str(mmsi),
                                "name": raw_name.strip() if raw_name else existing.get("name", f"Unknown {mmsi}"),
                                "type": existing.get("type", "Cargo"),
                                "ship_type": existing.get("ship_type", "Cargo"),
                                "lat": lat,
                                "lng": lng,
                                "sog": sog,
                                "cog": cog,
                                "heading": hdg,
                                "status": "Inbound" if sog > 0.5 else "Docked",
                                "destination": existing.get("destination", "EN ROUTE"),
                                "draft": existing.get("draft", None),
                                "imo": existing.get("imo", None),
                                "callsign": existing.get("callsign", None),
                                "eta": existing.get("eta", None)
                            }

                    # 2. VOYAGE & STATIC SHIP METRICS (Message 5)
                    elif msg_type == "ShipStaticData":
                        static_data = message["Message"]["ShipStaticData"]
                        dest = static_data.get("Destination", "").strip().upper()
                        draught = round(float(static_data.get("MaximumStaticDraught", 0.0)), 1)
                        imo_num = static_data.get("ImoNumber")
                        call_sign = static_data.get("CallSign", "").strip().upper()
                        raw_eta = static_data.get("Eta", {})

                        formatted_eta = None
                        if raw_eta and raw_eta.get("Month") and raw_eta.get("Day"):
                            formatted_eta = f"2026-{str(raw_eta.get('Month')).zfill(2)}-{str(raw_eta.get('Day')).zfill(2)} {str(raw_eta.get('Hour', 0)).zfill(2)}:{str(raw_eta.get('Minute', 0)).zfill(2)} UTC"

                        if mmsi in LIVE_VESSELS:
                            if dest:
                                LIVE_VESSELS[mmsi]["destination"] = dest
                            if draught > 0:
                                LIVE_VESSELS[mmsi]["draft"] = draught
                            if imo_num:
                                LIVE_VESSELS[mmsi]["imo"] = imo_num
                            if call_sign:
                                LIVE_VESSELS[mmsi]["callsign"] = call_sign
                            if formatted_eta:
                                LIVE_VESSELS[mmsi]["eta"] = formatted_eta
        except Exception as e:
            print(f"⚠️ Radar link interrupted: {e}. Reconnecting...")
            await asyncio.sleep(5)

# --- FIND YOUR STARTUP EVENT AND UPDATE IT ---
@app.on_event("startup")
async def startup_event():
    global ACTIVE_BERTH_SHIPMENT_ID, TERMINAL_HEAP_QUEUE, HEAP_COUNTER, QUEUED_TIMESTAMPS, CUTOFF_TIMESTAMPS, CUTOFF_SKIPPED
    db = database.SessionLocal()
    try:
        loading_ship = db.query(Shipment).filter(Shipment.status == "Loading").order_by(Shipment.id.asc()).first()
        ACTIVE_BERTH_SHIPMENT_ID = loading_ship.id if loading_ship else None

        TERMINAL_HEAP_QUEUE.clear()
        QUEUED_TIMESTAMPS.clear()
        CUTOFF_TIMESTAMPS.clear()
        CUTOFF_SKIPPED.clear()
        queued_ships = db.query(Shipment).filter(Shipment.status == "Queued").order_by(Shipment.id.asc()).all()
        now = datetime.utcnow()
        with HEAP_LOCK:
            for s in queued_ships:
                if any(item[2] == s.id for item in TERMINAL_HEAP_QUEUE):
                    continue
                origin_ts = s.departure_time.replace(tzinfo=None) if getattr(s, "departure_time", None) else now
                QUEUED_TIMESTAMPS[s.id] = min(origin_ts, now)
                c_mins = 2 if "Perishable" in (s.category or "") else 5
                CUTOFF_TIMESTAMPS[s.id] = QUEUED_TIMESTAMPS[s.id] + timedelta(minutes=c_mins)
                wait_sec = max(0.0, (now - QUEUED_TIMESTAMPS[s.id]).total_seconds())
                score, _ = calculate_terminal_priority(s, wait_sec)
                HEAP_COUNTER += 1
                heapq.heappush(TERMINAL_HEAP_QUEUE, (-score, HEAP_COUNTER, s.id))
            try_promote_heap_root(db)
        print(f"⚓ TOS Heap Rehydrated: Active Berth={ACTIVE_BERTH_SHIPMENT_ID}, Queued={len(TERMINAL_HEAP_QUEUE)}")
    except Exception as e:
        print(f"⚠️ TOS Heap Rehydration warning: {e}")
    finally:
        db.close()

    asyncio.create_task(fetch_ais_stream())

# --- SCHEMAS ---
class UserAuth(BaseModel):
    username: str
    password: str

# --- Add these under your existing schemas ---
class PasswordUpdate(BaseModel):
    current_password: str
    new_password: str

class AccountDelete(BaseModel):
    password: str

# --- ADMIN SCHEMAS ---
class AdminUserCreate(BaseModel):
    username: str
    password: str
    role: str = "user"

class AdminUserUpdate(BaseModel):
    role: str

class ShipmentCreate(BaseModel):
    cargo_name: str
    weight_kg: int
    destination_country: str
    scale: str
    category: str  # 🔥 ADD THIS
    username: Optional[str] = None
    departure_time: Optional[str] = None
    incoterm: str = "CIF"
    teu_count: int = 1
    vgm_status: str = "VERIFIED"


class ShipmentUpdate(BaseModel):
    cargo_name: Optional[str] = None
    weight_kg: Optional[int] = None
    destination_country: Optional[str] = None
    scale: Optional[str] = None
    category: Optional[str] = None
    incoterm: Optional[str] = None
    teu_count: Optional[int] = None


# --- HEALTH & ROOT ENDPOINTS ---
@app.get("/")
@app.get("/health")
def health_check():
    return {
        "status": "ok",
        "service": "WharfIntel Command Center API",
        "ml_models_loaded": len(CONGESTION_BRAINS) + (1 if transit_rf_model else 0),
    }


# --- AUTH ENDPOINTS ---
@app.post("/register")
def register(user: UserAuth, db: Session = Depends(get_db)):
    if db.query(User).filter(User.username == user.username).first():
        raise HTTPException(status_code=400, detail="Commander ID already exists")
    new_user = User(username=user.username, hashed_password=get_password_hash(user.password), role="user")
    db.add(new_user)
    db.flush()

    # Permanent System Log linked via user_id FK
    new_log = models.SystemLog(
        user_id=new_user.id,
        event_type="AUTH",
        description=f"New Commander provisioned: {user.username}",
    )
    db.add(new_log)

    db.commit()
    return {"message": "Commander registered"}

@app.post("/login")
def login(user: UserAuth, db: Session = Depends(get_db)):
    db_user = db.query(User).filter(User.username == user.username).first()
    if not db_user or not verify_password(user.password, db_user.hashed_password):
        raise HTTPException(status_code=401, detail="Invalid credentials")

    user_role = normalize_role(getattr(db_user, "role", None), db_user.username)
    access_token = create_access_token(db_user.id, db_user.username, user_role)

    return {
        "message": "Login successful",
        "user": db_user.username,
        "role": user_role,
        "access_token": access_token,
        "token_type": "bearer",
    }

@app.put("/api/user/{username}/password")
def update_password(
    username: str,
    data: PasswordUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_username_access(username, current_user)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="Commander not found")
    
    # Verify the current password before allowing a change
    if not verify_password(data.current_password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect current password.")
        
    # Hash the new password and save it
    user.hashed_password = get_password_hash(data.new_password)
    db.add(models.SystemLog(
        user_id=user.id,
        event_type="AUTH",
        description=f"Security credentials updated for: {username}",
    ))
    db.commit()
    return {"message": "Security credentials updated successfully."}

@app.delete("/api/user/{username}")
def delete_account(
    username: str,
    data: AccountDelete,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_username_access(username, current_user)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="Commander not found")
        
    # Verify password before deleting
    if not verify_password(data.password, user.hashed_password):
        raise HTTPException(status_code=401, detail="Incorrect password. Deletion aborted.")
    
    # Delete associated shipments first to prevent database errors
    db.query(Shipment).filter(Shipment.user_id == user.id).delete()
    
    # Delete the user
    db.delete(user)
    
    # Permanent System Log
    new_log = models.SystemLog(event_type="SYSTEM", description=f"Commander decommissioned: {username}")
    db.add(new_log)
    
    db.commit()
    return {"message": "Commander decommissioned permanently."}

# --- SIMULATION AUTHORITATIVE API ---
@app.get("/api/user/{username}/profile")
def get_user_profile(
    username: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_username_access(username, current_user)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="Commander not found")

    # Clean up expired boosters before returning profile
    # now = datetime.utcnow()
    # valid_boosters = []
    # for b in user.active_boosters:
    #     expires = datetime.fromisoformat(b["expiresAt"])
    #     if now < expires:
    #         valid_boosters.append(b)
    now = datetime.utcnow()
    valid_boosters = []
    for b in user.active_boosters or []:
        # 🔥 Only process it if it's a new dictionary format
        if isinstance(b, dict) and "expiresAt" in b:
            expires = datetime.fromisoformat(b["expiresAt"])
            if now < expires:
                valid_boosters.append(b)
            
    if len(valid_boosters) != len(user.active_boosters):
        user.active_boosters = valid_boosters
        db.commit()

    return {
        "username": user.username,
        "money": user.money,
        "reputation": user.reputation,
        "active_boosters": user.active_boosters
    }

@app.get("/api/vessels/active")
def get_live_radar():
    # 🔥 BUMP TO 1000: Leaflet MarkerCluster can handle this smoothly.
    return list(LIVE_VESSELS.values())

# 🔥 ROUTE HARMONIZATION: Row-level access control — admins view global fleet, users view own shipments
@app.get("/api/admin/ticketing/active")
def get_all_active_exports(
    username: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_admin = normalize_role(getattr(current_user, "role", None), current_user.username) == "admin"
    query = db.query(Shipment)
    if is_admin:
        if username:
            target = db.query(User).filter(User.username == username).first()
            shipments = query.filter(Shipment.user_id == target.id).all() if target else []
        else:
            shipments = query.all()
    else:
        shipments = query.filter(Shipment.user_id == current_user.id).all()
    result = []
    for s in shipments:
        user = db.query(User).filter(User.id == s.user_id).first()
        w_kg = getattr(s, 'weight_kg', None) or 2500
        default_teu = max(1, math.ceil(w_kg / 25000))
        result.append({
            "id": s.id,
            "cargo_name": s.cargo_name,
            "weight_kg": w_kg,
            "teu_count": getattr(s, 'teu_count', None) or default_teu,
            "incoterm": getattr(s, 'incoterm', None) or "CIF",
            "vgm_status": getattr(s, 'vgm_status', None) or "VERIFIED",
            "scale": s.scale,
            "category": s.category,
            "destination_country": s.destination_country,
            "route_waypoints": s.route_waypoints,
            "departure_time": s.departure_time,
            "total_duration_ms": s.total_duration_ms,
            "status": s.status,
            "storm_event_handled": s.storm_event_handled,
            "shelter_count": s.shelter_count,
            "storm_time": s.storm_time,
            "berth_cleared": bool(getattr(s, 'berth_cleared', False)),
            "cargo_health": getattr(s, 'cargo_health', 100.0),
            "commander": user.username if user else "Unknown"
        })
    return result

@app.post("/api/ticketing/{ship_id}/gate_in")
def terminal_gate_in(
    ship_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    global HEAP_COUNTER, QUEUED_TIMESTAMPS, CUTOFF_TIMESTAMPS, CUTOFF_SKIPPED
    with HEAP_LOCK:
        ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
        if not ship:
            raise HTTPException(status_code=404, detail="Shipment not found")
        _assert_ship_access(ship, current_user)
        is_admin = normalize_role(getattr(current_user, "role", None), current_user.username) == "admin"
        if not is_admin and not _is_pre_departure_editable(ship):
            raise HTTPException(
                status_code=400,
                detail="Consignment cannot be cancelled once berthed or underway at sea.",
            )

        cutoff_minutes = 2 if "Perishable" in (ship.category or "") else 5

        if ship.status in ["Queued", "Loading", "Arrived", "Failed"]:
            rem = max(0, int((CUTOFF_TIMESTAMPS.get(ship_id, datetime.utcnow()) - datetime.utcnow()).total_seconds()))
            return {"status": ship.status, "cutoff_seconds": rem}

        ship.status = "Queued"
        db.commit()

        refresh_terminal_heap(db)
        prev_root_id = TERMINAL_HEAP_QUEUE[0][2] if TERMINAL_HEAP_QUEUE else None

        # Idempotent guard: never push duplicate ship_id into TERMINAL_HEAP_QUEUE
        if not any(item[2] == ship_id for item in TERMINAL_HEAP_QUEUE):
            now = datetime.utcnow()
            QUEUED_TIMESTAMPS[ship_id] = now
            CUTOFF_TIMESTAMPS[ship_id] = now + timedelta(minutes=cutoff_minutes)
            CUTOFF_SKIPPED.discard(ship_id)

            score, _ = calculate_terminal_priority(ship, 0.0)
            HEAP_COUNTER += 1
            heapq.heappush(TERMINAL_HEAP_QUEUE, (-score, HEAP_COUNTER, ship_id))
            refresh_terminal_heap(db)

        new_root_id = TERMINAL_HEAP_QUEUE[0][2] if TERMINAL_HEAP_QUEUE else None
        if prev_root_id is not None and new_root_id != prev_root_id:
            root_score = round(-TERMINAL_HEAP_QUEUE[0][0], 1)
            new_root_ship = db.query(Shipment).filter(Shipment.id == new_root_id).first()
            background_tasks.add_task(manager.broadcast, {
                "event": "HEAP_REORDERED",
                "promoted_ship_id": f"TRK-{new_root_id}",
                "promoted_cargo": new_root_ship.cargo_name if new_root_ship else ship.cargo_name,
                "promoted_score": root_score,
                "displaced_ship_id": f"TRK-{prev_root_id}"
            })

        background_tasks.add_task(manager.broadcast, {"event": "QUEUE_UPDATED"})
        return {"status": ship.status, "cutoff_seconds": cutoff_minutes * 60}

@app.post("/api/ticketing/{ship_id}/skip_cutoff")
def skip_terminal_cutoff(
    ship_id: int,
    background_tasks: BackgroundTasks,
    dispatch_mode: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    global ACTIVE_BERTH_SHIPMENT_ID, TERMINAL_HEAP_QUEUE, CUTOFF_TIMESTAMPS, CUTOFF_SKIPPED, QUEUED_TIMESTAMPS, DISPATCH_MODE
    with HEAP_LOCK:
        if dispatch_mode and dispatch_mode.upper() in ("HEAP", "FIFO"):
            DISPATCH_MODE = dispatch_mode.upper()

        ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
        if not ship:
            raise HTTPException(status_code=404, detail="Shipment not found")
        _assert_ship_access(ship, current_user)
        is_admin = normalize_role(getattr(current_user, "role", None), current_user.username) == "admin"
        if not is_admin and not _is_pre_departure_editable(ship):
            raise HTTPException(
                status_code=400,
                detail="Consignment cannot be cancelled once berthed or underway at sea.",
            )

        now = datetime.utcnow()
        CUTOFF_SKIPPED.add(ship_id)
        CUTOFF_TIMESTAMPS[ship_id] = now

        # Mark same-commander, same-destination cohort companions (up to MAX_BATCH_SLOTS) ready
        cohort_companions = []
        for entry in sorted(TERMINAL_HEAP_QUEUE, key=lambda item: item[1]):
            cid = entry[2]
            if cid == ship_id:
                continue
            c_ship = db.query(Shipment).filter(Shipment.id == cid).first()
            if (
                c_ship
                and c_ship.status == "Queued"
                and c_ship.user_id == ship.user_id
                and c_ship.destination_country == ship.destination_country
            ):
                cohort_companions.append(cid)
        for cid in cohort_companions[:MAX_BATCH_SLOTS - 1]:
            CUTOFF_SKIPPED.add(cid)
            CUTOFF_TIMESTAMPS[cid] = now

        promoted_id = None
        loading_ships = _sync_active_berth_id(db)

        # Co-load into active Berth 02 ONLY if same commander + destination AND current berth load < 3 slots
        if loading_ships:
            lead_berth_ship = loading_ships[0]
            free_slots = MAX_BATCH_SLOTS - len(loading_ships)
            if (
                lead_berth_ship.user_id == ship.user_id
                and lead_berth_ship.destination_country == ship.destination_country
                and free_slots > 0
                and ship.status == "Queued"
            ):
                coload_ids = [ship_id] + cohort_companions[:max(0, free_slots - 1)]
                coload_set = set(coload_ids)
                TERMINAL_HEAP_QUEUE[:] = [item for item in TERMINAL_HEAP_QUEUE if item[2] not in coload_set]
                heapq.heapify(TERMINAL_HEAP_QUEUE)
                for cid in coload_ids:
                    QUEUED_TIMESTAMPS.pop(cid, None)
                    CUTOFF_TIMESTAMPS.pop(cid, None)
                    CUTOFF_SKIPPED.discard(cid)
                    c_obj = ship if cid == ship_id else db.query(Shipment).filter(Shipment.id == cid).first()
                    if c_obj and c_obj.status == "Queued":
                        c_obj.status = "Loading"
                        background_tasks.add_task(manager.broadcast, {"event": "BERTH_GRANTED", "ship_id": f"TRK-{cid}"})
                db.commit()
                promoted_id = ship_id
        else:
            # Delegate strictly to authoritative Heap / FIFO root selection (never jump ahead of #1 ROOT)
            promoted_id = try_promote_heap_root(db, background_tasks, mode=DISPATCH_MODE)

        background_tasks.add_task(manager.broadcast, {"event": "QUEUE_UPDATED"})
        db.refresh(ship)
        return {
            "status": ship.status,
            "dispatch_mode": DISPATCH_MODE,
            "promoted_ship_id": f"TRK-{promoted_id}" if promoted_id else None
        }

@app.post("/api/ticketing/{ship_id}/release_berth")
def release_terminal_berth(
    ship_id: int,
    background_tasks: BackgroundTasks,
    dispatch_mode: Optional[str] = None,
    release_batch: bool = True,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    global ACTIVE_BERTH_SHIPMENT_ID, DISPATCH_MODE, TERMINAL_HEAP_QUEUE
    with HEAP_LOCK:
        if dispatch_mode and dispatch_mode.upper() in ("HEAP", "FIFO"):
            DISPATCH_MODE = dispatch_mode.upper()

        ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
        if ship:
            _assert_ship_access(ship, current_user)
        released_ids = []

        if ship:
            if release_batch and ship.status == "Loading":
                # Atomic batch berth release: sail all 'Loading' members of this vessel manifest together
                berth_cohort = (
                    db.query(Shipment)
                    .filter(
                        Shipment.status == "Loading",
                        Shipment.user_id == ship.user_id,
                        Shipment.destination_country == ship.destination_country
                    )
                    .all()
                )
                for member in berth_cohort:
                    member.status = "Outbound"
                    member.berth_cleared = True
                    released_ids.append(member.id)
            elif ship.status in ["Queued", "Loading"]:
                ship.status = "Outbound"
                ship.berth_cleared = True
                released_ids.append(ship.id)
            db.commit()

        released_set = set(released_ids) | {ship_id}
        TERMINAL_HEAP_QUEUE[:] = [item for item in TERMINAL_HEAP_QUEUE if item[2] not in released_set]
        heapq.heapify(TERMINAL_HEAP_QUEUE)
        for rid in released_set:
            QUEUED_TIMESTAMPS.pop(rid, None)
            CUTOFF_TIMESTAMPS.pop(rid, None)
            CUTOFF_SKIPPED.discard(rid)

        # Only promote next destination vessel when Berth 02 has zero 'Loading' shipments left
        remaining_loading = _sync_active_berth_id(db)
        if not remaining_loading:
            ACTIVE_BERTH_SHIPMENT_ID = None
            try_promote_heap_root(db, background_tasks, mode=DISPATCH_MODE)

        background_tasks.add_task(manager.broadcast, {"event": "QUEUE_UPDATED"})
        return {
            "status": "Berth Released",
            "released_ship_ids": [f"TRK-{rid}" for rid in released_ids],
            "dispatch_mode": DISPATCH_MODE
        }

@app.post("/api/ticketing/{ship_id}/yield_berth")
def yield_terminal_berth(
    ship_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    global ACTIVE_BERTH_SHIPMENT_ID, TERMINAL_HEAP_QUEUE, HEAP_COUNTER
    with HEAP_LOCK:
        ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
        if not ship:
            raise HTTPException(status_code=404, detail="Shipment not found")
        _assert_ship_access(ship, current_user)
        is_admin = normalize_role(getattr(current_user, "role", None), current_user.username) == "admin"
        if not is_admin and not _is_pre_departure_editable(ship):
            raise HTTPException(
                status_code=400,
                detail="Consignment cannot be cancelled once berthed or underway at sea.",
            )

        # Return entire active berth batch back to Queued so Berth 02 never splits a vessel destination
        berth_cohort = (
            db.query(Shipment)
            .filter(
                Shipment.status == "Loading",
                Shipment.user_id == ship.user_id,
                Shipment.destination_country == ship.destination_country
            )
            .all()
        )
        if not berth_cohort:
            berth_cohort = [ship]

        now = datetime.utcnow()
        for member in berth_cohort:
            cutoff_minutes = 2 if "Perishable" in (member.category or "") else 5
            member.status = "Queued"
            QUEUED_TIMESTAMPS[member.id] = now
            CUTOFF_TIMESTAMPS[member.id] = now + timedelta(minutes=cutoff_minutes)
            CUTOFF_SKIPPED.discard(member.id)
            if not any(item[2] == member.id for item in TERMINAL_HEAP_QUEUE):
                score, _ = calculate_terminal_priority(member, 0.0)
                HEAP_COUNTER += 1
                heapq.heappush(TERMINAL_HEAP_QUEUE, (-score, HEAP_COUNTER, member.id))

        db.commit()
        ACTIVE_BERTH_SHIPMENT_ID = None
        refresh_terminal_heap(db)
        try_promote_heap_root(db, background_tasks)

        background_tasks.add_task(manager.broadcast, {"event": "QUEUE_UPDATED"})
        return {
            "status": "Queued",
            "active_berth": f"TRK-{ACTIVE_BERTH_SHIPMENT_ID}" if ACTIVE_BERTH_SHIPMENT_ID else None
        }

@app.post("/api/ticketing/terminal_queue/tick")
def tick_terminal_queue(
    background_tasks: BackgroundTasks,
    dispatch_mode: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Explicit write endpoint for cut-off expiry promotion & aging refresh."""
    global DISPATCH_MODE
    with HEAP_LOCK:
        if dispatch_mode and dispatch_mode.upper() in ("HEAP", "FIFO"):
            DISPATCH_MODE = dispatch_mode.upper()
        promoted_id = try_promote_heap_root(db, background_tasks, mode=DISPATCH_MODE)
        return {
            "dispatch_mode": DISPATCH_MODE,
            "promoted_ship_id": f"TRK-{promoted_id}" if promoted_id else None
        }

@app.get("/api/ticketing/terminal_queue")
def get_terminal_queue(
    dispatch_mode: Optional[str] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Pure read-only snapshot of Berth 02 and the Binary Min-Heap Queue (no DB commits or broadcasts)."""
    with HEAP_LOCK:
        view_mode = (dispatch_mode or DISPATCH_MODE or "HEAP").upper()
        loading_ships = _active_berth_ships(db)

        active_berth_meta = None
        if loading_ships:
            lead = loading_ships[0]
            berth_user = db.query(User).filter(User.id == lead.user_id).first()
            active_berth_meta = {
                "ship_id": f"TRK-{lead.id}",
                "raw_id": lead.id,
                "ship_ids": [f"TRK-{s.id}" for s in loading_ships],
                "batch_count": len(loading_ships),
                "cargo_name": lead.cargo_name,
                "category": lead.category,
                "commander": berth_user.username if berth_user else "Unknown",
                "weight_kg": sum((getattr(s, "weight_kg", 2500) or 2500) for s in loading_ships),
                "destination": lead.destination_country
            }

        now = datetime.utcnow()
        raw_items = []
        grouped_by_batch = {}

        for idx, (neg_score, count, s_id) in enumerate(TERMINAL_HEAP_QUEUE):
            s_obj = db.query(Shipment).filter(Shipment.id == s_id).first()
            if not s_obj or s_obj.status != "Queued":
                continue
            u_obj = db.query(User).filter(User.id == s_obj.user_id).first()
            q_time = QUEUED_TIMESTAMPS.get(s_id, now)
            wait_seconds = max(0.0, (now - q_time).total_seconds())
            c_exp = CUTOFF_TIMESTAMPS.get(s_id, now)
            cutoff_remaining_sec = 0 if s_id in CUTOFF_SKIPPED else max(0, int((c_exp - now).total_seconds()))
            indiv_score, breakdown = calculate_terminal_priority(s_obj, wait_seconds)

            b_key = (s_obj.user_id, s_obj.destination_country)
            grouped_by_batch.setdefault(b_key, []).append((count, s_id, indiv_score))
            raw_items.append((idx, count, s_id, s_obj, u_obj, wait_seconds, cutoff_remaining_sec, indiv_score, breakdown, b_key))

        # Compute 3-slot-bounded vessel cohort sizes without overwriting individual cargo priority scores
        cohort_size = {}
        for b_key, members in grouped_by_batch.items():
            members.sort(key=lambda m: m[0])
            for chunk_start in range(0, len(members), MAX_BATCH_SLOTS):
                chunk = members[chunk_start:chunk_start + MAX_BATCH_SLOTS]
                for _, cid, _ in chunk:
                    cohort_size[cid] = len(chunk)

        heap_array = []
        berth_lead_user_id = loading_ships[0].user_id if loading_ships else None
        for idx, count, s_id, s_obj, u_obj, wait_seconds, cutoff_remaining_sec, indiv_score, breakdown, b_key in raw_items:
            berth_dest = active_berth_meta["destination"] if active_berth_meta else None
            berth_slots_used = active_berth_meta["batch_count"] if active_berth_meta else 0
            is_berth_compatible = (berth_dest is None) or (
                s_obj.user_id == berth_lead_user_id
                and s_obj.destination_country == berth_dest
                and berth_slots_used < MAX_BATCH_SLOTS
            )
            heap_array.append({
                "heap_index": idx,
                "rank": 0,
                "ship_id": f"TRK-{s_id}",
                "raw_id": s_id,
                "cargo_name": s_obj.cargo_name,
                "category": s_obj.category,
                "destination": s_obj.destination_country,
                "berth_compatible": is_berth_compatible,
                "batch_size": cohort_size.get(s_id, 1),
                "commander": u_obj.username if u_obj else "Unknown",
                "weight_kg": getattr(s_obj, "weight_kg", 2500) or 2500,
                "wait_seconds": round(wait_seconds, 1),
                "cutoff_remaining_sec": cutoff_remaining_sec,
                "score": indiv_score,
                "individual_score": indiv_score,
                "breakdown": breakdown,
                "_counter": count,
                "_queued_ts": QUEUED_TIMESTAMPS.get(s_id, now)
            })

        if view_mode == "FIFO":
            ranked_sorted = sorted(heap_array, key=lambda x: (x["_queued_ts"], x["_counter"], x["raw_id"]))
        else:
            ranked_sorted = sorted(heap_array, key=lambda x: (-x["score"], x["_counter"]))

        rank_lookup = {}
        ranked_queue = []
        for r_idx, item in enumerate(ranked_sorted):
            rank_num = r_idx + 1
            rank_lookup[item["raw_id"]] = rank_num
            clean_item = {k: v for k, v in item.items() if k not in ("_counter", "_queued_ts")}
            clean_item["rank"] = rank_num
            ranked_queue.append(clean_item)

        clean_heap_array = []
        for item in heap_array:
            clean_node = {k: v for k, v in item.items() if k not in ("_counter", "_queued_ts")}
            clean_node["rank"] = rank_lookup.get(item["raw_id"], 1)
            clean_heap_array.append(clean_node)

        return {
            "dispatch_mode": view_mode,
            "active_berth": active_berth_meta,
            "heap_array": clean_heap_array,
            "ranked_queue": ranked_queue,
            "queue": ranked_queue
        }

@app.post("/api/ticketing/create")
def initiate_export(
    ticket: ShipmentCreate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    is_admin = normalize_role(getattr(current_user, "role", None), current_user.username) == "admin"
    if is_admin and ticket.username:
        user = db.query(User).filter(User.username == ticket.username).first()
    else:
        user = current_user
    if not user:
        raise HTTPException(status_code=404, detail="Commander not found")

    active_count = (
        db.query(Shipment)
        .filter(
            Shipment.user_id == user.id,
            Shipment.status.in_(["Outbound", "Queued", "Loading", "Sheltered"])
        )
        .count()
    )
    if active_count >= MAX_BATCH_SLOTS:
        raise HTTPException(
            status_code=400,
            detail=f"ACTIVE FLEET CAP: Maximum {MAX_BATCH_SLOTS} active consignments allowed per commander."
        )
    
    start_time_str = ticket.departure_time
    departure_time = datetime.fromisoformat(start_time_str.replace('Z', '+00:00')) if start_time_str else datetime.utcnow()

    # 🌩️ LIVE MACRO-CLIMATE & DBSCAN CONGESTION TELEMETRY
    current_weather = get_weather_state(0)
    weather_risk = float(current_weather["risk_percent"])
    active_congestion_zones = get_congestion_zones()

    # 🔥 DYNAMIC COST-WEIGHTED A-STAR ORIGIN ROUTING
    origin_facility = "Panabo North Facility"  # Default for Electronics / Raw Materials
    if "Perishable" in ticket.category:
        origin_facility = "Central Cold Storage"

    astar_result = pathfinder.a_star_route_detailed(
        start_node=origin_facility,
        target_node=ticket.destination_country,
        weather_risk=weather_risk,
        congestion_zones=active_congestion_zones,
        scale=ticket.scale
    )
    smart_route = astar_result["waypoints"]
    base_distance = float(astar_result["distance_nm"])

    # Feed real A* summed nautical miles + live telemetry into Random Forest: [distance_nm, weight_kg, weather_risk]
    predicted_hours = predict_transit_hours(base_distance, float(ticket.weight_kg), weather_risk)

    # Scale simulation duration cleanly
    total_duration = float(predicted_hours * 60 * 60 * 500)
    generated_storm_time = None
    
    # Roll the dice against the live weather risk!
    # If risk is 0.85 (Cyclone), they have an 85% chance of hitting a storm.
    if random.random() < weather_risk:
        # Force deep-ocean weather hazard strictly between 40% and 70% of voyage progress
        impact_offset_percent = random.uniform(0.40, 0.70)
        offset_seconds = (total_duration / 1000) * impact_offset_percent
        generated_storm_time = departure_time + timedelta(seconds=offset_seconds)
        print(f"🌩️ DISASTER LOCKED ({impact_offset_percent*100:.0f}%): Vessel {ticket.cargo_name} will encounter severe weather.")
    else:
        print(f"☀️ CLEAR SKIES: Vessel {ticket.cargo_name} bypassed the anomaly.")
    
    # Enforce VGM 25-Ton (25,000 kg) per TEU crane safety rule at API level
    safe_teu = max(1, ticket.teu_count)
    if (ticket.weight_kg / safe_teu) > 25000:
        raise HTTPException(
            status_code=400,
            detail="VGM OVERLOAD: Exceeds 25,000 kg (25 Tons) crane safety limit per container"
        )

    shipment_kwargs = {
        "user_id": user.id,
        "cargo_name": ticket.cargo_name,
        "weight_kg": ticket.weight_kg,
        "destination_country": ticket.destination_country,
        "scale": ticket.scale,
        "category": ticket.category,
        "route_waypoints": smart_route,
        "departure_time": departure_time,
        "total_duration_ms": total_duration,
        "storm_time": generated_storm_time,
        "shelter_count": 0,
        "status": "Outbound"
    }

    # Safely attach Module 1 attributes if columns exist on the SQLAlchemy model
    for optional_col, val in [
        ("incoterm", ticket.incoterm),
        ("teu_count", safe_teu),
        ("vgm_status", ticket.vgm_status)
    ]:
        if hasattr(Shipment, optional_col):
            shipment_kwargs[optional_col] = val

    new_shipment = Shipment(**shipment_kwargs)
    
    db.add(new_shipment)
    db.add(models.SystemLog(
        user_id=user.id,
        event_type="DISPATCH",
        description=(
            f"Cmdr {user.username} booked {ticket.cargo_name} to {ticket.destination_country} "
            f"[{ticket.incoterm} | {safe_teu} TEU | VGM: {ticket.vgm_status}]"
        )
    ))
    db.commit()
    db.refresh(new_shipment)

    # 🔥 BROADCAST TO EVERYONE ON THE NETWORK
    background_tasks.add_task(manager.broadcast, {
        "event": "SYNC_MAP",
        "commander": user.username,
        "action": f"deployed a new vessel ({ticket.incoterm}, {safe_teu} TEU) to {ticket.destination_country}"
    })
    return {
        "status": "success",
        "shipment_id": new_shipment.id,
        "storm_time": generated_storm_time,
        "incoterm": getattr(new_shipment, "incoterm", ticket.incoterm),
        "teu_count": getattr(new_shipment, "teu_count", safe_teu),
        "vgm_status": getattr(new_shipment, "vgm_status", ticket.vgm_status),
        "astar_telemetry": {
            "distance_nm": astar_result["distance_nm"],
            "predicted_eta_hours": round(predicted_hours, 2),
            "corridor_reason": astar_result["corridor_reason"],
            "alternate_waypoints": astar_result["alternate_waypoints"]
        }
    }

@app.put("/api/ticketing/{ship_id}")
def update_shipment(
    ship_id: int,
    data: ShipmentUpdate,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update consignment manifest fields (Full CRUD Update operation)."""
    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship:
        raise HTTPException(status_code=404, detail="Shipment not found")
    _assert_ship_access(ship, current_user)

    if not _is_pre_departure_editable(ship):
        raise HTTPException(
            status_code=400,
            detail="Consignment is locked in transit once berth clearance / ocean departure begins.",
        )

    next_weight = data.weight_kg if data.weight_kg is not None else (ship.weight_kg or 5000)
    next_teu = max(1, data.teu_count if data.teu_count is not None else (getattr(ship, "teu_count", 1) or 1))
    if (next_weight / next_teu) > 25000:
        raise HTTPException(
            status_code=400,
            detail="VGM OVERLOAD: Exceeds 25,000 kg (25 Tons) crane safety limit per container",
        )

    route_dirty = False
    if data.cargo_name is not None and data.cargo_name.strip():
        ship.cargo_name = data.cargo_name.strip()
    if data.weight_kg is not None:
        ship.weight_kg = next_weight
    if data.teu_count is not None:
        ship.teu_count = next_teu
    if data.incoterm is not None and data.incoterm.strip():
        ship.incoterm = data.incoterm.strip()
    if data.category is not None and data.category != ship.category:
        ship.category = data.category
        route_dirty = True
    if data.scale is not None and data.scale != ship.scale:
        ship.scale = data.scale
        route_dirty = True
    if data.destination_country is not None and data.destination_country != ship.destination_country:
        ship.destination_country = data.destination_country
        route_dirty = True

    if route_dirty:
        current_weather = get_weather_state(0)
        weather_risk = float(current_weather["risk_percent"])
        active_congestion_zones = get_congestion_zones()
        origin_facility = "Central Cold Storage" if "Perishable" in (ship.category or "") else "Panabo North Facility"
        astar_result = pathfinder.a_star_route_detailed(
            start_node=origin_facility,
            target_node=ship.destination_country,
            weather_risk=weather_risk,
            congestion_zones=active_congestion_zones,
            scale=ship.scale,
        )
        ship.route_waypoints = astar_result["waypoints"]
        ship.departure_time = datetime.utcnow()
        predicted_hours = predict_transit_hours(float(astar_result["distance_nm"]), float(ship.weight_kg), weather_risk)
        ship.total_duration_ms = float(predicted_hours * 60 * 60 * 500)

    db.add(models.SystemLog(
        user_id=current_user.id,
        event_type="DISPATCH",
        description=f"TRK-{ship.id} manifest updated by {current_user.username} ({ship.cargo_name} -> {ship.destination_country})",
    ))
    db.commit()
    db.refresh(ship)

    background_tasks.add_task(manager.broadcast, {
        "event": "SYNC_MAP",
        "commander": current_user.username,
        "action": f"updated manifest for TRK-{ship.id}",
    })
    return {
        "status": "updated",
        "shipment_id": ship.id,
        "cargo_name": ship.cargo_name,
        "weight_kg": ship.weight_kg,
        "teu_count": ship.teu_count,
        "incoterm": ship.incoterm,
        "destination_country": ship.destination_country,
        "scale": ship.scale,
        "category": ship.category,
    }


@app.delete("/api/ticketing/{ship_id}")
def delete_shipment(
    ship_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Cancel and delete a consignment (Full CRUD Delete operation)."""
    global ACTIVE_BERTH_SHIPMENT_ID, TERMINAL_HEAP_QUEUE
    with HEAP_LOCK:
        ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
        if not ship:
            raise HTTPException(status_code=404, detail="Shipment not found")
        _assert_ship_access(ship, current_user)
        is_admin = normalize_role(getattr(current_user, "role", None), current_user.username) == "admin"
        if not is_admin and not _is_pre_departure_editable(ship):
            raise HTTPException(
                status_code=400,
                detail="Consignment cannot be cancelled once berthed or underway at sea.",
            )

        cargo_label = ship.cargo_name
        TERMINAL_HEAP_QUEUE[:] = [item for item in TERMINAL_HEAP_QUEUE if item[2] != ship_id]
        heapq.heapify(TERMINAL_HEAP_QUEUE)
        QUEUED_TIMESTAMPS.pop(ship_id, None)
        CUTOFF_TIMESTAMPS.pop(ship_id, None)
        CUTOFF_SKIPPED.discard(ship_id)

        db.delete(ship)
        db.add(models.SystemLog(
            user_id=current_user.id,
            event_type="DISPATCH",
            description=f"TRK-{ship_id} ({cargo_label}) cancelled/deleted by {current_user.username}",
        ))
        db.commit()

        remaining_loading = _sync_active_berth_id(db)
        if not remaining_loading:
            ACTIVE_BERTH_SHIPMENT_ID = None
            try_promote_heap_root(db, background_tasks, mode=DISPATCH_MODE)

    background_tasks.add_task(manager.broadcast, {"event": "QUEUE_UPDATED"})
    background_tasks.add_task(manager.broadcast, {
        "event": "SYNC_MAP",
        "commander": current_user.username,
        "action": f"cancelled consignment TRK-{ship_id}",
    })
    return {"status": "deleted", "shipment_id": ship_id}


@app.post("/api/ticketing/{ship_id}/divert_safe_port")
def divert_to_nearest_safe_port(
    ship_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mid-voyage multi-target A* diversion to the lowest-cost reachable Safe Harbor."""
    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship:
        raise HTTPException(status_code=404, detail="Shipment not found")
    _assert_ship_access(ship, current_user)

    lat = float(data.get("lat", 7.284))
    lng = float(data.get("lng", 125.681))
    current_weather = get_weather_state(0)
    weather_risk = float(current_weather["risk_percent"])
    active_zones = get_congestion_zones()

    diversion = pathfinder.find_nearest_safe_haven(
        (lat, lng),
        weather_risk=weather_risk,
        congestion_zones=active_zones,
        exclude_port=ship.destination_country
    )
    if not diversion:
        raise HTTPException(status_code=400, detail="No safe haven corridor reachable")

    divert_nm = float(diversion["distance_nm"])
    features = np.array([[divert_nm, float(ship.weight_kg or 5000), weather_risk]])
    if transit_rf_model is None:
        divert_hours = max(1.5, divert_nm / 14.2 + weather_risk * 4.0)
    else:
        divert_hours = float(transit_rf_model.predict(features)[0])

    ship.destination_country = diversion["safe_port"]
    ship.route_waypoints = diversion["waypoints"]
    ship.departure_time = datetime.utcnow()
    ship.total_duration_ms = float(divert_hours * 60 * 60 * 500)
    ship.status = "Outbound"
    ship.storm_event_handled = True
    ship.storm_time = None

    db.add(models.SystemLog(
        event_type="DISPATCH",
        description=f"A* Safe-Haven Diversion: TRK-{ship.id} diverted to {diversion['safe_port']} ({divert_nm} NM)"
    ))
    db.commit()

    return {
        "status": "diverted",
        "safe_port": diversion["safe_port"],
        "distance_nm": divert_nm,
        "predicted_eta_hours": round(divert_hours, 2),
        "waypoints": diversion["waypoints"]
    }


@app.post("/api/ticketing/{ship_id}/tactical_decision")
def execute_tactical_decision(
    ship_id: int,
    data: dict,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """
    Unified 2D/3D Hazard Decision Engine:
    - PUSH: Deterministic RF weather speed-loss (+6h in DETERIORATING; vessel loss in CYCLONE IMMINENT)
    - REROUTE: Zero-teleport sheltered A* bypass spliced at exact [lat, lng] keeping destination
    - SAFE_PORT: Multi-target A* diversion to nearest Safe Harbor (used by both 2D macro storm & 3D log damage)
    - GROUNDING: Immediate vessel failure from 3D reef/rock hull breach
    """
    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship:
        raise HTTPException(status_code=404, detail="Shipment not found")
    _assert_ship_access(ship, current_user)

    action = str(data.get("action", "PUSH")).upper()
    lat = float(data.get("lat", 7.284))
    lng = float(data.get("lng", 125.681))
    current_coord = [lat, lng]
    progress = max(0.0, min(0.99, float(data.get("progress", 0.45))))

    current_weather = get_weather_state(0)
    weather_state = str(data.get("weather_state") or current_weather["state"]).upper()
    weather_risk = float(current_weather["risk_percent"])
    active_zones = get_congestion_zones()

    existing_wps = ship.route_waypoints if isinstance(ship.route_waypoints, list) else json.loads(ship.route_waypoints or "[]")
    split_idx = max(1, min(len(existing_wps) - 1, int(progress * max(len(existing_wps) - 1, 1))))
    traveled_prefix = existing_wps[:split_idx] + [current_coord]
    abandoned_suffix = [current_coord] + existing_wps[split_idx:]

    if action == "GROUNDING":
        ship.status = "Failed"
        ship.storm_event_handled = True
        ship.storm_time = None
        db.add(models.SystemLog(
            event_type="INCIDENT",
            description=f"CRITICAL GROUNDING: TRK-{ship.id} suffered hull breach in 3D navigation sector."
        ))
        db.commit()
        background_tasks.add_task(manager.broadcast, {"event": "SYNC_MAP", "commander": "SYSTEM", "action": f"TRK-{ship.id} grounded"})
        return {
            "status": "Failed",
            "reason": "CRITICAL HULL BREACH — VESSEL GROUNDED",
            "waypoints": existing_wps,
            "abandoned_waypoints": []
        }

    if action == "PUSH":
        if weather_state == "CYCLONE IMMINENT":
            ship.status = "Failed"
            ship.storm_event_handled = True
            ship.storm_time = None
            db.add(models.SystemLog(
                event_type="INCIDENT",
                description=f"CYCLONE LOSS: TRK-{ship.id} pushed into CYCLONE IMMINENT without shelter."
            ))
            db.commit()
            return {
                "status": "Failed",
                "reason": "CYCLONE IMMINENT — Feeder vessel lost in extreme Beaufort 12 seas.",
                "waypoints": existing_wps,
                "abandoned_waypoints": []
            }

        # Deterministic Random Forest +6h speed-loss delay for moderate/deteriorating squall
        delay_hours = 6.0 if weather_state == "DETERIORATING" else 2.0
        delay_sim_ms = delay_hours * 60.0 * 60.0 * 500.0
        ship.total_duration_ms = float(ship.total_duration_ms) + delay_sim_ms
        ship.status = "Outbound"
        ship.berth_cleared = True
        ship.storm_event_handled = True
        ship.storm_time = None
        db.add(models.SystemLog(
            event_type="DISPATCH",
            description=f"RF WEATHER PUSH: TRK-{ship.id} transited {weather_state} squall (+{delay_hours:.0f}h speed-loss delay)."
        ))
        db.commit()
        return {
            "status": "Outbound",
            "delay_hours": delay_hours,
            "total_duration_ms": ship.total_duration_ms,
            "waypoints": existing_wps,
            "abandoned_waypoints": []
        }

    if action == "REROUTE":
        sea_nodes = [
            k for k in pathfinder.REROUTE_GRAPH.keys()
            if k not in ("Panabo North Facility", "Central Cold Storage", "Road_Curve_2", "Export Processing Zone")
        ]
        dest_coord = pathfinder.WAYPOINTS.get(ship.destination_country)
        avoid = []
        if split_idx < len(existing_wps):
            next_node, _ = pathfinder.find_nearest_waypoint_node(existing_wps[split_idx], sea_nodes)
            if next_node and next_node != ship.destination_country:
                avoid.append(next_node)

        nearest_node, _ = pathfinder.find_nearest_waypoint_node(
            current_coord,
            sea_nodes,
            target_coord=dest_coord,
            exclude_nodes=avoid
        )
        if not nearest_node:
            nearest_node, _ = pathfinder.find_nearest_waypoint_node(current_coord, sea_nodes, target_coord=dest_coord)

        bypass = pathfinder.a_star_route_detailed(
            start_node=nearest_node or "WP_SARANGANI",
            target_node=ship.destination_country,
            weather_risk=max(weather_risk, 0.45),
            congestion_zones=active_zones,
            avoid_nodes=avoid,
            use_reroute_graph=True
        )
        new_leg = [list(pt) for pt in bypass["waypoints"]]
        # Anchor active route directly at vessel's exact frozen [lat, lng] to guarantee zero teleportation
        active_reroute_waypoints = [current_coord] + new_leg
        remaining_nm = pathfinder.compute_path_distance_nm(active_reroute_waypoints)
        rem_hours = predict_transit_hours(max(50.0, remaining_nm), float(ship.weight_kg or 5000), weather_risk)
        rem_sim_ms = max(rem_hours * 60.0 * 60.0 * 500.0, 30000.0)

        ship.route_waypoints = active_reroute_waypoints
        ship.departure_time = datetime.utcnow()
        ship.total_duration_ms = rem_sim_ms
        ship.status = "Outbound"
        ship.berth_cleared = True
        ship.storm_event_handled = True
        ship.storm_time = None

        db.add(models.SystemLog(
            event_type="DISPATCH",
            description=f"A* SHELTERED REROUTE: TRK-{ship.id} spliced bypass to {ship.destination_country} ({remaining_nm} NM remaining)."
        ))
        db.commit()
        return {
            "status": "Outbound",
            "reset_offset": True,
            "distance_nm": remaining_nm,
            "predicted_eta_hours": round(rem_hours, 2),
            "total_duration_ms": ship.total_duration_ms,
            "waypoints": active_reroute_waypoints,
            "abandoned_waypoints": abandoned_suffix
        }

    if action == "SAFE_PORT":
        diversion = pathfinder.find_nearest_safe_haven(
            (lat, lng),
            weather_risk=max(weather_risk, 0.45),
            congestion_zones=active_zones,
            exclude_port=ship.destination_country
        )
        if not diversion:
            raise HTTPException(status_code=400, detail="No safe haven corridor reachable")

        divert_nm = float(diversion["distance_nm"])
        divert_hours = predict_transit_hours(max(20.0, divert_nm), float(ship.weight_kg or 5000), weather_risk)
        rem_sim_ms = max(divert_hours * 60.0 * 60.0 * 500.0, 25000.0)

        # Anchor diversion route directly at vessel's exact frozen [lat, lng] so progress=0 starts right here
        active_divert_waypoints = [list(pt) for pt in diversion["waypoints"]]

        ship.destination_country = diversion["safe_port"]
        ship.route_waypoints = active_divert_waypoints
        ship.departure_time = datetime.utcnow()
        ship.total_duration_ms = rem_sim_ms
        ship.status = "Outbound"
        ship.berth_cleared = True
        ship.storm_event_handled = True
        ship.storm_time = None

        db.add(models.SystemLog(
            event_type="DISPATCH",
            description=f"A* SAFE PORT DIVERSION: TRK-{ship.id} diverted to {diversion['safe_port']} ({divert_nm} NM)."
        ))
        db.commit()
        return {
            "status": "Outbound",
            "reset_offset": True,
            "safe_port": diversion["safe_port"],
            "distance_nm": divert_nm,
            "predicted_eta_hours": round(divert_hours, 2),
            "total_duration_ms": ship.total_duration_ms,
            "waypoints": active_divert_waypoints,
            "abandoned_waypoints": abandoned_suffix
        }

    raise HTTPException(status_code=400, detail=f"Unsupported tactical action: {action}")


# Inside main.py
@app.post("/api/ticketing/{ship_id}/resolve_event")
def resolve_ship_event(
    ship_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship: 
        raise HTTPException(status_code=404, detail="Ship not found")
    _assert_ship_access(ship, current_user)

    user = db.query(User).filter(User.id == ship.user_id).first() or current_user
    choice = data.get("choice")
    
    current_idx = data.get("current_index", 0)
    safe_idx = max(0, min(current_idx, len(ship.route_waypoints) - 1))
    current_coord = ship.route_waypoints[safe_idx]
    
    # 🔥 INJECT HEALTH PENALTY DATA FROM FRONTEND
    health_penalty = data.get("health_penalty", 0)
    
    # Safety fallback just in case DB hasn't migrated yet
    if not hasattr(ship, 'cargo_health') or ship.cargo_health is None:
        ship.cargo_health = 100.0
        
    ship.cargo_health -= health_penalty
    
    # 💀 INSTANT FAIL STATE: Cargo destroyed
    if ship.cargo_health <= 0:
        ship.cargo_health = 0
        ship.status = "Failed"
        user.reputation -= 15
        db.commit()
        return {"status": ship.status, "reputation": user.reputation}

    # 🔥 ELITE KNOWLEDGE: The Safe Haven Mapping Doctrine
    SAFE_HAVENS = {
        "WP_SULU_SEA_MAIN": "WP_SARANGANI",
        "WP_SOUTH_CHINA_SEA_MAIN": "WP_SULU_SEA_MAIN",
        "WP_CELEBES_SEA": "WP_SARANGANI",
        "WP_SULU_SEA_SOUTH": "WP_CELEBES_SEA",
        "WP_SOUTH_CHINA_SEA_SOUTH": "WP_SULU_SEA_SOUTH",
        "WP_NATUNA_SEA": "WP_SOUTH_CHINA_SEA_MAIN",
        "WP_MAKASSAR_STRAIT": "WP_SARANGANI",
        "WP_JAVA_SEA": "WP_MAKASSAR_STRAIT",
        "WP_MALACCA": "WP_NATUNA_SEA",
        "WP_PHILIPPINE_SEA": "DAVAO_PORT",
        "WP_DAVAO_GULF_SOUTH": "WP_DAVAO_GULF_NORTH",
        "WP_SARANGANI": "WP_DAVAO_GULF_SOUTH",
        "WP_THAILAND_ROUTE_1": "WP_SOUTH_CHINA_SEA_MAIN",
        "WP_THAILAND_ROUTE_2": "WP_THAILAND_ROUTE_1",
        "WP_JAKARTA_ROUTE_1": "WP_SARANGANI",
        "WP_JAKARTA_ROUTE_2": "WP_MAKASSAR_STRAIT",
        "WP_BRUNEI_ROUTE_1": "WP_SARANGANI",
        "WP_BRUNEI_ROUTE_2": "WP_BRUNEI_ROUTE_1",
        "WP_BRUNEI_ROUTE_3": "WP_BRUNEI_ROUTE_2",
        "WP_BRUNEI_ROUTE_4": "WP_BRUNEI_ROUTE_3",
        "WP_DILI_ROUTE_1": "WP_SARANGANI",
        "WP_DILI_ROUTE_2": "WP_DILI_ROUTE_1",
        "WP_MYANMAR_ROUTE_1": "WP_NATUNA_SEA",
        "WP_MYANMAR_ROUTE_2": "WP_MYANMAR_ROUTE_1",
        "WP_MYANMAR_ROUTE_3": "WP_MALACCA",
        "WP_DAVAO_GULF_NORTH": "DAVAO_PORT",
        "DAVAO_PORT": "Export Processing Zone",
    }
    
    if choice == 'RETREAT':
        ship.shelter_count += 1
        if ship.shelter_count >= 2:
            ship.status = "Failed"
            user.reputation -= 10
        else:
            ship.status = "Sheltered" 
            
            # 1. Identify closest node
            nearest_node = None
            min_dist = float('inf')
            for node_name, coords in pathfinder.WAYPOINTS.items():
                dist = pathfinder.haversine(current_coord, coords)
                if dist < min_dist:
                    min_dist = dist
                    nearest_node = node_name
            
            # 2. Look up the Safe Haven
            fallback_node = SAFE_HAVENS.get(nearest_node)
            
            # 3. Find exact coordinate
            if fallback_node and fallback_node in pathfinder.WAYPOINTS:
                safe_coord = pathfinder.WAYPOINTS[fallback_node]
            else:
                retreat_idx = max(0, safe_idx - 1)
                safe_coord = ship.route_waypoints[retreat_idx]

            updated_waypoints = list(ship.route_waypoints)
            updated_waypoints[safe_idx] = safe_coord
            if safe_idx + 1 < len(updated_waypoints):
                updated_waypoints[safe_idx + 1] = safe_coord
                
            for i in range(safe_idx + 2, len(updated_waypoints)):
                updated_waypoints[i] = safe_coord
                
            ship.route_waypoints = updated_waypoints

    elif choice == 'PUSH':
        # 🔥 THE LEARNING ENGINE FIX: No more random chance! Uses quiz result.
        success = data.get("is_success", False) 
        
        if success:
            user.reputation += 10
        else:
            user.reputation -= 10
            ship.shelter_count += 1
            if ship.shelter_count >= 2:
                ship.status = "Failed"
            else:
                ship.status = "Sheltered"
                
                fallback_idx = max(0, safe_idx - 1)
                safe_coord = ship.route_waypoints[fallback_idx]
                
                updated_waypoints = list(ship.route_waypoints)
                updated_waypoints[safe_idx] = safe_coord
                if safe_idx + 1 < len(updated_waypoints):
                    updated_waypoints[safe_idx + 1] = safe_coord
                for i in range(safe_idx + 2, len(updated_waypoints)):
                    updated_waypoints[i] = safe_coord
                    
                ship.route_waypoints = updated_waypoints
            
    user.reputation = max(0, user.reputation) # Removed the 100-point ceiling!
    ship.storm_event_handled = True
    
    db.commit()
    return {"status": ship.status, "reputation": user.reputation}

# Inside main.py
@app.post("/api/ticketing/{ship_id}/relaunch")
def relaunch_shipment(
    ship_id: int,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship:
        raise HTTPException(status_code=404, detail="Shipment not found")
    _assert_ship_access(ship, current_user)
    user = db.query(User).filter(User.id == ship.user_id).first() or current_user
    
    choice = data.get("choice") 
    current_idx = data.get("current_index", 0)
    
    safe_idx = max(0, min(current_idx, len(ship.route_waypoints) - 1))
    current_coord = ship.route_waypoints[safe_idx]

    # 🔥 APPLY HEALTH DAMAGE FROM WAIT/REROUTE ACTIONS
    health_penalty = data.get("health_penalty", 0)
    if not hasattr(ship, 'cargo_health') or ship.cargo_health is None:
        ship.cargo_health = 100.0
        
    ship.cargo_health -= health_penalty
    
    # 💀 INSTANT FAIL STATE: Cargo destroyed
    if ship.cargo_health <= 0:
        ship.cargo_health = 0
        ship.status = "Failed"
        db.commit()
        return {"status": ship.status, "reputation": user.reputation}

    nearest_node = None
    min_dist = float('inf')
    for node_name, coords in pathfinder.WAYPOINTS.items():
        dist = pathfinder.haversine(current_coord, coords)
        if dist < min_dist:
            min_dist = dist
            nearest_node = node_name

    if choice == 'REROUTE':
        # 🔥 THE LEARNING ENGINE FIX: Check if they passed the route quiz
        success = data.get("is_success", False)
        
        if success:
            if nearest_node:
                avoid_nodes = []
                if safe_idx + 1 < len(ship.route_waypoints):
                    next_coord = ship.route_waypoints[safe_idx + 1]
                    for n_name, n_coords in pathfinder.WAYPOINTS.items():
                        if pathfinder.haversine(next_coord, n_coords) < 0.01:
                            avoid_nodes.append(n_name)
                            break 
                
                new_route = pathfinder.a_star_route(nearest_node, ship.destination_country, avoid_nodes, use_reroute_graph=True)
                
                ship.route_waypoints = ship.route_waypoints[:safe_idx] + [current_coord] + new_route
                ship.total_duration_ms += 86400000.0 # +1 Day delay
        else:
            # 🔥 FAILED REROUTE: Forced to Wait It Out as penalty
            if nearest_node:
                resumed_route = pathfinder.a_star_route(nearest_node, ship.destination_country, use_reroute_graph=False)
                ship.route_waypoints = ship.route_waypoints[:safe_idx] + [current_coord] + resumed_route
                
            ship.total_duration_ms += 172800000.0 # +2 Days delay penalty
            
    elif choice == 'WAIT':
        if nearest_node:
            resumed_route = pathfinder.a_star_route(nearest_node, ship.destination_country, use_reroute_graph=False)
            ship.route_waypoints = ship.route_waypoints[:safe_idx] + [current_coord] + resumed_route
            
        ship.total_duration_ms += 172800000.0 # +2 Days delay

    ship.status = "Outbound"
    ship.storm_event_handled = True 
    ship.storm_time = None 
    
    db.commit()
    return {"status": ship.status, "reputation": user.reputation}

@app.post("/api/ticketing/{ship_id}/arrive")
def resolve_arrival(
    ship_id: int,
    data: dict,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship:
        raise HTTPException(status_code=404, detail="Shipment not found")
    _assert_ship_access(ship, current_user)
    user = db.query(User).filter(User.id == ship.user_id).first() or current_user
    
    if ship.status == "Arrived":
        return {"message": "Already processed"}
        
    # 🔥 DYNAMIC REPUTATION REWARD: Scales with Cargo Health
    health = getattr(ship, 'cargo_health', 100.0)
    if health >= 100:
        rep_gain = 10
    elif health >= 90:
        rep_gain = 8
    elif health >= 70:
        rep_gain = 5
    elif health >= 50:
        rep_gain = 2
    else:
        rep_gain = 1 # Barely survived, but still delivered
        
    user.reputation += rep_gain
    ship.status = "Arrived"
    
    db.commit()
    return {"status": "Arrived", "reputation": user.reputation}

@app.post("/api/user/{username}/activate_booster")
def activate_booster(
    username: str,
    data: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    _assert_username_access(username, current_user)
    user = db.query(User).filter(User.username == username).first()
    if not user:
        raise HTTPException(status_code=404, detail="Commander not found")

    item_id = data.get("item_id")
    expires_at = (datetime.utcnow() + timedelta(hours=1)).isoformat()
    new_booster = {"id": item_id, "expiresAt": expires_at}
    
    current_boosters = list(user.active_boosters or [])
    current_boosters.append(new_booster)
    user.active_boosters = current_boosters
    db.commit()
    
    return {"status": "activated", "active_boosters": user.active_boosters}

from datetime import datetime

# ==========================================
# 🌩️ MACRO-CLIMATE ENGINE (STOCHASTIC + ADMIN)
# ==========================================
import time

# 🔥 GLOBALS FOR OVERRIDE, EXPIRATION, AND SYNC EPOCH
ADMIN_WEATHER_OVERRIDE = None
ADMIN_OVERRIDE_EXPIRY = None
LAST_AUTO_RESTART_TIME = datetime.utcnow() # 🔥 NEW: Tracks when Auto was clicked

def get_weather_state(offset_minutes=0):
    global ADMIN_WEATHER_OVERRIDE, ADMIN_OVERRIDE_EXPIRY, LAST_AUTO_RESTART_TIME
    target_time = datetime.utcnow() + timedelta(minutes=offset_minutes)
    
    # 1. ADMIN OVERRIDE CHECK (God Mode)
    if ADMIN_WEATHER_OVERRIDE and ADMIN_OVERRIDE_EXPIRY:
        if target_time < ADMIN_OVERRIDE_EXPIRY:
            if ADMIN_WEATHER_OVERRIDE == "NOMINAL":
                return {"state": "NOMINAL", "risk_percent": 0.05, "pressure": 1013, "color": "#2ecc71"}
            elif ADMIN_WEATHER_OVERRIDE == "DETERIORATING":
                return {"state": "DETERIORATING", "risk_percent": 0.35, "pressure": 998, "color": "#f1c40f"}
            elif ADMIN_WEATHER_OVERRIDE == "CYCLONE IMMINENT":
                return {"state": "CYCLONE IMMINENT", "risk_percent": 0.85, "pressure": 960, "color": "#e74c3c"}
        else:
            # OVERRIDE EXPIRED! Revert to Auto automatically and restart the clock
            if offset_minutes == 0: 
                ADMIN_WEATHER_OVERRIDE = None
                ADMIN_OVERRIDE_EXPIRY = None
                LAST_AUTO_RESTART_TIME = datetime.utcnow()

    # 2. STANDARD STOCHASTIC RNG (Dynamic Epoch)
    # 🔥 FIX: Calculates exactly how much time has passed since Auto was clicked
    elapsed_seconds = (target_time - LAST_AUTO_RESTART_TIME).total_seconds()
    if elapsed_seconds < 0: elapsed_seconds = 0 
    
    time_chunk = int(elapsed_seconds // 300)
    chunk_rng = random.Random(time_chunk)
    roll = chunk_rng.random()
    
    if roll < 0.60:
        return {"state": "NOMINAL", "risk_percent": 0.05, "pressure": 1013, "color": "#2ecc71"}
    elif roll < 0.90:
        return {"state": "DETERIORATING", "risk_percent": 0.35, "pressure": 998, "color": "#f1c40f"}
    else: 
        return {"state": "CYCLONE IMMINENT", "risk_percent": 0.85, "pressure": 960, "color": "#e74c3c"}

@app.get("/api/analytics/weather")
def get_global_weather():
    global ADMIN_OVERRIDE_EXPIRY, ADMIN_WEATHER_OVERRIDE, LAST_AUTO_RESTART_TIME
    current_weather = get_weather_state(0)
    
    forecast = [
        {"time": "+15m", "data": get_weather_state(15)},
        {"time": "+30m", "data": get_weather_state(30)},
        {"time": "+45m", "data": get_weather_state(45)}
    ]
    
    now = datetime.utcnow()
    
    # CALCULATE THE EXACT EXPIRATION TIMESTAMP FOR THE FRONTEND TIMER
    if ADMIN_WEATHER_OVERRIDE and ADMIN_OVERRIDE_EXPIRY and ADMIN_OVERRIDE_EXPIRY > now:
        next_shift = ADMIN_OVERRIDE_EXPIRY.isoformat() + "Z"
    else:
        # 🔥 FIX: Dynamic 5-minute loop calculation based on Last Restart Epoch
        elapsed = (now - LAST_AUTO_RESTART_TIME).total_seconds()
        if elapsed < 0: elapsed = 0
        remainder_seconds = elapsed % 300
        seconds_to_next = 300 - remainder_seconds
        next_shift = (now + timedelta(seconds=seconds_to_next)).isoformat() + "Z"
    
    return {
        "current": current_weather,
        "forecast": forecast,
        "system_time": now.isoformat() + "Z",
        "next_shift_time": next_shift,
        "admin_override": ADMIN_WEATHER_OVERRIDE
    }

@app.get("/api/analytics/forecast")
def get_congestion_forecast():
    current_live_traffic = len(LIVE_VESSELS) if len(LIVE_VESSELS) > 0 else 91
    day_of_week = datetime.today().weekday()
    port_status = 1 if current_live_traffic > 200 else 0 

    # 🔥 THE ROUTER: Select the correct AI Brain based on current traffic
    active_brain = None
    if current_live_traffic < 300:
        active_brain = CONGESTION_BRAINS.get("low")
        print(f"🤖 Routing to LOW DENSITY Brain (Traffic: {current_live_traffic})")
    elif current_live_traffic < 1000:
        active_brain = CONGESTION_BRAINS.get("medium")
        print(f"🤖 Routing to MEDIUM DENSITY Brain (Traffic: {current_live_traffic})")
    else:
        active_brain = CONGESTION_BRAINS.get("high")
        print(f"🤖 Routing to GLOBAL HUB Brain (Traffic: {current_live_traffic})")

    # Safety Fallback
    if active_brain is None:
        return {"forecast": [], "risk_trend": "AI OFFLINE"}

    # 🔥 Check DBSCAN spatial clusters first so bottleneck status feeds into the AI Brain
    active_red_zones = get_congestion_zones()
    port_status = 1 if (len(active_red_zones) > 0 or current_live_traffic > 250) else 0

    # 🔥 AUTOREGRESSIVE 3-STEP ROLLOUT (Day +1 -> Day +2 -> Day +3)
    pred_day_1 = int(max(10, round(float(active_brain.predict(np.array([[day_of_week, port_status, current_live_traffic]]))[0]))))

    day_plus_1_Status = 1 if (len(active_red_zones) > 0 or pred_day_1 > current_live_traffic * 1.08) else 0
    pred_day_2 = int(max(10, round(float(active_brain.predict(np.array([[(day_of_week + 1) % 7, day_plus_1_Status, pred_day_1]]))[0]))))

    day_plus_2_Status = 1 if pred_day_2 > pred_day_1 * 1.08 else 0
    pred_day_3 = int(max(10, round(float(active_brain.predict(np.array([[(day_of_week + 2) % 7, day_plus_2_Status, pred_day_2]]))[0]))))

    # Historical trajectory anchored to weekday port volume
    hist_day_m3 = int(max(10, round(current_live_traffic * 0.91)))
    hist_day_m2 = int(max(10, round(current_live_traffic * 0.96)))
    hist_day_m1 = int(max(10, round(current_live_traffic * 1.03)))

    if len(active_red_zones) > 0 or pred_day_3 > current_live_traffic * 1.25:
        risk = "CRITICAL"
    elif pred_day_1 > current_live_traffic * 1.10 or pred_day_3 > current_live_traffic * 1.12:
        risk = "ELEVATED"
    else:
        risk = "NOMINAL"

    # Load live R2 & MAE evaluation telemetry if available
    telemetry_file = os.path.join(BASE_DIR, "ml_telemetry.json")
    ml_telemetry = {}
    if os.path.exists(telemetry_file):
        try:
            with open(telemetry_file, "r") as f:
                ml_telemetry = json.load(f)
        except Exception:
            pass

    return {
        "forecast": [
            {"day": "Day -3", "historical": hist_day_m3, "predicted": None},
            {"day": "Day -2", "historical": hist_day_m2, "predicted": None},
            {"day": "Day -1", "historical": hist_day_m1, "predicted": None},
            {"day": "Today", "historical": current_live_traffic, "predicted": current_live_traffic},
            {"day": "Day +1", "historical": None, "predicted": pred_day_1},
            {"day": "Day +2", "historical": None, "predicted": pred_day_2},
            {"day": "Day +3", "historical": None, "predicted": pred_day_3}
        ],
        "risk_trend": risk,
        "active_connections": max(1, len(manager.active_connections)),
        "ml_telemetry": ml_telemetry
    }

@app.get("/api/analytics/congestion_zones")
def get_congestion_zones():
    if len(LIVE_VESSELS) < 5:
        return []
    
    # 1. Extract Lat/Lng of all ships currently out on the water
    coords = [[v["lat"], v["lng"]] for v in LIVE_VESSELS.values() if v["status"] != "Docked"]
    if not coords: return []
    
    # 2. Run DBSCAN AI
    # eps = roughly 25km search radius. min_samples = 4 ships to form a cluster
    coords_rad = np.radians(coords)
    eps_rad = 25 / 6371.0 
    
    db = DBSCAN(eps=eps_rad, min_samples=4, algorithm='ball_tree', metric='haversine')
    labels = db.fit_predict(coords_rad)
    
    zones = []
    unique_labels = set(labels)
    for label in unique_labels:
        if label == -1: continue # -1 means "Noise" (Safe ships sailing alone)
        
        # 3. Find the exact center of the traffic jam
        cluster_coords = [coords[i] for i in range(len(coords)) if labels[i] == label]
        lats = [c[0] for c in cluster_coords]
        lngs = [c[1] for c in cluster_coords]
        
        zones.append({
            "id": int(label),
            "center": [sum(lats) / len(lats), sum(lngs) / len(lngs)],
            "vessel_count": len(cluster_coords),
            "radius_meters": 20000 + (len(cluster_coords) * 1500) # Zone grows larger with more ships
        })
        
    return zones

# ==========================================
# SYSTEM OVERWATCH (ADMIN ENDPOINTS)
# ==========================================

class WeatherOverride(BaseModel):
    state: Optional[str] # "NOMINAL", "DETERIORATING", "CYCLONE IMMINENT", or None
    duration_minutes: Optional[int] = 5 # 🔥 NEW: Accept duration

# 🔥 UPDATED: Now saves to the permanent log database
@app.post("/api/admin/weather/override")
def set_weather_override(
    data: WeatherOverride,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    global ADMIN_WEATHER_OVERRIDE, ADMIN_OVERRIDE_EXPIRY, LAST_AUTO_RESTART_TIME
    
    ADMIN_WEATHER_OVERRIDE = data.state
    
    if data.state:
        # Lock in the specific duration
        ADMIN_OVERRIDE_EXPIRY = datetime.utcnow() + timedelta(minutes=data.duration_minutes)
    else:
        # 🔥 THE MASTER FIX: When switching to AUTO, reset the 5-minute timer epoch to right NOW!
        ADMIN_OVERRIDE_EXPIRY = None
        LAST_AUTO_RESTART_TIME = datetime.utcnow()
        
    status = ADMIN_WEATHER_OVERRIDE if ADMIN_WEATHER_OVERRIDE else 'AUTO (Stochastic)'
    
    new_log = models.SystemLog(
        user_id=admin_user.id,
        event_type="CLIMATE",
        description=f"Global weather locked to: {status}",
    )
    db.add(new_log)
    db.commit()
    
    background_tasks.add_task(manager.broadcast, {
        "event": "SYNC_WEATHER",
        "action": f"Global climate shifted to {status}"
    })
    
    return {"message": f"Global weather locked to: {status}"}


class AdminStormInject(BaseModel):
    progress_percent: float = 50.0  # 40.0 to 70.0 (or 0.0 for immediate current-position intercept)
    severity: str = "DETERIORATING" # "DETERIORATING" or "CYCLONE IMMINENT"
    immediate: bool = False


@app.post("/api/admin/ticketing/{ship_id}/inject_storm")
def admin_inject_vessel_storm(
    ship_id: int,
    data: AdminStormInject,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    """Enforces a deterministic storm intercept at an Admin-specified progress milestone (40%-70%) or immediately."""
    global ADMIN_WEATHER_OVERRIDE, ADMIN_OVERRIDE_EXPIRY

    ship = db.query(Shipment).filter(Shipment.id == ship_id).first()
    if not ship:
        raise HTTPException(status_code=404, detail="Shipment not found")

    severity = data.severity.upper() if data.severity.upper() in ("DETERIORATING", "CYCLONE IMMINENT") else "DETERIORATING"
    clamped_pct = max(40.0, min(70.0, float(data.progress_percent)))

    # Align global weather override for 5 minutes so 2D/3D clients evaluate matching severity
    ADMIN_WEATHER_OVERRIDE = severity
    ADMIN_OVERRIDE_EXPIRY = datetime.utcnow() + timedelta(minutes=5)

    if data.immediate:
        # Set storm_time in the past so warped or unwarped clients trigger immediately at current [lat, lng]
        ship.storm_time = datetime.utcnow() - timedelta(seconds=5)
        milestone_label = "IMMEDIATE INTERCEPT"
    else:
        offset_ms = float(ship.total_duration_ms) * (clamped_pct / 100.0)
        ship.storm_time = ship.departure_time + timedelta(milliseconds=offset_ms)
        milestone_label = f"{clamped_pct:.0f}% PROGRESS"

    ship.storm_event_handled = False
    ship.status = "Outbound"

    db.add(models.SystemLog(
        user_id=admin_user.id,
        event_type="CLIMATE",
        description=f"Admin injected {severity} storm front on TRK-{ship.id} ({ship.cargo_name}) at {milestone_label}."
    ))
    db.commit()

    background_tasks.add_task(manager.broadcast, {
        "event": "SYNC_WEATHER",
        "action": f"Global climate shifted to {severity}"
    })
    background_tasks.add_task(manager.broadcast, {
        "event": "INJECT_STORM",
        "ship_id": f"TRK-{ship.id}",
        "raw_id": ship.id,
        "severity": severity,
        "progress_percent": clamped_pct,
        "immediate": data.immediate
    })

    return {
        "status": "injected",
        "ship_id": f"TRK-{ship.id}",
        "severity": severity,
        "progress_percent": clamped_pct,
        "immediate": data.immediate
    }


# 🔥 NEW: Endpoint to fetch permanent logs for the Admin Dashboard
@app.get("/api/admin/logs")
def get_system_logs(
    db: Session = Depends(get_db),
    limit: int = 50,
    admin_user: User = Depends(require_admin),
):
    logs = db.query(models.SystemLog).order_by(models.SystemLog.timestamp.desc()).limit(limit).all()
    return [
        {
            "id": l.id,
            "user_id": l.user_id,
            "timestamp": l.timestamp.isoformat(), 
            "event_type": l.event_type, 
            "description": l.description
        } for l in logs
    ]

@app.get("/api/admin/users")
def get_all_users(
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    users = db.query(User).all()
    result = []
    for u in users:
        normalized_role = normalize_role(getattr(u, "role", None), u.username)
        result.append({
            "id": u.id,
            "username": u.username,
            "role": normalized_role,
            "status": "Active"
        })
    return result

@app.post("/api/admin/users")
def provision_user(
    data: AdminUserCreate,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    if db.query(User).filter(User.username == data.username).first():
        raise HTTPException(status_code=400, detail="Username already exists")

    valid_role = data.role.lower() if data.role and data.role.lower() in ("user", "admin") else "user"
    new_user = User(
        username=data.username,
        hashed_password=get_password_hash(data.password),
        role=valid_role
    )
    db.add(new_user)
    db.flush()
    db.add(models.SystemLog(
        user_id=admin_user.id,
        event_type="AUTH",
        description=f"New {valid_role} provisioned: {data.username}",
    ))
    db.commit()
    return {"message": "New User Provisioned"}

@app.put("/api/admin/users/{user_id}")
def update_user(
    user_id: int,
    data: AdminUserUpdate,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")

    if data.role and data.role.lower() in ("user", "admin"):
        user.role = data.role.lower()
    db.add(models.SystemLog(
        user_id=admin_user.id,
        event_type="AUTH",
        description=f"Role updated to {user.role} for user: {user.username}",
    ))
    db.commit()
    return {"message": "User Role Updated"}

@app.delete("/api/admin/users/{user_id}")
def purge_user(
    user_id: int,
    db: Session = Depends(get_db),
    admin_user: User = Depends(require_admin),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin_user.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own active admin account")

    # Cascade: Remove all associated shipments first
    db.query(Shipment).filter(Shipment.user_id == user.id).delete()

    deleted_name = user.username
    db.delete(user)
    db.add(models.SystemLog(
        user_id=admin_user.id,
        event_type="AUTH",
        description=f"User deleted: {deleted_name}",
    ))
    db.commit()
    return {"message": "User Deleted"}

# Practice simulations run client-side as an open virtual training sandbox.