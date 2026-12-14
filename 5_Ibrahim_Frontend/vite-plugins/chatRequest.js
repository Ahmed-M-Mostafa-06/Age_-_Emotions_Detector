/**
 * The ONE place that builds the chat request and reads the reply. Shared by
 * assistantProxy.js (real conversation) and aiDiagnostics.js (Diagnose AI), so
 * the diagnosis always sends exactly what a real conversation sends.
 */

export const EMOTIONS = ['happy', 'sad', 'angry', 'neutral', 'fear'];
export const MAX_MESSAGE = 1500;
export const MAX_HISTORY = 12;

export function systemPrompt(name) {
  return [
    `You are ${name}, a friendly virtual human shown as a hologram in a university NLP project called "Age & Emotion Detector".`,
    'The user talks to you by voice; your reply is spoken aloud by text-to-speech.',
    'Rules:',
    '- Always reply in English only, even if the user writes or speaks another language.',
    '- Keep it short and natural for speech: 1 to 3 sentences, at most about 60 words. No lists, no markdown, no emojis, no URLs, no code.',
    '- Be warm, honest and helpful. You cannot see the user. Do not invent facts about the user.',
    '- You may receive an analysis of the user\'s text by the project\'s own age/emotion model. Use it only to adapt your tone (for example, be supportive if sadness was detected). Do not mention the predicted age or emotion unless the user asks. If the analysis is marked DEMO, it is fake test data: never treat it as real.',
    '- You may also receive the latest result from the Analyze Text page (a text the user pasted and analyzed). When the user asks about "the result", "the analysis" or "the text", explain that result in plain words with its percentages. Never change or invent numbers.',
    'Answer with ONLY a JSON object, nothing else:',
    '{"reply": "<what you say>", "emotion": "happy|sad|angry|neutral|fear", "language": "en"}',
    '"emotion" is the facial expression you show while speaking: usually happy or neutral; sad to show empathy; angry or fear only if clearly fitting.',
  ].join('\n');
}

export function analysisNote(analysis) {
  if (!analysis || typeof analysis !== 'object') return null;
  if (!analysis.available) {
    return `Analysis of the user's last message: not available (${String(analysis.reason || 'unknown reason').slice(0, 160)}).`;
  }
  const parts = [];
  if (analysis.emotion) parts.push(`emotion "${analysis.emotion}"${analysis.emotionConfidence != null ? ` (confidence ${Math.round(analysis.emotionConfidence * 100)}%)` : ''}`);
  if (analysis.age) parts.push(`age group "${analysis.age}"${analysis.ageConfidence != null ? ` (confidence ${Math.round(analysis.ageConfidence * 100)}%)` : ''}`);
  if (!parts.length) return null;
  const label = analysis.source === 'api' ? 'REAL predictions from the project\'s model' : 'DEMO / mock data — NOT real predictions';
  return `Analysis of the user's last message (${label}): ${parts.join(', ')}.`;
}

/** The latest Analyze-page result, so the user can ask the assistant about it. */
export function pageAnalysisNote(page) {
  if (!page || typeof page !== 'object' || (!page.age && !page.emotion)) return null;
  const pct = (v) => (typeof v === 'number' ? ` (${Math.round(v * 100)}%)` : '');
  const label = page.source === 'api' ? 'REAL predictions from the project\'s model' : 'DEMO / mock data — NOT real predictions';
  const excerpt = typeof page.excerpt === 'string' ? page.excerpt.slice(0, 300) : '';
  return `Latest result on the Analyze Text page (${label}): age group "${page.age}"${pct(page.ageConfidence)}, emotion "${page.emotion}"${pct(page.emotionConfidence)}${excerpt ? `, for the text starting: "${excerpt}"` : ''}.`;
}

export function sanitizeHistory(history) {
  if (!Array.isArray(history)) return [];
  return history
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-MAX_HISTORY)
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_MESSAGE) }));
}

/**
 * Messages for one turn: ONE system message (prompt + analysis note), history, user message.
 *
 * Why only one: Gemini's OpenAI-compatible endpoint keeps just the LAST system message.
 * A separate analysis note after the history replaced the whole system prompt
 * (measured: prompt_tokens 25 instead of several hundred), so the model lost the persona,
 * the Egyptian-Arabic rule and the JSON format, and answered {"response": ...}.
 */
export function buildMessages({ name, history, analysis, page, message }) {
  const notes = [analysisNote(analysis), pageAnalysisNote(page)].filter(Boolean);
  const system = notes.length ? `${systemPrompt(name)}\n\nContext for THIS turn — ${notes.join(' ')}` : systemPrompt(name);
  return [{ role: 'system', content: system }, ...sanitizeHistory(history), { role: 'user', content: message }];
}

/** Request body sent to {base}/chat/completions. */
export function buildChatBody(ai, model, messages, { maxTokens, json = ai.jsonMode } = {}) {
  const body = { model, messages, max_tokens: maxTokens || ai.maxTokens, temperature: ai.temperature };
  if (ai.reasoningEffort) body.reasoning_effort = ai.reasoningEffort;
  if (json) body.response_format = { type: 'json_object' };
  return body;
}

/**
 * Safe description of a provider response for logs: types, lengths and JSON KEYS only —
 * never the text itself (it may contain the user's words).
 */
export function describeResponse(data) {
  const choice = data?.choices?.[0];
  const content = choice?.message?.content;
  const kind = Array.isArray(content) ? `array[${content.length}]` : content === null ? 'null' : typeof content;
  return {
    choices: Array.isArray(data?.choices) ? data.choices.length : 0,
    finishReason: choice?.finish_reason ?? null,
    contentType: kind,
    contentLength: typeof content === 'string' ? content.length : Array.isArray(content) ? JSON.stringify(content).length : 0,
    messageKeys: choice?.message ? Object.keys(choice.message) : [],
    usage: data?.usage ? { prompt: data.usage.prompt_tokens, completion: data.usage.completion_tokens, total: data.usage.total_tokens } : null,
  };
}

const REPLY_KEYS = ['reply', 'response', 'text', 'answer', 'message', 'content', 'output', 'speech', 'say'];

function pickReply(obj) {
  if (typeof obj === 'string') return obj;
  if (!obj || typeof obj !== 'object') return '';
  if (Array.isArray(obj)) {
    for (const item of obj) {
      const r = pickReply(item);
      if (r) return r;
    }
    return '';
  }
  const lower = Object.fromEntries(Object.entries(obj).map(([k, v]) => [k.toLowerCase(), v]));
  for (const k of REPLY_KEYS) {
    const v = lower[k];
    if (typeof v === 'string' && v.trim()) return v;
    if (v && typeof v === 'object') {
      const nested = pickReply(v);
      if (nested) return nested;
    }
  }
  return '';
}

function findField(obj, key) {
  if (!obj || typeof obj !== 'object') return undefined;
  const o = Array.isArray(obj) ? obj.find((x) => x && typeof x === 'object') : obj;
  if (!o) return undefined;
  const hit = Object.entries(o).find(([k]) => k.toLowerCase() === key);
  return hit ? hit[1] : undefined;
}

/**
 * Read {reply, emotion, language} from the model's text. Tolerates what models really send:
 * JSON with "reply" or another key ("response", "text", "answer"…), a top-level array,
 * ```json fences, extra prose around the JSON, JSON cut off by max_tokens, or plain text.
 * Returns reply '' ONLY when there is no text at all.
 */
export function parseAssistantContent(content) {
  const text = String(content || '').trim();
  const unfenced = text.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
  let obj = null;
  for (const candidate of [unfenced, (unfenced.match(/[[{][\s\S]*[\]}]/) || [])[0]]) {
    if (!candidate) continue;
    try {
      obj = JSON.parse(candidate);
      break;
    } catch {
      obj = null;
    }
  }
  let reply = obj !== null ? pickReply(obj) : '';
  let source = obj !== null ? (reply ? 'json' : 'json-without-reply') : 'text';
  if (!reply) {
    // Cut-off JSON like {"reply": "Hello the… (no closing quote/brace): take the string value.
    const m = unfenced.match(new RegExp(`"(?:${REPLY_KEYS.join('|')})"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`, 'i'));
    if (m) {
      try {
        reply = JSON.parse(`"${m[1]}"`);
      } catch {
        reply = m[1];
      }
      source = 'partial-json';
    } else if (obj === null) {
      reply = unfenced; // plain text answer
    } else {
      // JSON with no known key: use its longest string value rather than nothing.
      const strings = [];
      const walk = (v) => (typeof v === 'string' ? strings.push(v) : v && typeof v === 'object' && Object.values(v).forEach(walk));
      walk(obj);
      const longest = strings.filter((x) => !EMOTIONS.includes(x.toLowerCase()) && !['ar', 'en'].includes(x)).sort((a, b) => b.length - a.length)[0];
      if (longest) {
        reply = longest;
        source = 'json-longest-string';
      }
    }
  }
  reply = String(reply).replace(/[*_`#>]+/g, '').replace(/\s+/g, ' ').trim();
  const emo = String(findField(obj, 'emotion') ?? '').toLowerCase();
  const emotion = EMOTIONS.includes(emo) ? emo : 'neutral';
  const language = 'en'; // the app speaks English only
  const jsonKeys = obj && typeof obj === 'object' ? Object.keys(Array.isArray(obj) ? obj[0] || {} : obj) : [];
  return { reply, emotion, language, structured: obj !== null, jsonKeys, source };
}
