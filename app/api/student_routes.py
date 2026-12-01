from flask import Blueprint, jsonify, request
from app.extensions import session
from app.schemas import pagination
from app.repositories.students import get_student, serialize
from app.repositories.academic_filters import parse_filters, list_students

bp = Blueprint('students', __name__)

@bp.get('/students')
def students():
    page, per_page = pagination(request.args)
    filters = parse_filters(request.args)
    return jsonify(list_students(session(), page, per_page, filters))

@bp.get('/students/<int:student_id>')
def student(student_id):
    return jsonify(serialize(get_student(student_id)))
