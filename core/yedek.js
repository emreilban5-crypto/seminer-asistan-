'use strict';
// Yedek: seminer kayıtları, onaylar, paketler, dönemler, raporlar, fotoğraflar, slayt görselleri ve ayarlar tek .zip dosyasında.
// API anahtarları yedeğe GİRMEZ (bu bilgisayara özgü şifrelidir); hazırlanan sesler de girmez (büyük, yeniden üretilebilir).
// Geri yüklerken önce yedeğin tamamı denetlenir, sonra şimdiki kayıtlar “onceki-kayitlar” klasörüne alınıp yerine yedek konur.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const KLASOR = ['kayit', 'gorsel', 'rapor'], TEK = /^(ayarlar\.json|kurum-logo\.png|kurum-simge-[0-9a-f]{8}\.ico)$/;
const IZIN = [/^kayit\/[A-Za-z0-9_-]{1,40}\/[A-Za-z0-9_\-.~@+%]{1,240}\.json$/, /^(gorsel|rapor)\/[0-9a-f]{40}\.(jpg|png|webp)$/, TEK, /^yedek\.json$/];
const ATLA = new Set(['kayit/meta/modeller.json', 'kayit/meta/yedek.json']);
const EN_COK = 3 * 1024 ** 3, EN_BUYUK = 64 * 1024 * 1024;
const hata = (m, code) => Object.assign(new Error(m), { code: code || 'yedek' });

const T = new Uint32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = T[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const izinli = (n) => !n.includes('..') && IZIN.some((r) => r.test(n));

// ---------- zip ----------
function zipYaz(dosya, girdiler) {
  const fd = fs.openSync(dosya, 'w'), dizin = []; let yer = 0;
  const yaz = (b) => { fs.writeSync(fd, b); yer += b.length; };
  try {
    const d = new Date(), saat = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), gun = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    for (const { ad, oku } of girdiler) {
      const ham = oku(), n = Buffer.from(ad, 'utf8'), sik = /\.json$/.test(ad) ? zlib.deflateRawSync(ham) : null, v = sik && sik.length < ham.length ? sik : ham, y = v === ham ? 0 : 8, c = crc32(ham);
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(y, 8); h.writeUInt16LE(saat, 10); h.writeUInt16LE(gun, 12); h.writeUInt32LE(c, 14); h.writeUInt32LE(v.length, 18); h.writeUInt32LE(ham.length, 22); h.writeUInt16LE(n.length, 26);
      const m = Buffer.alloc(46); m.writeUInt32LE(0x02014b50, 0); m.writeUInt16LE(20, 4); h.copy(m, 6, 4, 30); m.writeUInt32LE(yer, 42); dizin.push(m, n);
      yaz(h); yaz(n); yaz(v); if (yer > EN_COK) throw hata('Yedek çok büyük oldu.');
    }
    const bas = yer; for (const b of dizin) yaz(b);
    const s = Buffer.alloc(22); s.writeUInt32LE(0x06054b50, 0); s.writeUInt16LE(dizin.length / 2, 8); s.writeUInt16LE(dizin.length / 2, 10); s.writeUInt32LE(yer - bas, 12); s.writeUInt32LE(bas, 16); yaz(s);
    fs.fsyncSync(fd);
  } finally { fs.closeSync(fd); }
  return yer;
}
// Her girdi için cb(ad, içerik) çağrılır; ad ve içerik (CRC) denetlenmeden hiçbir şey verilmez.
function zipOku(dosya, cb) {
  const bozuk = () => hata('Bu dosya Seminer Asistanı yedeği değil ya da bozulmuş.'); let fd; try { fd = fs.openSync(dosya, 'r'); } catch (e) { throw hata('Yedek dosyası açılamadı.'); }
  const al = (yer, n) => { const b = Buffer.alloc(n); if (n && fs.readSync(fd, b, 0, n, yer) !== n) throw bozuk(); return b; };
  try {
    const boy = fs.fstatSync(fd).size; if (boy < 22 || boy > EN_COK + 1e8) throw bozuk();
    const son = al(Math.max(0, boy - 66000), Math.min(boy, 66000)), i = son.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6])); if (i < 0 || i + 22 > son.length) throw bozuk();
    const adet = son.readUInt16LE(i + 10), db = son.readUInt32LE(i + 12), dy = son.readUInt32LE(i + 16); if (dy + db > boy) throw bozuk();
    const D = al(dy, db), gor = new Set(); let p = 0, top = 0;
    for (let k = 0; k < adet; k++) {
      if (p + 46 > D.length || D.readUInt32LE(p) !== 0x02014b50) throw bozuk();
      const y = D.readUInt16LE(p + 10), c = D.readUInt32LE(p + 16), sb = D.readUInt32LE(p + 20), hb = D.readUInt32LE(p + 24), nl = D.readUInt16LE(p + 28), xl = D.readUInt16LE(p + 30), kl = D.readUInt16LE(p + 32), o = D.readUInt32LE(p + 42), ad = D.toString('utf8', p + 46, p + 46 + nl); p += 46 + nl + xl + kl;
      top += hb; if (!izinli(ad) || gor.has(ad) || (y !== 0 && y !== 8) || hb > EN_BUYUK || sb > EN_BUYUK || top > EN_COK) throw bozuk(); gor.add(ad);
      const h = al(o, 30); if (h.readUInt32LE(0) !== 0x04034b50) throw bozuk();
      const v = al(o + 30 + h.readUInt16LE(26) + h.readUInt16LE(28), sb); let ham; try { ham = y ? zlib.inflateRawSync(v, { maxOutputLength: hb + 1 }) : v; } catch (e) { throw bozuk(); }
      if (ham.length !== hb || crc32(ham) !== c) throw bozuk(); cb(ad, ham);
    }
    return adet;
  } finally { fs.closeSync(fd); }
}

// Yükleme sırasında bilgisayar kapanmışsa yarım kalan değişiklik açılışta geri alınır: “yedek-suruyor” işareti duruyorsa eski kayıtlar yerine döner.
function kurtar(dataDir) {
  const P = (...a) => path.join(dataDir, ...a), sil = (p) => fs.rmSync(p, { recursive: true, force: true }), ESKI = P('onceki-kayitlar'), ISARET = P('yedek-suruyor');
  try {
    if (!fs.existsSync(ISARET)) { sil(P('yedek-gecici')); return false; }
    let l = []; try { l = fs.readdirSync(ESKI); } catch (e) { /* hiçbir şey taşınmamış */ }
    const ara = fs.existsSync(P('onceki-ara'));  // “geri al” yarıda kalmışsa geri alınacak kayıtlar da korunur
    for (const n of l) if (KLASOR.includes(n) || TEK.test(n)) { if (ara && fs.existsSync(P(n)) && !fs.existsSync(P('onceki-ara', n))) fs.renameSync(P(n), P('onceki-ara', n)); sil(P(n)); fs.renameSync(path.join(ESKI, n), P(n)); }
    if (ara) { sil(ESKI); fs.renameSync(P('onceki-ara'), ESKI); } sil(P('yedek-gecici')); sil(ISARET); return true;
  } catch (e) { return false; }
}

const surumNo = (s) => String(s || '').split('.').reduce((n, x) => n * 1000 + (parseInt(x, 10) || 0), 0);

function createYedek({ dataDir, store, version }) {
  const P = (...a) => path.join(dataDir, ...a), ESKI = P('onceki-kayitlar'), GEC = P('yedek-gecici'), ISARET = P('yedek-suruyor');
  const sil = (p) => fs.rmSync(p, { recursive: true, force: true });
  const teklar = (d) => { try { return fs.readdirSync(d).filter((f) => TEK.test(f)); } catch (e) { return []; } };
  function liste() {
    const l = []; const gez = (rel) => { let c = []; try { c = fs.readdirSync(P(...rel.split('/')), { withFileTypes: true }); } catch (e) { return; } for (const x of c.sort((a, b) => (a.name < b.name ? -1 : 1))) { const r = rel + '/' + x.name; if (x.isDirectory()) gez(r); else if (izinli(r) && !ATLA.has(r)) l.push(r); } };
    KLASOR.forEach(gez); return l.concat(teklar(dataDir));
  }
  function say(adlar) { const n = (r) => adlar.filter((x) => r.test(x)).length; return { seminer: n(/^kayit\/kayitlar\//), paket: n(/^kayit\/packages\//), donem: n(/^kayit\/terms\//), foto: n(/^rapor\//) }; }

  // Dosyayı yazar, sonra baştan okuyup doğrular; doğrulanmayan yedek bırakılmaz. Okunamayan (bozuk) kayıtlar atlanır, sayısı bildirilir.
  function al(dosya, tercih) {
    const hepsi = liste(), saglam = (ad) => { if (!/\.json$/.test(ad)) return true; try { JSON.parse(fs.readFileSync(P(...ad.split('/')), 'utf8')); return true; } catch (e) { return false; } };
    const adlar = hepsi.filter(saglam), s = say(adlar), bilgi = { uygulama: 'SeminerAsistani', bicim: 1, at: Date.now(), surum: version || '', say: s, tercih: tercih && typeof tercih === 'object' ? tercih : {} };
    const gec = dosya + '.yarim'; let bayt = 0;
    try { bayt = zipYaz(gec, [{ ad: 'yedek.json', oku: () => Buffer.from(JSON.stringify(bilgi)) }].concat(adlar.map((ad) => ({ ad, oku: () => fs.readFileSync(P(...ad.split('/'))) })))); const n = zipOku(gec, () => {}); if (n !== adlar.length + 1) throw hata('Yedek doğrulanamadı.'); sil(dosya); fs.renameSync(gec, dosya); } catch (e) {
      try { sil(gec); } catch (x) { /* sürücü çıkarılmış olabilir */ }
      if (e.code === 'ENOSPC') throw hata('Seçtiğiniz yerde boş alan yok.'); if (['EACCES', 'EPERM', 'EROFS', 'ENOENT', 'EIO'].includes(e.code)) throw hata('Seçtiğiniz yere yazılamadı. USB takılı mı, dosya başka bir programda açık mı bakın.'); throw e;
    }
    store.set('meta/yedek', { at: bilgi.at, ad: path.basename(dosya), dir: path.dirname(dosya) });
    return { ad: path.basename(dosya), bayt, say: s, atlanan: hepsi.length - adlar.length, ayni: path.parse(path.resolve(dosya)).root.toLowerCase() === path.parse(path.resolve(dataDir)).root.toLowerCase() && !/^\/(Volumes|media|mnt|run\/media)\//.test(dosya) };
  }
  function oku(dosya, cb) {
    let b = null; const adlar = []; zipOku(dosya, (ad, v) => { if (ad === 'yedek.json') { try { b = JSON.parse(v.toString('utf8')); } catch (e) { b = null; } } else { if (/\.json$/.test(ad)) { try { JSON.parse(v.toString('utf8')); } catch (e) { throw hata('Yedekteki bir kayıt okunamadı: ' + ad); } } adlar.push(ad); if (cb) cb(ad, v); } });
    if (!b || b.uygulama !== 'SeminerAsistani') throw hata('Bu dosya Seminer Asistanı yedeği değil ya da bozulmuş.');
    if (b.bicim !== 1 || (version && surumNo(b.surum) > surumNo(version))) throw hata('Bu yedek programın daha yeni bir sürümüyle (' + String(b.surum).slice(0, 12) + ') alınmış. Önce programı güncelleyin.');
    return { ad: path.basename(dosya), at: +b.at || 0, surum: String(b.surum || '').slice(0, 12), say: say(adlar), tercih: b.tercih && typeof b.tercih === 'object' ? b.tercih : {} };
  }
  // kaynak klasördeki kayıtları yerine koyar; şimdikiler eski/ altına taşınır. Bir adım başarısız olursa her şey eski yerine döner.
  function yerlestir(kaynak, eski) {
    const geri = [], tasi = (a, b) => { fs.renameSync(a, b); geri.push([b, a]); };
    try {
      sil(eski); fs.mkdirSync(eski, { recursive: true }); fs.writeFileSync(ISARET, '');
      for (const n of KLASOR.concat(teklar(dataDir))) if (fs.existsSync(P(n))) tasi(P(n), path.join(eski, n));
      for (const n of KLASOR.concat(teklar(kaynak))) if (fs.existsSync(path.join(kaynak, n))) tasi(path.join(kaynak, n), P(n));
      fs.mkdirSync(P('kayit'), { recursive: true }); sil(ISARET);
    } catch (e) { for (const [a, b] of geri.reverse()) { try { sil(b); fs.renameSync(a, b); } catch (x) { /* sıradaki */ } } try { sil(ISARET); } catch (x) { /* açılışta silinir */ } throw hata('Kayıtlar değiştirilemedi; hiçbir şey değişmedi. Programı kapatıp açın ve yeniden deneyin.'); }
  }
  function yukle(dosya) {
    sil(GEC); let o;
    try { o = oku(dosya, (ad, v) => { const f = path.join(GEC, ...ad.split('/')); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, v); }); yerlestir(GEC, ESKI); } catch (e) { if (e.code === 'ENOSPC') throw hata('Bilgisayarda boş yer yok; hiçbir şey değişmedi.'); throw e; } finally { sil(GEC); }
    return o;
  }
  function geriAl() { if (!fs.existsSync(path.join(ESKI, 'kayit'))) throw hata('Geri alınacak bir yükleme yok.'); const ara = P('onceki-ara'); sil(ara); fs.renameSync(ESKI, ara); try { yerlestir(ara, ESKI); } catch (e) { try { sil(ESKI); fs.renameSync(ara, ESKI); } catch (x) { /* klasör durur */ } throw e; } sil(ara); return true; }
  function durum() {
    const r = store.get('meta/yedek'), son = r.exists ? r.data : null, n = store.ids('kayitlar').length, gun = son ? (Date.now() - son.at) / 864e5 : Infinity;
    let onay = 0; if (!n) for (const x of store.list('status')) if (x.data && x.data.ap) onay++;
    return { son: son ? { at: son.at, ad: son.ad } : null, seminer: n, oner: (n > 0 || onay > 0) && gun > 30, geri: fs.existsSync(path.join(ESKI, 'kayit')) };
  }
  return { al, oku, yukle, geriAl, durum, klasor: () => { const r = store.get('meta/yedek'); return (r.exists && r.data.dir) || ''; } };
}

module.exports = { createYedek, kurtar, zipYaz, zipOku, crc32 };
