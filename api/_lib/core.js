// Shared server code for account, sync and notifications. Files in api/_lib are not exposed as endpoints.
// Secrets: everything is derived from DATABASE_URL (already a server secret from the Neon integration),
// so no extra secret had to be created by hand.
import { createHmac, createECDH, timingSafeEqual } from 'node:crypto';
import { dailyDigest } from '../../model.mjs';

export const json = (status, body, extra = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...extra } });
export const GOOGLE_CLIENT_ID = '870684431597-vmg2gtfn383s0lcjgfomemhstci7spr8.apps.googleusercontent.com';

const b64u = buf => Buffer.from(buf).toString('base64url');
function derive(env, label) {
  if (!env.DATABASE_URL) throw Object.assign(Error('not_configured'), { code: 'not_configured' });
  return createHmac('sha256', env.DATABASE_URL).update('studyflow:' + label).digest();
}

// ---------- Sessions (HMAC-signed, 120 days) ----------
export function signSession(env, user, now = Date.now()) {
  const body = b64u(JSON.stringify({ sub: user.sub, email: user.email, exp: now + 120 * 86400_000 }));
  return body + '.' + b64u(createHmac('sha256', derive(env, 'session')).update(body).digest());
}
export function readSession(env, token, now = Date.now()) {
  if (typeof token !== 'string' || token.length > 600) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expect = createHmac('sha256', derive(env, 'session')).update(body).digest();
  const got = Buffer.from(sig, 'base64url');
  if (got.length !== expect.length || !timingSafeEqual(got, expect)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, 'base64url').toString());
    return s.exp > now && s.sub ? s : null;
  } catch { return null; }
}
export function sessionFrom(env, request) {
  const h = request.headers.get('authorization') || '';
  return readSession(env, h.startsWith('Bearer ') ? h.slice(7) : '');
}
/** Any verified Google account may sign in and gets its own private copy (like TAB). Setting STUDYFLOW_ONLY_ALLOWED=1
 *  restores the old behaviour: only the emails in STUDYFLOW_ALLOWED_EMAILS. */
export function allowed(env, email) {
  if (!email) return false;
  if (env.STUDYFLOW_ONLY_ALLOWED !== '1') return true;
  const list = String(env.STUDYFLOW_ALLOWED_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return list.includes(String(email).toLowerCase());
}
/** Accounts that get the smart Lumi built in, with no access code: signed-in emails listed in
 *  STUDYFLOW_ALLOWED_EMAILS (the owner, and anyone he adds). */
export function lumiMember(env, request) {
  const s = sessionFrom(env, request);
  if (!s || !s.email) return false;
  const list = String(env.STUDYFLOW_ALLOWED_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return list.includes(String(s.email).toLowerCase());
}
/** Daily limits for signed-in accounts that are not on the owner list. "pool" is what all of them share together;
 *  the rest of the provider's free daily allowance stays for the owner. Each can be changed with an env variable. */
export function sharedLimits(env) {
  const n = (k, d) => Math.max(0, Number(env[k]) || d);
  return {
    ai: { user: n('LUMI_USER_DAILY', 100), pool: n('LUMI_POOL_DAILY', 300) },
    audio: { user: n('AUDIO_USER_DAILY_SECONDS', 10800), pool: n('AUDIO_POOL_DAILY_SECONDS', 14400) },
    ocr: { user: n('OCR_USER_DAILY', 50), pool: n('OCR_POOL_DAILY', 150) },
  };
}
/** Who is asking: 'owner' (allowed emails, no limits), 'shared' (any other signed-in account, daily limits), or null. */
export function lumiAccount(env, request) {
  const s = sessionFrom(env, request);
  if (!s || !s.email) return null;
  const list = String(env.STUDYFLOW_ALLOWED_EMAILS || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  return { sub: s.sub, owner: list.includes(String(s.email).toLowerCase()) };
}
/** Check (and, with amount, record) shared usage. Returns null when allowed, or 'user' / 'pool' when a limit is reached. */
export async function sharedQuota(store, env, sub, kind, amount = 0, now = new Date()) {
  const lim = sharedLimits(env)[kind], day = israelDate(now);
  const u = await store.usage(day, sub, kind);
  if (u.mine >= lim.user) return 'user';
  if (u.total >= lim.pool) return 'pool';
  if (amount) await store.addUsage(day, sub, kind, amount);
  return null;
}
/** How many accounts may keep a cloud copy, so the free database cannot be filled up. */
export const maxUsers = env => Math.max(1, Number(env.STUDYFLOW_MAX_USERS) || 200);

// ---------- Google ID token verification (Google's tokeninfo endpoint) ----------
export async function verifyIdToken(idToken, fetchImpl, now = Date.now()) {
  if (typeof idToken !== 'string' || idToken.length > 4000 || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(idToken)) return null;
  const r = await fetchImpl('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken));
  if (!r.ok) return null;
  const t = await r.json();
  const okIss = t.iss === 'accounts.google.com' || t.iss === 'https://accounts.google.com';
  if (!okIss || t.aud !== GOOGLE_CLIENT_ID || Number(t.exp) * 1000 < now || String(t.email_verified) !== 'true' || !t.sub) return null;
  return { sub: String(t.sub), email: String(t.email), name: String(t.name || ''), nonce: t.nonce };
}

// ---------- Web Push VAPID keys, deterministic from the server secret ----------
export function vapidKeys(env) {
  const ecdh = createECDH('prime256v1');
  ecdh.setPrivateKey(derive(env, 'vapid'));
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}

// ---------- Storage ----------
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sf_state (sub text PRIMARY KEY, email text NOT NULL, version integer NOT NULL, data jsonb NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`,
  `CREATE TABLE IF NOT EXISTS sf_usage (day text NOT NULL, sub text NOT NULL, kind text NOT NULL, amount integer NOT NULL DEFAULT 0, PRIMARY KEY (day, sub, kind))`,
  `CREATE TABLE IF NOT EXISTS sf_push (endpoint text PRIMARY KEY, sub text NOT NULL, keys jsonb NOT NULL, hour smallint NOT NULL DEFAULT 7, created_at timestamptz NOT NULL DEFAULT now())`,
  `ALTER TABLE sf_push ADD COLUMN IF NOT EXISTS sent_day text`,
];
export function neonStore(sql) {
  let ready = null;
  const init = () => (ready ??= (async () => { for (const q of SCHEMA) await sql.query(q); })());
  return {
    async get(sub) { await init(); const r = await sql.query('SELECT version, data, updated_at FROM sf_state WHERE sub = $1', [sub]); return r[0] ? { version: r[0].version, data: r[0].data, updatedAt: new Date(r[0].updated_at).toISOString() } : null; },
    /** Compare-and-set: succeeds only if the stored version equals base (0 = no row yet). */
    async put(sub, email, base, data, cap = Infinity) {
      await init();
      const text = JSON.stringify(data);
      const r = base === 0
        ? await sql.query('INSERT INTO sf_state (sub, email, version, data) SELECT $1, $2, 1, $3::jsonb WHERE (SELECT count(*) FROM sf_state) < $4 ON CONFLICT (sub) DO NOTHING RETURNING version, updated_at', [sub, email, text, Number.isFinite(cap) ? cap : 2147483647])
        : await sql.query('UPDATE sf_state SET version = version + 1, data = $3::jsonb, email = $2, updated_at = now() WHERE sub = $1 AND version = $4 RETURNING version, updated_at', [sub, email, text, base]);
      return r[0] ? { version: r[0].version, updatedAt: new Date(r[0].updated_at).toISOString() } : null;
    },
    async remove(sub) { await init(); await sql.query('DELETE FROM sf_state WHERE sub = $1', [sub]); await sql.query('DELETE FROM sf_push WHERE sub = $1', [sub]); },
    async addSub(sub, endpoint, keys) { await init(); await sql.query('INSERT INTO sf_push (endpoint, sub, keys) VALUES ($1, $2, $3::jsonb) ON CONFLICT (endpoint) DO UPDATE SET sub = $2, keys = $3::jsonb', [endpoint, sub, JSON.stringify(keys)]); },
    async removeSub(endpoint) { await init(); await sql.query('DELETE FROM sf_push WHERE endpoint = $1', [endpoint]); },
    /** Daily usage of one account and of everyone together, for a kind ('ai', 'audio', 'ocr'). */
    async usage(day, sub, kind) {
      await init();
      const r = await sql.query('SELECT coalesce(sum(amount), 0)::int AS total, coalesce(sum(amount) FILTER (WHERE sub = $2), 0)::int AS mine FROM sf_usage WHERE day = $1 AND kind = $3', [day, sub, kind]);
      return { mine: r[0]?.mine || 0, total: r[0]?.total || 0 };
    },
    async addUsage(day, sub, kind, amount) {
      await init();
      await sql.query('INSERT INTO sf_usage (day, sub, kind, amount) VALUES ($1, $2, $3, $4) ON CONFLICT (day, sub, kind) DO UPDATE SET amount = sf_usage.amount + $4', [day, sub, kind, amount]);
      if (Math.random() < 0.02) await sql.query("DELETE FROM sf_usage WHERE day < $1", [israelDate(new Date(), -7)]);
    },
    async subsFor(sub) { await init(); return (await sql.query('SELECT endpoint, keys FROM sf_push WHERE sub = $1', [sub])).map(r => ({ endpoint: r.endpoint, keys: r.keys })); },
    async allSubs() { await init(); return (await sql.query('SELECT p.endpoint, p.keys, p.sub, p.sent_day, s.data FROM sf_push p LEFT JOIN sf_state s ON s.sub = p.sub')).map(r => ({ endpoint: r.endpoint, keys: r.keys, sub: r.sub, sentDay: r.sent_day || '', data: r.data })); },
    async markSent(endpoint, day) { await init(); await sql.query('UPDATE sf_push SET sent_day = $2 WHERE endpoint = $1', [endpoint, day]); },
  };
}
/** In-memory store with the same contract, for tests and local development. */
export function memoryStore() {
  const states = new Map(), subs = new Map(), usage = new Map();
  return {
    async get(sub) { const s = states.get(sub); return s ? structuredClone(s) : null; },
    async put(sub, email, base, data, cap = Infinity) {
      const cur = states.get(sub);
      if ((cur?.version || 0) !== base) return null;
      if (!cur && states.size >= cap) return null;
      const next = { version: base + 1, data: structuredClone(data), updatedAt: new Date().toISOString() };
      states.set(sub, next);
      return { version: next.version, updatedAt: next.updatedAt };
    },
    async remove(sub) { states.delete(sub); for (const [k, v] of subs) if (v.sub === sub) subs.delete(k); },
    async addSub(sub, endpoint, keys) { subs.set(endpoint, { sub, endpoint, keys }); },
    async removeSub(endpoint) { subs.delete(endpoint); },
    async usage(day, sub, kind) { let mine = 0, total = 0; for (const [k, v] of usage) { const [d, s, t] = k.split('|'); if (d === day && t === kind) { total += v; if (s === sub) mine += v; } } return { mine, total }; },
    async addUsage(day, sub, kind, amount) { const k = [day, sub, kind].join('|'); usage.set(k, (usage.get(k) || 0) + amount); },
    async subsFor(sub) { return [...subs.values()].filter(s => s.sub === sub).map(({ endpoint, keys }) => ({ endpoint, keys })); },
    async allSubs() { return [...subs.values()].map(s => ({ ...s, sentDay: s.sentDay || '', data: states.get(s.sub)?.data || null })); },
    async markSent(endpoint, day) { const s = subs.get(endpoint); if (s) s.sentDay = day; },
  };
}

let shared = null;
export async function defaultStore(env) {
  if (shared) return shared;
  if (!env.DATABASE_URL) throw Object.assign(Error('not_configured'), { code: 'not_configured' });
  const { neon } = await import('@neondatabase/serverless');
  shared = neonStore(neon(env.DATABASE_URL));
  return shared;
}

// ---------- Reminder digest (pure; uses Israel local date) ----------
export function israelDate(now = new Date(), offsetDays = 0) {
  const d = new Date(now.getTime() + offsetDays * 86400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}
/** Hour of the day in Israel (0-23). */
export function israelHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', hour: '2-digit', hourCycle: 'h23' }).format(now));
}
export function digest(data, now = new Date()) {
  return dailyDigest(data, israelDate(now), israelDate(now, 1));
}

// ---------- Native app access (CORS) ----------
// The Android app (Capacitor) runs its own copy of the page at https://localhost and calls these APIs cross-origin.
export const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
export function originOk(request) {
  const origin = request.headers.get('origin');
  return !origin || origin === new URL(request.url).origin || APP_ORIGINS.includes(origin);
}
/** Wraps route exports: answers CORS preflight and adds CORS headers for the app's origin only. */
export function withCors(methods) {
  const cors = (request, res) => {
    const origin = request.headers.get('origin');
    if (!APP_ORIGINS.includes(origin)) return res;
    const h = new Headers(res.headers);
    h.set('access-control-allow-origin', origin);
    h.set('vary', 'origin');
    return new Response(res.body, { status: res.status, headers: h });
  };
  const out = {};
  for (const [m, fn] of Object.entries(methods)) out[m] = async request => cors(request, await fn(request));
  out.OPTIONS = async request => {
    const origin = request.headers.get('origin');
    if (!APP_ORIGINS.includes(origin)) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: {
      'access-control-allow-origin': origin, vary: 'origin', 'access-control-max-age': '600',
      'access-control-allow-methods': Object.keys(methods).join(', ') + ', OPTIONS',
      'access-control-allow-headers': 'content-type, authorization, x-lumi-code, x-context, x-user-key',
    } });
  };
  return out;
}
