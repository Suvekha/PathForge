# Architecture

This document describes how PathForge is put together. It complements the root
`README.md` and focuses on component responsibilities and data flow.

## Components

### React frontend (`frontend/`)
- Vite + React single-page app served on port 3000.
- `src/api/index.js` — a shared axios instance. A request interceptor attaches
  `Authorization: Bearer <token>` from `localStorage`; a response interceptor
  clears the session and redirects to `/login` on any `401`.
- `src/context/AuthContext.jsx` — holds the current user and token, restoring
  them from `localStorage` on mount.
- `src/App.jsx` — route table with `ProtectedRoute` / `PublicRoute` guards.
- `src/pages/` — Auth, Dashboard, Onboarding, Tracker, Milestones, History,
  Profile.
- `src/components/` — layout, sidebar, progress status section, modals, toast.

### Express backend (`backend/`)
- `src/server.js` — creates the app, enables CORS (`CLIENT_URL`), mounts routers
  at `/api/auth`, `/api/roadmap`, `/api/progress`, `/api/ml`, and initializes the
  Oracle pool.
- `src/db/oracle.js` — thin `oracledb` connection pool configured from
  `ORACLE_USER` / `ORACLE_PASSWORD` / `ORACLE_CONNECT_STRING`.
- `src/middleware/auth.js` — verifies the JWT and sets `req.user`.
- `src/routes/` — one router per domain; `roadmap`, `progress`, and `ml` routers
  apply `auth` to all routes.
- `src/services/roadmapEngine.js` — deterministic, rule-based roadmap generation
  (no external AI/LLM/ML).
- `src/services/mlService.js` — HTTP client that posts features to the Python
  service and normalizes errors/timeouts.
- `src/utils/validators.js` — email/roadmap validation and error sanitization.
- `src/utils/rateLimiter.js` — in-memory fixed-window limiter keyed by IP+route.

### Oracle database (`database/`)
- Six tables, sequences, indexes (`01_schema.sql`).
- `PKG_AUTH`, `PKG_ROADMAP`, `PKG_PROGRESS` packages.
- `TRG_USERS_AUDIT`, `TRG_TASK_COMPLETE`, `TRG_MILESTONE_ACHIEVED` triggers.
- `RPT_WEEKLY_SUMMARY`, `RPT_OVERDUE_TASKS` reporting procedures.

### Python ML service (`ml/`)
- `app.py` — Flask app exposing `/health`, `/predict`, `/feature-importance`.
- `model.py` — `ProgressClassifier` wrapping a scikit-learn Decision Tree.
- `train.py` — generates synthetic data, trains, evaluates, and saves the model.

## Request lifecycle

1. The browser calls the Express API through the Vite proxy.
2. For protected routes, `auth` verifies the JWT.
3. The route validates input, then calls the relevant PL/SQL package via
   `oracledb`.
4. For classification, the route derives features from Oracle results and calls
   the Python service via `mlService`.
5. The route returns JSON; the frontend updates state and renders.

## Why the ML service is separate

The classifier is intentionally decoupled: it depends only on scikit-learn and
does not touch Oracle or Express. This keeps the model reproducible and lets it be
run/retrained independently (`python ml/train.py`).

## Data ownership

- All durable state is in Oracle. The Express layer holds no persistent state.
- The only in-memory state is the rate-limiter counters (ephemeral, single
  instance).