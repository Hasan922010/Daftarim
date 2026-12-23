/* global importScripts */

const base = new URL('tts/', self.location.href);
let runtime;
let latestJob;
let generation = Promise.resolve();

function concatSamples(chunks, totalSamples) {
  const merged = new Float32Array(totalSamples);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.length;
  }
  return merged;
}

function loadRuntime() {
  runtime ??= (async () => {
    importScripts(new URL('ort/ort.wasm.min.js', base).href);
    globalThis.ort.env.wasm.wasmPaths = new URL('ort/', base).href;
    const [{ PocketTTS }, { normalizeTtsText }] = await Promise.all([
      import(new URL('pocket_tts.js', base).href),
      import(new URL('tts-text.mjs', base).href),
    ]);
    const model = await new PocketTTS().load(base.href);
    return { model, normalizeTtsText };
  })().catch((error) => {
    runtime = undefined;
    throw error;
  });
  return runtime;
}

self.onmessage = ({ data }) => {
  if (data.type === 'warm') {
    void loadRuntime().catch(() => {});
    return;
  }
  if (data.type === 'cancel') {
    if (latestJob === data.id) latestJob = undefined;
    return;
  }
  if (data.type !== 'speak') return;

  const { id, text } = data;
  latestJob = id;
  const canceled = () => latestJob !== id;
  generation = generation.then(async () => {
    if (canceled()) return;
    try {
      const { model, normalizeTtsText } = await loadRuntime();
      if (canceled()) return;

      const rate = model.meta.sample_rate;
      // Merge small PCM frames on the worker thread so the UI thread receives fewer transfers.
      const minBatchSamples = Math.round(rate * 1.2);
      const batch = [];
      let batchSamples = 0;

      const flush = () => {
        if (!batchSamples || canceled()) return;
        const merged = concatSamples(batch, batchSamples);
        batch.length = 0;
        batchSamples = 0;
        self.postMessage({ id, type: 'chunk', samples: merged, rate }, [merged.buffer]);
      };

      await model.say(
        normalizeTtsText(text),
        (samples) => {
          if (canceled() || !samples.length) return;
          batch.push(samples);
          batchSamples += samples.length;
          if (batchSamples >= minBatchSamples) flush();
        },
        { chunkFrames: 6, shouldStop: canceled }
      );
      flush();
      if (!canceled()) self.postMessage({ id, type: 'done' });
    } catch (error) {
      if (!canceled()) self.postMessage({ id, type: 'error', message: error.message });
    }
  });
};
