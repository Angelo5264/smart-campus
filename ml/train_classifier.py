"""Train or reevaluate classifiers on the original UCI 697 holdout."""
import argparse
import hashlib
import json
from pathlib import Path
from time import perf_counter
import warnings

import joblib
from sklearn.ensemble import GradientBoostingClassifier, RandomForestClassifier
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import roc_curve
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.tree import DecisionTreeClassifier

from ml.common import ARTIFACT_DIR, DATA_PATH, SEED, load_data, save_artifact
from ml.evaluate import evaluate_classifier
from ml.model_registry import COMPARISON_DIRECTORY, DEFAULT_CLASSIFIER, SUPERVISED_MODELS
from ml.preprocess import preprocessor

# Small searches chosen in advance. Random Forest retains its original configuration.
CANDIDATES = {
    'random_forest': (
        RandomForestClassifier(n_estimators=200, class_weight='balanced', random_state=SEED, n_jobs=2),
        {},
    ),
    'logistic_regression': (
        LogisticRegression(max_iter=3000, random_state=SEED),
        {'class_weight': [None, 'balanced']},
    ),
    'decision_tree': (
        DecisionTreeClassifier(random_state=SEED),
        {'max_depth': [3, 5, 8], 'min_samples_leaf': [10, 25, 50]},
    ),
    'gradient_boosting': (
        GradientBoostingClassifier(random_state=SEED),
        {'n_estimators': [80, 150], 'learning_rate': [0.05, 0.1], 'max_depth': [2, 3]},
    ),
}
SCORING = ('accuracy', 'precision', 'recall', 'f1', 'roc_auc')


def supervised_split(full):
    cohort = full[full.Target.isin(['Dropout', 'Graduate'])]
    features = cohort.drop(columns='Target')
    target = (cohort.Target == 'Dropout').astype(int)
    train, test, y_train, y_test = train_test_split(
        features, target, test_size=0.2, stratify=target, random_state=SEED,
    )
    # Hash the source bytes and ordered original CSV row positions.
    fingerprint = hashlib.sha256(DATA_PATH.read_bytes()).hexdigest()
    positions = json.dumps([fingerprint, train.index.tolist(), test.index.tolist()])
    split = {
        'id': hashlib.sha256(positions.encode()).hexdigest(),
        'strategy': 'stratified_random_holdout', 'seed': SEED, 'test_fraction': 0.2,
        'train_rows': len(train), 'test_rows': len(test),
        'class_labels': {'0': 'Graduate', '1': 'Dropout'}, 'positive_class': 1,
        'train_class_distribution': y_train.value_counts().to_dict(),
        'test_class_distribution': y_test.value_counts().to_dict(),
        'excluded_enrolled': int((full.Target == 'Enrolled').sum()),
    }
    return train, test, y_train, y_test, split


def holdout_metrics(pipeline, test, y_test):
    started = perf_counter()
    predicted = pipeline.predict(test)
    probabilities = pipeline.predict_proba(test)[:, list(pipeline.classes_).index(1)]
    elapsed = perf_counter() - started
    fpr, tpr, _ = roc_curve(y_test, probabilities, pos_label=1)
    return {
        **evaluate_classifier(y_test, predicted, probabilities),
        'roc_curve': [{'fpr': float(x), 'tpr': float(y)} for x, y in zip(fpr, tpr)],
        'inference_seconds': elapsed,
        'inference_ms_per_row': elapsed * 1000 / len(test),
    }


def explain(pipeline):
    transform = pipeline.named_steps['preprocess']
    estimator = pipeline.named_steps['model']
    categorical, numeric = transform.transformers_[:2]
    names = [
        {'feature': feature, 'category': int(category)}
        for feature, categories in zip(categorical[2], categorical[1].categories_)
        for category in categories
    ]
    names.extend({'feature': feature} for feature in numeric[2])
    logistic = isinstance(estimator, LogisticRegression)
    values = estimator.coef_[0] if logistic else estimator.feature_importances_
    explanation = {
        'kind': 'coefficient' if logistic else 'importance',
        'variables': [{**name, 'value': float(value)} for name, value in zip(names, values, strict=True)],
    }
    if logistic:
        explanation['iterations'] = int(estimator.n_iter_.max())
    if isinstance(estimator, DecisionTreeClassifier):
        tree = estimator.tree_

        def branch(node, depth):
            info = {'samples': int(tree.n_node_samples[node])}
            if tree.children_left[node] == tree.children_right[node]:
                label = estimator.classes_[tree.value[node, 0].argmax()]
                return {**info, 'predicted_class': int(label)}
            if depth == 2:
                return {**info, 'truncated': True}
            return {
                **info, **names[tree.feature[node]], 'threshold': float(tree.threshold[node]),
                'left': branch(tree.children_left[node], depth + 1),
                'right': branch(tree.children_right[node], depth + 1),
            }

        explanation.update(depth=int(tree.max_depth), node_count=int(tree.node_count),
                           tree=branch(0, 0))
    return explanation


def train_classifier(name, full, partition, directory):
    train, test, y_train, y_test, split = partition
    estimator, candidates = CANDIDATES[name]
    pipeline = Pipeline([
        ('preprocess', preprocessor(train.columns, scale_numeric=name in (DEFAULT_CLASSIFIER, 'logistic_regression'))),
        ('model', estimator),
    ])
    folds = StratifiedKFold(n_splits=5, shuffle=True, random_state=SEED)
    search = GridSearchCV(
        pipeline, {f'model__{key}': values for key, values in candidates.items()},
        scoring=SCORING, refit='f1', cv=folds, n_jobs=1, error_score='raise',
    )
    started = perf_counter()
    with warnings.catch_warnings():
        warnings.simplefilter('error', ConvergenceWarning)
        search.fit(train, y_train)
    search_seconds = perf_counter() - started
    final = search.best_estimator_
    cv = search.cv_results_
    validation = {
        'folds': folds.n_splits, 'stratified': True, 'seed': SEED, 'selection_metric': 'f1',
        'candidates': [
            {
                'hyperparameters': {key.removeprefix('model__'): value for key, value in params.items()},
                'selected': bool(idx == search.best_index_),
                'scores': {
                    metric: {
                        'mean': float(cv[f'mean_test_{metric}'][idx]),
                        'std': float(cv[f'std_test_{metric}'][idx]),
                        'folds': [float(cv[f'split{i}_test_{metric}'][idx]) for i in range(folds.n_splits)],
                    } for metric in SCORING
                },
            } for idx, params in enumerate(cv['params'])
        ],
    }
    metrics = {
        **holdout_metrics(final, test, y_test),
        'train_rows': len(train), 'test_rows': len(test),
        'class_distribution': {'Dropout': int(y_train.sum() + y_test.sum()),
                               'Graduate': int((y_train == 0).sum() + (y_test == 0).sum())},
        'train_class_distribution': split['train_class_distribution'],
        'test_class_distribution': split['test_class_distribution'],
        'excluded_enrolled': split['excluded_enrolled'],
        'evaluation': 'Stratified random holdout; not temporal or external validation',
        'training_seconds': search.refit_time_,
        'search_seconds': search_seconds,
        'cross_validation': validation,
    }
    return save_artifact(name, final, train.columns, metrics, full, directory=directory, details={
        'split': split,
        'hyperparameters': final.named_steps['model'].get_params(deep=False),
        'interpretability': explain(final),
    })


def artifact_directory(name, directory):
    return directory / COMPARISON_DIRECTORY if name == DEFAULT_CLASSIFIER else directory


def reevaluate(name, directory, partition):
    _, test, _, y_test, split = partition
    metadata = json.loads((directory / f'{name}.json').read_text())
    if metadata['split']['id'] != split['id'] or metadata['features'] != list(test.columns):
        raise ValueError('El artefacto no corresponde a la partición o variables actuales')
    bundle = joblib.load(directory / f"{name}-{metadata['model_version']}.joblib")
    if bundle['metadata'] != metadata:
        raise ValueError('Los metadatos y el artefacto no coinciden')
    scores = holdout_metrics(bundle['pipeline'], test, y_test)
    # Training and CV times are historical for this saved version.
    return {**metadata['metrics'], **scores}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--model', choices=(*SUPERVISED_MODELS, 'all'), default=DEFAULT_CLASSIFIER)
    parser.add_argument('--artifact-dir', type=Path, default=ARTIFACT_DIR)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--evaluate-only', action='store_true', help='Reevaluar pipelines guardados sin ajustar')
    mode.add_argument('--publish-random-forest', action='store_true', help='Publicar el Random Forest activo')
    args = parser.parse_args()
    if args.publish_random_forest and args.model != DEFAULT_CLASSIFIER:
        parser.error('--publish-random-forest requiere --model random_forest')
    if args.publish_random_forest and (args.artifact_dir / 'random_forest.json').exists():
        parser.error('Ya existe un Random Forest activo. Use otro directorio para preparar una versión nueva.')

    names = SUPERVISED_MODELS if args.model == 'all' else (args.model,)
    full = load_data()
    partition = supervised_split(full)
    output = {}
    for name in names:
        directory = args.artifact_dir if args.publish_random_forest else artifact_directory(name, args.artifact_dir)
        metrics = (reevaluate(name, directory, partition) if args.evaluate_only
                   else train_classifier(name, full, partition, directory)['metrics'])
        output[name] = {key: value for key, value in metrics.items() if key != 'roc_curve'}
    print(json.dumps(output, indent=2, allow_nan=False))


if __name__ == '__main__':
    main()
