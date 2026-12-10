// Android app (Capacitor) adapters. On the web this module does nothing.
// In the app the page runs from https://localhost inside the system WebView, so a few browser features
// are provided by native plugins instead: API calls go to the live server, files are saved and shared,
// speech uses the device's text-to-speech and speech recognition, Google sign-in runs in the system
// browser and returns through a deep link, and reminders are local notifications.

const Cap = globalThis.window?.Capacitor;
export const isNative = Boolean(Cap?.isNativePlatform?.());
export const SITE = 'https://studyflow-elior-sasi.vercel.app';
const plugin = name => Cap?.registerPlugin ? Cap.registerPlugin(name) : Cap?.Plugins?.[name];
export const P = isNative ? {
  App: plugin('App'), Browser: plugin('Browser'), Filesystem: plugin('Filesystem'), Share: plugin('Share'),
  Notify: plugin('LocalNotifications'), TTS: plugin('TextToSpeech'), SR: plugin('SpeechRecognition'),
} : {};

const say = msg => window.dispatchEvent(new CustomEvent('sf-native-status', { detail: msg }));

if (isNative) {
  document.documentElement.classList.add('native-app');

  // 1. Server calls: the app's own origin has no API, so /api/... goes to the live site (CORS allows the app).
  const webFetch = window.fetch.bind(window);
  window.fetch = (input, init) => (typeof input === 'string' && input.startsWith('/api/') ? webFetch(SITE + input, init) : webFetch(input, init));

  // 2. Downloads (backup, ICS, PowerPoint, data export): save to the app cache and open the share sheet.
  const blobToBase64 = blob => new Promise((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = bad; r.readAsDataURL(blob); });
  async function saveAndShare(href, name) {
    const blob = await (await webFetch(href)).blob();
    const file = await P.Filesystem.writeFile({ path: name.replace(/[\\/:*?"<>|]/g, '_'), data: await blobToBase64(blob), directory: 'CACHE' });
    await P.Share.share({ title: name, files: [file.uri], dialogTitle: 'שמירה או שליחה של ' + name });
  }
  const click = HTMLAnchorElement.prototype.click;
  HTMLAnchorElement.prototype.click = function () {
    if (this.download && /^(blob:|data:)/.test(this.href)) { saveAndShare(this.href, this.download).catch(e => { if (!/cancel/i.test(String(e?.message))) say('השמירה נכשלה.'); }); return; }
    return click.call(this);
  };
  window.print = () => say('הדפסה זמינה באתר (בדפדפן). באפליקציה אפשר לייצא את השיעור ל-PowerPoint ולשתף.');

  // 3. Text to speech with the device voice (the WebView has no speechSynthesis).
  class Utterance {
    constructor(text = '') { Object.assign(this, { text, lang: 'he-IL', rate: 1, pitch: 1, volume: 1, voice: null, onstart: null, onend: null, onerror: null }); }
    addEventListener(type, fn) { this['on' + type] = fn; }
  }
  const synth = {
    speaking: false, pending: false, paused: false, onvoiceschanged: null, _q: [], _gen: 0,
    getVoices: () => [{ name: 'קול המכשיר', lang: 'he-IL', default: true, localService: true, voiceURI: 'android-tts' }],
    addEventListener() {}, removeEventListener() {}, pause() {}, resume() {},
    speak(u) { this._q.push(u); if (!this.speaking) this._next(); },
    async _next() {
      const u = this._q.shift();
      if (!u) { this.speaking = false; return; }
      this.speaking = true;
      const gen = this._gen;
      u.onstart?.({ utterance: u });
      try {
        await P.TTS.speak({ text: u.text, lang: 'he-IL', rate: u.rate || 1, pitch: u.pitch || 1, volume: u.volume ?? 1, category: 'playback', queueStrategy: 0 });
        if (gen === this._gen) u.onend?.({ utterance: u });
      } catch (e) { if (gen === this._gen) u.onerror?.({ utterance: u, error: 'synthesis-failed' }); }
      if (gen === this._gen) this._next();
    },
    cancel() { this._gen++; this._q = []; this.speaking = false; P.TTS.stop().catch(() => {}); },
  };
  try { Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true }); } catch { try { window.speechSynthesis = synth; } catch {} }
  window.SpeechSynthesisUtterance = Utterance;

  // 4. Speech recognition (voice commands, dictation) with the device recognizer.
  class Recognition {
    constructor() { Object.assign(this, { lang: 'he-IL', continuous: false, interimResults: false, onresult: null, onerror: null, onend: null, _on: false, _results: [] }); }
    async start() {
      if (this._on) throw Error('already started');
      this._on = true;
      try {
        const perm = await P.SR.checkPermissions();
        if (perm.speechRecognition !== 'granted' && (await P.SR.requestPermissions()).speechRecognition !== 'granted') {
          this._on = false; this.onerror?.({ error: 'not-allowed' }); this.onend?.(); return;
        }
      } catch {}
      this._loop();
    }
    async _loop() {
      while (this._on) {
        try {
          const r = await P.SR.start({ language: this.lang || 'he-IL', maxResults: 1, partialResults: false, popup: false });
          const t = (r?.matches?.[0] || '').trim();
          if (t && this._on) {
            this._results.push(Object.assign([{ transcript: t, confidence: 1 }], { isFinal: true }));
            this.onresult?.({ resultIndex: this._results.length - 1, results: this._results });
          }
        } catch (e) {
          const m = String(e?.message || e);
          if (!/no match|didn.t understand|no speech|timeout|busy/i.test(m)) { if (this._on) this.onerror?.({ error: /permission/i.test(m) ? 'not-allowed' : 'network' }); break; }
          await new Promise(r => setTimeout(r, 250));
        }
        if (!this.continuous) break;
      }
      this._on = false;
      this.onend?.();
    }
    stop() { this._on = false; P.SR.stop().catch(() => {}); }
    abort() { this.stop(); }
  }
  window.SpeechRecognition = Recognition;
  window.webkitSpeechRecognition = Recognition;

  // 5. Google sign-in returns to the app through studyflow://oauth#... (see consumeOAuthReturn on the site).
  P.App.addListener('appUrlOpen', ({ url }) => {
    if (!/^studyflow:\/\/oauth/.test(url || '')) return;
    P.Browser.close().catch(() => {});
    window.dispatchEvent(new CustomEvent('sf-oauth', { detail: url.split('#')[1] || '' }));
  });
  // Android back button: go back inside the app, leave only from the home screen.
  P.App.addListener('backButton', ({ canGoBack }) => {
    const open = document.querySelector('dialog[open]');
    if (open) { open.close(); return; }
    if (canGoBack && location.hash && location.hash !== '#home') history.back(); else P.App.exitApp();
  });
}

// ---------- Morning reminders as local notifications ----------
const MORNING = { hour: 7, minute: 30 };
export async function nativeNotifyPermission() {
  const p = await P.Notify.checkPermissions();
  return p.display;
}
/** Schedules the next 14 mornings, each with that day's digest (or skips a day with nothing to say). */
export async function scheduleMornings(data, digestFor) {
  const pending = await P.Notify.getPending();
  if (pending.notifications?.length) await P.Notify.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
  const list = [];
  for (let i = 0; i < 14; i++) {
    const at = new Date();
    at.setDate(at.getDate() + i);
    const [h, m] = (data?.settings?.reminderTime || '').split(':').map(Number);
    at.setHours(Number.isInteger(h) ? h : MORNING.hour, Number.isInteger(m) ? m : MORNING.minute, 0, 0);
    if (at <= new Date()) continue;
    const d = digestFor(data, at);
    if (d) list.push({ id: 1000 + i, title: d.title, body: d.body, largeBody: d.body, schedule: { at, allowWhileIdle: true }, extra: { hash: '#plan' } });
  }
  if (list.length) await P.Notify.schedule({ notifications: list });
  return list.length;
}
export async function cancelMornings() {
  const pending = await P.Notify.getPending();
  if (pending.notifications?.length) await P.Notify.cancel({ notifications: pending.notifications.map(n => ({ id: n.id })) });
}
export async function testNotification() {
  await P.Notify.schedule({ notifications: [{ id: 999, title: 'StudyFlow - בדיקה', body: 'ככה תיראה תזכורת הבוקר.', schedule: { at: new Date(Date.now() + 3000) } }] });
}
if (isNative) P.Notify.addListener('localNotificationActionPerformed', e => { const h = e.notification?.extra?.hash; if (h) location.hash = h; });
