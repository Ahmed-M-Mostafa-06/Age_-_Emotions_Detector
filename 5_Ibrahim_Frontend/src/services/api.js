/**
 * Centralized API service.
 *
 * All HTTP traffic to the FastAPI backend goes through `predict()`.
 * Components never call axios directly.
 *
 *   predict(text, { signal }) → Promise<AdaptedPrediction & { source: 'api' | 'mock', endpoint }>
 *
 * Errors are thrown as `ApiError` with a `kind` the UI can switch on:
 *   'network'  – backend unreachable / CORS blocked
 *   'timeout'  – no answer within VITE_API_TIMEOUT_MS
 *   'server'   – backend answered with 4xx/5xx
 *   'invalid'  – backend answered 2xx but the JSON could not be understood
 *   'cancelled'– request was aborted (a newer request replaced it)
 */
import axios from 'axios';
import { config } from './config.js';
import { adaptPrediction, InvalidResponseError } from './predictionAdapter.js';
import { mockPredict } from './mockApi.js';
import { ApiError } from './errors.js';

export { ApiError };

const http = axios.create({
  baseURL: config.apiBaseUrl,
  timeout: config.timeoutMs,
  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
});

/** Pull a readable message out of a FastAPI error body ({ detail: "..." } or 422 validation list). */
function extractServerMessage(data) {
  if (!data) return null;
  if (typeof data === 'string') return data.slice(0, 300);
  const { detail, message, error } = data;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => (d && d.msg ? `${Array.isArray(d.loc) ? d.loc.join('.') + ': ' : ''}${d.msg}` : JSON.stringify(d)))
      .join('; ');
  }
  if (typeof message === 'string') return message;
  if (typeof error === 'string') return error;
  return null;
}

function toApiError(err, endpoint) {
  if (err instanceof ApiError) return err;
  if (err instanceof InvalidResponseError) {
    return new ApiError('invalid', err.message, { raw: err.raw });
  }
  if (axios.isCancel(err) || err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') {
    return new ApiError('cancelled', 'Request cancelled.');
  }
  if (err?.code === 'ECONNABORTED' || err?.code === 'ETIMEDOUT') {
    return new ApiError('timeout', `The server did not respond within ${Math.round(config.timeoutMs / 1000)} seconds.`);
  }
  if (err?.response) {
    const { status, data } = err.response;
    const serverMsg = extractServerMessage(data);
    let message = `The server returned an error (HTTP ${status}).`;
    if (status === 404) message = `Endpoint not found: ${endpoint} (HTTP 404). Check VITE_API_BASE_URL and the endpoint paths.`;
    else if (status === 422) message = 'The server rejected the request format (HTTP 422).';
    else if (status >= 500) message = `The server failed while analyzing the text (HTTP ${status}).`;
    return new ApiError('server', message, { status, details: serverMsg, raw: data });
  }
  if (err?.request) {
    return new ApiError(
      'network',
      `Could not reach the backend at ${config.apiBaseUrl}. Make sure the FastAPI server is running and CORS allows this origin.`,
    );
  }
  return new ApiError('network', err?.message || 'Unexpected error while contacting the server.');
}

async function post(endpoint, text, signal) {
  try {
    const res = await http.post(endpoint, { [config.textField]: text }, { signal });
    if (res.data === '' || res.data === undefined) {
      throw new ApiError('invalid', `Empty response from ${endpoint}.`);
    }
    return res.data;
  } catch (err) {
    throw toApiError(err, endpoint);
  }
}

async function predictCombined(text, signal) {
  const raw = await post(config.endpoints.all, text, signal);
  return { ...adaptPrediction(raw), endpoint: config.endpoints.all };
}

async function predictSeparate(text, signal) {
  const [ageRaw, emotionRaw] = await Promise.all([
    post(config.endpoints.age, text, signal),
    post(config.endpoints.emotion, text, signal),
  ]);
  const age = adaptPrediction(ageRaw, { require: ['age'] }).age;
  const emotion = adaptPrediction(emotionRaw, { require: ['emotion'] }).emotion;
  return {
    age,
    emotion,
    model: null,
    raw: { [config.endpoints.age]: ageRaw, [config.endpoints.emotion]: emotionRaw },
    endpoint: `${config.endpoints.age} + ${config.endpoints.emotion}`,
  };
}

/**
 * Analyze a text. Uses the mock API when VITE_USE_MOCK_API=true.
 * @param {string} text
 * @param {{ signal?: AbortSignal, mockOptions?: object }} [options]
 */
export async function predict(text, { signal, mockOptions } = {}) {
  if (config.useMockApi) {
    const result = await mockPredict(text, { signal, delayMs: config.mockDelayMs, ...mockOptions });
    return { ...result, source: 'mock', endpoint: 'mock' };
  }

  try {
    if (config.apiMode === 'separate') {
      return { ...(await predictSeparate(text, signal)), source: 'api' };
    }
    try {
      return { ...(await predictCombined(text, signal)), source: 'api' };
    } catch (err) {
      const apiErr = toApiError(err, config.endpoints.all);
      // "auto": the combined endpoint is not there yet → use the two separate ones.
      if (config.apiMode === 'auto' && apiErr.kind === 'server' && [404, 405].includes(apiErr.status)) {
        return { ...(await predictSeparate(text, signal)), source: 'api' };
      }
      throw apiErr;
    }
  } catch (err) {
    throw toApiError(err, config.endpoints.all);
  }
}

/** Quick reachability check used by the status badge (GET base URL; any HTTP answer counts as reachable). */
export async function checkBackend() {
  if (config.useMockApi) return { ok: true, mode: 'mock' };
  try {
    await http.get('/', { timeout: 4000, validateStatus: () => true });
    return { ok: true, mode: 'api' };
  } catch {
    return { ok: false, mode: 'api' };
  }
}
