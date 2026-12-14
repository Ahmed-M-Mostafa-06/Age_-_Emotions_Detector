import { useCallback, useEffect, useRef, useState } from 'react';
import TextInput from '../components/TextInput.jsx';
import ResultsDashboard from '../components/ResultsDashboard.jsx';
import AvatarPanel from '../components/AvatarPanel.jsx';
import HologramView, { HOLOGRAM_CHANNEL } from '../components/HologramView.jsx';
import StatusBadge from '../components/StatusBadge.jsx';
import HologramConnect from '../components/HologramConnect.jsx';
import ConversationPanel from '../components/ConversationPanel.jsx';
import { publishHologramState } from '../services/hologramSync.js';
import { usePrediction } from '../hooks/usePrediction.js';
import { useConversation } from '../hooks/useConversation.js';
import { config } from '../services/config.js';
import { EMOTION_META } from '../utils/emotionMapping.js';

function validate(text) {
  const trimmed = text.trim();
  if (!trimmed) return 'Please enter some text before analyzing.';
  if (trimmed.length < config.minInputLength) return `Please enter at least ${config.minInputLength} characters so the models have something to work with.`;
  if (!/\p{L}/u.test(trimmed)) return 'The text needs to contain words (letters), not only numbers or symbols.';
  return null;
}

export default function Home() {
  const [text, setText] = useState('');
  const [validationError, setValidationError] = useState(null);
  // Preview is remembered together with the result it was chosen on, so a new prediction always wins.
  const [preview, setPreview] = useState(null);
  const [hologramOpen, setHologramOpen] = useState(false);
  const { status, result, error, notice, analyze, reset, dismissError } = usePrediction();
  const lastSubmitted = useRef('');

  const previewExpression = preview && preview.result === result ? preview.expression : null;
  const setPreviewExpression = useCallback((expr) => setPreview(expr ? { expression: expr, result } : null), [result]);

  const conv = useConversation({ analyze });

  const mapping = result?.emotionMapping;
  const analysisExpression = previewExpression || mapping?.expression || 'neutral';
  // While talking, the conversation drives the face (reply emotion, empathy); otherwise the analysis / preview does.
  const conversing = conv.active || conv.phase !== 'idle';
  const expression = conversing && !previewExpression ? conv.expression : analysisExpression;
  const emotionLabel = previewExpression ? EMOTION_META[previewExpression].label : mapping?.displayLabel;
  const isUnknown = !previewExpression && mapping && !mapping.isKnown;

  // Keep any open hologram window (same device) in sync.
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

  // Publish the current result to hologram displays (other tabs / the tablet).
  useEffect(() => {
    const showResult = status === 'success' || (status !== 'loading' && result);
    publishHologramState({
      status: previewExpression ? 'success' : showResult ? 'success' : status === 'loading' ? 'loading' : status === 'error' ? 'error' : 'idle',
      expression,
      emotionLabel: previewExpression ? EMOTION_META[previewExpression].label : mapping?.displayLabel ?? null,
      emotionKnown: previewExpression ? true : mapping?.isKnown ?? null,
      emotionConfidence: previewExpression ? null : result?.emotion?.confidence ?? null,
      ageLabel: previewExpression ? null : result?.age?.label ?? null,
      ageConfidence: previewExpression ? null : result?.age?.confidence ?? null,
      source: previewExpression ? null : result?.source ?? null,
      preview: Boolean(previewExpression),
      activity: conv.activity !== 'idle' ? conv.activity : status === 'loading' ? 'thinking' : 'idle',
      speech: conv.speech,
      muted: conv.muted,
      updatedAt: Date.now(),
    });
  }, [status, result, mapping, expression, previewExpression, conv.activity, conv.speech, conv.muted]);

  const handleChange = (value) => {
    setText(value);
    if (validationError && value.trim()) setValidationError(null);
  };

  const handleAnalyze = useCallback(() => {
    const err = validate(text);
    setValidationError(err);
    if (err) return;
    lastSubmitted.current = text;
    analyze(text);
  }, [text, analyze]);

  const handleRetry = useCallback(() => {
    if (lastSubmitted.current) analyze(lastSubmitted.current, { force: true });
  }, [analyze]);

  const handleClear = () => {
    setText('');
    setValidationError(null);
    setPreviewExpression(null);
    reset();
  };

  return (
    <div className="page">
      <div className="bg-grid" aria-hidden="true" />
      <header className="hero">
        <div className="hero-top">
          <div className="brand">
            <span className="brand-mark" aria-hidden="true">
              <svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="18" fill="none" stroke="currentColor" strokeWidth="4" /><circle cx="25" cy="28" r="3" fill="currentColor" /><circle cx="39" cy="28" r="3" fill="currentColor" /><path d="M23 37 Q32 45 41 37" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" /></svg>
            </span>
            <span className="brand-text">NLP Project</span>
          </div>
          <StatusBadge />
        </div>
        <h1>
          Age <span className="amp">&amp;</span> Emotion <span className="grad">Detector</span>
        </h1>
        <p className="lead">
          Paste any piece of writing. Our NLP models analyze the writing style to estimate the author&apos;s <strong>age group</strong> and detect the{' '}
          <strong>emotion</strong> it expresses. A 3D avatar then reacts with the matching facial expression.
        </p>
        <ul className="tech-tags" aria-label="Technologies">
          <li>TF-IDF · SVM · XGBoost</li>
          <li>BiLSTM · BERT · RoBERTa</li>
          <li>FastAPI</li>
          <li>React Three Fiber</li>
        </ul>
        {config.useMockApi && (
          <div className="mock-banner" role="note" data-testid="mock-banner">
            <strong>Demo mode is on.</strong> Results come from a mock API for testing the interface. They are <em>not</em> AI predictions. Set{' '}
            <code>VITE_USE_MOCK_API=false</code> to use the real backend.
          </div>
        )}
      </header>

      <main className="layout">
        <div className="col-left">
          <ConversationPanel conv={conv} />
          <TextInput
            value={text}
            onChange={handleChange}
            onAnalyze={handleAnalyze}
            onClear={handleClear}
            loading={status === 'loading'}
            validationError={validationError}
            onDismissValidation={() => setValidationError(null)}
          />
          <ResultsDashboard
            status={status}
            result={result}
            error={error}
            notice={notice}
            onRetry={handleRetry}
            onDismissError={dismissError}
          />
        </div>
        <div className="col-right">
          <AvatarPanel
            expression={expression}
            emotionLabel={emotionLabel}
            isPreview={Boolean(previewExpression)}
            isUnknown={isUnknown}
            loading={status === 'loading'}
            activity={conv.activity !== 'idle' ? conv.activity : status === 'loading' ? 'thinking' : 'idle'}
            speechRef={conv.speechRef}
            onPreview={setPreviewExpression}
            onClearPreview={() => setPreviewExpression(null)}
            onOpenHologram={() => setHologramOpen(true)}
          />
          <HologramConnect />
        </div>
      </main>

      <footer className="footer">
        <p>
          Age &amp; Emotion Detector · NLP university project · Team: Ahmed (lead &amp; deep learning), Mariam (machine learning), Rahma (data),
          Menna (backend), Ibrahim (frontend &amp; 3D)
        </p>
      </footer>

      {hologramOpen && (
        <HologramView expression={expression} label={emotionLabel} onExit={() => setHologramOpen(false)} />
      )}
    </div>
  );
}
