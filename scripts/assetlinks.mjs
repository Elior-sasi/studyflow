// Adds a signing-certificate fingerprint to .well-known/assetlinks.json (keeps earlier ones, so older installs stay verified).
// Usage: node scripts/assetlinks.mjs <package> <SHA256 fingerprint>
import { readFileSync, writeFileSync } from 'node:fs';
const [pkg, fp] = process.argv.slice(2);
if (!/^[a-z][\w.]+$/.test(pkg || '') || !/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(fp || '')) { console.error('usage: assetlinks.mjs <package> <AA:BB:...>'); process.exit(2); }
const file = new URL('../.well-known/assetlinks.json', import.meta.url);
let list = [];
try { list = JSON.parse(readFileSync(file, 'utf8')); } catch {}
let entry = list.find(e => e.target?.namespace === 'android_app' && e.target.package_name === pkg);
if (!entry) list.push(entry = { relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: pkg, sha256_cert_fingerprints: [] } });
const fps = entry.target.sha256_cert_fingerprints;
if (fps.includes(fp)) { console.log('unchanged'); process.exit(0); }
fps.push(fp);
writeFileSync(file, JSON.stringify(list, null, 2) + '\n');
console.log('added');
