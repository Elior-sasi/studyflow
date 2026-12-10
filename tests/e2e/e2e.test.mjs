// End-to-end tests in real Chrome at an iPhone-sized viewport.
// Run: npm run e2e   (CHROME_PATH can point to a Chrome/Chromium binary)
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';

const PORT = 4300 + Math.floor(Math.random() * 500);
const BASE = `http://localhost:${PORT}`;
const CHROME = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(existsSync);
const AXE = await readFile(new URL('../../node_modules/axe-core/axe.min.js', import.meta.url), 'utf8');

let server, browser, ctx, page;
const errors = [];

test.before(async () => {
  server = spawn(process.execPath, ['scripts/dev-server.mjs', '--mock-ai', `--port=${PORT}`], { cwd: new URL('../..', import.meta.url), stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise(r => server.stdout.once('data', r));
  browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'he-IL', hasTouch: true, acceptDownloads: true, permissions: ['microphone'] });
  page = await ctx.newPage();
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('dialog', d => d.accept());
  await page.goto(BASE + '/#home');
});
test.after(async () => { await browser?.close(); server?.kill(); });

async function axe(name) {
  if (!(await page.evaluate(() => !!window.axe))) await page.evaluate(AXE + '\n;0');
  const result = await page.evaluate(async () => {
    const r = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.map(v => `${v.id} (${v.impact}): ${v.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' | ')}`);
  });
  assert.deepEqual(result, [], `axe violations on ${name}`);
}
const main = () => page.locator('main');
const go = async hash => { await page.evaluate(h => { location.hash = h; }, hash); await page.waitForTimeout(150); };
const save = () => page.locator('#editor-submit').click();

test('first run is empty, honest and accessible', async () => {
  await assert.doesNotReject(page.locator('h1').first().waitFor());
  assert.equal(await page.locator('html').getAttribute('dir'), 'rtl');
  // Sign-in is required: every route shows the sign-in screen, without the tab bar
  assert.match(await main().innerText(), /מתחברים פעם אחת עם Google/);
  await page.getByRole('button', { name: 'המשך עם Google' }).waitFor();
  assert.equal(await page.locator('#tabbar').isVisible(), false);
  assert.equal(await page.getByRole('button', { name: 'מתחילים' }).count(), 0);
  await go('courses');
  await page.getByRole('button', { name: 'המשך עם Google' }).waitFor();
  await axe('sign-in gate');
  // Local tests continue without a real Google account
  await page.evaluate(() => localStorage.setItem('studyflow-e2e', '1'));
  await page.goto(BASE + '/#home'); await page.reload();
  await page.getByRole('button', { name: /הוספת קורס ראשון/ }).waitFor();
  assert.match(await main().innerText(), /עוד אין נתונים/);
  assert.doesNotMatch(await main().innerText(), /\d+%/);
  await axe('home (empty)');
  await go('progress');
  assert.match(await main().innerText(), /אין עדיין כרטיסי שיעור|אחרי שמוסיפים סיכום/);
  await axe('progress (empty)');
});

test('create a course and a summary, then read it as cards with persistence', async () => {
  await go('home');
  await page.getByRole('button', { name: 'הוספת קורס ראשון' }).click();
  await page.getByLabel('שם הקורס').fill('סטטיסטיקה');
  await page.getByLabel('מרצה (רשות)').fill('ד״ר לוי');
  await page.getByLabel('סגול').check();
  await save();
  await page.waitForURL(/#course\//);
  assert.match(await page.locator('h1').innerText(), /סטטיסטיקה/);
  await axe('course detail');

  await page.getByRole('button', { name: 'סיכום' }).first().click();
  await page.getByLabel('כותרת').fill('התפלגויות');
  await page.getByLabel('תוכן הסיכום').fill('# התפלגות נורמלית\n- התפלגות רציפה בצורת פעמון\n- מוגדרת על ידי **ממוצע** וסטיית תקן\n\n# משפט הגבול המרכזי\nממוצעים של מדגמים גדולים מתקרבים להתפלגות נורמלית.\n\n# שונות\nמדד לפיזור הערכים סביב הממוצע.');
  await save();
  await page.waitForURL(/#lesson\//);
  assert.match(await main().innerText(), /כרטיס 1 מתוך 3/);
  assert.equal(await page.locator('.slide strong').innerText(), 'ממוצע');
  await axe('lesson slides');

  await page.getByRole('button', { name: /הכרטיס הבא/ }).click();
  assert.match(await main().innerText(), /כרטיס 2 מתוך 3/);
  assert.match(await main().innerText(), /1 מתוך 3 כרטיסים נקראו/);
  // keyboard: ArrowRight goes back in RTL
  await page.locator('body').press('ArrowRight');
  assert.match(await main().innerText(), /כרטיס 1 מתוך 3/);
  await page.locator('body').press('ArrowLeft');

  await page.reload();
  await page.waitForTimeout(300);
  assert.match(await main().innerText(), /כרטיס 2 מתוך 3/, 'resumes at the saved card');
  await page.getByRole('button', { name: /הכרטיס הבא/ }).click();
  await page.getByRole('button', { name: /סיום השיעור/ }).click();
  assert.match(await main().innerText(), /3 מתוך 3 כרטיסים נקראו/);

  await go('courses');
  assert.match(await main().innerText(), /כיסוי חומר 100%/);
  await page.getByRole('button', { name: 'הושלמו' }).click();
  assert.equal(await page.getByRole('button', { name: 'הושלמו' }).getAttribute('aria-pressed'), 'true');
  assert.match(await main().innerText(), /סטטיסטיקה/);
  await axe('courses');
});

test('planner: add today task, complete it, see it in progress', async () => {
  await go('plan');
  await page.getByRole('button', { name: 'הוספה ליום הזה' }).click();
  await page.getByLabel('קורס').selectOption({ label: 'סטטיסטיקה' });
  await page.getByLabel('שם', { exact: true }).fill('תרגיל 3');
  await page.getByLabel('זמן מתוכנן בדקות').fill('50');
  await save();
  assert.match(await main().innerText(), /50 דקות/);
  await axe('planner day');
  await page.getByRole('button', { name: 'סימון כבוצע: תרגיל 3' }).click();
  assert.equal(await page.getByRole('button', { name: 'סימון כלא בוצע: תרגיל 3' }).getAttribute('aria-pressed'), 'true');
  await page.getByRole('button', { name: 'החודש' }).click();
  await axe('planner month');
  await page.getByRole('button', { name: 'השבוע' }).click();
  await axe('planner week');
  await go('progress');
  assert.match(await main().innerText(), /1 משימות הושלמו/);
  assert.match(await page.locator('.ring').getAttribute('aria-label'), /100%/);
  await axe('progress');
});

test('automatic planning before an exam, with readiness on the course', async () => {
  await go('courses');
  await page.getByRole('link', { name: /סטטיסטיקה/ }).first().click();
  await page.waitForURL(/#course\//);
  await page.getByRole('button', { name: 'עריכה', exact: true }).first().click();
  const exam = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 6); return d.toLocaleDateString('en-CA'); });
  await page.locator('#editor [name=examDate]').fill(exam);
  await save();
  assert.match(await main().innerText(), /מוכנות למבחן · בעוד 6 ימים/);
  assert.match(await main().innerText(), /זו לא תחזית ציון/);
  await axe('course readiness');
  await go('plan');
  await page.getByRole('button', { name: 'לתכנן לי לפני המבחנים' }).click();
  assert.match(await page.locator('#editor').innerText(), /חזרה לפני המבחן: סטטיסטיקה/);
  await axe('auto plan preview');
  await save();
  await page.getByRole('button', { name: 'השבוע', exact: true }).click();
  assert.match(await main().innerText(), /מפגשים אוטומטיים כבר בתוכנית/);
  await page.getByRole('button', { name: 'הסרת התכנון האוטומטי' }).click();
  assert.doesNotMatch(await main().innerText(), /חזרה לפני המבחן/);
  await page.getByRole('button', { name: 'היום', exact: true }).click();
});

test('practice with spaced repetition', async () => {
  await go('practice');
  await page.getByRole('button', { name: 'שאלה חדשה' }).click();
  await page.getByLabel('שאלה').fill('מה מגדיר התפלגות נורמלית?');
  await page.getByLabel('תשובה').fill('ממוצע וסטיית תקן');
  await save();
  await page.getByRole('button', { name: /התחלת סבב חזרה/ }).click();
  await page.getByRole('button', { name: 'הצגת התשובה' }).click();
  assert.match(await main().innerText(), /ממוצע וסטיית תקן/);
  await axe('practice revealed');
  await page.getByRole('button', { name: 'ידעתי' }).click();
  assert.match(await page.locator('#status').innerText(), /הסבב הסתיים/);
  await page.locator('summary', { hasText: 'סטטיסטיקה' }).click();
  assert.match(await main().innerText(), /1\/1 נענו נכון/);
});

test('summary review: preview a diff and accept, with version history', async () => {
  await go('courses');
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.locator('a.row-link', { hasText: 'התפלגויות' }).click();
  await page.getByRole('button', { name: 'סיכום', exact: true }).click();
  await page.getByRole('button', { name: /הצעת שינויים ובדיקה/ }).click();
  const box = page.getByLabel('הגרסה המוצעת');
  await box.fill((await box.inputValue()).replace('מדד לפיזור', 'מדד מרכזי לפיזור'));
  await page.getByRole('button', { name: 'עדכון תצוגת השינויים' }).click();
  assert.match(await page.locator('#diff').innerText(), /\[הוספה:/);
  assert.match(await page.locator('#diff-stats').innerText(), /נוספו/);
  await axe('review dialog');
  await page.getByRole('button', { name: 'אישור ושמירת השינויים' }).click();
  assert.match(await main().innerText(), /מדד מרכזי לפיזור/);
  assert.match(await main().innerText(), /1 גרסאות שמורות/);
});

test('Lumi: honest local mode, then mocked server AI with access code and cited sources', async () => {
  await go('lumi');
  assert.match(await main().innerText(), /לומי בסיסי/);
  // Without AI, Lumi answers on the device from the summaries, with a source link.
  await page.getByLabel('הודעה ללומי').fill('מה זה שונות?');
  await page.getByRole('button', { name: 'שליחה' }).click();
  await page.locator('.bubble.bot', { hasText: 'מצאתי בסיכומים שלך' }).waitFor();
  assert.match(await page.locator('#chat-log').innerText(), /לומי · במכשיר[\s\S]*פיזור הערכים/);
  await go('more');
  await page.getByLabel('קוד הגישה של לומי').fill('wrong');
  await page.getByRole('button', { name: 'חיבור ובדיקה' }).click();
  await page.waitForTimeout(300);
  assert.match(await page.locator('#status').innerText(), /קוד הגישה שגוי/);
  await page.getByLabel('קוד הגישה של לומי').fill('test-code');
  await page.getByRole('button', { name: 'חיבור ובדיקה' }).click();
  await page.locator('.badge.ok', { hasText: 'מחובר' }).waitFor();
  await axe('more/settings');
  await go('lumi');
  await page.getByLabel('הודעה ללומי').fill('מה אומר משפט הגבול המרכזי?');
  await page.getByRole('button', { name: 'שליחה' }).click();
  await page.locator('.bubble.bot:not(:has-text("במכשיר")) a').first().waitFor();
  const text = await page.locator('#chat-log').innerText();
  assert.match(text, /\[1\]/);
  assert.match(text, /משפט הגבול המרכזי/);
  assert.match(await page.locator('.bubble.bot').last().locator('a').first().getAttribute('href'), /#lesson\/.+\/1/);
  await axe('lumi chat');
});

test('AI proposals never overwrite without approval', async () => {
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.locator('a.row-link', { hasText: 'התפלגויות' }).click();
  await page.getByRole('button', { name: 'סיכום', exact: true }).click();
  const before = await main().innerText();
  await page.getByRole('button', { name: /לומי: הצעת שיפור/ }).click();
  await page.locator('#diff ins').first().waitFor();
  await page.locator('#cancel-editor').click();
  assert.equal(await main().innerText(), before, 'rejecting keeps the original');
  await page.getByRole('button', { name: 'תרגול', exact: true }).click();
  await page.getByRole('button', { name: /לומי: הצעת שאלות/ }).click();
  await page.getByText('שאלת בדיקה').first().waitFor();
  await save();
  assert.match(await page.locator('#status').innerText(), /1 שאלות נוספו/);
});

test('PDF import becomes lesson cards', async () => {
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.getByRole('button', { name: 'סיכום' }).first().click();
  await page.locator('#note-import').setInputFiles(new URL('../fixtures/sample.pdf', import.meta.url).pathname);
  await page.waitForFunction(() => document.getElementById('f-text').value.includes('# משפט הגבול המרכזי'), null, { timeout: 15000 });
  assert.match(await page.locator('#f-text').inputValue(), /סטיית תקן \(Standard Deviation\)/);
  await page.getByLabel('כותרת').fill('PDF בדיקה');
  await save();
  await page.waitForURL(/#lesson\//);
  assert.match(await main().innerText(), /כרטיס 1 מתוך 2/);
});

test('PowerPoint import, PowerPoint export and print view', async () => {
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.getByRole('button', { name: 'סיכום' }).first().click();
  await page.locator('#note-import').setInputFiles(new URL('../fixtures/sample.pptx', import.meta.url).pathname);
  await page.waitForFunction(() => document.getElementById('f-text').value.includes('# התפלגות נורמלית'));
  assert.equal(await page.getByLabel('כותרת').inputValue(), 'sample');
  await save();
  await page.waitForURL(/#lesson\//);
  assert.match(await main().innerText(), /כרטיס 1 מתוך 2/);
  assert.match(await main().innerText(), /יובא מקובץ/);
  await page.getByRole('button', { name: 'סיכום', exact: true }).click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'PowerPoint', exact: true }).click()]);
  assert.match(dl.suggestedFilename(), /\.pptx$/);
  const { pptxToMarkdown } = await import('../../importers.mjs');
  const back = await pptxToMarkdown(await readFile(await dl.path()));
  assert.equal(back.slides, 3, 'cover plus two slides');
  assert.match(back.markdown, /התפלגות נורמלית/);
  assert.match(back.markdown, /הערות המרצה: להדגיש/);
  await page.getByRole('button', { name: 'הדפסה / PDF' }).click();
  await page.waitForURL(/#print\//);
  await page.locator('.print-slide').first().waitFor();
  assert.equal(await page.locator('.print-slide').count(), 2);
  await axe('print view');
});

test('Lumi creates a summary, a presentation and a podcast from a lesson (mocked provider)', async () => {
  await page.evaluate(() => history.back());
  await page.waitForURL(/#lesson\//);
  await page.getByRole('button', { name: /לומי: סיכום/ }).click();
  await page.waitForFunction(() => document.querySelector('main').innerText.includes('נושא ראשון (בדיקה)'));
  assert.match(await page.locator('.page-head').innerText(), /סיכום: sample/);
  await page.evaluate(() => history.back());
  await page.waitForURL(/#lesson\//);
  await page.getByRole('button', { name: /לומי: מצגת/ }).click();
  await page.waitForFunction(() => document.querySelector('main').innerText.includes('מצגת: '));
  assert.match(await main().innerText(), /פתיחה \(בדיקה\)/);
  assert.match(await main().innerText(), /כרטיס 1 מתוך 2/);
  await page.getByRole('button', { name: /לומי: פודקאסט/ }).click();
  await page.waitForFunction(() => document.querySelector('main').innerText.includes('פודקאסט שלומי כתב'));
  assert.equal(await page.locator('#continuous').isChecked(), true);
  assert.equal(await page.getByRole('button', { name: /פקודות קוליות/ }).count(), 1);
  await axe('podcast lesson');
  // Teach Lumi: explain a topic and get grounded feedback.
  await page.getByRole('button', { name: 'תרגול', exact: true }).click();
  await page.getByRole('button', { name: 'בדיקת ההסבר' }).click();
  assert.match(await main().innerText(), /ההסבר קצר מדי/);
  await page.getByLabel('ההסבר שלך').fill('זו התפלגות בצורת פעמון, ומה שמגדיר אותה הוא החציון - שגוי בכוונה');
  await page.getByRole('button', { name: 'בדיקת ההסבר' }).click();
  await page.locator('.teach-result').waitFor();
  assert.match(await main().innerText(), /לא על ידי החציון/);
  assert.match(await main().innerText(), /שאלת המשך/);
  await axe('teach Lumi');
});

test('Moodle: wrong password refused, then courses and deadlines imported once', async () => {
  await go('more');
  await page.getByRole('button', { name: 'חיבור ל-Moodle', exact: true }).click();
  await page.getByRole('button', { name: 'אוניברסיטת בן גוריון' }).click();
  assert.equal(await page.getByLabel('כתובת האתר').inputValue(), 'https://moodle.bgu.ac.il/moodle');
  assert.equal(await page.evaluate(() => document.activeElement?.id), 'm-user');
  await axe('moodle connect with presets');
  await page.getByLabel('כתובת האתר').fill('https://moodle.example.ac.il');
  await page.getByLabel('שם משתמש').fill('student');
  await page.getByLabel('סיסמה').fill('wrong');
  await page.getByRole('button', { name: 'התחברות', exact: true }).click();
  await page.locator('#form-error', { hasText: 'שגויים' }).waitFor();
  await page.getByLabel('סיסמה').fill('right');
  await page.getByRole('button', { name: 'התחברות', exact: true }).click();
  await page.locator('#editor-title', { hasText: 'ייבוא מ-Moodle לבדיקה' }).waitFor();
  await axe('moodle import dialog');
  await page.getByRole('button', { name: 'ייבוא הנבחרים' }).click();
  await page.waitForTimeout(200);
  assert.match(await page.locator('#status').innerText(), /יובאו 1 קורסים ו-1 מטלות/);
  assert.match(await main().innerText(), /Moodle לבדיקה/);
  await page.getByRole('button', { name: 'סנכרון מ-Moodle', exact: true }).click();
  await page.locator('#editor-title', { hasText: 'ייבוא מ-' }).waitFor();
  await page.getByRole('button', { name: 'ייבוא הנבחרים' }).click();
  await page.waitForTimeout(200);
  assert.match(await page.locator('#status').innerText(), /יובאו 0 קורסים ו-0 מטלות/);
  await go('courses');
  assert.match(await main().innerText(), /מבוא לכלכלה/);
  await go('plan');
  await page.getByRole('button', { name: 'השבוע', exact: true }).click();
  const week = await main().innerText() + (await page.getByRole('button', { name: 'השבוע הבא' }).click(), await main().innerText());
  assert.match(week, /עבודה 1/);
});

async function signIn(p) {
  await p.evaluate(() => sessionStorage.setItem('sf-oauth', JSON.stringify({ state: 's1', nonce: 'n1', purpose: 'login', returnHash: '#more' })));
  await p.goto(BASE + '/?r=' + Math.random() + '#access_token=at&id_token=mock.id.token&state=s1&expires_in=3600&scope=openid');
  await p.locator('.badge.ok', { hasText: 'מחובר' }).first().waitFor();
  await p.waitForFunction(() => /סונכרן לאחרונה/.test(document.querySelector('main').innerText), null, { timeout: 10000 });
}

test('Google account sync: a second device receives the data, edits flow back, conflicts ask the user', async () => {
  await signIn(page);
  assert.equal(await page.evaluate(() => location.hash), '#more', 'OAuth fragment removed from the address bar');
  await axe('more with account');
  const phone = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'he-IL' });
  const p2 = await phone.newPage();
  p2.on('pageerror', e => errors.push('phone: ' + e.message));
  await p2.goto(BASE + '/#home');
  await signIn(p2);
  await p2.evaluate(() => { location.hash = 'courses'; });
  await p2.locator('main', { hasText: 'סטטיסטיקה' }).waitFor();
  // phone adds a course; laptop pulls it
  await p2.evaluate(() => { location.hash = 'home'; });
  await p2.getByRole('button', { name: 'הוספת קורס', exact: true }).click();
  await p2.getByLabel('שם הקורס').fill('קורס מהטלפון');
  await p2.locator('#editor-submit').click();
  await p2.waitForFunction(() => JSON.parse(localStorage.getItem('studyflow-sync')).dirty === false, null, { timeout: 10000 });
  await go('more');
  await page.getByRole('button', { name: 'סנכרון עכשיו' }).click();
  await page.waitForTimeout(500);
  await go('courses');
  assert.match(await main().innerText(), /קורס מהטלפון/);
  // both change; the laptop gets a conflict dialog
  await p2.evaluate(() => { location.hash = 'home'; });
  await p2.getByRole('button', { name: 'הוספת קורס', exact: true }).click();
  await p2.getByLabel('שם הקורס').fill('עוד מהטלפון');
  await p2.locator('#editor-submit').click();
  await p2.waitForFunction(() => JSON.parse(localStorage.getItem('studyflow-sync')).dirty === false, null, { timeout: 10000 });
  await page.evaluate(() => { const m = JSON.parse(localStorage.getItem('studyflow-sync')); localStorage.setItem('studyflow-sync', JSON.stringify({ ...m, dirty: true })); });
  await go('more');
  await page.getByRole('button', { name: 'סנכרון עכשיו' }).click();
  await page.locator('#editor-title', { hasText: 'יש שינויים בשני מכשירים' }).waitFor();
  await axe('sync conflict dialog');
  await page.locator('#editor-submit').click();
  await go('courses');
  assert.match(await main().innerText(), /עוד מהטלפון/);
  await phone.close();
});

test('backup export, delete everything, import restores it', async () => {
  await go('more');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ייצוא גיבוי מלא' }).click()]);
  const path = await dl.path();
  const backup = JSON.parse(await readFile(path, 'utf8'));
  assert.equal(backup.version, 3);
  assert.equal(backup.courses[0].name, 'סטטיסטיקה');
  assert.equal(JSON.stringify(backup).includes('test-code'), false, 'AI code is never in backups');
  assert.equal(JSON.stringify(backup).includes('mocktoken'), false, 'Moodle token is never in backups');
  assert.equal(/"session"|studyflow-sync/.test(JSON.stringify(backup)), false, 'account session is never in backups');
  const [ics] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'ייצוא קובץ יומן ICS', exact: true }).click()]);
  assert.match(await readFile(await ics.path(), 'utf8'), /BEGIN:VCALENDAR/);

  await page.getByRole('button', { name: 'מחיקת כל הנתונים' }).click();
  await page.waitForURL(/#home/);
  assert.match(await main().innerText(), /עוד אין נתונים/);
  await go('more');
  await page.locator('#backup-file').setInputFiles(path);
  await page.waitForTimeout(300);
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  assert.match(await main().innerText(), /סטטיסטיקה/);
  assert.match(await main().innerText(), /כיסוי חומר \d+%/);
  // corrupt import is rejected without changing data
  await go('more');
  await page.locator('#backup-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"version":3,"courses":"x"}') });
  await page.waitForTimeout(200);
  assert.match(await page.locator('#status').innerText(), /אינו תקין/);
  await go('courses');
  assert.match(await main().innerText(), /סטטיסטיקה/);
});

test('large text, light theme and high contrast reflow at 320px without horizontal scroll', async () => {
  await go('more');
  await page.getByLabel('בהירה').check();
  await page.getByLabel('ניגודיות גבוהה').check();
  await page.getByLabel('ניגודיות גבוהה').uncheck();
  for (let i = 0; i < 12; i++) await page.getByRole('button', { name: 'הגדלת טקסט' }).click();
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).fontSize), '40px');
  await page.setViewportSize({ width: 320, height: 700 });
  for (const r of ['home', 'courses', 'plan', 'progress', 'more', 'lumi']) {
    await go(r);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const culprits = overflow > 1 ? await page.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('main *, #dock *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > W + 1) && !e.closest('.sr-only'); }).slice(0, 4).map(e => e.tagName + '.' + e.className + ':' + (e.textContent || '').trim().slice(0, 24)); }) : [];
    assert.ok(overflow <= 1, `${r} overflows by ${overflow}px at 40px text: ${culprits.join(' | ')}`);
  }
  await go('home');
  await axe('home light theme, 40px');
  await go('more');
  await page.getByLabel('ניגודיות גבוהה').check();
  await axe('more, high contrast, 40px');
  // tap targets
  const small = await page.evaluate(() => [...document.querySelectorAll('button, a.button, #tabbar a')].filter(b => b.offsetParent).map(b => b.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44).length);
  assert.equal(small, 0, 'all visible controls are at least 44px');
  await page.getByLabel('ניגודיות גבוהה').uncheck();
  await page.getByLabel('כהה').check();
  for (let i = 0; i < 11; i++) await page.getByRole('button', { name: 'הקטנת טקסט' }).click();
  await page.setViewportSize({ width: 390, height: 844 });
});

test('works offline after the first visit', async () => {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await page.evaluate(() => navigator.serviceWorker.ready);
  await ctx.setOffline(true);
  await page.reload();
  await page.locator('h1').first().waitFor();
  await go('courses');
  assert.match(await main().innerText(), /סטטיסטיקה/);
  await ctx.setOffline(false);
});

test('lecture recording: consent, live transcription, saved as a lesson', async () => {
  // "Delete everything" earlier also removed the Lumi code (backups never include it): connect again.
  await page.reload();
  await go('more');
  await page.getByLabel('קוד הגישה של לומי').fill('test-code');
  await page.getByRole('button', { name: 'חיבור ובדיקה' }).click();
  await page.locator('.badge.ok', { hasText: 'מחובר' }).waitFor();
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.getByRole('button', { name: 'הקלטת הרצאה' }).click();
  await page.getByRole('heading', { level: 1, name: 'הקלטת הרצאה' }).waitFor();
  await page.getByRole('button', { name: 'התחלה', exact: true }).click();
  assert.match(await page.locator('#status').innerText(), /הסכמה להקלטה/);
  await axe('record setup');
  await page.getByLabel('שם השיעור').fill('הרצאה 5 - התפלגויות');
  await page.getByLabel(/המרצה הסכים/).check();
  await page.getByRole('radio', { name: /הקלטה ותמלול בענן/ }).check();
  await page.getByRole('button', { name: 'התחלה', exact: true }).click();
  await page.locator('#rec-time').waitFor();
  await page.waitForTimeout(2500);
  await axe('recording');
  await page.getByRole('button', { name: 'סיום ההקלטה' }).click();
  await page.getByRole('button', { name: 'שמירת התמלול כשיעור' }).waitFor({ timeout: 15000 });
  assert.match(await main().innerText(), /המרצה הסביר על התפלגות נורמלית/);
  await page.getByRole('button', { name: 'שמירת התמלול כשיעור' }).click();
  await page.waitForURL(/#lesson\//);
  await page.locator('main', { hasText: 'תמלול הרצאה' }).waitFor();
  assert.match(await main().innerText(), /דקות 0-4/);
});

test('live transcription with the phone recognizer: phrases become a lesson, no audio kept', async () => {
  await page.evaluate(() => {
    // A stand-in for the built-in recognizer: two final phrases, then it ends (and is restarted) like the real one.
    class FakeSR {
      start() { const said = ['ההרצאה היום על רגרסיה', 'מקדם המתאם נע בין מינוס אחת לאחת']; let i = 0;
        this.t = setInterval(() => { if (i < said.length) { const r = Object.assign([{ transcript: said[i++] }], { isFinal: true }); this.onresult?.({ resultIndex: 0, results: [r] }); } else { clearInterval(this.t); this.onend?.(); } }, 200); }
      stop() { clearInterval(this.t); }
    }
    window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
  });
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.getByRole('button', { name: 'הקלטת הרצאה' }).click();
  await page.getByRole('heading', { level: 1, name: 'הקלטת הרצאה' }).waitFor();
  await page.getByLabel('שם השיעור').fill('תמלול חי');
  await page.getByRole('radio', { name: /תמלול חי מהטלפון/ }).check();
  await page.getByLabel(/המרצה הסכים/).check();
  await axe('record mode choice');
  await page.getByRole('button', { name: 'התחלה', exact: true }).click();
  await page.locator('main', { hasText: 'מקדם המתאם' }).waitFor({ timeout: 10000 });
  await axe('live transcription');
  await page.getByRole('button', { name: 'סיום התמלול' }).click();
  await page.getByRole('button', { name: 'שמירת התמלול כשיעור' }).click();
  await page.locator('main', { hasText: 'תמלול הרצאה' }).waitFor();
  assert.match(await main().innerText(), /ההרצאה היום על רגרסיה/);
});

test('text recognition from a photo and from a scanned PDF', async () => {
  await go('courses');
  await page.getByRole('button', { name: 'הכל' }).click();
  await page.locator('a.row-link', { hasText: 'סטטיסטיקה' }).first().click();
  await page.getByRole('button', { name: 'סיכום' }).first().click();
  await page.locator('#note-ocr').setInputFiles(new URL('../fixtures/page.png', import.meta.url).pathname);
  await page.waitForFunction(() => document.getElementById('f-text').value.includes('בצורת פעמון'), null, { timeout: 15000 });
  await axe('ocr editor');
  await page.locator('#note-import').setInputFiles(new URL('../fixtures/scanned.pdf', import.meta.url).pathname);
  await page.waitForFunction(() => (document.getElementById('f-text').value.match(/# עמוד סרוק/g) || []).length === 2, null, { timeout: 20000 });
  assert.match(await page.locator('#f-text').inputValue(), /תיאור תרשים: עקומת פעמון/);
  await page.getByLabel('כותרת').fill('דפים סרוקים');
  await save();
  await page.waitForURL(/#lesson\//);
  assert.match(await main().innerText(), /כרטיס 1 מתוך 2/);
});

test('Lumi feels like one product: no AI provider names, only an access code', async () => {
  await go('more');
  await page.getByRole('button', { name: 'ניתוק מהמכשיר הזה' }).click();
  await page.getByLabel('קוד הגישה של לומי').waitFor();
  assert.doesNotMatch(await main().innerText(), /Groq|Gemini|Anthropic|OpenRouter|ivrit|Ozen|gsk_/i);
  await page.getByLabel('קוד הגישה של לומי').fill('test-code');
  await page.getByRole('button', { name: 'חיבור ובדיקה' }).click();
  await page.locator('.badge.ok', { hasText: 'מחובר' }).waitFor();
  assert.doesNotMatch(await main().innerText(), /Groq|Gemini|Anthropic|OpenRouter/i);
  await go('lumi');
  await page.getByLabel('הודעה ללומי').fill('מה זה משפט הגבול המרכזי?');
  await page.getByRole('button', { name: 'שליחה' }).click();
  await page.locator('.bubble.bot').last().waitFor();
  await page.waitForTimeout(400);
  assert.doesNotMatch(await main().innerText(), /Groq|Gemini|Anthropic|OpenRouter/i);
});

test('download page: version, accessible, and the app does not take it over', async () => {
  await page.goto(BASE + '/download/');
  await page.locator('#version', { hasText: 'גרסה 2.0.7' }).waitFor();
  assert.match(await page.locator('#dl-meta').innerText(), /4\.3 MB/);
  assert.equal(await page.getByRole('link', { name: /הורדה לאנדרואיד/ }).getAttribute('href'), 'https://github.com/Elior-sasi/studyflow/releases/download/android/StudyFlow.apk');
  await axe('download page');
  await page.goto(BASE + '/#home');
  await page.locator('main h1').waitFor();
});

test('learning experience: level, path, challenge, games, concept map and focus', async () => {
  await page.goto(BASE + '/#home'); await page.locator('main h1').waitFor();
  const ids = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('studyflow-v2')); return { c: d.courses[0].id, n: d.notes.find(n => n.courseId === d.courses[0].id)?.id }; });
  // Enough terms for a full challenge and for the games.
  await page.evaluate(cid => {
    const d = JSON.parse(localStorage.getItem('studyflow-v2'));
    const add = [['ממוצע', 'סכום הערכים חלקי מספרם'], ['חציון', 'הערך האמצעי בסדרה ממוינת'], ['שונות', 'ממוצע ריבועי הסטיות מהממוצע'], ['שכיח', 'הערך שמופיע הכי הרבה פעמים']];
    add.forEach(([term, definition], i) => d.glossary.push({ id: 'g-e2e-' + i, courseId: cid, term, original: '', definition }));
    localStorage.setItem('studyflow-v2', JSON.stringify(d));
  }, ids.c);
  await page.reload(); await page.locator('main h1').waitFor();
  await page.locator('.level-mini').waitFor();
  assert.match(await page.locator('.level-mini').innerText(), /רמה \d/);
  await axe('home with level');
  await go('path/' + ids.c);
  await page.locator('.path .step').first().waitFor();
  await axe('path');
  await go('challenge/' + ids.c);
  await page.locator('#ch-q').waitFor();
  await axe('challenge question');
  let guard = 0;
  while (guard++ < 12 && await page.locator('#ch-q').count()) {
    await page.locator('.opt').first().click();
    await page.locator('[data-action="challenge-next"]').click();
  }
  await page.locator('#ch-end-h').waitFor();
  assert.match(await main().innerText(), /נקודות/);
  await axe('challenge summary');
  await go('games/' + ids.c);
  await page.getByRole('button', { name: /כרטיסיות/ }).click();
  await page.getByRole('button', { name: 'הפיכה' }).click();
  await axe('flip card back');
  for (let i = 0; i < 20 && await page.getByRole('button', { name: 'ידעתי' }).count(); i++) {
    await page.getByRole('button', { name: 'ידעתי' }).click();
    if (await page.getByRole('button', { name: 'הפיכה' }).count()) await page.getByRole('button', { name: 'הפיכה' }).click();
  }
  await page.getByRole('button', { name: 'משחק אחר' }).click();
  await page.getByRole('button', { name: /התאמה/ }).click();
  const pairs = await page.locator('[data-action="match-pick"][data-id^="L"]').count();
  for (let k = 0; k < pairs; k++) {
    const left = page.locator('[data-action="match-pick"][data-id^="L"]:not([aria-disabled])').first();
    const i = (await left.getAttribute('data-id')).slice(1);
    await left.click();
    await page.locator(`[data-action="match-pick"][data-id="R${i}"]`).click();
  }
  await page.getByRole('button', { name: 'שוב' }).waitFor();
  const games = await page.evaluate(() => JSON.parse(localStorage.getItem('studyflow-v2')).games.map(g => g.kind));
  assert.deepEqual([...new Set(games)].sort(), ['challenge', 'flip', 'match']);
  if (ids.n) { await go('map/' + ids.n); await page.locator('#map-list-h').waitFor(); await axe('concept map'); }
  await go('focus');
  await axe('focus setup');
  await page.getByRole('button', { name: /מתחילים/ }).click();
  await page.locator('#focus-time').waitFor();
  assert.equal(await page.locator('#tabbar').isVisible(), false);
  await axe('focus running');
  await page.waitForTimeout(1500);
  await page.locator('main').getByRole('button', { name: 'סיום ושמירה' }).click();
  await go('progress');
  await page.locator('#lvl-h').waitFor();
  await axe('progress with achievements');
  await page.getByRole('button', { name: 'סיום ההפסקה' }).click();
  await go('record/' + ids.c);
  await page.getByRole('radio', { name: /במכשיר, בלי אינטרנט/ }).check();
  await page.getByRole('button', { name: /הורדת המודל/ }).waitFor();
  await page.getByLabel(/הסכים/).check();
  await page.getByRole('button', { name: 'התחלה' }).click();
  assert.match(await page.locator('#toast').innerText(), /קודם מורידים את המודל/);
  await axe('record with on-device option');
});

test('learning screens reflow at 320px with 40px text, and pass axe in the light theme', async () => {
  await page.goto(BASE + '/#more'); await page.locator('main h1').waitFor();
  const ids = await page.evaluate(() => { const d = JSON.parse(localStorage.getItem('studyflow-v2')); return { c: d.courses[0].id, n: d.notes.find(n => n.courseId === d.courses[0].id)?.id }; });
  await page.getByLabel('בהירה').check();
  for (let i = 0; i < 14; i++) if (await page.getByRole('button', { name: 'הגדלת טקסט' }).isEnabled()) await page.getByRole('button', { name: 'הגדלת טקסט' }).click();
  await page.setViewportSize({ width: 320, height: 700 });
  const routes = ['home', 'path/' + ids.c, 'challenge/' + ids.c, 'games/' + ids.c, 'focus', 'progress', 'record/' + ids.c, ...(ids.n ? ['map/' + ids.n] : [])];
  for (const r of routes) {
    await go(r);
    if (r.startsWith('games')) { if (await page.getByRole('button', { name: 'משחק אחר' }).count()) await page.getByRole('button', { name: 'משחק אחר' }).click(); if (await page.getByRole('button', { name: /התאמה/ }).count()) await page.getByRole('button', { name: /התאמה/ }).click(); }
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    const culprits = overflow > 1 ? await page.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('main *')].filter(e => { const b = e.getBoundingClientRect(); return b.width && (b.left < -1 || b.right > W + 1) && !e.closest('.sr-only, svg'); }).slice(0, 4).map(e => e.tagName + '.' + e.className + ':' + (e.textContent || '').trim().slice(0, 24)); }) : [];
    assert.ok(overflow <= 1, `${r} overflows by ${overflow}px: ${culprits.join(' | ')}`);
    await axe(r + ' light 40px');
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await go('more');
  for (let i = 0; i < 14; i++) if (await page.getByRole('button', { name: 'הקטנת טקסט' }).isEnabled()) await page.getByRole('button', { name: 'הקטנת טקסט' }).click();
  await page.getByLabel('כהה').check();
});

test('a malformed link opens home, and the mascot has unique ids', async () => {
  await page.goto(BASE + '/#%E0%A4%A');
  await page.reload();
  await page.locator('main h1').waitFor();
  const dup = await page.evaluate(() => { const c = {}; document.querySelectorAll('[id]').forEach(e => { c[e.id] = (c[e.id] || 0) + 1; }); return Object.keys(c).filter(k => c[k] > 1); });
  assert.deepEqual(dup, []);
});

test('no runtime errors were logged', () => {
  assert.deepEqual(errors.filter(e => !/net::ERR_INTERNET_DISCONNECTED|Failed to fetch|ERR_FAILED|status of 401/.test(e)), []);
});

test('timetable, attendance with a make-up task and grade target', async () => {
  await go('courses');
  await page.getByRole('button', { name: /הוספת קורס|קורס חדש/ }).first().click();
  await page.getByLabel('שם הקורס').fill('פיזיקה');
  // A lecture every day at 00:01, so one has always already taken place today
  for (let day = 0; day < 6; day++) {
    await page.locator(`input[name="lec-${day}"]`).check();
    await page.getByLabel(new RegExp('שעת ההרצאה ביום ' + ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי'][day])).fill('00:01');
  }
  await page.getByLabel('נקודות זכות (רשות)').fill('4');
  await save();
  await page.waitForURL(/#course\//);
  await page.getByRole('heading', { name: 'נוכחות בהרצאות' }).waitFor();
  await axe('course with timetable');
  const isSaturday = await page.evaluate(() => new Date().getDay() === 6);
  if (!isSaturday) {
    await page.getByRole('button', { name: /^פספסתי: הרצאה היום/ }).click();
    await page.getByText('הרצאה אחת להשלמה').waitFor();
    assert.match(await main().innerText(), /השלמת הרצאה מ-/);
  }
  await go('progress');
  await page.getByRole('heading', { name: 'ממוצע ויעד' }).waitFor();
  await page.getByLabel('יעד ממוצע (רשות)').fill('90');
  await page.getByLabel('יעד ממוצע (רשות)').press('Tab');
  await page.getByText(/כדי להגיע ל-90 צריך ממוצע של 90/).waitFor();
  await axe('progress with grades');
});

test('computer screen: side menu with Lumi, two-column home, no horizontal scroll', async () => {
  await page.setViewportSize({ width: 1440, height: 900 });
  try {
    await go('home');
    const nav = page.locator('#tabbar');
    const box = await nav.boundingBox();
    assert.ok(box.height > 600 && box.x > 1000, 'menu is a full-height column on the right');
    await nav.getByRole('link', { name: 'לומי' }).click();
    await page.waitForTimeout(200);
    assert.equal(await nav.getByRole('link', { name: 'לומי' }).getAttribute('aria-current'), 'page');
    assert.equal(await nav.getByRole('link', { name: 'בית' }).getAttribute('aria-current'), null);
    await go('home');
    const side = await page.locator('.home-side').boundingBox(), reco = await page.locator('.reco').boundingBox();
    assert.ok(side.x + side.width <= reco.x + 2, 'side column sits to the left of the main column');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await axe('home (computer)');
  } finally { await page.setViewportSize({ width: 390, height: 844 }); }
});
