"""Pytest configuration: trains a model once for the test session."""

from __future__ import annotations

import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from train import train_and_evaluate  # noqa: E402


@pytest.fixture(scope="session")
def trained_model(tmp_path_factory):
    """Train a model once and save it into a temp dir for the session."""
    import model as model_mod

    tmpdir = tmp_path_factory.mktemp("mlmodel")
    model_path = os.path.join(tmpdir, "progress_model.joblib")

    clf = train_and_evaluate(save_model=False)
    # Point the module's MODEL_PATH at our temp location so app tests load it.
    model_mod.MODEL_PATH = model_path
    clf.save(model_path)

    # Reload via the public API to simulate a fresh service loading the model.
    loaded = model_mod.ProgressClassifier.load(model_path)
    return loaded


@pytest.fixture
def sample_on_track():
    return {
        "task_completion_pct": 0.90,
        "weekly_completion_rate": 1.0,
        "overdue_tasks": 0,
        "streak_count": 7,
        "milestone_completion_pct": 0.80,
        "progress_vs_planned": 1.1,
    }


@pytest.fixture
def sample_needs_attention():
    return {
        "task_completion_pct": 0.20,
        "weekly_completion_rate": 0.0,
        "overdue_tasks": 5,
        "streak_count": 0,
        "milestone_completion_pct": 0.10,
        "progress_vs_planned": 0.3,
    }
