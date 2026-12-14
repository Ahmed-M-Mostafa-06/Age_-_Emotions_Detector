/**
 * In-memory store for generated speech audio, shared by the assistant proxy
 * (which creates audio with a server-side TTS provider) and the hologram relay
 * (which serves it to the tablet at /__hologram/audio/<id>).
 *
 * Audio never travels inside the JSON relay state: the state only carries the
 * short URL. Clips expire after 10 minutes; at most 30 are kept.
 */
import crypto from 'node:crypto';

const MAX_ITEMS = 30;
const TTL_MS = 10 * 60 * 1000;
const items = new Map();

function prune() {
  const now = Date.now();
  for (const [id, item] of items) if (now - item.at > TTL_MS) items.delete(id);
  while (items.size > MAX_ITEMS) items.delete(items.keys().next().value);
}

export const audioStore = {
  put(buffer, mime) {
    prune();
    const id = crypto.randomBytes(9).toString('base64url');
    items.set(id, { buffer, mime, at: Date.now() });
    return id;
  },
  get(id) {
    prune();
    return items.get(id) || null;
  },
};
