import { useState } from "react";
import { ChartNoAxesCombined, CheckCircle2 } from "lucide-react";
import { useComparePredictions, useInference, usePrediction } from "../../hooks/queries";
import { isNotFound } from "../../api/client";
import { Card, Empty, ErrorState, Experimental, Loading } from "../common/UI";
import { RiskIndicator } from "./RiskIndicator";
import { ClassifierSelect } from "../models/ClassifierSelect";
import { modelLabel, type ClassifierId } from "../../utils/models";
import { percent } from "../../utils/format";
export function PredictionCard({ studentId }: { studentId: number }) {
  const [model, setModel] = useState<ClassifierId>("random_forest");
  const latest = usePrediction(studentId, model);
  const { prediction } = useInference(model === "random_forest" ? undefined : model);
  const comparison = useComparePredictions();
  const busy = prediction.isPending || comparison.isPending;
  return (
    <Card className="prediction-card">
      <div id="risk-evaluation" className="section-title">
        <h2>Evaluación predictiva</h2>
        <Experimental />
      </div>
      <ClassifierSelect value={model} disabled={busy} onChange={(selected) => {
        setModel(selected);
        prediction.reset();
      }} />
      <p className="small muted">Última predicción almacenada · {modelLabel(model)}</p>
      <button
        className="btn predict-button"
        disabled={busy}
        onClick={() => prediction.mutate(studentId)}
      >
        <ChartNoAxesCombined size={17} />
        {prediction.isPending
          ? "Calculando riesgo…"
          : "Calcular riesgo de deserción"}
      </button>
      <button className="btn secondary predict-button mt-3" disabled={busy}
        onClick={() => comparison.mutate(studentId)}>
        Comparar modelos
      </button>
      {prediction.isPending && (
        <p role="status" className="small muted">
          Calculando y guardando la evaluación…
        </p>
      )}
      {prediction.isSuccess && (
        <p className="success-message" role="status">
          <CheckCircle2 size={16} />
          Predicción guardada correctamente.
        </p>
      )}
      {prediction.isError && <ErrorState error={prediction.error} />}{" "}
      {latest.isPending ? (
        <Loading label="Consultando última predicción…" />
      ) : latest.data ? (
        <>
          <p className="small muted result-status">
            {latest.isError
              ? "Se muestra el último resultado conocido; no se pudo confirmar la consulta."
              : prediction.isError
                ? "Se conserva la predicción anterior; el nuevo cálculo no se completó."
                : "Riesgo estimado, distinto del estado académico observado."}
          </p>
          <RiskIndicator prediction={latest.data} />
          {latest.isError && (
            <ErrorState
              error={latest.error}
              retry={() => void latest.refetch()}
            />
          )}
        </>
      ) : isNotFound(latest.error) ? (
        <Empty>Este estudiante todavía no tiene una predicción registrada.</Empty>
      ) : (
        <ErrorState error={latest.error} retry={() => void latest.refetch()} />
      )}
      {comparison.isPending && <Loading label="Calculando la comparación…" />}
      {comparison.isError && <ErrorState error={comparison.error} />}
      {comparison.data && (
        <div className="mt-5">
          <h3>Comparación para este estudiante</h3>
          <p className="small muted">
            Las probabilidades no están calibradas y su equivalencia entre modelos es incierta.
          </p>
          <div className="table-scroll">
            <table aria-label="Resultados por algoritmo">
              <thead><tr>
                <th scope="col">Algoritmo</th>
                <th scope="col">Probabilidad de abandono</th>
                <th scope="col">Clase</th>
                <th scope="col">Riesgo</th>
                <th scope="col">Versión</th>
              </tr></thead>
              <tbody>
                {comparison.data.predictions.map((result) => (
                  <tr key={result.model}>
                    <th scope="row">{modelLabel(result.model)}</th>
                    <td>{percent(result.dropout_probability)}</td>
                    <td>{result.predicted_label}</td>
                    <td><span className={`badge risk-${result.risk_level.toLowerCase()}`}>{result.risk_level}</span></td>
                    <td className="mono">{result.model_version}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </Card>
  );
}
