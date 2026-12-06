# WharfIntel — Maritime Logistics Simulation & Predictive Port Analytics

**WharfIntel** is a full-stack Web-GIS maritime export logistics simulator and predictive port operations platform designed around the Panabo / Davao Gulf to ASEAN (BIMP-EAGA) shipping corridor. It helps logistics operators and administrators simulate, route, schedule, and monitor multimodal cargo exports under live weather and port congestion conditions.

> **IT 415 Final Project** — Davao del Norte State College (Institute of Computing)  
> **Live Frontend (Vercel):** https://wharf-intel.vercel.app  
> **Live Backend API (Railway):** https://wharfintel-production.up.railway.app  
> **Repository:** https://github.com/Kleinn02/WharfIntel

---

## 1. Problem & Purpose

Regional exporters and port dispatchers operating out of Davao Gulf / Panabo facilities face cargo spoilage risks, berth bottlenecks, Verified Gross Mass (VGM) container safety limits, and severe ocean weather hazards. WharfIntel provides an interactive digital twin combining:
- **A\* coastal & maritime pathfinding** that avoids landmasses and penalizes storm/congestion zones,
- **Multi-brain Random Forest ETA & port congestion prediction** (`97.94%` champion R²),
- **DBSCAN spatial clustering** for live AIS vessel bottleneck detection, and
- **Binary Min-Heap terminal berth scheduling** (`heapq`) prioritizing perishable and high-demurrage consignments.

---

## 2. Intended Users & Access Control

| Role | Capabilities & Access Scope |
| :--- | :--- |
| **User (`user`)** | Registers and logs in via JWT authentication (`bcrypt` + server-side pepper). Can view live AIS radar and weather forecasts, book consignments, edit/cancel pre-departure bookings, operate 3D Truck Haul / Port Clearance / Gantry Crane / Vessel Helm simulators, make mid-voyage storm tactical decisions, and manage their own profile password or account deletion. Row-level server checks restrict users to their own shipments and profile. |
| **Administrator (`admin`)** | Full access to `/admin` System Overwatch (enforced by both React route guards and FastAPI `require_admin` JWT dependencies). Can perform full User CRUD & role assignment, monitor global fleet deployments across all users, inject targeted vessel storm hazards, override global climate states, and inspect persistent audit logs. |

---

## 3. Core System Modules

1. **User Authentication & Profile Module** (`LandingPage`, `AuthPage`, `Profile`, `ProtectedRoute`)
   - Sign-up, login, salted+peppered `bcrypt` password verification, HS256 JWT bearer tokens, password updates, account decommissioning, and role-based route protection.
2. **Command Center & Maritime Analytics Dashboard** (`Dashboard`, `LiveWeatherWidget`, `PassagePlannerWidget`, `VesselTelemetryModal`)
   - Live Southeast Asian AIS vessel radar (`Leaflet` + `MarkerCluster`), 7-day Open-Meteo marine pressure/wind charts (`Recharts`), and DBSCAN port congestion zones.
3. **Consignment Booking & Terminal Priority Queue (TOS)** (`Simulation`, `PortFlowModal`)
   - Full booking CRUD for pre-departure consignments (locked once berthed/at sea), VGM `25,000 kg/TEU` validation, Incoterms 2020 advisory, and `HEAP` vs. `FIFO` Berth 02 scheduling over WebSockets (`/ws/simulation`).
4. **Hybrid 2D/3D Navigation & Tactical Decision Simulator** (`TruckHaul3D`, `ManualTruckSim`, `PortClearance3D`, `PortTerminal3D`, `ManualCraneSim`, `VesselHelm3D`, `pathfinder.py`)
   - Interactive Three.js simulations for hinterland trucking, customs/X-ray gate clearance, gantry crane loading, and open-ocean helm navigation with `PUSH`, `REROUTE`, and `SAFE_PORT` A\* diversion decisions.
5. **Admin System Overwatch Module** (`Admin`, `WeatherHUD`)
   - Global user management CRUD, cross-fleet overwatch map, deterministic weather/storm chaos injection, ML telemetry precision curves, and chronological `SystemLog` auditing.

---

## 4. Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router v7, Leaflet / `react-leaflet`, Three.js, Recharts, Framer Motion, Tailwind CSS, Lucide Icons |
| **Backend** | Python 3.12, FastAPI, Uvicorn, SQLAlchemy ORM, Pydantic, WebSockets, `scikit-learn` (Random Forest + DBSCAN), `joblib`, `pandas`, `numpy`, `bcrypt` |
| **Database** | PostgreSQL (Supabase hosted PostgreSQL) |
| **Hosting & VCS** | Vercel (Frontend SPA), Railway Docker (Backend API + WebSockets), GitHub + Git LFS |

---

## 5. Database & Data Model (Related Tables)

WharfIntel uses PostgreSQL via SQLAlchemy ORM (`backend/app/models.py`) with foreign-key relationships across **3 related tables**:

1. **`users`** (`id` PK, `username` unique, `hashed_password`, `role`, `money`, `reputation`, `active_boosters` JSON, `last_income_collection`, `created_at`)
2. **`shipments`** (`id` PK, **`user_id` FK → `users.id`**, `cargo_name`, `weight_kg`, `teu_count`, `incoterm`, `vgm_status`, `destination_country`, `scale`, `category`, `status`, `departure_time`, `route_waypoints` JSON, `cargo_health`, `total_duration_ms`, `storm_time`, `shelter_count`, `storm_event_handled`, `berth_cleared`)
3. **`system_logs`** (`id` PK, **`user_id` FK → `users.id` (`ON DELETE SET NULL`)**, `timestamp`, `event_type`, `description`)

---

## 6. Environment Variables

### Backend (`backend/.env` — see `backend/.env.example`)
| Variable | Description |
| :--- | :--- |
| `DATABASE_URL` | PostgreSQL connection URI (e.g., Supabase Session Pooler URI with `?sslmode=require`) |
| `WHARF_PEPPER` | Server-side secret pepper appended before `bcrypt` hashing |
| `JWT_SECRET` | Secret key used to sign/verify HS256 JWT access tokens |
| `JWT_TTL_SECONDS` | Token expiration in seconds (default: `86400`) |
| `ALLOWED_ORIGINS` | Comma-separated allowed CORS origins (e.g., `https://your-app.vercel.app,http://localhost:5173`) |
| `AISSTREAM_API_KEY` | API key for `wss://stream.aisstream.io/v0/stream` (or `disabled` to turn off live AIS polling) |
| `MAX_LIVE_VESSELS` | Cap on in-memory AIS vessel cache (default: `1500`) |

### Frontend (`frontend/.env` — see `frontend/.env.example`)
| Variable | Description |
| :--- | :--- |
| `VITE_API_URL` | Deployed backend HTTPS base URL (no trailing slash; defaults to `http://127.0.0.1:8000`) |
| `VITE_WS_URL` | Deployed backend WebSocket base URL (`wss://...`; defaults to `ws://127.0.0.1:8000`) |

---

## 7. Running Locally

### Prerequisites
- Python 3.12+ and Git LFS (`git lfs pull` to download `backend/app/*.joblib` ML models)
- Node.js 20+ and npm
- PostgreSQL database (local or Supabase)

### 1. Start the Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env   # Fill in DATABASE_URL, WHARF_PEPPER, JWT_SECRET
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```
API health check: `http://127.0.0.1:8000/health`

### 2. Start the Frontend
```powershell
cd frontend
npm install
copy .env.example .env.local   # Optional locally (defaults to 127.0.0.1:8000)
npm run dev
```
Open `http://localhost:5173/` in your browser.

---

## 8. Deployment Overview

- **Database (Supabase):** Create a Supabase project and copy the IPv4-compatible **Session Pooler** URI into `DATABASE_URL` (`?sslmode=require`). Tables and additive columns sync automatically on backend startup.
- **Backend (Railway — Docker):** Uses [`backend/Dockerfile`](backend/Dockerfile) and [`backend/.dockerignore`](backend/.dockerignore) (excludes unused 230 MB `ais_data.csv` and builds fresh `.joblib` models during image build so Git LFS pointers never break runtime). Set Root Directory to `backend`, add all backend env vars in Railway **Variables**, and generate a public domain under **Settings → Networking**.
- **Frontend (Vercel):** Set Root Directory to `frontend`. [`frontend/vercel.json`](frontend/vercel.json) handles React Router SPA fallback rewrites. Configure `VITE_API_URL` and `VITE_WS_URL` in Vercel **Project Settings → Environment Variables**.
