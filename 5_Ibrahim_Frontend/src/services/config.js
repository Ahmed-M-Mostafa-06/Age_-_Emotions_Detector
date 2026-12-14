/**
 * Runtime configuration read from Vite environment variables (.env files).
 * See `.env.example` for documentation of every variable.
 */

const env = import.meta.env;

function bool(value, fallback = false) {
  if (value === undefined || value === '') return fallback;
  return ['1', 'true', 'yes', 'on'].includes(String(value).trim().toLowerCase());
}

function int(value, fallback) {
  const n = Number.parseInt(value, 10);
  return Number.isFinite(n) ? n : fallback;
}

export const config = Object.freeze({
  /** Base URL of Menna's FastAPI backend, without a trailing slash. */
  apiBaseUrl: String(env.VITE_API_BASE_URL || 'http://localhost:8000').replace(/\/+$/, ''),

  /**
   * "combined" → POST /all/predict only
   * "separate" → POST /age/predict and /emotion/predict in parallel
   * "auto"     → try /all/predict, fall back to the two separate endpoints on 404/405
   */
  apiMode: ['combined', 'separate', 'auto'].includes(env.VITE_API_MODE) ? env.VITE_API_MODE : 'auto',

  endpoints: {
    all: env.VITE_API_ALL_ENDPOINT || '/all/predict',
    age: env.VITE_API_AGE_ENDPOINT || '/age/predict',
    emotion: env.VITE_API_EMOTION_ENDPOINT || '/emotion/predict',
  },

  /** Name of the JSON field the backend expects the text in: { "<field>": "..." } */
  textField: env.VITE_API_TEXT_FIELD || 'text',

  timeoutMs: int(env.VITE_API_TIMEOUT_MS, 20000),

  useMockApi: bool(env.VITE_USE_MOCK_API, false),
  mockDelayMs: int(env.VITE_MOCK_DELAY_MS, 1200),

  maxInputLength: int(env.VITE_MAX_INPUT_LENGTH, 5000),
  minInputLength: int(env.VITE_MIN_INPUT_LENGTH, 3),

  /** Show the raw JSON response under the dashboard (useful while integrating). */
  showRawResponse: bool(env.VITE_SHOW_RAW_RESPONSE, true),
});
