export type SpeechStatus = 'idle' | 'loading' | 'listening' | 'live' | 'processing' | 'speaking';

export interface SttListenControls {
  onStart: (finish: () => void) => void;
  onFinish: () => void;
  onSpeech?: () => void;
  onPartial?: (text: string) => void;
}

export interface SttProvider {
  readonly name: string;
  listen(signal: AbortSignal, controls: SttListenControls): Promise<string>;
}

export interface TtsProvider {
  readonly name: string;
  speak(text: string, signal: AbortSignal, onPlaying?: () => void): Promise<void>;
  warm?(): void;
}
