import { ClipboardCheck, ClipboardList, ListChecks, TrendingUp } from "lucide-react";
import { academicIndicators, type AcademicFeatures } from "../../utils/academic";
import { count, percent } from "../../utils/format";
import { Card } from "../common/UI";

const fixed = new Intl.NumberFormat("es-PE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const signed = new Intl.NumberFormat("es-PE", {
  maximumFractionDigits: 2,
  minimumFractionDigits: 2,
  signDisplay: "exceptZero",
});

export function AcademicIndicators({ features }: { features: AcademicFeatures }) {
  const { approval, withoutEvaluation, evaluations, gradeChange } = academicIndicators(features);
  const cards = [
    {
      label: "Tasa de aprobación",
      icon: ListChecks,
      tone: "teal",
      value: approval && percent(approval.ratio),
      calculation: approval && `${count(approval.total)} aprobadas de ${count(approval.enrolled)} matriculadas`,
      definition: "Total de unidades aprobadas ÷ total de unidades matriculadas.",
    },
    {
      label: "Unidades sin evaluación",
      icon: ClipboardList,
      tone: "amber",
      value: withoutEvaluation && percent(withoutEvaluation.ratio),
      calculation: withoutEvaluation && `${count(withoutEvaluation.total)} sin evaluación de ${count(withoutEvaluation.enrolled)} matriculadas`,
      definition: "Total de unidades sin evaluación ÷ total de unidades matriculadas.",
    },
    {
      label: "Evaluaciones por unidad",
      icon: ClipboardCheck,
      tone: "blue",
      value: evaluations && fixed.format(evaluations.ratio),
      calculation: evaluations && `${count(evaluations.total)} evaluaciones en ${count(evaluations.enrolled)} unidades matriculadas`,
      definition: "Total de evaluaciones registradas ÷ total de unidades matriculadas. Una unidad puede tener varias evaluaciones.",
    },
    {
      label: "Cambio de promedio",
      icon: TrendingUp,
      tone: "violet",
      value: gradeChange && `${signed.format(gradeChange.difference)} pts`,
      calculation: gradeChange && `${fixed.format(gradeChange.second)} − ${fixed.format(gradeChange.first)}`,
      definition: "Promedio del segundo semestre menos el del primero, en la escala de 0 a 20.",
    },
  ];

  return (
    <section id="academic-indicators" aria-labelledby="academic-indicators-title">
      <div className="section-title">
        <h2 id="academic-indicators-title">Indicadores académicos</h2>
        <span className="subtle-tag">Dos semestres</span>
      </div>
      <div className="semester-summary-grid academic-indicators-grid">
        {cards.map(({ label, icon: Icon, tone, value, calculation, definition }) => (
          <Card key={label} className={`academic-kpi tone-${tone}`}>
            <div className="academic-kpi-heading">
              <h3>{label}</h3>
              <span className={`stat-icon ${tone}`}><Icon size={18} aria-hidden="true" /></span>
            </div>
            <strong>{value ?? "No disponible"}</strong>
            {calculation && <p className="indicator-calculation">{calculation}</p>}
            <p className="small muted">{definition}</p>
          </Card>
        ))}
      </div>
      <p className="small muted indicator-note">
        Los cocientes dividen los totales de ambos semestres. Requieren datos válidos y al menos una unidad matriculada. El cambio conserva el cero cuando está registrado.
      </p>
    </section>
  );
}
