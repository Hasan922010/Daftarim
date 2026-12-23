import { SPEECH_CONFIG } from '../speech.config';
import type { SttListenControls, SttProvider } from '../types';

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getRecognitionCtor(): SpeechRecognitionCtor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export class WebSpeechSttFallback implements SttProvider {
  readonly name = 'webspeech-fallback';

  listen(signal: AbortSignal, controls: SttListenControls): Promise<string> {
    const Ctor = getRecognitionCtor();
    if (!Ctor) {
      return Promise.reject(new Error("Brauzer ovozli kiritishni qo'llamaydi"));
    }

    return new Promise<string>((resolve, reject) => {
      const rec = new Ctor();
      rec.lang = SPEECH_CONFIG.fallbackLanguage;
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      let transcript = '';
      let settled = false;

      const finish = () => {
        controls.onFinish();
        rec.stop();
      };

      signal.addEventListener(
        'abort',
        () => {
          if (!settled) {
            settled = true;
            rec.abort();
            reject(signal.reason);
          }
        },
        { once: true }
      );

      rec.onresult = (ev) => {
        controls.onSpeech?.();
        const chunks: string[] = [];
        for (let i = 0; i < ev.results.length; i++) {
          chunks.push(ev.results[i][0]?.transcript ?? '');
        }
        transcript = chunks.join(' ').trim();
      };

      rec.onerror = (ev) => {
        if (!settled) {
          settled = true;
          const msg =
            ev.error === 'not-allowed' || ev.error === 'service-not-allowed'
              ? 'Mikrofonga ruxsat berilmadi yoki HTTPS talab qilinadi.'
              : ev.error === 'audio-capture'
                ? 'Mikrofon topilmadi.'
                : `Ovoz xatoligi: ${ev.error}`;
          reject(new Error(msg));
        }
      };

      rec.onend = () => {
        if (!settled) {
          settled = true;
          resolve(transcript);
        }
      };

      rec.start();
      controls.onStart(finish);
    });
  }
}
