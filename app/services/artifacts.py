import json
import re
from functools import lru_cache
from pathlib import Path
from pickle import UnpicklingError

import joblib
from flask import current_app
from werkzeug.exceptions import BadRequest, ServiceUnavailable

from ml.model_registry import COMPARISON_DIRECTORY, DEFAULT_CLASSIFIER, MODEL_NAMES, SUPERVISED_MODELS


def classifier_name(value):
    if value not in SUPERVISED_MODELS:
        raise BadRequest(f'Modelo inválido. Opciones: {", ".join(SUPERVISED_MODELS)}')
    return value


@lru_cache(maxsize=16)
def load_artifact(directory, name):
    if name not in MODEL_NAMES:
        raise ValueError(f'Modelo no registrado: {name}')
    try:
        root = Path(directory)
        metadata = json.loads((root / f'{name}.json').read_text())
        version = metadata['model_version']
        if metadata['model'] != name or not re.fullmatch(r'[a-zA-Z0-9_-]+', version):
            raise ValueError('Invalid model metadata')
        bundle = joblib.load(root / f'{name}-{version}.joblib')
        pipeline = bundle['pipeline']
        if (bundle['metadata'] != metadata or not callable(getattr(pipeline, 'predict', None))
                or (name in SUPERVISED_MODELS and not callable(getattr(pipeline, 'predict_proba', None)))):
            raise ValueError('Invalid artifact bundle')
        return bundle
    except (OSError, ValueError, TypeError, KeyError, EOFError, UnpicklingError, ImportError, AttributeError) as error:
        raise ServiceUnavailable(f'Predicción no disponible ({name}): entrene el modelo y reinicie la API') from error


def artifact(name, *, benchmark=False):
    directory = Path(current_app.config['ARTIFACT_DIR'])
    if benchmark and name == DEFAULT_CLASSIFIER:
        directory /= COMPARISON_DIRECTORY
    return load_artifact(directory, name)


def available_metadata(name, *, benchmark=False):
    try:
        return artifact(name, benchmark=benchmark)['metadata']
    except ServiceUnavailable:
        return None
