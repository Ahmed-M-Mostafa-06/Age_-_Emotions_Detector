import { useId, useRef } from 'react';
import { config } from '../services/config.js';

const SAMPLES = [
  { label: 'Joyful', text: "I can't believe it — I finally got accepted! I'm so happy and excited to start this new chapter with my friends." },
  { label: 'Sad', text: 'Since she moved away the house feels empty. I miss our long talks and I feel lonely most evenings.' },
  { label: 'Angry', text: 'This is the third time they cancelled my order without telling me. Honestly I am furious, it is completely unfair.' },
  { label: 'Fearful', text: "My exam is tomorrow and I'm terrified. I keep worrying that I will forget everything and panic." },
  { label: 'Neutral', text: 'The meeting has been moved to Thursday at 10 am. Please bring the updated report and the attendance sheet.' },
];

/**
 * Text input card: textarea, character counter, Analyze / Clear buttons.
 * Keyboard: Ctrl+Enter (⌘+Enter on Mac) analyzes, Esc clears validation message.
 */
export default function TextInput({ value, onChange, onAnalyze, onClear, loading, validationError, onDismissValidation }) {
  const id = useId();
  const textareaRef = useRef(null);
  const max = config.maxInputLength;
  const length = value.length;
  const nearLimit = length > max * 0.9;

  const handleKeyDown = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      e.preventDefault();
      onAnalyze();
    } else if (e.key === 'Escape' && validationError) {
      onDismissValidation?.();
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onAnalyze();
  };

  const handleClear = () => {
    onClear();
    textareaRef.current?.focus();
  };

  return (
    <form className="card input-card" onSubmit={handleSubmit} noValidate>
      <div className="card-head">
        <label htmlFor={id} className="card-title">
          <span className="step-dot">1</span> Enter text to analyze
        </label>
        <span className="kbd-hint" aria-hidden="true">
          <kbd>Ctrl</kbd> + <kbd>Enter</kbd> to analyze
        </span>
      </div>

      <div className={`textarea-wrap ${validationError ? 'has-error' : ''}`}>
        <textarea
          id={id}
          ref={textareaRef}
          value={value}
          onChange={(e) => onChange(e.target.value.slice(0, max))}
          onKeyDown={handleKeyDown}
          maxLength={max}
          rows={7}
          placeholder="Type or paste a few sentences or a paragraph written by someone — a post, a message, a short story… The system will estimate the writer's age group and the emotion in the text."
          aria-invalid={Boolean(validationError)}
          aria-describedby={`${id}-counter ${validationError ? `${id}-error` : ''}`}
          disabled={false}
          spellCheck
        />
        <div className="textarea-footer">
          <span id={`${id}-counter`} className={`counter ${nearLimit ? 'warn' : ''}`}>
            {length.toLocaleString()} / {max.toLocaleString()} characters
          </span>
        </div>
      </div>

      {validationError && (
        <p id={`${id}-error`} className="field-error" role="alert">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-.9 4h1.8v5.2H9.1V6Zm0 6.8h1.8v1.8H9.1v-1.8Z" /></svg>
          {validationError}
        </p>
      )}

      <div className="samples" aria-label="Example texts">
        <span className="samples-label">Try an example:</span>
        {SAMPLES.map((s) => (
          <button key={s.label} type="button" className="chip" onClick={() => onChange(s.text)} disabled={loading}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="actions">
        <button type="button" className="btn btn-ghost" onClick={handleClear} disabled={loading && !value}>
          <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M6.3 5 10 8.7 13.7 5 15 6.3 11.3 10l3.7 3.7-1.3 1.3-3.7-3.7L6.3 15 5 13.7 8.7 10 5 6.3 6.3 5Z" /></svg>
          Clear
        </button>
        <button type="submit" className="btn btn-primary" disabled={loading} aria-busy={loading}>
          {loading ? (
            <>
              <span className="btn-spinner" aria-hidden="true" /> Analyzing…
            </>
          ) : (
            <>
              <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M9 2a7 7 0 0 1 5.6 11.2l3.6 3.6-1.4 1.4-3.6-3.6A7 7 0 1 1 9 2Zm0 2a5 5 0 1 0 0 10A5 5 0 0 0 9 4Z" /></svg>
              Analyze
            </>
          )}
        </button>
      </div>
    </form>
  );
}
