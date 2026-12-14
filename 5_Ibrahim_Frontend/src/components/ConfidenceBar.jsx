/**
 * Confidence display. Renders nothing meaningful when the backend sent no
 * confidence — we never show an invented number.
 */
export default function ConfidenceBar({ value, color = 'var(--accent)', label = 'Confidence' }) {
  if (value === null || value === undefined) {
    return <p className="confidence-missing">Confidence score not provided by the model</p>;
  }
  const pct = Math.round(value * 1000) / 10;
  return (
    <div className="confidence">
      <div className="confidence-row">
        <span>{label}</span>
        <strong>{pct}%</strong>
      </div>
      <div
        className="confidence-track"
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
      >
        <div className="confidence-fill" style={{ width: `${pct}%`, background: color }} />
      </div>
    </div>
  );
}
