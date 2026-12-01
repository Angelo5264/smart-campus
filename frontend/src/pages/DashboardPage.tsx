import {
  Activity,
  BookOpen,
  Database,
  Layers3,
  GraduationCap,
  RefreshCw,
  UserMinus,
  Users,
} from "lucide-react";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getStudents } from "../api/students";
import { Link } from "react-router-dom";
import {
  useClusters,
  useHealth,
  useModels,
  useSummary,
} from "../hooks/queries";
import {
  Card,
  Empty,
  ErrorState,
  Loading,
} from "../components/common/UI";
import {
  ClusterChart,
  DistributionChart,
  MetricBars,
} from "../components/charts/Charts";
import { classifierIds, modelLabel, type ClassifierId } from "../utils/models";
import { count, percent, targetLabel } from "../utils/format";
const outcomes = [
  { key: "Dropout", label: "Abandonos observados", icon: UserMinus, tone: "rose", color: "#cb486f" },
  { key: "Graduate", label: "Graduados", icon: GraduationCap, tone: "teal", color: "#148368" },
  { key: "Enrolled", label: "Matriculados", icon: BookOpen, tone: "amber", color: "#d28b27" },
] as const;

const coverageLevels = [
  { key: "complete", label: "Campos completos", detail: "8 de 8 campos", tone: "teal" },
  { key: "partial", label: "Información parcial", detail: "De 1 a 7 campos", tone: "amber" },
  { key: "none", label: "Sin información", detail: "0 de 8 campos", tone: "rose" },
] as const;

export function DashboardPage() {
  const [activeModel, setActiveModel] = useState<ClassifierId>("random_forest");
  const summary = useSummary(),
    clusters = useClusters(),
    models = useModels(),
    health = useHealth();
  const coverage = useQuery({
    queryKey: ["academic-coverage"],
    queryFn: () => getStudents(1, 1),
    select: (data) => data.academic_summary ?? null,
  });
  const queries = [summary, clusters, models, health, coverage];
  const students = summary.data?.students ?? 0;
  const observed = summary.data?.observed_targets;
  const availability = coverage.data;
  const modelData = models.data;
  const selectedModel = modelData?.[activeModel];
  const availableModels = modelData
    ? classifierIds.filter((name) => modelData[name]).length + Number(Boolean(modelData.kmeans))
    : null;

  return (
    <>
      <section className="dashboard-hero" aria-labelledby="dashboard-title">
        <div className="dashboard-hero-copy">
          <p className="eyebrow"><Database size={15} /> UCI 697 · PORTUGAL</p>
          <h1 id="dashboard-title">Una mirada a las trayectorias estudiantiles</h1>
          <p>Consulta resultados académicos, explora la cohorte y compara modelos de abandono.</p>
          <div className="dashboard-actions">
            <Link className="btn hero-primary" to="/students">Explorar estudiantes</Link>
            <button
              className="btn hero-secondary"
              disabled={queries.some((query) => query.isFetching)}
              onClick={() => queries.forEach((query) => void query.refetch())}
            >
              <RefreshCw size={17} />
              Actualizar
            </button>
          </div>
        </div>
        <div className="dashboard-art" aria-hidden="true"><Activity size={78} strokeWidth={1.4} /></div>
      </section>
      {summary.isPending ? (
        <Loading />
      ) : summary.isError ? (
        <ErrorState error={summary.error} retry={() => void summary.refetch()} />
      ) : (
        <div className="stats-grid">
          <Card className="stat-card tone-blue">
            <div>
              <span>Estudiantes importados</span>
              <span className="stat-icon blue"><Users size={20} aria-hidden="true" /></span>
            </div>
            <strong>{count(students)}</strong>
            <p>Registros anónimos de la cohorte</p>
          </Card>
          {outcomes.map(({ key, label, icon: Icon, tone }) => {
            const value = observed?.[key] ?? 0;
            const share = students > 0 ? value / students : null;
            return (
              <Card key={key} className={`stat-card tone-${tone}`}>
                <div>
                  <span>{label}</span>
                  <span className={`stat-icon ${tone}`}><Icon size={20} aria-hidden="true" /></span>
                </div>
                <strong>{count(value)}</strong>
                <p>{share === null ? "Cohorte vacía" : `${percent(share)} de la cohorte`}</p>
                {share !== null && (
                  <div className="stat-track" aria-hidden="true"><span style={{ width: percentWidth(share) }} /></div>
                )}
              </Card>
            );
          })}
        </div>
      )}
      <div className="dashboard-charts">
        <Card>
          <div className="section-title">
            <h2>Trayectorias observadas</h2>
            <span className="subtle-tag">Datos históricos</span>
          </div>
          <p className="muted small">
            Distribución de las etiquetas del dataset
          </p>
          {summary.isPending ? (
            <Loading />
          ) : summary.isError ? (
            <ErrorState error={summary.error} />
          ) : summary.data.students === 0 ? (
            <Empty>No hay estudiantes importados.</Empty>
          ) : (
            <DistributionChart
              data={outcomes.map(({ key, color }) => ({
                name: targetLabel[key],
                value: observed?.[key] ?? 0,
                color,
              }))}
            />
          )}
        </Card>
        <Card>
          <div className="section-title">
            <h2>Perfiles académicos</h2>
            <span className="subtle-tag">K-Means</span>
          </div>
          <p className="muted small">
            Agrupaciones exploratorias del entrenamiento
          </p>
          {clusters.isPending ? (
            <Loading />
          ) : clusters.isError ? (
            <ErrorState
              error={clusters.error}
              retry={() => void clusters.refetch()}
            />
          ) : clusters.data.profiles.length ? (
            <ClusterChart profiles={clusters.data.profiles} />
          ) : (
            <Empty>No hay perfiles disponibles.</Empty>
          )}
        </Card>
        <Card>
          <div className="section-title">
            <h2>Desempeño experimental</h2>
          </div>
          <div className="dashboard-model-options" role="group" aria-label="Clasificadores para consultar métricas">
            {classifierIds.map((name) => (
              <button key={name} type="button" className="dashboard-model-option"
                aria-pressed={activeModel === name} onClick={() => setActiveModel(name)}>
                {modelLabel(name)}
              </button>
            ))}
          </div>
          <p className="muted small">Métricas del conjunto de prueba</p>
          {models.isPending ? (
            <Loading />
          ) : models.isError ? (
            <ErrorState
              error={models.error}
              retry={() => void models.refetch()}
            />
          ) : (
            <>
              {selectedModel ? <MetricBars metrics={selectedModel.metrics} /> : (
                <Empty>{modelLabel(activeModel)} no está disponible.</Empty>
              )}
              <div className="dashboard-model-links">
                <Link className="text-link" to="/models">Comparar métricas</Link>
                {selectedModel && (
                  <Link className="text-link" to={`/predictions?model=${activeModel}`}>
                    Predecir con {modelLabel(activeModel)}
                  </Link>
                )}
              </div>
            </>
          )}
        </Card>
      </div>
      <div className="grid-bottom dashboard-detail">
        <Card>
          <div className="section-title">
            <h2>Disponibilidad académica</h2>
            <Link className="text-link" to="/students">Ver filtros</Link>
          </div>
          <p className="small muted">Matrícula, aprobaciones, evaluaciones y promedio de cada semestre. Los ceros cuentan como datos disponibles.</p>
          {coverage.isPending ? (
            <Loading label="Consultando disponibilidad académica…" />
          ) : coverage.isError ? (
            <ErrorState error={coverage.error} retry={() => void coverage.refetch()} />
          ) : !availability || !availability.total ? (
            <Empty>No hay un resumen de disponibilidad para la cohorte.</Empty>
          ) : (
            <ul className="coverage-list">
              {coverageLevels.map(({ key, label, detail, tone }) => {
                const value = availability[key];
                const share = value / availability.total;
                return (
                  <li key={key} className={`tone-${tone}`}>
                    <div>
                      <Link className="coverage-link" to={`/students?academic_data=${key}`}>{label}</Link>
                      <span>{detail}</span>
                    </div>
                    <strong>{count(value)} <small>· {percent(share)}</small></strong>
                    <div className="stat-track" aria-hidden="true"><span style={{ width: percentWidth(share) }} /></div>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
        <Card>
          <div className="section-title"><h2>Actividad de análisis</h2></div>
          {summary.isPending ? <Loading /> : summary.isError ? (
            <Empty>No se pudo consultar la actividad.</Empty>
          ) : (
            <dl className="dashboard-activity">
              <div>
                <dt><Activity size={17} aria-hidden="true" /> Predicciones guardadas</dt>
                <dd>{count(summary.data.predictions)}</dd>
              </div>
              <div>
                <dt><Layers3 size={17} aria-hidden="true" /> Asignaciones a perfiles</dt>
                <dd>{count(summary.data.cluster_assignments)}</dd>
              </div>
            </dl>
          )}
          <p className="small muted">Conteos de operaciones guardadas. Cada estudiante puede tener varios registros.</p>
          <div className="dashboard-model-status">
            <span className="muted">Artefactos de análisis</span>
            <strong>{models.isPending ? "Comprobando…" : availableModels === null ? "Sin datos" : `${availableModels} de ${classifierIds.length + 1} disponibles`}</strong>
          </div>
        </Card>
      </div>
    </>
  );
}

const percentWidth = (value: number) => `${Math.min(1, Math.max(0, value)) * 100}%`;
