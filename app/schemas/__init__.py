import math
from werkzeug.exceptions import BadRequest


def validate_features(features, schema):
    if not isinstance(features, dict) or set(features) != set(schema):
        raise BadRequest('features debe contener exactamente las 36 columnas originales de UCI; consulte el detalle del estudiante')
    for column, rule in schema.items():
        value = features[column]
        if type(value) not in (int, float) or (isinstance(value, float) and not math.isfinite(value)):
            raise BadRequest(f'{column}: se requiere un número finito, sin valores nulos')
        if rule['integer'] and value % 1:
            raise BadRequest(f'{column}: se requiere un entero')
        if rule.get('categories') is not None and value not in rule['categories']:
            raise BadRequest(f'{column}: código categórico desconocido')
        if not rule['min'] <= value <= rule['max']:
            raise BadRequest(f'{column}: fuera del rango observado del dataset de demostración')
    return features


def pagination(args):
    try:
        page = int(args.get('page', 1))
        per_page = int(args.get('per_page', 20))
    except ValueError:
        raise BadRequest('Paginación inválida')
    if page < 1 or not 1 <= per_page <= 100:
        raise BadRequest('page >= 1; per_page entre 1 y 100')
    return page, per_page
