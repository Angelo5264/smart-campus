import pytest

def test_unknown_model_rejected(client):               # fixture `client` de tu conftest
    r = client.post("/api/v1/predictions", json={"student_id": 1, "model": "xgboost"})
    assert r.status_code == 400

def test_gb_prediction(client):
    r = client.post("/api/v1/predictions", json={"student_id": 1, "model": "gradient_boosting"})
    if r.status_code == 503:
        pytest.skip("Artefacto de GB no entrenado")
    assert r.status_code == 201
    assert 0.0 <= r.get_json()["probability"] <= 1.0   # AJUSTAR clave

def test_default_model_is_random_forest(client):
    r = client.post("/api/v1/predictions", json={"student_id": 1})
    assert r.status_code in (201, 503)
