// Daily summary reminders. Called every hour (GitHub Actions) and once a day (Vercel Cron).
// Each device gets at most one summary a day, in the hour its owner chose, so extra calls are harmless.
import { json, defaultStore, digest, israelDate, israelHour } from '../_lib/core.js';
import { webPushSender } from '../push.js';

export function createCronHandler({ env, store, sender, now = () => new Date() }) {
  return {
    async GET() {
      const st = store || await defaultStore(env);
      const send = sender || await webPushSender(env);
      const at = now(), day = israelDate(at), hour = israelHour(at);
      let sent = 0, gone = 0;
      for (const sub of await st.allSubs()) {
        if (sub.sentDay === day) continue;
        const want = Number(String(sub.data?.settings?.reminderTime || '07:30').slice(0, 2));
        if (want !== hour) continue;
        const d = digest(sub.data, at);
        await st.markSent?.(sub.endpoint, day);
        if (!d) continue;
        const r = await send(sub, { ...d, url: '/#plan' });
        if (r === 'sent') sent++;
        if (r === 'gone') { gone++; await st.removeSub(sub.endpoint); }
      }
      return json(200, { sent, removed: gone, hour });
    },
  };
}
const h = createCronHandler({ env: process.env });
export const GET = r => h.GET(r);
