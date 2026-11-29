"""Entrena Gradient Boosting (Dropout=1 vs Graduate=0).
Uso: python -m ml.train_gradient_boosting
AJUSTAR los imports marcados para que apunten a tu ml/preprocess.py y config."""
import json, hashlib, datetime as dt
import joblib, sklearn
from sklearn.ensemble import GradientBoostingClassifier
from sklearn.model_selection import train_test_split, GridSearchCV, StratifiedKFold
from sklearn.pipeline import Pipeline
from sklearn.utils.class_weight import compute_sample_weight
from sklearn.metrics import (accuracy_score, precision_score, recall_score,
                             f1_score, roc_auc_score, confusion_matrix)

from ml.preprocess import build_preprocessor, load_binary_dataset   # AJUSTAR
from ml.config import ARTIFACTS_DIR, DATA_PATH, SEED                # AJUSTAR

X, y = load_binary_dataset(DATA_PATH)   # sin Enrolled y sin duplicados de entrada
X_tr, X_te, y_tr, y_te = train_test_split(
    X, y, test_size=0.20, stratify=y, random_state=SEED)

pipe = Pipeline([
    ("prep", build_preprocessor()),
    ("clf", GradientBoostingClassifier(random_state=SEED)),
])
grid = {
    "clf__n_estimators": [150, 300],
    "clf__learning_rate": [0.05, 0.1],
    "clf__max_depth": [2, 3],
    "clf__subsample": [0.8, 1.0],
}
sw = compute_sample_weight("balanced", y_tr)
search = GridSearchCV(pipe, grid, scoring="roc_auc",
                      cv=StratifiedKFold(5, shuffle=True, random_state=SEED), n_jobs=-1)
search.fit(X_tr, y_tr, clf__sample_weight=sw)   # el test NO se usa para ajustar
best = search.best_estimator_

proba = best.predict_proba(X_te)[:, 1]
pred = (proba >= 0.5).astype(int)
tn, fp, fn, tp = confusion_matrix(y_te, pred).ravel()
names = best.named_steps["prep"].get_feature_names_out()
imp = best.named_steps["clf"].feature_importances_
metrics = {
    "model": "gradient_boosting",
    "accuracy": float(accuracy_score(y_te, pred)),
    "precision": float(precision_score(y_te, pred)),
    "recall": float(recall_score(y_te, pred)),
    "f1": float(f1_score(y_te, pred)),
    "roc_auc": float(roc_auc_score(y_te, proba)),
    "confusion_matrix": [[int(tn), int(fp)], [int(fn), int(tp)]],
    "best_params": search.best_params_,
    "cv_best_roc_auc": float(search.best_score_),
    "n_test": int(len(y_te)),
    "seed": SEED,
    "sklearn_version": sklearn.__version__,
    "trained_at": dt.datetime.now(dt.timezone.utc).isoformat(),
    "csv_sha256": hashlib.sha256(open(DATA_PATH, "rb").read()).hexdigest(),
    "status": "EXPERIMENTAL",
    "top_features": [{"feature": str(n), "importance": float(v)}
                     for n, v in sorted(zip(names, imp), key=lambda t: -t[1])[:15]],
}
version = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d%H%M%S")
joblib.dump(best, ARTIFACTS_DIR / f"gradient_boosting_{version}.joblib")
joblib.dump(best, ARTIFACTS_DIR / "gradient_boosting.joblib")
(ARTIFACTS_DIR / "gradient_boosting.json").write_text(json.dumps(metrics, indent=2))
print(json.dumps(metrics, indent=2))
