export interface NoiseGateState {
  noiseFloor: number;
  samplesSeen: number;
  hangoverRemaining: number;
}

export function createNoiseGateState(): NoiseGateState {
  return { noiseFloor: 0.008, samplesSeen: 0, hangoverRemaining: 0 };
}

export function computeRms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

/**
 * Calibrates noise floor from quiet frames and triggers voice activity with hangover.
 */
export function evaluateDynamicThreshold(
  state: NoiseGateState,
  rms: number,
  frameMs = 40
): { active: boolean; threshold: number; rms: number } {
  const threshold = Math.max(0.012, Math.min(0.15, state.noiseFloor * 2.4));
  const isInitialCalibration = state.samplesSeen < 10;

  if (isInitialCalibration || rms < threshold * 0.9) {
    const alpha = isInitialCalibration ? 0.25 : 0.05;
    state.noiseFloor = Math.min(0.03, Math.max(0.003, state.noiseFloor * (1 - alpha) + rms * alpha));
  }
  state.samplesSeen += 1;

  if (rms >= threshold) {
    state.hangoverRemaining = 400;
    return { active: true, threshold, rms };
  }

  if (state.hangoverRemaining > 0) {
    state.hangoverRemaining = Math.max(0, state.hangoverRemaining - frameMs);
    return { active: state.hangoverRemaining > 0, threshold, rms };
  }

  return { active: false, threshold, rms };
}

export function float32ToPcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

export function pcm16Base64ToFloat32(base64: string): Float32Array<ArrayBuffer> {
  const bin = atob(base64);
  const len = Math.floor(bin.length / 2);
  const bytes = new Uint8Array(len * 2);
  for (let i = 0; i < bytes.length; i += 1) bytes[i] = bin.charCodeAt(i);
  const view = new DataView(bytes.buffer);
  const out = new Float32Array(new ArrayBuffer(len * 4));
  for (let i = 0; i < len; i += 1) {
    out[i] = view.getInt16(i * 2, true) / 0x8000;
  }
  return out;
}
