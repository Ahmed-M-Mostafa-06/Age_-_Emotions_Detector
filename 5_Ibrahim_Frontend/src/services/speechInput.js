/**
 * Speech-to-text on the PC microphone with the browser's Web Speech API
 * (Chrome / Edge; needs internet; Firefox does not support it).
 *
 *   always en-US (the app is English only)
 *
 * One capture = one utterance: it stops by itself after the user stops talking,
 * or when stop() is called (the text heard so far is kept and returned).
 */

export function isSpeechInputSupported() {
  return typeof window !== 'undefined' && Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
}

const MESSAGES = {
  'not-allowed': 'Microphone permission was denied. Allow the microphone for this site (lock icon in the address bar) and try again.',
  'service-not-allowed': 'Speech recognition is blocked in this browser. Use Chrome or Edge.',
  'audio-capture': 'No microphone was found. Connect a microphone and try again.',
  network: 'Speech recognition needs an internet connection (the browser sends audio to its speech service).',
  'no-speech': 'No speech was heard. Press Start Listening and speak.',
  'language-not-supported': 'This browser does not support speech recognition for the selected language.',
};

export function createSpeechInput({ lang = 'en', onInterim = () => {}, onFinal = () => {}, onEnd = () => {}, onError = () => {} } = {}) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) throw new Error('Speech recognition is not supported in this browser.');
  const rec = new Recognition();
  rec.lang = 'en-US'; // English only
  rec.interimResults = true;
  rec.continuous = false;
  rec.maxAlternatives = 1;

  let finalText = '';
  let interimText = '';
  let delivered = false;
  let errored = false;

  rec.onresult = (e) => {
    let interim = '';
    for (let i = e.resultIndex; i < e.results.length; i += 1) {
      const r = e.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interim += r[0].transcript;
    }
    interimText = interim;
    onInterim((finalText + ' ' + interim).trim());
  };
  rec.onerror = (e) => {
    if (e.error === 'aborted') return;
    errored = true;
    onError({ code: e.error, message: MESSAGES[e.error] || `Speech recognition error: ${e.error}` });
  };
  rec.onend = () => {
    const text = (finalText || interimText).trim();
    if (!delivered && text) {
      delivered = true;
      onFinal(text);
    }
    onEnd({ heard: Boolean(text), errored });
  };

  return {
    start() {
      rec.start();
    },
    /** Stop listening and use what was heard. */
    stop() {
      try {
        rec.stop();
      } catch {
        /* not started */
      }
    },
    /** Stop listening and discard. */
    abort() {
      delivered = true;
      try {
        rec.abort();
      } catch {
        /* not started */
      }
    },
  };
}
