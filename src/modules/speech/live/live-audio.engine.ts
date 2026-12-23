import { SPEECH_CONFIG } from '../speech.config';

interface WorkerReply {
  type: 'mic_chunk' | 'tts_pcm';
  active?: boolean;
  base64?: string;
  rms?: number;
  samples?: Float32Array<ArrayBuffer>;
}

export class LiveAudioEngine {
  private worker: Worker | null = null;
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private workletNode: AudioWorkletNode | null = null;
  private analyser: AnalyserNode | null = null;
  private playingSources = new Set<AudioBufferSourceNode>();
  private nextPlayTime = 0;
  private destroyed = false;

  getAnalyser(): AnalyserNode | null {
    return this.analyser;
  }

  async start(handlers: {
    onMicChunk: (pcm16Base64: string) => void;
    onVoiceActivity?: (active: boolean, rms: number) => void;
    onPlayStateChange?: (playing: boolean) => void;
  }): Promise<void> {
    if (typeof Worker === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      throw new Error('Mikrofon yoki Web Audio ishlamaydi');
    }

    this.destroyed = false;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    if (this.destroyed) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }

    this.stream = stream;
    const ctx = new AudioContext();
    this.context = ctx;
    if (ctx.state === 'suspended') await ctx.resume();

    try {
      await ctx.audioWorklet.addModule(SPEECH_CONFIG.stt.microphoneWorkletUrl);
    } catch (err) {
      this.destroy();
      throw err;
    }
    if (this.destroyed) {
      this.destroy();
      return;
    }

    const worker = new Worker(new URL('../workers/speech.worker.ts', import.meta.url), {
      type: 'module',
    });
    this.worker = worker;
    worker.postMessage({ type: 'reset' });

    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 128;
    const workletNode = new AudioWorkletNode(ctx, 'speech-input', { numberOfOutputs: 0 });
    this.source = source;
    this.analyser = analyser;
    this.workletNode = workletNode;

    worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (this.destroyed) return;
      if (data.type === 'mic_chunk') {
        handlers.onVoiceActivity?.(Boolean(data.active), data.rms ?? 0);
        if (data.base64) handlers.onMicChunk(data.base64);
      } else if (data.type === 'tts_pcm' && data.samples && data.samples.length > 0) {
        this.schedulePcm24k(data.samples, handlers.onPlayStateChange);
      }
    };

    workletNode.port.onmessage = ({ data }: MessageEvent<Float32Array<ArrayBuffer> | null>) => {
      if (!this.destroyed && data) {
        worker.postMessage({ type: 'encode_mic', samples: data }, [data.buffer]);
      }
    };

    source.connect(analyser);
    source.connect(workletNode);
  }

  private schedulePcm24k(
    samples: Float32Array<ArrayBuffer>,
    onPlayStateChange?: (playing: boolean) => void
  ): void {
    const ctx = this.context;
    if (!ctx || this.destroyed) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const buffer = ctx.createBuffer(1, samples.length, 24_000);
    buffer.copyToChannel(samples, 0);
    const node = ctx.createBufferSource();
    node.buffer = buffer;
    node.connect(ctx.destination);

    const wasEmpty = this.playingSources.size === 0;
    const lead = wasEmpty ? 0.1 : 0.01;
    const startAt = Math.max(ctx.currentTime + lead, this.nextPlayTime);
    this.playingSources.add(node);
    if (wasEmpty) onPlayStateChange?.(true);

    node.onended = () => {
      node.disconnect();
      this.playingSources.delete(node);
      if (this.playingSources.size === 0) onPlayStateChange?.(false);
    };

    node.start(startAt);
    this.nextPlayTime = startAt + buffer.duration;
  }

  enqueuePcm24k(base64: string): void {
    if (!this.destroyed && this.worker && base64) {
      this.worker.postMessage({ type: 'decode_tts', base64 });
    }
  }

  interrupt(): void {
    for (const node of this.playingSources) {
      node.onended = null;
      try {
        node.stop();
      } catch {
        // Ignore already stopped sources.
      }
      node.disconnect();
    }
    this.playingSources.clear();
    this.nextPlayTime = 0;
  }

  destroy(): void {
    this.destroyed = true;
    this.interrupt();
    this.worker?.terminate();
    this.worker = null;
    try {
      this.workletNode?.port.close();
      this.workletNode?.disconnect();
    } catch {
      // Ignore disconnect errors during teardown.
    }
    this.workletNode = null;
    this.analyser?.disconnect();
    this.analyser = null;
    this.source?.disconnect();
    this.source = null;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    void this.context?.close();
    this.context = null;
  }
}
