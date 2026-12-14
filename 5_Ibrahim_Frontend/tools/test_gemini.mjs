#!/usr/bin/env node
/**
 * Gemini / AI provider diagnostic — run on the PC that runs START.bat:
 *
 *     node tools\test_gemini.mjs              (60 s timeout per request)
 *     node tools\test_gemini.mjs --timeout 90
 *
 * Reads .env.local (and .env) like the Vite server does, then:
 *   1. checks the settings (the API key is NEVER printed — only its length and first 4 characters)
 *   2. resolves the host (IPv4 / IPv6)
 *   3. GET  {base}/models                      → is the key accepted? is the model listed?
 *   4. POST {base}/chat/completions, minimal    → "Reply with OK only"
 *   5. POST {base}/chat/completions, same options as the app (reasoning_effort, JSON mode, max_tokens)
 * For every request it prints HTTP status, timing (DNS / connect / TLS / first byte / total)
 * and Google's error message, with the key and anything key-like masked.
 * No project file is changed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_AI_TIMEOUT_MS, diagnoseProvider } from '../vite-plugins/aiDiagnostics.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argTimeout = process.argv.indexOf('--timeout');
const TIMEOUT_MS = (argTimeout > 0 ? Number(process.argv[argTimeout + 1]) : 60) * 1000;

const PRESETS = {
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', reasoningEffort: 'low' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-3.8-flash', reasoningEffort: 'low' },
  openai: { baseUrl: 'https://api.openai.com/v1', model: '' },
  ollama: { baseUrl: 'http://localhost:11434/v1', model: '' },
  custom: { baseUrl: '', model: '' },
};

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return null;
  for (const raw of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2];
    if (/^".*"$|^'.*'$/.test(v)) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '');
    out[m[1]] = v;
  }
  return out;
}

async function main() {
  console.log('='.repeat(72));
  console.log(' AI provider diagnostic (the API key is never printed)');
  console.log('='.repeat(72));
  console.log(` Node.js ${process.version} · project ${root}`);
  const local = parseEnvFile(path.join(root, '.env.local'));
  const base = parseEnvFile(path.join(root, '.env')) || {};
  if (!local) console.log(' [!!] .env.local NOT FOUND — the AI settings must be in .env.local (rename env-local-template.txt).');
  const env = { ...base, ...(local || {}), ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(AI_|TTS_)/.test(k))) };
  const provider = (env.AI_PROVIDER || '').trim().toLowerCase();
  const preset = PRESETS[provider] || PRESETS.custom;
  const baseUrl = (env.AI_BASE_URL || preset.baseUrl || '').trim().replace(/\/+$/, '');
  const model = (env.AI_MODEL || preset.model || '').trim();
  const apiKey = (env.AI_API_KEY || '').trim();
  const reasoningEffort = (env.AI_REASONING_EFFORT ?? preset.reasoningEffort ?? '').trim();
  const appTimeout = Number(env.AI_TIMEOUT_MS) || DEFAULT_AI_TIMEOUT_MS;
  const proxyVars = ['HTTPS_PROXY', 'HTTP_PROXY', 'https_proxy', 'http_proxy'].filter((k) => process.env[k]);
  console.log(` settings: AI_PROVIDER=${provider || '(missing)'} · AI_MODEL=${model || '(missing)'}${env.AI_MODEL ? '' : ' (preset)'} · AI_TIMEOUT_MS=${appTimeout} · proxy vars: ${proxyVars.join(', ') || 'none'}`);
  console.log('-'.repeat(72));
  const report = await diagnoseProvider(
    { provider, baseUrl, model, apiKey, reasoningEffort, timeoutMs: appTimeout },
    { log: (l) => console.log(' ' + l), timeoutMs: TIMEOUT_MS },
  );
  console.log('='.repeat(72));
  console.log(report.ok ? ' RESULT: the provider answered — the AI connection works from this computer.' : ' RESULT: FAILED — see the findings above.');
  console.log('='.repeat(72));
}

main().catch((e) => {
  console.error('Diagnostic crashed:', String(e?.message || e).replace(/AIza[0-9A-Za-z_-]{20,}/g, 'AIza***'));
  process.exitCode = 1;
});
