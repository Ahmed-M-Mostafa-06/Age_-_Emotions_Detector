import { useCallback, useState } from 'react';
import Avatar3D from './Avatar3D.jsx';
import { EMOTION_META, EXPRESSION_LIST } from '../utils/emotionMapping.js';

function capabilityText(cap) {
  if (!cap) return null;
  if (cap.kind === 'procedural') {
    const why = cap.url && cap.reason ? ` (${cap.url}: ${cap.reason})` : '';
    return `Built-in procedural avatar${why} · all 5 facial expressions are rendered with real geometry (brows, eyelids, mouth, pupils).`;
  }
  const parts = [];
  if (cap.arkitCount) parts.push(`${cap.arkitCount}/52 ARKit blendshapes`);
  if (cap.visemeCount) parts.push(`${cap.visemeCount}/15 visemes`);
  if (cap.vrmCount) parts.push(`${cap.vrmCount} VRM expressions`);
  if (cap.hasEyeNodes) parts.push('eye bones');
  if (cap.hasHeadBone) parts.push('head bone');
  const found = parts.length ? parts.join(' · ') : 'no facial controls';
  if (cap.facialSupport === 'morph') {
    const lip = cap.visemeCount >= 15 ? 'lip-sync ready' : cap.visemeCount ? 'lip-sync partial' : 'no visemes → lip-sync will use jaw/mouth shapes';
    return `GLB model · ${found} · ${lip}.`;
  }
  if (cap.facialSupport === 'clips') {
    return `GLB model · ${found}; using emotion animation clips (${cap.emotionClips.join(', ')}).`;
  }
  return `GLB model · ${found}. Facial expressions are NOT supported by this model, so only head pose changes.`;
}

export default function AvatarPanel({ expression, emotionLabel, isPreview, isUnknown, onPreview, onClearPreview, onOpenHologram, loading, activity, speechRef }) {
  const [capabilities, setCapabilities] = useState(null);
  const handleCapabilities = useCallback((c) => setCapabilities(c), []);
  const meta = EMOTION_META[expression] || EMOTION_META.neutral;

  return (
    <section className="card avatar-panel" aria-labelledby="avatar-title" style={{ '--emotion-color': meta.color }}>
      <div className="card-head">
        <h2 id="avatar-title" className="card-title">
          <span className="step-dot">3</span> 3D Avatar
        </h2>
        <button type="button" className="btn btn-small btn-ghost" onClick={onOpenHologram} title="Full-screen black view for the hologram box">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M10 2 2 6v8l8 4 8-4V6l-8-4Zm0 2.2L15.6 7 10 9.8 4.4 7 10 4.2ZM4 8.6l5 2.5v5.3l-5-2.5V8.6Zm7 7.8v-5.3l5-2.5v5.3l-5 2.5Z" /></svg>
          Hologram mode
        </button>
      </div>

      <div className="viewer">
        <Avatar3D expression={expression} activity={activity || (loading ? 'thinking' : 'idle')} speechRef={speechRef} accentColor={meta.color} onCapabilities={handleCapabilities} />
        <div className="viewer-overlay">
          <span className="expression-pill" data-testid="avatar-expression" data-expression={expression}>
            <span className="emotion-dot" style={{ background: meta.color }} />
            {isUnknown ? `${emotionLabel} → Neutral` : meta.label}
            {isPreview && <em> · preview</em>}
          </span>
          {(loading || activity === 'thinking') && <span className="thinking-pill">thinking…</span>}
          {activity === 'listening' && <span className="thinking-pill">listening…</span>}
          {activity === 'speaking' && <span className="thinking-pill">speaking…</span>}
        </div>
        <p className="viewer-hint">Drag to rotate · scroll to zoom</p>
      </div>

      <div className="preview-row">
        <span className="samples-label">Preview expressions:</span>
        <div className="preview-buttons" role="group" aria-label="Preview avatar expressions">
          {EXPRESSION_LIST.map((key) => (
            <button
              key={key}
              type="button"
              className={`chip expr-chip ${isPreview && expression === key ? 'active' : ''}`}
              style={{ '--chip-color': EMOTION_META[key].color }}
              onClick={() => onPreview(key)}
              aria-pressed={isPreview && expression === key}
            >
              {EMOTION_META[key].label}
            </button>
          ))}
          {isPreview && (
            <button type="button" className="chip" onClick={onClearPreview}>
              ↺ Back to result
            </button>
          )}
        </div>
      </div>
      <p className="capability-note">{capabilityText(capabilities)} Preview buttons only change the avatar — they do not call the model.</p>
    </section>
  );
}
