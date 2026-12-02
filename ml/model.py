"""Progress classification model for PathForge.

Wraps a scikit-learn DecisionTreeClassifier that classifies a learner's
progress into one of three categories: "On Track", "At Risk",
"Needs Attention".

The model is framework-agnostic: it only depends on scikit-learn, pandas,
numpy and joblib. It does not connect to Oracle and does not require the
Node.js backend.
"""

from __future__ import annotations

import os
from typing import Dict, List, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.tree import DecisionTreeClassifier, export_text, _tree
from sklearn.preprocessing import StandardScaler

# Ordered feature names. These mirror values derivable from the existing
# PathForge data model (see train.py and the schema under database/).
FEATURE_NAMES: List[str] = [
    "task_completion_pct",
    "weekly_completion_rate",
    "overdue_tasks",
    "streak_count",
    "milestone_completion_pct",
    "progress_vs_planned",
]

CLASS_LABELS: List[str] = ["On Track", "At Risk", "Needs Attention"]

MODEL_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "progress_model.joblib")


class ProgressClassifier:
    """Decision-tree based learner progress classifier."""

    def __init__(self, max_depth: int = 4, random_state: int = 42):
        self.max_depth = max_depth
        self.random_state = random_state
        self.model = DecisionTreeClassifier(
            max_depth=max_depth,
            random_state=random_state,
            class_weight="balanced",
        )
        self.scaler = StandardScaler()
        self.is_trained = False

    # ------------------------------------------------------------------ #
    # Training / persistence
    # ------------------------------------------------------------------ #
    def train(self, X: np.ndarray | pd.DataFrame, y: np.ndarray | pd.Series) -> "ProgressClassifier":
        X_arr = np.asarray(X, dtype=float)
        y_arr = np.asarray(y)
        self.scaler.fit(X_arr)
        X_scaled = self.scaler.transform(X_arr)
        self.model.fit(X_scaled, y_arr)
        self.is_trained = True
        return self

    def save(self, path: str = MODEL_PATH) -> str:
        if not self.is_trained:
            raise RuntimeError("Model is not trained yet. Call train() first.")
        joblib.dump(
            {
                "model": self.model,
                "scaler": self.scaler,
                "feature_names": FEATURE_NAMES,
                "class_labels": CLASS_LABELS,
                "max_depth": self.max_depth,
                "random_state": self.random_state,
            },
            path,
        )
        return path

    @classmethod
    def load(cls, path: str = MODEL_PATH) -> "ProgressClassifier":
        payload = joblib.load(path)
        instance = cls(max_depth=payload.get("max_depth", 4),
                       random_state=payload.get("random_state", 42))
        instance.model = payload["model"]
        instance.scaler = payload["scaler"]
        instance.is_trained = True
        return instance

    # ------------------------------------------------------------------ #
    # Prediction
    # ------------------------------------------------------------------ #
    def _feature_vector(self, features: Dict[str, float]) -> np.ndarray:
        row = []
        for name in FEATURE_NAMES:
            row.append(float(features.get(name, 0.0)))
        return np.array([row], dtype=float)

    def predict(self, features: Dict[str, float]) -> Dict:
        """Return category, probabilities and a short explanation."""
        if not self.is_trained:
            raise RuntimeError("Model is not trained yet. Call train() or load() first.")

        X = self._feature_vector(features)
        X_scaled = self.scaler.transform(X)

        pred = self.model.predict(X_scaled)[0]
        # sklearn returns the actual class label when y was strings.
        if isinstance(pred, str):
            category = pred
        else:
            pred_idx = int(pred)
            category = CLASS_LABELS[pred_idx] if 0 <= pred_idx < len(CLASS_LABELS) else str(pred)

        probs = {}
        if hasattr(self.model, "predict_proba"):
            proba = self.model.predict_proba(X_scaled)[0]
            probs = {str(cls): float(p) for cls, p in zip(self.model.classes_, proba)}

        explanation = self.explain(features)

        return {
            "category": category,
            "probabilities": probs,
            "explanation": explanation,
        }

    # ------------------------------------------------------------------ #
    # Explainability
    # ------------------------------------------------------------------ #
    def feature_importance(self) -> Dict[str, float]:
        if not self.is_trained:
            raise RuntimeError("Model is not trained yet.")
        importances = self.model.feature_importances_
        return {name: float(imp) for name, imp in zip(FEATURE_NAMES, importances)}

    def explain(self, features: Dict[str, float]) -> Dict:
        """Produce a human-readable explanation for a single prediction.

        Traces the path from the tree root to the leaf reached by the given
        feature vector and reports the split conditions along that path, plus
        the global feature importances.
        """
        if not self.is_trained:
            raise RuntimeError("Model is not trained yet.")

        tree = self.model.tree_
        feature = tree.feature
        threshold = tree.threshold

        X = self._feature_vector(features)
        X_scaled = self.scaler.transform(X)

        # Follow the decision path used by the tree internally.
        node_indicator = self.model.decision_path(X_scaled)
        leave_id = self.model.apply(X_scaled)[0]

        node_index = node_indicator.indices[node_indicator.indptr[0]: node_indicator.indptr[1]]

        conditions: List[str] = []
        for node_id in node_index:
            if node_id == leave_id:
                continue
            feat_idx = feature[node_id]
            if feat_idx == _tree.TREE_UNDEFINED:
                continue
            feat_name = FEATURE_NAMES[feat_idx]
            thr = threshold[node_id]
            # decision_path visits nodes; decide left/right by feature value.
            if X_scaled[0, feat_idx] <= thr:
                conditions.append(f"{feat_name} <= {thr:.3f} (go left)")
            else:
                conditions.append(f"{feat_name} > {thr:.3f} (go right)")

        leaf_value = tree.value[leave_id][0]
        total = leaf_value.sum()
        class_distribution = {}
        if total > 0:
            for cls, v in zip(self.model.classes_, leaf_value):
                class_distribution[str(cls)] = float(v / total)

        tree_text = export_text(
            self.model,
            feature_names=FEATURE_NAMES,
            max_depth=self.max_depth,
            decimals=3,
        )

        return {
            "path_conditions": conditions,
            "leaf_class_distribution": class_distribution,
            "feature_importance": self.feature_importance(),
            "decision_rules": tree_text,
        }
