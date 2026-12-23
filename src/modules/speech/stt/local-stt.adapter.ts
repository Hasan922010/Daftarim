import { SPEECH_CONFIG } from '../speech.config';
import type { SttListenControls, SttProvider } from '../types';

type Word = { text: string; join?: boolean };
type RecognitionEvent =
  | { type: 'commit' | 'replace'; words: Word[] }
  | { type: 'partial'; open: Word[]; tail: Word[] };
type WorkerMessage =
  | { type: 'ready' | 'done' }
  | { type: 'events'; events: RecognitionEvent[] }
  | { type: 'error'; message: string };

function appendWords(text: string, words: Word[]): string {
  let out = text;
  for (const word of words) {
    if (out && !word.join && !word.text.startsWith('\n') && !out.endsWith('\n')) {
      out += ' ';
    }
    out += word.text;
  }
  return out;
}

export class LocalSttAdapter implements SttProvider {
  readonly name = 'tinyasr-local';
  private worker: Worker | null = null;
  private readyPromise: Promise<void> | null = null;

  private ensureWorker(): Promise<void> {
    if (this.readyPromise) return this.readyPromise;
    const worker = new Worker(SPEECH_CONFIG.stt.recognizerWorkerUrl);
    this.worker = worker;

    this.readyPromise = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.reset();
        reject(new Error('TinyASR modeli yuklanmadi'));
      }, 90_000);

      const onMessage = ({ data }: MessageEvent<WorkerMessage>) => {
        if (data.type === 'ready') {
          clearTimeout(timer);
          worker.removeEventListener('message', onMessage);
          resolve();
        } else if (data.type === 'error') {
          clearTimeout(timer);
          this.reset();
          reject(new Error(data.message || 'TinyASR xatoligi'));
        }
      };

      worker.addEventListener('message', onMessage);
      worker.addEventListener('error', () => {
        clearTimeout(timer);
        this.reset();
        reject(new Error('TinyASR worker ishlamadi'));
      }, { once: true });
    });

    return this.readyPromise;
  }

  reset(): void {
    this.worker?.terminate();
    this.worker = null;
    this.readyPromise = null;
  }

  async listen(signal: AbortSignal, controls: SttListenControls): Promise<string> {
    if (typeof Worker === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Mikrofon yoki Web Worker mavjud emas');
    }
    await this.ensureWorker();
    signal.throwIfAborted();

    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    let context: AudioContext | undefined;
    try {
      try {
        context = new AudioContext({ sampleRate: 16_000 });
      } catch {
        context = new AudioContext();
      }
      await context.audioWorklet.addModule(SPEECH_CONFIG.stt.microphoneWorkletUrl);
    } catch (err) {
      stream.getTracks().forEach((t) => t.stop());
      void context?.close();
      throw err;
    }

    const worker = this.worker!;
    const source = context.createMediaStreamSource(stream);
    const input = new AudioWorkletNode(context, 'speech-input', { numberOfOutputs: 0 });
    const tracks = stream.getAudioTracks();

    return new Promise<string>((resolve, reject) => {
      const listeners = new AbortController();
      const options = { signal: listeners.signal };
      let transcript = '';
      let finishing = false;
      let speechDetected = false;
      let finishTimeout: ReturnType<typeof setTimeout> | undefined;
      const turnTimeout = setTimeout(finish, 30_000);

      const cleanup = () => {
        clearTimeout(turnTimeout);
        clearTimeout(finishTimeout);
        listeners.abort();
        source.disconnect();
        input.port.close();
        input.disconnect();
        tracks.forEach((t) => t.stop());
        void context.close();
      };

      const fail = (err: unknown) => {
        cleanup();
        reject(err);
      };

      function finish() {
        if (finishing) return;
        finishing = true;
        controls.onFinish();
        input.port.postMessage('finish');
        finishTimeout = setTimeout(() => fail(new Error('Ovoz yakunlanmadi')), 10_000);
      }

      signal.addEventListener('abort', () => {
        worker.postMessage({ type: 'cancel' });
        fail(signal.reason);
      }, options);

      worker.addEventListener('message', ({ data }: MessageEvent<WorkerMessage>) => {
        if (data.type === 'events') {
          for (const ev of data.events) {
            const words = ev.type === 'partial' ? [...ev.open, ...ev.tail] : ev.words;
            if (!speechDetected && words.some((w) => /[\p{L}\p{N}]/u.test(w.text))) {
              speechDetected = true;
              controls.onSpeech?.();
            }
            if (ev.type === 'commit') {
              transcript = appendWords(transcript, ev.words);
              controls.onPartial?.(transcript.trim());
            } else if (ev.type === 'replace') {
              transcript = appendWords('', ev.words);
              controls.onPartial?.(transcript.trim());
            } else if (ev.type === 'partial') {
              const live = appendWords(transcript, words).trim();
              if (live) controls.onPartial?.(live);
            }
          }
        } else if (data.type === 'done') {
          cleanup();
          resolve(transcript.trim());
        } else if (data.type === 'error') {
          fail(new Error(data.message || 'Ovozni tanib bolmadi'));
        }
      }, options);

      input.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer> | null>) => {
        if (data) worker.postMessage({ type: 'audio', samples: data }, [data.buffer]);
        else worker.postMessage({ type: 'stop' });
      };

      worker.postMessage({ type: 'start', language: SPEECH_CONFIG.language });
      source.connect(input);
      controls.onStart(finish);
    });
  }
}
