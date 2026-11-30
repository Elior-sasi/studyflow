import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../model.mjs';
import { splitCards } from '../content.mjs';

function base() {
  const d = M.emptyState();
  d.courses.push({ id: 'c1', name: 'סטט', description: '', instructor: '', color: 'blue', icon: 'chart', archived: false, examDate: '', ext: '' });
  d.notes.push({ id: 'n1', courseId: 'c1', title: 'מבוא', text: '# א\nממוצע: סכום חלקי מספר\n# ב\n**חציון** הוא האמצע', updatedAt: '2026-11-01T00:00:00Z', position: 0, kind: 'summary' });
  d.notes.push({ id: 'n2', courseId: 'c1', title: 'פיזור', text: '# ג\nסטיית תקן מודדת פיזור', updatedAt: '2026-11-02T00:00:00Z', position: 1, kind: 'summary' });
  d.notes.push({ id: 'n3', courseId: 'c1', title: 'נורמלית', text: 'פעמון', updatedAt: '2026-11-03T00:00:00Z', position: 2, kind: 'summary' });
  for (const [i, [p, a]] of [['מה זה ממוצע?', 'סכום חלקי מספר'], ['מה זה חציון?', 'הערך האמצעי'], ['מה זה שכיח?', 'הערך הנפוץ'], ['מה זה טווח?', 'גבוה פחות נמוך']].entries()) d.questions.push({ id: 'q' + i, courseId: 'c1', prompt: p, answer: a });
  return M.validate(d);
}

test('games are validated and kept; bad games are rejected', () => {
  const d = base();
  d.games.push({ id: 'g1', courseId: 'c1', kind: 'challenge', date: '2026-11-29', score: 5, total: 5, points: 60 });
  assert.equal(M.validate(d).games.length, 1);
  assert.throws(() => M.validate({ ...d, games: [{ id: 'g2', courseId: 'c1', kind: 'x', date: '2026-11-29', score: 1, total: 1, points: 1 }] }));
  assert.throws(() => M.validate({ ...d, games: [{ id: 'g3', courseId: 'c1', kind: 'flip', date: '2026-11-29', score: 6, total: 5, points: 1 }] }));
});

test('points and levels come from real activity', () => {
  const d = base();
  assert.equal(M.level(d).name, 'מתחיל');
  d.reviews.push({ id: 'r1', questionId: 'q0', correct: true, date: '2026-11-29' }, { id: 'r2', questionId: 'q1', correct: false, date: '2026-11-29' });
  d.games.push({ id: 'g1', courseId: 'c1', kind: 'challenge', date: '2026-11-29', score: 5, total: 5, points: 90 });
  const L = M.level(M.validate(d));
  assert.equal(L.points, 10 + 3 + 90);
  assert.equal(L.name, 'סקרן');
  assert.ok(L.ratio > 0 && L.ratio < 1);
});

test('achievements: perfect challenge and first lesson', () => {
  let d = base();
  assert.equal(M.achievements(d).filter(a => a.earned).length, 0);
  d.games.push({ id: 'g1', courseId: 'c1', kind: 'challenge', date: '2026-11-29', score: 5, total: 5, points: 60 });
  const n3 = d.notes.find(n => n.id === 'n3');
  for (const c of M.noteCards(n3)) d = M.markRead(d, 'n3', c.id, '2026-11-29');
  const got = M.achievements(M.validate(d)).filter(a => a.earned).map(a => a.id);
  assert.deepEqual(got.sort(), ['first-lesson', 'perfect']);
});

test('path: done, current, next and later in lesson order', () => {
  let d = base();
  for (const c of M.noteCards(d.notes[0])) d = M.markRead(d, 'n1', c.id, '2026-11-29');
  d = M.markRead(d, 'n2', M.noteCards(d.notes[1])[0].id, '2026-11-29');
  assert.deepEqual(M.coursePath(d, 'c1').map(x => x.state), ['done', 'done', 'next']);
});

test('challenge: multiple choice from the bank with real wrong options', () => {
  const d = base();
  let seed = 1;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const items = M.challengeItems(d, 'c1', [], 10, rnd);
  assert.equal(items.length, 4);
  for (const it of items) { assert.ok(it.options.includes(it.answer)); assert.ok(it.options.length >= 3); assert.equal(new Set(it.options).size, it.options.length); }
  assert.ok(items.some(it => it.questionId));
  assert.equal(M.challengePoints([true, true, true, false, true]), 10 + 10 + 15 + 10);
});

test('concept map: cards with terms and their state', () => {
  let d = base();
  d.reviews.push({ id: 'r1', questionId: 'q1', correct: true, date: '2026-11-29' });
  d = M.markRead(M.validate(d), 'n1', M.noteCards(d.notes[0])[0].id, '2026-11-29');
  const m = M.conceptMap(d, 'n1');
  assert.equal(m.cards.length, 2);
  assert.deepEqual(m.cards[0].terms, [{ term: 'ממוצע', state: 'seen' }]);
  assert.deepEqual(m.cards[1].terms, [{ term: 'חציון', state: 'known' }]);
});
