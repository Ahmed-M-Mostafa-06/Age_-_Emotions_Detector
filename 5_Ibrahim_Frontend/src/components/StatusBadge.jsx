import { useEffect, useState } from 'react';
import { checkBackend } from '../services/api.js';
import { config } from '../services/config.js';

/** Shows whether the app runs in mock mode or which backend it talks to (and if it is reachable). */
export default function StatusBadge() {
  const [state, setState] = useState(config.useMockApi ? 'mock' : 'checking');

  useEffect(() => {
    if (config.useMockApi) return undefined;
    let alive = true;
    const run = () => checkBackend().then((r) => alive && setState(r.ok ? 'online' : 'offline'));
    run();
    const id = setInterval(run, 30000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const text = {
    mock: 'Mock API · demo mode',
    checking: 'Checking backend…',
    online: 'Backend online',
    offline: 'Backend unreachable',
  }[state];

  return (
    <span className={`status-badge ${state}`} title={config.useMockApi ? 'VITE_USE_MOCK_API=true' : config.apiBaseUrl} data-testid="status-badge">
      <span className="status-dot" aria-hidden="true" />
      {text}
      {!config.useMockApi && <code>{config.apiBaseUrl.replace(/^https?:\/\//, '')}</code>}
    </span>
  );
}
