/**
 * Browser side of the AI assistant. Talks ONLY to our own server
 * (/__assistant/*, vite-plugins/assistantProxy.js) — never to the AI provider
 * directly, so no API key is ever needed or stored in the frontend.
 */

export const SERVER_OUTDATED =
  'The running server is an older version without the AI assistant. Stop it with STOP.bat (or close the START.bat window), then run START.bat again.';

export class AssistantError extends Error {
  constructor(code, message, status) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

async function call(path, { method = 'POST', body, timeoutMs = 40000, signal } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  signal?.addEventListener('abort', () => controller.abort());
  let res;
  try {
    res = await fetch(`/__assistant/${path}`, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
      cache: 'no-store',
    });
  } catch (err) {
    if (signal?.aborted) throw new AssistantError('cancelled', 'Cancelled.');
    if (err?.name === 'AbortError') throw new AssistantError('timeout', 'The assistant did not answer in time.');
    throw new AssistantError('offline', 'Cannot reach the local server. Is START.bat still running?');
  } finally {
    clearTimeout(timer);
  }
  const type = res.headers.get('content-type') || '';
  let data = null;
  try {
    data = type.includes('application/json') ? await res.json() : null;
  } catch {
    data = null;
  }
  if (res.ok && (data === null || typeof data !== 'object')) {
    // The server answered with a web page (Vite's index.html fallback): the assistant
    // plugin is not loaded in the RUNNING server — usually an old server still running.
    throw new AssistantError('server_outdated', SERVER_OUTDATED, res.status);
  }
  if (!res.ok) {
    if (res.status === 404 && !data?.error) {
      // Our endpoint is unknown to the running server → it was started before the update.
      throw new AssistantError('server_outdated', SERVER_OUTDATED, 404);
    }
    throw new AssistantError(data?.error?.code || 'error', data?.error?.message || `Assistant error (HTTP ${res.status}).`, res.status);
  }
  return data;
}

export const assistantApi = {
  status: () => call('status', { method: 'GET', timeoutMs: 6000 }),
  test: () => call('test', { body: {}, timeoutMs: 90000 }),
  // Runs 3 real requests against the provider on the server PC (up to ~3 min); prints to the START.bat window too.
  diagnose: (model) => call('diagnose', { body: model ? { model } : {}, timeoutMs: 200000 }),
  chat: async (payload, opts) => {
    const data = await call('chat', { body: payload, timeoutMs: 90000, ...opts }); // server budget is 60 s incl. retries
    if (typeof data.reply !== 'string' || !data.reply.trim()) throw new AssistantError('empty', 'The assistant returned an empty reply.');
    return data;
  },
  tts: async (text, lang) => {
    const data = await call('tts', { body: { text, lang }, timeoutMs: 30000 });
    return data.mode === 'audio' && typeof data.url === 'string' ? data : { mode: 'browser', fallbackReason: data.fallbackReason || null };
  },
};
