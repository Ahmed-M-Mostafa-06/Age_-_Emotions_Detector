import { useState } from 'react';

const TITLES = {
  network: 'Cannot reach the backend',
  timeout: 'The request timed out',
  server: 'The server returned an error',
  invalid: 'Unexpected response from the server',
};

/** API error banner with retry / dismiss and optional technical details. */
export default function ErrorMessage({ error, onRetry, onDismiss }) {
  const [open, setOpen] = useState(false);
  if (!error) return null;
  const title = TITLES[error.kind] || 'Something went wrong';
  const hasDetails = Boolean(error.details || error.raw);

  return (
    <div className="error-banner" role="alert">
      <div className="error-icon" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2 1 21h22L12 2Zm-1 6h2v6h-2V8Zm0 8h2v2h-2v-2Z" /></svg>
      </div>
      <div className="error-body">
        <strong>{title}</strong>
        <p>{error.message}</p>
        {hasDetails && (
          <>
            <button type="button" className="link-btn" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
              {open ? 'Hide' : 'Show'} technical details
            </button>
            {open && (
              <pre className="error-details">
                {error.status ? `HTTP ${error.status}\n` : ''}
                {error.details ? `${error.details}\n` : ''}
                {error.raw ? JSON.stringify(error.raw, null, 2) : ''}
              </pre>
            )}
          </>
        )}
        <div className="error-actions">
          {onRetry && (
            <button type="button" className="btn btn-small btn-primary" onClick={onRetry}>
              Retry
            </button>
          )}
          {onDismiss && (
            <button type="button" className="btn btn-small btn-ghost" onClick={onDismiss}>
              Dismiss
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
