// On-device Hebrew transcription (Ozen-v1, Apache-2.0) with transformers.js. Runs in a worker so the app stays responsive.
import { pipeline, env } from './vendor/ondevice/transformers.min.js';
import { joinSeam, collapseRepeats } from './ondevice.mjs';

const MODEL = 'itayinbar/Ozen-v1';
env.allowLocalModels = false;
env.useBrowserCache = true;
env.backends.onnx.wasm.wasmPaths = {
  mjs: new URL('./vendor/ondevice/ort-wasm-simd-threaded.asyncify.mjs', import.meta.url).href,
  wasm: new URL('./vendor/ondevice/ort-wasm-simd-threaded.asyncify.wasm', import.meta.url).href,
};
env.backends.onnx.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;

let pipe = null, loading = null, device = '';
// Ozen has its own 8,192-token Hebrew vocabulary and no Whisper special tokens. transformers.js would append
// Whisper's "no timestamps" token (id 8191), which here is an ordinary word piece and ruins the output.
function fix(p) { p.model.generation_config.no_timestamps_token_id = null; return p; }
async function load(progress) {
  if (pipe) return pipe;
  if (loading) return loading;
  const files = new Map();
  const cb = p => {
    if (p.status === 'progress' && p.total) { files.set(p.file, [p.loaded, p.total]); let a = 0, b = 0; for (const [l, t] of files.values()) { a += l; b += t; } progress?.(a, b); }
  };
  const opts = { dtype: { encoder_model: 'fp16', decoder_model_merged: 'fp32' }, progress_callback: cb };
  loading = (async () => {
    if (self.navigator?.gpu) {
      try { pipe = await pipeline('automatic-speech-recognition', MODEL, { ...opts, device: 'webgpu' }); device = 'webgpu'; return fix(pipe); } catch {}
    }
    pipe = await pipeline('automatic-speech-recognition', MODEL, { ...opts, device: 'wasm' }); device = 'wasm';
    return fix(pipe);
  })();
  try { return await loading; } finally { loading = null; }
}

async function run(audio, onPart) {
  const p = await load();
  const SR = 16000, WIN = 30 * SR, STEP = 29 * SR;
  let text = '';
  for (let start = 0; start < audio.length; start += STEP) {
    const chunk = audio.subarray(start, Math.min(audio.length, start + WIN));
    if (chunk.length < SR * 0.6) break;
    let rms = 0; for (let i = 0; i < chunk.length; i += 8) rms += chunk[i] * chunk[i];
    if (Math.sqrt(rms / (chunk.length / 8)) < 0.004) continue; // silence: skip, so the model does not invent words
    const out = await p(chunk, { max_new_tokens: 220 });
    const t = collapseRepeats(String(out?.text || '').trim());
    if (t) text = text ? joinSeam(text, t) : t;
    onPart?.(Math.min(1, (start + chunk.length) / audio.length));
    if (start + WIN >= audio.length) break;
  }
  return text;
}

self.onmessage = async e => {
  const { id, type } = e.data || {};
  try {
    if (type === 'load') { await load((a, b) => self.postMessage({ id, type: 'progress', loaded: a, total: b })); self.postMessage({ id, type: 'done', device }); }
    else if (type === 'run') { const text = await run(e.data.audio, r => self.postMessage({ id, type: 'part', ratio: r })); self.postMessage({ id, type: 'done', text, device }); }
  } catch (err) { self.postMessage({ id, type: 'error', message: String(err?.message || err) }); }
};
