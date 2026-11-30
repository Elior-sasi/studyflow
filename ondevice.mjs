// On-device transcription client: download the Hebrew model once, then transcribe recordings without internet.
export const MODEL_MB = 165;
const MODEL_CACHE = 'transformers-cache';
const MODEL_FILES = ['onnx/encoder_model_fp16.onnx', 'onnx/decoder_model_merged.onnx', 'tokenizer.json'];
let worker = null, seq = 0;
const pending = new Map();

export function ondeviceSupport() {
  return typeof Worker !== 'undefined' && typeof WebAssembly !== 'undefined' && 'caches' in globalThis && Boolean(globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext);
}
function w() {
  if (worker) return worker;
  worker = new Worker(new URL('./ondevice-worker.mjs', import.meta.url), { type: 'module' });
  worker.onmessage = e => {
    const m = e.data, p = pending.get(m.id);
    if (!p) return;
    if (m.type === 'progress') p.onProgress?.(m.loaded, m.total);
    else if (m.type === 'part') p.onPart?.(m.ratio);
    else { pending.delete(m.id); m.type === 'error' ? p.reject(Error(m.message)) : p.resolve(m); }
  };
  worker.onerror = e => { for (const p of pending.values()) p.reject(Error(e.message || 'worker')); pending.clear(); worker = null; };
  return worker;
}
function call(msg, hooks = {}, transfer = []) {
  return new Promise((resolve, reject) => { const id = ++seq; pending.set(id, { resolve, reject, ...hooks }); w().postMessage({ ...msg, id }, transfer); });
}

/** 'ready' when every model file is in the browser cache, otherwise 'missing'. */
export async function modelState() {
  try {
    const c = await caches.open(MODEL_CACHE), keys = (await c.keys()).map(r => r.url);
    return MODEL_FILES.every(f => keys.some(k => k.includes('Ozen-v1') && k.endsWith(f))) ? 'ready' : 'missing';
  } catch { return 'missing'; }
}
export async function downloadModel(onProgress) {
  try { await navigator.storage?.persist?.(); } catch {}
  return call({ type: 'load' }, { onProgress });
}
export async function removeModel() {
  worker?.terminate(); worker = null;
  await caches.delete(MODEL_CACHE);
  await caches.delete('ondevice-runtime');
}

/** Decode any recorded blob to 16 kHz mono samples. */
export async function decode16k(blob) {
  const buf = await blob.arrayBuffer();
  const AC = globalThis.AudioContext || globalThis.webkitAudioContext;
  const ctx = new AC();
  let audio;
  try { audio = await ctx.decodeAudioData(buf); } finally { ctx.close?.(); }
  const OAC = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const off = new OAC(1, Math.max(1, Math.ceil(audio.duration * 16000)), 16000);
  const src = off.createBufferSource(); src.buffer = audio; src.connect(off.destination); src.start();
  return (await off.startRendering()).getChannelData(0);
}
export async function transcribeLocal(blob, onPart) {
  const samples = await decode16k(blob);
  const copy = new Float32Array(samples);
  const r = await call({ type: 'run', audio: copy }, { onPart }, [copy.buffer]);
  return r.text || '';
}

// Join two windows that overlap by about a second: drop the repeated words at the seam.
export function joinSeam(a, b) {
  const x = a.split(/\s+/).filter(Boolean), y = b.split(/\s+/).filter(Boolean);
  const norm = w => w.replace(/[.,!?;:"״׳'()-]/g, '');
  for (let k = Math.min(8, x.length, y.length); k > 0; k--) {
    let same = true;
    for (let i = 0; i < k; i++) if (norm(x[x.length - k + i]) !== norm(y[i])) { same = false; break; }
    if (same) return [...x, ...y.slice(k)].join(' ');
  }
  return [...x, ...y].join(' ');
}


/** A model can get stuck repeating one word; keep at most 3 repeats of the same word or 2-word phrase in a row. */
export function collapseRepeats(text) {
  const w = text.split(/\s+/).filter(Boolean), out = [];
  for (const x of w) {
    const n = out.length;
    if (n >= 3 && out[n - 1] === x && out[n - 2] === x && out[n - 3] === x) continue;
    if (n >= 6 && x === out[n - 2] && out[n - 1] === out[n - 3] && out[n - 2] === out[n - 4] && out[n - 3] === out[n - 5] && out[n - 4] === out[n - 6]) continue;
    out.push(x);
  }
  return out.join(' ');
}
