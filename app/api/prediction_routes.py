from flask import Blueprint, jsonify, request
from sqlalchemy import select
from werkzeug.exceptions import NotFound
from app.extensions import session
from app.models import ModelRun, Prediction
from app.repositories.students import get_student
from app.schemas import pagination
from app.services.artifacts import classifier_name
from app.services.prediction_service import compare_predictions, predict, serialize_result

bp = Blueprint('predictions', __name__)


@bp.post('/predictions')
def create_prediction():
    return jsonify(predict(request.get_json())), 201


@bp.post('/predictions/compare')
def compare():
    return jsonify(compare_predictions(request.get_json())), 201


def student_predictions(student_id):
    name = classifier_name(request.args['model']) if 'model' in request.args else None
    get_student(student_id)
    query = select(Prediction).where(Prediction.student_id == student_id)
    if name:
        query = query.join(ModelRun).where(ModelRun.name == name)
    return query.order_by(Prediction.created_at.desc(), Prediction.id.desc())


@bp.get('/predictions/<int:student_id>')
def latest_prediction(student_id):
    row = session().scalar(student_predictions(student_id).limit(1))
    if row is None:
        raise NotFound('El estudiante aún no tiene predicciones para esta consulta')
    return jsonify(serialize_result(row))


@bp.get('/predictions/<int:student_id>/history')
def prediction_history(student_id):
    page, per_page = pagination(request.args)
    query = student_predictions(student_id)
    rows = session().scalars(query.offset((page - 1) * per_page).limit(per_page + 1)).all()
    return jsonify(items=[serialize_result(row) for row in rows[:per_page]],
                   page=page, per_page=per_page, has_next=len(rows) > per_page)
