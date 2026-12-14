/**
 * Assistant proxy — the SERVER side of the AI conversation (runs inside the
 * Vite dev / preview server started by START.bat; nothing extra to launch).
 *
 * API keys are read here from .env.local (names WITHOUT the VITE_ prefix), so
 * they never reach the browser bundle.
 *
 *   GET  /__assistant/status   what is configured (never the key itself)
 *   POST /__assistant/test     tiny request to check the provider really answers
 *   POST /__assistant/chat     { message, history, lang, analysis } → { reply, emotion, language }
 *   POST /__assistant/tts      { text, lang } → { mode: 'audio', url } | { mode: 'browser' }
 *
 * Provider-independent: every provider is called through the OpenAI-compatible
 * Chat Completions format (Groq, Gemini, OpenAI, Ollama, LM Studio, …).
 * By default only THIS computer may call /chat, /test and /tts, so other
 * devices on the Wi-Fi cannot spend your API quota (ASSISTANT_ALLOW_LAN=true
 * to allow them).
 */
import { audioStore } from './audioStore.js';
import { DEFAULT_AI_TIMEOUT_MS, diagnoseProvider, makeMasker } from './aiDiagnostics.js';
import { MAX_MESSAGE, buildChatBody, buildMessages, describeResponse, parseAssistantContent } from './chatRequest.js';

export { parseAssistantContent }; // kept for existing tests / imports

const PRESETS = {
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', reasoningEffort: 'low' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.5-flash-lite', reasoningEffort: 'low' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: '' },
  ollama: { baseUrl: 'http://localhost:11434/v1', model: '', noKey: true },
  custom: { baseUrl: '', model: '' },
};

const MAX_BODY = 64 * 1024;

function readConfig(env) {
  const provider = (env.AI_PROVIDER || '').trim().toLowerCase();
  const preset = PRESETS[provider] || PRESETS.custom;
  const ai = {
    provider: provider || null,
    baseUrl: (env.AI_BASE_URL || preset.baseUrl || '').trim().replace(/\/+$/, ''),
    model: (env.AI_MODEL || preset.model || '').trim(),
    apiKey: (env.AI_API_KEY || '').trim(),
    noKey: Boolean(preset.noKey),
    timeoutMs: Number(env.AI_TIMEOUT_MS) || DEFAULT_AI_TIMEOUT_MS,
    maxTokens: Number(env.AI_MAX_TOKENS) || 1024,
    reasoningEffort: (env.AI_REASONING_EFFORT ?? preset.reasoningEffort ?? '').trim(),
    fallbackModel: (env.AI_FALLBACK_MODEL || '').trim(),
    // One attempt may wait at most this long; a stuck request is cancelled and retried inside AI_TIMEOUT_MS.
    attemptTimeoutMs: Number(env.AI_ATTEMPT_TIMEOUT_MS) || 25000,
    maxRetries: Math.max(0, Math.min(5, env.AI_MAX_RETRIES !== undefined && env.AI_MAX_RETRIES !== '' ? Number(env.AI_MAX_RETRIES) : 2)),
    jsonMode: String(env.AI_JSON_MODE ?? 'true').toLowerCase() !== 'false',
    temperature: env.AI_TEMPERATURE !== undefined && env.AI_TEMPERATURE !== '' ? Number(env.AI_TEMPERATURE) : 0.7,
  };
  ai.missing = [];
  if (!ai.provider) ai.missing.push('AI_PROVIDER');
  if (!ai.baseUrl) ai.missing.push('AI_BASE_URL');
  if (!ai.model) ai.missing.push('AI_MODEL');
  if (!ai.apiKey && !ai.noKey) ai.missing.push('AI_API_KEY');
  ai.configured = ai.missing.length === 0;

  const ttsProvider = (env.TTS_PROVIDER || 'browser').trim().toLowerCase();
  const tts = {
    provider: ttsProvider,
    baseUrl: (env.TTS_BASE_URL || '').trim().replace(/\/+$/, ''),
    apiKey: (env.TTS_API_KEY || '').trim(),
    model: (env.TTS_MODEL || '').trim(),
    voiceAr: (env.TTS_VOICE_AR || '').trim(),
    voiceEn: (env.TTS_VOICE_EN || '').trim(),
    format: (env.TTS_FORMAT || 'mp3').trim(),
    timeoutMs: Number(env.TTS_TIMEOUT_MS) || 20000,
  };
  tts.configured = ttsProvider === 'openai' && Boolean(tts.baseUrl && tts.model && (tts.voiceAr || tts.voiceEn));

  return {
    ai,
    tts,
    name: (env.ASSISTANT_NAME || 'Nour').trim(),
    allowLan: String(env.ASSISTANT_ALLOW_LAN || '').toLowerCase() === 'true',
    rateLimit: Number(env.ASSISTANT_RATE_LIMIT) || 20, // requests per minute
  };
}



/** Pull {reply, emotion, language} out of the model output, tolerating extra text. */

class ProviderError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function scrub(message, key) {
  return makeMasker(key)(String(message || '').slice(0, 300));
}

/** One line per AI request in the START.bat window: provider, model, HTTP status, duration, error (masked). */
let logLine = (line) => console.log(line);
function logCall(ai, startedAt, result) {
  const secs = ((Date.now() - startedAt) / 1000).toFixed(1);
  logLine(`  [assistant] ${ai.provider}/${ai.model} → ${result} (${secs} s)`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * One request to one model. Throws ProviderError; `retryable` marks provider-side
 * overload / temporary errors (HTTP 503 "UNAVAILABLE / high demand", 500, 502).
 */
async function attemptChat(ai, model, messages, { maxTokens, json = ai.jsonMode, timeoutMs }) {
  const body = buildChatBody(ai, model, messages, { maxTokens, json });
  const who = { ...ai, model };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let res;
  let raw;
  try {
    res = await fetch(`${ai.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(ai.apiKey ? { Authorization: `Bearer ${ai.apiKey}` } : {}) },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    raw = await res.text();
  } catch (err) {
    if (err?.name === 'AbortError') {
      logCall(who, startedAt, `NO ANSWER within ${Math.round(timeoutMs / 1000)} s (time budget AI_TIMEOUT_MS=${ai.timeoutMs})`);
      throw Object.assign(new ProviderError(504, 'timeout', `No answer from the AI provider (${model}) within ${Math.round(timeoutMs / 1000)} s.`), { retryable: true });
    }
    const why = scrub(err?.cause?.code || err?.cause?.message || err?.message, ai.apiKey);
    logCall(who, startedAt, `NETWORK ERROR ${why}`);
    throw new ProviderError(502, 'unreachable', `Cannot reach the AI provider at ${new URL(ai.baseUrl).host} (${why}). Check the internet connection.`);
  } finally {
    clearTimeout(timer);
  }

  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    data = null;
  }
  const err0 = Array.isArray(data) ? data[0]?.error : data?.error;
  logCall(who, startedAt, res.ok ? `HTTP ${res.status} OK` : `HTTP ${res.status} ${scrub(err0?.status || '', ai.apiKey)} ${scrub(err0?.message || raw, ai.apiKey).slice(0, 220)}`.trim());
  if (!res.ok) {
    const providerMsg = scrub(err0?.message || data?.message || raw, ai.apiKey);
    if (res.status === 400 && json && /response_format|json/i.test(providerMsg)) {
      return attemptChat(ai, model, messages, { maxTokens, json: false, timeoutMs: Math.max(3000, timeoutMs - (Date.now() - startedAt)) }); // provider without JSON mode
    }
    if (res.status === 401 || res.status === 403) throw new ProviderError(502, 'auth', `The AI provider rejected the API key (HTTP ${res.status}). Check AI_API_KEY in .env.local. ${providerMsg}`);
    if (res.status === 404) throw new ProviderError(502, 'model', `Model or endpoint not found (HTTP 404). Check AI_MODEL / AI_BASE_URL. ${providerMsg}`);
    if (res.status === 429) throw new ProviderError(429, 'rate_limited', `The AI provider's rate limit or quota was reached (HTTP 429). Wait a moment and try again. ${providerMsg}`);
    if (res.status === 503 || res.status === 500 || res.status === 502 || /UNAVAILABLE|overloaded|high demand/i.test(providerMsg)) {
      throw Object.assign(new ProviderError(503, 'overloaded', `HTTP ${res.status} ${err0?.status || ''} ${providerMsg}`.replace(/\s+/g, ' ').trim()), { retryable: true });
    }
    throw new ProviderError(502, 'provider_error', `The AI provider returned HTTP ${res.status}. ${providerMsg}`);
  }
  const shape = describeResponse(data);
  // Safe log: types / lengths / keys only — never the text (it may contain the user's words).
  logLine(`  [assistant] response: finish_reason=${shape.finishReason} · content=${shape.contentType} (${shape.contentLength} chars) · message keys=[${shape.messageKeys.join(',')}] · tokens=${JSON.stringify(shape.usage)}`);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new ProviderError(502, 'empty', `The AI provider returned an empty answer (finish_reason=${shape.finishReason}, content=${shape.contentType}).`);
  }
  return { content, usage: data.usage || null, model, shape };
}

/**
 * Request with retries inside ONE time budget (AI_TIMEOUT_MS, default 60 s):
 *   - provider overloaded (HTTP 503 "high demand", 500, 502) → retry after 1.5 s, 3 s … (AI_MAX_RETRIES, default 2)
 *   - a request that gets NO answer is cancelled after AI_ATTEMPT_TIMEOUT_MS (default 25 s) and retried
 *     (an overloaded Gemini sometimes holds a request open instead of answering 503)
 *   - optional AI_FALLBACK_MODEL (empty by default) is tried only if the main model stays unavailable
 * Wrong key, unknown model, quota (429) and network errors are NOT retried — they are reported at once.
 */
async function callChat(ai, messages, opts = {}) {
  const deadline = Date.now() + ai.timeoutMs;
  const fallback = ai.fallbackModel && ai.fallbackModel !== ai.model ? ai.fallbackModel : null;
  const models = fallback ? [ai.model, fallback] : [ai.model];
  const RESERVE_FOR_FALLBACK = 20000;
  let lastErr = null;
  let attempts = 0;
  for (const model of models) {
    const isPrimaryWithFallback = fallback && model === ai.model;
    for (let attempt = 1; attempt <= ai.maxRetries + 1; attempt += 1) {
      const remaining = deadline - Date.now() - (isPrimaryWithFallback ? RESERVE_FOR_FALLBACK : 0);
      if (remaining < 3000) break;
      attempts += 1;
      try {
        return await attemptChat(ai, model, messages, { ...opts, timeoutMs: Math.min(remaining, ai.attemptTimeoutMs) });
      } catch (err) {
        lastErr = err;
        if (!err.retryable) throw err;
        if (err.code === 'timeout') {
          if (attempt > ai.maxRetries) break;
          logLine(`  [assistant] ${model} gave no answer — cancelled, retry ${attempt}/${ai.maxRetries}`);
          continue; // stuck request: retry at once (time is already spent)
        }
        const wait = Math.min(1500 * 2 ** (attempt - 1), deadline - Date.now() - 4000);
        if (attempt > ai.maxRetries || wait <= 0) break;
        logLine(`  [assistant] ${model} overloaded — retry ${attempt}/${ai.maxRetries} in ${(wait / 1000).toFixed(1)} s`);
        await sleep(wait);
      }
    }
    if (model !== models[models.length - 1]) logLine(`  [assistant] ${model} still unavailable — trying AI_FALLBACK_MODEL=${fallback}`);
  }
  const tried = models.join(' → ');
  if (lastErr?.code === 'overloaded') {
    throw new ProviderError(
      503,
      'overloaded',
      `The AI model is overloaded right now (${tried}, ${attempts} attempt${attempts > 1 ? 's' : ''}): ${String(lastErr.message).replace(/[.\s]+$/, '')}. This is on the provider's side, not your key or network — try again in a minute${fallback ? '' : ', or set AI_FALLBACK_MODEL in .env.local'}.`,
    );
  }
  if (lastErr?.code === 'timeout' || !lastErr) {
    throw new ProviderError(504, 'timeout', `The AI provider did not answer within ${Math.round(ai.timeoutMs / 1000)} s (${tried}, ${attempts} attempt${attempts > 1 ? 's' : ''}). Use "Diagnose AI" to see Google's answer.`);
  }
  throw lastErr;
}


function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > MAX_BODY) {
        reject(new ProviderError(413, 'too_large', 'Request too large.'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new ProviderError(400, 'bad_json', 'Invalid JSON body.'));
      }
    });
    req.on('error', reject);
  });
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(body));
}

function isLocal(req) {
  const a = req.socket.remoteAddress || '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

async function synthesize(tts, text, lang) {
  const voice = lang === 'ar' ? tts.voiceAr || tts.voiceEn : tts.voiceEn || tts.voiceAr;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), tts.timeoutMs);
  try {
    const res = await fetch(`${tts.baseUrl}/audio/speech`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(tts.apiKey ? { Authorization: `Bearer ${tts.apiKey}` } : {}) },
      body: JSON.stringify({ model: tts.model, voice, input: text, response_format: tts.format }),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${scrub(await res.text(), tts.apiKey).slice(0, 160)}`);
    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length < 100) throw new Error('empty audio');
    const mime = res.headers.get('content-type') || (tts.format === 'wav' ? 'audio/wav' : 'audio/mpeg');
    return { buffer, mime };
  } finally {
    clearTimeout(timer);
  }
}

export default function assistantProxy(env = {}) {
  const cfg = readConfig(env);
  const health = { lastOkAt: null, lastError: null };
  const hits = new Map();

  const limited = (req) => {
    const ip = req.socket.remoteAddress || '?';
    const now = Date.now();
    const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
    list.push(now);
    hits.set(ip, list);
    return list.length > cfg.rateLimit;
  };

  const status = () => ({
    ai: {
      configured: cfg.ai.configured,
      provider: cfg.ai.provider,
      model: cfg.ai.model || null,
      fallbackModel: cfg.ai.fallbackModel || null,
      timeoutMs: cfg.ai.timeoutMs,
      attemptTimeoutMs: cfg.ai.attemptTimeoutMs,
      host: cfg.ai.baseUrl ? (() => { try { return new URL(cfg.ai.baseUrl).host; } catch { return null; } })() : null,
      missing: cfg.ai.missing,
      lastOkAt: health.lastOkAt,
      lastError: health.lastError,
    },
    tts: { provider: cfg.tts.configured ? 'openai' : 'browser', configured: cfg.tts.configured },
    name: cfg.name,
    localOnly: !cfg.allowLan,
  });

  async function middleware(req, res, next) {
    const path = (req.url || '').split('?')[0];
    if (!path.startsWith('/__assistant/')) return next();

    if (path === '/__assistant/status' && req.method === 'GET') return send(res, 200, status());

    if (req.method !== 'POST') return send(res, 404, { error: { code: 'not_found', message: 'Unknown assistant endpoint.' } });
    if (!cfg.allowLan && !isLocal(req)) {
      return send(res, 403, { error: { code: 'local_only', message: 'The assistant can only be used from the computer running START.bat (set ASSISTANT_ALLOW_LAN=true to change this).' } });
    }
    if (limited(req)) return send(res, 429, { error: { code: 'rate_limited', message: 'Too many requests — wait a few seconds.' } });

    try {
      const body = await readJson(req);

      if (path === '/__assistant/tts') {
        const text = String(body.text || '').trim().slice(0, MAX_MESSAGE);
        if (!text) throw new ProviderError(400, 'empty', 'No text to speak.');
        if (!cfg.tts.configured) return send(res, 200, { mode: 'browser' });
        try {
          const { buffer, mime } = await synthesize(cfg.tts, text, body.lang === 'ar' ? 'ar' : 'en');
          const id = audioStore.put(buffer, mime);
          return send(res, 200, { mode: 'audio', url: `/__hologram/audio/${id}`, mime, bytes: buffer.length });
        } catch (err) {
          return send(res, 200, { mode: 'browser', fallbackReason: `Server TTS failed (${scrub(err?.message, cfg.tts.apiKey)}); using the device voice.` });
        }
      }

      if (!cfg.ai.configured) {
        throw new ProviderError(503, 'not_configured', `The AI assistant is not configured. Add ${cfg.ai.missing.join(', ')} to .env.local and restart START.bat.`);
      }

      if (path === '/__assistant/diagnose') {
        const lines = [];
        // Optional {"model": "..."} tests ANOTHER model for this diagnosis only; .env.local is not changed.
        const testModel = typeof body.model === 'string' && /^[\w.\-/]{1,80}$/.test(body.model) ? body.model : null;
        // Optional {"message": "..."}: test sentence for step 4 (the exact chat request). Not stored.
        const testMessage = typeof body.message === 'string' && body.message.trim() ? body.message.trim().slice(0, 300) : undefined;
        const report = await diagnoseProvider(testModel ? { ...cfg.ai, model: testModel, name: cfg.name } : { ...cfg.ai, name: cfg.name }, {
          testMessage,
          exactOnly: body.exactOnly === true,
          log: (l) => {
            lines.push(l);
            logLine(`  [diagnose] ${l}`);
          },
          timeoutMs: Math.max(60000, cfg.ai.timeoutMs),
        });
        return send(res, 200, { ...report, lines });
      }

      if (path === '/__assistant/test') {
        const t0 = Date.now();
        const tested = await callChat(cfg.ai, [{ role: 'user', content: 'Reply with the JSON {"reply":"ok","emotion":"neutral","language":"en"}' }], { maxTokens: 256 });
        health.lastOkAt = Date.now();
        health.lastError = null;
        return send(res, 200, { ok: true, latencyMs: Date.now() - t0, provider: cfg.ai.provider, model: tested.model });
      }

      if (path === '/__assistant/chat') {
        const message = String(body.message || '').trim();
        if (!message) throw new ProviderError(400, 'empty', 'Empty message.');
        if (message.length > MAX_MESSAGE) throw new ProviderError(413, 'too_long', `Message too long (max ${MAX_MESSAGE} characters).`);
        const messages = buildMessages({ name: cfg.name, history: body.history, analysis: body.analysis, page: body.page, message });

        const t0 = Date.now();
        const answer = await callChat(cfg.ai, messages);
        const { content } = answer;
        const parsed = parseAssistantContent(content);
        logLine(`  [assistant] parsed: ${parsed.structured ? `JSON keys=[${parsed.jsonKeys.join(',')}]` : 'plain text'} · reply from ${parsed.source} · ${parsed.reply.length} chars · emotion=${parsed.emotion} · language=${parsed.language}`);
        if (!parsed.reply) {
          throw new ProviderError(502, 'empty', `The AI provider returned an empty reply (finish_reason=${answer.shape?.finishReason}, ${parsed.structured ? `JSON keys [${parsed.jsonKeys.join(', ')}] without a usable "reply"` : 'no text'}).`);
        }
        health.lastOkAt = Date.now();
        health.lastError = null;
        return send(res, 200, { ...parsed, provider: cfg.ai.provider, model: answer.model, latencyMs: Date.now() - t0 });
      }

      return send(res, 404, { error: { code: 'not_found', message: 'Unknown assistant endpoint.' } });
    } catch (err) {
      const status = err instanceof ProviderError ? err.status : 500;
      const code = err instanceof ProviderError ? err.code : 'internal';
      const message = err instanceof ProviderError ? err.message : 'Internal error in the assistant proxy.';
      if (code !== 'not_configured' && code !== 'empty' && code !== 'too_long') health.lastError = { code, message, at: Date.now() };
      if (status >= 500) console.warn(`[assistant] ${code}: ${message}`);
      return send(res, status, { error: { code, message } });
    }
  }

  return {
    name: 'assistant-proxy',
    configureServer(server) {
      logLine = (line) => server.config.logger.info(line, { timestamp: true });
      server.middlewares.use(middleware);
      const s = status();
      server.config.logger.info(
        `  [assistant] AI: ${s.ai.configured ? `${s.ai.provider} · ${s.ai.model}${s.ai.fallbackModel ? ` (fallback ${s.ai.fallbackModel})` : ''} · time budget ${s.ai.timeoutMs / 1000} s` : `not configured (missing ${s.ai.missing.join(', ')})`} · voice: ${s.tts.provider}`,
      );
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware);
    },
  };
}
