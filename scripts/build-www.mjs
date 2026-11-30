// Copies the web app into native/www for the Android app (Capacitor). Same files the site serves, minus the
// service worker (the app ships its files locally). Run from anywhere: node scripts/build-www.mjs
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const root = new URL('..', import.meta.url).pathname, out = join(root, 'native', 'www');
const FILES = ['index.html', 'app.mjs', 'model.mjs', 'content.mjs', 'views.mjs', 'icons.mjs', 'importers.mjs', 'local.mjs', 'recorder.mjs', 'fx.mjs', 'ondevice.mjs', 'ondevice-worker.mjs', 'native.mjs', 'cloud.mjs', 'style.css', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
await rm(out, { recursive: true, force: true });
await mkdir(join(out, 'vendor', 'pdfjs'), { recursive: true });
await mkdir(join(out, 'vendor', 'ondevice'), { recursive: true });
for (const f of FILES) await cp(join(root, f), join(out, f));
for (const f of ['vendor/pptxgen.bundle.js', 'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs', 'vendor/pdfjs/LICENSE', 'vendor/ondevice/transformers.min.js', 'vendor/ondevice/ort-wasm-simd-threaded.asyncify.mjs', 'vendor/ondevice/ort-wasm-simd-threaded.asyncify.wasm', 'vendor/ondevice/LICENSE-transformers', 'vendor/ondevice/NOTICE.txt']) await cp(join(root, f), join(out, f));
// The site's security policy comes from Vercel headers; in the app the same policy is a meta tag, plus the live API.
const csp = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:; worker-src 'self' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self' https://studyflow-elior-sasi.vercel.app https://www.googleapis.com https://huggingface.co https://*.huggingface.co https://*.hf.co; font-src 'self'; object-src 'none'; base-uri 'none'";
const html = (await readFile(join(out, 'index.html'), 'utf8')).replace('<meta charset="utf-8">', `<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${csp}">`);
await writeFile(join(out, 'index.html'), html);
console.log('www ready:', FILES.length + 4, 'files');
