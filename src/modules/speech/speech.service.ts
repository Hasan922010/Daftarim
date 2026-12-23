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

export const speechService = {
  warmUp(): void {
    localTts.warm();
  },

  stop(): void {
    activeAbort?.abort();
    activeAbort = null;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
  },

  async listen(controls: SttListenControls): Promise<string> {
    this.stop();
    const controller = new AbortController();
    activeAbort = controller;

    try {
      return await localStt.listen(controller.signal, controls);
    } catch (err) {
      if (controller.signal.aborted) throw err;
      return await fallbackStt.listen(controller.signal, controls);
    } finally {
      if (activeAbort === controller) activeAbort = null;
    }
  },

  async speak(text: string, onPlaying?: () => void): Promise<void> {
    if (!text.trim()) return;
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
