/**
 * AI provider diagnostics, shared by:
 *   - tools/test_gemini.mjs           (run by hand:  node tools\test_gemini.mjs)
 *   - POST /__assistant/diagnose      (assistantProxy.js; prints to the START.bat window)
 *
 * Runs on the PC itself, so it shows what THAT computer's network sees:
 *   1. GET  {base}/models               → is the key accepted? is the model listed?
 *   2. POST {base}/chat/completions      minimal "Reply with OK only"
 *   3. POST {base}/chat/completions      with the same options as the app
 * Every result has HTTP status, timings (DNS / connect / TLS / first byte / total) and the
 * provider's error message. The API key is never logged or returned: everything is masked.
 */
/** App default for AI_TIMEOUT_MS (one place, used by the server and the diagnostic script). */
export const DEFAULT_AI_TIMEOUT_MS = 60000; // total budget incl. retries (was 25 s; an overloaded Gemini can hold a request longer)

import dns from 'node:dns/promises';
import { buildChatBody, buildMessages, describeResponse, parseAssistantContent } from './chatRequest.js';
import https from 'node:https';
import http from 'node:http';

export function makeMasker(key) {
  return (text) => {
    let s = String(text ?? '');
    if (key) s = s.split(key).join('***KEY***');
    return s
      .replace(/AIza[0-9A-Za-z_-]{20,}/g, 'AIza***')
      .replace(/gsk_[0-9A-Za-z]{10,}/g, 'gsk_***')
      .replace(/sk-[0-9A-Za-z_-]{10,}/g, 'sk-***')
      .replace(/(Bearer\s+)[^\s"']+/gi, '$1***')
      .replace(/([?&]key=)[^&\s"']+/gi, '$1***');
  };
}

/** HTTP(S) request with phase timings. Never throws. */
export function timedRequest(method, url, { headers = {}, body, family, timeoutMs = 60000 } = {}) {
  return new Promise((resolve) => {
    const u = new URL(url);
    const lib = u.protocol === 'http:' ? http : https;
    const t0 = performance.now();
    const t = { dns: null, connect: null, tls: null, firstByte: null, total: null };
    let done = false;
    const finish = (r) => {
      if (done) return;
      done = true;
      t.total = performance.now() - t0;
      resolve({ ...r, timing: t });
    };
    const req = lib.request(
      { method, hostname: u.hostname, port: u.port || undefined, path: u.pathname + u.search, headers, family },
      (res) => {
        t.firstByte = performance.now() - t0;
        let data = '';
        res.setEncoding('utf8');
        res.on('data', (c) => (data += c));
        res.on('end', () => finish({ status: res.statusCode, body: data }));
        res.on('error', (e) => finish({ status: res.statusCode, body: data, error: e.message }));
      },
    );
    req.on('socket', (s) => {
      s.on('lookup', () => (t.dns = performance.now() - t0));
      s.on('connect', () => (t.connect = performance.now() - t0));
      s.on('secureConnect', () => (t.tls = performance.now() - t0));
    });
    const hard = setTimeout(() => req.destroy(Object.assign(new Error(`no answer within ${timeoutMs / 1000} s`), { code: 'TIMEOUT' })), timeoutMs);
    req.on('error', (e) => finish({ status: null, body: '', error: `${e.code || ''} ${e.message}`.trim() }));
    req.on('close', () => clearTimeout(hard));
    if (body) req.write(body);
    req.end();
  });
}

const secs = (ms) => (ms == null ? '-' : `${(ms / 1000).toFixed(2)}s`);

function summarize(title, r, mask) {
  let json = null;
  try {
    json = JSON.parse(r.body);
  } catch {
    json = null;
  }
  const err = Array.isArray(json) ? json[0]?.error : json?.error;
  const choice = json?.choices?.[0];
  return {
    title,
    status: r.status ?? null,
    error: r.error ? mask(r.error) : null,
    providerError: err ? mask(`${err.status || err.code || ''} ${err.message || JSON.stringify(err)}`.trim()).slice(0, 600) : null,
    nonJsonBody: r.body && !json ? mask(r.body).slice(0, 300) : null,
    timing: Object.fromEntries(Object.entries(r.timing).map(([k, v]) => [k, v == null ? null : Math.round(v)])),
    reply: choice ? mask(choice.message?.content ?? '').slice(0, 300) : null,
    finishReason: choice?.finish_reason ?? null,
    usage: json?.usage ?? null,
    json,
  };
}

function format(s) {
  const t = s.timing;
  const lines = [`>> ${s.title}`, `   HTTP status : ${s.status ?? 'none'}${s.error ? `   (error: ${s.error})` : ''}`];
  lines.push(`   timing      : DNS ${secs(t.dns)} | connect ${secs(t.connect)} | TLS ${secs(t.tls)} | first byte ${secs(t.firstByte)} | total ${secs(t.total)}`);
  if (s.providerError) lines.push(`   provider error: ${s.providerError}`);
  if (s.nonJsonBody) lines.push(`   body (not JSON): ${s.nonJsonBody}`);
  if (s.reply !== null) lines.push(`   reply: ${JSON.stringify(s.reply)} · finish_reason: ${s.finishReason} · usage: ${JSON.stringify(s.usage || {})}`);
  return lines;
}

/**
 * ai = { provider, baseUrl, model, apiKey, reasoningEffort, timeoutMs (app setting) }
 * log(line) receives human-readable lines (masked). Returns a masked JSON report.
 */
export async function diagnoseProvider(ai, { log = () => {}, timeoutMs = 60000, testMessage = 'Hello Nour, how are you today?', exactOnly = false } = {}) {
  const mask = makeMasker(ai.apiKey);
  const out = { provider: ai.provider, baseUrl: ai.baseUrl, model: ai.model, appTimeoutMs: ai.timeoutMs, steps: [], dns: {}, findings: [] };
  const key = ai.apiKey || '';
  log(`AI diagnostic · provider ${ai.provider || '?'} · model ${ai.model || '?'} · ${ai.baseUrl}/chat/completions`);
  // Only the length and first 4 characters are shown. (Google issues several key formats, e.g. "AIza…" and "AQ.…",
  // so the format is not judged here — step 1 shows whether the key is accepted.)
  log(`key: ${key ? `${key.slice(0, 4)}… (${key.length} chars)` : 'MISSING'}${key && /\s|^["']|["']$/.test(key) ? ' [!!] contains spaces or quotes' : ''}`);
  if (!ai.baseUrl || !ai.model) {
    out.findings.push('Base URL or model missing.');
    return out;
  }
  const host = new URL(ai.baseUrl).hostname;
  for (const fam of [4, 6]) {
    try {
      out.dns[`ipv${fam}`] = (await dns.lookup(host, { family: fam, all: true })).map((a) => a.address);
    } catch (e) {
      out.dns[`ipv${fam}`] = `none (${e.code})`;
    }
  }
  log(`DNS ${host}: IPv4 ${JSON.stringify(out.dns.ipv4)} · IPv6 ${JSON.stringify(out.dns.ipv6)}`);

  const auth = key ? { Authorization: `Bearer ${key}` } : {};
  const step = async (title, method, url, body) => {
    const r = await timedRequest(method, url, {
      headers: body ? { 'Content-Type': 'application/json', ...auth } : auth,
      body: body ? JSON.stringify(body) : undefined,
      timeoutMs: method === 'GET' ? Math.min(timeoutMs, 30000) : timeoutMs,
    });
    const s = summarize(title, r, mask);
    format(s).forEach((l) => log(l));
    out.steps.push({ ...s, json: undefined });
    return s;
  };

  const skipped = { status: null, timing: {}, providerError: null };
  const models = exactOnly ? skipped : await step('1) GET /models', 'GET', `${ai.baseUrl}/models`);
  if (Array.isArray(models.json?.data)) {
    const ids = models.json.data.map((m) => String(m.id || '').replace(/^models\//, ''));
    out.modelListed = ids.includes(ai.model);
    out.similarModels = ids.filter((i) => /flash|pro/i.test(i)).slice(0, 15);
    log(`   ${ids.length} models listed · "${ai.model}" ${out.modelListed ? 'IS available' : 'is NOT listed'}`);
  }
  const minimal = exactOnly ? skipped : await step('2) POST /chat/completions · minimal "Reply with OK only"', 'POST', `${ai.baseUrl}/chat/completions`, {
    model: ai.model,
    messages: [{ role: 'user', content: 'Reply with OK only' }],
  });
  const appLike = exactOnly ? skipped : await step(`3) POST /chat/completions · app options (JSON mode${ai.reasoningEffort ? `, reasoning_effort=${ai.reasoningEffort}` : ''}, max_tokens 1024)`, 'POST', `${ai.baseUrl}/chat/completions`, {
    model: ai.model,
    messages: [
      { role: 'system', content: 'Answer with ONLY a JSON object: {"reply": "...", "emotion": "neutral", "language": "en"}' },
      { role: 'user', content: 'Reply with OK only' },
    ],
    max_tokens: 1024,
    temperature: 0.7,
    response_format: { type: 'json_object' },
    ...(ai.reasoningEffort ? { reasoning_effort: ai.reasoningEffort } : {}),
  });

  // 4) EXACTLY what a real conversation sends (same builder as assistantProxy.js), with a test sentence.
  const appAi = { maxTokens: 1024, temperature: 0.7, jsonMode: true, ...ai };
  const chatMessages = buildMessages({ name: ai.name || 'Nour', history: [], analysis: { available: false, reason: 'diagnostic test' }, message: testMessage });
  const real = await step('4) POST /chat/completions · EXACT conversation request (system prompt + analysis note + test message)', 'POST', `${ai.baseUrl}/chat/completions`, buildChatBody(appAi, ai.model, chatMessages));
  if (real.json) {
    const shape = describeResponse(real.json);
    const content = real.json?.choices?.[0]?.message?.content;
    const parsed = typeof content === 'string' ? parseAssistantContent(content) : null;
    out.exactChat = {
      shape,
      content: typeof content === 'string' ? mask(content) : content ?? null, // test sentence only, no user data
      parsed: parsed ? { reply: parsed.reply, replyLength: parsed.reply.length, emotion: parsed.emotion, language: parsed.language, structured: parsed.structured, jsonKeys: parsed.jsonKeys } : null,
      fullJson: mask(JSON.stringify(real.json)).slice(0, 6000),
    };
    log(`   shape: finish_reason=${shape.finishReason} · content=${shape.contentType} (${shape.contentLength} chars) · message keys=[${shape.messageKeys.join(',')}]`);
    log(`   parsed: ${parsed ? `${parsed.structured ? `JSON keys=[${parsed.jsonKeys.join(',')}]` : 'plain text'} · reply ${parsed.reply.length} chars` : 'content is not a string'}`);
    if (real.status === 200 && (!parsed || !parsed.reply)) out.findings.push('The exact conversation request returns HTTP 200 but NO usable reply after parsing — see exactChat.content / fullJson.');
  }
  out.exactChatOk = real.status === 200 && Boolean(out.exactChat?.parsed?.reply);

  const slowest = Math.max(minimal.timing.total || 0, appLike.timing.total || 0);
  if (exactOnly) {
    out.ok = out.exactChatOk;
    out.findings.forEach((f) => log(`=> ${f}`));
    return out;
  }
  if (minimal.status === 200 && appLike.status === 200) {
    out.findings.push(`Provider answered both requests (slowest ${secs(slowest)}).`);
    if (ai.timeoutMs && slowest > ai.timeoutMs * 0.7) out.findings.push(`Answers take close to / more than the app timeout (${ai.timeoutMs / 1000} s): raise AI_TIMEOUT_MS.`);
  }
  if (minimal.status === 200 && appLike.status !== 200) out.findings.push('Only the app-style request fails: one of its options (JSON mode / reasoning_effort / max_tokens) is the problem.');
  if (minimal.status == null && appLike.status == null) {
    out.findings.push(
      models.status != null
        ? 'The server answers quick requests (/models) but chat requests get NO answer: generation is stalling or something on the network holds long requests.'
        : 'No HTTP answer at all: network, firewall, antivirus or proxy blocks the connection.',
    );
  }
  if ([400, 401, 403, 404, 429].includes(minimal.status)) out.findings.push(`Provider refused the request (HTTP ${minimal.status}): see the provider error above.`);
  if ([500, 502, 503].includes(minimal.status) || [500, 502, 503].includes(appLike.status)) {
    out.findings.push(
      `Provider-side problem (HTTP ${minimal.status ?? appLike.status}${/UNAVAILABLE|demand|overload/i.test(minimal.providerError || appLike.providerError || '') ? ': model overloaded / high demand' : ''})${models.status === 200 ? ' — the key and network are fine (step 1 succeeded)' : ''}. Retry later or set AI_FALLBACK_MODEL.`,
    );
  }
  out.ok = minimal.status === 200 && appLike.status === 200;
  out.findings.forEach((f) => log(`=> ${f}`));
  return out;
}
