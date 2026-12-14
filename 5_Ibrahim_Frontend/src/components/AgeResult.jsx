import ConfidenceBar from './ConfidenceBar.jsx';
import ProbabilityList from './ProbabilityList.jsx';

export default function AgeResult({ age, loading }) {
  return (
    <article className={`card result-card age-card ${loading ? 'is-loading' : ''}`} aria-busy={loading}>
      <header className="result-head">
        <span className="result-icon age" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 12a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9Zm0 2c-4.4 0-8 2.2-8 5v2h16v-2c0-2.8-3.6-5-8-5Z" /></svg>
        </span>
        <div>
          <h3>Age Detection</h3>
          <p className="result-sub">Estimated age group of the writer</p>
        </div>
      </header>

      {loading ? (
        <div className="skeleton-block" aria-hidden="true">
          <span className="skeleton skeleton-lg" />
          <span className="skeleton skeleton-sm" />
        </div>
      ) : age ? (
        <>
          <p className="result-value" data-testid="age-value">{age.label}</p>
          <ConfidenceBar value={age.confidence} color="linear-gradient(90deg, #22d3ee, #14b8a6)" />
          <ProbabilityList items={age.probabilities} />
        </>
      ) : (
        <p className="result-empty">No prediction yet</p>
      )}
    </article>
  );
}
