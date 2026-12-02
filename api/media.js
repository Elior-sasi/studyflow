import { originOk, withCors, lumiAccount, sharedQuota, defaultStore } from './_lib/core.js';
const USER_KEY = /^gsk_[A-Za-z0-9]{20,80}$/;
// Lecture transcription (speech to text) and text recognition from images (OCR).
// POST /api/media?op=transcribe  raw audio body (audio/*), header x-lumi-code. ivrit.ai Hebrew Whisper on RunPod
//                                (RUNPOD_API_KEY + RUNPOD_ENDPOINT_ID) when set, Groq Whisper (GROQ_API_KEY) otherwise or as fallback.
// POST /api/media?op=ocr         JSON { code, image: "data:image/jpeg;base64,..." }. Groq vision, then Gemini (OCR_PROVIDER=gemini swaps).
// Keys stay on the server. Audio and images are forwarded once and never stored.
import { createHash, timingSafeEqual } from 'node:crypto';

const AUDIO_MAX = 4_000_000, IMAGE_MAX = 3_200_000;
const WINDOW_MS = 10 * 60_000, LIMIT = { transcribe: 120, ocr: 120 };
const hits = new Map();
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
function sameSecret(a, b) {
  return timingSafeEqual(createHash('sha256').update(String(a)).digest(), createHash('sha256').update(String(b)).digest());
}
function limited(key, max, now) {
  const list = (hits.get(key) || []).filter(t => now - t < WINDOW_MS);
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}
const clean = s => String(s || '').replace(/(gsk|sk-or)[-_\w]+|AIza[\w-]+|AQ\.[\w.-]+/g, '[key]').slice(0, 240);
const AUDIO_TYPES = /^audio\/(webm|mp4|m4a|x-m4a|mpeg|mp3|ogg|wav|aac)\b/i;
const EXT = { webm: 'webm', mp4: 'm4a', m4a: 'm4a', 'x-m4a': 'm4a', mpeg: 'mp3', mp3: 'mp3', ogg: 'ogg', wav: 'wav', aac: 'm4a' };

// Whisper invents short phrases over silence or noise ("תודה רבה", "תודה שצפיתם"). Drop segments it marks as
// probably not speech, and drop a whole answer that is only such a stock phrase.
const STOCK = /^(?:תודה(?: רבה)?(?: שצפיתם| על הצפייה| לכם)?|כתוביות(?: ותרגום)?[^.]*|תרגום[^.]*|thank you(?: for watching)?|thanks for watching|you)[.!…\s]*$/i;
export function speechText(d) {
  const segs = Array.isArray(d?.segments) ? d.segments : null;
  const text = segs
    ? segs.filter(x => !(x.no_speech_prob > 0.6 && x.avg_logprob < -0.5) && !(x.compression_ratio > 2.6)).map(x => String(x.text || '').trim()).filter(Boolean).join(' ')
    : String(d?.text || '');
  const t = text.replace(/\s+/g, ' ').trim();
  return STOCK.test(t) ? '' : t;
}

export const OCR_PROMPT = 'העתק במדויק את כל הטקסט שמופיע בתמונה, בסדר הקריאה הנכון (עברית מימין לשמאל). שמור כותרות בשורות נפרדות שמתחילות ב-"# ", ורשימות עם "- ". נוסחאות כתוב בטקסט רגיל קריא (למשל x^2 + 3). אם יש תרשים או גרף, הוסף בסוף שורה אחת שמתחילה ב-"תיאור תרשים:" ומתארת אותו בקצרה. אל תוסיף הסברים משלך, אל תתרגם ואל תשלים טקסט שלא מופיע. אם אין טקסט בתמונה, החזר רק: אין טקסט';

export function createMediaHandler({ env: serverEnv, fetchImpl, now = () => Date.now(), store = null }) {
  const env = serverEnv;
  const ready = op => Boolean(env.LUMI_ACCESS_CODE && (op === 'transcribe' ? env.GROQ_API_KEY || (env.RUNPOD_API_KEY && env.RUNPOD_ENDPOINT_ID) : env.GEMINI_API_KEY || env.GROQ_API_KEY));
  async function transcribe(request, env) {
    const type = request.headers.get('content-type') || '';
    if (!AUDIO_TYPES.test(type)) return json(415, { error: 'unsupported_media_type' });
    const len = Number(request.headers.get('content-length') || 0);
    if (len > AUDIO_MAX) return json(413, { error: 'too_large' });
    const audio = await request.arrayBuffer();
    if (audio.byteLength > AUDIO_MAX) return json(413, { error: 'too_large' });
    if (audio.byteLength < 1000) return json(400, { error: 'empty_audio' });
    const context = decodeURIComponent(request.headers.get('x-context') || '').slice(0, 200);
    // ivrit.ai's Hebrew Whisper on a RunPod serverless endpoint when configured; Groq Whisper otherwise or as fallback.
    if (env.RUNPOD_API_KEY && env.RUNPOD_ENDPOINT_ID) {
      const r = await ivrit(audio, context, env);
      if (r) return json(200, r);
      if (!env.GROQ_API_KEY) return json(504, { error: 'provider_unreachable' });
    }
    const form = new FormData();
    const sub = type.split(';')[0].split('/')[1].toLowerCase();
    form.append('file', new Blob([audio], { type: type.split(';')[0] }), 'segment.' + (EXT[sub] || 'webm'));
    form.append('model', env.WHISPER_MODEL || 'whisper-large-v3');
    form.append('language', 'he');
    form.append('response_format', 'verbose_json');
    form.append('temperature', '0');
    if (context) form.append('prompt', context);
    const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 50_000);
    try {
      const r = await fetchImpl('https://api.groq.com/openai/v1/audio/transcriptions', { method: 'POST', signal: ctrl.signal, headers: { authorization: 'Bearer ' + env.GROQ_API_KEY }, body: form });
      if (!r.ok) {
        const e = await r.json().catch(() => ({}));
        return json(r.status === 429 ? 429 : 502, { error: r.status === 429 ? 'provider_busy' : 'provider_error', upstream: r.status, detail: clean(e.error?.message) });
      }
      return json(200, { text: speechText(await r.json()), via: 'Groq Whisper' });
    } catch { return json(504, { error: 'provider_unreachable' }); }
    finally { clearTimeout(timer); }
  }
  /** ivrit.ai on RunPod. Returns null when it is not ready in time (cold start) or fails, so Groq can take the segment. */
  async function ivrit(audio, context, env) {
    const started = now(), budget = 38_000;
    const base = `https://api.runpod.ai/v2/${encodeURIComponent(env.RUNPOD_ENDPOINT_ID)}`;
    const headers = { 'content-type': 'application/json', authorization: 'Bearer ' + env.RUNPOD_API_KEY };
    const call = async (url, init) => {
      const ctrl = new AbortController(), t = setTimeout(() => ctrl.abort(), Math.max(3000, budget - (now() - started)));
      try { const r = await fetchImpl(url, { ...init, headers, signal: ctrl.signal }); return r.ok ? await r.json() : null; } catch { return null; } finally { clearTimeout(t); }
    };
    let job = await call(base + '/runsync', { method: 'POST', body: JSON.stringify({ input: {
      engine: 'faster-whisper', model: env.IVRIT_MODEL || 'ivrit-ai/whisper-large-v3-turbo-ct2', streaming: false,
      transcribe_args: { blob: Buffer.from(audio).toString('base64'), language: 'he' },
    } }) });
    while (job && ['IN_QUEUE', 'IN_PROGRESS'].includes(job.status) && now() - started < budget - 3000) {
      await new Promise(r => setTimeout(r, 2000));
      job = await call(base + '/status/' + encodeURIComponent(job.id), { method: 'GET' }) || job;
    }
    if (job?.status !== 'COMPLETED') {
      if (job?.id && job.status !== 'FAILED') call(base + '/cancel/' + encodeURIComponent(job.id), { method: 'POST' });
      return null;
    }
    const texts = [];
    const walk = x => { if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') { if (x.type === 'segments' && Array.isArray(x.data)) x.data.forEach(s => s?.text && texts.push(String(s.text).trim())); else Object.values(x).forEach(walk); } };
    walk(job.output);
    return { text: speechText({ text: texts.join(' ') }), via: 'ivrit.ai' };
  }
  async function ocr(request, env) {
    if (!/^application\/json\b/i.test(request.headers.get('content-type') || '')) return json(415, { error: 'unsupported_media_type' });
    const text = await request.text();
    if (text.length > IMAGE_MAX + 2000) return json(413, { error: 'too_large' });
    let b; try { b = JSON.parse(text); } catch { return json(400, { error: 'invalid_json' }); }
    const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(b?.image || '');
    if (!m || m[2].length > IMAGE_MAX) return json(400, { error: 'invalid_request' });
    if (!env.USER && !sameSecret(b.code, env.LUMI_ACCESS_CODE)) return json(401, { error: 'unauthorized' });
    const both = [env.GROQ_API_KEY && 'groq', env.GEMINI_API_KEY && 'gemini'].filter(Boolean);
    const order = env.OCR_PROVIDER === 'gemini' ? both.reverse() : both;
    let last = null;
    for (const p of order) {
      const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), order.length > 1 && p === order[0] ? 30_000 : 50_000);
      try {
        let r, out = '';
        if (p === 'gemini') {
          r = await fetchImpl(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.LUMI_MODEL || 'gemini-3.8-flash')}:generateContent`, {
            method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY },
            body: JSON.stringify({ contents: [{ role: 'user', parts: [{ inline_data: { mime_type: m[1], data: m[2] } }, { text: OCR_PROMPT }] }], generationConfig: { temperature: 0, maxOutputTokens: 8000 } }),
          });
          if (r.ok) out = ((await r.json()).candidates?.[0]?.content?.parts || []).map(x => x.text || '').join('');
        } else {
          // Groq retires vision models often: try the configured one, then current ones, skipping "model not found".
          for (const model of [...new Set([env.GROQ_VISION_MODEL, 'qwen/qwen3.8-27b', 'qwen/qwen3.6-27b'].filter(Boolean))]) {
            const body = { model, temperature: 0, max_tokens: 6000, messages: [{ role: 'user', content: [{ type: 'text', text: OCR_PROMPT }, { type: 'image_url', image_url: { url: b.image } }] }] };
            r = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.GROQ_API_KEY }, body: JSON.stringify({ ...body, reasoning_format: 'hidden' }) });
            if (r.status === 400) r = await fetchImpl('https://api.groq.com/openai/v1/chat/completions', { method: 'POST', signal: ctrl.signal, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + env.GROQ_API_KEY }, body: JSON.stringify(body) });
            if (r.status !== 404) break;
          }
          if (r.ok) out = String((await r.json()).choices?.[0]?.message?.content || '').replace(/<think>[\s\S]*?<\/think>/g, '');
        }
        if (r.ok) {
          out = out.replace(/[–—]/g, '-').replace(/^\s*תיאור תרשים:\s*(?:אין|לא (?:קיים|נמצא|מופיע))[^\n]*$/gm, '').trim();
          return json(200, { text: /^אין טקסט\.?$/.test(out) ? '' : out, via: p === 'gemini' ? 'Gemini' : 'Groq' });
        }
        last = { status: r.status, detail: clean((await r.json().catch(() => ({}))).error?.message) };
      } catch { last = { status: 504, detail: 'timeout' }; }
      finally { clearTimeout(timer); }
    }
    return json(last?.status === 504 ? 504 : 502, { error: last?.status === 504 ? 'provider_unreachable' : 'provider_error', upstream: last?.status, detail: last?.detail || '' });
  }
  return {
    async GET() { return json(200, { transcribe: ready('transcribe'), ocr: ready('ocr') }); },
    async POST(request) {
      const op = new URL(request.url).searchParams.get('op');
      if (op !== 'transcribe' && op !== 'ocr') return json(404, { error: 'not_found' });
      if (!ready(op) && !request.headers.get('x-user-key')) return json(503, { error: 'not_configured' });
      const origin = request.headers.get('origin');
      if (!originOk(request)) return json(403, { error: 'forbidden_origin' });
      const ip = (request.headers.get('x-forwarded-for') || 'unknown').split(',')[0].trim();
      if (limited(op + ':' + ip, LIMIT[op], now())) return json(429, { error: 'rate_limited' });
      // A user's own Groq key replaces the server keys (and the access code) for this request only.
      const userKey = request.headers.get('x-user-key') || '';
      if (userKey && !USER_KEY.test(userKey)) return json(400, { error: 'bad_user_key' });
      // Owner accounts and access-code holders: no limits. Any other signed-in account: a shared daily allowance.
      const acct = !userKey ? lumiAccount(serverEnv, request) : null;
      const shared = Boolean(acct && !acct.owner);
      const E = userKey ? { GROQ_API_KEY: userKey, LUMI_ACCESS_CODE: '', USER: true } : acct ? { ...serverEnv, USER: true } : serverEnv;
      const quota = async (kind, amount) => {
        if (!shared) return null;
        try { const over = await sharedQuota(store || await defaultStore(serverEnv), serverEnv, acct.sub, kind, amount, new Date(now())); return over ? json(429, { error: 'daily_quota', scope: over }) : null; }
        catch { return json(503, { error: 'not_configured' }); }
      };
      if (op === 'transcribe') {
        if (!userKey && !acct && !sameSecret(request.headers.get('x-lumi-code') || '', E.LUMI_ACCESS_CODE)) return json(401, { error: 'unauthorized' });
        const stop = await quota('audio', 0);
        if (stop) return stop;
        const res = await transcribe(request, E);
        // Segments are recorded at about 32 kbit/s, so the size gives the length closely enough.
        if (shared && res.ok) await quota('audio', Math.max(1, Math.min(600, Math.ceil(Number(request.headers.get('content-length') || 0) * 8 / 32000))));
        return res;
      }
      const stop = await quota('ocr', 1);
      if (stop) return stop;
      return ocr(request, E);
    },
  };
}

const handler = createMediaHandler({ env: process.env, fetchImpl: (...a) => fetch(...a) });
const routes = withCors({ GET: r => handler.GET(r), POST: r => handler.POST(r) });
export const GET = routes.GET;
export const POST = routes.POST;
export const OPTIONS = routes.OPTIONS;
