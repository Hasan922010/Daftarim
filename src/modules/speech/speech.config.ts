export const SPEECH_CONFIG = {
  language: 'uz-Latn',
  fallbackLanguage: 'uz-UZ',
  stt: {
    recognizerWorkerUrl: '/speech-assets/stt/recognizer.js',
    microphoneWorkletUrl: '/speech-assets/stt/microphone.js',
    modelUrl: '/speech-assets/stt/stt.tzf',
    vadUrl: '/speech-assets/stt/silero_vad.onnx',
    wasmUrl: '/speech-assets/stt/tinyasr.wasm',
  },
  tts: {
    workerUrl: '/speech-assets/tts-worker.js',
    assetsBaseUrl: '/speech-assets/tts/',
    defaultVoice: 'f1',
  },
} as const;
