from ml.model_registry import CLUSTER_MODEL
from app.services.prediction_service import predict


def assign_cluster(payload):
    return predict(payload, name=CLUSTER_MODEL)
