import { SPEECH_CONFIG } from '../speech.config';
import type { TtsProvider } from '../types';

type SpeechEvent =
  | { id: number; type: 'chunk'; samples: Float32Array<ArrayBuffer>; rate: number }
  | { id: number; type: 'done' | 'error'; message?: string };

const PREBUFFER_SECONDS = 1.2;

export function concatFloat32Chunks(chunks: Float32Array[]): Float32Array<ArrayBuffer> {
  const total = chunks.reduce((sum, c) => sum + c.length, 0);
  const merged = new Float32Array(new ArrayBuffer(total * 4));
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

export class LocalTtsAdapter implements TtsProvider {
  readonly name = 'gapiring-local';
  private worker: Worker | null = null;
  private context: AudioContext | null = null;
  private nextId = 0;
  private unavailable = false;

  private getWorker(): Worker {
    if (this.unavailable || typeof Worker === 'undefined') {
      throw new Error('Lokal TTS ishga tushmadi');
    }
    if (!this.worker) {
      this.worker = new Worker(SPEECH_CONFIG.tts.workerUrl);
      this.worker.addEventListener('error', () => {
        this.unavailable = true;
        this.worker?.terminate();
        this.worker = null;
      });
    }
    return this.worker;
  }

  warm(): void {
    try {
      this.getWorker().postMessage({ type: 'warm' });
    } catch {
      // Ignore warm-up errors; fallback handles playback.
    }
  }

  suspend(): void {
    if (this.context && this.context.state === 'running') {
      void this.context.suspend();
    }
  }

  speak(text: string, signal: AbortSignal, onPlaying?: () => void): Promise<void> {
    signal.throwIfAborted();
    const worker = this.getWorker();
    this.context ??= new AudioContext();
    const context = this.context;
    if (context.state === 'suspended') {
      void context.resume();
    }

    const id = ++this.nextId;
    return new Promise<void>((resolve, reject) => {
      const listeners = new AbortController();
      const options = { signal: listeners.signal };
      const playing = new Set<AudioBufferSourceNode>();
      const pendingChunks: Float32Array[] = [];
      let pendingSamples = 0;
      let pendingRate = 24_000;
      let started = false;
      let playhead = 0;
      let done = false;
      let timeout = setTimeout(failed, 90_000);

      function cleanup() {
        listeners.abort();
        clearTimeout(timeout);
        for (const source of playing) {
          source.onended = null;
          source.stop();
          source.disconnect();
        }
        playing.clear();
      }

      function failed() {
        cleanup();
        worker.postMessage({ type: 'cancel', id });
        reject(signal.aborted ? signal.reason : new Error('Lokal TTS javob bermadi'));
      }

      function finishIfDrained() {
        if (!done || playing.size > 0) return;
        cleanup();
        resolve();
      }

      function flushPending() {
        if (!pendingSamples) return;
        const merged = concatFloat32Chunks(pendingChunks);
        pendingChunks.length = 0;
        pendingSamples = 0;

        const buffer = context.createBuffer(1, merged.length, pendingRate);
        buffer.copyToChannel(merged, 0);
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.connect(context.destination);
        source.onended = () => {
          source.disconnect();
          playing.delete(source);
          finishIfDrained();
        };
        const start = Math.max(playhead, context.currentTime + 0.05);
        source.start(start);
        playing.add(source);
        if (!started) {
          started = true;
          onPlaying?.();
        }
        playhead = start + buffer.duration;
      }

      signal.addEventListener('abort', failed, options);
      worker.addEventListener('error', failed, options);
      worker.addEventListener(
        'message',
        ({ data }: MessageEvent<SpeechEvent>) => {
          if (data.id !== id) return;
          if (data.type === 'error') {
            failed();
            return;
          }
          clearTimeout(timeout);
          timeout = setTimeout(failed, 25_000);
          if (data.type === 'chunk') {
            if (data.samples.length) {
              pendingChunks.push(data.samples);
              pendingSamples += data.samples.length;
              pendingRate = data.rate;
            }
            if (started || pendingSamples >= pendingRate * PREBUFFER_SECONDS) {
              flushPending();
            }
          } else {
            flushPending();
            if (!playhead) {
              failed();
            } else {
              done = true;
              clearTimeout(timeout);
              timeout = setTimeout(
                failed,
                (Math.max(0, playhead - context.currentTime) + 10) * 1000
              );
              finishIfDrained();
            }
          }
        },
        options
      );

      worker.postMessage({ type: 'speak', id, text });
    });
  }
}
