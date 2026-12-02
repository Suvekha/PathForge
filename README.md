# PathForge

PathForge is a personalized learning roadmap and progress-tracking platform. It
turns a learner's chosen interest, skill level, timeline, and preferences into a
structured week-by-week plan, then helps them track tasks, milestones, streaks,
and overall progress.

The project is a full-stack academic RDBMS application. It combines a React
single-page frontend, a Node.js/Express API, an Oracle database driven by PL/SQL
packages and triggers, and a standalone Python progress-classification service
built on a Decision Tree.

> **Honest scope note:** the roadmap generator is a **deterministic, rule-based
> engine** — it does not call any LLM or generative-AI service. The Python
> component is a **Decision Tree classifier trained on synthetic data** and is
> documented as a prototype, not a validated predictive model. See
> [docs/ML_METHODOLOGY.md](docs/ML_METHODOLOGY.md).

---

## Table of contents

1. [Problem statement and objectives](#1-problem-statement-and-objectives)
2. [Key features](#2-key-features)
3. [Technology stack](#3-technology-stack)
4. [System architecture](#4-system-architecture)
5. [Main workflows](#5-main-workflows)
6. [Database design and PL/SQL](#6-database-design-and-plsql)
7. [Decision Tree ML methodology](#7-decision-tree-ml-methodology)
8. [Project structure](#8-project-structure)
9. [Prerequisites](#9-prerequisites)
10. [Installation and setup](#10-installation-and-setup)
11. [Environment variables](#11-environment-variables)
12. [Oracle initialization](#12-oracle-initialization)
13. [Running the services](#13-running-the-services)
14. [Running tests](#14-running-tests)
15. [API overview](#15-api-overview)
16. [Security measures](#16-security-measures)
17. [Known limitations and future work](#17-known-limitations-and-future-work)

---

## 1. Problem statement and objectives

Self-directed learners often start with enthusiasm but lose momentum because they
lack a concrete, personalized plan and a way to see whether they are on track.

**Objectives**

- Generate a personalized, week-by-week roadmap from a few structured inputs
  (interest, skill level, target duration, learning style, depth, goal, weekly
  time budget).
- Break the roadmap into weekly tasks and monthly milestones.
- Let learners complete tasks, achieve milestones, advance weeks, and build
  streaks.
- Provide a dashboard, history, and analytics view of progress.
- Optionally classify a learner's progress into a small set of categories using
  an interpretable Decision Tree.

---

## 2. Key features

- **Personalized roadmap generation** — a deterministic rule-based engine
  (`backend/src/services/roadmapEngine.js`) that allocates phases and tasks based
  on skill level, depth, learning style, goal, weekly time budget, and a
  rule-based domain taxonomy.
- **Multiple interests** — a learner can maintain several active roadmaps.
- **Weekly tasks and monthly milestones** — created with each roadmap and stored
  in Oracle.
- **Task completion, streaks, and celebrations** — completing a task updates the
  user's streak via a database trigger and returns a rule-based celebration
  message.
- **Week advancement and roadmap completion** — advance a roadmap week by week;
  completing the final week marks the roadmap `completed`.
- **Roadmap regeneration and interest deactivation** — regenerate an interest's
  roadmap (pausing the previous one) or deactivate the interest.
- **Dashboard, history, and analytics** — current tasks, streaks, weekly
  messages, audit log, weekly completion trends, and per-roadmap comparisons.
- **Progress classification (prototype)** — a Python Decision Tree service that
  classifies progress as `On Track`, `At Risk`, or `Needs Attention`, with
  per-prediction explanations and global feature importances.
- **Authentication** — JWT-based login/registration with bcrypt password hashing.

---

## 3. Technology stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 18 + Vite 5, React Router, framer-motion, canvas-confetti |
| Backend | Node.js + Express 4, JWT, bcryptjs, oracledb, CORS |
| Database | Oracle Database + PL/SQL packages, triggers, and reporting procedures |
| ML service | Python 3, Flask, scikit-learn (DecisionTreeClassifier), pandas, numpy, joblib |
| Tests | Node.js built-in test runner, Vitest + React Testing Library, pytest |

---

## 4. System architecture

PathForge is split into four cooperating parts:

- **React frontend** (port 3000) talks to the Express API through a Vite dev
  proxy (`/api` → `http://localhost:5000`).
- **Express backend** (port 5000) exposes a REST API, enforces JWT auth, applies
  business validation, and calls Oracle PL/SQL packages. For progress
  classification it calls the Python service over HTTP.
- **Oracle database** stores all persistent state and implements business logic
  in PL/SQL packages (`PKG_AUTH`, `PKG_ROADMAP`, `PKG_PROGRESS`) plus triggers
  and reporting procedures.
- **Python ML service** (port 5001) is an independent Flask app that loads a
  trained Decision Tree and returns a classification plus explanation.

```mermaid
flowchart LR
    subgraph Client
        UI["React + Vite SPA<br/>localhost:3000"]
    end

    subgraph Server
        API["Node.js + Express API<br/>localhost:5000"]
        AUTH["JWT auth middleware<br/>+ rate limiter"]
        ENGINE["Rule-based roadmap engine"]
        MCS["ML service client"]
    end

    subgraph Data
        ORA[("Oracle Database<br/>PL/SQL packages + triggers")]
    end

    subgraph ML
        PY["Python Flask ML service<br/>localhost:5001<br/>Decision Tree"]
    end

    UI -->|"HTTP /api (Vite proxy)"| API
    API --> AUTH
    API --> ENGINE
    API -->|"oracledb"| ORA
    API -->|"HTTP POST /predict"| MCS
    MCS --> PY
    PY -->|"joblib model"| PY
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for a deeper walkthrough.

---

## 5. Main workflows

1. **Register / login** — `POST /api/auth/register` or `/api/auth/login` returns
   a JWT and user object; the frontend stores them in `localStorage`.
2. **Add an interest** — the onboarding flow posts interest details to
   `POST /api/roadmap/interest`. The backend runs the rule-based engine, persists
   the roadmap JSON, weekly tasks, and monthly milestones, and returns the
   roadmap.
3. **Track progress** — the tracker lists current-week tasks; completing a task
   calls `POST /api/progress/task/:taskId/complete`, which updates the streak and
   returns a celebration message.
4. **Advance / complete** — `POST /api/roadmap/:id/advance-week` advances the
   week or marks the roadmap completed on the final week.
5. **Review** — the dashboard, history, and analytics pages read from
   `/api/progress/*` and `/api/roadmap/*`.
6. **Classify (optional)** — the dashboard requests
   `GET /api/ml/progress-status`; the backend derives six features from Oracle and
   forwards them to the Python service.

---

## 6. Database design and PL/SQL

All persistent data lives in Oracle. The schema (`database/01_schema.sql`) defines
six tables:

| Table | Purpose |
|-------|---------|
| `USERS` | Accounts, bcrypt `password_hash`, `streak_count`, `total_tasks_done`, `is_active` |
| `USER_INTERESTS` | A learner's interests, `skill_level`, `target_weeks`, `depth_answers` (CLOB), `is_active` |
| `ROADMAPS` | Generated roadmap JSON (CLOB), `ai_summary`, `total_weeks`, `current_week`, `status` (`active`/`completed`/`paused`) |
| `WEEKLY_TASKS` | Tasks per week with `estimated_hours`, `is_completed`, `due_date`, `task_order` |
| `MONTHLY_MILESTONES` | Milestones per month with `is_achieved`, `achieved_at` |
| `PROGRESS_LOG` | Append-only audit trail of every action |

> Note: the `ROADMAPS.ai_summary` column is a legacy name. Its contents are a
> **rule-based** summary produced by the roadmap engine, not AI-generated text.

**PL/SQL packages** (`database/02`–`04`):

- **`PKG_AUTH`** — `register_user`, `login_user`, `update_last_login`,
  `get_user_profile`, `deactivate_user`.
- **`PKG_ROADMAP`** — `save_interest`, `create_roadmap`, `get_user_interests`,
  `get_interest_by_id`, `get_roadmap`, `get_all_roadmaps`, `get_roadmap_history`,
  `regenerate_interest`, `advance_week`, `deactivate_interest`.
- **`PKG_PROGRESS`** — `mark_task_complete`, `mark_milestone_achieved`,
  `get_weekly_tasks`, `get_current_week_tasks`, `get_monthly_milestones`,
  `get_streak`, `insert_task`, `insert_milestone`, `get_dashboard_summary`,
  `get_audit_history`, `get_analytics_summary`.

**Triggers:**

- `TRG_USERS_AUDIT` — normalizes email/name on insert.
- `TRG_TASK_COMPLETE` — compound trigger that updates the streak, logs task
  completion, and logs week completion (avoids `ORA-04091`).
- `TRG_MILESTONE_ACHIEVED` — logs milestone achievement.

**Reporting procedures:** `RPT_WEEKLY_SUMMARY`, `RPT_OVERDUE_TASKS`.

`database/05_test_data.sql` seeds sample data and exercises the packages
end-to-end (run manually in SQL Developer/SQL*Plus).

---

## 7. Decision Tree ML methodology

The Python service wraps a scikit-learn `DecisionTreeClassifier`
(`max_depth=4`, `class_weight="balanced"`) with a `StandardScaler`. It is a
**prototype** trained on **synthetic data**.

**Input features** (all derivable from the PathForge schema):

| Feature | Source |
|---------|--------|
| `task_completion_pct` | done tasks / total tasks (`WEEKLY_TASKS`) |
| `weekly_completion_rate` | tasks done this week / tasks due this week |
| `overdue_tasks` | incomplete tasks past `due_date` |
| `streak_count` | `USERS.streak_count` |
| `milestone_completion_pct` | achieved milestones / total milestones |
| `progress_vs_planned` | `task_completion_pct` / planned ratio |

**Output categories:** `On Track`, `At Risk`, `Needs Attention`.

Each prediction returns the category, class probabilities, the decision path
(split conditions), the leaf class distribution, and global feature importances.

**Synthetic-data limitation (must be stated with any metric):** the training set
is generated by `ml/train.py` with documented label rules and ~5% label noise.
Reported accuracy/precision/recall/F1 are measured on a held-out **synthetic**
test split and **do not represent real-world learner prediction performance**.
See [docs/ML_METHODOLOGY.md](docs/ML_METHODOLOGY.md).

---

## 8. Project structure

```
PathForge/
├── .env.example                # Template for environment variables
├── .gitignore
├── README.md
├── backend/
│   ├── package.json
│   ├── src/
│   │   ├── server.js           # Express app + route registration
│   │   ├── db/oracle.js        # Oracle connection pool
│   │   ├── middleware/auth.js  # JWT verification
│   │   ├── routes/             # auth, roadmap, progress, ml
│   │   ├── services/           # mlService.js, roadmapEngine.js
│   │   └── utils/              # validators.js, rateLimiter.js
│   └── tests/                  # Node test runner suites
├── database/
│   ├── 01_schema.sql
│   ├── 02_pkg_auth.sql
│   ├── 03_pkg_roadmap.sql
│   ├── 04_pkg_progress_triggers.sql
│   └── 05_test_data.sql
├── docs/                       # ARCHITECTURE, API, ML_METHODOLOGY, SETUP
├── frontend/
│   ├── package.json
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── api/index.js
│       ├── context/AuthContext.jsx
│       ├── components/
│       ├── pages/
│       └── test/               # Vitest suites
└── ml/
    ├── app.py                  # Flask service
    ├── model.py                # DecisionTreeClassifier wrapper
    ├── train.py                # Synthetic data + training
    ├── requirements.txt
    └── tests/                  # pytest suites
```

---

## 9. Prerequisites

- **Node.js** (the project was developed against Node 22+; the built-in test
  runner and `fetch` are used).
- **npm**.
- **Python 3** (developed against 3.9+) with `pip`.
- **Oracle Database** (e.g., Oracle XE) and a client such as SQL Developer or
  SQL*Plus to run the SQL scripts.
- **Oracle Instant Client** (for the `oracledb` Node module, if not using the
  thin mode defaults).

---

## 10. Installation and setup

Install dependencies for each part:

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

See [docs/SETUP.md](docs/SETUP.md) for the full, ordered setup guide.

---

## 11. Environment variables

Copy the template and fill in real values (never commit `.env`):

```bash
cp .env.example .env
```

| Variable | Used by | Default (in code) |
|----------|---------|-------------------|
| `ORACLE_USER` | `backend/src/db/oracle.js` | — (required) |
| `ORACLE_PASSWORD` | `backend/src/db/oracle.js` | — (required) |
| `ORACLE_CONNECT_STRING` | `backend/src/db/oracle.js` | — (required) |
| `JWT_SECRET` | `backend/src/middleware/auth.js`, `routes/auth.js` | — (required) |
| `JWT_EXPIRES_IN` | `backend/src/routes/auth.js` | `1h` |
| `PORT` | `backend/src/server.js` | `5000` |
| `CLIENT_URL` | `backend/src/server.js` (CORS) | `http://localhost:3000` |
| `PYTHON_ML_URL` | `backend/src/services/mlService.js` | `http://localhost:5001` |
| `ML_REQUEST_TIMEOUT_MS` | `backend/src/services/mlService.js` | `10000` |

The backend loads `.env` via `dotenv` (see `backend/src/server.js`).

---

## 12. Oracle initialization

Run the SQL scripts **in order** from `database/` using SQL Developer or
SQL*Plus, as a user with privileges to create tables, sequences, packages, and
triggers:

1. `01_schema.sql` — tables, sequences, indexes.
2. `02_pkg_auth.sql` — `PKG_AUTH`.
3. `03_pkg_roadmap.sql` — `PKG_ROADMAP`.
4. `04_pkg_progress_triggers.sql` — `PKG_PROGRESS`, triggers, reporting procs.
5. `05_test_data.sql` — optional sample data and end-to-end checks.

Each script prints verification queries. Do not run scripts against a production
database.

---

## 13. Running the services

Start each service in its own terminal.

**Backend** (port 5000):

```bash
cd backend
npm start          # or: npm run dev  (nodemon)
```

**Frontend** (port 3000):

```bash
cd frontend
npm run dev
```

**Python ML service** (port 5001):

```bash
cd ml
python app.py            # trains a model on first run if none exists, then serves
# or, serve only (requires an existing ml/progress_model.joblib):
python app.py --serve
```

The ML service is optional for core tracking; if it is not running, the dashboard
classification section shows an "unavailable" state.

---

## 14. Running tests

**Backend** (Node.js built-in runner; auto-discovers `tests/*.test.js`):

```bash
cd backend
node --test
```

**Python ML service** (pytest):

```bash
cd ml
python -m pytest tests/ -v
```

**Frontend** (Vitest + React Testing Library):

```bash
cd frontend
npm test           # vitest run
npm run build      # production build
```

> No test connects to a live Oracle database or the live Python service; external
> calls are mocked.

---

## 15. API overview

All routes are under `/api`. Protected routes require
`Authorization: Bearer <JWT>`.

**Auth** (`/api/auth`)

- `POST /register` — create account, returns token + user.
- `POST /login` — authenticate, returns token + user.
- `GET /profile` — current user profile (auth).

**Roadmap** (`/api/roadmap`, auth)

- `POST /interest` — create interest + generate roadmap.
- `POST /interest/:interestId/regenerate` — regenerate roadmap.
- `POST /interest/:interestId/deactivate` — deactivate interest.
- `GET /all` — active roadmaps with progress.
- `GET /interests` — active interests.
- `GET /history` — roadmap history (all statuses).
- `GET /:id` — single roadmap with tasks and milestones.
- `POST /:id/advance-week` — advance or complete a roadmap.

**Progress** (`/api/progress`, auth)

- `GET /dashboard` — dashboard summary, streak, activity log.
- `GET /current-tasks` — current-week tasks across active roadmaps.
- `GET /tasks/:roadmapId/week/:weekNumber` — tasks for a week.
- `POST /task/:taskId/complete` — complete a task (returns celebration).
- `GET /milestones/:roadmapId` — milestones for a roadmap.
- `POST /milestone/:milestoneId/achieve` — achieve a milestone.
- `GET /weekly-message` — rule-based weekly message.
- `GET /history` — audit log with filters.
- `GET /analytics` — summary, weekly trend, roadmap comparison, overdue tasks.

**ML** (`/api/ml`, auth)

- `GET /progress-status` — derive features and return a classification; returns
  an explicit insufficient-data response when no active roadmaps exist.

Full request/response details are in [docs/API.md](docs/API.md).

---

## 16. Security measures

- **Password hashing** — bcrypt (`bcryptjs`) in the backend; only hashes are
  stored in Oracle.
- **JWT authentication** — signed with `JWT_SECRET`; default lifetime `1h`
  (`JWT_EXPIRES_IN`); verified by `middleware/auth.js`.
- **Uniform auth errors** — missing, expired, malformed, and invalid tokens all
  return `401` with a generic message.
- **Rate limiting** — `/api/auth/login` and `/api/auth/register` are limited to
  10 requests/minute per IP+route (in-memory, single-instance).
- **CORS** — restricted to `CLIENT_URL` (default `http://localhost:3000`).
- **Input validation** — `utils/validators.js` validates emails, roadmap inputs,
  and sanitizes client-facing Oracle error messages.
- **Least-privilege JWT payload** — the token carries `userId` and `fullName`
  only.
- **Parameterized PL/SQL** — all database access goes through PL/SQL procedures
  with bind variables (no string-concatenated SQL).

**Not implemented (see limitations):** refresh tokens, token revocation, and
`HttpOnly` cookie storage (tokens are kept in `localStorage`).

---

## 17. Known limitations and future work

**Implemented today**

- Rule-based roadmap generation, task/milestone tracking, streaks, history,
  analytics, JWT auth, rate limiting, and a prototype Decision Tree classifier.

**Limitations**

- The ML model is trained on **synthetic data**; its metrics are not real-world
  accuracy.
- The rate limiter is **in-memory** (resets on restart, not distributed).
- JWTs are stored in `localStorage` (XSS-exposed) and cannot be revoked before
  expiry.
- No refresh-token flow; re-login is required after expiry.
- No live Oracle/Python integration tests (external calls are mocked).
- The roadmap engine is **rule-based** and does not use any LLM.

**Possible future improvements**

- Replace synthetic labels with real learner outcomes and re-evaluate.
- Add refresh tokens and/or `HttpOnly` cookie storage.
- Add a distributed rate limiter (e.g., Redis).
- Add frontend tests for onboarding, milestones, and profile pages.
- Add end-to-end tests against a disposable Oracle instance.