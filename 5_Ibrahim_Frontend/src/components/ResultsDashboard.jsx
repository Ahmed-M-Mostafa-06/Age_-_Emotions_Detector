import AgeResult from './AgeResult.jsx';
import EmotionResult from './EmotionResult.jsx';
import LoadingIndicator from './LoadingIndicator.jsx';
import ErrorMessage from './ErrorMessage.jsx';
import { config } from '../services/config.js';

export default function ResultsDashboard({ status, result, error, notice, onRetry, onDismissError }) {
  const loading = status === 'loading';
  const isDemo = result?.source === 'mock';

  return (
    <section className="dashboard" aria-labelledby="results-title" aria-live="polite">
      <div className="section-head">
        <h2 id="results-title">
          <span className="step-dot">2</span> Results
        </h2>
        {status === 'success' && result && (
          <span className={`source-badge ${isDemo ? 'demo' : 'live'}`} data-testid="source-badge">
            {isDemo ? 'DEMO RESULT — mock data, not an AI prediction' : 'Live model prediction'}
          </span>
        )}
      </div>

      {status === 'error' && <ErrorMessage error={error} onRetry={onRetry} onDismiss={onDismissError} />}
      {notice && <p className="notice">{notice}</p>}

      {status === 'idle' && !result && (
        <div className="empty-state">
          <div className="empty-art" aria-hidden="true">
            <span /> <span /> <span />
          </div>
          <p>
            Results will appear here after you click <strong>Analyze</strong>. The avatar will react to the detected emotion.
          </p>
        </div>
      )}

      {loading && <LoadingIndicator />}

      {(result || loading) && (
        <div className="result-grid">
          <AgeResult age={result?.age} loading={loading} />
          <EmotionResult emotion={result?.emotion} mapping={result?.emotionMapping} loading={loading} />
        </div>
      )}

      {result && !loading && (
        <div className="result-meta">
          <span>
            Source: <strong>{isDemo ? 'Mock API (demo)' : `${config.apiBaseUrl}${result.endpoint}`}</strong>
          </span>
          {result.model && (
            <span>
              Model: <strong>{result.model}</strong>
            </span>
          )}
          <span>
            Updated: <strong>{result.receivedAt.toLocaleTimeString()}</strong>
          </span>
          {config.showRawResponse && (
            <details className="raw-json">
              <summary>Raw response</summary>
              <pre>{JSON.stringify(result.raw, null, 2)}</pre>
            </details>
          )}
        </div>
      )}
    </section>
  );
}
