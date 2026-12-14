/**
 * Desktop app shell (same layout idea as SMART EYE 2.0): sidebar with pages,
 * page header with status badges, system-status box, disclaimer footer.
 *
 * All shared state (text, prediction, conversation, hologram publishing) lives
 * here, so switching pages never loses a result or stops a conversation.
 * The tablet hologram is paired, previewed and calibrated from the
 * "Hologram Studio" page — nothing has to be opened in a separate browser tab.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Sidebar from './components/shell/Sidebar.jsx';
import AnalyzePage from './pages/studio/AnalyzePage.jsx';
import AssistantPage from './pages/studio/AssistantPage.jsx';
import HologramStudio from './pages/studio/HologramStudio.jsx';
import SystemPage from './pages/studio/SystemPage.jsx';
import HologramView, { HOLOGRAM_CHANNEL } from './components/HologramView.jsx';
import { publishHologramState } from './services/hologramSync.js';
import { usePrediction } from './hooks/usePrediction.js';
import { useConversation } from './hooks/useConversation.js';
import { useSystemStatus } from './hooks/useSystemStatus.js';
import { config } from './services/config.js';
import { EMOTION_META } from './utils/emotionMapping.js';

export const PAGES = {
  analyze: { title: 'Analyze Text', subtitle: 'Paste any writing — the models estimate the author’s age group and the emotion it expresses' },
  assistant: { title: 'AI Assistant', subtitle: 'Talk to Nour by voice or text — the avatar and the hologram react to every reply' },
  hologram: { title: 'Hologram Studio', subtitle: 'Pepper’s ghost box · Galaxy Tab A7 · pairing, live preview and calibration' },
  system: { title: 'System', subtitle: 'Backend, saved models, AI assistant and project information' },
};

function validate(text) {
  const trimmed = text.trim();
  if (!trimmed) return 'Please enter some text before analyzing.';
  if (trimmed.length < config.minInputLength) return `Please enter at least ${config.minInputLength} characters so the models have something to work with.`;
  if (!/\p{L}/u.test(trimmed)) return 'The text needs to contain words (letters), not only numbers or symbols.';
  return null;
}

const pctWords = (v) => (typeof v === 'number' ? `${Math.round(v * 100)} percent` : null);

/** What the avatar says after an analysis — short, plain English, numbers only from the model. */
function resultSpeech(result) {
  const parts = [result.source === 'api' ? 'Analysis complete.' : 'These are demo results, not real predictions.'];
  const age = result.age?.label;
  if (age) {
    const who = /teen/i.test(age) ? 'a teenager' : /adult/i.test(age) ? 'an adult' : `the ${age} group`;
    const p = pctWords(result.age.confidence);
    parts.push(`The writing style suggests the author is ${who}${p ? `, with ${p} confidence` : ''}.`);
  }
  const m = result.emotionMapping;
  if (m && m.isKnown && m.expression !== 'neutral') {
    const p = pctWords(result.emotion?.confidence);
    parts.push(`The emotion in the text is ${String(m.displayLabel || result.emotion?.label).toLowerCase()}${p ? `, ${p}` : ''}.`);
  } else if (m) {
    parts.push('No strong emotion was detected, so the text is shown as neutral.');
  }
  return parts.join(' ');
}

function loadPage() {
  try {
    const p = localStorage.getItem('aed-studio-page');
    return PAGES[p] ? p : 'analyze';
  } catch {
    return 'analyze';
  }
}

function Badge({ cls, children, title }) {
  return (
    <span className={`shell-badge ${cls}`} title={title}>
      <span className="dot" />
      {children}
    </span>
  );
}

export default function StudioApp() {
  const [page, setPageState] = useState(loadPage);
  const setPage = useCallback((p) => {
    setPageState(p);
    try {
      localStorage.setItem('aed-studio-page', p);
    } catch {
      /* storage blocked */
    }
  }, []);

  const [text, setText] = useState('');
  const [validationError, setValidationError] = useState(null);
  const [preview, setPreview] = useState(null);
  const [hologramOpen, setHologramOpen] = useState(false);
  const { status, result, error, notice, analyze, reset, dismissError } = usePrediction();
  const lastSubmitted = useRef('');
  const system = useSystemStatus();

  const previewExpression = preview && preview.result === result ? preview.expression : null;
  const setPreviewExpression = useCallback((expr) => setPreview(expr ? { expression: expr, result } : null), [result]);

  const conv = useConversation({ analyze });

  const mapping = result?.emotionMapping;
  const analysisExpression = previewExpression || mapping?.expression || 'neutral';
  const conversing = conv.active || conv.phase !== 'idle';
  const expression = conversing && !previewExpression ? conv.expression : analysisExpression;
  const emotionLabel = previewExpression ? EMOTION_META[previewExpression].label : mapping?.displayLabel;
  const isUnknown = !previewExpression && mapping && !mapping.isKnown;
  const activity = conv.activity !== 'idle' ? conv.activity : status === 'loading' ? 'thinking' : 'idle';

  // Same-device hologram window (Hologram mode overlay / ?view=hologram).
  const channelRef = useRef(null);
  const payloadRef = useRef(null);
  payloadRef.current = { expression, label: emotionLabel || EMOTION_META[expression].label };
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return undefined;
    const ch = new BroadcastChannel(HOLOGRAM_CHANNEL);
    ch.onmessage = (e) => e.data?.type === 'hello' && ch.postMessage(payloadRef.current);
    channelRef.current = ch;
    return () => {
      ch.close();
      channelRef.current = null;
    };
  }, []);
  useEffect(() => {
    channelRef.current?.postMessage({ expression, label: emotionLabel || EMOTION_META[expression].label });
  }, [expression, emotionLabel]);

  // The state every hologram display shows (the tablet, and the preview in Hologram Studio).
  const holoState = useMemo(() => {
    const showResult = status === 'success' || (status !== 'loading' && result);
    return {
      status: previewExpression ? 'success' : showResult ? 'success' : status === 'loading' ? 'loading' : status === 'error' ? 'error' : 'idle',
      expression,
      emotionLabel: previewExpression ? EMOTION_META[previewExpression].label : mapping?.displayLabel ?? null,
      emotionKnown: previewExpression ? true : mapping?.isKnown ?? null,
      emotionConfidence: previewExpression ? null : result?.emotion?.confidence ?? null,
      ageLabel: previewExpression ? null : result?.age?.label ?? null,
      ageConfidence: previewExpression ? null : result?.age?.confidence ?? null,
      source: previewExpression ? null : result?.source ?? null,
      preview: Boolean(previewExpression),
      activity,
      speech: conv.speech,
      muted: conv.muted,
    };
  }, [status, result, mapping, expression, previewExpression, activity, conv.speech, conv.muted]);

  useEffect(() => {
    publishHologramState({ ...holoState, updatedAt: Date.now() });
  }, [holoState]);

  const handleChange = (value) => {
    setText(value);
    if (validationError && value.trim()) setValidationError(null);
  };
  const announceNext = useRef(false);
  const handleAnalyze = useCallback(() => {
    const err = validate(text);
    setValidationError(err);
    if (err) return;
    lastSubmitted.current = text;
    announceNext.current = true;
    analyze(text);
  }, [text, analyze]);
  const handleRetry = useCallback(() => {
    if (!lastSubmitted.current) return;
    announceNext.current = true;
    analyze(lastSubmitted.current, { force: true });
  }, [analyze]);

  // A result from the Analyze button: the avatar (and the hologram) reads it out,
  // and the assistant gets it as context ("what was the result?").
  const { announce, setPageAnalysis } = conv;
  useEffect(() => {
    if (status === 'error') announceNext.current = false;
    if (status !== 'success' || !result || !announceNext.current) return;
    announceNext.current = false;
    setPageAnalysis({
      source: result.source,
      age: result.age?.label ?? null,
      ageConfidence: result.age?.confidence ?? null,
      emotion: result.emotionMapping?.displayLabel ?? result.emotion?.label ?? null,
      emotionConfidence: result.emotion?.confidence ?? null,
      excerpt: lastSubmitted.current.slice(0, 300),
    });
    announce(resultSpeech(result), result.emotionMapping?.expression || 'neutral');
  }, [status, result, announce, setPageAnalysis]);
  const handleClear = () => {
    setText('');
    setValidationError(null);
    setPreviewExpression(null);
    reset();
  };

  const avatarProps = {
    expression,
    emotionLabel,
    isPreview: Boolean(previewExpression),
    isUnknown,
    loading: status === 'loading',
    activity,
    speechRef: conv.speechRef,
    onPreview: setPreviewExpression,
    onClearPreview: () => setPreviewExpression(null),
    onOpenHologram: () => setHologramOpen(true),
  };

  const backendBadge = {
    mock: ['warn', 'MOCK DATA MODE'],
    checking: ['idle', 'Checking backend…'],
    loading: ['warn', 'Models loading…'],
    online: ['ok', 'Backend online'],
    offline: ['err', 'Backend offline'],
  }[system.backend.state];
  const phaseText = { idle: 'Assistant idle', listening: 'Listening…', thinking: 'Thinking…', speaking: 'Speaking…' }[conv.phase] || 'Assistant idle';

  const meta = PAGES[page];

  return (
    <div className="shell">
      <Sidebar page={page} onPage={setPage} system={system} conv={conv} />
      <div className="shell-main">
        <header className="shell-header">
          <div>
            <h1>{meta.title}</h1>
            <p>{meta.subtitle}</p>
          </div>
          <div className="shell-badges">
            <Badge cls={backendBadge[0]} title={config.apiBaseUrl}>
              {backendBadge[1]}
            </Badge>
            <Badge cls={system.displays > 0 ? 'ok' : 'idle'}>{system.displays > 0 ? `Tablet connected (${system.displays})` : 'Tablet not connected'}</Badge>
            <Badge cls={conv.phase !== 'idle' ? 'accent' : 'idle'}>{phaseText}</Badge>
          </div>
        </header>

        <main className="shell-content">
          {config.useMockApi && (
            <div className="mock-banner" role="note" data-testid="mock-banner">
              <strong>Demo mode is on.</strong> Results come from a mock API, they are <em>not</em> AI predictions. Set <code>VITE_USE_MOCK_API=false</code> to use the real backend.
            </div>
          )}
          {page === 'analyze' && (
            <AnalyzePage
              text={text}
              onChange={handleChange}
              onAnalyze={handleAnalyze}
              onClear={handleClear}
              validationError={validationError}
              onDismissValidation={() => setValidationError(null)}
              status={status}
              result={result}
              error={error}
              notice={notice}
              onRetry={handleRetry}
              onDismissError={dismissError}
              avatarProps={avatarProps}
            />
          )}
          {page === 'assistant' && <AssistantPage conv={conv} avatarProps={avatarProps} result={result} />}
          {page === 'hologram' && <HologramStudio holoState={holoState} speechRef={conv.speechRef} system={system} onShowHere={() => setHologramOpen(true)} />}
          {page === 'system' && <SystemPage system={system} conv={conv} />}
        </main>

        <footer className="shell-footer">
          Age &amp; Emotion Detector is an NLP university project — predictions are estimates from writing style, not facts about a person.
        </footer>
      </div>

      {hologramOpen && <HologramView expression={expression} label={emotionLabel} onExit={() => setHologramOpen(false)} />}
    </div>
  );
}
