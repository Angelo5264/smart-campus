import json
import math
from pathlib import Path

import pandas as pd
import pytest
from sqlalchemy import func, inspect, select

from app.extensions import session
from app.models import ModelRun, Prediction, Student
from app.services import artifacts
from ml.common import ARTIFACT_DIR, DATA_PATH
from ml.model_registry import DEFAULT_CLASSIFIER, SUPERVISED_MODELS


@pytest.fixture()
def features():
    if not DATA_PATH.is_file():
        pytest.skip('Prepare el CSV UCI 697 para verificar los clasificadores')
    return pd.read_csv(DATA_PATH, nrows=1).drop(columns='Target').iloc[0].to_dict()


@pytest.fixture()
def student_id(app, features):
    with app.app_context():
        db = session()
        row = Student(features=features, source_key='classifier-test:0', target='Graduate')
        db.add(row)
        db.commit()
        return row.id


@pytest.fixture()
def trained_models():
    if not all((ARTIFACT_DIR / f'{name}.json').exists() for name in SUPERVISED_MODELS):
        pytest.skip('Entrene los cuatro clasificadores antes de comprobar sus artefactos')


@pytest.mark.parametrize('name', SUPERVISED_MODELS)
def test_classifier_selection_features_and_persistence(app, client, student_id, features, trained_models, name):
    selected = client.post('/api/v1/predictions', json={'model': name, 'student_id': student_id})
    assert selected.status_code == 201, selected.json
    result = selected.json
    assert result['model'] == name and result['model_version']
    assert result['predicted_class'] in (0, 1)
    assert result['predicted_label'] == ('Dropout' if result['predicted_class'] == 1 else 'Graduate')
    assert math.isfinite(result['dropout_probability']) and 0 <= result['dropout_probability'] <= 1
    assert result['risk_level'] in ('LOW', 'MEDIUM', 'HIGH')
    assert result['prediction_mode'] == 'EXPERIMENTAL'
    assert client.get(f'/api/v1/predictions/{student_id}?model={name}').json == result
    direct = client.post('/api/v1/predictions', json={'model': name, 'features': features})
    assert direct.status_code == 201, direct.json
    assert direct.json['dropout_probability'] == result['dropout_probability']
    assert direct.json['student_id'] is None
    invalid = client.post('/api/v1/predictions', json={
        'model': name, 'features': {**features, 'Admission grade': None},
    })
    assert invalid.status_code == 400
    with app.app_context():
        db = session()
        run = db.get(ModelRun, db.get(Prediction, result['id']).model_run_id)
        assert (run.name, run.version) == (name, result['model_version'])


def test_compare_persists_and_filters_independent_predictions(app, client, student_id, trained_models):
    default = client.post('/api/v1/predictions', json={'student_id': student_id}).json
    assert default['model'] == DEFAULT_CLASSIFIER

    response = client.post('/api/v1/predictions/compare', json={'student_id': student_id})
    assert response.status_code == 201, response.json
    results = response.json['predictions']
    assert response.json['student_id'] == student_id
    assert [row['model'] for row in results] == list(SUPERVISED_MODELS)
    assert len({row['id'] for row in results}) == 4
    assert all(row['student_id'] == student_id for row in results)
    assert results[0]['model_version'] == default['model_version']
    for result in results:
        assert client.get(f"/api/v1/predictions/{student_id}?model={result['model']}").json == result
    forest = client.get(f'/api/v1/predictions/{student_id}/history?model=random_forest&per_page=1').json
    assert forest == {'items': [results[0]], 'page': 1, 'per_page': 1, 'has_next': True}
    forest_page2 = client.get(f'/api/v1/predictions/{student_id}/history?model=random_forest&per_page=1&page=2').json
    assert forest_page2['items'] == [default] and not forest_page2['has_next']
    history = client.get(f'/api/v1/predictions/{student_id}/history').json['items']
    assert {row['id'] for row in history} == {row['id'] for row in [default, *results]}
    assert client.get(f'/api/v1/predictions/{student_id}').json == history[0]
    with app.app_context():
        db = session()
        assert db.scalar(select(func.count(Prediction.id))) == 5
        assert db.scalar(select(func.count(ModelRun.id))) == 4
        engine = app.extensions['engine']
        if engine.dialect.name == 'postgresql':
            isolated_schema = engine.get_execution_options()['schema_translate_map'][None]
            assert isolated_schema.startswith('test_') and len(isolated_schema.encode()) < 64
            assert inspect(engine).has_table('predictions', schema=isolated_schema)


@pytest.mark.parametrize('name', ['kmeans', '../random_forest', '', None, 1, [], {}])
def test_invalid_classifier_id(client, name):
    assert client.post('/api/v1/predictions', json={'model': name, 'student_id': 1}).status_code == 400


def test_compare_validation(client):
    assert client.post('/api/v1/predictions/compare', json={'student_id': True}).status_code == 400
    assert client.post('/api/v1/predictions/compare', json={'features': {}}).status_code == 400
    assert client.post('/api/v1/predictions/compare', json={'student_id': 1}).status_code == 404
    assert client.get('/api/v1/predictions/1?model=kmeans').status_code == 400
    assert client.get('/api/v1/predictions/1/history?per_page=101').status_code == 400


def test_artifact_cache_and_atomic_comparison(app, client, student_id, tmp_path, monkeypatch, trained_models):
    directory = tmp_path / 'partial-models'
    directory.mkdir()
    app.config['ARTIFACT_DIR'] = str(directory)
    for name in SUPERVISED_MODELS[:-1]:
        metadata = ARTIFACT_DIR / f'{name}.json'
        version = json.loads(metadata.read_text())['model_version']
        binary = ARTIFACT_DIR / f'{name}-{version}.joblib'
        for file in (metadata, binary):
            (directory / file.name).symlink_to(file)
    original = artifacts.joblib.load
    loaded = []

    def load(path):
        loaded.append(Path(path).name)
        return original(path)

    monkeypatch.setattr(artifacts.joblib, 'load', load)
    first = client.get('/api/v1/models/metrics?availability=partial').json
    second = client.get('/api/v1/models/metrics?availability=partial').json
    assert first == second
    assert first['gradient_boosting'] is None and first['kmeans'] is None
    assert len(loaded) == 3
    assert client.get('/api/v1/models/metrics').status_code == 503
    response = client.post('/api/v1/predictions/compare', json={'student_id': student_id})
    assert response.status_code == 503
    assert 'gradient_boosting' in response.json['error']['message']
    assert 'predictions' not in response.json
    assert client.get(f'/api/v1/predictions/{student_id}/history').json['items'] == []
    assert client.get('/api/v1/models/comparison').json['comparable'] is False


def test_comparable_holdout_and_interpretation(client, trained_models):
    assert (ARTIFACT_DIR / 'comparison/random_forest.json').is_file(), (
        'Entrene la referencia con python -m ml.train_classifier --model random_forest'
    )
    payload = client.get('/api/v1/models/comparison').json
    assert payload['comparable'] is True
    assert payload['random_forest_source'] == 'benchmark_refit'
    assert payload['positive_class'] == 'Dropout'
    assert payload['split']['train_rows'] == 2904 and payload['split']['test_rows'] == 726
    classifier_models = payload['models']
    assert set(classifier_models) == set(SUPERVISED_MODELS)
    for model in classifier_models.values():
        assert model['split'] == payload['split']
        assert model['prediction_mode'] == 'EXPERIMENTAL'
        metrics = model['metrics']
        assert sum(map(sum, metrics['confusion_matrix'])) == 726
        assert metrics['roc_curve'][0] == {'tpr': 0, 'fpr': 0}
        assert metrics['roc_curve'][-1] == {'tpr': 1, 'fpr': 1}
        assert metrics['cross_validation']['folds'] == 5
        assert metrics['training_seconds'] > 0 and metrics['inference_seconds'] > 0
        assert model['interpretability']['variables']
    assert classifier_models['logistic_regression']['interpretability']['kind'] == 'coefficient'
    tree = classifier_models['decision_tree']['interpretability']
    assert tree['depth'] >= 1 and tree['node_count'] >= 3 and 'left' in tree['tree']
    for name in ('random_forest', 'decision_tree', 'gradient_boosting'):
        assert classifier_models[name]['interpretability']['kind'] == 'importance'
