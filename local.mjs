// "Local Lumi": study helpers that run fully on the device, without AI and without a network.
// Everything is derived from the user's own summary text; nothing is invented.

const STOP = new Set(('של את על עם זה זו זאת גם או אם כי לא כן מה מי איך למה כמה הוא היא הם הן אני אתה יש אין עוד רק כל בין אל לי לך לו לה ' +
  'אשר שהוא שהיא כאשר כך לכן אבל אך בו בה בהם להם אותו אותה אותם יותר פחות מאוד כמו לפי ידי עד אחרי לפני בזמן תוך כדי ' +
  'הזה הזאת האלה אלה היה היו היתה יהיה להיות ניתן אפשר צריך מתוך עבור the a an of to in is are and or for on with by as be it this that').split(' '));

/** Content tokens: lowercase letters/digits, Hebrew one-letter prefixes removed, stop words dropped. */
export function tokens(s) {
  return (String(s).toLowerCase().replace(/[֑-ׇ]/g, '').match(/[\p{L}\p{N}]+/gu) || [])
    .filter(w => !STOP.has(w))
    .map(w => { for (let i = 0; i < 2 && /^[והבכלמש]/.test(w) && w.length > 4; i++) w = w.slice(1); return w; })
    .filter(w => w.length > 2 && !STOP.has(w));
}
/** Loose match for Hebrew inflection: equal, or one starts with the other and they share at least 4 letters. */
function same(a, b) {
  if (a === b) return true;
  const n = Math.min(a.length, b.length);
  return n >= 4 && (a.startsWith(b) || b.startsWith(a) || (n >= 5 && a.slice(0, n - 1) === b.slice(0, n - 1)));
}
const has = (list, w) => list.some(x => same(x, w));
const clean = s => s.replace(/\*\*/g, '').replace(/^\s*[-•*]\s*/, '').replace(/\s+/g, ' ').trim();
const short = (s, n = 140) => s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…' : s;

/** Study units of a card: bullet lines and sentences. */
export function units(body) {
  const out = [];
  for (const raw of String(body).split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (/^[-•*]\s/.test(line)) { out.push(clean(line)); continue; }
    for (const s of clean(line).split(/(?<=[.!?])\s+/)) if (s.trim()) out.push(s.trim());
  }
  return out.filter(u => tokens(u).length);
}

/** Questions from a card's own text: definitions ("X: Y", "X - Y", "X הוא Y") and bold terms (fill in the blank). */
export function localQuestions(cards, limit = 5) {
  const out = [], seen = new Set();
  const add = (prompt, answer, source) => {
    const key = prompt + '|' + answer;
    if (seen.has(key) || out.length >= limit || answer.length < 2) return;
    seen.add(key); out.push({ prompt, answer, source });
  };
  for (const c of cards) {
    for (const raw of String(c.body).split('\n')) {
      const line = clean(raw);
      if (!line) continue;
      const def = /^([^:.?!]{2,60}?)\s*(?::|\s[-–]\s)\s*(.{4,})$/.exec(line);
      if (def && def[1].split(' ').length <= 6) { add(`מה זה ${def[1].trim()}?`, def[2].trim(), c.index); continue; }
      const is = /^([^,.?!]{2,50}?)\s+(?:הוא|היא|הם|הן|הינו|הינה)\s+(.{6,})$/.exec(line);
      if (is && is[1].split(' ').length <= 5) { add(`מה זה ${is[1].trim()}?`, is[2].replace(/\.$/, '').trim(), c.index); continue; }
    }
    for (const raw of String(c.body).split('\n')) {
      for (const m of raw.matchAll(/\*\*([^*]{2,60})\*\*/g)) {
        const sentence = clean(raw);
        const blank = sentence.replace(m[1], '_____');
        if (blank !== sentence && tokens(blank).length >= 2) add(`השלימו: ${short(blank, 200)}`, m[1].trim(), c.index);
      }
    }
  }
  return out;
}

/**
 * Compare the user's explanation with one card. Units whose key words mostly appear count as covered.
 * It cannot judge correctness, so "wrong" stays empty and the result says so.
 */
export function localTeach(card, explanation) {
  const said = tokens(explanation);
  const covered = [], missing = [];
  for (const u of units(card.body)) {
    const t = [...new Set(tokens(u))];
    const hit = t.filter(w => has(said, w)).length;
    (hit / t.length >= 0.5 || hit >= 3 ? covered : missing).push(short(u));
  }
  if (!covered.length && !missing.length && card.title) (has(said, tokens(card.title)[0] || '') ? covered : missing).push(card.title);
  const first = missing[0] ? tokens(missing[0])[0] : '';
  return { covered: covered.slice(0, 8), missing: missing.slice(0, 8), wrong: [], question: missing.length ? `איך היית מסביר את החלק הזה: "${short(missing[0], 90)}"?` : '', local: true, term: first };
}

/** Slides from the summary structure: one slide per card, long cards split, short bullet lines. */
export function localSlides(title, cards) {
  const slides = [];
  for (const c of cards) {
    const bullets = units(c.body).map(u => { const w = u.split(' '); return w.length > 18 ? w.slice(0, 16).join(' ') + '…' : u; });
    const t = c.title || title;
    if (!bullets.length) { slides.push({ title: t, bullets: [], notes: '' }); continue; }
    for (let i = 0; i < bullets.length; i += 5) slides.push({ title: i ? `${t} (המשך)` : t, bullets: bullets.slice(i, i + 5), notes: '' });
  }
  return slides.slice(0, 40);
}

/** Answer a study question from the best matching cards (already ranked by retrieve()). */
export function localAnswer(sources) {
  if (!sources.length) return '';
  const top = sources.slice(0, 2);
  return 'מצאתי בסיכומים שלך:\n' + top.map((s, i) => `[${i + 1}] ${short(s.text.replace(/\n+/g, ' ').replace(/\*\*/g, ''), 420)}`).join('\n');
}
