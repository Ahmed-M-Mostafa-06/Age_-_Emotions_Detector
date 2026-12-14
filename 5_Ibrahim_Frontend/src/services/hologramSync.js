/**
 * Hologram sync — moves the current result from the main page to hologram
 * displays (other tabs, or the tablet over Wi-Fi) through the Vite relay
 * (vite-plugins/hologramRelay.js). Same-device tabs also get it instantly
 * through BroadcastChannel.
 *
 * State shape (all fields optional except status/expression):
 * {
 *   status: 'idle' | 'loading' | 'success' | 'error',
 *   expression: 'happy' | 'sad' | 'angry' | 'neutral' | 'fear',
 *   emotionLabel, emotionKnown, emotionConfidence (0–1 | null),
 *   ageLabel, ageConfidence (0–1 | null),
 *   source: 'mock' | 'api' | null,   // mock results are shown as DEMO on the hologram
 *   preview: boolean,                // expression chosen with a preview button
 *   activity: 'idle'|'listening'|'thinking'|'speaking',   // conversation state
 *   speech: { id, text, lang, emotion, mode, url, issuedAt } | null,  // reply to speak on the tablet
 *   voiceTarget: 'tablet'|'local', muted: boolean,
 *   updatedAt: number
 * }
 */
const ENDPOINT = '/__hologram';
const CHANNEL = 'aed-hologram-state';

let lastSent = '';
let channel = null;
function getChannel() {
  if (!channel && typeof BroadcastChannel !== 'undefined') channel = new BroadcastChannel(CHANNEL);
  return channel;
}

export async function publishHologramState(state) {
  const body = JSON.stringify(state);
  if (body === lastSent) return;
  lastSent = body;
  try {
    getChannel()?.postMessage(state);
  } catch {
    /* ignore */
  }
  try {
    await fetch(`${ENDPOINT}/state`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true });
  } catch {
    // Relay not available (e.g. static hosting) — same-device tabs still work via BroadcastChannel.
  }
}

/**
 * Subscribe to hologram state. Returns an unsubscribe function.
 * @param {(state: object) => void} onState
 * @param {(status: 'connecting'|'live'|'offline') => void} [onStatus]
 */
export function subscribeHologramState(onState, onStatus = () => {}, onControl = null) {
  let closed = false;
  let es = null;
  let pollTimer = null;
  let lastAt = 0;

  const accept = (s) => {
    if (!s || typeof s !== 'object') return;
    const at = s.updatedAt || 0;
    if (at && at < lastAt) return; // ignore stale messages
    lastAt = at || lastAt;
    onState(s);
  };

  const ch = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL) : null;
  if (ch) ch.onmessage = (e) => accept(e.data);

  const poll = async () => {
    try {
      const res = await fetch(`${ENDPOINT}/state`, { cache: 'no-store' });
      if (!res.ok) throw new Error(String(res.status));
      onStatus('live');
      accept(await res.json());
    } catch {
      onStatus('offline');
    }
    if (!closed) pollTimer = setTimeout(poll, 1000);
  };

  onStatus('connecting');
  if (typeof EventSource !== 'undefined') {
    es = new EventSource(`${ENDPOINT}/events`);
    es.onopen = () => onStatus('live');
    es.onmessage = (e) => {
      try {
        accept(JSON.parse(e.data));
      } catch {
        /* ignore malformed */
      }
    };
    es.onerror = () => onStatus(es.readyState === EventSource.CLOSED ? 'offline' : 'connecting');
    if (onControl) {
      es.addEventListener('control', (e) => {
        try {
          onControl(JSON.parse(e.data));
        } catch {
          /* ignore malformed */
        }
      });
    }
  } else {
    poll();
  }

  return () => {
    closed = true;
    es?.close();
    clearTimeout(pollTimer);
    ch?.close();
  };
}

/** LAN addresses + connected display count (from the Vite relay). */
export async function fetchHologramInfo() {
  const res = await fetch(`${ENDPOINT}/info`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (!(res.headers.get('content-type') || '').includes('application/json')) throw new Error('relay not available (got a web page)');
  const info = await res.json();
  return {
    displays: Number(info?.displays) || 0,
    lastDisplay: info?.lastDisplay ?? null,
    addresses: Array.isArray(info?.addresses) ? info.addresses : [],
    port: info?.port ?? null,
    // Servers before the voice update do not list features → treated as outdated.
    features: Array.isArray(info?.features) ? info.features : [],
    ...info,
  };
}

/* ------------------------------------------------------------------------
 * Display → controller channel: the tablet reports back to the main page
 * (sound unlocked, available voices, speech started / ended / failed).
 * --------------------------------------------------------------------- */

export async function publishDisplayEvent(event) {
  try {
    await fetch(`${ENDPOINT}/display`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...event, sentAt: Date.now() }),
      keepalive: true,
    });
  } catch {
    /* relay not available */
  }
}

/**
 * Subscribe to display events on the main page. Returns an unsubscribe function.
 * onAvailability(true|false) reports whether the stream is connected. A 404
 * (old server) makes EventSource give up, so we retry every 10 s: after the
 * server is restarted the channel comes back without reloading the page.
 */
export function subscribeDisplayEvents(onEvent, onAvailability = () => {}) {
  if (typeof EventSource === 'undefined') return () => {};
  let es = null;
  let retry = null;
  let stopped = false;
  const connect = () => {
    es = new EventSource(`${ENDPOINT}/display-events`);
    es.onopen = () => onAvailability(true);
    es.onmessage = (e) => {
      try {
        onEvent(JSON.parse(e.data));
      } catch {
        /* ignore malformed */
      }
    };
    es.onerror = () => {
      if (es.readyState !== EventSource.CLOSED) return; // browser is reconnecting by itself
      onAvailability(false);
      es.close();
      if (!stopped) retry = setTimeout(connect, 10000);
    };
  };
  connect();
  return () => {
    stopped = true;
    clearTimeout(retry);
    es?.close();
  };
}

/* ------------------------------------------------------------------------
 * Hologram Studio → display: remote calibration (flip, mirror, size, …).
 * --------------------------------------------------------------------- */

/** Send the full hologram settings to every connected display. Resolves to { seq, displays } or null. */
export async function publishHologramControl(settings) {
  try {
    const res = await fetch(`${ENDPOINT}/control`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ settings }),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
