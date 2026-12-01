from flask import Blueprint, jsonify, request
from sqlalchemy import select, func
from app.extensions import session
from app.models import Student, Prediction, ClusterAssignment
from app.services.artifacts import artifact, available_metadata
from ml.model_registry import CLUSTER_MODEL, DEFAULT_CLASSIFIER, MODEL_NAMES, SUPERVISED_MODELS

bp = Blueprint('analytics', __name__)

@bp.get('/analytics/summary')
def summary():
    db = session()
    return jsonify(students=db.scalar(select(func.count(Student.id))),
                   observed_targets=dict(db.execute(select(Student.target, func.count()).group_by(Student.target)).all()),
                   predictions=db.scalar(select(func.count(Prediction.id))),
                   cluster_assignments=db.scalar(select(func.count(ClusterAssignment.id))),
                   prediction_mode='EXPERIMENTAL')

@bp.get('/models/metrics')
def metrics():
    if request.args.get('availability') == 'partial':
        return jsonify({name: available_metadata(name) for name in MODEL_NAMES})
    legacy = {name: artifact(name)['metadata'] for name in (DEFAULT_CLASSIFIER, CLUSTER_MODEL)}
    return jsonify({**legacy, **{
        name: available_metadata(name) for name in SUPERVISED_MODELS if name != DEFAULT_CLASSIFIER
    }})


@bp.get('/models/comparison')
def comparison():
    entries = {}
    for name in SUPERVISED_MODELS:
        metadata = available_metadata(name, benchmark=True)
        if metadata:
            entries[name] = {key: value for key, value in metadata.items() if key != 'schema'}
        else:
            entries[name] = None
    available = [entry for entry in entries.values() if entry]
    # Match the ordered source rows, target definition and original input columns.
    partitions = {
        (entry['dataset_sha256'], entry['split']['id'], tuple(entry['features']), entry['split']['positive_class'])
        for entry in available if entry.get('split', {}).get('id')
    }
    comparable = (len(available) == len(SUPERVISED_MODELS) and len(partitions) == 1
                  and all(entry.get('split', {}).get('id') for entry in available))
    return jsonify(
        models=entries, comparable=comparable,
        split=available[0]['split'] if comparable else None,
        positive_class='Dropout',
        priority_metrics=['recall', 'f1', 'roc_auc'],
        random_forest_source='benchmark_refit',
        timing_scope='training_seconds: final fit; inference_seconds: batch predict and predict_proba',
    )
