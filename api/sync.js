// Cloud copy of the user's StudyFlow data with optimistic concurrency (version compare-and-set).
import { json, sessionFrom, defaultStore, originOk, withCors, maxUsers } from './_lib/core.js';
import { validate } from '../model.mjs';

const MAX = 4_500_000;
export function createSyncHandler({ env, store }) {
  const getStore = async () => store || defaultStore(env);
  async function auth(request) {
    const s = sessionFrom(env, request);
    if (!s) throw json(401, { error: 'unauthorized' });
    const origin = request.headers.get('origin');
    if (!originOk(request)) throw json(403, { error: 'forbidden_origin' });
    return s;
  }
  return {
    async GET(request) {
      try {
        const s = await auth(request);
        const row = await (await getStore()).get(s.sub);
        return json(200, row || { version: 0, data: null, updatedAt: null });
      } catch (e) { return e instanceof Response ? e : json(500, { error: 'server_error' }); }
    },
    async PUT(request) {
      try {
        const s = await auth(request);
        const text = await request.text();
        if (text.length > MAX) return json(413, { error: 'too_large' });
        let b;
        try { b = JSON.parse(text); } catch { return json(400, { error: 'invalid_json' }); }
        if (!Number.isInteger(b?.baseVersion) || b.baseVersion < 0) return json(400, { error: 'invalid_request' });
        let data;
        try { data = validate(b.data); } catch { return json(400, { error: 'invalid_data' }); }
        const st = await getStore();
        const saved = await st.put(s.sub, s.email, b.baseVersion, data, maxUsers(env));
        if (!saved) {
          const cur = await st.get(s.sub);
          if (!cur && b.baseVersion === 0) return json(507, { error: 'full' });
          return json(409, { error: 'conflict', version: cur?.version || 0, data: cur?.data || null, updatedAt: cur?.updatedAt || null });
        }
        return json(200, saved);
      } catch (e) { return e instanceof Response ? e : json(500, { error: 'server_error' }); }
    },
    async DELETE(request) {
      try {
        const s = await auth(request);
        await (await getStore()).remove(s.sub);
        return json(200, { ok: true });
      } catch (e) { return e instanceof Response ? e : json(500, { error: 'server_error' }); }
    },
  };
}
const h = createSyncHandler({ env: process.env });
const routes = withCors({ GET: r => h.GET(r), PUT: r => h.PUT(r), DELETE: r => h.DELETE(r) });
export const GET = routes.GET;
export const PUT = routes.PUT;
export const DELETE = routes.DELETE;
export const OPTIONS = routes.OPTIONS;
