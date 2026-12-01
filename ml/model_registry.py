"""Stable identifiers shared by training and the API."""

DEFAULT_CLASSIFIER = 'random_forest'
SUPERVISED_MODELS = (DEFAULT_CLASSIFIER, 'logistic_regression', 'decision_tree', 'gradient_boosting')
CLUSTER_MODEL = 'kmeans'
MODEL_NAMES = (*SUPERVISED_MODELS, CLUSTER_MODEL)
COMPARISON_DIRECTORY = 'comparison'
