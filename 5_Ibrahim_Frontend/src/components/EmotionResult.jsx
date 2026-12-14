import ConfidenceBar from './ConfidenceBar.jsx';
import ProbabilityList from './ProbabilityList.jsx';
import { mapEmotion } from '../utils/emotionMapping.js';

export default function EmotionResult({ emotion, mapping, loading }) {
  const color = mapping?.meta?.color || 'var(--accent)';
  return (
    <article
      className={`card result-card emotion-card ${loading ? 'is-loading' : ''}`}
      style={{ '--emotion-color': color }}
      aria-busy={loading}
    >
      <header className="result-head">
        <span className="result-icon emotion" aria-hidden="true">
          <svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM8.5 8a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3Zm7 0a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3ZM12 17.5a5.5 5.5 0 0 1-4.9-3h9.8a5.5 5.5 0 0 1-4.9 3Z" /></svg>
        </span>
        <div>
          <h3>Emotion Detection</h3>
          <p className="result-sub">Emotion expressed in the text</p>
        </div>
      </header>

      {loading ? (
        <div className="skeleton-block" aria-hidden="true">
          <span className="skeleton skeleton-lg" />
          <span className="skeleton skeleton-sm" />
        </div>
      ) : emotion && mapping ? (
        <>
          <p className="result-value emotion-value" data-testid="emotion-value">
            <span className="emotion-dot" style={{ background: color }} aria-hidden="true" />
            {mapping.displayLabel}
          </p>
          {mapping.isKnown && mapping.rawLabel.toLowerCase() !== mapping.displayLabel.toLowerCase() && (
            <p className="raw-label">Model label: “{mapping.rawLabel}”</p>
          )}
          {!mapping.isKnown && (
            <p className="raw-label warn">Unrecognised label — the avatar shows the Neutral expression.</p>
          )}
          <ConfidenceBar value={emotion.confidence} color={color} />
          <ProbabilityList items={emotion.probabilities} colorFor={(l) => mapEmotion(l).meta.color} />
        </>
      ) : (
        <p className="result-empty">No prediction yet</p>
      )}
    </article>
  );
}
