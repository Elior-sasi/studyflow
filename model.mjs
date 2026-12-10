// StudyFlow data model: validation, migration and derived statistics.
// Everything that is shown as progress is derived from recorded user actions only.
import { splitCards } from './content.mjs';

export const VERSION = 3;
export const COLORS = ['blue', 'purple', 'teal', 'amber', 'pink', 'green'];
export const ICONS = ['chart', 'flask', 'brain', 'people', 'book', 'code', 'globe', 'calc'];
export const TASK_KINDS = ['assignment', 'study', 'exam', 'break'];
export const GAME_KINDS = ['challenge', 'flip', 'match'];
export const NOTE_KINDS = ['summary', 'slides', 'podcast', 'import', 'lecture'];
const LISTS = { courses: 100, notes: 1000, materials: 200, tasks: 2000, questions: 2000, sessions: 10000, reviews: 10000, glossary: 2000, reads: 40000, games: 5000, attendance: 5000 };
export const WEEKDAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];

export const uid = () => crypto.randomUUID();

export function today(now = new Date()) {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
export function validDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T12:00:00');
  return Number.isFinite(+d) && today(d) === s;
}
const validTime = s => s === '' || (typeof s === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(s));
export function validURL(s) {
  try { const u = new URL(s); return u.protocol === 'https:' || u.protocol === 'http:'; } catch { return false; }
}
function addDays(date, n) {
  const d = new Date(date + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return today(d);
}

export function defaultSettings() {
  return { font: 17, contrast: false, minutes: 20, dailyGoal: 30, address: 'n', name: '', institution: '', speechRate: 1, theme: 'dark', motion: 'system', continuous: false, shabbat: false, fx: true, reminderTime: '07:30', targetAvg: null };
}
export function emptyState() {
  return { version: VERSION, courses: [], notes: [], materials: [], tasks: [], questions: [], sessions: [], reviews: [], glossary: [], reads: [], games: [], attendance: [], settings: defaultSettings() };
}

const fail = () => { throw Error('מבנה הנתונים אינו תקין. הנתונים הקיימים לא הוחלפו.'); };
const str = (s, max = 200) => typeof s === 'string' && s.length <= max;
const num = (n, min, max) => Number.isFinite(n) && n >= min && n <= max;
const list = (d, k, max) => Array.isArray(d[k]) && d[k].length <= max;
const pick = (x, keys) => Object.fromEntries(keys.filter(k => x[k] !== undefined).map(k => [k, x[k]]));

/** Upgrade a version 2 object in place to version 3 defaults (no information is invented). */
function upgradeV2(d) {
  d.glossary ??= [];
  d.reads = [];
  d.courses = (d.courses || []).map((c, i) => ({ instructor: '', color: COLORS[i % COLORS.length], icon: ICONS[i % ICONS.length], archived: false, examDate: '', ...c }));
  d.tasks = (d.tasks || []).map(t => ({ kind: 'assignment', time: '', doneAt: '', ...t }));
  const s = d.settings || {};
  d.settings = { ...defaultSettings(), ...s, address: s.address ?? 'n', name: s.name ?? '', institution: s.institution ?? '', speechRate: s.speechRate ?? 1 };
  d.version = 3;
  return d;
}

export function validate(input) {
  let d = structuredClone(input);
  if (d?.version === 2) d = upgradeV2(d);
  if (!d || d.version !== VERSION) fail();
  d.reads ??= [];
  d.games ??= [];
  d.attendance ??= [];
  for (const [k, max] of Object.entries(LISTS)) if (!list(d, k, max)) fail();
  const ids = new Set();
  for (const k of Object.keys(LISTS)) for (const x of d[k]) {
    if (!x || !str(x.id, 100) || !x.id || ids.has(x.id)) fail();
    ids.add(x.id);
  }
  const courses = new Set(d.courses.map(c => c.id));
  const belongs = x => courses.has(x.courseId);

  for (const c of d.courses) {
    c.instructor ??= ''; c.color ??= 'blue'; c.icon ??= 'book'; c.archived ??= false; c.examDate ??= ''; c.ext ??= '';
    c.lectures ??= []; c.lecturesFrom ??= ''; c.credits ??= null; c.grade ??= null;
    if (!str(c.ext, 300)) fail();
    if (!(Array.isArray(c.lectures) && c.lectures.length <= 14 && c.lectures.every(l => l && Number.isInteger(l.day) && num(l.day, 0, 6) && validTime(l.time) && l.time !== ''))) fail();
    if (!(c.lecturesFrom === '' || validDate(c.lecturesFrom))) fail();
    if (!(c.credits === null || num(c.credits, 0.5, 30)) || !(c.grade === null || num(c.grade, 0, 100))) fail();
    c.lectures = c.lectures.map(l => ({ day: l.day, time: l.time }));
    if (!(str(c.name, 150) && c.name.trim() && str(c.description, 1000) && str(c.instructor, 150) && COLORS.includes(c.color) && ICONS.includes(c.icon) && typeof c.archived === 'boolean' && (c.examDate === '' || validDate(c.examDate)))) fail();
  }
  for (const n of d.notes) {
    n.position ??= 0; n.kind ??= 'summary';
    if (!NOTE_KINDS.includes(n.kind)) fail();
    const okVersions = !n.versions || (Array.isArray(n.versions) && n.versions.length <= 10 && n.versions.every(v => str(v.title, 200) && str(v.text, 200000) && str(v.updatedAt, 40) && Number.isFinite(Date.parse(v.updatedAt)) && (v.source === undefined || ['manual', 'review', 'ai', 'restore'].includes(v.source))));
    if (!(belongs(n) && str(n.title, 200) && n.title.trim() && str(n.text, 200000) && str(n.updatedAt, 40) && Number.isFinite(Date.parse(n.updatedAt)) && okVersions && Number.isInteger(n.position) && num(n.position, 0, 400))) fail();
  }
  for (const t of d.tasks) {
    t.kind ??= 'assignment'; t.time ??= ''; t.doneAt ??= ''; t.ext ??= ''; t.auto ??= false; t.repeat ??= '';
    if (!str(t.ext, 300) || typeof t.auto !== 'boolean' || !['', 'weekly'].includes(t.repeat)) fail();
    const courseOk = t.kind === 'break' ? (t.courseId === '' || belongs(t)) : belongs(t);
    if (!(courseOk && str(t.title, 200) && t.title.trim() && (!t.date || validDate(t.date)) && typeof t.done === 'boolean' && num(t.minutes, 5, 480) && (!t.planned || validDate(t.planned)) && TASK_KINDS.includes(t.kind) && validTime(t.time) && (t.doneAt === '' || validDate(t.doneAt)))) fail();
  }
  for (const m of d.materials) {
    if (!(belongs(m) && str(m.title, 200) && ['link', 'file'].includes(m.kind))) fail();
    if (m.kind === 'link' ? !validURL(m.url) : !(str(m.data, 2800000) && str(m.filename ?? '', 255))) fail();
    if (m.kind === 'file') attachmentBytes(m.data);
  }
  if (!d.glossary.every(g => belongs(g) && str(g.term, 200) && g.term.trim() && str(g.original, 200) && str(g.definition, 5000) && g.definition.trim())) fail();
  if (!d.questions.every(q => belongs(q) && str(q.prompt, 2000) && q.prompt.trim() && str(q.answer, 5000) && q.answer.trim())) fail();
  if (!d.sessions.every(s => belongs(s) && num(s.minutes, 0.01, 480) && validDate(s.date))) fail();
  const questions = new Set(d.questions.map(q => q.id));
  if (!d.reviews.every(r => questions.has(r.questionId) && typeof r.correct === 'boolean' && validDate(r.date))) fail();
  const notes = new Map(d.notes.map(n => [n.id, n]));
  if (!d.reads.every(r => notes.get(r.noteId)?.courseId === r.courseId && str(r.card, 16) && /^[0-9a-f]{8}$/.test(r.card) && validDate(r.date))) fail();
  if (!d.games.every(g => (g.courseId === '' || belongs(g)) && GAME_KINDS.includes(g.kind) && validDate(g.date) && Number.isInteger(g.score) && Number.isInteger(g.total) && num(g.total, 1, 100) && num(g.score, 0, g.total) && Number.isInteger(g.points) && num(g.points, 0, 5000))) fail();
  const taskIds = new Set(d.tasks.map(t => t.id));
  for (const r of d.attendance) {
    r.taskId ??= '';
    if (!(belongs(r) && validDate(r.date) && typeof r.present === 'boolean' && str(r.taskId, 100))) fail();
    if (r.taskId && !taskIds.has(r.taskId)) r.taskId = '';
  }

  const s = { ...defaultSettings(), ...(d.settings || {}) };
  if (!(num(s.font, 16, 40) && typeof s.contrast === 'boolean' && num(s.minutes, 5, 120) && num(s.dailyGoal, 5, 480) && ['m', 'f', 'n'].includes(s.address) && str(s.name, 150) && str(s.institution, 150) && num(s.speechRate, 0.5, 2) && ['dark', 'light'].includes(s.theme) && ['system', 'reduce'].includes(s.motion) && typeof s.continuous === 'boolean' && typeof s.shabbat === 'boolean' && typeof s.fx === 'boolean' && validTime(s.reminderTime) && s.reminderTime !== '' && (s.targetAvg === null || num(s.targetAvg, 40, 100)))) fail();

  // Copy only known fields. Unknown properties never reach application state.
  const keys = {
    courses: ['id', 'name', 'description', 'instructor', 'color', 'icon', 'archived', 'examDate', 'ext', 'lectures', 'lecturesFrom', 'credits', 'grade'],
    notes: ['id', 'courseId', 'title', 'text', 'updatedAt', 'versions', 'position', 'kind'],
    materials: ['id', 'courseId', 'title', 'kind', 'url', 'data', 'filename'],
    tasks: ['id', 'courseId', 'title', 'date', 'planned', 'minutes', 'done', 'kind', 'time', 'doneAt', 'ext', 'auto', 'repeat'],
    questions: ['id', 'courseId', 'prompt', 'answer'],
    sessions: ['id', 'courseId', 'minutes', 'date'],
    reviews: ['id', 'questionId', 'correct', 'date'],
    glossary: ['id', 'courseId', 'term', 'original', 'definition'],
    reads: ['id', 'noteId', 'courseId', 'card', 'date'],
    games: ['id', 'courseId', 'kind', 'date', 'score', 'total', 'points'],
    attendance: ['id', 'courseId', 'date', 'present', 'taskId'],
  };
  const out = { version: VERSION };
  for (const k of Object.keys(LISTS)) out[k] = d[k].map(x => {
    const y = pick(x, keys[k]);
    if (y.versions) y.versions = y.versions.map(v => pick(v, ['title', 'text', 'updatedAt', 'source']));
    return y;
  });
  out.settings = pick(s, Object.keys(defaultSettings()));
  return out;
}

export function migrate(old) {
  if (old?.version === VERSION || old?.version === 2) return validate(old);
  if (!old || !Array.isArray(old.courses) || old.courses.length > 100) fail();
  const d = emptyState();
  d.courses = old.courses.map((c, i) => {
    if (!Array.isArray(c) || !str(c[0], 150) || !c[0].trim()) fail();
    return { id: uid(), name: c[0], description: '', instructor: '', color: COLORS[i % COLORS.length], icon: ICONS[i % ICONS.length], archived: false, examDate: '' };
  });
  for (const [i, text] of Object.entries(old.notes || {})) {
    if (d.courses[i] && typeof text === 'string') d.notes.push({ id: uid(), courseId: d.courses[i].id, title: 'סיכום מהגרסה הקודמת', text, updatedAt: new Date().toISOString(), position: 0 });
  }
  for (const t of old.tasks || []) {
    if (d.courses[t.course] && typeof t.name === 'string') d.tasks.push({ id: uid(), courseId: d.courses[t.course].id, title: t.name, date: validDate(t.date) ? t.date : '', planned: '', done: !!t.done, minutes: 20, kind: 'assignment', time: '', doneAt: '' });
  }
  if (num(old.minutes, 5, 120)) d.settings.minutes = old.minutes;
  if (num(old.dailyGoal, 5, 480)) d.settings.dailyGoal = old.dailyGoal;
  if (['m', 'f', 'n'].includes(old.address)) d.settings.address = old.address;
  // Legacy sessions lack course/duration; preserve them separately in the original backup, never invent study time.
  return validate(d);
}

export function removeCourse(d, id) {
  const next = structuredClone(d);
  const qs = new Set(next.questions.filter(q => q.courseId === id).map(q => q.id));
  for (const k of ['courses', 'notes', 'materials', 'tasks', 'questions', 'sessions', 'glossary', 'reads', 'games', 'attendance']) {
    next[k] = next[k].filter(x => (k === 'courses' ? x.id !== id : x.courseId !== id));
  }
  next.reviews = next.reviews.filter(r => !qs.has(r.questionId));
  return validate(next);
}

export function removeNote(d, id) {
  const next = structuredClone(d);
  next.notes = next.notes.filter(n => n.id !== id);
  next.reads = next.reads.filter(r => r.noteId !== id);
  return validate(next);
}

// ---------- Dates ----------
export function weekDates(offset = 0, now = new Date()) {
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  start.setDate(start.getDate() - start.getDay() + offset * 7);
  return Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(d.getDate() + i); return today(d); });
}
/** Weeks (Sunday first) of a month; days outside the month are null. */
export function monthGrid(offset = 0, now = new Date()) {
  const first = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const cells = Array(first.getDay()).fill(null);
  for (let i = 1; i <= days; i++) cells.push(today(new Date(first.getFullYear(), first.getMonth(), i)));
  while (cells.length % 7) cells.push(null);
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return { year: first.getFullYear(), month: first.getMonth(), weeks };
}

export function formatMinutes(m) {
  const total = Math.round(m);
  const h = Math.floor(total / 60), r = total % 60;
  const hours = h === 1 ? 'שעה' : h === 2 ? 'שעתיים' : `${h} שעות`;
  if (!h) return `${r} דקות`;
  return r ? `${hours} ו-${r} דקות` : hours;
}

// ---------- Derived learning data ----------
const cardCache = new Map();
export function noteCards(note) {
  const key = note.id + '\u0000' + note.title + '\u0000' + note.text;
  let cards = cardCache.get(key);
  if (!cards) {
    cards = splitCards(note.title, note.text);
    if (cardCache.size > 300) cardCache.clear();
    cardCache.set(key, cards);
  }
  return cards;
}
function readSet(d, noteId) {
  return new Set(d.reads.filter(r => r.noteId === noteId).map(r => r.card));
}
export function noteProgress(d, note) {
  const cards = noteCards(note), read = readSet(d, note.id);
  const done = cards.filter(c => read.has(c.id)).length;
  return { total: cards.length, read: done, ratio: cards.length ? done / cards.length : null };
}
export function courseProgress(d, courseId) {
  let total = 0, read = 0;
  for (const n of d.notes.filter(n => n.courseId === courseId)) { const p = noteProgress(d, n); total += p.total; read += p.read; }
  return { total, read, ratio: total ? read / total : null };
}
export function overallCoverage(d, includeArchived = false) {
  let total = 0, read = 0;
  for (const c of d.courses.filter(c => includeArchived || !c.archived)) { const p = courseProgress(d, c.id); total += p.total; read += p.read; }
  return { total, read, ratio: total ? read / total : null };
}
/** Returns a new state with a read mark for the card (no-op when already read). */
export function markRead(d, noteId, cardId, date = today()) {
  const note = d.notes.find(n => n.id === noteId);
  if (!note || d.reads.some(r => r.noteId === noteId && r.card === cardId)) return d;
  const next = structuredClone(d);
  next.reads.push({ id: uid(), noteId, courseId: note.courseId, card: cardId, date });
  return next;
}

export function stats(d, date = today()) {
  return {
    todayMinutes: d.sessions.filter(s => s.date === date).reduce((a, s) => a + s.minutes, 0),
    totalMinutes: d.sessions.reduce((a, s) => a + s.minutes, 0),
    done: d.tasks.filter(t => t.done).length,
    overdue: d.tasks.filter(t => !t.done && t.date && t.date < date).length,
  };
}

/** Consecutive days with any recorded learning (timed study, read cards or practice), ending today or yesterday. */
export function streak(d, date = today()) {
  const days = new Set([...d.sessions.map(s => s.date), ...d.reads.map(r => r.date), ...d.reviews.map(r => r.date)]);
  let day = days.has(date) ? date : addDays(date, -1), n = 0;
  while (days.has(day)) { n++; day = addDays(day, -1); }
  return n;
}

export function periodRange(period, date = today()) {
  if (period === 'week') { const w = weekDates(0, new Date(date + 'T12:00:00')); return { start: w[0], end: w[6] }; }
  if (period === 'month') return { start: date.slice(0, 8) + '01', end: today(new Date(+date.slice(0, 4), +date.slice(5, 7), 0)) };
  return { start: '0000-01-01', end: '9999-12-31' };
}
export function periodStats(d, period, date = today()) {
  const { start, end } = periodRange(period, date);
  const inRange = x => x >= start && x <= end;
  const sessions = d.sessions.filter(s => inRange(s.date)), reviews = d.reviews.filter(r => inRange(r.date));
  const days = period === 'week' ? weekDates(0, new Date(date + 'T12:00:00')) : [];
  return {
    start, end,
    minutes: sessions.reduce((a, s) => a + s.minutes, 0),
    cardsRead: d.reads.filter(r => inRange(r.date)).length,
    answers: reviews.length,
    correct: reviews.filter(r => r.correct).length,
    tasksDone: d.tasks.filter(t => t.done && t.doneAt && inRange(t.doneAt)).length,
    openTasks: d.tasks.filter(t => !t.done && t.kind !== 'break').length,
    daily: days.map(day => ({ date: day, minutes: d.sessions.filter(s => s.date === day).reduce((a, s) => a + s.minutes, 0) })),
    byCourse: d.courses.map(c => ({ id: c.id, minutes: sessions.filter(s => s.courseId === c.id).reduce((a, s) => a + s.minutes, 0) })),
  };
}

export function reviewDue(d, questionId) {
  const rs = d.reviews.filter(r => r.questionId === questionId);
  if (!rs.length) return '';
  const last = rs.at(-1);
  let run = 0;
  for (let i = rs.length - 1; i >= 0 && rs[i].correct; i--) run++;
  const days = last.correct ? Math.min(30, [1, 3, 7, 14, 30][Math.min(run - 1, 4)]) : 0;
  return addDays(last.date, days);
}
export function reviewQueue(d, courseId = '', date = today()) {
  return d.questions
    .filter(q => (!courseId || q.courseId === courseId) && (!reviewDue(d, q.id) || reviewDue(d, q.id) <= date))
    .sort((a, b) => reviewDue(d, a.id).localeCompare(reviewDue(d, b.id)));
}

/** Items for one day in the planner: planned study items plus deadlines falling on that date. */
export function dayItems(d, date) {
  const items = d.tasks.filter(t => t.planned === date || (!t.planned && t.date === date));
  return items.sort((a, b) => (a.time || '99').localeCompare(b.time || '99') || Number(a.done) - Number(b.done));
}

/**
 * Suggest the next study step from real data only.
 * Order: overdue or today's deadline → today's planned item → due review questions → unfinished lesson.
 */
export function recommend(d, date = today()) {
  const active = new Set(d.courses.filter(c => !c.archived).map(c => c.id));
  const open = d.tasks.filter(t => !t.done && t.kind !== 'break' && (t.courseId === '' || active.has(t.courseId)));
  const urgent = open.filter(t => t.date && t.date <= date).sort((a, b) => a.date.localeCompare(b.date))[0];
  if (urgent) return { type: 'task', id: urgent.id, courseId: urgent.courseId, title: urgent.title, reason: urgent.date < date ? 'מועד ההגשה עבר' : 'להגשה היום', minutes: urgent.minutes };
  const planned = open.filter(t => t.planned === date).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'))[0];
  if (planned) return { type: 'task', id: planned.id, courseId: planned.courseId, title: planned.title, reason: 'מתוכנן להיום', minutes: planned.minutes };
  const due = reviewQueue(d, '', date).filter(q => active.has(q.courseId) && reviewDue(d, q.id));
  if (due.length) return { type: 'review', courseId: due[0].courseId, title: `חזרה על ${due.length === 1 ? 'שאלה אחת' : due.length + ' שאלות'}`, reason: 'הגיע מועד החזרה', minutes: Math.min(30, Math.max(5, due.length * 2)) };
  const lessons = d.notes.filter(n => active.has(n.courseId)).map(n => ({ n, p: noteProgress(d, n) })).filter(x => x.p.total && x.p.read < x.p.total);
  lessons.sort((a, b) => Number(b.p.read > 0) - Number(a.p.read > 0) || b.n.updatedAt.localeCompare(a.n.updatedAt));
  const l = lessons[0];
  if (l) {
    const left = l.p.total - l.p.read;
    return { type: 'lesson', id: l.n.id, courseId: l.n.courseId, title: l.n.title, reason: l.p.read ? `${l.p.read} מתוך ${l.p.total} כרטיסים נקראו` : `${l.p.total} כרטיסים שטרם נקראו`, minutes: Math.min(d.settings.minutes, Math.max(5, left * 2)) };
  }
  const newQuestions = d.questions.filter(q => active.has(q.courseId) && !reviewDue(d, q.id));
  if (newQuestions.length) return { type: 'review', courseId: newQuestions[0].courseId, title: `תרגול ${newQuestions.length === 1 ? 'שאלה חדשה' : newQuestions.length + ' שאלות חדשות'}`, reason: 'שאלות שטרם תורגלו', minutes: Math.min(30, Math.max(5, newQuestions.length * 2)) };
  return null;
}

export function weeklyReport(d, now = new Date()) {
  const days = weekDates(0, now), start = days[0], end = days[6];
  const sessions = d.sessions.filter(s => s.date >= start && s.date <= end);
  const lines = ['StudyFlow - דוח שבועי', start + ' - ' + end,
    'זמן למידה שתועד: ' + Math.round(sessions.reduce((a, s) => a + s.minutes, 0)) + ' דקות',
    'יחידות למידה: ' + sessions.length,
    'כרטיסי שיעור שנקראו: ' + d.reads.filter(r => r.date >= start && r.date <= end).length,
    'סיכומים שמורים: ' + d.notes.length,
    'חומרי לימוד שמורים: ' + d.materials.length];
  for (const c of d.courses) {
    const mins = Math.round(sessions.filter(s => s.courseId === c.id).reduce((a, s) => a + s.minutes, 0));
    const p = courseProgress(d, c.id);
    lines.push(c.name + ': ' + mins + ' דקות; ' + d.notes.filter(n => n.courseId === c.id).length + ' סיכומים; ' + (p.total ? `${p.read}/${p.total} כרטיסים נקראו; ` : '') + d.tasks.filter(t => t.courseId === c.id && !t.done).length + ' משימות פתוחות');
  }
  lines.push('מועדי הגשה פתוחים:');
  for (const t of d.tasks.filter(t => !t.done && t.date).sort((a, b) => a.date.localeCompare(b.date))) lines.push(t.date + ' · ' + t.title);
  lines.push('הדוח מבוסס על תיעוד עצמי בלבד. אין כאן הערכת מוכנות למבחן.');
  return lines.join('\n');
}

/** iCalendar export of dated tasks so the user can import deadlines into any calendar app. */
export function toICS(d, now = new Date()) {
  const escText = s => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => '\\' + m);
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const name = id => d.courses.find(c => c.id === id)?.name || '';
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//StudyFlow//HE', 'CALSCALE:GREGORIAN'];
  const ev = (uidv, date, summary, desc, alarm) => {
    const start = date.replace(/-/g, ''), end = addDays(date, 1).replace(/-/g, '');
    lines.push('BEGIN:VEVENT', `UID:${uidv}@studyflow`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${start}`, `DTEND;VALUE=DATE:${end}`, `SUMMARY:${escText(summary)}`);
    if (desc) lines.push(`DESCRIPTION:${escText(desc)}`);
    if (alarm) lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${escText(summary)}`, 'TRIGGER:-P1D', 'END:VALARM');
    lines.push('END:VEVENT');
  };
  for (const t of d.tasks.filter(t => !t.done)) {
    if (t.date) ev(t.id + '-due', t.date, (t.kind === 'exam' ? 'מבחן: ' : 'הגשה: ') + t.title, name(t.courseId), true);
    if (t.planned && t.planned !== t.date) ev(t.id + '-plan', t.planned, 'למידה: ' + t.title, `${name(t.courseId)} · ${t.minutes} דקות`, false);
  }
  for (const c of d.courses.filter(c => c.examDate && !c.archived)) ev(c.id + '-exam', c.examDate, 'מבחן: ' + c.name, c.instructor ? 'מרצה: ' + c.instructor : '', true);
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function lumiReply(d, text) {
  const s = stats(d), q = text.trim();
  if (/משימ|הגשה|דחוף/.test(q)) {
    const tasks = d.tasks.filter(t => !t.done && t.kind !== 'break').sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')).slice(0, 5);
    return tasks.length ? 'המשימות הקרובות שלך:\n' + tasks.map(t => `${t.title} · ${t.date || 'ללא מועד'}`).join('\n') : 'אין כרגע משימות פתוחות. אפשר להוסיף משימה במסך התוכנית.';
  }
  if (/התקדמ|כמה|מטרה/.test(q)) {
    const c = overallCoverage(d);
    return `היום תועדו ${Math.round(s.todayMinutes)} דקות מתוך יעד של ${d.settings.dailyGoal}. בסך הכול ${Math.round(s.totalMinutes)} דקות ו-${s.done} משימות הושלמו.` + (c.total ? ` נקראו ${c.read} מתוך ${c.total} כרטיסי שיעור.` : '');
  }
  if (/תרג|שאל|חזר/.test(q)) return d.questions.length ? `יש לך ${d.questions.length} שאלות חזרה. במסך התרגול מוצגות קודם שאלות שטרם תרגלת ושאלות שהיו קשות.` : 'עוד אין שאלות חזרה. אפשר להוסיף שאלה ותשובה מתוך חומרי הלימוד, במסך הקורס.';
  if (/סיכו|חומר/.test(q)) return `שמורים אצלך ${d.notes.length} סיכומים ו-${d.materials.length} חומרי לימוד. אפשר לחפש, לערוך ולהקריא סיכומים בקורסים.`;
  const next = recommend(d);
  return (next ? `ההמלצה שלי לעכשיו: ${next.title} (${next.reason}). ` : '') + 'במצב מקומי אני עונה מתוך הנתונים השמורים: משימות, התקדמות, תרגול וסיכומים. מענה חופשי באמצעות AI עדיין לא מחובר.';
}

export function attachmentBytes(data) {
  const match = /^data:(application\/pdf|image\/(?:png|jpeg|webp)|text\/plain);base64,((?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?)$/.exec(data);
  if (!match) throw Error('תוכן הקובץ אינו תקין.');
  return { type: match[1], bytes: Uint8Array.from(atob(match[2]), c => c.charCodeAt(0)) };
}

/**
 * Merge a Moodle snapshot into state. Courses are matched by external id; only selected items are imported.
 * snapshot: {site, courses:[{id, fullname}], items:[{id, courseId, name, due (YYYY-MM-DD)}]}; pick: {courses:Set, items:Set}
 */
export function mergeMoodle(d, snapshot, pick, now = new Date()) {
  const next = structuredClone(d);
  const site = new URL(snapshot.site).host;
  const extC = id => `moodle:${site}:course:${id}`, extT = id => `moodle:${site}:item:${id}`;
  let addedCourses = 0, addedTasks = 0, updatedTasks = 0;
  const local = new Map();
  for (const mc of snapshot.courses.filter(c => pick.courses.has(String(c.id)))) {
    let c = next.courses.find(x => x.ext === extC(mc.id));
    if (!c) {
      c = { id: uid(), name: String(mc.fullname).slice(0, 150) || 'קורס', description: 'יובא מ-Moodle', instructor: '', color: COLORS[next.courses.length % COLORS.length], icon: ICONS[next.courses.length % ICONS.length], archived: false, examDate: '', ext: extC(mc.id) };
      next.courses.push(c);
      addedCourses++;
    }
    local.set(String(mc.id), c.id);
  }
  for (const it of snapshot.items.filter(i => pick.items.has(String(i.id)))) {
    const courseId = local.get(String(it.courseId)) || next.courses.find(x => x.ext === extC(it.courseId))?.id;
    if (!courseId) continue;
    const existing = next.tasks.find(t => t.ext === extT(it.id));
    if (existing) {
      if (existing.date !== (it.due || '') || existing.title !== it.name.slice(0, 200)) { existing.date = it.due || ''; existing.title = it.name.slice(0, 200); updatedTasks++; }
    } else {
      next.tasks.push({ id: uid(), courseId, title: String(it.name).slice(0, 200), date: validDate(it.due) ? it.due : '', planned: '', minutes: 60, done: false, kind: 'assignment', time: '', doneAt: '', ext: extT(it.id) });
      addedTasks++;
    }
  }
  return { state: validate(next), addedCourses, addedTasks, updatedTasks };
}

/** Convert generated slides [{title, bullets[], notes}] into lesson markdown. */
export function slidesToMarkdown(slides) {
  return slides.map(s => `# ${s.title}\n${(s.bullets || []).map(b => '- ' + b).join('\n')}${s.notes ? '\n\n' + s.notes : ''}`).join('\n\n');
}

// ---------- Exams, readiness and automatic planning ----------
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00') - Date.parse(a + 'T12:00:00')) / 86400000);
const CARD_MIN = 2, QUESTION_MIN = 2;

/** The nearest exam after `date` for each active course, from the course exam date or an open exam task. */
export function upcomingExams(d, date = today()) {
  const out = [];
  for (const c of d.courses.filter(c => !c.archived)) {
    const dates = [c.examDate, ...d.tasks.filter(t => t.kind === 'exam' && !t.done && t.courseId === c.id).map(t => t.date || t.planned)].filter(x => x && x > date).sort();
    if (dates.length) out.push({ courseId: c.id, date: dates[0], days: dayDiff(date, dates[0]) });
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

function lastAnswers(d, courseId) {
  const qs = d.questions.filter(q => q.courseId === courseId), last = new Map();
  for (const r of d.reviews) last.set(r.questionId, r.correct);
  return { total: qs.length, practiced: qs.filter(q => last.has(q.id)).length, mastered: qs.filter(q => last.get(q.id) === true).length };
}

/** Minutes still needed from the material itself: unread cards plus questions not yet answered correctly. */
export function studyEstimate(d, courseId) {
  const p = courseProgress(d, courseId), a = lastAnswers(d, courseId);
  return (p.total - p.read) * CARD_MIN + (a.total - a.mastered) * QUESTION_MIN;
}

/** Exam readiness from recorded data only. No prediction or invented score. */
export function readiness(d, courseId, date = today()) {
  const exam = upcomingExams(d, date).find(e => e.courseId === courseId) || null;
  const planned = exam ? d.tasks.filter(t => !t.done && t.kind === 'study' && t.courseId === courseId && t.planned && t.planned >= date && t.planned < exam.date).reduce((a, t) => a + t.minutes, 0) : 0;
  return { coverage: courseProgress(d, courseId), answers: lastAnswers(d, courseId), exam, estimate: studyEstimate(d, courseId), planned };
}

/**
 * Propose study sessions before upcoming exams. Pure: returns a proposal, never changes state.
 * Existing open automatic sessions from today on are replaced; manual items are kept and their
 * minutes count against the daily goal. Each exam gets a final review the day before.
 */
export function autoPlan(d, date = today(), { horizon = 60 } = {}) {
  const exams = upcomingExams(d, date).filter(e => e.days <= horizon);
  const replaced = d.tasks.filter(t => t.auto && !t.done && t.planned && t.planned >= date);
  const kept = d.tasks.filter(t => !replaced.includes(t));
  const len = d.settings.minutes, goal = d.settings.dailyGoal;
  const cap = new Map();
  const capOf = day => cap.has(day) ? cap.get(day) : goal - kept.filter(t => !t.done && t.kind !== 'break' && t.planned === day).reduce((a, t) => a + t.minutes, 0);
  const use = (day, m) => cap.set(day, capOf(day) - m);
  const sessions = [], skipped = [], shortfall = [], need = new Map();
  const name = id => d.courses.find(c => c.id === id)?.name || '';
  for (const e of exams) {
    const est = studyEstimate(d, e.courseId);
    const manual = kept.filter(t => !t.done && t.kind === 'study' && t.courseId === e.courseId && t.planned >= date && t.planned < e.date).reduce((a, t) => a + t.minutes, 0);
    if (!est && !courseProgress(d, e.courseId).total && !d.questions.some(q => q.courseId === e.courseId)) { skipped.push({ courseId: e.courseId, exam: e.date, reason: 'אין בקורס סיכומים או שאלות, ולכן אי אפשר להעריך כמה ללמוד.' }); continue; }
    let last = addDays(e.date, -1);
    if (d.settings.shabbat && new Date(last + 'T12:00:00').getDay() === 6) last = addDays(last, -1);
    if (last >= date && capOf(last) >= 5) { const m = Math.min(len, capOf(last)); use(last, m); sessions.push({ courseId: e.courseId, date: last, minutes: m, title: `חזרה לפני המבחן: ${name(e.courseId)}` }); }
    need.set(e.courseId, Math.max(0, est - manual));
  }
  const end = exams.length ? exams.at(-1).date : date;
  const rest = day => d.settings.shabbat && new Date(day + 'T12:00:00').getDay() === 6;
  const studyDays = (from, to) => { let n = 0; for (let x = from; x < to; x = addDays(x, 1)) if (!rest(x)) n++; return Math.max(1, n); };
  for (let day = date; day < end; day = addDays(day, 1)) {
    if (rest(day)) continue;
    // Spread the work evenly over the days left (spaced study), most urgent course first, one session per course per day.
    const open = exams.filter(e => e.date > day && need.get(e.courseId) > 0)
      .sort((a, b) => need.get(b.courseId) / studyDays(day, b.date) - need.get(a.courseId) / studyDays(day, a.date));
    for (const e of open) {
      const room = Math.floor(capOf(day) / 5) * 5;
      if (room < 5) break;
      const share = Math.ceil(need.get(e.courseId) / studyDays(day, addDays(e.date, -1) > day ? addDays(e.date, -1) : e.date) / 5) * 5;
      const all = Math.ceil(need.get(e.courseId) / 5) * 5;
      let m = Math.min(room, len, Math.max(15, share), all);
      if (all - m > 0 && all - m < 10 && all <= room) m = all; // no tiny leftover session
      use(day, m); need.set(e.courseId, need.get(e.courseId) - m);
      sessions.push({ courseId: e.courseId, date: day, minutes: m, title: `לימוד לקראת המבחן: ${name(e.courseId)}` });
    }
  }
  for (const e of exams) if (need.get(e.courseId) > 0) shortfall.push({ courseId: e.courseId, exam: e.date, minutes: need.get(e.courseId) });
  sessions.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
  return { exams, sessions, skipped, shortfall, replaced: replaced.map(t => t.id) };
}

/** Apply an autoPlan proposal to a draft state. */
export function applyPlan(d, plan) {
  const gone = new Set(plan.replaced);
  d.tasks = d.tasks.filter(t => !gone.has(t.id));
  for (const s of plan.sessions) d.tasks.push({ id: uid(), courseId: s.courseId, title: s.title, date: '', planned: s.date, minutes: s.minutes, done: false, kind: 'study', time: '', doneAt: '', ext: '', auto: true });
  return d;
}

/** The morning reminder text for one day (null when there is nothing to say). Used by the server and by the app. */
export function dailyDigest(data, today, tomorrow) {
  if (!data?.tasks) return null;
  const open = data.tasks.filter(t => !t.done && t.kind !== 'break' && t.kind !== 'exam');
  const examTasks = data.tasks.filter(t => !t.done && t.kind === 'exam' && (t.date || t.planned) && [today, tomorrow].includes(t.date || t.planned));
  const late = open.filter(t => t.date && t.date < today).length;
  const dueToday = open.filter(t => t.date === today).map(t => t.title);
  const dueTomorrow = open.filter(t => t.date === tomorrow).map(t => t.title);
  const planned = open.filter(t => t.planned === today && t.date !== today).map(t => t.title);
  const exams = [...new Set([
    ...(data.courses || []).filter(c => !c.archived && (c.examDate === today || c.examDate === tomorrow)).map(c => (c.examDate === today ? 'היום' : 'מחר') + ' מבחן: ' + c.name),
    ...examTasks.map(t => ((t.date || t.planned) === today ? 'היום' : 'מחר') + ' מבחן: ' + ((data.courses || []).find(c => c.id === t.courseId)?.name || t.title)),
  ])];
  const parts = [];
  if (exams.length) parts.push(exams.join(', '));
  const lectures = (data.courses || []).flatMap(c => lecturesOn(c, today).map(l => `${c.name} ${l.time}`));
  if (lectures.length) parts.push('הרצאות היום: ' + lectures.slice(0, 4).join(', '));
  if (dueToday.length) parts.push('להגשה היום: ' + dueToday.slice(0, 3).join(', '));
  if (dueTomorrow.length) parts.push('להגשה מחר: ' + dueTomorrow.slice(0, 3).join(', '));
  if (planned.length) parts.push('מתוכנן להיום: ' + planned.slice(0, 3).join(', '));
  if (late) parts.push(late === 1 ? 'משימה אחת באיחור' : `${late} משימות באיחור`);
  const makeups = (data.attendance || []).filter(r => !r.present && !(data.tasks.find(t => t.id === r.taskId)?.done)).length;
  if (makeups) parts.push(makeups === 1 ? 'הרצאה אחת להשלמה' : `${makeups} הרצאות להשלמה`);
  return parts.length ? { title: 'StudyFlow - התוכנית להיום', body: parts.join(' · ').slice(0, 300) } : null;
}

// ---------- Points, levels and achievements (all derived from what the user actually did) ----------
export const LEVELS = [
  [0, 'מתחיל'], [100, 'סקרן'], [250, 'לומד'], [500, 'חוקר'], [900, 'מעמיק'], [1400, 'מומחה'], [2000, 'מאסטר'], [2800, 'גאון'],
];
/** Points: 2 per card read, 10 per correct answer (3 for trying), 1 per minute studied, 30 per recorded lecture, plus game points. */
export function points(d) {
  return d.reads.length * 2 + d.reviews.reduce((a, r) => a + (r.correct ? 10 : 3), 0) + Math.round(d.sessions.reduce((a, s) => a + s.minutes, 0))
    + d.notes.filter(n => n.kind === 'lecture').length * 30 + d.games.reduce((a, g) => a + g.points, 0);
}
export function level(d) {
  const p = points(d);
  let i = 0;
  while (i + 1 < LEVELS.length && p >= LEVELS[i + 1][0]) i++;
  const extra = i === LEVELS.length - 1 ? Math.floor((p - LEVELS[i][0]) / 1000) : 0;
  const from = LEVELS[i][0] + extra * 1000, to = i + 1 < LEVELS.length ? LEVELS[i + 1][0] : from + 1000;
  return { points: p, n: i + 1 + extra, name: LEVELS[i][1] + (extra ? ' ' + (extra + 1) : ''), from, to, ratio: (p - from) / (to - from) };
}
export const ACHIEVEMENTS = [
  { id: 'first-lesson', icon: 'book', name: 'שיעור ראשון', how: 'לקרוא את כל הכרטיסים של שיעור אחד' },
  { id: 'streak-7', icon: 'flame', name: 'שבוע רצוף', how: 'ללמוד 7 ימים ברצף' },
  { id: 'lecture', icon: 'mic', name: 'הרצאה מתומללת', how: 'לשמור תמלול של הרצאה' },
  { id: 'q100', icon: 'brain', name: '100 תשובות', how: 'לענות על 100 שאלות בתרגול' },
  { id: 'perfect', icon: 'trophy', name: 'אתגר מושלם', how: 'לענות נכון על כל השאלות באתגר (5 לפחות)' },
  { id: 'focus', icon: 'timer', name: '5 שעות ריכוז', how: 'לצבור 5 שעות של זמן למידה' },
  { id: 'ready', icon: 'target', name: 'מוכן למבחן', how: 'בקורס אחד: 90% מהחומר נקרא ו-80% מהשאלות נענו נכון' },
];
export function achievements(d, date = today()) {
  const has = {
    'first-lesson': d.notes.some(n => { const p = noteProgress(d, n); return p.total > 0 && p.read === p.total; }),
    'streak-7': streak(d, date) >= 7,
    lecture: d.notes.some(n => n.kind === 'lecture'),
    q100: d.reviews.length >= 100,
    perfect: d.games.some(g => g.kind === 'challenge' && g.total >= 5 && g.score === g.total),
    focus: d.sessions.reduce((a, s) => a + s.minutes, 0) >= 300,
    ready: d.courses.some(c => { const r = readiness(d, c.id, date); return r.coverage.total > 0 && r.coverage.ratio >= 0.9 && r.answers.total >= 5 && r.answers.mastered / r.answers.total >= 0.8; }),
  };
  return ACHIEVEMENTS.map(a => ({ ...a, earned: Boolean(has[a.id]) }));
}

// ---------- Learning path: lessons in order, with where the user stands ----------
export function coursePath(d, courseId) {
  const notes = d.notes.filter(n => n.courseId === courseId).sort((a, b) => a.position - b.position || a.updatedAt.localeCompare(b.updatedAt));
  let next = false;
  return notes.map(n => {
    const p = noteProgress(d, n);
    const state = p.total && p.read === p.total ? 'done' : !next ? (next = true, p.read ? 'current' : 'next') : 'later';
    return { id: n.id, title: n.title, kind: n.kind, read: p.read, total: p.total, state };
  });
}

// ---------- Quick challenge: multiple choice from the user's own material ----------
/**
 * Items come from the question bank (recorded as reviews), the glossary and definitions in the summaries.
 * Wrong options are other answers from the same course (then from other courses). Items without 2 wrong options are skipped.
 */
export function challengeItems(d, courseId, cardQuestions = [], n = 10, rnd = Math.random) {
  const inCourse = x => !courseId || x.courseId === courseId;
  const pool = [
    ...d.questions.filter(inCourse).map(q => ({ prompt: q.prompt, answer: q.answer, questionId: q.id, courseId: q.courseId })),
    ...d.glossary.filter(inCourse).map(g => ({ prompt: `מה הפירוש של "${g.term}"?`, answer: g.definition, courseId: g.courseId })),
    ...cardQuestions.map(q => ({ prompt: q.prompt, answer: q.answer, courseId })),
  ].filter(x => x.answer.length <= 220);
  const seen = new Set(), items = pool.filter(x => { const k = x.prompt + '|' + x.answer; if (seen.has(k)) return false; seen.add(k); return true; });
  const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const others = [...new Set([...items.map(x => x.answer), ...d.questions.map(q => q.answer).filter(a => a.length <= 220)])];
  const out = [];
  for (const it of shuffle([...items])) {
    const wrong = shuffle(others.filter(a => a !== it.answer && a.trim() !== it.answer.trim())).slice(0, 3);
    if (wrong.length < 2) continue;
    out.push({ ...it, options: shuffle([it.answer, ...wrong]) });
    if (out.length >= n) break;
  }
  return out;
}
/** 10 points per correct answer, +5 from the third correct in a row. */
export function challengePoints(answers) {
  let run = 0, pts = 0;
  for (const ok of answers) { if (ok) { run++; pts += 10 + (run >= 3 ? 5 : 0); } else run = 0; }
  return pts;
}

// ---------- Concept map: lesson cards and the terms inside them, with mastery ----------
export function conceptMap(d, noteId) {
  const n = d.notes.find(x => x.id === noteId);
  if (!n) return null;
  const cards = noteCards(n), read = readSet(d, noteId);
  const last = new Map();
  for (const r of d.reviews) last.set(r.questionId, r.correct);
  const qs = d.questions.filter(q => q.courseId === n.courseId);
  const termState = term => {
    const t = term.toLowerCase(), related = qs.filter(q => (q.prompt + ' ' + q.answer).toLowerCase().includes(t));
    if (related.some(q => last.get(q.id) === true)) return 'known';
    if (related.some(q => last.get(q.id) === false)) return 'weak';
    return '';
  };
  return {
    title: n.title,
    cards: cards.map(c => {
      const terms = new Set();
      for (const m of c.body.matchAll(/\*\*([^*\n]{2,40})\*\*/g)) terms.add(m[1].trim());
      for (const line of c.body.split('\n')) { const m = /^\s*(?:[-•*]\s*)?([^:.?!\n]{2,30}?)\s*(?::|\s[-–]\s)\s*\S/.exec(line.replace(/\*\*/g, '')); if (m && m[1].split(' ').length <= 4) terms.add(m[1].trim()); }
      for (const g of d.glossary.filter(g => g.courseId === n.courseId)) if (c.body.includes(g.term)) terms.add(g.term);
      const seen = read.has(c.id);
      return { id: c.id, index: c.index, title: c.title || n.title, seen, terms: [...terms].slice(0, 6).map(t => ({ term: t, state: termState(t) || (seen ? 'seen' : 'new') })) };
    }),
  };
}

// ---------- Weekly repeating tasks ----------
/** Marks a task done or not done. A weekly task that is completed creates its next week's copy (once). */
export function toggleTask(d, id, date = today()) {
  const t = d.tasks.find(x => x.id === id);
  if (!t) return;
  t.done = !t.done; t.doneAt = t.done ? date : '';
  if (!t.done || t.repeat !== 'weekly') return;
  const date2 = t.date ? addDays(t.date, 7) : '', planned2 = t.planned ? addDays(t.planned, 7) : '';
  if (!date2 && !planned2) return;
  if (d.tasks.some(x => x.repeat === 'weekly' && x.courseId === t.courseId && x.title === t.title && x.date === date2 && x.planned === planned2)) return;
  d.tasks.push({ ...t, id: uid(), date: date2, planned: planned2, done: false, doneAt: '', ext: '', auto: false });
}

// ---------- Lecture timetable, attendance and make-ups ----------
const weekday = date => new Date(date + 'T12:00:00').getDay();
/** Lectures of a course on a given date, earliest first. */
export function lecturesOn(c, date) {
  if (!c?.lectures?.length || c.archived || (c.lecturesFrom && date < c.lecturesFrom)) return [];
  const w = weekday(date);
  return c.lectures.filter(l => l.day === w).sort((a, b) => a.time.localeCompare(b.time));
}
/** The next lecture date strictly after `date` (or '' when the course has no timetable). */
export function nextLectureDate(c, date) {
  if (!c?.lectures?.length) return '';
  for (let i = 1; i <= 7; i++) { const x = addDays(date, i); if (c.lectures.some(l => l.day === weekday(x))) return x; }
  return '';
}
/** All lectures of the day across courses, with their attendance mark if there is one. */
export function todayLectures(d, date = today()) {
  const out = [];
  for (const c of d.courses) for (const l of lecturesOn(c, date)) {
    out.push({ course: c, date, time: l.time, mark: d.attendance.find(r => r.courseId === c.id && r.date === date) || null });
  }
  return out.sort((a, b) => a.time.localeCompare(b.time));
}
/** Lectures that already took place in the last `days` days and still have no attendance mark. */
export function unmarkedLectures(d, now = new Date(), days = 7) {
  const date = today(now), time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const out = [];
  for (let i = days - 1; i >= 0; i--) {
    const x = addDays(date, -i);
    for (const c of d.courses) {
      if (c.lecturesFrom && x < c.lecturesFrom) continue;
      const ls = lecturesOn(c, x);
      if (!ls.length || d.attendance.some(r => r.courseId === c.id && r.date === x)) continue;
      if (x === date && ls[0].time > time) continue;
      out.push({ course: c, date: x, time: ls[0].time });
    }
  }
  return out;
}
/** Records attendance for a course on a date. Missing a lecture adds a make-up task due by the next lecture. */
export function markAttendance(d, courseId, date, present, now = today()) {
  const c = d.courses.find(x => x.id === courseId);
  if (!c) throw Error('הקורס לא נמצא.');
  let r = d.attendance.find(x => x.courseId === courseId && x.date === date);
  if (!r) { r = { id: uid(), courseId, date, present, taskId: '' }; d.attendance.push(r); }
  r.present = present;
  const task = r.taskId && d.tasks.find(t => t.id === r.taskId);
  if (present) {
    if (task && !task.done) d.tasks = d.tasks.filter(t => t.id !== task.id);
    if (!task || !task.done) r.taskId = '';
    return r;
  }
  if (task) return r;
  const due = nextLectureDate(c, date > now ? date : now) || addDays(date, 7);
  const planned = addDays(now > date ? now : date, 1) <= due ? addDays(now > date ? now : date, 1) : due;
  const shortD = new Date(date + 'T12:00:00').toLocaleDateString('he-IL', { day: 'numeric', month: 'numeric' });
  const t = { id: uid(), courseId, title: `השלמת הרצאה מ-${shortD}`, date: due, planned, minutes: 90, done: false, kind: 'study', time: '', doneAt: '', ext: '', auto: false, repeat: '' };
  d.tasks.push(t);
  r.taskId = t.id;
  return r;
}
/** Attendance summary for a course: only what was marked. */
export function attendanceStats(d, courseId) {
  const rs = d.attendance.filter(r => r.courseId === courseId);
  const missed = rs.filter(r => !r.present);
  const pending = missed.filter(r => { const t = r.taskId && d.tasks.find(x => x.id === r.taskId); return !t || !t.done; });
  return { marked: rs.length, present: rs.length - missed.length, missed: missed.length, pending, madeUp: missed.length - pending.length };
}

// ---------- Grades, weighted average and target ----------
/** Weighted average over courses that have both credits and a final grade, and what the rest need for the target. */
export function gradeSummary(d, target = d.settings?.targetAvg ?? null) {
  const withCredits = d.courses.filter(c => c.credits);
  const graded = withCredits.filter(c => c.grade !== null && c.grade !== undefined);
  const open = withCredits.filter(c => c.grade === null || c.grade === undefined);
  const credits = graded.reduce((s, c) => s + c.credits, 0);
  const sum = graded.reduce((s, c) => s + c.credits * c.grade, 0);
  const avg = credits ? sum / credits : null;
  const openCredits = open.reduce((s, c) => s + c.credits, 0);
  let need = null;
  if (target !== null && openCredits) need = (target * (credits + openCredits) - sum) / openCredits;
  return { avg, credits, graded, open, openCredits, need, target, missingCredits: d.courses.filter(c => !c.archived && !c.credits).length };
}
