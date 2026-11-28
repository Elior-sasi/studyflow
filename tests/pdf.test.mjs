import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pdfLines, pdfPageToMarkdown, pdfToMarkdown } from '../importers.mjs';

const item = (str, x, y, size = 12) => ({ str, transform: [size, 0, 0, size, x, y] });

test('pdfLines groups by baseline, orders RTL lines right to left and mirrors lone brackets', () => {
  const lines = pdfLines([item('שלום', 300, 700), item(')', 250, 700), item('Hello', 200, 700), item('(', 190, 700), item('English line', 50, 680), item('second', 120, 680)]);
  assert.deepEqual(lines.map(l => l.text), ['שלום (Hello)', 'English line second']);
});

test('pdfPageToMarkdown turns larger lines into card headings', () => {
  const md = pdfPageToMarkdown([{ text: 'כותרת', size: 24 }, { text: 'טקסט רגיל ארוך יותר', size: 12 }, { text: '• נקודה', size: 12 }], 1);
  assert.equal(md, '# כותרת\nטקסט רגיל ארוך יותר\n- נקודה');
  assert.equal(pdfPageToMarkdown([{ text: 'רק טקסט', size: 12 }], 3), '# עמוד 3\nרק טקסט');
});

test('a real Hebrew PDF becomes cards', async () => {
  const r = await pdfToMarkdown(await readFile(new URL('./fixtures/sample.pdf', import.meta.url)));
  assert.equal(r.pages, 2);
  assert.match(r.markdown, /^# התפלגות נורמלית/m);
  assert.match(r.markdown, /^# משפט הגבול המרכזי/m);
  assert.match(r.markdown, /סטיית תקן \(Standard Deviation\)/);
});
