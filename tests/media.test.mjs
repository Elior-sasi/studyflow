import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaHandler, speechText } from '../api/media.js';
import { transcriptMarkdown } from '../recorder.mjs';

const env = { LUMI_ACCESS_CODE: 'code', GROQ_API_KEY: 'gsk_x', GEMINI_API_KEY: 'AIza-y' };
let ip = 0;
const req = (op, init) => new Request('https://sf.example/api/media?op=' + op, { method: 'POST', ...init, headers: { 'x-forwarded-for': '10.1.0.' + (++ip), ...init.headers } });

test('transcribe: needs the code, sends Hebrew Whisper, never keeps the key in the reply', async () => {
  const calls = [];
  const h = createMediaHandler({ env, fetchImpl: async (url, init) => { calls.push({ url, init }); return new Response(JSON.stringify({ text: ' שלום לכולם ' }), { status: 200 }); } });
  const audio = new Uint8Array(5000);
  assert.equal((await h.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-lumi-code': 'bad' }, body: audio }))).status, 401);
  assert.equal((await h.POST(req('transcribe', { headers: { 'content-type': 'text/plain', 'x-lumi-code': 'code' }, body: audio }))).status, 415);
  assert.equal((await h.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-lumi-code': 'code' }, body: new Uint8Array(10) }))).status, 400);
  const r = await h.POST(req('transcribe', { headers: { 'content-type': 'audio/mp4', 'x-lumi-code': 'code', 'x-context': encodeURIComponent('הרצאה בסטטיסטיקה') }, body: audio }));
  assert.deepEqual(await r.json(), { text: 'שלום לכולם', via: 'Groq Whisper' });
  const form = calls[0].init.body;
  assert.equal(form.get('language'), 'he');
  assert.equal(form.get('model'), 'whisper-large-v3');
  assert.equal(form.get('prompt'), 'הרצאה בסטטיסטיקה');
  assert.match(form.get('file').name, /\.m4a$/);
  assert.equal(calls[0].init.headers.authorization, 'Bearer gsk_x');
  const big = await h.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-lumi-code': 'code' }, body: new Uint8Array(4_100_000) }));
  assert.equal(big.status, 413);
});

test('ocr: Groq vision first, skips retired models, Gemini when Groq fails, "no text" becomes empty', async () => {
  const seen = [];
  const h = createMediaHandler({ env, fetchImpl: async (url, init) => {
    const b = init.body && typeof init.body === 'string' ? JSON.parse(init.body) : {};
    seen.push(/googleapis/.test(url) ? 'gemini' : b.model);
    if (/googleapis/.test(url)) return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '# כותרת\nטקסט – עם קו' }] } }] }), { status: 200 });
    return new Response('{"error":{"message":"model not found"}}', { status: 404 });
  } });
  const body = JSON.stringify({ code: 'code', image: 'data:image/jpeg;base64,' + 'A'.repeat(100) });
  const r = await h.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body }));
  assert.deepEqual(await r.json(), { text: '# כותרת\nטקסט - עם קו', via: 'Gemini' });
  assert.deepEqual(seen, ['qwen/qwen3.8-27b', 'qwen/qwen3.6-27b', 'gemini']);
  const groq = createMediaHandler({ env, fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: '<think>x</think>שורה\n\nתיאור תרשים: אין תרשים בתמונה.' } }] }), { status: 200 }) });
  assert.deepEqual(await (await groq.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body }))).json(), { text: 'שורה', via: 'Groq' });
  assert.equal((await h.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'code', image: 'http://evil/x.png' }) }))).status, 400);
  const none = createMediaHandler({ env: { ...env, GROQ_API_KEY: '' }, fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'אין טקסט' }] } }] }), { status: 200 }) });
  assert.deepEqual(await (await none.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body }))).json(), { text: '', via: 'Gemini' });
  assert.deepEqual(await (await none.GET()).json(), { transcribe: false, ocr: true });
});

test('speech text drops silence hallucinations', () => {
  assert.equal(speechText({ text: 'תודה רבה.', segments: [{ text: 'תודה רבה.', no_speech_prob: 0.2, avg_logprob: -0.3 }] }), '');
  assert.equal(speechText({ segments: [{ text: 'שלום', no_speech_prob: 0.1, avg_logprob: -0.2 }, { text: 'רעש', no_speech_prob: 0.9, avg_logprob: -1.2 }] }), 'שלום');
  assert.equal(speechText({ text: 'המרצה דיבר. תודה רבה.' }), 'המרצה דיבר. תודה רבה.');
});

test('transcript groups segments into cards with minute ranges and skips empty ones', () => {
  const md = transcriptMarkdown([{ text: 'א' }, { text: 'ב' }, { text: '' }, { text: '' }, { text: 'ה' }], 4, 2);
  assert.equal(md, '# דקות 0-8\nא ב\n\n# דקות 16-20\nה');
});

test('transcribe: ivrit.ai on RunPod when configured, waits for a queued job, falls back to Groq on a cold start', async () => {
  const renv = { ...env, RUNPOD_API_KEY: 'rp_key', RUNPOD_ENDPOINT_ID: 'ep1' };
  const audio = new Uint8Array(5000);
  const out = { output: [{ result: [[{ type: 'progress', data: {} }, { type: 'segments', data: [{ text: ' שלום ' }, { text: 'לכולם' }] }]] }] };
  let polls = 0;
  const seen = [];
  const h = createMediaHandler({ env: renv, fetchImpl: async (url, init) => {
    seen.push(url.replace(/^https:\/\/api\.\w+\.\w+/, ''));
    if (/runsync/.test(url)) { const b = JSON.parse(init.body); assert.equal(b.input.model, 'ivrit-ai/whisper-large-v3-turbo-ct2'); assert.equal(b.input.transcribe_args.language, 'he'); assert.ok(b.input.transcribe_args.blob.length > 100); assert.equal(init.headers.authorization, 'Bearer rp_key'); return new Response(JSON.stringify({ id: 'j1', status: 'IN_QUEUE' })); }
    if (/status/.test(url)) return new Response(JSON.stringify(++polls < 2 ? { id: 'j1', status: 'IN_PROGRESS' } : { id: 'j1', status: 'COMPLETED', ...out }));
    throw Error('unexpected ' + url);
  } });
  const realSet = globalThis.setTimeout; globalThis.setTimeout = (fn, ms, ...a) => realSet(fn, Math.min(ms, 5), ...a);
  try {
    const r = await h.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-lumi-code': 'code' }, body: audio }));
    assert.deepEqual(await r.json(), { text: 'שלום לכולם', via: 'ivrit.ai' });
    // A worker that never starts in time: the segment goes to Groq instead.
    let t = 0;
    const cold = createMediaHandler({ env: renv, now: () => (t += 5000), fetchImpl: async url => {
      if (/runsync|status/.test(url)) return new Response(JSON.stringify({ id: 'j2', status: 'IN_QUEUE' }));
      if (/cancel/.test(url)) return new Response('{}');
      return new Response(JSON.stringify({ text: 'מ-Groq' }));
    } });
    assert.deepEqual(await (await cold.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-lumi-code': 'code' }, body: audio }))).json(), { text: 'מ-Groq', via: 'Groq Whisper' });
  } finally { globalThis.setTimeout = realSet; }
});

test('apk: version, date and size from the GitHub release, cached at the edge', async () => {
  const { createApkHandler } = await import('../api/apk.js');
  const h = createApkHandler({ fetchImpl: async url => { assert.match(url, /releases\/tags\/android$/); return new Response(JSON.stringify({ body: 'להורדה: גרסה 2.0.5 (אפליקציה מלאה)', assets: [{ name: 'StudyFlow.apk', size: 4291700, updated_at: '2026-11-29T08:00:00Z', browser_download_url: 'https://x/StudyFlow.apk' }] })); } });
  const r = await h.GET();
  assert.deepEqual(await r.json(), { version: '2.0.5', updated: '2026-11-29T08:00:00Z', size: 4291700, url: 'https://x/StudyFlow.apk' });
  assert.match(r.headers.get('cache-control'), /s-maxage=600/);
  const down = createApkHandler({ fetchImpl: async () => new Response('', { status: 403 }) });
  assert.equal((await down.GET()).status, 502);
});

test("a user's own Groq key: no access code, only that key is used, never the server keys", async () => {
  const seen = [];
  const h = createMediaHandler({ env: { ...env, RUNPOD_API_KEY: 'rp', RUNPOD_ENDPOINT_ID: 'e' }, fetchImpl: async (url, init) => { seen.push([url, init.headers.authorization]); return /chat/.test(url) ? new Response(JSON.stringify({ choices: [{ message: { content: 'טקסט' } }] })) : new Response(JSON.stringify({ text: 'שלום' })); } });
  const key = 'gsk_' + 'a'.repeat(40);
  const t = await h.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-user-key': key }, body: new Uint8Array(5000) }));
  assert.deepEqual(await t.json(), { text: 'שלום', via: 'Groq Whisper' });
  const o = await h.POST(req('ocr', { headers: { 'content-type': 'application/json', 'x-user-key': key }, body: JSON.stringify({ image: 'data:image/jpeg;base64,AAAA' }) }));
  assert.equal((await o.json()).via, 'Groq');
  assert.ok(seen.every(([u, a]) => /groq/.test(u) && a === 'Bearer ' + key), 'only Groq, only with the user key');
  assert.equal((await h.POST(req('transcribe', { headers: { 'content-type': 'audio/webm', 'x-user-key': 'nope' }, body: new Uint8Array(5000) }))).status, 400);
});

test('other signed-in accounts: cloud transcription and image reading within a daily allowance', async () => {
  const { signSession, memoryStore } = await import('../api/_lib/core.js');
  const { createMediaHandler } = await import('../api/media.js');
  const E = { GROQ_API_KEY: 'k', LUMI_ACCESS_CODE: 'c', DATABASE_URL: 'postgres://x', STUDYFLOW_ALLOWED_EMAILS: 'owner@gmail.com', AUDIO_USER_DAILY_SECONDS: '50', OCR_USER_DAILY: '1' };
  const fetchImpl = async url => new Response(JSON.stringify(/transcriptions/.test(url) ? { text: 'שלום', segments: [{ text: 'שלום', no_speech_prob: 0.01, avg_logprob: -0.2 }] } : { choices: [{ message: { content: 'טקסט' } }] }), { status: 200 });
  const h = createMediaHandler({ env: E, fetchImpl, store: memoryStore() });
  const auth = email => 'Bearer ' + signSession(E, { sub: 's-' + email, email });
  const audio = email => h.POST(new Request('https://studyflow.example/api/media?op=transcribe', { method: 'POST', headers: { origin: 'https://studyflow.example', 'content-type': 'audio/webm', 'content-length': '240000', authorization: auth(email), 'x-forwarded-for': '10.9.' + Math.random() }, body: new Uint8Array(240000) }));
  assert.equal((await audio('dan@gmail.com')).status, 200, 'no code needed when signed in');
  const over = await audio('dan@gmail.com');
  assert.equal(over.status, 429);
  assert.equal((await over.json()).error, 'daily_quota');
  assert.equal((await audio('owner@gmail.com')).status, 200);
  assert.equal((await audio('owner@gmail.com')).status, 200, 'the owner has no daily limit');
  const img = () => h.POST(new Request('https://studyflow.example/api/media?op=ocr', { method: 'POST', headers: { origin: 'https://studyflow.example', 'content-type': 'application/json', authorization: auth('dan@gmail.com'), 'x-forwarded-for': '10.8.' + Math.random() }, body: JSON.stringify({ code: '', image: 'data:image/png;base64,' + 'A'.repeat(200) }) }));
  assert.equal((await img()).status, 200);
  assert.equal((await img()).status, 429);
});
