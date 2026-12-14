import Icon from './icons.jsx';

const NAV = [
  { section: 'Workspace', items: [{ id: 'analyze', label: 'Analyze Text', icon: 'analyze' }] },
  { section: 'Intelligence', items: [{ id: 'assistant', label: 'AI Assistant', icon: 'assistant' }] },
  { section: 'Hologram', items: [{ id: 'hologram', label: 'Hologram Studio', icon: 'hologram' }] },
  { section: 'System', items: [{ id: 'system', label: 'System', icon: 'system' }] },
];

function Pill({ cls, children }) {
  return (
    <span className={`side-pill ${cls}`}>
      <span className="dot" />
      {children}
    </span>
  );
}

export default function Sidebar({ page, onPage, system, conv }) {
  const { backend, displays } = system;
  const h = backend.health;
  const ageN = h?.age_members?.length;
  const emoN = h?.emotion_members?.length;
  const backendPill = {
    mock: ['warn', 'Inference: Mock'],
    checking: ['idle', 'Backend: checking'],
    loading: ['warn', 'Models: loading'],
    online: ['ok', 'Backend: online'],
    offline: ['err', 'Backend: offline'],
  }[backend.state];
  const aiState = conv.ai?.state;
  const aiPill =
    aiState === 'ok' || aiState === 'configured'
      ? ['ok', 'AI: ready']
      : aiState === 'not_configured'
        ? ['idle', 'AI: not set']
        : aiState === 'checking' || aiState === 'testing'
          ? ['idle', 'AI: checking']
          : ['err', 'AI: error'];

  return (
    <aside className="sidebar">
      <div className="side-brand">
        <span className="side-logo" aria-hidden="true">
          <svg viewBox="0 0 64 64">
            <circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" strokeWidth="4" />
            <circle cx="25" cy="28" r="3" fill="currentColor" />
            <circle cx="39" cy="28" r="3" fill="currentColor" />
            <path d="M23 37 Q32 45 41 37" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
          </svg>
        </span>
        <div>
          <strong>AGE &amp; EMOTION</strong>
          <span>NLP Detector</span>
        </div>
      </div>

      <nav className="side-nav" aria-label="Pages">
        {NAV.map((g) => (
          <div key={g.section} className="side-group">
            <span className="side-section">{g.section}</span>
            {g.items.map((it) => (
              <button
                key={it.id}
                type="button"
                className={`side-item ${page === it.id ? 'active' : ''}`}
                onClick={() => onPage(it.id)}
                aria-current={page === it.id ? 'page' : undefined}
                data-testid={`nav-${it.id}`}
              >
                <Icon name={it.icon} />
                {it.label}
              </button>
            ))}
          </div>
        ))}
      </nav>

      <div className="side-status">
        <span className="side-section">System status</span>
        <Pill cls={backendPill[0]}>{backendPill[1]}</Pill>
        {backend.state === 'online' && ageN != null && (
          <Pill cls="ok">
            Models: age {ageN} · emotion {emoN ?? '–'}
          </Pill>
        )}
        <Pill cls={aiPill[0]}>{aiPill[1]}</Pill>
        <Pill cls={displays > 0 ? 'ok' : 'idle'}>{displays > 0 ? `Tablet: ${displays} connected` : 'Tablet: not connected'}</Pill>
      </div>
      <p className="side-version">v2.0 · NLP project · team of 5</p>
    </aside>
  );
}
