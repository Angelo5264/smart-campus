import { useSearchParams } from "react-router-dom";
import { ChartNoAxesCombined } from "lucide-react";
import { useInference, usePrediction } from "../hooks/queries";
import {
  Card,
  Empty,
  ErrorState,
  Loading,
  PageHeading,
} from "../components/common/UI";
import { StudentPicker } from "../components/common/StudentPicker";
import { PredictionResult } from "../components/common/Results";
import { isNotFound } from "../api/client";
import { validId } from "../utils/format";
import { ClassifierSelect } from "../components/models/ClassifierSelect";
import { classifierIds, modelLabel, type ClassifierId } from "../utils/models";
export function PredictionsPage() {
  const [params, setParams] = useSearchParams();
  const raw = params.get("student_id") || "";
  const id = validId(raw) ? Number(raw) : 0;
  const model = classifierIds.find((name) => name === params.get("model")) ?? "random_forest";
  return (
    <>
      <PageHeading
        eyebrow="ANÁLISIS SUPERVISADO"
        title="Predicciones de abandono"
        description="Elige un clasificador para consultar su última predicción o calcular una nueva."
      />
      <Card>
        <h2>Seleccionar estudiante</h2>
        <StudentPicker
          key={raw}
          initialValue={raw}
          onSelect={(value) => setParams((current) => {
            const updated = new URLSearchParams(current);
            updated.set("student_id", String(value));
            return updated;
          })}
        />
        <div className="prediction-classifier-field">
          <ClassifierSelect value={model} onChange={(selected) => setParams((current) => {
            const updated = new URLSearchParams(current);
            updated.set("model", selected);
            return updated;
          })} />
        </div>
      </Card>
      {id ? (
        <PredictionWorkspace key={`${id}:${model}`} id={id} model={model} />
      ) : (
        <Card>
          <Empty>
            Ingresa un ID para consultar su última predicción. No se calcula
            ningún resultado al abrir esta pantalla.
          </Empty>
        </Card>
      )}
    </>
  );
}
function PredictionWorkspace({ id, model }: { id: number; model: ClassifierId }) {
  const query = usePrediction(id, model);
  const { prediction } = useInference(model === "random_forest" ? undefined : model);
  return (
    <>
      <Card>
        <div className="section-title">
          <div>
            <h2>Estudiante #{id}</h2>
            <p className="small muted">
              {modelLabel(model)} · cada cálculo queda guardado.
            </p>
          </div>
          <button
            className="btn"
            disabled={prediction.isPending}
            onClick={() => prediction.mutate(id)}
          >
            <ChartNoAxesCombined size={17} />
            {prediction.isPending ? "Calculando…" : "Calcular predicción"}
          </button>
        </div>
        {prediction.isError && <ErrorState error={prediction.error} />}
      </Card>
      {query.isPending ? (
        <Loading />
      ) : query.data ? (
        <PredictionResult data={query.data} />
      ) : isNotFound(query.error) ? (
        <Card>
          <Empty>
            No hay una predicción almacenada o el estudiante no existe. Puedes
            verificar el ID en Estudiantes.
          </Empty>
        </Card>
      ) : (
        <ErrorState error={query.error} retry={() => void query.refetch()} />
      )}
    </>
  );
}
