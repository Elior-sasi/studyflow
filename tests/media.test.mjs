import test from 'node:test';
import assert from 'node:assert/strict';
import { createMediaHandler } from '../api/media.js';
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

test('ocr: Gemini first, Groq vision when Gemini fails, "no text" becomes empty', async () => {
  const seen = [];
  const h = createMediaHandler({ env, fetchImpl: async url => {
    seen.push(url);
    if (/googleapis/.test(url)) return new Response('{"error":{"message":"busy"}}', { status: 503 });
    return new Response(JSON.stringify({ choices: [{ message: { content: '# כותרת\nטקסט – עם קו' } }] }), { status: 200 });
  } });
  const body = JSON.stringify({ code: 'code', image: 'data:image/jpeg;base64,' + 'A'.repeat(100) });
  const r = await h.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body }));
  assert.deepEqual(await r.json(), { text: '# כותרת\nטקסט - עם קו', via: 'Groq' });
  assert.equal(seen.length, 2);
  assert.equal((await h.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code: 'code', image: 'http://evil/x.png' }) }))).status, 400);
  const none = createMediaHandler({ env: { ...env, GROQ_API_KEY: '' }, fetchImpl: async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: 'אין טקסט' }] } }] }), { status: 200 }) });
  assert.deepEqual(await (await none.POST(req('ocr', { headers: { 'content-type': 'application/json' }, body }))).json(), { text: '', via: 'Gemini' });
  assert.deepEqual(await (await none.GET()).json(), { transcribe: false, ocr: true });
});

test('transcript groups segments into cards with minute ranges and skips empty ones', () => {
  const md = transcriptMarkdown([{ text: 'א' }, { text: 'ב' }, { text: '' }, { text: '' }, { text: 'ה' }], 4, 2);
  assert.equal(md, '# דקות 0-8\nא ב\n\n# דקות 16-20\nה');
});
