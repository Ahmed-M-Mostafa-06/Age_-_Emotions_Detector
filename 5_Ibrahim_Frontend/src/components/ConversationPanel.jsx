/**
 * Conversation panel — talk to the hologram avatar.
 * All logic lives in hooks/useConversation.js; this is only the UI.
 */
import { useState } from 'react';

const PHASE_LABEL = {
  off: { text: 'Not started', cls: 'off' },
  idle: { text: 'Ready', cls: 'idle' },
  listening: { text: 'Listening…', cls: 'listening' },
  thinking: { text: 'Thinking…', cls: 'thinking' },
  speaking: { text: 'Speaking…', cls: 'speaking' },
};

function aiChip(ai) {
  switch (ai.state) {
    case 'ok':
      return { cls: 'ok', text: 'AI connected' };
    case 'configured':
      return { cls: 'idle', text: `AI ready · ${ai.status?.ai?.provider}` };
    case 'testing':
      return { cls: 'idle', text: 'Testing AI…' };
    case 'not_configured':
      return { cls: 'warn', text: 'AI not configured' };
    case 'offline':
      return { cls: 'err', text: 'Assistant server offline' };
    case 'outdated':
      return { cls: 'err', text: 'Server needs restart' };
    case 'error':
      return { cls: 'err', text: 'AI error' };
    default:
      return { cls: 'idle', text: 'Checking AI…' };
  }
}

function tabletText(t) {
  if (!t.displays) return { cls: 'warn', text: 'Tablet not connected — the voice plays on this computer.' };
  if (t.audioUnlocked === false) return { cls: 'warn', text: 'Tablet connected · sound is OFF — tap the tablet screen once (until then, auto mode speaks on this computer).' };
  if (t.audioUnlocked) {
    const ar = '';
    return { cls: ar ? 'warn' : 'ok', text: `Tablet connected · sound on${ar}` };
  }
  return { cls: 'idle', text: 'Tablet connected · waiting for its first report (tap the tablet screen).' };
}

function analysisText(a) {
  if (!a) return null;
  if (!a.available) return `Not analyzed: ${a.reason}.`;
  const parts = [];
  if (a.emotion) parts.push(`emotion ${a.emotion}${a.emotionConfidence != null ? ` ${Math.round(a.emotionConfidence * 100)}%` : ''}`);
  if (a.age) parts.push(`age ${a.age}${a.ageConfidence != null ? ` ${Math.round(a.ageConfidence * 100)}%` : ''}`);
  return `${a.source === 'api' ? 'Real model' : 'DEMO (mock) data'}: ${parts.join(' · ') || 'no labels'}`;
}

export default function ConversationPanel({ conv }) {
  const [typed, setTyped] = useState('');
  const phase = conv.active || conv.phase !== 'idle' ? conv.phase : 'off';
  const ph = PHASE_LABEL[phase];
  const chip = aiChip(conv.ai);
  const tab = tabletText(conv.tablet);
  const busy = conv.phase === 'thinking' || conv.phase === 'speaking';

  const send = (e) => {
    e.preventDefault();
    if (!typed.trim() || busy) return;
    conv.sendText(typed);
    setTyped('');
  };

  return (
    <section className="card conv-panel" aria-labelledby="conv-title" data-testid="conversation-panel">
      <div className="card-head">
        <h2 id="conv-title" className="card-title">
          <span className="step-dot">AI</span> Talk to the hologram
        </h2>
        <span className={`conv-chip ${chip.cls}`} title={conv.ai.message || ''} data-testid="ai-status">
          <span className="dot" />
          {chip.text}
        </span>
      </div>

      {conv.server?.outdated && (
        <div className="conv-alert err" role="alert" data-testid="conv-server-outdated">
          {conv.server.message}
        </div>
      )}
      {!conv.server?.outdated && conv.server?.relayEvents === false && (
        <p className="conv-meta tablet warn" data-testid="conv-relay-events">
          Tablet reports are not reaching this page yet (retrying every 10 s). If this stays, restart the server: STOP.bat, then START.bat.
        </p>
      )}

      <div className="conv-controls">
        {!conv.active ? (
          <button type="button" className="btn btn-primary" onClick={conv.startConversation} data-testid="conv-start">
            Start Conversation
          </button>
        ) : (
          <button type="button" className="btn btn-ghost conv-end" onClick={conv.endConversation} data-testid="conv-end">
            End Conversation
          </button>
        )}
      </div>

      <div className="conv-status-row">
        <span className={`conv-phase ${ph.cls}`} data-testid="conv-phase" data-phase={phase}>
          <span className="pulse" />
          {ph.text}
        </span>
        {conv.active && conv.phase !== 'listening' && (
          <button type="button" className="btn btn-small" onClick={conv.startListening} disabled={busy || !conv.sttSupported} data-testid="conv-listen">
            🎙 Start Listening
          </button>
        )}
        {conv.phase === 'listening' && (
          <button type="button" className="btn btn-small" onClick={conv.stopListening} data-testid="conv-stop-listen">
            ■ Stop Listening
          </button>
        )}
        {conv.phase === 'speaking' && (
          <button type="button" className="btn btn-small btn-ghost" onClick={conv.interrupt}>
            Stop reply
          </button>
        )}
        <button type="button" className={`btn btn-small btn-ghost ${conv.muted ? 'is-muted' : ''}`} onClick={() => conv.setMuted(!conv.muted)} aria-pressed={conv.muted} data-testid="conv-mute">
          {conv.muted ? '🔇 Unmute' : '🔊 Mute'}
        </button>
      </div>

      <div className="conv-bubbles">
        <div className="conv-bubble user" dir="auto" data-testid="conv-heard">
          <span className="who">You</span>
          {conv.phase === 'listening' && conv.interim ? <em>{conv.interim}</em> : conv.heard || <span className="faint">{conv.sttSupported ? 'Press Start Conversation and speak…' : 'Type your message below.'}</span>}
        </div>
        <div className="conv-bubble bot" dir="auto" data-testid="conv-reply">
          <span className="who">
            {conv.ai.status?.name || 'Avatar'}
            {conv.reply && <span className={`emo emo-${conv.reply.emotion}`}>{conv.reply.emotion}</span>}
          </span>
          {conv.phase === 'thinking' ? <span className="faint">…</span> : conv.reply?.text || <span className="faint">The reply appears here.</span>}
        </div>
        {conv.analysisInfo && (
          <p className="conv-meta" data-testid="conv-analysis">
            Analysis sent to the AI → {analysisText(conv.analysisInfo)}
          </p>
        )}
      </div>

      {conv.error && (
        <div className="conv-alert err" role="alert" data-testid="conv-error">
          {conv.error.message}
          <button type="button" onClick={conv.dismissError} aria-label="Dismiss">
            ×
          </button>
        </div>
      )}
      {conv.notice && !conv.error && (
        <div className="conv-alert warn" role="status" data-testid="conv-notice">
          {conv.notice}
        </div>
      )}

      <form className="conv-type" onSubmit={send}>
        <input
          type="text"
          dir="auto"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Type instead of speaking (English)…"
          maxLength={1500}
          aria-label="Type a message to the avatar"
          data-testid="conv-input"
        />
        <button type="submit" className="btn btn-small" disabled={busy || !typed.trim()} data-testid="conv-send">
          Send
        </button>
      </form>

      <div className="conv-settings">
        <label>
          Voice from
          <select value={conv.voiceTarget} onChange={(e) => conv.setVoiceTarget(e.target.value)} data-testid="conv-voice-target">
            <option value="auto">Tablet if connected (auto)</option>
            <option value="tablet">Tablet only</option>
            <option value="local">This computer</option>
          </select>
        </label>
        <label className="check">
          <input type="checkbox" checked={conv.autoListen} onChange={(e) => conv.setAutoListen(e.target.checked)} />
          Listen again after each reply
        </label>
        <button type="button" className="btn btn-small btn-ghost" onClick={conv.testConnection} disabled={conv.ai.state === 'testing'}>
          Test AI
        </button>
        <button type="button" className="btn btn-small btn-ghost" onClick={conv.runDiagnosis} disabled={conv.diagnosis?.running} data-testid="conv-diagnose">
          {conv.diagnosis?.running ? 'Diagnosing… (up to 3 min)' : 'Diagnose AI'}
        </button>
        <button type="button" className="btn btn-small btn-ghost" onClick={conv.clearHistory} disabled={busy || !conv.turns}>
          Clear chat ({conv.turns})
        </button>
      </div>
      <p className={`conv-meta tablet ${tab.cls}`} data-testid="conv-tablet">
        {tab.text}
      </p>
      {conv.ai.message && conv.ai.state !== 'ok' && <p className="conv-meta">{conv.ai.message}</p>}
      {conv.diagnosis && !conv.diagnosis.running && (
        <details className="conv-diagnosis" open data-testid="conv-diagnosis">
          <summary className={conv.diagnosis.ok ? 'ok' : 'err'}>{conv.diagnosis.ok ? 'Diagnosis: the AI provider answered ✓' : 'Diagnosis: AI provider problem ✗'}</summary>
          {conv.diagnosis.findings?.map((f) => (
            <p key={f} className="conv-meta">
              {f}
            </p>
          ))}
          {conv.diagnosis.lines?.length > 0 && <pre dir="ltr">{conv.diagnosis.lines.join('\n')}</pre>}
        </details>
      )}
      {!conv.sttSupported && <p className="conv-meta">Voice input needs Chrome or Edge on the PC. You can still type.</p>}
    </section>
  );
}
