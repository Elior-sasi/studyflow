// Local server for development and end-to-end tests.
// Serves the static app and routes /api/lumi to the real handler.
// --mock-ai uses a fake provider (no network, no key) so AI flows can be tested honestly as "mocked".
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHandler } from '../api/lumi.js';
import { createMediaHandler } from '../api/media.js';
import { createApkHandler } from '../api/apk.js';
import { createMoodleHandler } from '../api/moodle.js';
import { createAuthHandler } from '../api/auth.js';
import { createSyncHandler } from '../api/sync.js';
import { createPushHandler } from '../api/push.js';
import { memoryStore, GOOGLE_CLIENT_ID } from '../api/_lib/core.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const port = Number(process.argv.find(a => a.startsWith('--port='))?.slice(7) || 4173);
const mock = process.argv.includes('--mock-ai');
const TYPES = { '.html': 'text/html; charset=utf-8', '.mjs': 'text/javascript', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };
const ALLOWED = new Set(['/index.html', '/app.mjs', '/model.mjs', '/content.mjs', '/views.mjs', '/icons.mjs', '/style.css', '/sw.js', '/manifest.webmanifest', '/icon.svg', '/importers.mjs', '/local.mjs', '/recorder.mjs', '/fx.mjs', '/ondevice.mjs', '/ondevice-worker.mjs', '/native.mjs', '/cloud.mjs', '/icon-192.png', '/icon-512.png', '/icon-maskable-512.png', '/vendor/pptxgen.bundle.js', '/vendor/pdfjs/pdf.min.mjs', '/vendor/pdfjs/pdf.worker.min.mjs', '/vendor/ondevice/transformers.min.js', '/vendor/ondevice/ort-wasm-simd-threaded.asyncify.mjs', '/vendor/ondevice/ort-wasm-simd-threaded.asyncify.wasm', '/download/index.html', '/download/landing.css', '/download/landing.js', '/download/qr.svg', '/download/shot-home.jpg', '/download/shot-lesson.jpg', '/download/shot-plan.jpg']);

const fakeProvider = async (url, init) => {
  const body = JSON.parse(init.body);
  const openai = /groq|openrouter/.test(url);
  // A user's own key in tests: "gsk_" followed by "bad..." is rejected like a revoked key.
  if (openai && /Bearer gsk_bad/.test(init.headers.authorization || '')) return new Response('{"error":{"message":"invalid api key"}}', { status: 401 });
  if (openai) body.system = body.messages.find(m => m.role === 'system')?.content || '';
  const user = body.messages.at(-1).content;
  let text;
  if (/"slides"/.test(body.system)) text = '{"slides":[{"title":"פתיחה (בדיקה)","bullets":["נקודה ראשונה","נקודה שנייה"],"notes":"הערה"},{"title":"סיכום","bullets":["סוף"]}]}';
  else if (/ללמד את לומי/.test(body.system)) text = /שגוי/.test(user) ? '{"covered":["ההסבר מזכיר את צורת הפעמון"],"missing":[],"wrong":["ההתפלגות מוגדרת על ידי ממוצע וסטיית תקן, לא על ידי החציון"],"question":"מה שני הפרמטרים של ההתפלגות?"}' : '{"covered":["צורת פעמון (בדיקה)"],"missing":["ממוצע וסטיית תקן"],"wrong":[],"question":"מה מגדיר את ההתפלגות?"}';
  else if (/סיכום לימודי מסודר/.test(body.system)) text = '# נושא ראשון (בדיקה)\nהסבר קצר.\n- נקודה\n# מושגי מפתח\n- מושג: הגדרה';
  else if (/פודקאסט/.test(body.system)) text = '# פתיחה\nשלום וברוכים הבאים לפרק בדיקה.\n# סיכום\nזה הכול להיום.';
  else if (/<summary>/.test(user)) text = user.replace(/[\s\S]*<summary>\n|\n<\/summary>[\s\S]*/g, '').replace('מתקרבים', 'מתקרבים בקירוב') + '\n- נוסף סיכום קצר (תשובת בדיקה)';
  else if (/<source/.test(user)) text = '{"questions":[{"prompt":"מה מגדיר התפלגות נורמלית? (שאלת בדיקה)","answer":"ממוצע וסטיית תקן","source":1}]}';
  else text = /<source id="1"/.test(body.system) ? 'לפי הסיכום שלך, משפט הגבול המרכזי עוסק בממוצעים של מדגמים [1]. (תשובת בדיקה מספק מדומה)' : 'לא מצאתי את זה בסיכומים שלך. (תשובת בדיקה מספק מדומה)';
  return new Response(JSON.stringify(openai ? { choices: [{ message: { content: text } }] } : { content: [{ type: 'text', text }] }), { status: 200 });
};
// Mock Moodle (with --mock-ai): password "right", one course, one assignment.
const fakeMoodle = async (url, init) => {
  const p = Object.fromEntries(new URLSearchParams(init.body));
  const reply = b => new Response(JSON.stringify(b), { status: 200 });
  if (url.endsWith('/login/token.php')) return reply(p.password === 'right' ? { token: 'mocktoken' } : { error: 'Invalid login', errorcode: 'invalidlogin' });
  if (p.wstoken !== 'mocktoken') return reply({ exception: 'x', errorcode: 'invalidtoken', message: 'bad' });
  const day = Math.floor(Date.now() / 1000) + 5 * 86400;
  return reply({
    core_webservice_get_site_info: { sitename: 'Moodle לבדיקה', fullname: 'משתמש בדיקה', userid: 1 },
    core_enrol_get_users_courses: [{ id: 101, fullname: 'מבוא לכלכלה', visible: 1 }],
    mod_assign_get_assignments: { courses: [{ id: 101, assignments: [{ id: 5, name: 'עבודה 1', duedate: day }] }] },
    core_calendar_get_action_events_by_timesort: { events: [] },
  }[p.wsfunction] || {});
};
const moodle = createMoodleHandler(mock ? { fetchImpl: fakeMoodle, resolve: async () => [{ address: '93.184.216.34' }] } : { fetchImpl: fetch });
// Mock account (with --mock-ai): Google id token "mock.id.token" signs in as test@example.com; data in memory.
const accountEnv = mock ? { DATABASE_URL: 'mock-db', STUDYFLOW_ALLOWED_EMAILS: 'test@example.com' } : process.env;
const fakeGoogle = async () => new Response(JSON.stringify({ iss: 'https://accounts.google.com', aud: GOOGLE_CLIENT_ID, exp: String(Math.floor(Date.now() / 1000) + 3600), email_verified: 'true', sub: 'test-sub', email: 'test@example.com', name: 'בודק', nonce: 'n1' }), { status: 200 });
const store = mock ? memoryStore() : undefined;
const extra = {
  '/api/auth': createAuthHandler({ env: accountEnv, fetchImpl: mock ? fakeGoogle : fetch }),
  '/api/sync': createSyncHandler({ env: accountEnv, store }),
  '/api/push': createPushHandler({ env: accountEnv, store, sender: mock ? async () => 'sent' : undefined }),
  // Mock media: every audio segment becomes a numbered Hebrew sentence; every image becomes a short page.
  '/api/apk': createApkHandler({ fetchImpl: mock ? async () => new Response(JSON.stringify({ body: 'גרסה 2.0.7 (אפליקציה מלאה)', assets: [{ name: 'StudyFlow.apk', size: 4512000, updated_at: '2026-11-29T08:00:00Z', browser_download_url: 'https://github.com/Elior-sasi/studyflow/releases/download/android/StudyFlow.apk' }] })) : fetch }),
  '/api/media': createMediaHandler({ env: mock ? { GROQ_API_KEY: 'mock', LUMI_ACCESS_CODE: 'test-code', ...accountEnv } : process.env, fetchImpl: mock ? (() => { let n = 0; return async url => /transcriptions/.test(url)
    ? new Response(JSON.stringify({ text: `קטע ${++n}: המרצה הסביר על התפלגות נורמלית וסטיית תקן.` }), { status: 200 })
    : new Response(JSON.stringify({ choices: [{ message: { content: '# עמוד סרוק\nהתפלגות נורמלית היא התפלגות בצורת פעמון.\nתיאור תרשים: עקומת פעמון.' } }] }), { status: 200 }); })() : fetch, store }),
};
const api = createHandler({ env: mock ? { ANTHROPIC_API_KEY: 'mock', LUMI_ACCESS_CODE: 'test-code', ...accountEnv } : process.env, fetchImpl: mock ? fakeProvider : fetch, store });
const vercel = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8'));
const security = Object.fromEntries(vercel.headers[0].headers.map(h => [h.key, h.value.replace(' upgrade-insecure-requests', '')]));

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname === '/api/lumi' || url.pathname === '/api/moodle' || extra[url.pathname]) {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const request = new Request(url, { method: req.method, headers: { ...req.headers, origin: req.headers.origin || url.origin }, body: ['POST', 'PUT'].includes(req.method) ? Buffer.concat(chunks) : undefined });
    const h = extra[url.pathname] || (url.pathname === '/api/moodle' ? moodle : api);
    const r = await (h[req.method] ? h[req.method](request) : new Response('', { status: 405 }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    res.end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  const path = url.pathname === '/' ? '/index.html' : url.pathname === '/download' || url.pathname === '/download/' ? '/download/index.html' : normalize(url.pathname);
  if (!ALLOWED.has(path)) { res.writeHead(404); res.end('not found'); return; }
  try {
    const data = await readFile(join(root, path));
    res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream', 'cache-control': 'no-cache', ...security });
    res.end(data);
  } catch { res.writeHead(404); res.end('not found'); }
}).listen(port, () => console.log(`StudyFlow on http://localhost:${port}${mock ? ' (mock AI)' : ''}`));
