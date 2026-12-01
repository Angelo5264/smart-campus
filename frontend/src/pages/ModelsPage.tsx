import { useModelAvailability, useModelComparison } from "../hooks/queries";
import { Card, Empty, ErrorState, Experimental, Loading, PageHeading } from "../components/common/UI";
import { MetricBars } from "../components/charts/Charts";
import { ModelComparison } from "../components/models/ModelComparison";
import { ModelInterpretation } from "../components/models/ModelInterpretation";
import { count, dateTime } from "../utils/format";
import { classifierIds, classifiers } from "../utils/models";
import { featureLabel } from "../utils/features";
import type { Model } from "../types";

function ArtifactDetails({ model }: { model: Model<unknown> }) {
  return (
    <>
      <dl className="metadata">
        <div><dt>Versión</dt><dd className="mono">{model.model_version}</dd></div>
        <div><dt>Entrenado · hora local</dt><dd>{dateTime(model.created_at)}</dd></div>
        <div><dt>Origen / modo</dt><dd>{model.dataset} / {model.prediction_mode}</dd></div>
        <div><dt>Semilla / scikit-learn</dt><dd>{model.seed} / {model.sklearn_version}</dd></div>
      </dl>
      <details>
        <summary>Variables seleccionadas ({model.features.length})</summary>
        <ul className="feature-names">
          {model.features.map((name) => <li key={name}>{featureLabel(name)} · {name}</li>)}
        </ul>
      </details>
    </>
  );
}

export function ModelsPage() {
  const availability = useModelAvailability();
  const comparison = useModelComparison();
  const clustering = availability.data?.kmeans;
  const forestReference = !availability.data?.random_forest?.interpretability
    && comparison.data?.models.random_forest;
  const interpretations = {
    ...availability.data,
    ...(forestReference && { random_forest: forestReference }),
  };
  return (
    <>
      <PageHeading
        eyebrow="TRANSPARENCIA DEL MODELO"
        title="Modelos de Machine Learning"
        description="Métricas, procedencia y alcance de los artefactos de entrenamiento."
        action={<Experimental />}
      />
      {availability.isPending ? <Loading /> : availability.isError ? (
        <ErrorState error={availability.error} retry={() => void availability.refetch()} />
      ) : (
        <>
          <h2>Modelos de clasificación</h2>
          <div className="two-columns">
            {classifierIds.map((id) => {
              const model = availability.data[id];
              return (
                <Card key={id}>
                  <div className="section-title">
                    <h3>{classifiers[id].label}</h3>
                    <span className="subtle-tag">{model ? "Disponible" : "No disponible"}</span>
                  </div>
                  <p className="small muted">{classifiers[id].description}</p>
                  {model && (
                    <>
                      <MetricBars metrics={model.metrics} />
                      <p className="small muted">
                        {count(model.metrics.train_rows)} registros de entrenamiento y {count(model.metrics.test_rows)} de prueba.
                      </p>
                      <ArtifactDetails model={model} />
                    </>
                  )}
                </Card>
              );
            })}
          </div>
          <h2>Modelos de agrupación</h2>
          <Card>
            <div className="section-title">
              <h3>K-Means</h3>
              <span className="subtle-tag">{clustering ? "Disponible" : "No disponible"}</span>
            </div>
            {clustering ? (
              <>
                <div className="kmeans-stats">
                  <div><span>Clusters seleccionados</span><strong>{clustering.metrics.selected_k}</strong></div>
                  <div>
                    <span>Silueta del K seleccionado</span>
                    <strong>{clustering.metrics.silhouette_by_k[clustering.metrics.selected_k]?.toFixed(4) ?? "No disponible"}</strong>
                  </div>
                </div>
                <h3>Evaluación de valores de K</h3>
                <table>
                  <thead><tr><th scope="col">K</th><th scope="col">Coeficiente de silueta</th></tr></thead>
                  <tbody>{Object.entries(clustering.metrics.silhouette_by_k).map(([k, value]) => (
                    <tr key={k}>
                      <th scope="row">{k}</th>
                      <td>{value.toFixed(4)}</td>
                    </tr>
                  ))}</tbody>
                </table>
                <h3 className="mt-5">Tamaño de los perfiles</h3>
                {clustering.metrics.profiles.map((p) => (
                  <p className="profile-size" key={p.cluster}>
                    Cluster {p.cluster}<strong>{count(p.count)} registros</strong>
                  </p>
                ))}
                <ArtifactDetails model={clustering} />
              </>
            ) : <Empty>Artefacto de agrupación no disponible.</Empty>}
          </Card>
        </>
      )}
      {comparison.isPending ? <Loading label="Cargando evaluación comparativa…" /> : comparison.isError ? (
        <ErrorState error={comparison.error} retry={() => void comparison.refetch()} />
      ) : <ModelComparison data={comparison.data} fallback={availability.data?.random_forest?.metrics} />}
      {(availability.data || comparison.data) && (
        <ModelInterpretation models={interpretations} forestReference={Boolean(forestReference)} />
      )}
    </>
  );
}
