export const classifierIds = [
  "random_forest",
  "logistic_regression",
  "decision_tree",
  "gradient_boosting",
] as const;
export type ClassifierId = (typeof classifierIds)[number];

export const classifiers: Record<ClassifierId, { label: string; description: string; color: string }> = {
  random_forest: {
    label: "Random Forest",
    description: "Votación de árboles entrenados sobre distintas muestras y variables.",
    color: "#3073d9",
  },
  logistic_regression: {
    label: "Regresión logística",
    description: "Clasificador lineal con coeficientes para cada variable transformada.",
    color: "#137e72",
  },
  decision_tree: {
    label: "Árbol de decisión",
    description: "Reglas sucesivas sobre las variables de entrada.",
    color: "#9f5a12",
  },
  gradient_boosting: {
    label: "Gradient Boosting",
    description: "Árboles secuenciales que corrigen los errores del conjunto.",
    color: "#7654af",
  },
};

export const metricLabels = {
  accuracy: "Accuracy",
  precision: "Precision",
  recall: "Recall",
  f1: "F1-score",
  roc_auc: "ROC-AUC",
} as const;

export const metricKeys = ["accuracy", "precision", "recall", "f1", "roc_auc"] as const;

export function modelLabel(name: string) {
  return classifiers[name as ClassifierId]?.label ?? name;
}
