'use strict';
// Geliştirici aracı: pilot sürümün hazır paketlerini (build/pkg) tohum klasörüne kopyalar.
// Kullanım: node tools/make-seed.js [kaynak-dizin]
const fs = require('fs');
const path = require('path');
const src = process.argv[2] || path.join(__dirname, '..', '..', 'build', 'pkg');
const out = path.join(__dirname, '..', 'seed', 'packages');
fs.mkdirSync(out, { recursive: true });
let n = 0;
for (const f of fs.readdirSync(src).sort()) {
  const m = /^packages_([a-z0-9-]+)\.json$/.exec(f);
  if (!m) continue;
  const pk = JSON.parse(fs.readFileSync(path.join(src, f), 'utf8'));
  if (!Array.isArray(pk.slides) || !pk.pkgAt) throw new Error(f + ': paket biçimi geçersiz');
  fs.writeFileSync(path.join(out, m[1] + '.json'), JSON.stringify(pk));
  n++;
}
console.log(n + ' paket yazıldı → ' + out);
