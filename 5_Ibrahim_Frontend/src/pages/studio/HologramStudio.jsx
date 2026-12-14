/**
 * Hologram Studio — everything for the Pepper's ghost box inside the app:
 *  - live preview of exactly what the tablet shows (same renderer, same settings)
 *  - "Viewer view": what the audience sees in the 45° acrylic
 *  - tablet pairing: QR code + URL (Windows Mobile hotspot or same Wi-Fi)
 *  - remote calibration: flip / mirror / test card / size / position, sent to the tablet
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import HologramPlate from '../../components/hologram/HologramPlate.jsx';
import { DEFAULT_SETTINGS, LIMITS, PLACEMENT_KEYS, reflectionTransform, sanitizeSettings } from '../../components/hologram/hologramSettings.js';
import { publishHologramControl } from '../../services/hologramSync.js';
import Icon from '../../components/shell/icons.jsx';

const HOTSPOT_IP = '192.168.137.1'; // Windows Mobile hotspot always uses this address
const STUDIO_KEY = 'aed-studio-holo-settings';
const fmt = (v, d = 2) => `${v > 0 ? '+' : ''}${Number(v).toFixed(d)}`;

function loadStudioSettings() {
  try {
    return sanitizeSettings(JSON.parse(localStorage.getItem(STUDIO_KEY) || 'null'));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function Slider({ id, label, value, onChange, display }) {
  const [min, max, step] = LIMITS[id];
  return (
    <label className="studio-slider">
      <span>
        {label} <output>{display(value)}</output>
      </span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} data-testid={`studio-${id}`} />
    </label>
  );
}

function pickAddress(addresses) {
  const hotspot = addresses.find((a) => a.address === HOTSPOT_IP);
  return (hotspot || addresses.find((a) => a.likelyWifiOrLan) || addresses[0] || null)?.address || null;
}

export default function HologramStudio({ holoState, speechRef, system, onShowHere }) {
  const info = system.relay.info;
  const displays = system.displays;
  const addresses = useMemo(() => info?.addresses || [], [info]);
  const port = info?.port || Number(window.location.port) || 5173;

  const [view, setView] = useState('tablet');
  const [chosenIp, setChosenIp] = useState(null);
  const ip = chosenIp && addresses.some((a) => a.address === chosenIp) ? chosenIp : pickAddress(addresses);
  const url = ip ? `http://${ip}:${port}/hologram` : null;
  const [qr, setQr] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!url) {
      setQr(null);
      return;
    }
    QRCode.toDataURL(url, { margin: 1, width: 360, color: { dark: '#000000', light: '#ffffff' } })
      .then(setQr)
      .catch(() => setQr(null));
  }, [url]);

  // Settings: the tablet's own settings when it reported them, otherwise the last ones used here.
  const [settings, setSettings] = useState(loadStudioSettings);
  const lastLocalEdit = useRef(0);
  const tabletSettings = info?.tabletSettings || null;
  const tabletAt = tabletSettings?.reportedAt || 0;
  useEffect(() => {
    if (!tabletSettings) return;
    if (Date.now() - lastLocalEdit.current < 2500) return; // our own change is still on its way
    setSettings(sanitizeSettings(tabletSettings));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabletAt]);
  useEffect(() => {
    try {
      localStorage.setItem(STUDIO_KEY, JSON.stringify(settings));
    } catch {
      /* storage blocked */
    }
  }, [settings]);

  const sendTimer = useRef(null);
  const update = (patch) => {
    lastLocalEdit.current = Date.now();
    setSettings((cur) => {
      const next = sanitizeSettings({ ...cur, ...patch });
      clearTimeout(sendTimer.current);
      sendTimer.current = setTimeout(() => publishHologramControl(next), 120); // sliders: send at most ~8×/s
      return next;
    });
  };
  const resetPlacement = () => update(Object.fromEntries(PLACEMENT_KEYS.map((k) => [k, DEFAULT_SETTINGS[k]])));

  // Viewer view = tablet screen seen through the 45° plate (the plate mirrors the axis that faces the viewer).
  const screen = reflectionTransform(settings);
  const physical = settings.tabletTop === 'front' ? { x: 1, y: -1 } : { x: -1, y: 1 };
  const viewerCss = `scale(${screen.sx * physical.x}, ${screen.sy * physical.y})`;
  const viewerUpright = screen.sx * physical.x === 1 && screen.sy * physical.y === 1;

  const copy = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  const last = info?.lastDisplay;

  return (
    <div className="studio-grid holo-studio">
      <section className="card studio-preview">
        <div className="card-head">
          <div className="badge-row">
            <span className="shell-badge accent">
              <span className="dot" />
              Scene: {holoState.status === 'loading' ? 'Analyzing' : holoState.activity !== 'idle' ? 'Assistant' : holoState.status === 'success' ? 'Result' : 'Idle'} (auto)
            </span>
            <span className={`shell-badge ${displays > 0 ? 'ok' : 'idle'}`}>
              <span className="dot" />
              {displays > 0 ? `Tablet connected (${displays})` : 'Tablet not connected'}
            </span>
          </div>
          <div className="seg" role="tablist">
            <button type="button" className={view === 'tablet' ? 'on' : ''} onClick={() => setView('tablet')} data-testid="view-tablet">
              Tablet screen
            </button>
            <button type="button" className={view === 'viewer' ? 'on' : ''} onClick={() => setView('viewer')} data-testid="view-viewer">
              Viewer view
            </button>
          </div>
        </div>

        <div className="studio-screen" data-testid="studio-preview">
          <HologramPlate state={holoState} settings={settings} speechRef={speechRef} cssOverride={view === 'viewer' ? viewerCss : null} />
        </div>

        <p className="capability-note">
          {view === 'tablet'
            ? 'Exactly what the Galaxy Tab A7 shows (2000 × 1200, mirrored on purpose — the acrylic mirrors it back).'
            : viewerUpright
              ? 'What the audience sees in the acrylic (tablet placed as in the drawing): upright and readable.'
              : 'Mirrored compared to the standard placement — keep it only if your box really needed “Mirror left/right”.'}
        </p>
        <div className="btn-row">
          <button type="button" className="btn btn-ghost btn-small" onClick={onShowHere}>
            <Icon name="screen" size={16} /> Show full-screen on this computer
          </button>
        </div>
      </section>

      <div className="studio-col">
        <section className="card">
          <div className="card-head">
            <h2 className="card-title">
              <Icon name="tablet" /> Tablet connection
            </h2>
            <span className={`shell-badge ${displays > 0 ? 'ok' : 'idle'}`}>
              <span className="dot" />
              {displays > 0 ? `${displays} connected` : 'waiting'}
            </span>
          </div>
          <ol className="pair-steps">
            <li>
              Laptop: <strong>Settings → Network → Mobile hotspot → On</strong> (or use the same Wi-Fi).
            </li>
            <li>Connect the tablet to that network, then scan the QR code with its camera.</li>
            <li>Chrome opens the hologram — tap the screen once (full-screen + sound), put it in the box.</li>
          </ol>

          {addresses.length > 1 && (
            <div className="ip-chips">
              {addresses.map((a) => (
                <button key={a.address} type="button" className={`chip ${a.address === ip ? 'active' : ''}`} onClick={() => setChosenIp(a.address)} title={a.interface}>
                  {a.address === HOTSPOT_IP ? 'Hotspot ' : ''}
                  {a.address}
                </button>
              ))}
            </div>
          )}

          {url ? (
            <div className="pair-box">
              {qr ? <img src={qr} alt={`QR code for ${url}`} className="pair-qr" data-testid="pair-qr" /> : <div className="pair-qr empty" />}
              <div className="pair-info">
                <code data-testid="tablet-url">{url}</code>
                <button type="button" className="btn btn-small btn-ghost" onClick={copy}>
                  <Icon name="copy" size={15} /> {copied ? 'Copied' : 'Copy URL'}
                </button>
                <span className="capability-note">If the tablet cannot open it: allow Node.js in the Windows firewall (Private + Public networks).</span>
              </div>
            </div>
          ) : (
            <p className="holo-note">{system.relay.ok === false ? 'Hologram relay not reachable — restart the app.' : 'No network found — turn on Mobile hotspot or connect to Wi-Fi.'}</p>
          )}

          {displays > 0 && (
            <div className="pair-status">
              <span>Sound on tablet: {last?.audioUnlocked ? 'on' : 'off — tap the tablet screen once'}</span>
              <span>Calibration sync: {tabletSettings ? 'live' : 'waiting for the tablet'}</span>
            </div>
          )}
        </section>

        <section className="card">
          <div className="card-head">
            <h2 className="card-title">
              <Icon name="hologram" /> Calibration
            </h2>
            <span className="capability-note">{displays > 0 ? 'Changes go to the tablet instantly' : 'Saved — sent when the tablet connects'}</span>
          </div>
          <div className="studio-toggles">
            <button type="button" className={`chip ${settings.tabletTop === 'front' ? 'active' : ''}`} onClick={() => update({ tabletTop: settings.tabletTop === 'front' ? 'back' : 'front' })} data-testid="studio-flip">
              Flip upside-down
            </button>
            <button type="button" className={`chip ${settings.swapLR ? 'active' : ''}`} onClick={() => update({ swapLR: !settings.swapLR })} data-testid="studio-mirror">
              Mirror left/right
            </button>
            <button type="button" className={`chip ${settings.testCard ? 'active' : ''}`} onClick={() => update({ testCard: !settings.testCard })} data-testid="studio-testcard">
              Test card
            </button>
            <button type="button" className={`chip ${settings.hud ? 'active' : ''}`} onClick={() => update({ hud: !settings.hud })}>
              Age/emotion panel
            </button>
            <button type="button" className={`chip ${settings.guides ? 'active' : ''}`} onClick={() => update({ guides: !settings.guides })}>
              Placement guide (tablet)
            </button>
          </div>
          <p className="capability-note">Test card on: “▲ TOP” must be at the top and “ABC 123” must read normally in the box.</p>
          <Slider id="scale" label="Scale" value={settings.scale} display={(v) => `${Math.round(v * 100)}%`} onChange={(v) => update({ scale: v })} />
          <Slider id="posX" label="Position X (left/right)" value={settings.posX} display={(v) => fmt(v)} onChange={(v) => update({ posX: v })} />
          <Slider id="posY" label="Position Y (up/down)" value={settings.posY} display={(v) => fmt(v)} onChange={(v) => update({ posY: v })} />
          <Slider id="posZ" label="Position Z (depth)" value={settings.posZ} display={(v) => fmt(v)} onChange={(v) => update({ posZ: v })} />
          <Slider id="rotation" label="Rotation" value={settings.rotation} display={(v) => `${fmt(v, 0)}°`} onChange={(v) => update({ rotation: v })} />
          <div className="btn-row">
            <button type="button" className="btn btn-ghost btn-small" onClick={resetPlacement}>
              Reset size/position
            </button>
            <button type="button" className="btn btn-ghost btn-small" onClick={() => update({ ...DEFAULT_SETTINGS })}>
              Reset all
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
