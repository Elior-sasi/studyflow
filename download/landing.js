// Shows the current APK version, date and size (from /api/apk, which reads the GitHub release).
const fmtDate = iso => new Date(iso).toLocaleDateString('he-IL', { day: 'numeric', month: 'long', year: 'numeric' });
try {
  const r = await fetch('/api/apk', { cache: 'no-store' });
  if (r.ok) {
    const a = await r.json();
    if (a.version) document.getElementById('version').textContent = `גרסה ${a.version} · עודכנה ב-${fmtDate(a.updated)}`;
    if (a.size) document.getElementById('dl-meta').textContent = `קובץ APK, ${(a.size / 1048576).toFixed(1)} MB, חינם`;
    if (a.url) document.getElementById('dl').href = a.url;
  }
} catch {}
