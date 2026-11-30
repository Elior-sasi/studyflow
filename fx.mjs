// Small sounds, haptics and ambient noise, all generated on the device (no audio files).
// Everything is off when the "sounds and vibration" setting is off.
let ctx = null, enabled = true, ambient = null;
export function setFx(on) { enabled = Boolean(on); if (!enabled) stopAmbient(); }
function ac() {
  if (!ctx) { const C = globalThis.AudioContext || globalThis.webkitAudioContext; if (!C) return null; ctx = new C(); }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}
function tone(freq, at, dur, type = 'sine', gain = 0.12) {
  const c = ac(); if (!c) return;
  const o = c.createOscillator(), g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, c.currentTime + at);
  g.gain.exponentialRampToValueAtTime(gain, c.currentTime + at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + at + dur);
  o.connect(g).connect(c.destination);
  o.start(c.currentTime + at); o.stop(c.currentTime + at + dur + 0.05);
}
const buzz = ms => { try { navigator.vibrate?.(ms); } catch {} };
export const fx = {
  correct() { if (!enabled) return; tone(660, 0, 0.14); tone(990, 0.1, 0.22); buzz(25); },
  wrong() { if (!enabled) return; tone(220, 0, 0.22, 'triangle', 0.09); buzz([40, 60, 40]); },
  flip() { if (!enabled) return; tone(520, 0, 0.08, 'triangle', 0.06); },
  done() { if (!enabled) return; [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.25)); buzz([30, 50, 30, 50, 60]); },
};

/** Ambient sound for focus mode: 'rain' (filtered noise), 'white', 'brown'. */
export function startAmbient(kind, volume = 0.35) {
  stopAmbient();
  const c = ac(); if (!c || !kind || kind === 'none') return false;
  const len = c.sampleRate * 4, buf = c.createBuffer(1, len, c.sampleRate), d = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) {
    const w = Math.random() * 2 - 1;
    if (kind === 'brown') { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w;
  }
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  const g = c.createGain(); g.gain.value = volume;
  let node = src;
  if (kind === 'rain') {
    const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 400;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
    node.connect(hp); hp.connect(lp); node = lp; g.gain.value = volume * 0.8;
  }
  node.connect(g).connect(c.destination);
  src.start();
  ambient = { src, g, kind };
  return true;
}
export function setAmbientVolume(v) { if (ambient) ambient.g.gain.value = ambient.kind === 'rain' ? v * 0.8 : v; }
export function stopAmbient() { if (ambient) { try { ambient.src.stop(); } catch {} ambient = null; } }
export const ambientKind = () => ambient?.kind || '';
