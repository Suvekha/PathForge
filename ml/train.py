"""Training script for the PathForge progress classifier.

Generates a transparent, documented synthetic dataset derived from the
features available in the existing PathForge data model, trains a
DecisionTreeClassifier, evaluates it (accuracy, precision, recall, F1,
confusion matrix), and persists the trained model to ml/progress_model.joblib.

IMPORTANT: The dataset is fully synthetic. It is used only because the
existing PathForge installation contains too few learner records to train a
model. Results on synthetic data do NOT represent real learner outcomes.
The label-generation rules below are documented so they can be replaced with
real labels once production data exists.
"""

from __future__ import annotations

import os
import sys

import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import train_test_split

# Allow running both as `python ml/train.py` and `python -m ml.train`.
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from model import FEATURE_NAMES, CLASS_LABELS, MODEL_PATH, ProgressClassifier

RANDOM_STATE = 42
N_SAMPLES = 600
TEST_SIZE = 0.20
MAX_DEPTH = 4


def _clip01(value: float) -> float:
    return float(min(1.0, max(0.0, value)))


def generate_synthetic_data(n_samples: int = N_SAMPLES, random_state: int = RANDOM_STATE):
    """Generate a synthetic learner-progress dataset.

    Each row represents one learner aggregated over their active roadmap.
    Features are derivable from the existing PathForge schema:

        task_completion_pct       -> done tasks / total tasks (WEEKLY_TASKS)
        weekly_completion_rate    -> tasks done this week / tasks due this week
        overdue_tasks             -> count of incomplete tasks past due_date
        streak_count              -> USERS.streak_count
        milestone_completion_pct  -> achieved milestones / total milestones
        progress_vs_planned       -> task_completion_pct / (current_week/total_weeks)

    Label rules (documented and transparent):

        * "On Track":       task_completion_pct >= 0.70 AND overdue_tasks == 0
                            AND streak_count >= 3
        * "Needs Attention":task_completion_pct < 0.40 OR streak_count == 0
                            OR overdue_tasks > 2
        * "At Risk":        everything else

    A small amount of label noise (~5%) is injected so the tree learns a
    realistic decision boundary rather than memorising deterministic rules.
    """
    rng = np.random.default_rng(random_state)

    task_pct = rng.beta(3, 2, size=n_samples)          # skewed toward completion
    weekly_rate = rng.beta(2, 2, size=n_samples)
    overdue = rng.poisson(lam=1.2, size=n_samples).astype(int)
    streak = rng.integers(0, 14, size=n_samples)
    milestone_pct = rng.beta(2, 3, size=n_samples)     # milestones lag tasks
    planned_ratio = task_pct / rng.uniform(0.2, 1.0, size=n_samples)
    planned_ratio = np.clip(planned_ratio, 0.0, 2.0)

    labels = []
    for i in range(n_samples):
        tp = task_pct[i]
        od = overdue[i]
        st = streak[i]

        if tp >= 0.70 and od == 0 and st >= 3:
            label = "On Track"
        elif tp < 0.40 or st == 0 or od > 2:
            label = "Needs Attention"
        else:
            label = "At Risk"
        labels.append(label)

    labels = np.array(labels)

    # Inject ~5% label noise to avoid a perfectly deterministic target.
    n_noise = int(0.05 * n_samples)
    noise_idx = rng.choice(n_samples, size=n_noise, replace=False)
    alternatives = np.array(CLASS_LABELS)
    for idx in noise_idx:
        current = labels[idx]
        others = alternatives[alternatives != current]
        labels[idx] = rng.choice(others)

    X = pd.DataFrame(
        {
            "task_completion_pct": task_pct,
            "weekly_completion_rate": weekly_rate,
            "overdue_tasks": overdue,
            "streak_count": streak,
            "milestone_completion_pct": milestone_pct,
            "progress_vs_planned": planned_ratio,
        }
    )

    return X, labels


def train_and_evaluate(
    n_samples: int = N_SAMPLES,
    test_size: float = TEST_SIZE,
    random_state: int = RANDOM_STATE,
    max_depth: int = MAX_DEPTH,
    save_model: bool = True,
) -> ProgressClassifier:
    X, y = generate_synthetic_data(n_samples=n_samples, random_state=random_state)

    print(f"Generated {n_samples} synthetic learner records.")
    print("Class distribution:")
    print(pd.Series(y).value_counts().to_string())
    print()

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=random_state, stratify=y
    )

    clf = ProgressClassifier(max_depth=max_depth, random_state=random_state)
    clf.train(X_train, y_train)

    y_pred = clf.model.predict(clf.scaler.transform(X_test))

    acc = accuracy_score(y_test, y_pred)
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_test, y_pred, average="weighted", zero_division=0
    )

    print("=== Evaluation (synthetic test set) ===")
    print(f"Accuracy : {acc:.4f}")
    print(f"Precision: {precision:.4f}")
    print(f"Recall   : {recall:.4f}")
    print(f"F1-score : {f1:.4f}")
    print()
    print("=== Classification report ===")
    print(classification_report(y_test, y_pred, zero_division=0))
    print("=== Confusion matrix ===")
    print(confusion_matrix(y_test, y_pred, labels=CLASS_LABELS))
    print()
    print("=== Feature importances ===")
    for name, imp in clf.feature_importance().items():
        print(f"  {name:<28} {imp:.4f}")

    if save_model:
        clf.save(MODEL_PATH)
        print(f"\nModel saved to {MODEL_PATH}")

    return clf


if __name__ == "__main__":
    train_and_evaluate()
