# IT 415 — AI-Assisted Development Documentation (WharfIntel)

This document tracks **6 AI prompt records** across the full lifecycle of **WharfIntel**—from initial concept scaffolding and frontend 2D/3D simulation work to backend security, CRUD enforcement, deployment debugging, and codebase refactoring.

---

## Prompt Record 1 — Initial Project & Page Scaffolding

- **Phase:** Initial Project / Page Scaffolding
- **AI Tool Used:** Gemini Web
- **Prompt Used:**  
  I want to build a maritime logistics and port simulation web app called WharfIntel focused on shipping cargo from Panabo and Davao Gulf to ASEAN ports. Can you help me set up the starting structure with a React frontend and a FastAPI backend connected to PostgreSQL, including user login and basic pages for a dashboard, a live simulation map, and an admin panel? Please expand on how we should organize the database tables and routes so we can build the rest of the features cleanly on top of it.
- **Purpose:**  
  Establish the full-stack project skeleton (`frontend/` React + Vite and `backend/app/` FastAPI + SQLAlchemy), design the initial relational schema (`User`, `Shipment`, `SystemLog`), and wire up the landing, dashboard, simulation, and admin routes.
- **Evaluation of AI Response:**  
  Partially correct. The initial scaffolding gave us a clean FastAPI + React Router setup and working user registration/login, but the generated schema started with generic fields and did not yet include maritime-specific columns (`route_waypoints`, `storm_time`, `cargo_health`, `berth_cleared`) or our local `.env` PostgreSQL setup.
- **What We Changed Before Using It:**  
  Updated `backend/app/database.py` to pull `DATABASE_URL` from `.env`, expanded `backend/app/models.py` with maritime voyage and storm-tracking columns, and customized the landing page and dark maritime UI themes.

---

## Prompt Record 2 — Frontend Implementation (2D Map & 3D Simulator Workflow)

- **Phase:** Frontend Implementation
- **AI Tool Used:** Gemini Web
- **Prompt Used:**  
  For the simulation workspace, I want users to not just watch a dot move on a 2D map, but actually experience the port workflow in 3D—starting with a truck haul to the port, then customs and berth queue clearance, gantry crane loading, and finally steering the vessel at sea. Can you expand this idea into an interactive React + Leaflet + Three.js flow where each stage connects smoothly and reflects live weather conditions?
- **Purpose:**  
  Build the hybrid 2D Web-GIS (`Leaflet`) and 3D (`Three.js`) multimodal export workflow (`TruckHaul3D`, `PortFlowModal`, `PortTerminal3D`, and `VesselHelm3D`) with live weather feedback.
- **Evaluation of AI Response:**  
  Partially correct. The 3D camera views and controls rendered well, but the first version had timing drift between the 2D route progress and the 3D scene transitions, and several components hardcoded `localhost:8000` URLs directly inside fetch calls.
- **What We Changed Before Using It:**  
  Synchronized `timeOffset` and `wharf_stage_*` state handoffs between `Simulation.jsx` and the 3D components so vessels resume at the exact `DAVAO_PORT` sea coordinate after crane loading, and later moved all API/WebSocket URLs into `frontend/src/lib/api.js`.

---

## Prompt Record 3 — Backend & Database Task (JWT Auth, RBAC & Foreign-Key Integrity)

- **Phase:** Backend / Database Task
- **AI Tool Used:** Gemini Web + Antigravity
- **Prompt Used:**  
  I reviewed our backend and noticed that login doesn't issue a real session token yet and our admin and shipment endpoints don't actually check who is calling them on the server side. Can you help add proper JWT authentication, role-based access control so normal users only see and manage their own shipments while admins keep full overwatch, and link our system logs table to the users table with a foreign key?
- **Purpose:**  
  Enforce real backend authentication and authorization (`get_current_user` and `require_admin`), isolate user shipments via row-level filtering, and link `system_logs` to `users` via a foreign key.
- **Evaluation of AI Response:**  
  Mostly correct. Implementing HS256 JWT tokens in `backend/app/auth.py` with Python's standard library avoided adding extra dependencies, and additive `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` migrations preserved existing PostgreSQL records cleanly.
- **What We Changed Before Using It:**  
  Added a `normalize_role()` helper so older accounts stored with `"commander"` or `"instructor"` roles automatically map to `"user"` without breaking existing logins, and updated `ProtectedRoute.jsx` + `authFetch()` on the frontend to enforce route guards and send Bearer tokens.

---

## Prompt Record 4 — Backend & Frontend Task (Domain-Scoped Shipment CRUD)

- **Phase:** Backend / Database & Frontend Implementation
- **AI Tool Used:** Gemini Web + Antigravity
- **Prompt Used:**  
  Users can currently create and view shipments, so I want to add Edit and Delete controls on the frontend for full CRUD—but once a shipment clears the berth and heads out to sea, it shouldn't be editable anymore since that wouldn't make sense in real shipping. Let's lock edits and cancellations once the vessel is in transit and enforce that same rule on the backend too.
- **Purpose:**  
  Implement full Create, Read, Update, and Delete (CRUD) operations on shipments from the frontend while keeping maritime simulation logic realistic.
- **Evaluation of AI Response:**  
  Partially correct at first. An unrestricted `PUT /api/ticketing/{ship_id}` endpoint would have allowed changing destination ports mid-ocean and caused the ship's route waypoints to jump back toward the origin facility.
- **What We Changed Before Using It:**  
  Added a `berth_cleared` column on `Shipment`, set it to `True` on `release_berth` and mid-voyage hazard actions, added `_is_pre_departure_editable()` checks on `PUT`/`DELETE`, reset `departure_time` when pre-departure routes change, and displayed a `LOCKED IN TRANSIT` badge in `Simulation.jsx` once underway.

---

## Prompt Record 5 — Debugging & Refactoring (Deployment Readiness & Hardcoded URLs)

- **Phase:** Debugging / Refactoring
- **AI Tool Used:** Gemini Web + Antigravity
- **Prompt Used:**  
  We want to deploy WharfIntel for free using Vercel for the frontend, Supabase for PostgreSQL, and Hugging Face Spaces Docker for the FastAPI backend so our ML models and WebSockets don't crash. Can you check our project for anything that would break in production—like hardcoded localhost URLs, missing Python packages, or oversized files—and prepare the deployment config files?
- **Purpose:**  
  Eliminate local-only assumptions and prepare production deployment configurations (`vercel.json`, `Dockerfile`, `.dockerignore`, and environment variable templates).
- **Evaluation of AI Response:**  
  Correct and caught key deployment blockers. The audit found that `pandas` was imported in `main.py` but missing from `backend/requirements.txt`, `ais_data.csv` (230.16 MB) would bloat the container unless excluded, and 12 frontend files had hardcoded `localhost:8000` / `127.0.0.1:8000` URLs.
- **What We Changed Before Using It:**  
  Centralized all HTTP and WebSocket URLs into `frontend/src/lib/api.js` using `VITE_API_URL` and `VITE_WS_URL`, added `pandas>=2.0.0` to `backend/requirements.txt`, capped `LIVE_VESSELS` memory growth in `main.py`, added `frontend/vercel.json`, and verified the production bundle with `npm run build`.

---

## Prompt Record 6 — Refactoring & Codebase Cleanup (Dead Files & Folder Structure)

- **Phase:** Debugging / Refactoring
- **AI Tool Used:** Gemini Web + Antigravity
- **Prompt Used:**  
  Our repository has a lot of leftover files from removed instructor features and starter templates, and almost all of our frontend components are sitting inside the `pages` folder. Can you scan which files are truly unused so we can safely remove them, and then reorganize the frontend so `pages` only holds actual route pages while widgets, modals, and 3D simulators move into `components`?
- **Purpose:**  
  Remove dead code and organize `frontend/src/` into a clean, maintainable structure before final GitHub submission and live demonstration.
- **Evaluation of AI Response:**  
  Correct. Using Graphify and import-reference checks accurately separated unused files (28 dead files including empty placeholders, template assets, replaced `congestion_rf_model.joblib`, and orphaned instructor views) from active modules (`ml_telemetry.json`, `ManualTruckSim.jsx`, `ManualCraneSim.jsx`, `PassagePlannerWidget.jsx`).
- **What We Changed Before Using It:**  
  Removed the unused `VOYAGE_DEBRIEF` branch in `Simulation.jsx` and `/assessment` route in `App.jsx` before deleting the dead files, moved 20 non-route components into `frontend/src/components/{auth,dashboard,simulation}/`, updated all relative imports, and verified `npm run build`, `py_compile`, and `graphify update .`.
