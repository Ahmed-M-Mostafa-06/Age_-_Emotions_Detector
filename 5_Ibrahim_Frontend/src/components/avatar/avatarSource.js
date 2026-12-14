/**
 * Which avatar to show — decided ONCE per page and shared by every canvas
 * (dashboard viewer, same-device hologram view, /hologram on the tablet), so
 * the PC and the hologram always show the same character.
 *
 *   1. URL override (handy for testing on one device):
 *        ?avatar=procedural          force the built-in procedural avatar
 *        ?avatar=/models/other.glb   try another model file from /public
 *   2. VITE_AVATAR_MODEL_URL in .env (e.g. /models/avatar.glb)
 *   3. nothing set / file missing / file broken → procedural avatar
 *
 * The file is checked with a HEAD request first, because the dev server answers
 * unknown paths with index.html instead of a 404.
 */
import { useEffect, useState } from 'react';

const ENV_URL = (import.meta.env.VITE_AVATAR_MODEL_URL || '').trim();

function requestedUrl() {
  try {
    const param = new URLSearchParams(window.location.search).get('avatar');
    if (param === 'procedural') return '';
    if (param && /^\/[\w./-]+\.(glb|gltf)$/i.test(param)) return param;
  } catch {
    /* no window (tests) */
  }
  return ENV_URL;
}

let probe = null;
const listeners = new Set();
let current = null;

function setCurrent(value) {
  current = value;
  listeners.forEach((fn) => fn(value));
}

function startProbe() {
  if (probe) return probe;
  const url = requestedUrl();
  if (!url) {
    setCurrent({ kind: 'procedural', url: null, reason: 'no model configured' });
    probe = Promise.resolve(current);
    return probe;
  }
  setCurrent({ kind: 'checking', url });
  probe = fetch(url, { method: 'HEAD' })
    .then((res) => {
      const type = res.headers.get('content-type') || '';
      if (type.includes('text/html')) {
        // Vite answers a missing file with index.html (HTTP 200), so this means "no such file".
        throw new Error(`no file with this exact name in /public — check for a hidden double extension like avatar.glb.glb`);
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}, ${type || 'no content-type'}`);
      setCurrent({ kind: 'glb', url });
    })
    .catch((err) => {
      console.warn(`[avatar] Model not found at ${url} (${err.message}). Using the procedural avatar.`);
      setCurrent({ kind: 'procedural', url, reason: `model not found (${err.message})` });
    })
    .then(() => current);
  return probe;
}

/** Called when the GLB downloads but cannot be parsed/rendered. Switches every canvas to the fallback. */
export function reportModelFailure(url, error) {
  if (current?.kind === 'procedural') return;
  console.warn(`[avatar] ${url} failed to load (${error?.message || error}). Using the procedural avatar.`);
  setCurrent({ kind: 'procedural', url, reason: `model failed to load (${String(error?.message || 'unknown error').slice(0, 90)})` });
}

/** { kind: 'checking' | 'glb' | 'procedural', url, reason? } */
export function useAvatarSource() {
  const [source, setSource] = useState(() => {
    startProbe();
    return current;
  });
  useEffect(() => {
    listeners.add(setSource);
    return () => listeners.delete(setSource);
  }, []);
  // `current` may have changed between the first render and subscribing.
  return current ?? source;
}
