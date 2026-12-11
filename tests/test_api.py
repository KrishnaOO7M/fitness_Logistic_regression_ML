import pytest
from fastapi.testclient import TestClient

from backend.main import create_app
from backend.train import train
from scripts.demo_data import generate


@pytest.fixture(scope="module")
def client(tmp_path_factory):
    root = tmp_path_factory.mktemp("fitness")
    csv = root / "demo.csv"
    artifact = root / "model.joblib"
    generate(csv)
    train(csv, artifact, "synthetic")
    with TestClient(create_app(artifact)) as test_client:
        yield test_client


CHECK_IN = {"Age": 28, "Daily_Steps": 7100, "Sleep_Hours": 7.2,
            "Workout_Hours": 1.1, "Water_Intake_Liters": 2.4,
            "Diet_Type": "Moderate", "Stress_Level": "Medium"}


def test_comparison_uses_same_model_for_both_inputs(client):
    result = client.post("/api/compare", json={"baseline": CHECK_IN, "scenario": CHECK_IN})
    assert result.status_code == 200
    data = result.json()
    assert data["baseline"] == data["scenario"]
    assert data["baseline"]["label"] in [0, 1]
    info = client.get("/api/model").json()
    assert data["model_id"] == info["report"]["id"]
    assert info["report"]["source"] == "synthetic"


def test_rejects_invalid_input(client):
    result = client.post("/api/compare", json={
        "baseline": CHECK_IN, "scenario": {**CHECK_IN, "Sleep_Hours": 25}})
    assert result.status_code == 422


def test_flags_extrapolation(client):
    result = client.post("/api/compare", json={
        "baseline": CHECK_IN, "scenario": {**CHECK_IN, "Daily_Steps": 80000}})
    assert "Daily_Steps" in result.json()["scenario"]["outside_training_range"]


def test_comparison_uses_exact_age_and_rejects_mixed_ages(client):
    body = {"baseline": {**CHECK_IN, "Age": 20}, "scenario": {**CHECK_IN, "Age": 20}}
    result = client.post("/api/compare", json=body).json()
    assert result["cohort"]["age"] == 20
    assert result["cohort"]["sample_size"] == 72
    assert result["cohort"]["benchmarks"]["Daily_Steps"]["count"] == 72
    body["scenario"]["Age"] = 21
    assert client.post("/api/compare", json=body).status_code == 422


def test_unseen_age_has_no_benchmark_or_prediction(client):
    body = {"baseline": {**CHECK_IN, "Age": 100}, "scenario": {**CHECK_IN, "Age": 100}}
    result = client.post("/api/compare", json=body).json()
    assert result["cohort"]["sample_size"] == 0
    assert result["cohort"]["benchmarks"] == {}
    assert result["baseline"]["label"] is None


def test_missing_model(tmp_path):
    with TestClient(create_app(tmp_path / "missing.joblib")) as client:
        assert client.get("/api/model").json()["available"] is False
        assert client.post("/api/compare", json={
            "baseline": CHECK_IN, "scenario": CHECK_IN}).status_code == 503
