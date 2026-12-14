/**
 * Hologram view — full-screen black stage for the Pepper's-ghost hologram box
 * (tablet lies screen-down on top, image reflects off the 45° acrylic plate).
 *
 * - Pure black background (black = transparent in the reflection).
 * - Flip / rotate controls because the reflection mirrors the screen.
 * - Settings are remembered in this browser.
 * - Opened standalone with ?view=hologram it follows the emotion shown in the
 *   main window on the same device (BroadcastChannel).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import Avatar3D from './Avatar3D.jsx';
import { EMOTION_META } from '../utils/emotionMapping.js';

const STORAGE_KEY = 'aed-hologram-settings';
export const HOLOGRAM_CHANNEL = 'aed-emotion';

function loadSettings() {
  try {
    return { flipX: false, flipY: false, rotate: false, showLabel: true, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}') };
  } catch {
    return { flipX: false, flipY: false, rotate: false, showLabel: true };
  }
}

export default function HologramView({ expression: initialExpression = 'neutral', label, onExit, standalone = false }) {
  const [settings, setSettings] = useState(loadSettings);
  const [remote, setRemote] = useState(null); // standalone window: state received from the main window
  const [controlsVisible, setControlsVisible] = useState(true);
  const hideTimer = useRef(null);
  const rootRef = useRef(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
    } catch {
      /* storage unavailable — settings just won't persist */
    }
  }, [settings]);

  // Standalone window: follow the main window's emotion.
  useEffect(() => {
    if (!standalone || typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel(HOLOGRAM_CHANNEL);
    ch.onmessage = (e) => e.data?.expression && setRemote({ expression: e.data.expression, label: e.data.label });
    ch.postMessage({ type: 'hello' });
    return () => ch.close();
  }, [standalone]);

  const poke = useCallback(() => {
    setControlsVisible(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControlsVisible(false), 3000);
  }, []);

  useEffect(() => {
    hideTimer.current = setTimeout(() => setControlsVisible(false), 3000);
    const onKey = (e) => {
      if (e.key === 'Escape' && onExit && !document.fullscreenElement) onExit();
      if (e.key.toLowerCase() === 'h') setSettings((s) => ({ ...s, flipX: !s.flipX }));
      if (e.key.toLowerCase() === 'v') setSettings((s) => ({ ...s, flipY: !s.flipY }));
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      clearTimeout(hideTimer.current);
    };
  }, [onExit, poke]);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await rootRef.current?.requestFullscreen();
    } catch {
      /* fullscreen not allowed — ignore */
    }
  };

  const synced = standalone && remote ? remote : { expression: initialExpression, label };
  const meta = EMOTION_META[synced.expression] || EMOTION_META.neutral;
  const sx = settings.flipX ? -1 : 1;
  const sy = settings.flipY ? -1 : 1;
  const transform = `scale(${sx}, ${sy}) rotate(${settings.rotate ? 180 : 0}deg)`;
  const toggle = (k) => setSettings((s) => ({ ...s, [k]: !s[k] }));

  return (
    <div ref={rootRef} className={`hologram ${controlsVisible ? '' : 'hide-cursor'}`} onPointerMove={poke} onClick={poke}>
      <div className="hologram-stage" style={{ transform }}>
        <Avatar3D expression={synced.expression} accentColor={meta.color} hologram interactive={false} className="hologram-canvas" />
        {settings.showLabel && (
          <div className="hologram-label" style={{ color: meta.color }}>
            {synced.label || meta.label}
          </div>
        )}
      </div>

      <div className={`hologram-controls ${controlsVisible ? 'visible' : ''}`}>
        <button type="button" className={settings.flipX ? 'on' : ''} onClick={() => toggle('flipX')} title="Mirror left/right (H)">
          ⇋ Mirror
        </button>
        <button type="button" className={settings.flipY ? 'on' : ''} onClick={() => toggle('flipY')} title="Flip upside down (V)">
          ⇅ Flip
        </button>
        <button type="button" className={settings.rotate ? 'on' : ''} onClick={() => toggle('rotate')}>
          ⟳ 180°
        </button>
        <button type="button" className={settings.showLabel ? 'on' : ''} onClick={() => toggle('showLabel')}>
          Label
        </button>
        <button type="button" onClick={toggleFullscreen}>⛶ Fullscreen</button>
        {onExit && (
          <button type="button" className="exit" onClick={onExit}>
            ✕ Exit
          </button>
        )}
      </div>
      <p className={`hologram-tip ${controlsVisible ? 'visible' : ''}`}>
        Place the tablet screen-down on the box. Use Mirror / Flip until the reflected avatar stands upright and faces you.
      </p>
    </div>
  );
}
