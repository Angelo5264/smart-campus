import { useEffect, useState } from "react";
import { fetchMetrics, MODEL_LABELS, ModelMetrics } from "../api/models";

const COLS: (keyof ModelMetrics)[] = ["accuracy", "precision", "recall", "f1", "roc_auc"];

export function ModelComparison() {
  const [rows, setRows] = useState<ModelMetrics[]>([]);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { fetchMetrics().then(setRows).catch((e) => setErr(e.message)); }, []);
  if (err) return <p role="alert">{err}</p>;
  const gb = rows.find((r) => r.model === "gradient_boosting");

  return (
    <section>
      <h2>Random Forest vs Gradient Boosting</h2>
      <p><strong>EXPERIMENTAL</strong>: probabilidades sin calibrar; no validado para uso institucional.</p>
      <table>
        <thead><tr><th>Modelo</th>{COLS.map((c) => <th key={c}>{c}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.model}>
              <td>{MODEL_LABELS[r.model]}</td>
              {COLS.map((c) => <td key={c}>{(r[c] as number).toFixed(4)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
      {gb?.top_features && (
        <>
          <h3>Variables más importantes (Gradient Boosting)</h3>
          <ul>
            {gb.top_features.map((f) => (
              <li key={f.feature}>{f.feature}: {f.importance.toFixed(3)}</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
