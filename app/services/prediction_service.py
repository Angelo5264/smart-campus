from datetime import timezone

import pandas as pd
from flask import current_app
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from werkzeug.exceptions import BadRequest

from app.extensions import session
from app.models import ModelRun, Prediction, ClusterAssignment
from app.repositories.students import get_student
from app.schemas import validate_features
from app.services.artifacts import artifact, classifier_name
from ml.model_registry import CLUSTER_MODEL, DEFAULT_CLASSIFIER, SUPERVISED_MODELS


def risk_level(probability, low, high):
    return 'LOW' if probability < low else 'HIGH' if probability >= high else 'MEDIUM'


def positive_student_id(value):
    if type(value) is not int or value <= 0:
        raise BadRequest('student_id debe ser entero positivo')
    return value


def predict(payload, name=DEFAULT_CLASSIFIER):
    if not isinstance(payload, dict):
        raise BadRequest('Envíe exclusivamente student_id o features')
    fields = set(payload)
    if name != CLUSTER_MODEL and 'model' in fields:
        name = classifier_name(payload['model'])
        fields.remove('model')
    if fields not in ({'student_id'}, {'features'}):
        raise BadRequest('Envíe exclusivamente student_id o features')
    if 'student_id' in fields:
        student_id = positive_student_id(payload['student_id'])
        features = get_student(student_id).features
    else:
        student_id = None
        features = payload['features']
    return persist([infer(name, student_id, features)])[0]


def compare_predictions(payload):
    if not isinstance(payload, dict) or set(payload) != {'student_id'}:
        raise BadRequest('Envíe exclusivamente student_id')
    student_id = positive_student_id(payload['student_id'])
    features = get_student(student_id).features
    # Complete all inferences before writing any rows.
    results = [infer(name, student_id, features) for name in SUPERVISED_MODELS]
    return {'student_id': student_id, 'predictions': persist(results)}


def infer(name, student_id, features):
    bundle = artifact(name)
    metadata = bundle['metadata']
    pipeline = bundle['pipeline']
    validate_features(features, metadata['schema'])
    frame = pd.DataFrame([features])[metadata['features']]
    result = {'student_id': student_id, 'model': name, 'model_version': metadata['model_version'],
              'prediction_type': 'experimental', 'prediction_mode': 'EXPERIMENTAL',
              'scope': 'UCI Portugal; no validado para Piura; requiere información del segundo semestre'}
    if name == CLUSTER_MODEL:
        result.update(cluster=int(pipeline.predict(frame)[0]), interpretation='Perfil académico, no nivel de riesgo')
    else:
        probability = float(pipeline.predict_proba(frame)[0, list(pipeline.classes_).index(1)])
        label = int(pipeline.predict(frame)[0])
        low, high = current_app.config['RISK_LOW_THRESHOLD'], current_app.config['RISK_HIGH_THRESHOLD']
        result.update(dropout_probability=probability, predicted_class=label,
                      predicted_label='Dropout' if label == 1 else 'Graduate',
                      risk_level=risk_level(probability, low, high),
                      thresholds={'low': low, 'high': high, 'status': 'PROVISIONAL'},
                      probability_scope='Dropout vs Graduate; Enrolled excluido; probabilidad no calibrada')
    return result, metadata['metrics']


def model_run(db, name, version, metrics):
    query = select(ModelRun).where(ModelRun.name == name, ModelRun.version == version)
    run = db.scalar(query)
    if run is None:
        # A savepoint isolates conflicts between concurrent first uses of a model version.
        try:
            with db.begin_nested():
                run = ModelRun(name=name, version=version, metrics=metrics)
                db.add(run)
                db.flush()
        except IntegrityError:
            run = db.execute(query).scalar_one()
    return run


def persist(results):
    db = session()
    records = []
    for result, metrics in results:
        run = model_run(db, result['model'], result['model_version'], metrics)
        table = ClusterAssignment if result['model'] == CLUSTER_MODEL else Prediction
        records.append(table(student_id=result['student_id'], model_run_id=run.id, result=result))
    db.add_all(records)
    db.commit()
    return [serialize_result(record) for record in records]


def serialize_result(record):
    timestamp = record.created_at
    timestamp = timestamp.replace(tzinfo=timezone.utc) if timestamp.tzinfo is None else timestamp.astimezone(timezone.utc)
    return {**record.result, 'id': record.id, 'created_at': timestamp.isoformat()}
