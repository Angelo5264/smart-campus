"""Registro de clasificadores. Cada proceso cachea los artefactos (reiniciar la API tras reentrenar)."""
import json
import joblib
from functools import lru_cache
from ml.config import ARTIFACTS_DIR   # AJUSTAR

ALLOWED_MODELS = {"random_forest", "gradient_boosting"}
DEFAULT_MODEL = "random_forest"

class ModelUnavailable(Exception):
    pass

@lru_cache(maxsize=None)
def get_pipeline(name: str):
    if name not in ALLOWED_MODELS:
        raise ValueError(name)
    path = ARTIFACTS_DIR / f"{name}.joblib"
    if not path.exists():
        raise ModelUnavailable(f"Falta el artefacto {path.name}; entrene el modelo.")
    return joblib.load(path)   # solo artefactos creados por los scripts de ml/

@lru_cache(maxsize=None)
def get_metrics(name: str) -> dict:
    path = ARTIFACTS_DIR / f"{name}.json"
    if not path.exists():
        raise ModelUnavailable(f"Faltan las métricas de {name}.")
    return json.loads(path.read_text())

def predict_proba(name: str, df):
    return float(get_pipeline(name).predict_proba(df)[:, 1][0])
