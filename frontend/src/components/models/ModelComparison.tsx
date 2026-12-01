import {
  Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from "recharts";
import { count, percent } from "../../utils/format";
import { classifierIds, classifiers, metricKeys, metricLabels, modelLabel } from "../../utils/models";
import type { ForestMetrics, ModelComparison as Comparison } from "../../types";
import { Card, Empty } from "../common/UI";

export function ConfusionMatrix({ name, metrics }: { name: string; metrics: ForestMetrics }) {
  if (!metrics.confusion_matrix) return null;
  const labels = metrics.confusion_matrix_labels ?? ["Graduate (0)", "Dropout (1)"];
  return (
    <div className="table-scroll">
      <table className="matrix">
        <caption>{modelLabel(name)}</caption>
        <thead><tr>
          <th scope="col">Real / Predicho</th>
          {labels.map((label) => <th scope="col" key={label}>{label}</th>)}
        </tr></thead>
        <tbody>
          {metrics.confusion_matrix.map((row, i) => (
            <tr key={labels[i]}>
              <th scope="row">{labels[i]}</th>
              {row.map((value, j) => <td className={i === j ? "diagonal" : ""} key={labels[j]}>{count(value)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function ModelComparison({ data, fallback }: { data: Comparison; fallback?: ForestMetrics }) {
  const available = classifierIds.flatMap((id) => {
    const model = data.models[id];
    return model ? [{ id, model, ...classifiers[id] }] : [];
  });
  const benchmark = data.split;
  const roc = available.filter(({ model }) => (model.metrics.roc_curve?.length ?? 0) > 1);
  const bars = metricKeys.map((key) => ({
    name: metricLabels[key],
    ...Object.fromEntries(available.map(({ id, model }) => [id, model.metrics[key]])),
  }));
  return (
    <Card>
      <h2>Comparación de clasificadores</h2>
      {data.comparable && benchmark ? (
        <p className="small muted">
          {count(benchmark.train_rows)} registros de entrenamiento y {count(benchmark.test_rows)} de prueba.
          Dropout es la clase positiva. Random Forest se volvió a entrenar como referencia.
        </p>
      ) : (
        <Empty>La comparación requiere cuatro evaluaciones con la misma partición.</Empty>
      )}
      {data.comparable && (
        <>
          <div className="table-scroll">
            <table aria-label="Métricas comparativas">
              <thead><tr>
                <th scope="col">Algoritmo</th>
                {metricKeys.map((key) => <th scope="col" key={key}>{metricLabels[key]}</th>)}
                <th scope="col">Entrenamiento (s)</th>
                <th scope="col">Inferencia (ms por registro)</th>
              </tr></thead>
              <tbody>
                {available.map(({ id, label, model: { metrics } }) => (
                  <tr key={id}>
                    <th scope="row">{label}</th>
                    {metricKeys.map((key) => <td key={key}>{percent(metrics[key])}</td>)}
                    <td>{metrics.training_seconds?.toFixed(3) ?? "No disponible"}</td>
                    <td>{metrics.inference_ms_per_row?.toFixed(3) ?? "No disponible"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="small muted">Tiempo del ajuste final e inferencia por lote, dividida por el número de registros.</p>
          <div className="two-columns comparison-charts">
            <div>
              <h3>Desempeño por métrica</h3>
              <div className="chart" role="group" aria-label="Gráfico de barras agrupadas">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={bars}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="name" tick={{ fontSize: 10 }} interval={0} />
                    <YAxis domain={[0, 1]} tickFormatter={percent} width={51} />
                    <Tooltip formatter={(value) => percent(Number(value))} />
                    <Legend />
                    {available.map(({ id, label, color }) => (
                      <Bar key={id} name={label} dataKey={id} fill={color} isAnimationActive={false} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            {roc.length > 0 && (
              <div>
                <h3>Curvas ROC</h3>
                <p className="small muted">X representa falsos positivos e Y verdaderos positivos (tasas).</p>
                <div className="chart" role="group" aria-label="Curvas ROC por modelo">
                  <ResponsiveContainer width="100%" height="100%">
                    <ScatterChart>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis type="number" dataKey="fpr" name="Tasa de falsos positivos" domain={[0, 1]} />
                      <YAxis type="number" dataKey="tpr" name="Tasa de verdaderos positivos" domain={[0, 1]} width={42} />
                      <Legend />
                      <Tooltip formatter={(value) => percent(Number(value))} />
                      {roc.map(({ id, label, color, model }, index) => (
                        <Scatter key={id} name={label} data={model.metrics.roc_curve}
                          fill={color} line={{ strokeWidth: 2, strokeDasharray: ["0", "7 3", "2 3", "9 3 2 3"][index] }}
                          lineType="joint" shape={<g />} isAnimationActive={false} />
                      ))}
                    </ScatterChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
          </div>
        </>
      )}
      {(available.length > 0 || fallback) && (
        <>
          <h3 className="mt-5">Matriz de confusión</h3>
          <p className="small muted">Filas con la etiqueta observada y columnas con la predicción.</p>
          <div className="two-columns">
            {available.map(({ id, model }) => <ConfusionMatrix key={id} name={id} metrics={model.metrics} />)}
            {!data.models.random_forest && fallback && <ConfusionMatrix name="random_forest" metrics={fallback} />}
          </div>
        </>
      )}
    </Card>
  );
}
