const SPEECH_BASE = (import.meta.env.VITE_SPEECH_ASSETS_URL || '/speech-assets').replace(/\/+$/, '');

export const SPEECH_CONFIG = {
  language: 'uz-Latn',
  fallbackLanguage: 'uz-UZ',
  stt: {
    recognizerWorkerUrl: `${SPEECH_BASE}/stt/recognizer.js`,
    microphoneWorkletUrl: `${SPEECH_BASE}/stt/microphone.js`,
    modelUrl: `${SPEECH_BASE}/stt/stt.tzf`,
    vadUrl: `${SPEECH_BASE}/stt/silero_vad.onnx`,
    wasmUrl: `${SPEECH_BASE}/stt/tinyasr.wasm`,
  },
  tts: {
    workerUrl: `${SPEECH_BASE}/tts-worker.js`,
    assetsBaseUrl: `${SPEECH_BASE}/tts/`,
    defaultVoice: 'f1',
  },
} as const;
