// File importers that run fully in the browser: a minimal ZIP reader and PowerPoint (.pptx) text extraction.
// Uses DecompressionStream('deflate-raw') (Safari 16.4+, Chrome, Firefox, Node 18+). No third-party code.

const MAX_ENTRY = 8_000_000;

async function inflate(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const out = new Uint8Array(await new Response(stream).arrayBuffer());
  if (out.length > MAX_ENTRY) throw Error('קובץ פנימי גדול מדי.');
  return out;
}

/** Read a ZIP archive into a Map(name -> async () => Uint8Array). */
export function readZip(buffer) {
  const data = new Uint8Array(buffer), view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  let eocd = -1;
  for (let i = data.length - 22; i >= Math.max(0, data.length - 65557); i--) if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw Error('הקובץ אינו קובץ PowerPoint תקין.');
  const count = view.getUint16(eocd + 10, true), dirOffset = view.getUint32(eocd + 16, true);
  if (count > 5000) throw Error('הקובץ מכיל יותר מדי פריטים.');
  const entries = new Map(), dec = new TextDecoder();
  let p = dirOffset;
  for (let i = 0; i < count; i++) {
    if (view.getUint32(p, true) !== 0x02014b50) throw Error('מבנה הקובץ פגום.');
    const method = view.getUint16(p + 10, true), size = view.getUint32(p + 20, true), usize = view.getUint32(p + 24, true);
    const nameLen = view.getUint16(p + 28, true), extraLen = view.getUint16(p + 30, true), commentLen = view.getUint16(p + 32, true), local = view.getUint32(p + 42, true);
    const name = dec.decode(data.subarray(p + 46, p + 46 + nameLen));
    entries.set(name, async () => {
      if (usize > MAX_ENTRY) throw Error('קובץ פנימי גדול מדי.');
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      const raw = data.subarray(start, start + size);
      if (method === 0) return raw;
      if (method === 8) return inflate(raw);
      throw Error('שיטת דחיסה לא נתמכת.');
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const decodeXML = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');

/** Paragraph texts of one shape tree XML, with whether each belongs to a title placeholder. */
export function slideParagraphs(xml) {
  const out = [];
  for (const sp of xml.match(/<p:sp\b[\s\S]*?<\/p:sp>/g) || []) {
    const isTitle = /<p:ph\b[^>]*type="(title|ctrTitle)"/.test(sp);
    for (const para of sp.match(/<a:p\b[\s\S]*?<\/a:p>/g) || []) {
      const text = decodeXML((para.match(/<a:t>([\s\S]*?)<\/a:t>/g) || []).map(t => t.replace(/<\/?a:t>/g, '')).join('')).replace(/\s+/g, ' ').trim();
      if (text) out.push({ text, isTitle, level: Number(/<a:pPr\b[^>]*lvl="(\d)"/.exec(para)?.[1] || 0) });
    }
  }
  // tables
  for (const cell of xml.match(/<a:tc\b[\s\S]*?<\/a:tc>/g) || []) {
    const text = decodeXML((cell.match(/<a:t>([\s\S]*?)<\/a:t>/g) || []).map(t => t.replace(/<\/?a:t>/g, '')).join(' ')).trim();
    if (text && !out.some(o => o.text === text)) out.push({ text, isTitle: false, level: 0 });
  }
  return out;
}

/** Extract a PowerPoint file into lesson markdown: one "# " card per slide, bullets, and speaker notes. */
export async function pptxToMarkdown(buffer) {
  const zip = readZip(buffer);
  const dec = new TextDecoder();
  const slides = [...zip.keys()].map(n => /^ppt\/slides\/slide(\d+)\.xml$/.exec(n)).filter(Boolean).sort((a, b) => a[1] - b[1]);
  if (!slides.length) throw Error('לא נמצאו שקופיות בקובץ.');
  const parts = [];
  for (const [name, num] of slides.slice(0, 300)) {
    const paras = slideParagraphs(dec.decode(await zip.get(name)()));
    const title = paras.find(p => p.isTitle)?.text || `שקופית ${num}`;
    const body = paras.filter(p => !p.isTitle || p.text !== title).map(p => '  '.repeat(Math.min(p.level, 2)) + '- ' + p.text);
    // Notes are linked through the slide's relationships, not by matching numbers.
    const relsName = `ppt/slides/_rels/slide${num}.xml.rels`;
    const rels = zip.has(relsName) ? dec.decode(await zip.get(relsName)()) : '';
    const target = /Target="\.\.\/notesSlides\/(notesSlide\d+\.xml)"/.exec(rels)?.[1];
    const notesName = target ? 'ppt/notesSlides/' + target : '';
    let notes = '';
    if (notesName && zip.has(notesName)) {
      notes = slideParagraphs(dec.decode(await zip.get(notesName)())).filter(p => !/^\d+$/.test(p.text)).map(p => p.text).join(' ');
    }
    parts.push(`# ${title}\n${body.join('\n')}${notes ? `\n\nהערות המרצה: ${notes}` : ''}`);
  }
  return { markdown: parts.join('\n\n').trim(), slides: slides.length };
}

// ---------- PDF (text layer) ----------
// pdf.js (Apache-2.0, vendored in vendor/pdfjs) is loaded only when a PDF is imported.
const HEB = /[֐-׿]/g, LAT = /[A-Za-z]/g;
const count = (s, re) => (s.match(re) || []).length;

/** Group pdf.js text items into lines and order each line by its reading direction. Exported for tests. */
export function pdfLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = it.transform[5], h = Math.abs(it.transform[3]) || it.height || 10;
    let row = rows.find(r => Math.abs(r.y - y) < h * 0.5);
    if (!row) rows.push(row = { y, h, items: [] });
    row.h = Math.max(row.h, h);
    row.items.push({ x: it.transform[4], str: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map(r => {
    const all = r.items.map(i => i.str).join('');
    const heb = count(all, HEB), rtl = heb > 0 && heb * 2 >= count(all, LAT);
    r.items.sort((a, b) => rtl ? b.x - a.x : a.x - b.x);
    // In right-to-left lines, a bracket drawn on its own is the mirrored glyph: flip it back to reading order.
    const MIRROR = { '(': ')', ')': '(', '[': ']', ']': '[', '{': '}', '}': '{', '<': '>', '>': '<' };
    let text = '';
    for (const i of r.items) {
      const str = rtl && /^[\s()[\]{}<>]+$/.test(i.str) ? i.str.replace(/[()[\]{}<>]/g, ch => MIRROR[ch]) : i.str;
      text += (text && !/\s$/.test(text) && !/^\s/.test(str) ? ' ' : '') + str;
    }
    text = text.replace(/\s+/g, ' ').replace(/([([{])\s+/g, '$1').replace(/\s+([)\]}])/g, '$1').trim();
    return { text, size: r.h };
  }).filter(l => l.text);
}

/** Lines of one page to markdown: larger text becomes a "# " heading that opens a card. */
export function pdfPageToMarkdown(lines, pageNo) {
  if (!lines.length) return '';
  // Body size = the size that carries the most text on the page.
  const weight = new Map();
  for (const l of lines) { const k = Math.round(l.size * 2) / 2; weight.set(k, (weight.get(k) || 0) + l.text.length); }
  const body = [...weight].sort((a, b) => b[1] - a[1])[0][0];
  const out = [];
  let titled = false;
  for (const l of lines) {
    if (l.size >= body * 1.25 && l.text.length <= 120) { out.push('', '# ' + l.text); titled = true; }
    else out.push(/^[•●▪◦\-–]\s*/.test(l.text) ? '- ' + l.text.replace(/^[•●▪◦\-–]\s*/, '') : l.text);
  }
  if (!titled) out.unshift(`# עמוד ${pageNo}`);
  return out.join('\n').trim();
}

export async function pdfToMarkdown(buffer, { maxPages = 300 } = {}) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  let doc;
  try { doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true, useSystemFonts: false }).promise; }
  catch (e) { throw Error(e?.name === 'PasswordException' ? 'ה-PDF מוגן בסיסמה. צריך לפתוח אותו ולשמור עותק בלי סיסמה.' : 'הקובץ אינו PDF תקין.'); }
  const pages = Math.min(doc.numPages, maxPages), parts = [];
  let chars = 0;
  for (let p = 1; p <= pages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    const md = pdfPageToMarkdown(pdfLines(tc.items), p);
    chars += md.length;
    if (md) parts.push(md);
    page.cleanup();
  }
  await doc.destroy();
  if (chars < 30) { const e = Error('לא נמצא טקסט ב-PDF. כנראה שהוא סרוק (תמונות של עמודים).'); e.scanned = true; e.pages = pages; throw e; }
  return { markdown: parts.join('\n\n').slice(0, 200000), pages, truncated: doc.numPages > maxPages };
}

// ---------- Images for text recognition (OCR) ----------
/** Downscale an image (also HEIC where the browser can decode it) to a JPEG data URL under ~3 MB. */
export async function imageToDataURL(blob, max = 1800) {
  let src;
  try { src = await createImageBitmap(blob); }
  catch {
    src = await new Promise((ok, bad) => { const img = new Image(), url = URL.createObjectURL(blob); img.onload = () => { URL.revokeObjectURL(url); ok(img); }; img.onerror = () => { URL.revokeObjectURL(url); bad(Error('לא ניתן לפתוח את התמונה. נסו לצלם שוב או לשמור אותה כ-JPEG.')); }; img.src = url; });
  }
  const w = src.width, h = src.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(src, 0, 0, c.width, c.height);
  src.close?.();
  for (const q of [0.82, 0.7, 0.55]) { const d = c.toDataURL('image/jpeg', q); if (d.length < 3_000_000) return d; }
  throw Error('התמונה גדולה מדי גם אחרי הקטנה.');
}

/** Render PDF pages to JPEG data URLs, for scanned PDFs. */
export async function pdfPageImages(buffer, { maxPages = 30, onPage } = {}) {
  const pdfjs = await import('./vendor/pdfjs/pdf.min.mjs');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL('./vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
  const doc = await pdfjs.getDocument({ data: new Uint8Array(buffer), isEvalSupported: false }).promise;
  const out = [], n = Math.min(doc.numPages, maxPages);
  for (let p = 1; p <= n; p++) {
    const page = await doc.getPage(p);
    const v0 = page.getViewport({ scale: 1 }), scale = Math.min(3, 1800 / Math.max(v0.width, v0.height));
    const v = page.getViewport({ scale });
    const c = document.createElement('canvas');
    c.width = Math.round(v.width); c.height = Math.round(v.height);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: v }).promise;
    out.push(c.toDataURL('image/jpeg', 0.8));
    page.cleanup();
    onPage?.(p, n);
  }
  const total = doc.numPages;
  await doc.destroy();
  return { images: out, total };
}
