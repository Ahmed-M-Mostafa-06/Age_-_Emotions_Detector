import { useCallback, useEffect, useRef, useState } from 'react';
import { predict } from '../services/api.js';
import { mapEmotion } from '../utils/emotionMapping.js';

/**
 * Owns the prediction request lifecycle:
 *   idle → loading → success | error
 *
 * Avoids unnecessary repeated requests:
 *   - a second click while a request for the same text is running is ignored;
 *   - re-analyzing exactly the text that was just analyzed successfully is skipped;
 *   - a new text aborts the in-flight request so only the latest answer is shown.
 */
export function usePrediction() {
  const [status, setStatus] = useState('idle');
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const controllerRef = useRef(null);
  const inflightTextRef = useRef(null);
  const lastSuccessTextRef = useRef(null);
  const lastResultRef = useRef(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const analyze = useCallback(async (rawText, options = {}) => {
    const text = rawText.trim();
    setNotice(null);

    if (inflightTextRef.current === text) return null; // same request already running
    if (!options.force && lastSuccessTextRef.current === text) {
      setNotice('This exact text was already analyzed — the results below are up to date.');
      return lastResultRef.current;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    inflightTextRef.current = text;

    setStatus('loading');
    setError(null);

    try {
      const data = await predict(text, { signal: controller.signal, mockOptions: options.mockOptions });
      if (controller.signal.aborted) return null;
      const emotionMapping = data.emotion ? mapEmotion(data.emotion.label) : null;
      const full = { ...data, emotionMapping, analyzedText: text, receivedAt: new Date() };
      setResult(full);
      setStatus('success');
      lastSuccessTextRef.current = text;
      lastResultRef.current = full;
      return full; // also returned, so the voice conversation can use the real result
    } catch (err) {
      if (err?.kind === 'cancelled' || controller.signal.aborted) return null;
      setError(err);
      setStatus('error');
      return null;
    } finally {
      if (controllerRef.current === controller) {
        inflightTextRef.current = null;
      }
    }
  }, []);

  const reset = useCallback(() => {
    controllerRef.current?.abort();
    controllerRef.current = null;
    inflightTextRef.current = null;
    lastSuccessTextRef.current = null;
    lastResultRef.current = null;
    setStatus('idle');
    setResult(null);
    setError(null);
    setNotice(null);
  }, []);

  const dismissError = useCallback(() => {
    setError(null);
    setStatus((s) => (s === 'error' ? (result ? 'success' : 'idle') : s));
  }, [result]);

  return { status, result, error, notice, analyze, reset, dismissError };
}
