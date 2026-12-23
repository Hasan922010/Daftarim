import {
  computeRms,
  createNoiseGateState,
  evaluateDynamicThreshold,
  float32ToPcm16Base64,
  pcm16Base64ToFloat32,
} from '../live/pcm-codec';

const workerScope = self as unknown as {
  onmessage: ((ev: MessageEvent<{ type: string; samples?: Float32Array; base64?: string }>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};

let gateState = createNoiseGateState();

workerScope.onmessage = ({ data }) => {
  if (data.type === 'reset') {
    gateState = createNoiseGateState();
    return;
  }

  if (data.type === 'encode_mic' && data.samples) {
    const rms = computeRms(data.samples);
    const { active, threshold } = evaluateDynamicThreshold(gateState, rms);
    // Stream all frames (including silence) so Gemini server-side VAD detects end-of-turn.
    const base64 = float32ToPcm16Base64(data.samples);
    workerScope.postMessage({ type: 'mic_chunk', active, base64, rms, threshold });
    return;
  }

  if (data.type === 'decode_tts' && data.base64) {
    const samples = pcm16Base64ToFloat32(data.base64);
    workerScope.postMessage({ type: 'tts_pcm', samples }, [samples.buffer]);
  }
};
