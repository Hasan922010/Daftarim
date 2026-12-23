import { LocalSttAdapter } from './stt/local-stt.adapter';
import { WebSpeechSttFallback } from './stt/webspeech-stt.fallback';
import { LocalTtsAdapter } from './tts/local-tts.adapter';
import { WebSpeechTtsFallback } from './tts/webspeech-tts.fallback';
import type { SttListenControls } from './types';

const localStt = new LocalSttAdapter();
const fallbackStt = new WebSpeechSttFallback();
const localTts = new LocalTtsAdapter();
const fallbackTts = new WebSpeechTtsFallback();

let activeAbort: AbortController | null = null;
let activeFinish: (() => void) | null = null;

export const speechService = {
  warmUp(): void {
    localTts.warm();
  },

  finishListening(): void {
    const finish = activeFinish;
    activeFinish = null;
    finish?.();
  },

  stop(): void {
    activeFinish = null;
    activeAbort?.abort();
    activeAbort = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  },

  async listen(controls: SttListenControls): Promise<string> {
    if (typeof window !== 'undefined' && window.isSecureContext === false) {
      throw new Error(
        "Ovozli kiritish uchun HTTPS yoki localhost kerak. Buyruqni pastda matn qilib yozishingiz mumkin."
      );
    }

    this.stop();
    localTts.suspend();
    const controller = new AbortController();
    activeAbort = controller;

    const wrappedControls: SttListenControls = {
      ...controls,
      onStart: (finish) => {
        activeFinish = finish;
        controls.onStart(finish);
      },
      onFinish: () => {
        activeFinish = null;
        controls.onFinish();
      },
    };

    try {
      return await localStt.listen(controller.signal, wrappedControls);
    } catch (err) {
      if (controller.signal.aborted) throw err;
      if (err instanceof Error && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        throw new Error('Mikrofonga ruxsat berilmadi. Brauzer sozlamasidan ruxsat bering.');
      }
      return await fallbackStt.listen(controller.signal, wrappedControls);
    } finally {
      if (activeAbort === controller) {
        activeAbort = null;
        activeFinish = null;
      }
    }
  },

  async speak(text: string, onPlaying?: () => void): Promise<void> {
    if (!text.trim()) return;
    this.stop();
    const controller = new AbortController();
    activeAbort = controller;
    try {
      await localTts.speak(text, controller.signal, onPlaying);
    } catch (err) {
      if (controller.signal.aborted) return;
      await fallbackTts.speak(text, controller.signal, onPlaying);
    } finally {
      if (activeAbort === controller) activeAbort = null;
    }
  },
};
