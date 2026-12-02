# Setup Guide

This guide walks through a full local setup of PathForge. The root `README.md`
covers the same ground briefly; this document adds ordering and detail.

## 1. Prerequisites

- Node.js (developed against Node 22+) and npm.
- Python 3 (developed against 3.9+) and pip.
- Oracle Database (e.g., Oracle XE) plus SQL Developer or SQL*Plus.
- Oracle Instant Client for the Node `oracledb` module (if required by your
  platform).

## 2. Install dependencies

```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install

# Python ML service
cd ../ml
pip install -r requirements.txt
```

## 3. Configure environment

Copy the template at the repository root and fill in real values:

```bash
cp .env.example .env
```

Required variables (see README for the full table):

- `ORACLE_USER`, `ORACLE_PASSWORD`, `ORACLE_CONNECT_STRING`
- `JWT_SECRET`
- Optional: `JWT_EXPIRES_IN` (default `1h`), `PORT` (default `5000`),
  `CLIENT_URL` (default `http://localhost:3000`),
  `PYTHON_ML_URL` (default `http://localhost:5001`),
  `ML_REQUEST_TIMEOUT_MS` (default `10000`).

The backend loads `.env` via `dotenv`. Never commit `.env`.

## 4. Initialize Oracle

Run the SQL scripts in order from `database/` using SQL Developer or SQL*Plus:

1. `01_schema.sql`
2. `02_pkg_auth.sql`
3. `03_pkg_roadmap.sql`
4. `04_pkg_progress_triggers.sql`
5. `05_test_data.sql` (optional sample data + verification)

Each script prints verification queries. Confirm all objects report `VALID`.

## 5. Start the services

Open three terminals.

**Backend (port 5000):**
```bash
cd backend
npm start        # or npm run dev for nodemon
```

**Frontend (port 3000):**
```bash
cd frontend
npm run dev
```

**Python ML service (port 5001):**
```bash
cd ml
python app.py            # trains on first run if no model exists, then serves
# or, if ml/progress_model.joblib already exists:
python app.py --serve
```

Open `http://localhost:3000` and register a user to begin.

## 6. Verify the ML service (optional)

```bash
curl http://localhost:5001/health
curl http://localhost:5001/feature-importance
```

If the service is not running, the dashboard's classification section shows an
"unavailable" state; core tracking still works.

## 7. Run tests

```bash
# Backend (Node built-in runner; auto-discovers tests/*.test.js)
cd backend
node --test

# Python (pytest)
cd ../ml
python -m pytest tests/ -v

# Frontend (Vitest + React Testing Library)
cd ../frontend
npm test
npm run build
```

No test connects to a live Oracle database or the live Python service; external
calls are mocked.

## Troubleshooting

- **`ORA-` errors on login/register** — confirm the Oracle scripts ran and the
  `.env` credentials/connect string are correct.
- **Classification unavailable** — start the Python service and confirm
  `ml/progress_model.joblib` exists (run `python train.py` if not).
- **CORS errors** — ensure `CLIENT_URL` matches the frontend origin
  (default `http://localhost:3000`).
- **429 on login/register** — the in-memory rate limiter allows 10 requests per
  minute per IP+route; wait a minute or restart the backend.