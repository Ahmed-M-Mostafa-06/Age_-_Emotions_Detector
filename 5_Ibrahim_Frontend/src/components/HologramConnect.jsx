/**
 * "Hologram display" card on the main page:
 *  - Open Hologram Display button (new tab / window)
 *  - the URL to type on the tablet (LAN IPv4 from the Vite relay)
 *  - how many hologram displays are currently connected
 */
import { useEffect, useState } from 'react';
import { fetchHologramInfo } from '../services/hologramSync.js';

export default function HologramConnect() {
  const [info, setInfo] = useState(null);
  const [error, setError] = useState(false);
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = () =>
      fetchHologramInfo()
        .then((i) => {
          if (!alive) return;
          setInfo(i);
          setError(false);
        })
        .catch(() => alive && setError(true));
    load();
    const id = setInterval(load, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const port = info?.port || window.location.port || 5173;
  const lan = (info?.addresses || []).filter((a) => a.likelyWifiOrLan);
  const others = (info?.addresses || []).filter((a) => !a.likelyWifiOrLan);
  const urlFor = (ip) => `http://${ip}:${port}/hologram`;

  const open = () => window.open('/hologram', 'aed-hologram-display', 'noopener');

  const copy = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      /* clipboard blocked */
    }
  };

  return (
    <section className="card holo-connect" aria-labelledby="holo-connect-title">
      <div className="card-head">
        <h2 id="holo-connect-title" className="card-title">
          <span className="step-dot">4</span> Hologram display
        </h2>
        {info && (
          <span className={`holo-count ${info.displays > 0 ? 'on' : ''}`} data-testid="holo-count">
            <span className="status-dot" /> {info.displays} display{info.displays === 1 ? '' : 's'} connected
          </span>
        )}
      </div>

      <button type="button" className="btn btn-primary holo-open" onClick={open} data-testid="open-hologram">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M10 2 1 17h18L10 2Zm0 3.8L15.6 15H4.4L10 5.8Z" /></svg>
        Open Hologram Display
      </button>

      <div className="holo-urls">
        <span className="samples-label">On the tablet (same Wi-Fi), open:</span>
        {lan.length > 0 &&
          lan.map((a) => (
            <div key={a.address} className="holo-url">
              <code data-testid="tablet-url">{urlFor(a.address)}</code>
              <button type="button" className="chip" onClick={() => copy(urlFor(a.address))}>
                {copied === urlFor(a.address) ? 'Copied' : 'Copy'}
              </button>
              <span className="holo-if">{a.interface}</span>
            </div>
          ))}
        {info && lan.length === 0 && others.length > 0 && (
          <div className="holo-url">
            <code data-testid="tablet-url">{urlFor(others[0].address)}</code>
            <span className="holo-if">{others[0].interface}</span>
          </div>
        )}
        {info && info.addresses.length === 0 && <p className="holo-note">No network address found — connect this computer to Wi-Fi.</p>}
        {error && (
          <p className="holo-note">
            Tablet sync needs the Vite server (<code>npm run dev</code> or <code>npm run preview</code>). Restart it after updating vite.config.js.
          </p>
        )}
      </div>
      <p className="capability-note">
        The hologram shows the same result as this page (age group, emotion, confidence when available). Demo results are labelled DEMO on the
        hologram too.
      </p>
    </section>
  );
}
