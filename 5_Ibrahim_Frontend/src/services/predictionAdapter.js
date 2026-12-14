/**
 * Prediction response adapter
 * ===========================
 *
 * IMPORTANT: the backend response schema has NOT been published yet.
 * The team plan only lists the endpoints (/age/predict, /emotion/predict,
 * /all/predict). This adapter is the ONE place that knows how to read the
 * backend's JSON, so when Menna shares the real schema only this file changes.
 *
 * What it does:
 *   It looks for the age and emotion predictions in a short, explicit list of
 *   candidate field paths (FIELD_CANDIDATES below). Nothing is guessed beyond
 *   that list. If none of the paths match, it throws an InvalidResponseError
 *   and the UI shows the raw JSON so the mismatch is obvious.
 *
 *   Confidence is only shown when a numeric value is actually present in the
 *   response. If the backend sends no confidence, the UI shows none.
 *
 * Output (what the rest of the app relies on):
 *   {
 *     age:     { label: string, confidence: number|null, probabilities: [{label, value}]|null } | null,
 *     emotion: { label: string, confidence: number|null, probabilities: [{label, value}]|null } | null,
 *     model:   string | null,      // optional model name if the backend sends one
 *     raw:     any,                // untouched response, for debugging
 *   }
 *
 * ---------------------------------------------------------------------------
 * HOW TO ADJUST WHEN THE REAL SCHEMA ARRIVES
 * ---------------------------------------------------------------------------
 * Example: backend returns
 *     { "result": { "age_group": "18-24", "age_conf": 0.81,
 *                   "emotion": "sadness", "emotion_conf": 0.66 } }
 * → put 'result.age_group' first in FIELD_CANDIDATES.age.label,
 *   'result.age_conf' first in FIELD_CANDIDATES.age.confidence, and so on.
 *   Nothing else in the app needs to change.
 */

export class InvalidResponseError extends Error {
  constructor(message, raw) {
    super(message);
    this.name = 'InvalidResponseError';
    this.raw = raw;
  }
}

/**
 * Candidate paths, checked in order. Dot notation walks nested objects.
 * A candidate that resolves to an OBJECT (e.g. `age: { label, confidence }`)
 * is handled by `readPrediction`, which then looks inside it with
 * NESTED_LABEL_KEYS / NESTED_CONFIDENCE_KEYS / NESTED_PROBABILITY_KEYS.
 */
export const FIELD_CANDIDATES = {
  age: {
    value: ['age', 'age_group', 'ageGroup', 'age_prediction', 'predicted_age', 'predictions.age', 'data.age', 'result.age'],
    confidence: ['age_confidence', 'ageConfidence', 'age_score', 'age_probability'],
    probabilities: ['age_probabilities', 'age_probs', 'age_scores'],
  },
  emotion: {
    value: ['emotion', 'emotion_label', 'emotionLabel', 'emotion_prediction', 'predicted_emotion', 'predictions.emotion', 'data.emotion', 'result.emotion'],
    confidence: ['emotion_confidence', 'emotionConfidence', 'emotion_score', 'emotion_probability'],
    probabilities: ['emotion_probabilities', 'emotion_probs', 'emotion_scores'],
  },
  model: ['model', 'model_name', 'modelName'],
};

/** Keys looked up when a prediction is an object, e.g. { "label": "...", "confidence": 0.9 } */
const NESTED_LABEL_KEYS = ['label', 'prediction', 'predicted', 'class', 'group', 'value', 'name', 'age_group', 'emotion'];
const NESTED_CONFIDENCE_KEYS = ['confidence', 'score', 'probability', 'prob'];
const NESTED_PROBABILITY_KEYS = ['probabilities', 'probs', 'scores', 'distribution', 'all_scores'];

function getPath(obj, path) {
  return path.split('.').reduce((acc, key) => (acc && typeof acc === 'object' ? acc[key] : undefined), obj);
}

function firstDefined(obj, paths) {
  for (const path of paths) {
    const value = getPath(obj, path);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
}

/** Accepts 0–1 or 0–100 (or "87%"). Returns a 0–1 number, or null if it is not a usable number. */
export function normalizeConfidence(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = typeof value === 'string' ? Number.parseFloat(value.replace('%', '')) : Number(value);
  if (!Number.isFinite(n) || n < 0) return null;
  if (n <= 1) return n;
  if (n <= 100) return n / 100;
  return null;
}

/**
 * Normalise a probability distribution into a sorted array.
 * Accepts { "happy": 0.7, "sad": 0.2 } or [{ label, score }] / [{ label, confidence }].
 */
function normalizeProbabilities(value) {
  if (!value || typeof value !== 'object') return null;
  let entries = [];
  if (Array.isArray(value)) {
    entries = value
      .map((item) => {
        if (!item || typeof item !== 'object') return null;
        const label = firstDefined(item, NESTED_LABEL_KEYS);
        const conf = normalizeConfidence(firstDefined(item, NESTED_CONFIDENCE_KEYS));
        return label !== undefined && conf !== null ? { label: String(label), value: conf } : null;
      })
      .filter(Boolean);
  } else {
    entries = Object.entries(value)
      .map(([label, v]) => ({ label, value: normalizeConfidence(v) }))
      .filter((e) => e.value !== null);
  }
  if (!entries.length) return null;
  return entries.sort((a, b) => b.value - a.value);
}

function readPrediction(raw, candidates) {
  const value = firstDefined(raw, candidates.value);
  let label;
  let confidence = normalizeConfidence(firstDefined(raw, candidates.confidence));
  let probabilities = normalizeProbabilities(firstDefined(raw, candidates.probabilities));

  if (value && typeof value === 'object' && !Array.isArray(value)) {
    label = firstDefined(value, NESTED_LABEL_KEYS);
    if (confidence === null) confidence = normalizeConfidence(firstDefined(value, NESTED_CONFIDENCE_KEYS));
    if (!probabilities) probabilities = normalizeProbabilities(firstDefined(value, NESTED_PROBABILITY_KEYS));
  } else if (typeof value === 'string' || typeof value === 'number') {
    label = value;
  }

  // Label missing but a distribution is present → the top class is the prediction.
  if ((label === undefined || label === null || label === '') && probabilities) {
    label = probabilities[0].label;
    if (confidence === null) confidence = probabilities[0].value;
  }

  if (label === undefined || label === null || label === '' || typeof label === 'object') return null;

  // If we have a distribution and no explicit confidence, use the matching class probability.
  if (confidence === null && probabilities) {
    const match = probabilities.find((p) => String(p.label).toLowerCase() === String(label).toLowerCase());
    if (match) confidence = match.value;
  }

  return { label: String(label), confidence, probabilities };
}

/**
 * Adapt a combined response (from /all/predict), or the merged result of the
 * two separate endpoints.
 * @param {any} raw parsed JSON body
 * @param {{ require?: ('age'|'emotion')[] }} options which predictions must be present
 */
export function adaptPrediction(raw, { require = ['age', 'emotion'] } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new InvalidResponseError('The server response is not a JSON object.', raw);
  }

  const age = readPrediction(raw, FIELD_CANDIDATES.age);
  const emotion = readPrediction(raw, FIELD_CANDIDATES.emotion);
  const model = firstDefined(raw, FIELD_CANDIDATES.model);

  const missing = require.filter((k) => (k === 'age' ? !age : !emotion));
  if (missing.length) {
    throw new InvalidResponseError(
      `The server response did not contain a recognisable ${missing.join(' and ')} prediction. ` +
        'Update FIELD_CANDIDATES in src/services/predictionAdapter.js to match the backend schema.',
      raw,
    );
  }

  return { age, emotion, model: typeof model === 'string' ? model : null, raw };
}
