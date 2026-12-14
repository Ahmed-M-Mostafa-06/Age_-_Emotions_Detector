/**
 * Mock API — DEMO ONLY.
 *
 * Enabled with VITE_USE_MOCK_API=true. Lets the frontend be developed and
 * presented before the FastAPI backend is ready.
 *
 * These results are NOT produced by any AI model. They come from a tiny
 * keyword lookup so that every avatar expression can be triggered on purpose.
 * Every mock result is tagged `source: 'mock'` and the UI labels it "Demo".
 *
 * Handy test inputs:
 *   "I am so happy today"     → happy
 *   "I miss her, I feel sad"  → sadness
 *   "This makes me furious"   → anger
 *   "I'm scared of the exam"  → fear
 *   anything else             → neutral
 *   text containing "#error"   → simulated server error (HTTP 500)
 *   text containing "#invalid" → simulated malformed response
 *   text containing "#unknown" → unknown emotion label ("surprise") → Neutral fallback
 *
 * The mock response deliberately uses one possible schema and is passed
 * through the same adapter as real responses, so the adapter is exercised too.
 */
import { adaptPrediction } from './predictionAdapter.js';
import { ApiError } from './errors.js';

const KEYWORDS = [
  { label: 'happy', words: ['happy', 'glad', 'great', 'love', 'excited', 'amazing', 'wonderful', 'awesome', 'joy', 'yay', 'fantastic'] },
  { label: 'sadness', words: ['sad', 'miss', 'lonely', 'cry', 'crying', 'depressed', 'lost', 'heartbroken', 'unhappy', 'tears'] },
  { label: 'anger', words: ['angry', 'furious', 'hate', 'annoyed', 'mad', 'rage', 'unfair', 'stupid', 'sick of'] },
  { label: 'fear', words: ['scared', 'afraid', 'fear', 'terrified', 'anxious', 'worried', 'nervous', 'panic', 'frightened'] },
];

const AGE_GROUPS = ['13-17', '18-24', '25-34', '35-49', '50+'];

function hashString(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      const err = new Error('Request cancelled.');
      err.name = 'CanceledError';
      err.code = 'ERR_CANCELED';
      reject(err);
    });
  });
}

/**
 * @param {string} text
 * @param {{ signal?: AbortSignal, delayMs?: number, forceEmotion?: string }} options
 */
export async function mockPredict(text, { signal, delayMs = 1200, forceEmotion } = {}) {
  await wait(delayMs, signal);
  const lower = text.toLowerCase();

  if (lower.includes('#error')) {
    throw new ApiError('server', 'The server failed while analyzing the text (HTTP 500). [Demo: simulated error]', {
      status: 500,
      details: 'Simulated failure triggered by "#error" in mock mode.',
    });
  }
  if (lower.includes('#invalid')) {
    throw new ApiError('invalid', 'The server response did not contain a recognisable prediction. [Demo: simulated malformed response]', {
      raw: { status: 'ok', unexpected: true },
    });
  }

  const h = hashString(text);
  let emotion = forceEmotion || (lower.includes('#unknown') ? 'surprise' : null);
  if (!emotion) {
    let best = { label: 'neutral', hits: 0 };
    KEYWORDS.forEach(({ label, words }) => {
      const hits = words.reduce((n, w) => n + (lower.includes(w) ? 1 : 0), 0);
      if (hits > best.hits) best = { label, hits };
    });
    emotion = best.label;
  }

  const emotionConfidence = 0.55 + ((h % 400) / 1000); // 0.55 – 0.95 (demo)
  const ageGroup = AGE_GROUPS[(h >>> 3) % AGE_GROUPS.length];
  const ageConfidence = 0.4 + (((h >>> 7) % 450) / 1000); // 0.40 – 0.85 (demo)

  const raw = {
    demo: true,
    age: { label: ageGroup, confidence: Number(ageConfidence.toFixed(3)) },
    emotion: { label: emotion, confidence: Number(emotionConfidence.toFixed(3)) },
    model: 'mock (keyword demo — not an AI model)',
  };

  return adaptPrediction(raw);
}
