'use strict';
// Ses önbelleği: üretilen konuşma parçalarını (WAV) diske kaydeder. Aynı metin, ses, model ve üslup bir daha istenirse
// sağlayıcıya gidilmez: hızlıdır, ücret çıkmaz, "Seminere hazırla" ile önceden üretilen sesler internetsiz de çalınır.
// Dosya adı içeriğin SHA-256 özetidir (kullanıcı metni yola girmez). Toplam boyut sınırı aşılırsa en eski kullanılanlar silinir.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const KEY = /^[0-9a-f]{64}$/;
const FILE = /^[0-9a-f]{64}\.wav$/;
const DEFAULT_CAP = 3 * 1024 * 1024 * 1024;

function createTtsCache({ dir, maxBytes }) {
  const cap = maxBytes > 0 ? maxBytes : DEFAULT_CAP;
  const file = (k) => path.join(dir, k + '.wav');
  let approx = null;  // dizin taramasını her yazışta tekrarlamamak için tahmini toplam

  const key = (model, voice, style, text) => crypto.createHash('sha256').update(JSON.stringify([String(model), String(voice), String(style), String(text)])).digest('hex');

  function entries() {
    let names = [];
    try { names = fs.readdirSync(dir); } catch (e) { return []; }
    const out = [];
    for (const n of names) {
      if (!FILE.test(n)) continue;
      try { const s = fs.statSync(path.join(dir, n)); if (s.isFile()) out.push({ name: n, size: s.size, at: s.mtimeMs }); } catch (e) { /* aradan silinmiş */ }
    }
    return out;
  }

  function size(k) { if (!KEY.test(k)) return 0; try { return fs.statSync(file(k)).size; } catch (e) { return 0; } }
  function has(k) { return size(k) >= 64; }

  function get(k) {
    if (!KEY.test(k)) return null;
    let b;
    try { b = fs.readFileSync(file(k)); } catch (e) { return null; }
    if (b.length < 64 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') {  // yarım ya da bozuk dosya: at
      try { fs.unlinkSync(file(k)); } catch (e) { /* yok say */ }
      return null;
    }
    try { const t = new Date(); fs.utimesSync(file(k), t, t); } catch (e) { /* kullanım zamanı güncellenemezse sorun değil */ }
    return b;
  }

  function trim(keep) {
    const all = entries().filter((e) => e.name !== keep + '.wav');   // yeni yazılan dosya silinmez
    let total = all.reduce((n, e) => n + e.size, 0) + size(keep);
    approx = total;
    if (total <= cap) return 0;
    all.sort((a, b) => a.at - b.at);
    let removed = 0;
    for (const e of all) {
      if (total <= cap * 0.9) break;
      try { fs.unlinkSync(path.join(dir, e.name)); total -= e.size; removed++; } catch (x) { /* yok say */ }
    }
    approx = total;
    return removed;
  }

  function put(k, buf) {
    if (!KEY.test(k)) throw Object.assign(new Error('Geçersiz önbellek anahtarı.'), { code: 'invalid_argument' });
    if (!Buffer.isBuffer(buf) || buf.length < 64) throw Object.assign(new Error('Ses verisi boş.'), { code: 'invalid_argument' });
    const tmp = file(k) + '.' + process.pid + '.' + crypto.randomBytes(4).toString('hex') + '.tmp';
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(tmp, buf); fs.renameSync(tmp, file(k)); } catch (e) {
      try { fs.unlinkSync(tmp); } catch (x) { /* yok say */ }
      throw Object.assign(new Error('Ses diske kaydedilemedi (yer kalmamış ya da klasör yazılamıyor olabilir).'), { code: 'disk' });
    }
    if (approx === null) approx = entries().reduce((n, e) => n + e.size, 0); else approx += buf.length;
    if (approx > cap) trim(k);
    return true;
  }

  function stats() { const e = entries(); return { files: e.length, bytes: e.reduce((n, x) => n + x.size, 0), cap, dir }; }

  function drop(keys) {
    let n = 0;
    for (const k of Array.isArray(keys) ? keys : []) {
      if (!KEY.test(k)) continue;
      try { fs.unlinkSync(file(k)); n++; } catch (e) { /* zaten yok */ }
    }
    approx = null;
    return n;
  }

  function clear() {
    let n = 0, names = [];
    try { names = fs.readdirSync(dir); } catch (e) { return 0; }
    for (const f of names) {
      if (!FILE.test(f) && !/^[0-9a-f]{64}\.wav\..*\.tmp$/.test(f)) continue;
      try { fs.unlinkSync(path.join(dir, f)); if (FILE.test(f)) n++; } catch (e) { /* yok say */ }
    }
    approx = 0;
    return n;
  }

  return { key, has, get, put, size, stats, drop, clear, dir, cap };
}

module.exports = { createTtsCache };
