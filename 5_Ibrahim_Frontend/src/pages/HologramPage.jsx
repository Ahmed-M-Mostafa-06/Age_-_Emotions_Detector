/**
 * /hologram — dedicated hologram display for the MDF box with ONE 45° acrylic
 * plate (hologram_box_sheet_cm.pdf). The Samsung Galaxy Tab A7 lies screen-down
 * on top of the box; the plate reflects the screen toward the viewer.
 *
 * Shows ONLY the reflected image on pure black. It follows the latest result of
 * the main page (API or mock) through the Vite hologram relay.
 * Tap the screen: fullscreen + landscape lock + SOUND ON (browsers only allow
 * sound after a tap). The side control panel (orientation, scale, X / Y / Z,
 * rotation, reset) opens with a later tap, the ⚙ button or the S key and stays
 * open until hidden again — the hologram keeps rendering either way. Settings
 * are saved on this device only (they never change the dashboard avatar).
 *
 * Voice: when the PC sends a reply (state.speech with target 'tablet') the
 * tablet speaks it and moves the avatar's lips; it reports speech-start / end
 * back to the PC so the PC knows when to listen again. With target 'local' the
 * PC speaks and the hologram only moves its lips (silent).
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import HologramPlate from '../components/hologram/HologramPlate.jsx';
import {
  DEFAULT_SETTINGS,
  LIMITS,
  PLACEMENT_KEYS,
  hasSavedSettings,
  loadPanelOpen,
  loadSettings,
  osUpsideDown,
  savePanelOpen,
  sanitizeSettings,
  saveSettings,
} from '../components/hologram/hologramSettings.js';
import { publishDisplayEvent, subscribeHologramState } from '../services/hologramSync.js';
import { createSpeechPlayer, isAudioUnlocked, unlockAudio, voiceSupport } from '../services/speechPlayer.js';

const STALE_SPEECH_MS = 20000; // ignore old replies replayed after a reconnect

const IDLE_STATE = { status: 'idle', expression: 'neutral' };

async function enterFullscreenLandscape() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
  } catch {
    /* not allowed */
  }
  // Lock the tablet's NORMAL landscape: lying flat in the box, auto-rotate would
  // otherwise pick either landscape and turn the hologram upside-down at random.
  try {
    await screen.orientation?.lock?.('landscape-primary');
  } catch {
    try {
      await screen.orientation?.lock?.('landscape');
    } catch {
      /* not supported (desktop / iOS) — osFlipped below still compensates */
    }
  }
}

const orientationType = () => screen.orientation?.type || '';

const fmt = (v, d = 2) => `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}`;

function Slider({ id, label, value, onChange, display }) {
  const [min, max, step] = LIMITS[id];
  return (
    <label>
      <span>
        {label} <output data-testid={`holo-val-${id}`}>{display(value)}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} data-testid={`holo-${id}`} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

export default function HologramPage() {
  const [state, setState] = useState(IDLE_STATE);
  const [conn, setConn] = useState('connecting');
  const [settings, setSettings] = useState(loadSettings);
  // First run of this version: open the panel so the box can be calibrated once.
  const [panelOpen, setPanelOpenState] = useState(() => loadPanelOpen(!hasSavedSettings()));
  const [started, setStarted] = useState(false);
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });
  const [orient, setOrient] = useState(orientationType);
  const [soundOn, setSoundOn] = useState(false);
  const speechRef = useRef({ active: false });
  const reportRef = useRef(false); // should speech events be reported to the PC (tablet is the speaker)?
  const [player] = useState(() =>
    createSpeechPlayer({
      speechRef,
      onEvent: (e) => {
        if (reportRef.current) publishDisplayEvent(e);
      },
    }),
  );
  const lastSpeechId = useRef(null);

  const sayHello = useCallback(() => {
    publishDisplayEvent({ type: 'hello', audioUnlocked: isAudioUnlocked(), voices: voiceSupport() });
  }, []);

  // Page chrome: no scrolling, no zoom gestures, black everywhere.
  useEffect(() => {
    document.documentElement.classList.add('hologram-route');
    document.title = 'Hologram · Age & Emotion Detector';
    const onResize = () => {
      setViewport({ w: window.innerWidth, h: window.innerHeight });
      setOrient(orientationType());
    };
    const onOrient = () => setOrient(orientationType());
    window.addEventListener('resize', onResize);
    screen.orientation?.addEventListener?.('change', onOrient);
    return () => {
      document.documentElement.classList.remove('hologram-route');
      window.removeEventListener('resize', onResize);
      screen.orientation?.removeEventListener?.('change', onOrient);
    };
  }, []);

  // Hologram Studio (PC app) can calibrate this tablet remotely: apply each new command once.
  useEffect(
    () =>
      subscribeHologramState(
        (s) => setState(s),
        setConn,
        (cmd) => {
          if (!cmd?.settings) return;
          let last = 0;
          try {
            last = Number(localStorage.getItem('aed-holo-control-at')) || 0;
          } catch {
            /* storage blocked */
          }
          if (cmd.sentAt && cmd.sentAt <= last) return;
          try {
            localStorage.setItem('aed-holo-control-at', String(cmd.sentAt || Date.now()));
          } catch {
            /* storage blocked */
          }
          setSettings((cur) => sanitizeSettings({ ...cur, ...cmd.settings }));
        },
      ),
    [],
  );

  // Tell the PC whether this display can play sound and which voices it has.
  useEffect(() => {
    sayHello();
    const synth = window.speechSynthesis;
    const onVoices = () => sayHello();
    synth?.addEventListener?.('voiceschanged', onVoices);
    const t = setInterval(sayHello, 30000);
    return () => {
      synth?.removeEventListener?.('voiceschanged', onVoices);
      clearInterval(t);
    };
  }, [sayHello, conn]);

  // Speak replies sent by the PC.
  const speech = state?.speech || null;
  useEffect(() => {
    if (!speech) {
      if (player.playingId) player.stop();
      return;
    }
    if (speech.id === lastSpeechId.current) return;
    if (speech.issuedAt && Date.now() - speech.issuedAt > STALE_SPEECH_MS) return;
    lastSpeechId.current = speech.id;
    const speakHere = speech.target === 'tablet';
    reportRef.current = speakHere;
    if (speakHere && !isAudioUnlocked()) publishDisplayEvent({ type: 'speech-warning', id: speech.id, reason: 'audio-locked' });
    player.play(speech, { silent: !speakHere || !isAudioUnlocked() });
  }, [speech, player]);
  useEffect(() => player.setMuted(Boolean(state?.muted)), [state?.muted, player]);
  useEffect(() => () => player.stop(), [player]);
  useEffect(() => saveSettings(settings), [settings]);
  // Report the current settings so Hologram Studio on the PC shows (and previews) exactly what this tablet uses.
  useEffect(() => {
    publishDisplayEvent({ type: 'settings', settings });
  }, [settings, conn]);

  // Keep the screen awake where the browser allows it (needs HTTPS on most tablets).
  useEffect(() => {
    let lock = null;
    const request = async () => {
      try {
        lock = await navigator.wakeLock?.request('screen');
      } catch {
        /* unavailable on plain http */
      }
    };
    request();
    const onVis = () => document.visibilityState === 'visible' && request();
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      lock?.release?.().catch(() => {});
    };
  }, []);

  const setPanelOpen = useCallback((open) => {
    setPanelOpenState(open);
    savePanelOpen(open);
  }, []);

  // Keyboard (PC testing / Bluetooth keyboard): S toggles the panel.
  useEffect(() => {
    const onKey = (e) => {
      if (e.target?.tagName === 'INPUT') return;
      if (e.key === 's' || e.key === 'S') setPanelOpen(!panelOpen);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [panelOpen, setPanelOpen]);

  const start = () => {
    if (!isAudioUnlocked()) {
      unlockAudio().then((ok) => {
        setSoundOn(ok);
        sayHello();
      });
    }
    if (!started) {
      setStarted(true);
      enterFullscreenLandscape();
      return true;
    }
    return false;
  };

  const onTap = () => {
    if (start()) return; // first tap: fullscreen + sound only
    setPanelOpen(!panelOpen);
  };

  const onGear = (e) => {
    e.stopPropagation();
    start();
    setPanelOpen(!panelOpen);
  };

  const set = (patch) => setSettings((s) => ({ ...s, ...patch }));
  const resetPlacement = () => set(Object.fromEntries(PLACEMENT_KEYS.map((k) => [k, DEFAULT_SETTINGS[k]])));

  const portrait = viewport.h > viewport.w;
  const osFlipped = osUpsideDown(orient);

  return (
    <div className="holo-page" onClick={onTap} data-testid="hologram-page">
      <HologramPlate state={state} settings={settings} speechRef={speechRef} osFlipped={osFlipped} />

      {settings.guides && (
        <div className="plate-guides" data-testid="hologram-guides">
          <span className="g-top">▲ this edge → {settings.tabletTop === 'back' ? 'BACK of the box (top of the hologram)' : 'FRONT of the box (viewer side)'}</span>
          <span className="g-bottom">▼ this edge → {settings.tabletTop === 'back' ? 'FRONT of the box (viewer side)' : 'BACK of the box (top of the hologram)'}</span>
          <span className="g-centre">Screen face-down over the 23 × 14 cm lid window · acrylic at 45°</span>
        </div>
      )}

      <div className={`holo-status ${conn}`} title={`Connection: ${conn}`} data-testid="hologram-conn">
        <span className="dot" />
        {conn === 'live' ? '' : conn === 'connecting' ? 'connecting…' : 'offline'}
      </div>
      {started && !soundOn && !isAudioUnlocked() && (
        <div className="holo-sound" data-testid="hologram-sound-off">
          sound off · tap once
        </div>
      )}

      {!started && (
        <div className="holo-start" data-testid="hologram-start">
          <p>Tap anywhere to start full-screen and turn on sound</p>
          <span>Tap again (or ⚙) to show / hide the control panel</span>
        </div>
      )}

      {portrait && <div className="holo-rotate">Rotate the tablet to landscape</div>}

      <button
        type="button"
        className={`holo-gear ${panelOpen ? 'on' : ''}`}
        onClick={onGear}
        title={panelOpen ? 'Hide controls (S)' : 'Show controls (S)'}
        aria-label={panelOpen ? 'Hide controls' : 'Show controls'}
        data-testid="hologram-gear"
      >
        ⚙
      </button>

      {panelOpen && (
        <div className="holo-panel" onClick={(e) => e.stopPropagation()} data-testid="hologram-settings">
          <div className="pp-head">
            <span>Hologram controls</span>
            <button type="button" style={{ flex: '0 0 auto' }} onClick={() => setPanelOpen(false)} data-testid="hologram-hide">
              Hide
            </button>
          </div>
          <span className="pp-hint">Saved on this tablet only · the dashboard avatar is not affected.</span>

          <span className="pp-section">Orientation (look through the acrylic)</span>
          <div className="pp-row">
            <button
              type="button"
              className={settings.tabletTop === 'front' ? 'on' : ''}
              onClick={() => set({ tabletTop: settings.tabletTop === 'front' ? 'back' : 'front' })}
              data-testid="holo-flip"
              title="Use when the avatar looks upside-down in the box (tablet top edge toward the viewer)"
            >
              Flip upside-down
            </button>
            <button type="button" className={settings.swapLR ? 'on' : ''} onClick={() => set({ swapLR: !settings.swapLR })} data-testid="holo-mirror">
              Mirror left/right
            </button>
          </div>
          <div className="pp-row">
            <button type="button" className={settings.testCard ? 'on' : ''} onClick={() => set({ testCard: !settings.testCard })} data-testid="holo-testcard">
              Test card
            </button>
            <button type="button" className={settings.guides ? 'on' : ''} onClick={() => set({ guides: !settings.guides })}>
              Placement guide
            </button>
          </div>
          <span className="pp-hint">
            With the test card on: “▲ TOP” must be at the top and “ABC 123” must read normally in the box. Upside-down → Flip upside-down. Reads backwards → Mirror
            left/right.
          </span>
          {osFlipped && <span className="pp-warn">Tablet auto-rotated 180° — compensated automatically.</span>}

          <span className="pp-section">Avatar</span>
          <Slider id="scale" label="Scale" value={settings.scale} display={(v) => `${Math.round(v * 100)}%`} onChange={(v) => set({ scale: v })} />
          <Slider id="posX" label="Position X (left/right)" value={settings.posX} display={(v) => fmt(v)} onChange={(v) => set({ posX: v })} />
          <Slider id="posY" label="Position Y (up/down)" value={settings.posY} display={(v) => fmt(v)} onChange={(v) => set({ posY: v })} />
          <Slider id="posZ" label="Position Z (depth)" value={settings.posZ} display={(v) => fmt(v)} onChange={(v) => set({ posZ: v })} />
          <Slider id="rotation" label="Rotation" value={settings.rotation} display={(v) => `${fmt(v, 0)}°`} onChange={(v) => set({ rotation: v })} />
          <span className="pp-hint">X / Y / rotation are as seen in the box (after the reflection).</span>

          <div className="pp-row">
            <button type="button" className={settings.hud ? 'on' : ''} onClick={() => set({ hud: !settings.hud })}>
              Age/emotion panel
            </button>
            <button type="button" onClick={() => enterFullscreenLandscape()}>
              Fullscreen
            </button>
          </div>
          <div className="pp-row">
            <button type="button" onClick={resetPlacement} data-testid="holo-reset-placement">
              Reset size/position
            </button>
            <button type="button" onClick={() => set({ ...DEFAULT_SETTINGS })} data-testid="holo-reset">
              Reset all
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
