import { classifierIds, modelLabel, type ClassifierId } from "../../utils/models";

export function ClassifierSelect({
  value, onChange, disabled,
}: {
  value: ClassifierId;
  onChange: (model: ClassifierId) => void;
  disabled?: boolean;
}) {
  return (
    <label className="prediction-model">
      <span>Modelo de clasificación</span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as ClassifierId)}
      >
        {classifierIds.map((id) => <option key={id} value={id}>{modelLabel(id)}</option>)}
      </select>
    </label>
  );
}
