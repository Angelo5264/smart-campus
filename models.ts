export type ModelName = "random_forest" | "gradient_boosting";
export const MODEL_LABELS: Record<ModelName, string> = {
  random_forest: "Random Forest",
  gradient_boosting: "Gradient Boosting",
};

export interface ModelMetrics {
  model: ModelName;
  accuracy: number; precision: number; recall: number; f1: number; roc_auc: number;
  confusion_matrix: number[][];
  top_features?: { feature: string; importance: number }[];
}

const BASE = import.meta.env.VITE_API_BASE_URL ?? "/api/v1";

export async function predict(studentId: number, model: ModelName) {
  const r = await fetch(`${BASE}/predictions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ student_id: studentId, model }),
  });
  if (!r.ok) throw new Error((await r.json()).error?.message ?? "Error");
  return r.json();
}

export async function fetchMetrics(): Promise<ModelMetrics[]> {
  const r = await fetch(`${BASE}/models/metrics`);
  if (!r.ok) throw new Error("No se pudieron cargar las métricas");
  const data = await r.json();
  return data.classifiers ?? [];   // AJUSTAR a la forma real de tu respuesta
}
