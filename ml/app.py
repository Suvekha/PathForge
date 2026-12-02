"""Flask ML service for PathForge learner progress classification.

Endpoints:
    GET  /health            - service health + model readiness
    POST /predict           - classify learner progress features
    GET  /feature-importance - global feature importances (if trained)

Run:
    python app.py           # trains + serves if no saved model exists
    python app.py --serve   # serve only (requires a saved model)

The service is independent of the Node.js backend and Oracle. It loads the
model produced by ml/train.py (ml/progress_model.joblib).
"""

from __future__ import annotations

import argparse
import math
import os
import sys

from flask import Flask, jsonify, request

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from model import FEATURE_NAMES, MODEL_PATH, ProgressClassifier

app = Flask(__name__)

classifier = ProgressClassifier()


def _ensure_trained() -> bool:
    global classifier
    if classifier.is_trained:
        return True
    if os.path.exists(MODEL_PATH):
        try:
            classifier = ProgressClassifier.load(MODEL_PATH)
            return True
        except Exception:  # pragma: no cover - load failure path
            classifier = ProgressClassifier()
            return False
    return False


@app.get("/health")
def health():
    ready = _ensure_trained()
    return jsonify(
        {
            "status": "ok" if ready else "model_not_ready",
            "model_loaded": ready,
            "model_path": MODEL_PATH,
            "trained": classifier.is_trained,
        }
    ), 200 if ready else 503


@app.post("/predict")
def predict():
    if not _ensure_trained():
        return jsonify(
            {
                "error": "Model not trained. Run ml/train.py first, then start the service.",
            }
        ), 503

    payload = request.get_json(silent=True) or {}
    missing = [f for f in FEATURE_NAMES if f not in payload]
    if missing:
        return jsonify(
            {
                "error": "Missing required features",
                "missing": missing,
                "required": FEATURE_NAMES,
            }
        ), 400

    try:
        features = {f: float(payload[f]) for f in FEATURE_NAMES}
    except (TypeError, ValueError) as exc:
        return jsonify({"error": "All features must be numeric", "detail": str(exc)}), 400

    if not all(math.isfinite(v) for v in features.values()):
        return jsonify({"error": "All features must be finite numbers"}), 400

    result = classifier.predict(features)
    result["input_features"] = features
    return jsonify(result), 200


@app.get("/feature-importance")
def feature_importance():
    if not _ensure_trained():
        return jsonify({"error": "Model not trained"}), 503
    return jsonify(classifier.feature_importance()), 200


def main() -> None:
    parser = argparse.ArgumentParser(description="PathForge ML service")
    parser.add_argument(
        "--serve",
        action="store_true",
        help="Only serve; require an already-trained model.",
    )
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=5001)
    parser.add_argument("--no-train", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()

    if not args.serve:
        # Train + save a model on startup if none exists, so the service is
        # immediately usable out of the box.
        if not os.path.exists(MODEL_PATH):
            print("No saved model found. Training a new one...")
            sys.argv = [sys.argv[0]]  # avoid train.py re-parsing args
            from train import train_and_evaluate

            train_and_evaluate(save_model=True)
        classifier = ProgressClassifier.load(MODEL_PATH)

    app.run(host=args.host, port=args.port, debug=False)


if __name__ == "__main__":
    main()
