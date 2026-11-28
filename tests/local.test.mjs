import test from 'node:test';
import assert from 'node:assert/strict';
import { tokens, units, localQuestions, localTeach, localSlides, localAnswer } from '../local.mjs';
import { splitCards } from '../content.mjs';

const text = '# התפלגות נורמלית\n- התפלגות רציפה בצורת פעמון\n- מוגדרת על ידי **ממוצע** וסטיית תקן\nסטיית תקן: מדד לפיזור הערכים סביב הממוצע.\n\n# משפט הגבול המרכזי\nמשפט הגבול המרכזי הוא כלל שלפיו ממוצעים של מדגמים גדולים מתקרבים להתפלגות נורמלית.';
const cards = splitCards('סטטיסטיקה', text).map((c, i) => ({ ...c, index: i }));

test('tokens drop prefixes and stop words consistently', () => {
  assert.deepEqual(tokens('והתפלגות של הממוצע'), tokens('התפלגות ממוצע'));
});

test('units split bullets and sentences', () => {
  assert.equal(units(cards[0].body).length, 3);
});

test('local questions come only from the text', () => {
  const q = localQuestions(cards);
  assert.ok(q.some(x => x.prompt === 'מה זה סטיית תקן?' && /פיזור/.test(x.answer)));
  assert.ok(q.some(x => x.prompt === 'מה זה משפט הגבול המרכזי?' && /מדגמים גדולים/.test(x.answer)));
  assert.ok(q.some(x => /^השלימו: .*_____/.test(x.prompt) && x.answer === 'ממוצע'));
  for (const x of q) assert.ok(text.replace(/\*\*/g, '').includes(x.answer));
});

test('local teach finds covered and missing parts, never claims errors', () => {
  const r = localTeach(cards[0], 'זו התפלגות רציפה שנראית כמו פעמון');
  assert.equal(r.covered.length, 1);
  assert.equal(r.missing.length, 2);
  assert.deepEqual(r.wrong, []);
  assert.match(r.question, /איך היית מסביר/);
  const full = localTeach(cards[0], 'התפלגות רציפה בצורת פעמון שמוגדרת על ידי ממוצע וסטיית תקן, וסטיית התקן מודדת את הפיזור של הערכים סביב הממוצע');
  assert.deepEqual(full.missing, []);
});

test('local slides follow the cards', () => {
  const s = localSlides('סטטיסטיקה', cards);
  assert.equal(s.length, 2);
  assert.equal(s[0].title, 'התפלגות נורמלית');
  assert.equal(s[0].bullets.length, 3);
});

test('local answer quotes the best cards with source numbers', () => {
  assert.match(localAnswer([{ text: 'משפט הגבול\nממוצעים...' }]), /^מצאתי בסיכומים שלך:\n\[1\] משפט הגבול/);
  assert.equal(localAnswer([]), '');
});
