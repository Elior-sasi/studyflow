// Lecture recorder: records the microphone in independent segments (each one a complete audio file),
// so every segment can be sent for transcription on its own while recording continues.
// Audio is kept in memory only until it is transcribed.

export function recorderSupport() {
  return Boolean(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
}

function pickType() {
  for (const t of ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus']) {
    try { if (MediaRecorder.isTypeSupported(t)) return t; } catch {}
  }
  return '';
}

/**
 * start({ segmentMs, onSegment(blob, index), onStop(reason) }) → controller { stop(), elapsed() }.
 * reason: 'user' | 'interrupted' (the system took the microphone, the app went to the background, or a call came in).
 */
export async function startRecording({ segmentMs = 4 * 60_000, onSegment, onStop }) {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  const type = pickType();
  const started = Date.now();
  let rec = null, index = 0, stopping = false, timer = null, lock = null, done = false;

  const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
  const onVisible = () => { if (document.visibilityState === 'visible' && !done) wake(); };
  document.addEventListener('visibilitychange', onVisible);
  wake();

  const finish = reason => {
    if (done) return;
    done = true;
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', onVisible);
    try { lock?.release(); } catch {}
    for (const t of stream.getTracks()) t.stop();
    onStop?.(reason);
  };

  const next = () => {
    const chunks = [];
    const r = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32_000 });
    rec = r;
    r.ondataavailable = e => { if (e.data?.size) chunks.push(e.data); };
    r.onstop = () => {
      const blob = new Blob(chunks, { type: (r.mimeType || type || 'audio/webm').split(';')[0] });
      if (blob.size > 1000) onSegment?.(blob, index++);
      if (stopping) finish(stopping);
      else if (stream.active && stream.getAudioTracks().some(t => t.readyState === 'live')) next();
      else finish('interrupted');
    };
    r.onerror = () => { stopping ||= 'interrupted'; try { r.stop(); } catch { finish('interrupted'); } };
    r.start(1000);
    timer = setTimeout(() => { if (r.state === 'recording') r.stop(); }, segmentMs);
  };
  for (const t of stream.getAudioTracks()) t.addEventListener('ended', () => { if (!stopping) { stopping = 'interrupted'; try { rec?.state !== 'inactive' ? rec.stop() : finish('interrupted'); } catch { finish('interrupted'); } } });
  next();

  return {
    stop() {
      if (done || stopping) return;
      stopping = 'user';
      clearTimeout(timer);
      try { rec?.state !== 'inactive' ? rec.stop() : finish('user'); } catch { finish('user'); }
    },
    elapsed: () => Date.now() - started,
  };
}

/** Group transcribed segments into lesson cards of about `perCard` segments, with minute ranges as headings. */
export function transcriptMarkdown(segments, segmentMin = 4, perCard = 2) {
  const out = [];
  for (let i = 0; i < segments.length; i += perCard) {
    const part = segments.slice(i, i + perCard);
    const text = part.map(s => s.text || '').filter(Boolean).join(' ').trim();
    if (!text) continue;
    out.push(`# דקות ${i * segmentMin}-${(i + part.length) * segmentMin}`, text, '');
  }
  return out.join('\n').trim();
}

// ---------- Live transcription with the phone's built-in speech recognition ----------
export function liveSupport() {
  return Boolean(globalThis.window && (window.SpeechRecognition || window.webkitSpeechRecognition));
}
/**
 * Keeps the built-in recognizer running (it stops after silences, so it is restarted) and reports final phrases
 * with the time since start. No audio is kept. stop() ends it; onStop(reason) reason: 'user' | 'denied' | 'error'.
 */
export function startLive({ onFinal, onInterim, onStop }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const started = Date.now();
  let rec = null, on = true, lock = null, fails = 0;
  const wake = async () => { try { lock = await navigator.wakeLock?.request('screen'); } catch {} };
  const onVisible = () => { if (document.visibilityState === 'visible' && on) wake(); };
  document.addEventListener('visibilitychange', onVisible);
  wake();
  const finish = reason => {
    if (!on) return;
    on = false;
    document.removeEventListener('visibilitychange', onVisible);
    try { lock?.release(); } catch {}
    try { rec?.stop(); } catch {}
    onStop?.(reason);
  };
  const run = () => {
    rec = new SR();
    rec.lang = 'he-IL'; rec.continuous = true; rec.interimResults = true;
    rec.onresult = e => {
      fails = 0;
      let interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i], t = (r[0]?.transcript || '').trim();
        if (!t) continue;
        if (r.isFinal) onFinal?.(t, Date.now() - started); else interim += ' ' + t;
      }
      onInterim?.(interim.trim());
    };
    rec.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') finish('denied');
      else if (e.error !== 'no-speech' && e.error !== 'aborted' && ++fails > 4) finish('error');
    };
    rec.onend = () => { if (on) setTimeout(() => { if (on) { try { run(); } catch { finish('error'); } } }, 150); };
    rec.start();
  };
  try { run(); } catch { finish('error'); }
  return { stop: () => finish('user'), elapsed: () => Date.now() - started };
}
