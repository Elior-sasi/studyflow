import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../model.mjs';

function base() {
  const d = M.emptyState();
  d.settings.minutes = 30; d.settings.dailyGoal = 60;
  d.courses.push({ id: 'c1', name: 'סטטיסטיקה', description: '', instructor: '', color: 'blue', icon: 'chart', archived: false, examDate: '2026-12-10', ext: '' });
  d.courses.push({ id: 'c2', name: 'פסיכולוגיה', description: '', instructor: '', color: 'pink', icon: 'brain', archived: false, examDate: '2026-12-05', ext: '' });
  const text = Array.from({ length: 20 }, (_, i) => `# נושא ${i + 1}\nתוכן`).join('\n');
  d.notes.push({ id: 'n1', courseId: 'c1', title: 'שיעור 1', text, updatedAt: '2026-11-01T00:00:00Z', position: 0, kind: 'summary' });
  d.notes.push({ id: 'n2', courseId: 'c2', title: 'שיעור 1', text, updatedAt: '2026-11-01T00:00:00Z', position: 0, kind: 'summary' });
  return M.validate(d);
}

test('upcomingExams uses course dates and open exam tasks', () => {
  const d = base();
  d.tasks.push({ id: 't', courseId: 'c1', title: 'בוחן', date: '2026-12-02', planned: '', minutes: 60, done: false, kind: 'exam', time: '', doneAt: '', ext: '', auto: false });
  const ex = M.upcomingExams(d, '2026-11-28');
  assert.deepEqual(ex.map(e => [e.courseId, e.date]), [['c1', '2026-12-02'], ['c2', '2026-12-05']]);
});

test('autoPlan covers the estimate, respects the daily goal and adds a final review', () => {
  const d = base();
  const p = M.autoPlan(d, '2026-11-28');
  const perDay = {};
  for (const s of p.sessions) perDay[s.date] = (perDay[s.date] || 0) + s.minutes;
  assert.ok(Object.values(perDay).every(m => m <= 60));
  assert.ok(p.sessions.every(s => s.date >= '2026-11-28'));
  assert.ok(p.sessions.some(s => s.courseId === 'c2' && s.date === '2026-12-04' && s.title.startsWith('חזרה')));
  assert.ok(p.sessions.filter(s => s.courseId === 'c2').every(s => s.date < '2026-12-05'));
  const c1 = p.sessions.filter(s => s.courseId === 'c1' && !s.title.startsWith('חזרה')).reduce((a, s) => a + s.minutes, 0);
  assert.ok(c1 >= 40);
  assert.deepEqual(p.shortfall, []);
});

test('autoPlan reports a shortfall instead of overbooking', () => {
  const d = base(); d.settings.dailyGoal = 5;
  const p = M.autoPlan(d, '2026-12-03');
  assert.ok(p.shortfall.length > 0);
});

test('autoPlan skips a course with no material and replaces earlier automatic sessions', () => {
  let d = base();
  d.notes = d.notes.filter(n => n.courseId !== 'c2');
  const p = M.autoPlan(d, '2026-11-28');
  assert.equal(p.skipped[0].courseId, 'c2');
  d = M.validate(M.applyPlan(structuredClone(d), p));
  const n = d.tasks.length;
  const again = M.autoPlan(d, '2026-11-28');
  assert.equal(again.replaced.length, n);
  d = M.validate(M.applyPlan(structuredClone(d), again));
  assert.equal(d.tasks.length, again.sessions.length);
});

test('readiness counts coverage and last answers only', () => {
  const d = base();
  d.questions.push({ id: 'q1', courseId: 'c1', prompt: 'א', answer: 'ב' }, { id: 'q2', courseId: 'c1', prompt: 'ג', answer: 'ד' });
  d.reviews.push({ id: 'r1', questionId: 'q1', correct: false, date: '2026-11-20' }, { id: 'r2', questionId: 'q1', correct: true, date: '2026-11-21' });
  const r = M.readiness(d, 'c1', '2026-11-28');
  assert.deepEqual(r.answers, { total: 2, practiced: 1, mastered: 1 });
  assert.equal(r.exam.date, '2026-12-10');
  assert.equal(r.estimate, 20 * 2 + 1 * 2);
});

test('autoPlan spreads work and can skip Shabbat', () => {
  const d = base(); d.settings.shabbat = true;
  const p = M.autoPlan(d, '2026-11-28');
  assert.ok(p.sessions.every(s => new Date(s.date + 'T12:00:00').getDay() !== 6));
  const c2days = new Set(p.sessions.filter(s => s.courseId === 'c2').map(s => s.date));
  assert.ok(c2days.size >= 3, 'study spread over several days');
});
