# Cómo integrar Gradient Boosting

## 1. Entrenar
    docker compose exec api python -m ml.train_gradient_boosting
    docker compose restart api

## 2. Endpoint POST /predictions (app/)
En el handler, antes de predecir:

    from app.services.model_registry import (ALLOWED_MODELS, DEFAULT_MODEL,
                                             ModelUnavailable, predict_proba, get_metrics)
    body = request.get_json()
    model = body.get("model", DEFAULT_MODEL)
    if model not in ALLOWED_MODELS:
        return jsonify(error={"code": "invalid_model", "message": "Modelo no permitido"}), 400
    # el body sigue aceptando solo student_id|features|model; actualiza tu validación
    try:
        p = predict_proba(model, df)
    except ModelUnavailable as e:
        return jsonify(error={"code": "model_unavailable", "message": str(e)}), 503

Guarda `model_name=model` en la predicción y en `model_runs`.
GET /predictions/<id>?model=... debe filtrar por ese nombre (por defecto random_forest).

## 3. GET /models/metrics
Devuelve: {"classifiers": [get_metrics("random_forest"), get_metrics("gradient_boosting")], "clustering": {...}}

## 4. Frontend
- Usa <ModelSelector/> en /students/:id y pasa `model` a predict().
- Pon <ModelComparison/> en la página de métricas.

## 5. Documentación
Añade el comando de entrenamiento al README y las métricas reales a PROGRESS.md.
