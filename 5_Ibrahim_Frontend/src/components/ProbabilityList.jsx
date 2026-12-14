/** Per-class probabilities — only rendered when the backend returns a distribution. */
export default function ProbabilityList({ items, colorFor, max = 6 }) {
  if (!items || items.length < 2) return null;
  return (
    <details className="prob-list">
      <summary>All class scores ({items.length})</summary>
      <ul>
        {items.slice(0, max).map((p) => (
          <li key={p.label}>
            <span className="prob-label">{p.label}</span>
            <span className="prob-track">
              <span className="prob-fill" style={{ width: `${p.value * 100}%`, background: colorFor?.(p.label) || 'var(--accent)' }} />
            </span>
            <span className="prob-val">{(p.value * 100).toFixed(1)}%</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
