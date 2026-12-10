// Screen renderers. Pure functions of (state, ui) that return HTML strings.
// Every user-supplied value passes through esc(); formatted lesson text passes through formatBody().
import { esc, formatBody, diffHTML } from './content.mjs';
import { icon, lumi, ICON_LABELS, COLOR_LABELS, googleG } from './icons.mjs';
import {
  COLORS, ICONS, today, weekDates, monthGrid, formatMinutes, noteCards, noteProgress, courseProgress, overallCoverage,
  streak, periodStats, recommend, dayItems, reviewQueue, reviewDue, weeklyReport, stats, upcomingExams, readiness,
  level, achievements, coursePath, conceptMap, WEEKDAYS, unmarkedLectures, attendanceStats, gradeSummary, todayLectures,
} from './model.mjs';

// ---------- small helpers ----------
export const say = (st, m, f, n) => ({ m, f, n: n ?? m })[st.settings.address] ?? n ?? m;
const pct = r => `${Math.round(r * 100)}%`;
export function fmtDate(s, opts = { weekday: 'long', day: 'numeric', month: 'long' }) {
  return new Date(s + 'T12:00:00').toLocaleDateString('he-IL', opts);
}
const shortDate = s => fmtDate(s, { weekday: 'short', day: 'numeric', month: 'numeric' });
const dayWord = s => (s === today() ? 'היום' : shortDate(s));
/** One past lecture waiting for an attendance mark: two big buttons, each with a full spoken name. */
function attendanceRow(st, x, showCourse = true) {
  const what = `${showCourse ? x.course.name + ', ' : ''}הרצאה ${dayWord(x.date)} ב-${x.time}`;
  return `<li class="att-row c-${esc(x.course.color)}">${showCourse ? tile(x.course) : ''}<span class="grow"><span class="title">${showCourse ? esc(x.course.name) : 'הרצאה'}</span><span class="sub">${esc(dayWord(x.date))} · ${esc(x.time)}</span></span>
    <span class="att-btns">${btn(icon('check') + ' הייתי', 'att-yes', x.course.id + '|' + x.date, 'primary', `aria-label="${esc('הייתי: ' + what)}"`)}${btn('פספסתי', 'att-no', x.course.id + '|' + x.date, '', `aria-label="${esc('פספסתי: ' + what)}"`)}</span></li>`;
}
export function attendanceCard(st, list, { showCourse = true, limit = 4 } = {}) {
  if (!list.length) return '';
  return `<section class="card" aria-labelledby="att-h"><h2 id="att-h">היית בהרצאה?</h2>
    <ul class="rows att-list">${list.slice(-limit).reverse().map(x => attendanceRow(st, x, showCourse)).join('')}</ul>
    ${list.length > limit ? `<p class="muted small">ועוד ${list.length - limit} הרצאות לסימון בעמודי הקורסים.</p>` : '<p class="muted small">"פספסתי" מוסיף משימה להשלים את ההרצאה עד ההרצאה הבאה.</p>'}</section>`;
}
const btn = (label, action, id = '', cls = '', extra = '') => `<button type="button" class="${cls}" data-action="${action}" data-id="${esc(id)}" ${extra}>${label}</button>`;
const course = (st, id) => st.courses.find(c => c.id === id);
const courseName = (st, id) => course(st, id)?.name || (id ? 'קורס שהוסר' : 'כללי');
export function tile(c, name = c?.icon || 'book') {
  return `<span class="tile c-${esc(c?.color || 'blue')}">${icon(name)}</span>`;
}
const KIND = { assignment: { label: 'מטלה', icon: 'doc' }, study: { label: 'למידה', icon: 'book' }, exam: { label: 'מבחן', icon: 'exam' }, break: { label: 'הפסקה', icon: 'coffee' } };
function head(title, { back = '', action = '', sub = '' } = {}) {
  return `<div class="page-head">${back ? `<a class="button icon-btn ghost" href="${back}" aria-label="חזרה">${icon('back')}</a>` : ''}<div class="grow" style="flex:1"><h1 tabindex="-1">${title}</h1>${sub ? `<p class="muted lead">${sub}</p>` : ''}</div>${action}</div>`;
}
function seg(label, action, options, current) {
  return `<div class="seg" role="group" aria-label="${esc(label)}">${options.map(([v, t]) => `<button type="button" data-action="${action}" data-id="${v}" aria-pressed="${v === current}">${t}</button>`).join('')}</div>`;
}
function progressBar(ratio, label, cls = '') {
  return `<progress class="${cls}" max="100" value="${Math.round(ratio * 100)}" aria-label="${esc(label)}">${pct(ratio)}</progress>`;
}
function greeting(st) {
  const h = new Date().getHours();
  const g = h < 5 ? 'לילה טוב' : h < 12 ? 'בוקר טוב' : h < 17 ? 'צהריים טובים' : h < 21 ? 'ערב טוב' : 'לילה טוב';
  return st.settings.name ? `${g}, ${esc(st.settings.name)}` : g;
}
function coverageText(p) {
  return p.total ? `כיסוי חומר ${pct(p.ratio)} · ${p.read} מתוך ${p.total} כרטיסים` : 'אין עדיין סיכומים לקריאה';
}

// ---------- Home ----------
function heroMood(st) {
  const h = new Date().getHours();
  if (h >= 23 || h < 5) return 'sleepy';
  if (stats(st).todayMinutes >= st.settings.dailyGoal && st.settings.dailyGoal > 0) return 'proud';
  return 'happy';
}
export function home(st, ui) {
  const rec = recommend(st);
  const recCourse = rec && course(st, rec.courseId);
  const d = today();
  const items = dayItems(st, d).filter(t => !t.done && !(rec?.type === 'task' && rec.id === t.id));
  const due = reviewQueue(st, '', d).filter(q => reviewDue(st, q.id));
  const s = stats(st);
  const active = st.courses.filter(c => !c.archived);
  const start = say(st, 'בוא נתחיל', 'בואי נתחיל', 'מתחילים');
  return `<div class="home-grid">
  <header class="hero-top">${lumi(130, heroMood(st))}<div class="greet"><p class="brand">StudyFlow</p><h1 tabindex="-1">${greeting(st)}</h1><p>אני לומי. ${say(st, 'מוכן ללמוד היום?', 'מוכנה ללמוד היום?', 'מתחילים ללמוד היום?')}</p></div></header>
  <section class="card reco" aria-labelledby="reco-h">
    <h2 id="reco-h">המשימה המומלצת להיום</h2>
    ${rec ? `<div class="course-hero">${tile(recCourse, rec.type === 'review' ? 'repeat' : recCourse?.icon)}<div><p style="margin:0"><b style="font-size:1.15rem">${esc(recCourse?.name || rec.title)}</b></p><p class="muted" style="margin:0">${esc(rec.type === 'lesson' ? rec.title + ' · ' + rec.reason : rec.title + ' · ' + rec.reason)}</p></div></div>
      <button type="button" class="primary start" data-action="start-reco" aria-label="${esc(`${start}: ${recCourse?.name ? recCourse.name + ', ' : ''}${rec.title}, ${rec.minutes} דקות`)}">${start} · ${rec.minutes} דקות</button>`
    : `<p>${st.courses.length ? 'אין כרגע משימה פתוחה, שיעור שלא נקרא או חזרה שהגיע מועדה.' : 'עוד אין נתונים. אחרי שמוסיפים קורס וסיכום, לומי ימליץ על הצעד הבא לפי החומר, המשימות והחזרות שלך.'}</p>
      <div class="actions">${st.courses.length ? btn(icon('plus') + ' משימה חדשה', 'edit-task', '', 'primary') + btn('הוספת סיכום', 'edit-note', '') : btn(icon('plus') + ' הוספת קורס ראשון', 'edit-course', '', 'primary')}</div>`}
  </section>
  ${attendanceCard(st, unmarkedLectures(st))}
  ${st.courses.length ? `${levelCard(st, { compact: true })}
  <nav class="learn-row" aria-label="לומדים בדרך אחרת">
    <a class="card learn-tile" href="#challenge/all">${icon('bolt')}<b>אתגר מהיר</b></a>
    <a class="card learn-tile" href="#focus">${icon('focus')}<b>מצב ריכוז</b></a>
    <a class="card learn-tile" href="#games/all">${icon('cards')}<b>משחקים</b></a></nav>` : ''}
  <div class="home-side">
  <h2 class="section-title">מה עוד חשוב היום?</h2>
  ${items.length || due.length ? `<ul class="rows">
    ${items.map(t => `<li>${taskRow(st, t)}</li>`).join('')}
    ${due.length && rec?.type !== 'review' ? `<li><a class="row-link" href="#practice">${tile({ color: 'teal' }, 'repeat')}<span class="grow"><span class="title">חזרה על ${due.length} שאלות</span><span class="sub">הגיע מועד החזרה</span></span>${icon('chevron')}</a></li>` : ''}
  </ul>` : `<div class="empty">אין עוד משימות להיום. אפשר להוסיף משימה במסך התוכנית.</div>`}
  <section class="card" aria-labelledby="goal-h"><h2 id="goal-h">היעד היומי</h2><p>${Math.round(s.todayMinutes)} מתוך ${st.settings.dailyGoal} דקות למידה מתועדות היום</p>${progressBar(Math.min(1, s.todayMinutes / st.settings.dailyGoal), 'התקדמות ליעד היומי')}</section>
  <a class="row-link" href="#lumi">${lumi(48)}<span class="grow"><span class="title">לשוחח עם לומי</span><span class="sub">${ui.ai.verified ? 'שאלות על החומר שלך, עם הפניה למקור' : 'מצב מקומי: משימות, התקדמות ותרגול'}</span></span>${icon('chevron')}</a>
  </div>
  <div class="home-courses">
  ${active.length ? `<h2 class="section-title">הקורסים שלי</h2><ul class="rows">${active.slice(0, 4).map(c => `<li>${courseRow(st, c)}</li>`).join('')}</ul>` : ''}
  <div class="actions">${btn(icon('plus') + ' קורס', 'edit-course', '', '', 'aria-label="הוספת קורס"')}${btn(icon('plus') + ' משימה', 'edit-task', '', '', 'aria-label="הוספת משימה"')}${btn(icon('repeat') + ' תרגול', 'go', '#practice', '', 'aria-label="תרגול שאלות חזרה"')}</div>
  </div></div>`;
}

function taskRow(st, t) {
  const c = course(st, t.courseId), k = KIND[t.kind] || KIND.assignment;
  const late = !t.done && t.date && t.date < today();
  const sub = [t.kind === 'break' ? '' : courseName(st, t.courseId), t.time, `${t.minutes} דקות`, t.auto ? 'תכנון אוטומטי' : '', t.repeat === 'weekly' ? 'כל שבוע' : '', t.date ? 'הגשה ' + shortDate(t.date) : '', late ? 'באיחור' : ''].filter(Boolean).join(' · ');
  return `<button type="button" class="row-link ${t.done ? 'done' : ''}" data-action="edit-task" data-id="${esc(t.id)}">${tile(t.kind === 'break' ? { color: 'amber' } : c, t.kind === 'assignment' || t.kind === 'study' ? (c?.icon || k.icon) : k.icon)}<span class="grow"><span class="title">${esc(t.title)}</span><span class="sub">${esc(k.label)} · ${esc(sub)}</span></span>${late ? '<span class="badge warn">באיחור</span>' : ''}</button>`;
}
function courseRow(st, c) {
  const p = courseProgress(st, c.id);
  return `<a class="row-link c-${esc(c.color)}" href="#course/${esc(c.id)}">${tile(c)}<span class="grow"><span class="title">${esc(c.name)}</span><span class="sub">${coverageText(p)}${c.archived ? ' · בארכיון' : ''}</span>${p.total ? progressBar(p.ratio, 'כיסוי חומר ' + c.name) : ''}</span>${icon('chevron')}</a>`;
}

// ---------- Lumi ----------
export function lumiView(st, ui) {
  const ai = ui.ai;
  const status = ai.verified ? 'לומי החכם' : ai.configured ? 'לומי בסיסי - התחברות נדרשת ללומי החכם' : 'לומי בסיסי, מהסיכומים במכשיר';
  const chips = ai.verified
    ? [['הסבר פשוט יותר', 'תסביר את זה שוב בפשטות, עם דוגמה'], ['דוגמה', 'תן דוגמה מתוך החומר שלי'], ['תרגול', 'שאל אותי שאלה אחת לבדיקת הבנה על הנושא האחרון']]
    : [['המשימות שלי', 'מה המשימות הקרובות שלי?'], ['ההתקדמות שלי', 'מה ההתקדמות שלי?'], ['איך לתרגל?', 'איך לתרגל?']];
  return `
  <div class="page-head chat-head"><a class="button icon-btn ghost" href="#home" aria-label="חזרה לבית">${icon('back')}</a>${lumi(56, ui.lumiBusy ? 'think' : 'happy')}<div style="flex:1"><h1 tabindex="-1" style="font-size:1.4rem;margin:0">לומי</h1><p class="muted" style="margin:0">${status}</p></div></div>
  ${ai.verified ? '' : `<div class="card honest"><p style="margin:0">כרגע לומי עונה מתוך הסיכומים השמורים במכשיר. ${ai.configured ? 'לומי החכם, שמסביר ומנתח את החומר, פעיל כשמחוברים לחשבון ויש אינטרנט.' : 'לומי החכם לא זמין כרגע.'}</p></div>`}
  ${ai.verified && st.courses.length ? `<label for="lumi-scope">לחפש תשובות בחומר של</label><select id="lumi-scope"><option value="">כל הקורסים</option>${st.courses.map(c => `<option value="${esc(c.id)}" ${ui.lumiScope === c.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>` : ''}
  <div class="chat" id="chat-log" role="log" aria-live="polite" aria-label="השיחה עם לומי" aria-busy="${ui.lumiBusy}">
    <div class="bubble bot"><span class="who">לומי</span><p>${ai.verified ? 'אפשר לשאול אותי על החומר שלך. אענה מתוך הסיכומים ואציין מאיזה כרטיס התשובה.' : 'במה אפשר לעזור היום?'}</p></div>
    ${ui.chat.map(m => bubble(m)).join('')}
    ${ui.lumiBusy ? '<div class="bubble bot"><span class="who">לומי</span><p>חושב על תשובה…</p></div>' : ''}
  </div>
  <div class="chips">${chips.map(([t, q]) => btn(esc(t), 'lumi-chip', q)).join('')}</div>
  <form id="chat-form" class="composer"><label for="message" class="sr-only">הודעה ללומי</label><textarea id="message" name="message" maxlength="2000" rows="1" placeholder="כתיבת הודעה ללומי…" required></textarea><button class="primary icon-btn" aria-label="שליחה" ${ui.lumiBusy ? 'disabled' : ''}>${icon('send')}</button></form>`;
}
function bubble(m) {
  if (m.mine) return `<div class="bubble mine"><span class="who">אני</span><p>${esc(m.text)}</p></div>`;
  const text = esc(m.text).replace(/\[(\d)\]/g, (all, n) => (m.sources?.[n - 1] ? `<span class="cite">[${n}]</span>` : all));
  const src = m.sources?.length ? `<p class="small"><b>מקורות:</b></p><ul class="small">${m.sources.map((s, i) => `<li><a href="#lesson/${esc(s.noteId)}/${s.card}">[${i + 1}] ${esc(s.label)}</a></li>`).join('')}</ul>` : '';
  return `<div class="bubble bot ${m.error ? 'error-bubble' : ''}"><span class="who">לומי${m.local ? ' · במכשיר' : ''}</span><p>${text}</p>${src}</div>`;
}

// ---------- Courses ----------
export function courses(st, ui) {
  const filter = ui.courseTab;
  const q = ui.search.trim().toLocaleLowerCase();
  let list = st.courses.filter(c => {
    const p = courseProgress(st, c.id);
    if (filter === 'archived') return c.archived;
    if (c.archived) return false;
    if (filter === 'done') return p.total > 0 && p.read === p.total;
    if (filter === 'active') return !(p.total > 0 && p.read === p.total);
    return true;
  });
  if (q) list = list.filter(c => (c.name + ' ' + c.instructor + ' ' + c.description).toLocaleLowerCase().includes(q) || st.notes.some(n => n.courseId === c.id && (n.title + ' ' + n.text).toLocaleLowerCase().includes(q)));
  const hits = q ? st.notes.filter(n => (n.title + ' ' + n.text).toLocaleLowerCase().includes(q)).slice(0, 20) : [];
  return `${head('הקורסים שלי', { action: `<button type="button" class="icon-btn primary" data-action="edit-course" aria-label="קורס חדש">${icon('plus')}</button>` })}
  ${seg('סינון קורסים', 'course-tab', [['all', 'הכל'], ['active', 'בתהליך'], ['done', 'הושלמו'], ['archived', 'בארכיון']], filter)}
  <label for="search" class="sr-only">חיפוש בקורסים ובסיכומים</label><input id="search" type="search" value="${esc(ui.search)}" placeholder="חיפוש בקורסים ובסיכומים" autocomplete="off">
  ${!st.courses.length ? `<div class="empty"><p>עוד אין קורסים. כל קורס מחזיק סיכומים, משימות, שאלות חזרה וחומרי לימוד.</p>${btn(icon('plus') + ' הוספת הקורס הראשון', 'edit-course', '', 'primary')}</div>`
    : list.length ? `<ul class="rows" aria-label="רשימת קורסים">${list.map(c => `<li>${courseRow(st, c)}</li>`).join('')}</ul>` : `<div class="empty">אין קורסים בתצוגה הזו.</div>`}
  ${hits.length ? `<h2 class="section-title">סיכומים שמתאימים לחיפוש</h2><ul class="rows">${hits.map(n => `<li><a class="row-link" href="#lesson/${esc(n.id)}">${tile(course(st, n.courseId), 'doc')}<span class="grow"><span class="title">${esc(n.title)}</span><span class="sub">${esc(courseName(st, n.courseId))}</span></span>${icon('chevron')}</a></li>`).join('')}</ul>` : ''}`;
}

function courseAttendance(st, c) {
  if (!c.lectures?.length) return '';
  const a = attendanceStats(st, c.id), waiting = unmarkedLectures(st, new Date(), 14).filter(x => x.course.id === c.id);
  const when = c.lectures.slice().sort((x, y) => x.day - y.day).map(l => `${WEEKDAYS[l.day]} ${l.time}`).join(', ');
  return `<section class="card c-${esc(c.color)}" aria-labelledby="attc-h"><h2 id="attc-h">נוכחות בהרצאות</h2>
    <p class="muted" style="margin-top:0">הרצאות: ${esc(when)}</p>
    ${a.marked ? `<p>הייתי ב-<b>${a.present}</b> מתוך ${a.marked} הרצאות שסומנו${a.madeUp ? ` · ${a.madeUp} הושלמו` : ''}</p>` : '<p>עוד לא סומנה נוכחות.</p>'}
    ${a.pending.length ? `<p><span class="badge">${a.pending.length === 1 ? 'הרצאה אחת להשלמה' : a.pending.length + ' הרצאות להשלמה'}</span></p><ul class="rows">${a.pending.map(r => { const t = st.tasks.find(x => x.id === r.taskId); return t ? `<li>${taskRow(st, t)}</li>` : `<li class="muted">${esc(shortDate(r.date))}</li>`; }).join('')}</ul>
      <div class="actions">${btn(icon('mic') + ' הקלטת הרצאה', 'go', '#record/' + c.id)}${btn(icon('sparkle') + ' לבקש מלומי סיכום', 'go', '#lumi')}</div>` : ''}
    ${waiting.length ? `<h3 class="small-title">לסימון</h3><ul class="rows att-list">${waiting.slice().reverse().map(x => attendanceRow(st, x, false)).join('')}</ul>` : ''}
  </section>`;
}
export function courseDetail(st, ui, id) {
  const c = course(st, id);
  if (!c) return notFound('הקורס לא נמצא. ייתכן שנמחק.');
  const p = courseProgress(st, id);
  const minutes = st.sessions.filter(s => s.courseId === id).reduce((a, s) => a + s.minutes, 0);
  const notes = st.notes.filter(n => n.courseId === id);
  const tasks = st.tasks.filter(t => t.courseId === id).sort((a, b) => Number(a.done) - Number(b.done) || (a.date || '9999').localeCompare(b.date || '9999'));
  const qs = st.questions.filter(q => q.courseId === id), due = reviewQueue(st, id).length;
  const terms = st.glossary.filter(g => g.courseId === id), mats = st.materials.filter(m => m.courseId === id);
  return `<div class="page-head"><a class="button icon-btn ghost" href="#courses" aria-label="חזרה לקורסים">${icon('back')}</a><div class="course-hero c-${esc(c.color)}" style="flex:1">${tile(c)}<div><h1 tabindex="-1" style="margin:0">${esc(c.name)}</h1><p class="muted" style="margin:0">${[c.instructor && 'מרצה: ' + esc(c.instructor), c.examDate && 'מבחן: ' + fmtDate(c.examDate), c.archived && 'בארכיון'].filter(Boolean).join(' · ') || 'קורס'}</p></div></div></div>
  ${c.description ? `<p>${esc(c.description)}</p>` : ''}
  <section class="card c-${esc(c.color)}" aria-labelledby="cov-h"><h2 id="cov-h">התקדמות בקורס</h2><p>${coverageText(p)}</p>${p.total ? progressBar(p.ratio, 'כיסוי חומר בקורס') : ''}<p class="muted">${formatMinutes(minutes)} למידה מתועדת · ${tasks.filter(t => !t.done).length} משימות פתוחות · ${qs.length} שאלות חזרה</p>
  <div class="actions">${btn(icon('timer') + ' התחלת זמן למידה', 'start-session', id, 'primary')}${btn(icon('edit') + ' עריכה', 'edit-course', id)}${btn(icon('archive') + (c.archived ? ' החזרה מארכיון' : ' העברה לארכיון'), 'archive-course', id)}${btn(icon('trash') + ' מחיקה', 'delete-course', id, 'danger')}</div></section>

  ${courseAttendance(st, c)}
  ${notes.length || st.questions.some(q => q.courseId === id) ? readinessCard(st, id) : ''}
  ${notes.length || st.questions.some(q => q.courseId === id) || st.glossary.some(g => g.courseId === id) ? `<nav class="learn-row" aria-label="לומדים בדרך אחרת">
    <a class="card learn-tile" href="#path/${esc(id)}">${icon('path')}<b>המסלול שלי</b></a>
    <a class="card learn-tile" href="#challenge/${esc(id)}">${icon('bolt')}<b>אתגר מהיר</b></a>
    <a class="card learn-tile" href="#games/${esc(id)}">${icon('cards')}<b>משחקי תרגול</b></a></nav>` : ''}
  <div class="page-head" style="margin-bottom:0"><h2 class="section-title">שיעורים וסיכומים</h2><div class="actions" style="margin:0">${btn(icon('plus') + ' סיכום', 'edit-note', id, '', 'aria-label="הוספת סיכום לקורס"')}${btn(icon('mic') + ' הקלטת הרצאה', 'go', '#record/' + id)}${btn(icon('download') + ' מ-Drive', 'drive-import', id, '', 'aria-label="ייבוא מ-Google Drive"')}</div></div>
  ${notes.length ? `<ul class="rows">${notes.map(n => { const np = noteProgress(st, n); return `<li><a class="row-link c-${esc(c.color)}" href="#lesson/${esc(n.id)}">${tile(c, 'doc')}<span class="grow"><span class="title">${esc(n.title)}</span><span class="sub">${np.total ? `${np.read} מתוך ${np.total} כרטיסים נקראו` : 'סיכום ריק'}</span>${np.total ? progressBar(np.ratio, 'התקדמות בשיעור ' + n.title) : ''}</span>${icon('chevron')}</a></li>`; }).join('')}</ul>` : `<div class="empty"><p>אין עדיין שיעורים. דרכים להתחיל:</p><ul style="text-align:start"><li><b>סיכום</b> - כותבים או מדביקים טקסט, מצלמים דפים, או מייבאים PDF, מצגת PowerPoint, TXT או Markdown.</li><li><b>הקלטת הרצאה</b> - מקליטים בכיתה, והתמלול הופך לשיעור.</li><li><b>מ-Drive</b> - מסמך או מצגת מ-Google Drive.</li><li>אחר כך, בתוך השיעור, <b>לומי</b> יכול ליצור ממנו סיכום מסודר, מצגת או פודקאסט.</li></ul></div>`}

  <div class="page-head" style="margin-bottom:0"><h2 class="section-title">משימות ומועדים</h2>${btn(icon('plus') + ' משימה', 'new-task-course', id, '', 'aria-label="הוספת משימה לקורס"')}</div>
  ${tasks.length ? `<ul class="timeline">${tasks.map(t => timelineItem(st, t)).join('')}</ul>` : '<div class="empty">אין משימות לקורס הזה.</div>'}

  <section class="card"><div class="page-head" style="margin:0"><h2 style="margin:0">שאלות חזרה</h2>${btn(icon('plus') + ' שאלה', 'edit-question', id, '', 'aria-label="הוספת שאלת חזרה"')}</div>
  <p>${qs.length ? `${qs.length} שאלות · ${due} ממתינות לחזרה היום` : 'אין עדיין שאלות. שאלה טובה בודקת הבנה של רעיון אחד.'}</p>
  ${qs.length ? `<div class="actions">${btn(icon('repeat') + ' תרגול הקורס', 'start-quiz', id, 'primary')}</div><details><summary>כל השאלות (${qs.length})</summary>${qs.map(q => `<div class="item"><h3>${esc(q.prompt)}</h3><p class="muted">חזרה הבאה: ${reviewDue(st, q.id) ? shortDate(reviewDue(st, q.id)) : 'טרם תורגלה'}</p><div class="actions">${btn('עריכה', 'edit-question-existing', q.id)}${btn('מחיקה', 'delete-question', q.id, 'danger')}</div></div>`).join('')}</details>` : ''}</section>

  <details class="card"><summary>מילון מושגים (${terms.length})</summary>${btn(icon('plus') + ' מושג', 'edit-term', id, '', 'aria-label="הוספת מושג למילון"')}${terms.map(g => `<div class="item"><h3>${esc(g.term)} ${g.original ? `<span dir="auto" class="muted">(${esc(g.original)})</span>` : ''}</h3><p>${esc(g.definition)}</p><div class="actions">${btn('עריכה', 'edit-term-existing', g.id)}${btn('מחיקה', 'delete-term', g.id, 'danger')}</div></div>`).join('') || '<p class="muted">אין מושגים.</p>'}</details>

  <details class="card"><summary>חומרי לימוד וקבצים (${mats.length})</summary>${btn(icon('plus') + ' חומר לימוד', 'edit-material', id, '', 'aria-label="הוספת חומר לימוד"')}${mats.map(m => `<div class="item"><h3>${esc(m.title)}</h3><p class="muted">${m.kind === 'link' ? 'קישור חיצוני' : 'קובץ שמור במכשיר' + (m.filename ? ' · ' + esc(m.filename) : '')}</p><div class="actions">${btn(m.kind === 'link' ? icon('link') + ' פתיחה' : icon('download') + ' הורדה', 'open-material', m.id)}${btn('מחיקה', 'delete-material', m.id, 'danger')}</div></div>`).join('') || '<p class="muted">אין חומרים. קבצים שמורים כאן להורדה. כדי ללמוד מ-PDF, מייבאים אותו כסיכום (בכפתור "סיכום").</p>'}</details>`;
}
function notFound(text) {
  return `${head('לא נמצא', { back: '#courses' })}<div class="empty">${esc(text)}</div>`;
}

// ---------- Lesson ----------
function toolsCard(n, ui) {
  const ai = ui.ai.verified;
  return `<section class="card" aria-labelledby="tools-h"><h2 id="tools-h">יצירה וייצוא מהשיעור</h2>
    <div class="actions">${ai ? btn('לומי: סיכום', 'ai-summary', n.id, 'primary') + btn('לומי: מצגת', 'ai-slides', n.id) + btn(icon('headphones') + ' לומי: פודקאסט', 'ai-podcast', n.id) : btn('מצגת מהסיכום', 'ai-slides', n.id)}${btn(icon('download') + ' PowerPoint', 'export-pptx', n.id)}${btn(icon('doc') + ' הדפסה / PDF', 'go', '#print/' + n.id)}${btn(icon('book') + ' שליחה ל-NotebookLM', 'send-notebooklm', n.id)}</div>
    <p class="hint">"שליחה ל-NotebookLM" שומרת את השיעור כמסמך Google בתיקיית StudyFlow ב-Drive, ומשם מוסיפים אותו כמקור במחברת. ${ai ? 'כל יצירה של לומי נשמרת כשיעור חדש באותו קורס. המקור לא משתנה.' : '"מצגת מהסיכום" נבנית במכשיר לפי מבנה הסיכום, בלי AI. סיכום ופודקאסט דורשים את לומי החכם, שפעיל כשיש אינטרנט.'}</p></section>`;
}

export function lesson(st, ui, noteId) {
  const n = st.notes.find(x => x.id === noteId);
  if (!n) return notFound('הסיכום לא נמצא. ייתכן שנמחק.');
  const c = course(st, n.courseId), cards = noteCards(n), np = noteProgress(st, n);
  const idx = Math.min(ui.card, Math.max(0, cards.length - 1)), card = cards[idx];
  const read = new Set(st.reads.filter(r => r.noteId === n.id).map(r => r.card));
  const tab = ui.lessonTab;
  let body = '';
  if (!cards.length) body = `<div class="empty">הסיכום ריק. ${btn('עריכת הסיכום', 'edit-note-existing', n.id, 'primary')}</div>`;
  else if (tab === 'slides') {
    const sp = ui.speech, playing = sp.noteId === n.id && sp.playing;
    body = `<article class="slide ${read.has(card.id) ? 'read' : ''}" aria-labelledby="card-title" aria-roledescription="כרטיס" tabindex="-1" id="card">
      <h2 id="card-title">${esc(card.title || n.title)}</h2>${formatBody(card.body)}</article>
    <div class="pager card" style="padding:.4rem .6rem">${btn(icon('back'), 'card-prev', '', 'icon-btn', `aria-label="הכרטיס הקודם" ${idx === 0 ? 'disabled' : ''}`)}<output aria-live="polite">כרטיס ${idx + 1} מתוך ${cards.length}</output>${idx < cards.length - 1 ? btn(icon('chevron'), 'card-next', '', 'icon-btn', 'aria-label="הכרטיס הבא (מסמן את הנוכחי כנקרא)"') : btn(icon('check') + ' סיום', 'card-finish', '', 'primary', 'aria-label="סיום השיעור וסימון הכרטיס האחרון כנקרא"')}</div>
    <section class="card player hide-in-focus-not" aria-labelledby="player-h">
      <div class="player-head">${icon('headphones')}<h2 id="player-h" style="margin:0;font-size:1.05rem">הקראה בעברית</h2></div>
      ${progressBar((idx + (read.has(card.id) ? 1 : 0)) / cards.length, 'מיקום בשיעור')}
      <p class="muted small" style="margin:.3rem 0 0">${np.read} מתוך ${np.total} כרטיסים נקראו${sp.error ? ' · ' + esc(sp.error) : ''}</p>
      <div class="controls">
        ${btn(icon('prev'), 'card-prev', '', 'icon-btn', `aria-label="כרטיס קודם" ${idx === 0 ? 'disabled' : ''}`)}
        <button type="button" class="play" data-action="${playing ? 'speech-pause' : 'speech-play'}" aria-label="${playing ? 'השהיית ההקראה' : 'הקראת הכרטיס'}">${icon(playing ? 'pause' : 'play')}</button>
        ${btn(icon('next'), 'card-next', '', 'icon-btn', `aria-label="כרטיס הבא" ${idx >= cards.length - 1 ? 'disabled' : ''}`)}
        ${btn(`${st.settings.speechRate}×`, 'speech-rate', '', '', `aria-label="מהירות הקראה ${st.settings.speechRate}. לחיצה משנה את המהירות"`)}
      </div>
      <label class="check"><input type="checkbox" id="continuous" ${st.settings.continuous ? 'checked' : ''}> האזנה רציפה - מעבר אוטומטי לכרטיס הבא (מתאים לנסיעה או לאימון)</label>
      <div class="actions">${btn(icon('check') + (read.has(card.id) ? ' סימון כלא נקרא' : ' סימון כנקרא'), 'toggle-read', '', '')}${btn(icon('focus') + (ui.focus ? ' יציאה ממצב מיקוד' : ' מצב מיקוד'), 'focus-mode', '', '', `aria-pressed="${ui.focus}"`)}<a class="button" href="#map/${esc(n.id)}">${icon('map')} מפת מושגים</a>${btn(icon('mic') + (ui.voice.on ? ' הפסקת פקודות קוליות' : ' פקודות קוליות'), 'voice-toggle', '', ui.voice.on ? 'primary' : '', `aria-pressed="${ui.voice.on}"`)}</div>
      ${ui.voice.on ? `<p class="small" role="status">מקשיב. אפשר לומר: "הבא", "הקודם", "הקרא", "עצור", "מהר יותר", "לאט יותר", "סמן כנקרא", "סיום". ${ui.voice.heard ? 'שמעתי: ' + esc(ui.voice.heard) : ''}</p>` : ui.voice.error ? `<p class="small error">${esc(ui.voice.error)}</p>` : ''}
    </section>`;
  } else if (tab === 'text') {
    body = `<section class="card"><div class="actions">${btn(icon('edit') + ' עריכה', 'edit-note-existing', n.id)}${btn('הצעת שינויים ובדיקה', 'review-note', n.id)}${ui.ai.verified ? btn('לומי: הצעת שיפור', 'ai-improve', n.id, 'primary') : ''}${btn('גרסאות קודמות', 'note-versions', n.id)}${btn(icon('trash') + ' מחיקה', 'delete-note', n.id, 'danger')}</div>
      <p class="muted small">עודכן ${new Date(n.updatedAt).toLocaleString('he-IL')} · ${n.versions?.length || 0} גרסאות שמורות. שינוי מוצע אף פעם לא מחליף את הסיכום בלי אישור.</p></section>
      <article class="card" aria-label="הסיכום המלא">${cards.map((cd, i) => `<h2 style="margin-top:${i ? '1.2rem' : 0}">${esc(cd.title || n.title)}</h2>${formatBody(cd.body)}`).join('')}</article>`;
  } else {
    const qs = st.questions.filter(q => q.courseId === n.courseId);
    body = `${teachCard(n, cards, idx, ui)}${quizCard(st, ui)}
    <section class="card"><h2>שאלות חזרה בקורס</h2><p>${qs.length ? `${qs.length} שאלות · ${reviewQueue(st, n.courseId).length} ממתינות היום` : 'אין עדיין שאלות לקורס הזה.'}</p>
    <div class="actions">${qs.length ? btn(icon('repeat') + ' תרגול עכשיו', 'start-quiz', n.courseId, 'primary') : ''}${btn(icon('plus') + ' שאלה מהכרטיס', 'edit-question', n.courseId)}${btn((ui.ai.verified ? 'לומי: הצעת שאלות מהכרטיס' : 'שאלות מהכרטיס'), 'ai-questions', n.id)}</div></section>`;
  }
  const kindLabel = { slides: 'מצגת', podcast: 'פודקאסט שלומי כתב', import: 'יובא מקובץ', lecture: 'תמלול הרצאה' }[n.kind];
  return `${head(`למידה - ${esc(c?.name || '')}`, { back: '#course/' + esc(n.courseId), sub: esc(n.title) + (kindLabel ? ` · <span class="badge">${kindLabel}</span>` : '') })}
  ${seg('תצוגת השיעור', 'lesson-tab', [['slides', 'מצגת'], ['text', 'סיכום'], ['quiz', 'תרגול']], tab)}${body}${cards.length ? toolsCard(n, ui) : ''}`;
}

function teachCard(n, cards, idx, ui) {
  const t = ui.teach, pick = cards.find(c => c.id === t.card) || cards[idx];
  const f = t.feedback && t.noteId === n.id && t.forCard === pick.id ? t.feedback : null;
  const list = (title, items, cls = '') => items.length ? `<h3 class="small" style="margin:.7rem 0 .2rem">${title}</h3><ul class="${cls}">${items.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
  return `<section class="card" aria-labelledby="teach-h"><h2 id="teach-h">למד את לומי</h2>
  <p class="muted small">מסבירים במילים שלך נושא מהשיעור, ולומי בודק מה כיסית, מה חסר ומה צריך לתקן - רק לפי הסיכום. ככה רואים אם באמת הבנת.</p>
  ${!ui.ai.verified ? '<p class="hint">לומי החכם לא זמין כרגע, אז הבדיקה נעשית במכשיר: לפי מילות המפתח של הכרטיס.</p>' : ''}<label for="teach-card">הנושא</label><select id="teach-card">${cards.map((c, i) => `<option value="${esc(c.id)}" ${c.id === pick.id ? 'selected' : ''}>${i + 1}. ${esc(c.title || n.title)}</option>`).join('')}</select>
  <label for="teach-text">ההסבר שלך</label><textarea id="teach-text" rows="5" maxlength="4000" aria-describedby="teach-hint">${esc(t.text)}</textarea>
  <p class="hint" id="teach-hint">לפחות משפט אחד. אפשר גם להכתיב בקול.</p>
  <div class="actions">${btn((t.busy ? 'לומי בודק…' : 'בדיקת ההסבר'), 'teach-check', n.id, 'primary', t.busy ? 'disabled' : '')}${btn(icon('mic') + (t.dictating ? ' עצירת הכתבה' : ' הכתבה'), 'teach-dictate', '', '', `aria-pressed="${Boolean(t.dictating)}"`)}${t.text || f ? btn('ניקוי', 'teach-clear') : ''}</div>
  <div aria-live="polite">${t.error ? `<p class="error">${esc(t.error)}</p>` : ''}${f ? `<div class="teach-result">${list('מה כיסית נכון', f.covered)}${list('מה חסר', f.missing)}${list('מה צריך לתקן', f.wrong, 'warn-text')}${f.question ? `<h3 class="small" style="margin:.7rem 0 .2rem">שאלת המשך</h3><p>${esc(f.question)}</p>` : ''}${!f.missing.length && !f.wrong.length ? `<p><b>${f.local ? 'כיסית את כל חלקי הכרטיס.' : 'ההסבר מלא לפי הסיכום.'}</b></p>` : ''}<p class="muted small">${f.local ? `${t.aiError ? 'לומי החכם לא ענה (' + esc(t.aiError) + '), אז ' : ''}נבדק במכשיר לפי מילות המפתח של הכרטיס "${esc(pick.title || n.title)}". בדיקה כזו מראה מה כוסה ומה חסר, אבל לא מזהה טעויות.` : `נבדק על ידי ${esc(t.via || 'לומי')} מול הכרטיס "${esc(pick.title || n.title)}".`}</p></div>` : ''}</div></section>`;
}
export function quizCard(st, ui) {
  const q = ui.quiz && st.questions.find(x => x.id === ui.quiz.id);
  if (!q) return '';
  return `<section class="card reco" aria-labelledby="quiz-q"><p class="muted" style="margin:0">${esc(courseName(st, q.courseId))} · שאלה ${ui.quiz.n}</p><h2 id="quiz-q">${esc(q.prompt)}</h2>
  ${ui.revealed ? `<div class="card" style="box-shadow:none"><p class="note-body" style="margin:0">${esc(q.answer)}</p></div><p>איך הלך?</p><div class="actions">${btn(icon('check') + ' ידעתי', 'grade-correct', '', 'primary')}${btn(icon('repeat') + ' צריך לחזור על זה', 'grade-wrong')}${btn('סיום התרגול', 'end-quiz', '', 'ghost')}</div>`
    : `<div class="actions">${btn('הצגת התשובה', 'reveal', '', 'primary')}${btn('סיום התרגול', 'end-quiz', '', 'ghost')}</div>`}</section>`;
}

// ---------- Practice ----------
export function practice(st, ui) {
  const due = reviewQueue(st);
  return `${head('תרגול וחזרה', { back: '#more', sub: 'שאלות שכתבת מתוך החומר. הדירוג העצמי קובע מתי השאלה חוזרת (1, 3, 7, 14, 30 ימים).' })}
  ${quizCard(st, ui)}
  ${ui.quiz ? '' : `<section class="card"><p>${st.questions.length ? `${due.length} שאלות ממתינות לחזרה היום מתוך ${st.questions.length}.` : 'אין עדיין שאלות חזרה.'}</p><div class="actions">${st.questions.length ? btn(icon('repeat') + ' התחלת סבב חזרה', 'start-quiz', '', 'primary') : ''}${btn(icon('plus') + ' שאלה חדשה', 'edit-question', '')}</div></section>`}
  ${st.courses.map(c => { const qs = st.questions.filter(q => q.courseId === c.id); return qs.length ? `<details class="card c-${esc(c.color)}"><summary>${esc(c.name)} (${qs.length})</summary>${qs.map(q => `<div class="item"><h3>${esc(q.prompt)}</h3><p class="muted">חזרה הבאה: ${reviewDue(st, q.id) ? shortDate(reviewDue(st, q.id)) : 'טרם תורגלה'} · ${st.reviews.filter(r => r.questionId === q.id && r.correct).length}/${st.reviews.filter(r => r.questionId === q.id).length} נענו נכון</p><div class="actions">${btn('עריכה', 'edit-question-existing', q.id)}${btn('מחיקה', 'delete-question', q.id, 'danger')}</div></div>`).join('')}</details>` : ''; }).join('')}`;
}

// ---------- Planner ----------
function timelineItem(st, t) {
  return `<li class="${t.done ? 'done' : ''}"><button type="button" class="tick" data-action="toggle-task" data-id="${esc(t.id)}" aria-pressed="${t.done}" aria-label="${t.done ? 'סימון כלא בוצע' : 'סימון כבוצע'}: ${esc(t.title)}">${t.done ? icon('check') : ''}</button>${taskRow(st, t)}</li>`;
}
export function plan(st, ui) {
  const view = ui.planView;
  let body = '';
  if (view === 'day') {
    const d = ui.planDate, items = dayItems(st, d);
    const exams = st.courses.filter(c => c.examDate === d && !c.archived);
    const planned = items.filter(t => !t.done && t.kind !== 'break').reduce((a, t) => a + t.minutes, 0);
    const unplanned = st.tasks.filter(t => !t.done && !t.planned && !(t.date === d));
    body = `<div class="pager">${btn(icon('back'), 'day-prev', '', 'icon-btn', 'aria-label="היום הקודם"')}<h2 style="margin:0;text-align:center">${fmtDate(d)}${d === today() ? ' · היום' : ''}</h2>${btn(icon('chevron'), 'day-next', '', 'icon-btn', 'aria-label="היום הבא"')}</div>
    ${d !== today() ? `<div class="actions" style="justify-content:center">${btn('חזרה להיום', 'day-today')}</div>` : ''}
    <div class="card day-total"><span style="display:flex;gap:.5rem;align-items:center">${icon('target')} זמן לימוד מתוכנן</span><b>${formatMinutes(planned)}</b></div>
    ${exams.map(c => `<div class="card c-${esc(c.color)}" style="display:flex;gap:.7rem;align-items:center">${tile(c, 'exam')}<b>מבחן: ${esc(c.name)}</b></div>`).join('')}
    ${(() => { const ls = todayLectures(st, d); return ls.length ? `<ul class="rows" aria-label="הרצאות ביום הזה">${ls.map(x => `<li><a class="row-link c-${esc(x.course.color)}" href="#course/${esc(x.course.id)}">${tile(x.course)}<span class="grow"><span class="title">הרצאה: ${esc(x.course.name)}</span><span class="sub">${esc(x.time)}${x.mark ? (x.mark.present ? ' · הייתי' : ' · פספסתי') : ''}</span></span>${icon('chevron')}</a></li>`).join('')}</ul>` : ''; })()}
    ${items.length ? `<ul class="timeline" aria-label="המשימות של היום">${items.map(t => timelineItem(st, t)).join('')}</ul>` : '<div class="empty">אין משהו מתוכנן ליום הזה.</div>'}
    <div class="actions">${btn(icon('plus') + ' הוספה ליום הזה', 'task-on-date', d, 'primary')}${btn(icon('coffee') + ' הפסקה', 'break-on-date', d)}</div>
    ${unplanned.length ? `<h2 class="section-title">ממתינות לשיבוץ</h2><ul class="rows">${unplanned.map(t => `<li style="display:flex;gap:.5rem;align-items:center">${taskRow(st, t)}${btn('שיבוץ ליום הזה', 'plan-here', t.id)}</li>`).join('')}</ul>` : ''}`;
  } else if (view === 'week') {
    const days = weekDates(ui.week);
    body = `<div class="pager">${btn(icon('back'), 'week-prev', '', 'icon-btn', 'aria-label="השבוע הקודם"')}<h2 style="margin:0">${shortDate(days[0])} - ${shortDate(days[6])}</h2>${btn(icon('chevron'), 'week-next', '', 'icon-btn', 'aria-label="השבוע הבא"')}</div>
    ${ui.week ? `<div class="actions" style="justify-content:center">${btn('השבוע הנוכחי', 'week-now')}</div>` : ''}
    <div class="week">${days.map(d => { const items = dayItems(st, d); const mins = items.filter(t => !t.done && t.kind !== 'break').reduce((a, t) => a + t.minutes, 0); return `<section class="card" aria-labelledby="w-${d}"><div class="page-head" style="margin:0"><h3 id="w-${d}" style="margin:0">${fmtDate(d)}${d === today() ? ' · היום' : ''}</h3>${btn(icon('plus'), 'task-on-date', d, 'icon-btn', `aria-label="הוספה ל${fmtDate(d)}"`)}</div><p class="muted small">${items.length ? `${items.length} פריטים · ${formatMinutes(mins)}` : 'פנוי'}</p>${items.length ? `<ul class="timeline">${items.map(t => timelineItem(st, t)).join('')}</ul>` : ''}</section>`; }).join('')}</div>`;
  } else {
    const m = monthGrid(ui.month);
    const title = new Date(m.year, m.month, 1).toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    const names = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
    body = `<div class="pager">${btn(icon('back'), 'month-prev', '', 'icon-btn', 'aria-label="החודש הקודם"')}<h2 style="margin:0">${title}</h2>${btn(icon('chevron'), 'month-next', '', 'icon-btn', 'aria-label="החודש הבא"')}</div>
    <table class="month"><caption class="sr-only">לוח ${title}. בחירת יום פותחת את התוכנית שלו.</caption><thead><tr>${names.map(n => `<th scope="col">${n}</th>`).join('')}</tr></thead><tbody>${m.weeks.map(w => `<tr>${w.map(d => { if (!d) return '<td></td>'; const items = dayItems(st, d).filter(t => !t.done); const deadlines = st.tasks.filter(t => !t.done && t.date === d).length; const exam = st.courses.some(c => c.examDate === d && !c.archived); const label = `${fmtDate(d)}: ${items.length ? items.length + ' פריטים פתוחים' : 'פנוי'}${deadlines ? ', ' + deadlines + ' הגשות' : ''}${exam ? ', מבחן' : ''}`; return `<td><button type="button" class="${d === today() ? 'today' : ''}" data-action="pick-day" data-id="${d}" aria-label="${label}"><span>${+d.slice(8)}</span><span class="dots" aria-hidden="true">${exam ? '★' : ''}${'•'.repeat(Math.min(3, items.length))}</span></button></td>`; }).join('')}</tr>`).join('')}</tbody></table>
    <p class="muted small">• פריט פתוח ★ מבחן</p>`;
  }
  return `${head('התוכנית שלי', { action: `<button type="button" class="icon-btn primary" data-action="task-on-date" data-id="${view === 'day' ? ui.planDate : ''}" aria-label="משימה חדשה">${icon('plus')}</button>` })}
  ${seg('טווח התוכנית', 'plan-view', [['day', 'היום'], ['week', 'השבוע'], ['month', 'החודש']], view)}${st.courses.length ? autoPlanCard(st) + body : `<div class="empty">כדי לתכנן צריך קודם קורס. ${btn(icon('plus') + ' הוספת קורס', 'edit-course', '', 'primary')}</div>${view === 'day' ? '' : ''}`}`;
}

function autoPlanCard(st) {
  const ex = upcomingExams(st).filter(e => e.days <= 60);
  const autos = st.tasks.filter(t => t.auto && !t.done && t.planned >= today()).length;
  const text = ex.length
    ? `${ex.length === 1 ? 'מבחן אחד' : ex.length + ' מבחנים'} ב-60 הימים הקרובים. הקרוב: ${esc(courseName(st, ex[0].courseId))}, ${ex[0].days === 1 ? 'מחר' : 'בעוד ' + ex[0].days + ' ימים'}.`
    : 'אין מבחנים ב-60 הימים הקרובים. מוסיפים תאריך מבחן בעריכת הקורס, או משימה מסוג מבחן.';
  return `<section class="card" aria-labelledby="auto-h"><div style="display:flex;gap:.7rem;align-items:center">${tile({ color: 'purple' }, 'target')}<div class="grow"><h2 id="auto-h" style="margin:0">תכנון אוטומטי</h2><p class="muted small" style="margin:0">${text}${autos ? ` ${autos} מפגשים אוטומטיים כבר בתוכנית.` : ''}</p></div></div>
  ${ex.length ? `<label class="check"><input type="checkbox" id="shabbat" ${st.settings.shabbat ? 'checked' : ''}> בלי לימוד בשבת</label><div class="actions">${btn(icon('calendar') + (autos ? ' עדכון התכנון' : ' לתכנן לי לפני המבחנים'), 'auto-plan', '', 'primary')}${autos ? btn('הסרת התכנון האוטומטי', 'auto-plan-clear') : ''}</div>` : ''}</section>`;
}
export function autoPlanPreview(st, p) {
  const by = {};
  for (const s of p.sessions) (by[s.date] ||= []).push(s);
  const total = p.sessions.reduce((a, s) => a + s.minutes, 0);
  return `<p>${p.sessions.length ? `${p.sessions.length} מפגשי לימוד, ${formatMinutes(total)} בסך הכל. כל יום עד ${formatMinutes(st.settings.dailyGoal)} (היעד היומי), כולל מה שכבר מתוכנן.` : 'לא נמצא זמן פנוי לשיבוץ.'}</p>
  <p class="hint">הזמן מוערך מהחומר עצמו: כ-2 דקות לכל כרטיס שלא נקרא וכ-2 דקות לכל שאלה שעוד לא נענתה נכון. ביום שלפני כל מבחן יש חזרה.${p.replaced.length ? ` ${p.replaced.length} מפגשים אוטומטיים קודמים שלא בוצעו יוחלפו. משימות שהוספת בעצמך נשארות.` : ''}</p>
  ${p.shortfall.map(x => `<p class="warn-text" role="note"><b>חסר זמן:</b> ב${esc(courseName(st, x.courseId))} חסרות כ-${formatMinutes(x.minutes)} עד המבחן ב-${shortDate(x.exam)}. אפשר להגדיל את היעד היומי בהגדרות.</p>`).join('')}
  ${p.skipped.map(x => `<p class="muted" role="note">${esc(courseName(st, x.courseId))}: ${esc(x.reason)}</p>`).join('')}
  ${Object.entries(by).map(([d, list]) => `<h3 class="small" style="margin:.8rem 0 .2rem">${fmtDate(d)}</h3><ul class="plain">${list.map(s => `<li>${esc(s.title)} · ${s.minutes} דקות</li>`).join('')}</ul>`).join('')}`;
}
export function readinessCard(st, courseId) {
  const r = readiness(st, courseId), a = r.answers, cov = r.coverage;
  const rows = [
    ['כיסוי החומר', cov.total ? `${pct(cov.ratio)} (${cov.read} מתוך ${cov.total} כרטיסים נקראו)` : 'אין כרטיסים'],
    ['שאלות שתורגלו', a.total ? `${a.practiced} מתוך ${a.total}` : 'אין שאלות'],
    ['נענו נכון בפעם האחרונה', a.total ? `${a.mastered} מתוך ${a.total}` : '-'],
    ['עבודה שנשארה (הערכה)', r.estimate ? formatMinutes(r.estimate) : 'לא נשארה עבודה בחומר הקיים'],
  ];
  if (r.exam) rows.push(['מתוכנן עד המבחן', r.planned ? formatMinutes(r.planned) : 'אין עדיין']);
  return `<section class="card" aria-labelledby="ready-h-${esc(courseId)}"><h2 id="ready-h-${esc(courseId)}">${r.exam ? `מוכנות למבחן · ${r.exam.days === 1 ? 'מחר' : 'בעוד ' + r.exam.days + ' ימים'}` : 'מוכנות'}</h2>
  <dl class="facts">${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('')}</dl>
  <p class="hint">המספרים מבוססים רק על מה שתועד: כרטיסים שנקראו ותשובות בתרגול. זו לא תחזית ציון.${!a.total ? ' כדי למדוד שליטה צריך שאלות חזרה - לומי יכול להציע אותן מתוך שיעור.' : ''}</p>
  ${r.exam && r.estimate > r.planned ? `<div class="actions">${btn(icon('calendar') + ' תכנון אוטומטי', 'go', 'plan')}</div>` : ''}</section>`;
}

// ---------- Lecture recording ----------
export const clock = ms => { const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
export function recordView(st, ui, courseId) {
  const c = st.courses.find(x => x.id === courseId);
  if (!c) return `<div class="page-head"><h1 tabindex="-1">הקלטת הרצאה</h1></div><section class="card"><p>הקורס לא נמצא.</p><div class="actions">${btn('לקורסים', 'go', '#courses')}</div></section>`;
  const R = ui.rec, mine = R.courseId === courseId;
  const segs = mine ? R.segments : [], ok = segs.filter(x => x.status === 'done').length, bad = segs.filter(x => x.status === 'error').length, wait = segs.filter(x => x.status !== 'done' && x.status !== 'error').length;
  const head = `<div class="page-head"><a class="button icon-btn ghost" href="#course/${esc(c.id)}" aria-label="חזרה לקורס">${icon('back')}</a><div style="flex:1"><h1 tabindex="-1" style="margin:0">הקלטת הרצאה</h1><p class="muted" style="margin:0">${esc(c.name)}</p></div></div>`;
  const cloud = ui.media.transcribe && ui.media.recorder, phone = ui.media.live, OD = ui.media.ondevice || {}, device = ui.media.recorder && OD.support;
  if (!cloud && !phone && !device) return `${head}<section class="card"><p>${!ui.media.recorder ? 'הדפדפן הזה לא תומך בהקלטה ולא בזיהוי דיבור.' : ui.ai.verified ? 'התמלול לא מוגדר בשרת, וזיהוי הדיבור של הטלפון לא זמין בדפדפן הזה.' : 'התמלול בענן צריך התחברות לחשבון וחיבור לאינטרנט, וזיהוי הדיבור של הטלפון לא זמין בדפדפן הזה.'}</p></section>`;
  if (mine && (R.state === 'recording' || R.state === 'finishing' || R.state === 'review')) {
    const live = segs.filter(x => x.text).map(x => x.text).join(' ');
    if (R.mode === 'live') {
      const phrases = segs.reduce((a, x) => a + (x.count || 0), 0);
      return `${head}<section class="card rec-card" aria-labelledby="rec-h">
      <h2 id="rec-h">${R.state === 'recording' ? '<span class="rec-dot" aria-hidden="true"></span>תמלול חי' : 'התמלול הסתיים'}</h2>
      <p class="rec-time" role="timer" aria-live="off" id="rec-time">${clock(R.elapsed)}</p>
      <p>${esc(R.title)}</p>
      <p class="muted">${phrases} משפטים זוהו. אין הקלטה - רק טקסט.</p>
      ${R.warning ? `<p class="warn-text" role="alert">${esc(R.warning)}</p>` : ''}
      <div class="actions">${R.state === 'recording' ? btn(icon('stop') + ' סיום התמלול', 'rec-stop', '', 'primary big') : btn(icon('check') + ' שמירת התמלול כשיעור', 'rec-save', '', 'primary') + btn('מחיקה בלי לשמור', 'rec-discard')}</div>
      ${R.state === 'recording' ? '<p class="hint">כדאי להניח את הטלפון קרוב למרצה. המסך נשאר דלוק - אל תעברו לאפליקציה אחרת.</p>' : ''}
    </section>
    <section class="card" aria-labelledby="rec-live-h"><h2 id="rec-live-h">התמלול עד עכשיו</h2><p class="rec-live">${esc(live.length > 1200 ? '…' + live.slice(-1200) : live) || '<span class="muted">מחכה לדיבור…</span>'}${R.state === 'recording' ? ` <span class="muted" id="rec-interim"></span>` : ''}</p></section>`;
    }
    return `${head}<section class="card rec-card" aria-labelledby="rec-h">
      ${R.state === 'finishing' ? `<div class="lumi-row" style="margin:0">${lumi(56, 'think')}</div>` : ''}
      <h2 id="rec-h">${R.state === 'recording' ? '<span class="rec-dot" aria-hidden="true"></span>מקליט' : R.state === 'finishing' ? 'מסיים את התמלול…' : 'ההקלטה הסתיימה'}</h2>
      <p class="rec-time" role="timer" aria-live="off" id="rec-time">${clock(R.elapsed)}</p>
      <p>${esc(R.title)}</p>
      <p class="muted" aria-live="polite">${ok} קטעים תומללו${wait ? `, ${wait} בתהליך` : ''}${bad ? `, <b class="warn-text">${bad} נכשלו</b>` : ''}.</p>
      ${R.warning ? `<p class="warn-text" role="alert">${esc(R.warning)}</p>` : ''}
      <div class="actions">${R.state === 'recording' ? btn(icon('stop') + ' סיום ההקלטה', 'rec-stop', '', 'primary big') : ''}${bad ? btn('ניסיון חוזר לקטעים שנכשלו', 'rec-retry') : ''}${R.state === 'review' ? btn(icon('check') + ' שמירת התמלול כשיעור', 'rec-save', '', 'primary') + btn('מחיקה בלי לשמור', 'rec-discard') : ''}</div>
      ${R.state === 'recording' ? '<p class="hint">המסך נשאר דלוק. אל תעברו לאפליקציה אחרת ואל תנעלו את הטלפון - באייפון ההקלטה נעצרת כשהאפליקציה יורדת לרקע.</p>' : ''}
    </section>
    ${live ? `<section class="card" aria-labelledby="rec-live-h"><h2 id="rec-live-h">התמלול עד עכשיו</h2><p class="rec-live">${esc(live.length > 1200 ? '…' + live.slice(-1200) : live)}</p></section>` : ''}`;
  }
  const def = 'הרצאה ' + new Date().toLocaleDateString('he-IL');
  const pick = [R.mode, cloud ? 'cloud' : '', device && OD.state === 'ready' ? 'device' : '', phone ? 'live' : '', 'device'].find(m => m && ({ cloud, live: phone, device })[m]);
  const mb = n => Math.round(n / 1e6);
  const odStatus = OD.state === 'ready' ? `<span class="badge ok">המודל מותקן במכשיר</span> ${btn('מחיקת המודל', 'ondevice-remove', '', 'ghost small')}`
    : OD.state === 'downloading' ? `<progress max="100" value="${OD.total ? Math.round(OD.loaded / OD.total * 100) : 0}" aria-label="הורדת המודל העברי"></progress><span class="small" role="status">מוריד את המודל: ${mb(OD.loaded)} מתוך ${OD.total ? mb(OD.total) : 165}MB. אפשר להמשיך להשתמש באפליקציה.</span>`
    : `${btn(icon('download') + ' הורדת המודל (בערך 165MB)', 'ondevice-download')}${OD.error ? `<span class="small warn-text" role="alert">${esc(OD.error)}</span>` : '<span class="small muted">מומלץ להוריד ב-Wi-Fi. ההורדה חד פעמית.</span>'}`;
  return `${head}<section class="card" aria-labelledby="rec-setup-h"><h2 id="rec-setup-h">לפני שמתחילים</h2>
    <label for="rec-title">שם השיעור</label><input id="rec-title" maxlength="200" value="${esc(mine && R.title ? R.title : def)}">
    <fieldset class="choice"><legend>איך לתמלל</legend>
      ${cloud ? `<label class="check"><input type="radio" name="rec-mode" value="cloud" ${pick === 'cloud' ? 'checked' : ''}> <span><b>הקלטה ותמלול בענן</b><br><span class="muted small">תמלול מדויק ושלם יותר, דורש אינטרנט. כל 4 דקות הקטע נשלח לתמלול בעברית ומיד אחר כך נמחק.</span></span></label>` : ''}
      ${phone ? `<label class="check"><input type="radio" name="rec-mode" value="live" ${pick === 'live' ? 'checked' : ''}> <span><b>תמלול חי מהטלפון</b><br><span class="muted small">בזיהוי הדיבור של הטלפון. בלי הקלטה, ולפעמים מפספס מילים כשיש שקט או רעש.${ui.native ? ' עובד גם בלי אינטרנט אם חבילת העברית מותקנת בטלפון.' : ''}</span></span></label>` : ''}
      ${device ? `<label class="check"><input type="radio" name="rec-mode" value="device" ${pick === 'device' ? 'checked' : ''}> <span><b>הקלטה ותמלול במכשיר, בלי אינטרנט</b><br><span class="muted small">מודל עברי שרץ בטלפון עצמו. ההקלטה לא יוצאת מהמכשיר. איטי יותר מהענן, ופחות מדויק ממנו.</span></span></label>
      <div class="od-status">${odStatus}</div>` : ''}
    </fieldset>
    <label class="check"><input type="checkbox" id="rec-consent" ${mine && R.consent ? 'checked' : ''}> המרצה הסכים/ה להקלטה, או שהמוסד מתיר להקליט</label>
    <p class="hint">התמלול נשמר כשיעור בקורס, ומשם אפשר לבקש מלומי סיכום, שאלות או מצגת.</p>
    <div class="actions">${btn(icon('mic') + ' התחלה', 'rec-start', c.id, 'primary big')}</div></section>`;
}

// ---------- Progress ----------
function ring(ratio, label) {
  const r = 52, len = 2 * Math.PI * r, off = len * (1 - (ratio ?? 0));
  return `<div class="ring" role="img" aria-label="${esc(label)}"><svg viewBox="0 0 120 120" aria-hidden="true"><defs><linearGradient id="rg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--teal)"/><stop offset="1" stop-color="var(--accent)"/></linearGradient></defs><circle cx="60" cy="60" r="${r}" fill="none" stroke="var(--track)" stroke-width="10"/>${ratio ? `<circle cx="60" cy="60" r="${r}" fill="none" stroke="url(#rg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>` : ''}</svg><div aria-hidden="true"><div class="pct">${ratio === null ? '-' : pct(ratio)}</div><div class="lbl">כיסוי כולל של החומר</div></div></div>`;
}
function gradesCard(st) {
  const g = gradeSummary(st), fmt = n => (Math.round(n * 10) / 10).toString();
  const rows = st.courses.filter(c => c.credits);
  let verdict = '';
  if (g.target !== null && g.need !== null) verdict = g.need > 100 ? `<p class="error" style="margin:0">כדי להגיע ל-${fmt(g.target)} צריך ${fmt(g.need)} בממוצע בקורסים שנשארו - זה מעל 100, כלומר היעד כבר לא בהישג יד.</p>`
    : g.need <= 0 ? `<p style="margin:0"><span class="badge ok">היעד מובטח</span> גם בציון 0 בקורסים שנשארו, הממוצע יהיה ${fmt(g.target)} ומעלה.</p>`
    : `<p style="margin:0">כדי להגיע ל-<b>${fmt(g.target)}</b> צריך ממוצע של <b>${fmt(g.need)}</b> ב-${g.openCredits} נקודות הזכות שנשארו.</p>`;
  else if (g.target !== null && g.avg !== null) verdict = `<p style="margin:0">${g.avg >= g.target ? '<span class="badge ok">ביעד</span> ' : ''}הממוצע ${fmt(g.avg)}, היעד ${fmt(g.target)}. אין קורסים פתוחים עם נקודות זכות.</p>`;
  return `<section class="card" aria-labelledby="gr-h"><h2 id="gr-h">ממוצע ויעד</h2>
    ${rows.length ? `<p>ממוצע משוקלל: <b style="font-size:1.4rem">${g.avg === null ? 'עוד אין ציונים' : fmt(g.avg)}</b>${g.avg === null ? '' : ` <span class="muted">(${g.credits} נ"ז)</span>`}</p>
      <ul class="rows">${rows.map(c => `<li><button type="button" class="row-link c-${esc(c.color)}" data-action="edit-course" data-id="${esc(c.id)}" aria-label="${esc(`${c.name}: ${c.credits} נקודות זכות, ${c.grade === null ? 'בלי ציון עדיין' : 'ציון ' + c.grade}. עריכה`)}">${tile(c)}<span class="grow"><span class="title">${esc(c.name)}</span><span class="sub">${c.credits} נ"ז</span></span><b>${c.grade === null ? '-' : c.grade}</b></button></li>`).join('')}</ul>`
      : '<p>כדי לחשב ממוצע, מוסיפים לכל קורס נקודות זכות, וכשמגיע - גם ציון סופי (בעריכת הקורס).</p>'}
    <label for="target-avg">יעד ממוצע (רשות)</label><input id="target-avg" type="number" inputmode="decimal" min="40" max="100" step="0.5" value="${st.settings.targetAvg ?? ''}" data-setting="targetAvg" style="max-width:10rem">
    ${verdict}
    ${g.missingCredits && rows.length ? `<p class="muted small">${g.missingCredits} קורסים בלי נקודות זכות לא נכללים בחישוב.</p>` : ''}
  </section>`;
}
export function progress(st, ui) {
  const period = ui.period, ps = periodStats(st, period), cov = overallCoverage(st), days = streak(st);
  const periodName = { week: 'השבוע', month: 'החודש', all: 'מאז ההתחלה' }[period];
  const max = Math.max(...ps.daily.map(x => x.minutes), 1);
  const names = ['א׳', 'ב׳', 'ג׳', 'ד׳', 'ה׳', 'ו׳', 'ש׳'];
  const active = st.courses.filter(c => !c.archived);
  return `${head('ההתקדמות שלי')}
  ${seg('טווח זמן', 'period', [['week', 'שבוע'], ['month', 'חודש'], ['all', 'הכל']], period)}
  <section class="progress-top" aria-label="סיכום התקדמות">
    <div class="tiles">
      <div class="card stat-tile">${tile({ color: 'blue' }, 'calendar')}<div><b>${ps.openTasks}</b><span class="sub">משימות פתוחות</span></div></div>
      <div class="card stat-tile">${tile({ color: 'pink' }, 'target')}<div><b>${ps.correct}/${ps.answers}</b><span class="sub">תשובות נכונות בתרגול ${periodName}</span></div></div>
      <div class="card stat-tile">${tile({ color: 'amber' }, 'flame')}<div><b>${days}</b><span class="sub">ימי למידה ברצף</span></div></div>
    </div>
    ${ring(cov.ratio, cov.ratio === null ? 'כיסוי חומר: אין עדיין כרטיסי שיעור' : `כיסוי כולל של החומר: ${pct(cov.ratio)}, ${cov.read} מתוך ${cov.total} כרטיסים נקראו`)}
  </section>
  ${levelCard(st)}
  ${gradesCard(st)}
  ${cov.ratio === null ? '<p class="muted small">הכיסוי מחושב מכרטיסי שיעור שסומנו כנקראו. אחרי שמוסיפים סיכום וקוראים אותו, האחוז יופיע כאן.</p>' : ''}
  <section class="card" aria-labelledby="period-h"><h2 id="period-h">${periodName}</h2>
    <p>${formatMinutes(ps.minutes)} למידה מתועדת · ${ps.cardsRead} כרטיסים נקראו · ${ps.tasksDone} משימות הושלמו</p>
    ${period === 'week' ? `<div class="bars" aria-hidden="true">${ps.daily.map((x, i) => `<div class="bar"><span>${Math.round(x.minutes)}</span><div class="fill" style="height:${Math.round((x.minutes / max) * 80)}%"></div><span>${names[i]}</span></div>`).join('')}</div>
    <div class="sr-only"><table class="data"><caption>דקות למידה לפי יום השבוע</caption><thead><tr><th scope="col">יום</th><th scope="col">דקות</th></tr></thead><tbody>${ps.daily.map(x => `<tr><th scope="row">${fmtDate(x.date)}</th><td>${Math.round(x.minutes)}</td></tr>`).join('')}</tbody></table></div>` : ''}
  </section>
  <section class="card" aria-labelledby="by-course-h"><h2 id="by-course-h">התקדמות לפי קורס</h2>
    ${active.length ? `<ul class="course-bars">${active.map(c => { const p = courseProgress(st, c.id), mins = ps.byCourse.find(x => x.id === c.id)?.minutes || 0; return `<li class="c-${esc(c.color)}">${tile(c)}<div><div style="display:flex;justify-content:space-between;gap:.5rem"><span>${esc(c.name)}</span><b>${p.total ? pct(p.ratio) : 'אין חומר'}</b></div>${p.total ? progressBar(p.ratio, 'כיסוי ' + c.name) : ''}<span class="muted small">${formatMinutes(mins)} ${periodName}</span></div></li>`; }).join('')}</ul>` : '<div class="empty">אין עדיין קורסים פעילים.</div>'}
  </section>
  <section class="card"><h2>למידות אחרונות</h2>${st.sessions.slice(-8).reverse().map(x => `<p>${esc(courseName(st, x.courseId))} · ${formatMinutes(x.minutes)} · ${shortDate(x.date)}</p>`).join('') || '<p class="muted">עוד לא תועד זמן למידה. אפשר להפעיל שעון מתוך קורס או מההמלצה בבית.</p>'}
  <div class="actions">${btn(icon('download') + ' דוח שבועי (טקסט)', 'weekly-report')}</div></section>
  <p class="muted small">כל הנתונים כאן מחושבים מפעולות שתועדו: זמן למידה בשעון, כרטיסים שסומנו כנקראו, דירוג עצמי בתרגול ומשימות שסומנו. אין הערכת מוכנות למבחן.</p>`;
}

// ---------- More / settings ----------
export function more(st, ui, env) {
  const s = st.settings, ai = ui.ai;
  const radio = (name, value, label, cur) => `<label class="check"><input type="radio" name="${name}" value="${value}" ${cur === value ? 'checked' : ''} data-setting="${name}"> ${label}</label>`;
  const acc = env.account, sync = env.sync, push = env.push;
  return `${head('עוד')}
  <section class="card" aria-labelledby="acc-h"><h2 id="acc-h">חשבון וסנכרון</h2>
    ${acc ? `<p><span class="badge ok">מחובר</span> ${esc(acc.email)}</p>
      <p class="small muted" role="status">${sync.busy ? 'מסנכרן…' : sync.error ? esc(sync.error) : sync.dirty ? 'יש שינויים שממתינים לסנכרון.' : sync.at ? 'סונכרן לאחרונה: ' + new Date(sync.at).toLocaleString('he-IL') : 'עוד לא סונכרן.'}</p>
      <p class="hint">הנתונים נשמרים גם בענן (מסד נתונים פרטי בשרת של האפליקציה) ומתעדכנים אוטומטית בכל מכשיר שמחובר לאותו חשבון. קבצים מצורפים נכללים.</p>
      <div class="actions">${btn(icon('repeat') + ' סנכרון עכשיו', 'sync-now', '', 'primary')}${btn('התנתקות', 'logout', '', 'danger')}</div>`
    : `<p id="sync-h" tabindex="-1">התחברות עם חשבון Google שומרת את הנתונים בענן ומסנכרנת אותם בין הטלפון למחשב. בלי התחברות, הנתונים נשארים רק בדפדפן הזה.</p>
      <div class="actions">${googleButton('login')}</div>
      <p class="hint">כל חשבון Google יכול להתחבר, וכל אחד רואה רק את הנתונים שלו. בייבוא מ-Drive ובסנכרון יומן Google יציג "האפליקציה לא אומתה": לוחצים "מתקדם" ואז "המשך".</p>`}
  </section>

  ${env.install === 'installed' ? '' : `<section class="card" aria-labelledby="inst-h"><h2 id="inst-h">התקנה כאפליקציה</h2>
    ${env.install === 'prompt' ? `<p>אפשר להתקין את StudyFlow כאפליקציה: סמל במסך הבית, חלון מלא בלי שורת כתובת, עבודה בלי רשת והתראות.</p>${btn(icon('download') + ' התקנת האפליקציה', 'install', '', 'primary')}`
      : env.install === 'ios' ? '<p>באייפון: בספארי לוחצים על כפתור השיתוף, ואז "הוסף למסך הבית". אחרי זה פותחים את StudyFlow מהסמל - כך גם ההתראות עובדות.</p>'
      : env.install === 'android' ? '<p>באנדרואיד: <a href="/download/">מורידים את האפליקציה המלאה</a> (עובדת גם בלי אינטרנט), או בכרום פותחים את התפריט (שלוש הנקודות) ובוחרים "התקנת האפליקציה".</p>'
      : '<p>בכרום או באדג׳ במחשב: לוחצים על סמל ההתקנה בשורת הכתובת. בטלפון: "הוספה למסך הבית".</p>'}</section>`}
  <section class="card" aria-labelledby="notif-h"><h2 id="notif-h">תזכורות</h2>
    ${push.support === 'install' ? '<p>באייפון, התראות זמינות רק כשהאפליקציה מותקנת במסך הבית: בספארי לוחצים שיתוף > "הוסף למסך הבית", ופותחים משם.</p>'
      : push.support === 'unsupported' ? '<p>הדפדפן הזה לא תומך בהתראות.</p>'
      : push.support === 'denied' ? '<p>ההתראות חסומות עבור האתר. אפשר לאפשר אותן בהגדרות הדפדפן או המכשיר.</p>'
      : push.support === 'native' ? (push.on ? `<p><span class="badge ok">פועל</span> כל יום ב-${esc(s.reminderTime)} מגיעה התראה מהטלפון עצמו עם המבחנים, ההגשות והמשימות של היום ומחר - רק כשיש משהו. עובד גם בלי אינטרנט ובלי חשבון.</p><div class="actions">${btn('התראת בדיקה', 'push-test')}${btn('כיבוי', 'push-disable')}</div>`
        : `<p>סיכום יומי בשעה שבוחרים, עם מה שחשוב היום: מבחנים, הגשות ומשימות מתוכננות. נוצרת בטלפון עצמו, בלי צורך בחשבון.</p><div class="actions">${btn(icon('timer') + ' הפעלת תזכורת בוקר', 'push-enable', '', 'primary')}</div>`)
      : push.on ? `<p><span class="badge ok">פועל</span> כל יום בסביבות ${esc(s.reminderTime.slice(0, 2))}:00 מגיעה התראה עם המבחנים, ההגשות והמשימות של היום ומחר - רק כשיש משהו.</p><div class="actions">${btn('שליחת התראת בדיקה', 'push-test')}${btn('כיבוי', 'push-disable', '', 'danger')}</div>`
      : `<p>סיכום יומי בשעה שבוחרים, עם מה שחשוב היום: הרצאות, מבחנים, הגשות ומשימות מתוכננות. נשלחת מהשרת לפי הנתונים המסונכרנים${acc ? '' : ', ולכן דורשת התחברות'}.</p><div class="actions">${btn(icon('timer') + ' הפעלת תזכורת בוקר', 'push-enable', '', 'primary', acc ? '' : 'disabled')}</div>`}
    ${['install', 'unsupported', 'denied'].includes(push.support) ? '' : `<label for="reminder-time">שעת הסיכום היומי</label><input id="reminder-time" type="time" step="60" value="${esc(s.reminderTime)}" data-setting="reminderTime" style="max-width:10rem">
    <p class="hint">${push.support === 'native' ? 'ההתראה נוצרת בטלפון בדיוק בשעה הזו.' : 'בדפדפן ההתראה נשלחת מהשרת, בתוך השעה שנבחרה (הדקות לא מדויקות).'} כוללת הרצאות של היום, הגשות, מבחנים והרצאות להשלמה.</p>`}
  </section>
  <ul class="rows">
    <li><a class="row-link" href="#lumi">${lumi(44)}<span class="grow"><span class="title">לומי</span><span class="sub">${ai.verified ? 'לומי החכם פעיל' : 'לומי בסיסי'}</span></span>${icon('chevron')}</a></li>
    <li><a class="row-link" href="#practice">${tile({ color: 'teal' }, 'repeat')}<span class="grow"><span class="title">תרגול וחזרה</span><span class="sub">${reviewQueue(st).length} שאלות ממתינות היום</span></span>${icon('chevron')}</a></li>
  </ul>

  <section class="card" aria-labelledby="disp-h"><h2 id="disp-h">תצוגה ונגישות</h2>
    <fieldset><legend>ערכת צבעים</legend>${radio('theme', 'dark', 'כהה', s.theme)}${radio('theme', 'light', 'בהירה', s.theme)}</fieldset>
    <label for="font-size">גודל טקסט: <output id="font-value" for="font-size">${s.font} פיקסלים</output></label>
    <input id="font-size" type="range" min="16" max="40" step="1" value="${s.font}" data-setting="font">
    <div class="actions">${btn('A-', 'font-step', '-2', '', 'aria-label="הקטנת טקסט"')}${btn('A+', 'font-step', '2', '', 'aria-label="הגדלת טקסט"')}</div>
    <label class="check"><input type="checkbox" data-setting="contrast" ${s.contrast ? 'checked' : ''}> ניגודיות גבוהה</label>
    <label class="check"><input type="checkbox" data-setting="motion" ${s.motion === 'reduce' ? 'checked' : ''}> הפחתת תנועה ואנימציות</label>
    <label class="check"><input type="checkbox" data-setting="fx" ${s.fx !== false ? 'checked' : ''}> צלילים ורטט (תשובה נכונה, סיום, צליל רקע בריכוז)</label>
    <p class="hint">האפליקציה תומכת גם בהגדלת טקסט וזום של המערכת, ב-VoiceOver ובניווט מקלדת.</p>
  </section>

  <section class="card" aria-labelledby="me-h"><h2 id="me-h">פרטים ופנייה</h2>
    <label for="set-name">השם שלי (רשות)</label><input id="set-name" maxlength="150" value="${esc(s.name)}" data-setting="name" autocomplete="given-name">
    <label for="set-inst">מוסד לימודים (רשות)</label><input id="set-inst" maxlength="150" value="${esc(s.institution)}" data-setting="institution">
    <fieldset><legend>צורת פנייה של לומי</legend>${radio('address', 'f', 'נקבה', s.address)}${radio('address', 'm', 'זכר', s.address)}${radio('address', 'n', 'ניטרלית', s.address)}</fieldset>
  </section>

  <section class="card" aria-labelledby="voice-h"><h2 id="voice-h">הקראה ויעדים</h2>
    <label for="set-rate">מהירות הקראה</label><select id="set-rate" data-setting="speechRate">${[0.75, 0.9, 1, 1.25, 1.5].map(v => `<option value="${v}" ${s.speechRate === v ? 'selected' : ''}>${v}×</option>`).join('')}</select>
    <div class="actions">${btn(icon('headphones') + ' בדיקת קול עברי', 'test-voice')}</div>
    <p class="hint">ההקראה משתמשת בקול העברי המותקן במכשיר. באייפון: הגדרות > נגישות > תוכן מוקרא > קולות > עברית.</p>
    <label for="set-goal">יעד דקות ליום</label><input id="set-goal" type="number" min="5" max="480" value="${s.dailyGoal}" data-setting="dailyGoal" inputmode="numeric">
    <label for="set-min">אורך יחידת למידה (דקות)</label><input id="set-min" type="number" min="5" max="120" value="${s.minutes}" data-setting="minutes" inputmode="numeric">
  </section>

  <section class="card" aria-labelledby="ai-h"><h2 id="ai-h" tabindex="-1">לומי החכם</h2>
    ${ai.verified && ai.member ? '<p><span class="badge ok">מחובר</span> · כלול בחשבון שלך</p><p>לומי החכם, תמלול בענן וקריאת תמונות פעילים אוטומטית בכל טלפון שבו מתחברים לחשבון.</p>'
      : ai.verified && ai.shared ? '<p><span class="badge ok">מחובר</span> · כלול בחשבון שלך</p><p>לומי החכם, תמלול בענן וקריאת תמונות פעילים אוטומטית, עם מכסה יומית. כשהיא נגמרת, לומי עונה מהסיכומים במכשיר עד מחר.</p>'
      : ai.verified ? `<p><span class="badge ok">מחובר</span></p><p>שאלות נשלחות לשרת יחד עם קטעים רלוונטיים מהסיכומים שלך בלבד. שום דבר לא נשמר בשרת.</p>${btn('ניתוק מהמכשיר הזה', 'ai-forget', '', 'danger')}`
      : ai.configured === null ? '<p>בודק אם השרת זמין…</p>'
      : !ai.configured ? '<p><span class="badge">לא זמין כרגע</span></p><p>לומי פועל במצב בסיסי, במכשיר עצמו.</p>'
      : `<p><span class="badge">דרוש קוד גישה</span></p><form id="ai-form"><label for="ai-code">קוד הגישה של לומי</label><input id="ai-code" name="code" type="password" autocomplete="current-password" maxlength="200" required><p class="hint">הקוד נשמר רק בטלפון הזה ואינו נכלל בגיבויים.</p><button class="primary">חיבור ובדיקה</button></form>`}
  </section>

  <section class="card" aria-labelledby="int-h"><h2 id="int-h">חיבורים</h2>
    <div class="integration"><div><b>יומן (קובץ ICS)</b><p class="muted small" style="margin:0">ייצוא מועדי הגשה, מבחנים וימי למידה, עם תזכורת יום לפני. נפתח ביומן של אייפון, Google ו-Outlook.</p></div>${btn(icon('download') + ' ייצוא', 'export-ics', '', '', 'aria-label="ייצוא קובץ יומן ICS"')}</div>
    <div class="integration"><div><b>Moodle</b> ${env.moodle ? `<span class="badge ok">מחובר</span>` : '<span class="badge">לא מחובר</span>'}<p class="muted small" style="margin:0">${env.moodle ? `${esc(env.moodle.siteName || env.moodle.site)}${env.moodle.user ? ' · ' + esc(env.moodle.user) : ''}. מייבא קורסים ומועדי הגשה לפי בחירה.` : 'כל מוסד שמאפשר את אפליקציית Moodle לנייד. הסיסמה לא נשמרת - רק מפתח גישה, בדפדפן הזה בלבד.'}</p></div><div class="actions" style="margin:0">${env.moodle ? btn(icon('repeat') + ' סנכרון', 'moodle-sync', '', 'primary', 'aria-label="סנכרון מ-Moodle"') + btn('ניתוק', 'moodle-forget', '', 'danger', 'aria-label="ניתוק Moodle"') : btn('חיבור', 'moodle-connect', '', 'primary', 'aria-label="חיבור ל-Moodle"')}</div></div>
    <div class="integration"><div><b>Google Calendar</b><p class="muted small" style="margin:0">מעתיק מועדי הגשה, מבחנים וימי למידה ליומן הראשי שלך, עם תזכורת ערב לפני. סנכרון חד-כיווני: שינויים ביומן לא חוזרים לאפליקציה. בכל סנכרון האירועים של StudyFlow מתעדכנים, ואירועים של משימות שבוצעו נמחקים.</p></div>${btn(icon('calendar') + ' סנכרון ליומן', 'calendar-sync')}</div>
    <div class="integration"><div><b>Google Drive</b><p class="muted small" style="margin:0">ייבוא מסמכי Google, מצגות Google ו-PowerPoint כשיעורים. נמצא בכל קורס, ליד "סיכום". הגישה לקריאה בלבד.</p></div></div>
  </section>

  <section class="card" aria-labelledby="data-h"><h2 id="data-h">נתונים, גיבוי ופרטיות</h2>
    <p>הנתונים נשמרים בדפדפן הזה (${Math.round(env.bytes / 1024)} KB)${env.account ? ' וגם בענן של החשבון' : '. בלי התחברות אין עותק בענן, וניקוי נתוני האתר מוחק אותם'}. מומלץ לייצא גיבוי מדי פעם.</p>
    <div class="actions">${btn(icon('download') + ' ייצוא גיבוי מלא', 'export', '', 'primary')}${btn('בקשת אחסון מתמשך', 'persist')}${btn('הורדת נתוני המקור', 'export-raw')}</div>
    <label for="backup-file">ייבוא גיבוי (מחליף את הנתונים אחרי בדיקה ואישור)</label><input id="backup-file" type="file" accept=".json,application/json">
    <div class="actions">${btn('ביטול השינוי האחרון', 'undo', '', '', env.canUndo ? '' : 'disabled')}${btn(icon('trash') + ' מחיקת כל הנתונים', 'delete-all', '', 'danger')}</div>
  </section>
  <p class="muted small">StudyFlow · ${ai.verified ? 'לומי החכם פעיל.' : 'לומי בסיסי.'} ${env.account ? 'סנכרון ענן פעיל.' : 'בלי התחברות אין סנכרון ענן.'} קבצי PDF ותמונות נשמרים להורדה בלבד.</p>`;
}

// ---------- Editor bodies ----------
export function courseFields(st, c) {
  const color = c?.color || COLORS[st.courses.length % COLORS.length], ic = c?.icon || ICONS[st.courses.length % ICONS.length];
  return `<label for="f-name">שם הקורס</label><input id="f-name" name="name" required maxlength="150" value="${esc(c?.name)}">
  <label for="f-instructor">מרצה (רשות)</label><input id="f-instructor" name="instructor" maxlength="150" value="${esc(c?.instructor)}">
  <label for="f-examDate">מועד מבחן (רשות)</label><input id="f-examDate" name="examDate" type="date" value="${esc(c?.examDate)}">
  <fieldset class="lec-days"><legend>ימי הרצאות (רשות)</legend><p class="hint" style="margin-top:0">לפי זה האפליקציה שואלת אם היית בהרצאה, ומוסיפה משימת השלמה כשמפספסים.</p>
    ${WEEKDAYS.slice(0, 6).map((n, day) => { const l = c?.lectures?.find(x => x.day === day); return `<div class="lec-row"><label class="check"><input type="checkbox" name="lec-${day}" value="1" ${l ? 'checked' : ''}> <span>יום ${n}</span></label><label class="sr-only" for="f-lec-${day}">שעת ההרצאה ביום ${n}</label><input id="f-lec-${day}" name="lec-time-${day}" type="time" value="${esc(l?.time || '')}"></div>`; }).join('')}</fieldset>
  <div class="two"><div><label for="f-credits">נקודות זכות (רשות)</label><input id="f-credits" name="credits" type="number" inputmode="decimal" step="0.5" min="0.5" max="30" value="${c?.credits ?? ''}"></div>
  <div><label for="f-grade">ציון סופי (כשיש)</label><input id="f-grade" name="grade" type="number" inputmode="numeric" min="0" max="100" value="${c?.grade ?? ''}"></div></div>
  <label for="f-description">תיאור או סילבוס קצר (רשות)</label><textarea id="f-description" name="description" maxlength="1000" rows="3">${esc(c?.description)}</textarea>
  <fieldset><legend>צבע</legend><div class="swatches">${COLORS.map(x => `<label class="c-${x}"><input type="radio" name="color" value="${x}" ${x === color ? 'checked' : ''}><span class="swatch" aria-hidden="true"></span>${COLOR_LABELS[x]}</label>`).join('')}</div></fieldset>
  <fieldset><legend>סמל</legend><div class="swatches">${ICONS.map(x => `<label><input type="radio" name="icon" value="${x}" ${x === ic ? 'checked' : ''}>${icon(x)} ${ICON_LABELS[x]}</label>`).join('')}</div></fieldset>`;
}
export function courseSelect(st, value = '', allowNone = false) {
  return `<label for="f-courseId">קורס</label><select id="f-courseId" name="courseId" ${allowNone ? '' : 'required'}>${allowNone ? `<option value="">ללא קורס</option>` : ''}${st.courses.filter(c => !c.archived || c.id === value).map(c => `<option value="${esc(c.id)}" ${c.id === value ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`;
}
export function reviewFields(original, proposed, source) {
  return `<p>${source === 'ai' ? 'לומי הציע גרסה חדשה. אפשר לערוך אותה לפני האישור.' : 'עורכים את הגרסה המוצעת ורואים בדיוק מה ישתנה לפני השמירה.'} הסיכום המקורי לא ישתנה בלי אישור, והוא נשמר בגרסאות הקודמות.</p>
  <label for="f-proposed">הגרסה המוצעת</label><textarea id="f-proposed" name="proposed" rows="10" maxlength="200000">${esc(proposed)}</textarea>
  <div class="actions">${btn('עדכון תצוגת השינויים', 'refresh-diff')}</div>
  <h3 id="diff-h">השינויים: <span id="diff-stats"></span></h3>
  <div class="diff" id="diff" aria-labelledby="diff-h" tabindex="0"></div>
  <input type="hidden" name="source" value="${esc(source)}"><input type="hidden" name="original" value="${esc(original)}">`;
}
export { diffHTML, weeklyReport };

// ---------- Print / PDF ----------
export function printView(st, ui, noteId) {
  const n = st.notes.find(x => x.id === noteId);
  if (!n) return notFound('הסיכום לא נמצא.');
  const c = course(st, n.courseId), cards = noteCards(n);
  return `<div class="hide-print page-head"><a class="button icon-btn ghost" href="#lesson/${esc(n.id)}" aria-label="חזרה לשיעור">${icon('back')}</a><div style="flex:1"><h1 tabindex="-1">הדפסה / PDF</h1><p class="muted lead">${esc(n.title)} · ${cards.length} עמודים. בחלון ההדפסה בוחרים "שמירה כ-PDF".</p></div></div>
  <div class="actions hide-print">${btn(icon('doc') + ' הדפסה / שמירה כ-PDF', 'print', '', 'primary')}</div>
  <div class="print-deck">${cards.map((cd, i) => `<section class="print-slide" aria-label="עמוד ${i + 1}"><p class="print-meta">${esc(c?.name || '')} · ${esc(n.title)} · ${i + 1}/${cards.length}</p><h2>${esc(cd.title || n.title)}</h2>${formatBody(cd.body)}</section>`).join('')}</div>`;
}

// ---------- Learning experience: level, path, challenge, games, concept map, focus ----------
export function levelCard(st, { compact = false } = {}) {
  const L = level(st), got = achievements(st);
  const bar = `<div class="lvl-bar"><progress max="100" value="${Math.round(L.ratio * 100)}" aria-label="התקדמות לרמה הבאה: ${L.points - L.from} מתוך ${L.to - L.from} נקודות"></progress></div>`;
  if (compact) return `<a class="card level-mini" href="#progress" aria-label="רמה ${L.n}, ${esc(L.name)}. ${L.points} נקודות. ${got.filter(a => a.earned).length} הישגים. למסך ההתקדמות">${icon('trophy')}<span><b>רמה ${L.n} · ${esc(L.name)}</b><span class="muted small"> ${L.points} נקודות</span></span>${bar}</a>`;
  return `<section class="card level-card" aria-labelledby="lvl-h">
    <div class="lvl-head">${lumi(72, 'star')}<div><h2 id="lvl-h">רמה ${L.n} · ${esc(L.name)}</h2><p class="muted">${L.points} נקודות · עוד ${L.to - L.points} לרמה הבאה</p></div></div>
    ${bar}
    <h3 class="small">הישגים (${got.filter(a => a.earned).length} מתוך ${got.length})</h3>
    <ul class="badges">${got.map(a => `<li class="${a.earned ? 'earned' : ''}">${icon(a.icon)}<b>${esc(a.name)}</b><span class="small">${a.earned ? 'הושג' : esc(a.how)}</span></li>`).join('')}</ul>
    <p class="hint">נקודות: 2 לכל כרטיס שנקרא, 10 לכל תשובה נכונה (3 על ניסיון), נקודה לכל דקת למידה, 30 לכל הרצאה מתומללת, ונקודות ממשחקים ואתגרים.</p>
  </section>`;
}

export function pathView(st, ui, courseId) {
  const c = st.courses.find(x => x.id === courseId);
  if (!c) return `${head('המסלול', { back: '#courses' })}<section class="card"><p>הקורס לא נמצא.</p></section>`;
  const steps = coursePath(st, courseId);
  const label = { done: 'הושלם', current: 'באמצע', next: 'הבא בתור', later: 'בהמשך' };
  const ic = { done: 'check', current: 'play', next: 'play', later: 'book' };
  return `${head('המסלול שלי', { back: '#course/' + c.id, sub: `${esc(c.name)} · ${steps.filter(x => x.state === 'done').length} מתוך ${steps.length} שיעורים` })}
  ${steps.length && steps.every(x => x.state === 'done') ? `<div class="lumi-row">${lumi(80, 'proud')}<p><b>סיימת את כל השיעורים בקורס!</b> עכשיו זה הזמן לאתגר הקורס.</p></div>` : ''}
  ${steps.length ? `<ol class="path">${steps.map((x, i) => `<li class="step ${x.state}"><a href="#lesson/${esc(x.id)}" aria-label="${esc(x.title)}: ${label[x.state]}${x.total ? `, ${x.read} מתוך ${x.total} כרטיסים` : ''}"><span class="dot">${icon(ic[x.state])}</span><span class="t">${esc(x.title)}</span><span class="small muted">${label[x.state]}</span></a>${x.total ? `<a class="map-link small" href="#map/${esc(x.id)}">${icon('map')} מפת מושגים</a>` : ''}</li>`).join('')}
    <li class="step finale"><a href="#challenge/${esc(c.id)}" aria-label="אתגר הקורס: 10 שאלות מכל החומר"><span class="dot">${icon('trophy')}</span><span class="t">אתגר הקורס</span><span class="small muted">10 שאלות מכל החומר</span></a></li></ol>`
    : `<section class="card"><p>אין עדיין שיעורים בקורס. מוסיפים סיכום או מקליטים הרצאה, והמסלול נבנה לבד.</p><div class="actions">${btn('לקורס', 'go', '#course/' + c.id, 'primary')}</div></section>`}`;
}

export function challengeView(st, ui) {
  const C = ui.challenge;
  const c = st.courses.find(x => x.id === C?.courseId);
  const title = c ? 'אתגר מהיר · ' + esc(c.name) : 'אתגר מהיר';
  if (!C || !C.items.length) return `${head(title, { back: c ? '#course/' + c.id : '#home' })}<section class="card"><div class="lumi-row">${lumi(64, 'wink')}<p>אין מספיק חומר לאתגר. צריך לפחות 3 שאלות עם תשובות שונות - מהמאגר, מהמילון, או מהגדרות בסיכומים ("מושג: הסבר").</p></div>
    <div class="actions">${btn('הוספת שאלה', 'edit-question', C?.courseId || '', 'primary')}</div></section>`;
  if (C.done) {
    const ok = C.answers.filter(Boolean).length, L = level(st);
    return `${head(title, { back: c ? '#course/' + c.id : '#home' })}
    <section class="card challenge-end" aria-labelledby="ch-end-h"><div class="lumi-row">${lumi(88, ok === C.items.length ? 'star' : C.newBadges?.length ? 'wow' : ok >= C.items.length * 0.7 ? 'cheer' : 'encourage')}<div>
      <h2 id="ch-end-h">${ok} מתוך ${C.items.length} נכונות</h2><p><b>+${C.points} נקודות</b> · רמה ${L.n} · ${esc(L.name)}</p>
      <p>${ok === C.items.length ? 'מושלם! כל התשובות נכונות.' : ok >= C.items.length * 0.7 ? 'יפה מאוד. עוד קצת והחומר אצלך.' : 'התחלה טובה. כדאי לחזור על הכרטיסים ולנסות שוב.'}</p></div></div>
      ${C.newBadges?.length ? `<p class="badge-new" role="status">${icon('trophy')} הישג חדש: ${C.newBadges.map(esc).join(', ')}</p>` : ''}
      ${C.wrong?.length ? `<h3 class="small">כדאי לחזור על:</h3><ul>${C.wrong.map(w => `<li>${esc(w.prompt)} - <b>${esc(w.answer)}</b></li>`).join('')}</ul>` : ''}
      <div class="actions">${btn(icon('repeat') + ' עוד אתגר', 'challenge-start', C.courseId, 'primary')}${c ? btn('למסלול', 'go', '#path/' + c.id) : ''}</div></section>`;
  }
  const it = C.items[C.i], answered = C.chosen !== null, right = answered && it.options[C.chosen] === it.answer;
  const runs = C.answers.reduceRight((a, x) => (a.stop ? a : x ? { n: a.n + 1 } : { n: a.n, stop: true }), { n: 0 }).n;
  return `${head(title, { back: c ? '#course/' + c.id : '#home', sub: `שאלה ${C.i + 1} מתוך ${C.items.length}${runs >= 2 ? ` · רצף ${runs}` : ''}` })}
  <div class="lvl-bar"><progress max="${C.items.length}" value="${C.i + (answered ? 1 : 0)}" aria-label="התקדמות באתגר"></progress></div>
  <section class="card" aria-labelledby="ch-q"><h2 id="ch-q" class="ch-q">${esc(it.prompt)}</h2>
    <div class="options" role="group" aria-labelledby="ch-q">${it.options.map((o, i) => {
      const isRight = o === it.answer, picked = C.chosen === i;
      const state = !answered ? '' : isRight ? 'right' : picked ? 'wrong' : 'dim';
      return `<button type="button" class="opt ${state}" data-action="challenge-pick" data-id="${i}" ${answered ? 'aria-disabled="true"' : ''}>${answered && isRight ? icon('check') : answered && picked ? icon('x') : ''}<span>${esc(o)}</span>${answered && isRight ? '<span class="sr-only"> - התשובה הנכונה</span>' : answered && picked ? '<span class="sr-only"> - הבחירה שלך, לא נכונה</span>' : ''}</button>`;
    }).join('')}</div>
  </section>
  <div class="lumi-row" aria-live="polite">${lumi(96, !answered ? 'happy' : right ? 'cheer' : 'encourage')}${answered ? `<div class="card bubble-say ${right ? 'ok' : ''}"><b>${right ? C.praise : 'לא נורא.'}</b> ${right ? `+${C.lastPoints} נקודות` : `התשובה הנכונה: ${esc(it.answer)}`}</div>
    <div class="actions" style="margin:0">${btn(C.i + 1 < C.items.length ? 'לשאלה הבאה' : 'לסיכום', 'challenge-next', '', 'primary')}</div>` : '<p class="muted">בוחרים תשובה.</p>'}</div>`;
}

export function gamesView(st, ui, courseId) {
  const c = st.courses.find(x => x.id === courseId);
  const G = ui.game;
  const back = c ? '#course/' + c.id : '#practice';
  if (!G || G.courseId !== (courseId || '')) return `${head('משחקי תרגול', { back, sub: c ? esc(c.name) : 'כל הקורסים' })}
    <div class="game-pick">
      <button type="button" class="card game-tile" data-action="game-start" data-id="flip">${icon('cards')}<span class="gt"><b>כרטיסיות</b><span class="muted small">רואים מושג, נזכרים בהסבר והופכים לבדוק</span></span></button>
      <button type="button" class="card game-tile" data-action="game-start" data-id="match">${icon('link')}<span class="gt"><b>התאמה</b><span class="muted small">מחברים כל מושג להסבר שלו</span></span></button>
      <a class="card game-tile" href="#challenge/${esc(courseId || 'all')}">${icon('bolt')}<span class="gt"><b>אתגר מהיר</b><span class="muted small">10 שאלות אמריקאיות, עם נקודות</span></span></a>
    </div>`;
  if (!G.pairs.length) return `${head('משחקי תרגול', { back })}<section class="card"><div class="lumi-row">${lumi(64, 'wink')}<p>אין עדיין מספיק מושגים למשחק. מוסיפים מושגים למילון, שאלות חזרה, או הגדרות בסיכום בצורה "מושג: הסבר".</p></div></section>`;
  if (G.done) return `${head(G.kind === 'flip' ? 'כרטיסיות' : 'התאמה', { back })}<section class="card"><div class="lumi-row">${lumi(80, G.score === G.total ? 'star' : G.score >= G.total * 0.7 ? 'cheer' : 'encourage')}<div><h2>${G.score} מתוך ${G.total}</h2><p><b>+${G.points} נקודות</b></p></div></div>
    <div class="actions">${btn(icon('repeat') + ' שוב', 'game-start', G.kind, 'primary')}${btn('משחק אחר', 'game-menu')}</div></section>`;
  if (G.kind === 'flip') {
    const p = G.pairs[G.i];
    return `${head('כרטיסיות', { back, sub: `${G.i + 1} מתוך ${G.pairs.length} · ידעת ${G.score}` })}
    <div class="flip ${G.flipped ? 'flipped' : ''}"><div class="flip-inner">
      <section class="card flip-face front" ${G.flipped ? 'aria-hidden="true"' : ''}><span class="muted small">מושג</span><h2>${esc(p.term)}</h2></section>
      <section class="card flip-face back" ${G.flipped ? '' : 'aria-hidden="true"'}><span class="muted small">${esc(p.term)}</span><p class="big-text">${esc(p.def)}</p></section>
    </div></div>
    <div class="actions" aria-live="polite">${G.flipped ? btn(icon('check') + ' ידעתי', 'flip-answer', 'yes', 'primary') + btn('עוד לא', 'flip-answer', 'no') : btn(icon('repeat') + ' הפיכה', 'flip-turn', '', 'primary big')}</div>`;
  }
  return `${head('התאמה', { back, sub: `התאמתם ${G.matched.length} מתוך ${G.pairs.length}` })}
  <p class="muted">בוחרים מושג, ואז את ההסבר שלו.</p>
  <div class="match">
    <div role="group" aria-label="מושגים">${G.left.map(i => { const done = G.matched.includes(i); return `<button type="button" class="opt ${done ? 'right' : ''}" data-action="match-pick" data-id="L${i}" aria-pressed="${G.sel === i}" ${done ? 'aria-disabled="true"' : ''}>${done ? icon('check') : ''}<span>${esc(G.pairs[i].term)}</span></button>`; }).join('')}</div>
    <div role="group" aria-label="הסברים">${G.right.map(i => { const done = G.matched.includes(i); return `<button type="button" class="opt ${done ? 'right' : G.miss === i ? 'wrong' : ''}" data-action="match-pick" data-id="R${i}" ${done ? 'aria-disabled="true"' : ''}>${done ? icon('check') : ''}<span>${esc(G.pairs[i].def)}</span></button>`; }).join('')}</div>
  </div>
  <p aria-live="polite" class="muted">${esc(G.msg || '')}</p>`;
}

export function mapView(st, ui, noteId) {
  const m = conceptMap(st, noteId);
  if (!m) return `${head('מפת מושגים', { back: '#courses' })}<section class="card"><p>השיעור לא נמצא.</p></section>`;
  const W = 400, H = 400, cx = 200, cy = 200, cards = m.cards.slice(0, 8), R = cards.length > 1 ? 118 : 0;
  const color = { known: 'known', weak: 'weak', seen: 'seen', new: 'new' };
  const nodes = [], lines = [];
  cards.forEach((c, i) => {
    const a = -Math.PI / 2 + (2 * Math.PI * i) / Math.max(1, cards.length), x = cx + R * Math.cos(a), y = cy + R * Math.sin(a);
    lines.push(`<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`);
    c.terms.slice(0, 3).forEach((t, j) => {
      const b = a + (j - (Math.min(3, c.terms.length) - 1) / 2) * 0.42, tx = cx + (R + 72) * Math.cos(b), ty = cy + (R + 72) * Math.sin(b);
      lines.push(`<line x1="${x.toFixed(1)}" y1="${y.toFixed(1)}" x2="${tx.toFixed(1)}" y2="${ty.toFixed(1)}"/>`);
      nodes.push(`<g class="term ${color[t.state]}" transform="translate(${tx.toFixed(1)},${ty.toFixed(1)})"><rect x="-44" y="-14" width="88" height="28" rx="14"/><text dy="5">${esc(t.term.slice(0, 12))}${t.state === 'known' ? ' ✓' : t.state === 'new' ? ' ?' : ''}</text></g>`);
    });
    nodes.push(`<a href="#lesson/${esc(noteId)}/${c.index}" tabindex="-1"><g class="card-node ${c.seen ? 'seen' : 'new'}" transform="translate(${x.toFixed(1)},${y.toFixed(1)})"><rect x="-58" y="-18" width="116" height="36" rx="18"/><text dy="5">${esc(c.title.slice(0, 15))}</text></g></a>`);
  });
  const label = { known: 'שולט (נענה נכון)', weak: 'צריך חיזוק (טעות אחרונה)', seen: 'נקרא', new: 'עוד לא נקרא' };
  return `${head('מפת מושגים', { back: '#lesson/' + noteId, sub: esc(m.title) })}
  <section class="card map-card"><svg class="cmap" viewBox="0 0 ${W} ${H}" aria-hidden="true" focusable="false">${lines.join('')}<g class="center" transform="translate(${cx},${cy})"><rect x="-74" y="-22" width="148" height="44" rx="22"/><text dy="6">${esc(m.title.slice(0, 18))}</text></g>${nodes.join('')}</svg>
    <ul class="legend" aria-label="מקרא">${Object.entries(label).map(([k, v]) => `<li><span class="sw ${k}" aria-hidden="true"></span>${v}</li>`).join('')}</ul></section>
  <section class="card" aria-labelledby="map-list-h"><h2 id="map-list-h">המפה כרשימה</h2>
    <ul class="map-list">${m.cards.map(c => `<li><a href="#lesson/${esc(noteId)}/${c.index}">${esc(c.title)}</a> <span class="small muted">(${c.seen ? 'נקרא' : 'עוד לא נקרא'})</span>${c.terms.length ? `<ul>${c.terms.map(t => `<li>${esc(t.term)} - <span class="small">${label[t.state]}</span></li>`).join('')}</ul>` : ''}</li>`).join('')}</ul>
    <p class="hint">המושגים נלקחים ממילים מודגשות, מהגדרות ("מושג: הסבר") ומהמילון. המצב שלהם מחושב מהקריאה ומהתשובות בתרגול.</p></section>`;
}

export function focusView(st, ui, session, elapsedSec) {
  const active = st.courses.filter(c => !c.archived);
  if (session) {
    const left = Math.max(0, session.target - elapsedSec), r = 1 - left / session.target;
    const len = 2 * Math.PI * 88;
    return `${head('מצב ריכוז', { back: '#home', sub: esc(st.courses.find(c => c.id === session.courseId)?.name || '') })}
    <section class="card focus-card"><div class="focus-lumi">${lumi(72, session.paused ? 'sleepy' : 'focus')}</div><div class="focus-ring" role="img" aria-label="נשארו ${Math.ceil(left / 60)} דקות"><svg viewBox="0 0 200 200" aria-hidden="true"><circle cx="100" cy="100" r="88" fill="none" stroke="var(--track)" stroke-width="10"/><circle cx="100" cy="100" r="88" fill="none" stroke="var(--accent)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${len.toFixed(1)}" stroke-dashoffset="${(len * (1 - r)).toFixed(1)}" transform="rotate(-90 100 100)"/></svg><div class="focus-time" id="focus-time" aria-hidden="true">${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}</div></div>
      ${soundPicker(ui)}
      <div class="actions">${btn(session.paused ? 'המשך' : 'השהיה', 'pause-timer')}${btn('סיום ושמירה', 'finish-session', '', 'primary')}</div>
      <p class="hint">המסך נשאר דלוק. הזמן נשמר רק כשלוחצים "סיום ושמירה".</p></section>`;
  }
  if (!active.length) return `${head('מצב ריכוז')}<section class="card"><p>קודם מוסיפים קורס.</p><div class="actions">${btn('הוספת קורס', 'edit-course', '', 'primary')}</div></section>`;
  return `${head('מצב ריכוז', { sub: 'טיימר, צליל רקע ומסך שקט' })}
  <section class="card"><label for="focus-course">קורס</label><select id="focus-course">${active.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>
    <fieldset class="choice"><legend>כמה זמן</legend>${[25, 45, 60, 90].map(m => `<label class="check"><input type="radio" name="focus-min" value="${m}" ${m === st.settings.minutes || (m === 25 && ![45, 60, 90].includes(st.settings.minutes)) ? 'checked' : ''}> ${m} דקות</label>`).join('')}</fieldset>
    ${soundPicker(ui)}
    <div class="actions">${btn(icon('focus') + ' מתחילים', 'focus-start', '', 'primary big')}</div></section>`;
}
function soundPicker(ui) {
  const cur = ui.ambient || 'none';
  return `<fieldset class="choice"><legend>${icon('volume')} צליל רקע</legend>${[['none', 'שקט'], ['rain', 'גשם'], ['brown', 'רעש עמוק'], ['white', 'רעש לבן']].map(([v, t]) => `<label class="check"><input type="radio" name="ambient" value="${v}" ${cur === v ? 'checked' : ''}> ${t}</label>`).join('')}
    <label for="ambient-vol">עוצמה</label><input id="ambient-vol" type="range" min="0.05" max="1" step="0.05" value="${ui.ambientVol ?? 0.35}"></fieldset>`;
}

export const googleButton = action => `<button type="button" class="gbtn" data-action="${action}">${googleG(20)}<span>המשך עם Google</span></button>`;
export function welcomeView(st, ui) {
  const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
  return `<div class="page-head welcome-head">${lumi(110, 'happy')}<div><h1 tabindex="-1">ברוכים הבאים ל-StudyFlow</h1><p class="muted">מתחברים פעם אחת עם Google, בלי סיסמה חדשה.</p></div></div>
  <div class="welcome-login">${googleButton('welcome-login')}
    <p class="small" id="w-login-hint">${offline ? '<b>צריך חיבור לאינטרנט להתחברות הראשונה.</b> אחר כך האפליקציה עובדת גם בלי אינטרנט.' : 'כל החומר שלך נשמר בחשבון, ועובר איתך כשמחליפים טלפון.'}</p></div>
  <section class="card" aria-labelledby="w-why-h"><h2 id="w-why-h">${icon('people')} למה צריך להתחבר?</h2>
    <p>קורסים, סיכומים, הקלטות והתקדמות נשמרים בגיבוי פרטי בחשבון Google שלך. מחליפים טלפון, מתחברים, והכל חוזר. רק אתה רואה את הנתונים שלך.</p></section>
  <section class="card" aria-labelledby="w-free-h"><h2 id="w-free-h">עובד גם בלי אינטרנט</h2>
    <p>אחרי ההתחברות: קורסים, סיכומים ותוכנית, תרגול, אתגרים, משחקים, מצב ריכוז, לומי בגרסה הבסיסית, ותמלול במכשיר אחרי הורדת המודל העברי פעם אחת. הגיבוי מתעדכן כשחוזר החיבור.</p></section>
  <section class="card" aria-labelledby="w-ai-h"><h2 id="w-ai-h">${icon('sparkle')} לומי החכם וקריאת תמונות</h2>
    <p>פעיל אוטומטית אחרי ההתחברות, בלי שום הגדרה, עם מכסה יומית. כשהיא נגמרת, לומי עונה מהסיכומים במכשיר עד מחר.</p></section>
  <p class="small"><a href="/privacy/">מדיניות פרטיות</a></p>`;
}
