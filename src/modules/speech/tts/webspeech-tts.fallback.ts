import { SPEECH_CONFIG } from '../speech.config';
import type { TtsProvider } from '../types';

export class WebSpeechTtsFallback implements TtsProvider {
  readonly name = 'webspeech-tts-fallback';

  speak(text: string, signal: AbortSignal, onPlaying?: () => void): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return Promise.resolve();
    }
    signal.throwIfAborted();

    return new Promise<void>((resolve) => {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = SPEECH_CONFIG.fallbackLanguage;
      utter.rate = 1.0;

      const onAbort = () => {
        window.speechSynthesis.cancel();
        resolve();
      };
      signal.addEventListener('abort', onAbort, { once: true });

      utter.onstart = () => onPlaying?.();
      utter.onend = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };
      utter.onerror = () => {
        signal.removeEventListener('abort', onAbort);
        resolve();
      };

      window.speechSynthesis.speak(utter);
    });
  }
}
