# API Reference

Base URL: `http://localhost:5000/api`

All responses are JSON. Protected routes require a header:

```
Authorization: Bearer <JWT>
```

Error responses use the shape `{ "success": false, "message": "..." }` unless
noted otherwise. The ML endpoint has additional fields described below.

---

## Auth — `/api/auth`

### POST `/register`
Create an account.

Request body:
```json
{ "fullName": "Ada Lovelace", "email": "ada@example.com", "password": "secret1" }
```
Responses:
- `201` `{ success, message, token, user: { userId, fullName, email } }`
- `400` validation error (name/email/password)
- `409` email already registered
- `500` server error
- `429` rate limit exceeded

### POST `/login`
Authenticate.

Request body:
```json
{ "email": "ada@example.com", "password": "secret1" }
```
Responses:
- `200` `{ success, message, token, user: { userId, fullName, email } }`
- `400` validation error
- `401` invalid credentials / deactivated account
- `429` rate limit exceeded
- `500` server error

### GET `/profile`  *(auth)*
Return the current user's profile.

- `200` `{ success, user: { userId, fullName, email, created_at, last_login, streak_count, total_tasks_done, total_interests } }`
- `404` user not found
- `500` server error

---

## Roadmap — `/api/roadmap`  *(all auth)*

### POST `/interest`
Create an interest and generate its roadmap.

Request body:
```json
{
  "interestName": "Python",
  "skillLevel": "beginner",
  "targetWeeks": 8,
  "depthAnswers": { "goal": "...", "style": "...", "depth": "...", "time": "..." }
}
```
- `201` `{ success, message, roadmap, interestId }`
- `400` validation error
- `409` an active roadmap already exists for this interest
- `500` server error

### POST `/interest/:interestId/regenerate`
Regenerate an interest's roadmap (pauses the previous active roadmap).

Request body (all optional except `targetWeeks`):
```json
{ "skillLevel": "intermediate", "targetWeeks": 12, "depthAnswers": { } }
```
- `200` `{ success, message, roadmap, roadmapId }`
- `400` validation error
- `404` interest not found
- `409` interest is deactivated
- `500` server error

### POST `/interest/:interestId/deactivate`
Deactivate an interest and pause its active roadmap.

- `200` `{ success, message, status }`
- `400` invalid id
- `404` interest not found
- `500` server error

### GET `/all`
List active roadmaps with progress.

- `200` `{ success, roadmaps, count }`

### GET `/interests`
List the user's active interests.

- `200` `{ success, interests }`

### GET `/history`
List roadmap history across all statuses.

- `200` `{ success, history }`

### GET `/:id`
Get one roadmap with its tasks and milestones.

- `200` `{ success, roadmap, tasks, milestones }`
- `400` invalid id
- `404` roadmap not found
- `500` server error

### POST `/:id/advance-week`
Advance a roadmap one week, or complete it on the final week.

- `200` `{ success, message, status, currentWeek, totalWeeks }`
  (`status` is one of `ADVANCED`, `COMPLETED`, `ALREADY_COMPLETED`, `PAUSED`)
- `400` invalid id / validation error
- `404` roadmap not found
- `500` server error

---

## Progress — `/api/progress`  *(all auth)*

### GET `/dashboard`
Dashboard summary, streak, and recent activity.

- `200` `{ success, dashboard: { roadmaps, streak, totalDone, activityLog } }`

### GET `/current-tasks`
Current-week tasks across active roadmaps.

- `200` `{ success, tasks }`

### GET `/tasks/:roadmapId/week/:weekNumber`
Tasks for a specific week.

- `200` `{ success, found, tasks }`
- `400` invalid parameters
- `404` roadmap not found

### POST `/task/:taskId/complete`
Mark a task complete.

Request body:
```json
{ "taskTitle": "Optional display title" }
```
- `200` `{ success, message, alreadyDone, celebration, streak, allWeekDone }`
- `400` invalid task id
- `404` task not found (or not owned)
- `500` server error

### GET `/milestones/:roadmapId`
Milestones for a roadmap.

- `200` `{ success, found, milestones }`
- `400` invalid id
- `404` roadmap not found

### POST `/milestone/:milestoneId/achieve`
Mark a milestone achieved.

Request body:
```json
{ "milestoneTitle": "Optional display title" }
```
- `200` `{ success, message, alreadyDone, celebration }`
- `400` invalid id
- `404` milestone not found
- `500` server error

### GET `/weekly-message`
Rule-based weekly message.

- `200` `{ success, message }`

### GET `/history`
Audit log with optional filters.

Query parameters: `actionType`, `roadmapId`, `limit` (default 100).

- `200` `{ success, logs }`

### GET `/analytics`
Summary, weekly trend, roadmap comparison, and overdue tasks.

- `200` `{ success, analytics: { summary, weeklyTrend, roadmapComparison, overdueTasks } }`

---

## ML — `/api/ml`  *(auth)*

### GET `/progress-status`
Derive six features from Oracle and classify progress.

**Normal response (200):**
```json
{
  "success": true,
  "userId": 7,
  "roadmapsAnalyzed": 2,
  "insufficientData": false,
  "insufficientDataReason": null,
  "features": {
    "task_completion_pct": 0.65,
    "weekly_completion_rate": 0.5,
    "overdue_tasks": 1,
    "streak_count": 4,
    "milestone_completion_pct": 0.5,
    "progress_vs_planned": 1.2
  },
  "prediction": { "category": "On Track", "probabilities": { "On Track": 0.8, "At Risk": 0.15, "Needs Attention": 0.05 } },
  "explanation": { "path_conditions": ["..."], "leaf_class_distribution": {}, "feature_importance": {}, "decision_rules": "..." }
}
```

**Insufficient data (200)** — returned when no active roadmaps exist; the Python
service is **not** called:
```json
{
  "success": true,
  "userId": 7,
  "roadmapsAnalyzed": 0,
  "insufficientData": true,
  "insufficientDataReason": "no_active_roadmaps",
  "features": { "task_completion_pct": 0, "weekly_completion_rate": 0, "overdue_tasks": 0, "streak_count": 0, "milestone_completion_pct": 0, "progress_vs_planned": null },
  "message": "No active roadmaps found. Add an interest to get a progress classification."
}
```

Other responses:
- `500` unexpected server error
- `502` invalid response from the ML service
- `503` ML service unavailable or request timed out

---

## Python ML service (direct, port 5001)

These are internal endpoints used by the Express backend.

- `GET /health` — `{ status, model_loaded, model_path, trained }` (`200` ready,
  `503` model not ready).
- `POST /predict` — body is the six features; returns
  `{ category, probabilities, explanation, input_features }`. Returns `400` for
  missing/non-numeric/non-finite features and `503` when no model is loaded.
- `GET /feature-importance` — `{ feature: importance, ... }` (`503` if not
  trained).