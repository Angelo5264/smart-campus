import { MODEL_LABELS, ModelName } from "../api/models";

interface Props { value: ModelName; onChange: (m: ModelName) => void; }

export function ModelSelector({ value, onChange }: Props) {
  return (
    <div role="tablist" aria-label="Modelo predictivo" style={{ display: "flex", gap: 8 }}>
      {(Object.keys(MODEL_LABELS) as ModelName[]).map((m) => (
        <button key={m} role="tab" aria-selected={m === value}
          onClick={() => onChange(m)}
          style={{ fontWeight: m === value ? 700 : 400 }}>
          {MODEL_LABELS[m]}
        </button>
      ))}
    </div>
  );
}
