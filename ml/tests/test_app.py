"""Endpoint tests for ml/app.py using the Flask test client."""

from __future__ import annotations

import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import app as app_mod  # noqa: E402


@pytest.fixture
def client(monkeypatch, trained_model):
    """Flask test client backed by the session-trained model."""
    app_mod.classifier = trained_model
    app_mod.app.config["TESTING"] = True
    return app_mod.app.test_client()


def test_health_ready(client):
    resp = client.get("/health")
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["model_loaded"] is True
    assert data["trained"] is True


def test_predict_on_track(client, sample_on_track):
    resp = client.post("/predict", json=sample_on_track)
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["category"] in {"On Track", "At Risk", "Needs Attention"}
    assert set(data["probabilities"].keys()) == {
        "On Track", "At Risk", "Needs Attention",
    }
    assert "input_features" in data
    assert "explanation" in data
    assert isinstance(data["explanation"]["path_conditions"], list)


def test_predict_needs_attention(client, sample_needs_attention):
    resp = client.post("/predict", json=sample_needs_attention)
    assert resp.status_code == 200
    data = resp.get_json()
    assert data["category"] in {"On Track", "At Risk", "Needs Attention"}


def test_predict_missing_features(client):
    resp = client.post("/predict", json={"task_completion_pct": 0.5})
    assert resp.status_code == 400
    data = resp.get_json()
    assert "missing" in data
    assert "required" in data


def test_predict_non_numeric(client):
    bad = {
        "task_completion_pct": "not-a-number",
        "weekly_completion_rate": 0.5,
        "overdue_tasks": 0,
        "streak_count": 2,
        "milestone_completion_pct": 0.5,
        "progress_vs_planned": 1.0,
    }
    resp = client.post("/predict", json=bad)
    assert resp.status_code == 400


def test_feature_importance_endpoint(client):
    resp = client.get("/feature-importance")
    assert resp.status_code == 200
    data = resp.get_json()
    assert set(data.keys()) == {
        "task_completion_pct",
        "weekly_completion_rate",
        "overdue_tasks",
        "streak_count",
        "milestone_completion_pct",
        "progress_vs_planned",
    }
    assert abs(sum(data.values()) - 1.0) < 1e-6


def test_predict_rejects_nan(client, sample_on_track):
    bad = dict(sample_on_track)
    bad["task_completion_pct"] = "nan"
    resp = client.post("/predict", json=bad)
    assert resp.status_code == 400
    assert "finite" in resp.get_json()["error"].lower()


def test_predict_rejects_inf(client, sample_on_track):
    bad = dict(sample_on_track)
    bad["streak_count"] = "inf"
    resp = client.post("/predict", json=bad)
    assert resp.status_code == 400
    assert "finite" in resp.get_json()["error"].lower()


def test_predict_boundary_values(client):
    """All-zero and all-one feature vectors produce valid probabilities."""
    for value in (0, 1):
        payload = {
            "task_completion_pct": value,
            "weekly_completion_rate": value,
            "overdue_tasks": value,
            "streak_count": value,
            "milestone_completion_pct": value,
            "progress_vs_planned": value,
        }
        resp = client.post("/predict", json=payload)
        assert resp.status_code == 200
        data = resp.get_json()
        assert data["category"] in {"On Track", "At Risk", "Needs Attention"}
        assert abs(sum(data["probabilities"].values()) - 1.0) < 1e-6


def test_health_reports_model_not_ready(monkeypatch, tmp_path):
    """When no model file exists and none is loaded, /health returns 503."""
    import app as app_mod
    from model import ProgressClassifier

    monkeypatch.setattr(app_mod, "classifier", ProgressClassifier())
    monkeypatch.setattr(app_mod, "MODEL_PATH", str(tmp_path / "does_not_exist.joblib"))

    app_mod.app.config["TESTING"] = True
    client = app_mod.app.test_client()

    resp = client.get("/health")
    assert resp.status_code == 503
    data = resp.get_json()
    assert data["model_loaded"] is False
    assert data["status"] == "model_not_ready"


def test_predict_reports_model_not_ready(monkeypatch, tmp_path, sample_on_track):
    """Predicting with no trained model returns an understandable 503."""
    import app as app_mod
    from model import ProgressClassifier

    monkeypatch.setattr(app_mod, "classifier", ProgressClassifier())
    monkeypatch.setattr(app_mod, "MODEL_PATH", str(tmp_path / "does_not_exist.joblib"))

    app_mod.app.config["TESTING"] = True
    client = app_mod.app.test_client()

    resp = client.post("/predict", json=sample_on_track)
    assert resp.status_code == 503
    assert "not trained" in resp.get_json()["error"].lower()
