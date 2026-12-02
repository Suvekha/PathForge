# ML Methodology

This document describes the Decision Tree progress classifier in `ml/`. It is a
**prototype** built on **synthetic data** and is documented honestly so it is not
mistaken for a validated predictive model.

## Model

- **Algorithm:** scikit-learn `DecisionTreeClassifier`.
- **Depth:** `max_depth = 4` (shallow, to stay interpretable and limit
  overfitting).
- **Class weighting:** `class_weight = "balanced"`.
- **Preprocessing:** `StandardScaler` fitted on the training features.
- **Random state:** `42` for reproducibility.
- **Library:** see `ml/requirements.txt` (scikit-learn, pandas, numpy, joblib,
  Flask, pytest).

The wrapper class is `ProgressClassifier` in `ml/model.py`. It exposes `train`,
`predict`, `explain`, `feature_importance`, `save`, and `load`.

## Input features

Six features, all derivable from the PathForge schema:

| Feature | Derivation |
|---------|-----------|
| `task_completion_pct` | done tasks / total tasks (`WEEKLY_TASKS`) |
| `weekly_completion_rate` | tasks done this week / tasks due this week |
| `overdue_tasks` | incomplete tasks past `due_date` |
| `streak_count` | `USERS.streak_count` |
| `milestone_completion_pct` | achieved milestones / total milestones |
| `progress_vs_planned` | `task_completion_pct` / planned ratio (null when no planned data) |

The Express route (`backend/src/routes/ml.js`) computes these from Oracle
PL/SQL results before calling the service.

## Output

- **Category:** one of `On Track`, `At Risk`, `Needs Attention`.
- **Probabilities:** per-class probability from `predict_proba` (sums to ~1).
- **Explanation:** the root-to-leaf decision path (split conditions), the leaf
  class distribution, global feature importances, and the exported tree text.

## Training data (synthetic)

`ml/train.py` generates a synthetic dataset because the existing installation has
too few learner records to train on. The generation is transparent and documented
in the script:

- Features are drawn from simple distributions (e.g., Beta, Poisson) shaped to
  resemble the real feature ranges.
- Labels are assigned with explicit rules:
  - `On Track` — `task_completion_pct >= 0.70` AND `overdue_tasks == 0` AND
    `streak_count >= 3`.
  - `Needs Attention` — `task_completion_pct < 0.40` OR `streak_count == 0` OR
    `overdue_tasks > 2`.
  - `At Risk` — everything else.
- ~5% label noise is injected so the tree learns a realistic boundary instead of
  memorizing deterministic rules.
- Default: 600 samples, 80/20 train/test stratified split.

## Honest interpretation of metrics

`train.py` prints accuracy, precision, recall, F1, a classification report, and a
confusion matrix. **These are measured on a held-out synthetic test set.**

- They demonstrate that the training and evaluation pipeline works.
- They **do not** represent real-world learner prediction performance.
- The label rules are a stand-in for real outcomes and must be replaced with real
  labels before any real-world claim is made.

## Explainability

Because the model is a shallow tree, each prediction is fully traceable:

- `explain()` follows `decision_path` / `apply` to the reached leaf and reports
  the split conditions along the path.
- `feature_importance()` returns the global Gini importances (sum to 1).
- The leaf class distribution shows the training composition at that leaf.

A test (`test_explanation_matches_prediction`) verifies the explained leaf's
majority class equals the predicted category.

## Edge cases handled

- Missing / non-numeric / non-finite (`NaN`, `inf`) features → `400` from the
  Flask service.
- No trained model / missing model file → `503` from `/health` and `/predict`.
- No active roadmaps → the Express route returns an explicit insufficient-data
  response and does **not** call the model (no fabricated classification).
- `progress_vs_planned` is reported as `null` when planned data is unavailable.

## Running and retraining

```bash
cd ml
python train.py     # regenerate synthetic data, train, evaluate, save model
python app.py       # train on first run if needed, then serve on :5001
```

## Limitations

- Synthetic data only; not a validated model.
- Shallow tree trades some expressiveness for interpretability.
- No live Oracle/Python integration tests (external calls are mocked in tests).