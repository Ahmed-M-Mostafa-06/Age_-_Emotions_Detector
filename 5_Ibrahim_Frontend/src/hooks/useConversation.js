/**
 * Voice conversation controller (runs on the PC / main page).
 *
 *   listening ──(user stops talking)──▶ thinking ──▶ speaking ──▶ idle ──(auto)──▶ listening …
 *
 * One turn:
 *   1. PC microphone → speech-to-text (Web Speech API, en-US)
 *   2. English text → the project's age/emotion analysis (same request as the
 *      Analyze button, so the dashboard updates). Arabic → not analyzed: the
 *      project's model was trained on English text only.
 *   3. text + history + analysis (labelled REAL or DEMO) → /__assistant/chat
 *   4. reply → /__assistant/tts (server voice if configured, otherwise the
 *      device voice) → spoken on the TABLET (hologram) when one is connected,
 *      otherwise on this PC. The other device moves the avatar's mouth silently.
 *
 * The microphone is never open while the avatar speaks (no echo loop).
 * If the AI fails, the error is shown and nothing is spoken.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { assistantApi, SERVER_OUTDATED } from '../services/assistantApi.js';
import { createSpeechInput, isSpeechInputSupported } from '../services/speechInput.js';
import { createSpeechPlayer, unlockAudio } from '../services/speechPlayer.js';
import { fetchHologramInfo, subscribeDisplayEvents } from '../services/hologramSync.js';
import { textToTimeline } from '../services/lipsync.js';
import { config } from '../services/config.js';

const MAX_HISTORY = 12;
const AFTER_SPEECH_PAUSE_MS = 700; // let the room go quiet before the mic opens again
const ANALYSIS_TIMEOUT_MS = 8000;

// How the avatar looks while listening / thinking, given the user's detected emotion.
const EMPATHY = { happy: 'happy', sad: 'sad', fear: 'sad', angry: 'neutral', neutral: 'neutral' };

const hasArabic = (s) => /[\u0600-\u06FF]/.test(s); // non-English text is not analyzed (English-only model)

function load(key, fallback) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}
function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* storage unavailable */
  }
}

/**
 * Status from /__assistant/status with safe defaults for every field the UI reads.
 * Returns null if the answer is not a status object at all (caller reports why).
 */
export function normalizeStatus(raw) {
  if (!raw || typeof raw !== 'object' || !raw.ai || typeof raw.ai !== 'object') return null;
  const ai = raw.ai;
  return {
    ai: {
      configured: Boolean(ai.configured),
      provider: ai.provider ?? null,
      model: ai.model ?? null,
      host: ai.host ?? null,
      missing: Array.isArray(ai.missing) ? ai.missing : [],
      lastOkAt: ai.lastOkAt ?? null,
      lastError: ai.lastError && typeof ai.lastError === 'object' ? ai.lastError : null,
    },
    tts: { provider: raw.tts?.provider ?? 'browser', configured: Boolean(raw.tts?.configured) },
    name: typeof raw.name === 'string' && raw.name ? raw.name : 'Nour',
    localOnly: raw.localOnly !== false,
  };
}

function aiStateFrom(s) {
  if (!s.ai.configured) {
    return { state: 'not_configured', message: s.ai.missing.length ? `Missing in .env.local: ${s.ai.missing.join(', ')}` : 'The AI assistant is not configured (.env.local).' };
  }
  if (s.ai.lastError) return { state: 'error', message: s.ai.lastError.message || 'Last AI request failed.' };
  return { state: s.ai.lastOkAt ? 'ok' : 'configured', message: null };
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((resolve) => setTimeout(() => resolve('__timeout__'), ms))]);
}

export function useConversation({ analyze }) {
  const [active, setActive] = useState(false);
  const [phase, setPhase] = useState('idle'); // idle | listening | thinking | speaking
  const lang = 'en'; // English only (speech recognition, replies and voice)
  const [interim, setInterim] = useState('');
  const [heard, setHeard] = useState('');
  const [reply, setReply] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [muted, setMutedState] = useState(false);
  const [voiceTarget, setVoiceTargetState] = useState(() => load('aed-conv-voice', 'auto'));
  const [autoListen, setAutoListen] = useState(true);
  const [ai, setAi] = useState({ state: 'checking' });
  const [tablet, setTablet] = useState({ displays: 0, audioUnlocked: null, voices: null, seenAt: null });
  // Problems with the RUNNING server (not with the code): e.g. an old server still running.
  const [server, setServer] = useState({ outdated: false, relayEvents: null, message: null });
  const [speech, setSpeech] = useState(null);
  const [expression, setExpression] = useState('neutral');
  const [analysisInfo, setAnalysisInfo] = useState(null);
  const [turns, setTurns] = useState(0);

  const sttSupported = useMemo(() => isSpeechInputSupported(), []);
  const speechRef = useRef({ active: false });
  const historyRef = useRef([]);
  const pageRef = useRef(null); // latest Analyze Text result, sent to the assistant as context
  const recRef = useRef(null);
  const turnRef = useRef(0);
  const waitRef = useRef(null); // { id, target, resolve, startTimer, endTimer, payload }
  const stateRef = useRef({});
  stateRef.current = { active, phase, lang, autoListen, voiceTarget, tablet, muted };
  const exprTimer = useRef(null);
  const listenTimer = useRef(null);

  const finishWait = useCallback((result) => {
    const w = waitRef.current;
    if (!w) return;
    waitRef.current = null;
    clearTimeout(w.startTimer);
    clearTimeout(w.endTimer);
    w.resolve(result);
  }, []);

  // ---- player on this PC (sound when local, silent mirror when the tablet speaks) ----
  const [player] = useState(() =>
    createSpeechPlayer({
      speechRef,
      onEvent: (e) => {
        const w = waitRef.current;
        if (!w || w.id !== e.id || w.target !== 'local') return;
        if (e.type === 'speech-start') clearTimeout(w.startTimer);
        if (e.type === 'speech-warning' && e.reason === 'no-arabic-voice') {
          setNotice('This computer has no Arabic voice, so the Arabic reply is shown as text and the lips move without sound. For Arabic sound: use the tablet (Google Arabic voice), open this page in Microsoft Edge (it usually lists online Arabic (Egypt) voices), or add Arabic speech in Windows (Settings → Time & language → Speech).');
        }
        if (e.type === 'speech-warning' && e.reason === 'audio-locked') setNotice('The browser blocked sound. Click anywhere on the page once and try again.');
        if (e.type === 'speech-end') finishWait({ ok: true });
        if (e.type === 'speech-error') finishWait({ ok: false, reason: e.reason });
      },
    }),
  );

  // ---- AI status ----
  const refreshStatus = useCallback(async () => {
    // Everything is computed BEFORE setState: an unexpected answer can never throw inside React.
    let next;
    try {
      const s = normalizeStatus(await assistantApi.status());
      next = s ? { ...aiStateFrom(s), status: s } : { state: 'offline', message: 'The assistant server sent an unexpected status answer.', status: null };
    } catch (err) {
      const outdated = err?.code === 'server_outdated';
      next = { state: outdated ? 'outdated' : 'offline', message: err?.message || 'Assistant server not reachable.', status: null };
      if (outdated) setServer((v) => ({ ...v, outdated: true, message: SERVER_OUTDATED }));
    }
    setAi(next);
  }, []);
  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const [diagnosis, setDiagnosis] = useState(null);
  const runDiagnosis = useCallback(async () => {
    setDiagnosis({ running: true, lines: [] });
    try {
      const r = await assistantApi.diagnose();
      setDiagnosis({ running: false, ok: Boolean(r?.ok), lines: Array.isArray(r?.lines) ? r.lines : [], findings: Array.isArray(r?.findings) ? r.findings : [] });
    } catch (err) {
      setDiagnosis({ running: false, ok: false, lines: [], findings: [err?.message || 'Diagnosis failed.'] });
    }
  }, []);

  const testConnection = useCallback(async () => {
    setAi((p) => ({ ...p, state: 'testing' }));
    try {
      const r = await assistantApi.test();
      const ms = Number.isFinite(r?.latencyMs) ? ` · ${r.latencyMs} ms` : '';
      setAi((p) => ({ ...p, state: 'ok', message: `Connected${ms}` }));
    } catch (err) {
      const state = err?.code === 'not_configured' ? 'not_configured' : err?.code === 'server_outdated' ? 'outdated' : 'error';
      setAi((p) => ({ ...p, state, message: err?.message || 'AI test failed.' }));
    }
  }, []);

  // ---- tablet presence + reports from the tablet ----
  useEffect(() => {
    let alive = true;
    const poll = async () => {
      try {
        const info = await fetchHologramInfo();
        if (!alive) return;
        const missing = ['display-events', 'assistant'].filter((f) => !info.features.includes(f));
        setServer((v) => {
          const outdated = missing.length > 0;
          if (v.outdated === outdated && (outdated ? v.message === SERVER_OUTDATED : true)) return v;
          return { ...v, outdated, message: outdated ? SERVER_OUTDATED : null };
        });
        setTablet((t) => ({
          ...t,
          displays: info.displays,
          audioUnlocked: info.lastDisplay ? info.lastDisplay.audioUnlocked : t.audioUnlocked,
          voices: info.lastDisplay?.voices ?? t.voices,
        }));
      } catch {
        if (alive) setTablet((t) => ({ ...t, displays: 0 }));
      }
    };
    poll();
    const timer = setInterval(poll, 4000);
    const onAvailability = (ok) => setServer((v) => (v.relayEvents === ok ? v : { ...v, relayEvents: ok }));
    const off = subscribeDisplayEvents((e) => {
      if (!e || typeof e.type !== 'string') return;
      if (e.type === 'hello') {
        setTablet((t) => ({ ...t, audioUnlocked: e.audioUnlocked, voices: e.voices || null, seenAt: Date.now() }));
        return;
      }
      const w = waitRef.current;
      if (!w || w.id !== e.id || w.target !== 'tablet') return;
      if (e.type === 'speech-start') {
        clearTimeout(w.startTimer);
        player.play(w.payload, { silent: true }); // PC avatar mouths along, no sound
      }
      if (e.type === 'speech-warning' && e.reason === 'audio-locked') {
        setTablet((t) => ({ ...t, audioUnlocked: false }));
        setNotice('The tablet blocked sound: tap the tablet screen once (before placing it in the box), then speak again.');
      }
      if (e.type === 'speech-warning' && e.reason === 'no-arabic-voice') {
        setNotice('The tablet has no Arabic text-to-speech voice. On the tablet: Settings → General management → Text-to-speech → Google → install Arabic.');
      }
      if (e.type === 'speech-end') {
        player.stop();
        finishWait({ ok: true });
      }
      if (e.type === 'speech-error') {
        player.stop();
        finishWait({ ok: false, reason: e.reason });
      }
    }, onAvailability);
    return () => {
      alive = false;
      clearInterval(timer);
      off();
    };
  }, [finishWait, player]);

  // ---- speaking a reply (tablet or this PC), resolves when the speech ends ----
  const speak = useCallback(
    (payload) =>
      new Promise((resolve) => {
        const { voiceTarget: vt, tablet: tb } = stateRef.current;
        // auto: the tablet speaks when it is connected and has not reported that its sound is off.
        const tabletReady = tb.displays > 0 && tb.audioUnlocked !== false;
        const target = vt === 'local' ? 'local' : vt === 'tablet' ? 'tablet' : tabletReady ? 'tablet' : 'local';
        if (vt === 'auto' && tb.displays > 0 && tb.audioUnlocked === false) {
          setNotice('Tablet sound is off, so this reply plays on the computer. Tap the tablet screen once to move the voice to the hologram.');
        }
        const estimate = textToTimeline(payload.text, payload.lang).duration;
        const w = { id: payload.id, target, resolve, payload };
        waitRef.current = w;
        // Safety net: never wait forever for an 'end' that does not come.
        w.endTimer = setTimeout(() => finishWait({ ok: true, timeout: true }), (estimate * 2.5 + 12) * 1000);

        if (target === 'tablet') {
          setSpeech({ ...payload, target: 'tablet' });
          w.startTimer = setTimeout(() => {
            if (waitRef.current !== w) return;
            if (stateRef.current.voiceTarget === 'auto') {
              // Tablet did not answer: speak here instead so the conversation continues.
              setNotice('The tablet did not start speaking (is /hologram open there?). The reply was played on this computer.');
              w.target = 'local';
              setSpeech({ ...payload, target: 'local' });
              player.setMuted(stateRef.current.muted);
              player.play(payload);
            } else {
              setNotice('The tablet did not start speaking. Open /hologram on the tablet and tap the screen once.');
              finishWait({ ok: false, reason: 'tablet-timeout' });
            }
          }, 6000);
        } else {
          setSpeech({ ...payload, target: 'local' }); // hologram mouths along silently
          player.setMuted(stateRef.current.muted);
          player.play(payload);
          w.startTimer = setTimeout(() => {}, 0);
        }
      }),
    [finishWait, player],
  );

  // ---- listening ----
  const stopRecognizer = useCallback((discard) => {
    const rec = recRef.current;
    recRef.current = null;
    if (!rec) return;
    if (discard) rec.abort();
    else rec.stop();
  }, []);

  const handleUserTextRef = useRef(null);

  // ---- the avatar reads out a result (Analyze Text page) — only when it is not busy ----
  const announce = useCallback(
    async (text, emotion = 'neutral') => {
      const st = stateRef.current;
      if (!text || st.phase !== 'idle' || st.active) return false;
      const turn = ++turnRef.current;
      clearTimeout(exprTimer.current);
      setExpression(emotion);
      setPhase('speaking');
      let tts = { mode: 'browser' };
      try {
        tts = await assistantApi.tts(text, 'en');
      } catch {
        tts = { mode: 'browser' };
      }
      if (turn !== turnRef.current) return false;
      await speak({
        id: `a${Date.now().toString(36)}${turn}`,
        text,
        lang: 'en',
        emotion,
        mode: tts.mode === 'audio' ? 'audio' : 'browser',
        url: tts.url || null,
        issuedAt: Date.now(),
      });
      if (turn !== turnRef.current) return false;
      setSpeech(null);
      setPhase('idle');
      exprTimer.current = setTimeout(() => setExpression('neutral'), 2500);
      return true;
    },
    [speak],
  );

  const startListening = useCallback(() => {
    clearTimeout(listenTimer.current);
    const { phase: ph, lang: lg } = stateRef.current;
    if (ph === 'thinking' || ph === 'speaking' || recRef.current) return;
    if (!sttSupported) {
      setError({ code: 'stt_unsupported', message: 'Speech recognition is not available in this browser. Use Chrome or Edge on the PC, or type your message below.' });
      return;
    }
    setError(null);
    setNotice(null);
    setInterim('');
    let rec;
    try {
      rec = createSpeechInput({
        lang: lg,
        onInterim: (t) => setInterim(t),
        onFinal: (t) => handleUserTextRef.current?.(t, 'voice'),
        onEnd: ({ heard: gotText }) => {
          if (recRef.current === rec) recRef.current = null;
          if (!gotText) {
            setPhase((p) => (p === 'listening' ? 'idle' : p));
            setInterim('');
          }
        },
        onError: (e) => {
          if (e.code === 'no-speech') setNotice(e.message);
          else {
            setError(e);
            if (e.code === 'not-allowed' || e.code === 'audio-capture') setAutoListen(false);
          }
        },
      });
      recRef.current = rec;
      rec.start();
      setPhase('listening');
    } catch (err) {
      recRef.current = null;
      setError({ code: 'stt_failed', message: `Could not start the microphone: ${err.message}` });
      setPhase('idle');
    }
  }, [sttSupported]);

  const stopListening = useCallback(() => stopRecognizer(false), [stopRecognizer]);

  // ---- one conversation turn ----
  const handleUserText = useCallback(
    async (rawText, source = 'typed') => {
      const text = String(rawText || '').trim();
      if (!text) return;
      if (stateRef.current.phase === 'thinking' || stateRef.current.phase === 'speaking') return;
      stopRecognizer(true);
      const turn = ++turnRef.current;
      clearTimeout(exprTimer.current);
      setHeard(text);
      setInterim('');
      setReply(null);
      setError(null);
      setNotice(null);
      setPhase('thinking');
      setExpression('neutral');

      // 2. The project's own analysis — only real results, only where the model applies.
      const userLang = 'en';
      let analysis;
      if (hasArabic(text)) {
        analysis = { available: false, reason: "the project's age/emotion model was trained on English text only" };
      } else if (text.length < config.minInputLength) {
        analysis = { available: false, reason: 'message too short to analyze' };
      } else {
        const res = await withTimeout(analyze(text), ANALYSIS_TIMEOUT_MS);
        if (turn !== turnRef.current) return;
        if (res && res !== '__timeout__') {
          analysis = {
            available: true,
            source: res.source === 'api' ? 'api' : 'mock',
            emotion: res.emotion?.label ?? null,
            emotionConfidence: res.emotion?.confidence ?? null,
            age: res.age?.label ?? null,
            ageConfidence: res.age?.confidence ?? null,
          };
          const ex = res.emotionMapping?.expression;
          if (ex) setExpression(EMPATHY[ex] || 'neutral');
        } else {
          analysis = { available: false, reason: res === '__timeout__' ? 'analysis timed out' : 'analysis request failed' };
        }
      }
      setAnalysisInfo({ ...analysis, lang: userLang });

      // 3. AI reply.
      let data;
      try {
        data = await assistantApi.chat({ message: text, history: historyRef.current, lang: userLang, analysis, page: pageRef.current });
      } catch (err) {
        if (turn !== turnRef.current) return;
        const code = err?.code || 'error';
        const message = err?.message || 'The assistant request failed.';
        setError({ code, message });
        setAi((p) => ({ ...p, state: code === 'not_configured' ? 'not_configured' : code === 'server_outdated' ? 'outdated' : 'error', message }));
        if (code === 'server_outdated') setServer((v) => ({ ...v, outdated: true, message: SERVER_OUTDATED }));
        setPhase('idle');
        setExpression('neutral');
        return; // nothing is spoken: the avatar did NOT reply
      }
      if (turn !== turnRef.current) return;
      setAi((p) => ({ ...p, state: 'ok', message: `${data.provider} · ${data.model} · ${data.latencyMs} ms` }));
      historyRef.current = [...historyRef.current, { role: 'user', content: text }, { role: 'assistant', content: data.reply }].slice(-MAX_HISTORY);
      setTurns(historyRef.current.length / 2);
      setReply({ text: data.reply, emotion: data.emotion, lang: data.language, provider: data.provider, model: data.model, source });
      setExpression(data.emotion || 'neutral');

      // 4. Voice.
      let tts = { mode: 'browser' };
      try {
        tts = await assistantApi.tts(data.reply, 'en');
      } catch {
        tts = { mode: 'browser' };
      }
      if (turn !== turnRef.current) return;
      if (tts.fallbackReason) setNotice(tts.fallbackReason);
      const payload = {
        id: `s${Date.now().toString(36)}${turn}`,
        text: data.reply,
        lang: 'en',
        emotion: data.emotion,
        mode: tts.mode === 'audio' ? 'audio' : 'browser',
        url: tts.url || null,
        issuedAt: Date.now(),
      };
      setPhase('speaking');
      const result = await speak(payload);
      if (turn !== turnRef.current) return;
      if (!result.ok && result.reason && result.reason !== 'tablet-timeout') {
        setNotice(`The voice could not play (${result.reason}). The reply is shown as text.`);
      }
      setSpeech(null);
      setPhase('idle');
      exprTimer.current = setTimeout(() => setExpression('neutral'), 2500);
      if (stateRef.current.active && stateRef.current.autoListen) {
        listenTimer.current = setTimeout(() => {
          if (turn === turnRef.current && stateRef.current.active) startListening();
        }, AFTER_SPEECH_PAUSE_MS);
      }
    },
    [analyze, speak, startListening, stopRecognizer],
  );
  handleUserTextRef.current = handleUserText;

  // ---- session controls ----
  const startConversation = useCallback(() => {
    unlockAudio(); // this click lets the PC play sound later
    setActive(true);
    setError(null);
    refreshStatus();
    if (sttSupported) setTimeout(() => startListening(), 50);
  }, [refreshStatus, sttSupported, startListening]);

  const endConversation = useCallback(() => {
    setActive(false);
    turnRef.current += 1; // cancels any request still running
    clearTimeout(listenTimer.current);
    clearTimeout(exprTimer.current);
    stopRecognizer(true);
    player.stop();
    finishWait({ ok: false, reason: 'ended' });
    setSpeech(null);
    setInterim('');
    setPhase('idle');
    setExpression('neutral');
  }, [finishWait, stopRecognizer, player]);

  const interrupt = useCallback(() => {
    // Stop the current reply (both devices) without ending the conversation.
    turnRef.current += 1;
    player.stop();
    finishWait({ ok: false, reason: 'interrupted' });
    setSpeech(null);
    setPhase('idle');
  }, [finishWait, player]);

  const clearHistory = useCallback(() => {
    historyRef.current = [];
    setTurns(0);
    setHeard('');
    setReply(null);
    setAnalysisInfo(null);
  }, []);

  const setLang = useCallback(() => {}, []); // kept for compatibility: the language is always English
  const setVoiceTarget = useCallback((v) => {
    setVoiceTargetState(v);
    save('aed-conv-voice', v);
  }, []);
  const setMuted = useCallback((m) => {
    setMutedState(m);
    player.setMuted(m);
  }, [player]);

  useEffect(
    () => () => {
      clearTimeout(listenTimer.current);
      clearTimeout(exprTimer.current);
      recRef.current?.abort();
      player.stop();
    },
    [player],
  );

  const activity = phase === 'listening' || phase === 'thinking' || phase === 'speaking' ? phase : 'idle';
  const engaged = active || phase !== 'idle' || Boolean(reply);

  return {
    // state
    active, phase, activity, lang, interim, heard, reply, error, notice, muted, voiceTarget, autoListen,
    ai, tablet, server, speech, expression, analysisInfo, turns, sttSupported, engaged, speechRef,
    // actions
    startConversation, endConversation, startListening, stopListening, interrupt,
    sendText: (t) => handleUserText(t, 'typed'),
    announce,
    setPageAnalysis: (p) => {
      pageRef.current = p;
    },
    setLang, setVoiceTarget, setMuted, setAutoListen, clearHistory, testConnection, refreshStatus,
    diagnosis, runDiagnosis,
    dismissError: () => setError(null),
  };
}
