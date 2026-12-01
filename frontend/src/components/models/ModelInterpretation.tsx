import type { ClassifierModels, FeatureValue, TreeNode } from "../../types";
import { featureLabel } from "../../utils/features";
import { count } from "../../utils/format";
import { classifierIds, modelLabel } from "../../utils/models";
import { Card, Empty } from "../common/UI";

function variableName({ feature, category }: Pick<FeatureValue, "feature" | "category">) {
  const semester = feature.includes("1st sem") ? " · 1.er semestre" :
    feature.includes("2nd sem") ? " · 2.º semestre" : "";
  return `${featureLabel(feature)}${semester}${category === undefined ? "" : ` = ${category}`}`;
}

function TreeBranch({ node }: { node: TreeNode }) {
  let label = "Más ramas";
  if ("predicted_class" in node) {
    label = node.predicted_class === 1 ? "Dropout" : "Graduate";
  } else if ("feature" in node) {
    label = node.category === undefined
      ? `${variableName(node)} ≤ ${node.threshold.toFixed(2)}`
      : `${featureLabel(node.feature)} distinto de ${node.category}`;
  }
  return (
    <li>
      <span>{label} · {count(node.samples)} registros</span>
      {"left" in node && (
        <ul>
          <li><strong>Sí</strong><ul><TreeBranch node={node.left} /></ul></li>
          <li><strong>No</strong><ul><TreeBranch node={node.right} /></ul></li>
        </ul>
      )}
    </li>
  );
}

export function ModelInterpretation({
  models, forestReference,
}: { models: ClassifierModels; forestReference: boolean }) {
  const entries = classifierIds.flatMap((id) => {
    const explanation = models[id]?.interpretability;
    return explanation ? [{ id, explanation }] : [];
  });
  return (
    <Card>
      <h2>Interpretabilidad</h2>
      <p className="small muted">
        Los coeficientes positivos y negativos se asocian con mayor y menor probabilidad de abandono,
        respectivamente. Las importancias reflejan el uso de las variables en el modelo. Estas
        medidas no demuestran causalidad.
      </p>
      {entries.length === 0 && <Empty>No hay estadísticas de interpretabilidad disponibles.</Empty>}
      {entries.map(({ id, explanation }) => {
        const coefficient = explanation.kind === "coefficient";
        const label = id === "random_forest" && forestReference
          ? "Random Forest (referencia)" : modelLabel(id);
        const variables = [...explanation.variables].sort((a, b) =>
          coefficient ? Math.abs(b.value) - Math.abs(a.value) : b.value - a.value);
        return (
          <details key={id} className="model-explanation">
            <summary>{label} · {coefficient ? "Coeficientes" : "Importancia de variables"}</summary>
            {explanation.tree && (
              <section aria-label="Representación simplificada del árbol">
                <h3>Árbol simplificado</h3>
                <p className="small muted">Profundidad {explanation.depth} · {explanation.node_count} nodos</p>
                <ul className="model-tree"><TreeBranch node={explanation.tree} /></ul>
              </section>
            )}
            <div className="table-scroll model-variable-table">
              <table>
                <thead><tr><th scope="col">Variable</th><th scope="col">{coefficient ? "Coeficiente" : "Importancia"}</th></tr></thead>
                <tbody>
                  {variables.map((row) => (
                    <tr key={`${row.feature}:${row.category ?? ""}`}>
                      <th scope="row">{variableName(row)}</th>
                      <td>{row.value.toFixed(5)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        );
      })}
    </Card>
  );
}
