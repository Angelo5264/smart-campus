// Validate the JSON boundary; TypeScript alone cannot validate an HTTP response.
import type {
  Assignment,
  Clusters,
  Health,
  Models,
  ModelAvailability,
  ModelComparison,
  PredictionComparison,
  Prediction,
  Student,
  StudentList,
  Summary,
} from "../types";
import { classifierIds } from "../utils/models";
import { featureGroups } from "../utils/features";
const studentFeatureNames = new Set(
  featureGroups.flatMap((group) => Object.keys(group.fields)),
);
type Check = (value: unknown) => boolean;
const object = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);
const number: Check = (v) => typeof v === "number" && Number.isFinite(v);
const integer: Check = (v) =>
  number(v) && Number.isSafeInteger(v) && Number(v) >= 0;
const string: Check = (v) => typeof v === "string";
const date: Check = (v) =>
  typeof v === "string" && !Number.isNaN(Date.parse(v));
const array =
  (check: Check): Check =>
  (v) =>
    Array.isArray(v) && v.every(check);
const record =
  (check: Check): Check =>
  (v) =>
    object(v) && Object.values(v).every(check);
const shape =
  (fields: Record<string, Check>): Check =>
  (v) =>
    object(v) && Object.entries(fields).every(([key, check]) => check(v[key]));
const unit: Check = (v) => number(v) && Number(v) >= 0 && Number(v) <= 1;
const oneOf =
  (...values: string[]): Check =>
  (v) =>
    typeof v === "string" && values.includes(v);
const optional = (check: Check): Check => (v) => v === undefined || check(v);
const nullable = (check: Check): Check => (v) => v === null || check(v);
const binary: Check = (v) => v === 0 || v === 1;
const nonnegative: Check = (v) => number(v) && Number(v) >= 0;
const treeNode: Check = (v) =>
  shape({ samples: integer })(v) &&
  (shape({ predicted_class: binary })(v) ||
    shape({ truncated: (value) => value === true })(v) ||
    shape({
      feature: string, category: optional(integer), threshold: number,
      left: treeNode, right: treeNode,
    })(v));
const interpretability = shape({
  kind: oneOf("coefficient", "importance"),
  variables: array(shape({ feature: string, category: optional(integer), value: number })),
  depth: optional(integer),
  node_count: optional(integer),
  tree: optional(treeNode),
});
const profile = shape({
  cluster: integer,
  count: integer,
  numeric_means: record(number),
  course_counts: record(integer),
});
const result = {
  id: integer,
  student_id: (v: unknown) => v === null || integer(v),
  model: string,
  model_version: string,
  created_at: date,
  prediction_mode: string,
  prediction_type: string,
  scope: string,
};
const model = (metrics: Check) =>
  shape({
    model: string,
    model_version: string,
    created_at: date,
    prediction_mode: string,
    dataset: string,
    features: array(string),
    metrics,
    seed: integer,
    sklearn_version: string,
    interpretability: optional(interpretability),
  });
function decoder<T>(check: Check) {
  return (value: unknown): T => {
    if (!check(value))
      throw new Error(
        "Respuesta inesperada de la API. No se pudo interpretar la información.",
      );
    return value as T;
  };
}
export const health = decoder<Health>(
  shape({ status: string, database: string, prediction_mode: string }),
);
export const students = decoder<StudentList>(
  shape({
    items: array(shape({ id: integer, source: string })),
    page: integer,
    per_page: integer,
    total: integer,
    academic_summary: (v) =>
      v === undefined ||
      shape({
        total: integer,
        complete: integer,
        partial: integer,
        none: integer,
      })(v),
  }),
);
export const student = decoder<Student>(
  shape({
    id: integer,
    source: string,
    identity: string,
    observed_target: oneOf("Dropout", "Enrolled", "Graduate"),
    features: (v) =>
      record((value) => value === null || number(value))(v) &&
      Object.keys(v as object).length > 0 &&
      Object.keys(v as object).every((key) => studentFeatureNames.has(key)),
  }),
);
export const summary = decoder<Summary>(
  shape({
    students: integer,
    observed_targets: record(integer),
    predictions: integer,
    cluster_assignments: integer,
    prediction_mode: string,
  }),
);
const predictionShape = shape({
    ...result,
    dropout_probability: unit,
    predicted_class: optional(binary),
    predicted_label: optional(oneOf("Graduate", "Dropout")),
    risk_level: oneOf("LOW", "MEDIUM", "HIGH"),
    probability_scope: string,
    thresholds: shape({ low: unit, high: unit, status: string }),
});
export const prediction = decoder<Prediction>(predictionShape);
export const predictionComparison = decoder<PredictionComparison>((v) => {
  if (!object(v) || !integer(v.student_id) || !Array.isArray(v.predictions)) return false;
  const { predictions } = v;
  return predictions.length === classifierIds.length &&
    classifierIds.every((id) => predictions.filter((row: unknown) =>
      predictionShape(row) && object(row) &&
      row.model === id && row.student_id === v.student_id &&
      binary(row.predicted_class) && oneOf("Graduate", "Dropout")(row.predicted_label),
    ).length === 1);
});
export const assignment = decoder<Assignment>(
  shape({ ...result, cluster: integer, interpretation: string }),
);
export const clusters = decoder<Clusters>(
  shape({
    model_version: string,
    prediction_mode: string,
    profiles: array(profile),
    interpretation: string,
  }),
);
const classifier = model(shape({
  accuracy: unit,
  precision: unit,
  recall: unit,
  f1: unit,
  roc_auc: unit,
  train_rows: integer,
  test_rows: integer,
  excluded_enrolled: integer,
  evaluation: string,
  confusion_matrix: optional((v) =>
    Array.isArray(v) && v.length === 2 &&
    v.every((row) => Array.isArray(row) && row.length === 2 && row.every(integer))),
  confusion_matrix_labels: optional((v) => Array.isArray(v) && v.length === 2 && v.every(string)),
  roc_curve: optional(array(shape({ fpr: unit, tpr: unit }))),
  training_seconds: optional(nonnegative),
  inference_seconds: optional(nonnegative),
  inference_ms_per_row: optional(nonnegative),
}));
const kmeans = model(shape({
  selected_k: integer,
  silhouette_by_k: record(number),
  profiles: array(profile),
  rows: integer,
  interpretation: string,
}));
const classifierFields = Object.fromEntries(
  classifierIds.map((id) => [id, optional(nullable(classifier))]),
);
export const models = decoder<Models>(shape({ ...classifierFields, random_forest: classifier, kmeans }));
export const modelAvailability = decoder<ModelAvailability>(
  shape({ ...classifierFields, kmeans: optional(nullable(kmeans)) }),
);
export const modelComparison = decoder<ModelComparison>(shape({
  models: shape(classifierFields),
  comparable: (v) => typeof v === "boolean",
  split: nullable(shape({
    id: string, train_rows: integer, test_rows: integer, seed: integer, excluded_enrolled: integer,
  })),
  positive_class: oneOf("Dropout"),
}));
