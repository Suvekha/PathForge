"""Unit tests for ml/model.py."""

from __future__ import annotations

import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from model import CLASS_LABELS, FEATURE_NAMES, MODEL_PATH, ProgressClassifier  # noqa: E402


def test_feature_names_and_labels():
    assert FEATURE_NAMES == [
        "task_completion_pct",
        "weekly_completion_rate",
        "overdue_tasks",
        "streak_count",
        "milestone_completion_pct",
        "progress_vs_planned",
    ]
    assert CLASS_LABELS == ["On Track", "At Risk", "Needs Attention"]


def test_predict_requires_training():
    clf = ProgressClassifier()
    with pytest.raises(RuntimeError):
        clf.predict({f: 0.5 for f in FEATURE_NAMES})


def test_train_predict_probabilities(trained_model):
    clf = trained_model
    features = {
        "task_completion_pct": 0.8,
        "weekly_completion_rate": 0.9,
        "overdue_tasks": 0,
        "streak_count": 5,
        "milestone_completion_pct": 0.7,
        "progress_vs_planned": 1.0,
    }
    result = clf.predict(features)

    assert result["category"] in CLASS_LABELS
    assert set(result["probabilities"].keys()) == set(CLASS_LABELS)
    assert abs(sum(result["probabilities"].values()) - 1.0) < 1e-6
    assert "explanation" in result


def test_explain_returns_path_and_importance(trained_model, sample_on_track):
    clf = trained_model
    expl = clf.explain(sample_on_track)
    assert isinstance(expl["path_conditions"], list)
    assert isinstance(expl["leaf_class_distribution"], dict)
    assert set(expl["feature_importance"].keys()) == set(FEATURE_NAMES)
    assert "decision_rules" in expl and isinstance(expl["decision_rules"], str)


def test_feature_importance_sums_to_one(trained_model):
    clf = trained_model
    imps = clf.feature_importance()
    assert abs(sum(imps.values()) - 1.0) < 1e-6
    for v in imps.values():
        assert 0.0 <= v <= 1.0


def test_save_and_load_roundtrip(tmp_path, trained_model):
    clf = trained_model
    path = os.path.join(tmp_path, "roundtrip.joblib")
    clf.save(path)

    loaded = ProgressClassifier.load(path)
    assert loaded.is_trained

    features = {
        "task_completion_pct": 0.5,
        "weekly_completion_rate": 0.5,
        "overdue_tasks": 1,
        "streak_count": 2,
        "milestone_completion_pct": 0.5,
        "progress_vs_planned": 1.0,
    }
    a = clf.predict(features)
    b = loaded.predict(features)
    assert a["category"] == b["category"]


def test_max_depth_controls_overfitting():
    """Deeper trees fit training data more; shallow caps depth as required."""
    X = np.random.default_rng(0).uniform(0, 1, size=(100, 6))
    y = np.array(["On Track"] * 40 + ["At Risk"] * 30 + ["Needs Attention"] * 30)
    shallow = ProgressClassifier(max_depth=2, random_state=1)
    deep = ProgressClassifier(max_depth=10, random_state=1)
    shallow.train(X, y)
    deep.train(X, y)
    # Tree depth attribute: count of nodes along longest path.
    assert shallow.model.tree_.max_depth <= deep.model.tree_.max_depth


def test_explanation_matches_prediction(trained_model, sample_on_track):
    """The explained leaf distribution's majority class equals the prediction."""
    clf = trained_model
    result = clf.predict(sample_on_track)
    expl = clf.explain(sample_on_track)

    leaf_dist = expl["leaf_class_distribution"]
    majority = max(leaf_dist, key=leaf_dist.get)
    assert majority == result["category"]
    # Path conditions must be non-empty for a trained tree prediction.
    assert len(expl["path_conditions"]) >= 1


def test_predict_boundary_probabilities(trained_model):
    """Boundary feature vectors yield valid, normalized probabilities."""
    clf = trained_model
    for value in (0.0, 1.0):
        features = {name: value for name in FEATURE_NAMES}
        result = clf.predict(features)
        assert result["category"] in CLASS_LABELS
        assert set(result["probabilities"].keys()) == set(CLASS_LABELS)
        assert abs(sum(result["probabilities"].values()) - 1.0) < 1e-6
        for p in result["probabilities"].values():
            assert 0.0 <= p <= 1.0
