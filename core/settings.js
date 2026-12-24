'use strict';
// Ayarlar (anahtar hariç) ve anahtarların şifreli saklanması.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const THEME = require('../renderer/host-theme.js');  // renk düzenlerinin tek kaynağı

const PROVIDERS = ['openai', 'gemini'];
const KEY_NAMES = [...PROVIDERS, 'youtube'];  // youtube: yalnızca video araması için ücretsiz anahtar
const TIERS = ['quick', 'default', 'complex'];

function atomicWrite(file, text, mode) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, text, mode ? { mode } : undefined);
  fs.renameSync(tmp, file);
}
function readJson(file, dflt) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return dflt; } }

const yer = (x) => !!x && typeof x === 'object' && ['il', 'ilce'].every((k) => typeof x[k] === 'string' && x[k].length <= 40 && !/[\u0000-\u001f\u007f<>]/.test(x[k]));
function createSettings({ file, providerDefaults }) {
  const base = () => ({
    provider: 'openai',
    models: { openai: { ...providerDefaults.openai.models }, gemini: { ...providerDefaults.gemini.models } },
    stt: { openai: providerDefaults.openai.stt, gemini: providerDefaults.gemini.stt },
    baseUrl: { openai: providerDefaults.openai.baseUrl, gemini: providerDefaults.gemini.baseUrl },
    timeoutMs: 300000,
    referer: '',
    tts: { gemini: providerDefaults.gemini.tts.model },
    voice: { name: providerDefaults.gemini.tts.defaultVoice, engine: 'gemini', local: 'F1' },  // engine: gemini (bulut) | local (bu bilgisayarda)
    salon: { start: false, ses: 1 },  // salon modu: seminer bu modda başlasın mı; salon sesi 0 normal, 1 güçlü, 2 çok güçlü
    soruAI: true,  // seminer sonunda soruları yapay zekâ cevaplar; kapalıyken yalnızca hazır sorular kullanılır (denetim core/index.js’te)
    mikrofon: true,  // sorular sesle de sorulabilir; kapalıyken ses kaydı alınmaz ve hiçbir yere gönderilmez (denetim core/index.js’te)
    soruSur: 2,  // 2: sesli soru düzeni (0.9.2). Daha eski ayar dosyalarında iki seçenek bir kez açılır
    rapor: { il: '', ilce: '' },  // faaliyet raporunda son seçilen il ve ilçe
    look: { ...THEME.DEFAULT },  // görünüm: renk düzeni, açık/koyu, kendi renkleri, kurum adı
  });
  const merge = (b, o) => {
    const r = { ...b };
    for (const k of Object.keys(o || {})) {
      if (o[k] && typeof o[k] === 'object' && !Array.isArray(o[k]) && b[k] && typeof b[k] === 'object') r[k] = merge(b[k], o[k]); else r[k] = o[k];
    }
    return r;
  };
  const duzelt = (cur) => {
  if (!cur.salon || typeof cur.salon !== 'object' || typeof cur.salon.start !== 'boolean' || ![0, 1, 2].includes(cur.salon.ses)) cur.salon = base().salon;
  if (!yer(cur.rapor)) cur.rapor = base().rapor;
  if (typeof cur.mikrofon !== 'boolean') cur.mikrofon = false;
  if (typeof cur.soruAI !== 'boolean') cur.soruAI = false;
  cur.look = THEME.norm(cur.look);  // bozuk ya da tanınmayan görünüm ayarı programı kilitlemesin
  return cur;
  };
  const oku = () => {
    const h = readJson(file, {}), c = duzelt(merge(base(), h));
    if (!h || h.soruSur !== 2) { c.soruAI = c.mikrofon = true; c.soruSur = 2; }  // 0.8.1 ve 0.9.0 bunları kapalı yazmıştı
    return c;
  };
  let cur = oku();
  return {
    get() { return JSON.parse(JSON.stringify(cur)); },
    reload() { cur = oku(); },  // yedek geri yüklenince
    patch(p) {
      const next = merge(cur, p || {}); next.soruSur = 2;
      if (!PROVIDERS.includes(next.provider)) throw Object.assign(new Error('Geçersiz sağlayıcı.'), { code: 'invalid_argument' });
      for (const pr of PROVIDERS) for (const t of TIERS) {
        const v = next.models[pr][t];
        if (typeof v !== 'string' || !/^[A-Za-z0-9._:\/-]{1,80}$/.test(v)) throw Object.assign(new Error('Geçersiz model adı: ' + String(v).slice(0, 40)), { code: 'invalid_argument' });
      }
      for (const pr of PROVIDERS) {
        const v = next.stt[pr];
        if (typeof v !== 'string' || !/^[A-Za-z0-9._:\/-]{1,80}$/.test(v)) throw Object.assign(new Error('Geçersiz ses modeli adı.'), { code: 'invalid_argument' });
        if (typeof next.baseUrl[pr] !== 'string' || !/^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~\/-]*)?$/.test(next.baseUrl[pr]) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(next.baseUrl[pr])) throw Object.assign(new Error('Geçersiz adres.'), { code: 'invalid_argument' });
      }
      if (!(next.timeoutMs >= 10000 && next.timeoutMs <= 900000)) throw Object.assign(new Error('Zaman aşımı 10 sn ile 15 dk arasında olmalı.'), { code: 'invalid_argument' });
      if (typeof next.referer !== 'string' || (next.referer !== '' && !/^https:\/\/[A-Za-z0-9.-]+(:\d+)?(\/[A-Za-z0-9._~%\/?=&-]{0,150})?$/.test(next.referer))) throw Object.assign(new Error('Referer adresi boş olmalı ya da https:// ile başlamalı.'), { code: 'invalid_argument' });
      if (!next.voice || typeof next.voice !== 'object' || !providerDefaults.gemini.tts.voices.includes(next.voice.name)) throw Object.assign(new Error('Geçersiz ses adı.'), { code: 'invalid_argument' });
      if (!['gemini', 'local'].includes(next.voice.engine) || !/^[FM][1-5]$/.test(next.voice.local)) throw Object.assign(new Error('Geçersiz ses seçimi.'), { code: 'invalid_argument' });
      if (!next.tts || typeof next.tts.gemini !== 'string' || !/^[A-Za-z0-9._:\/-]{1,80}$/.test(next.tts.gemini)) throw Object.assign(new Error('Geçersiz konuşma modeli adı.'), { code: 'invalid_argument' });
      const Z = next.salon;
      if (!Z || typeof Z !== 'object' || typeof Z.start !== 'boolean' || ![0, 1, 2].includes(Z.ses)) throw Object.assign(new Error('Geçersiz salon ayarı.'), { code: 'invalid_argument' });
      if (typeof next.mikrofon !== 'boolean') throw Object.assign(new Error('Geçersiz mikrofon ayarı.'), { code: 'invalid_argument' });
      if (typeof next.soruAI !== 'boolean') throw Object.assign(new Error('Geçersiz soru ayarı.'), { code: 'invalid_argument' });
      if (!yer(next.rapor)) throw Object.assign(new Error('Geçersiz il ya da ilçe.'), { code: 'invalid_argument' });
      const L = next.look;
      if (!L || typeof L !== 'object' || !THEME.IDS.includes(L.theme) || !THEME.MODES.includes(L.mode)) throw Object.assign(new Error('Geçersiz renk düzeni.'), { code: 'invalid_argument' });
      if (!THEME.HEX.test(L.main) || !THEME.HEX.test(L.accent)) throw Object.assign(new Error('Geçersiz renk.'), { code: 'invalid_argument' });
      if (typeof L.icon !== 'boolean') throw Object.assign(new Error('Geçersiz simge seçimi.'), { code: 'invalid_argument' });
      if (typeof L.org !== 'string' || L.org.length > 60 || /[\u0000-\u001f\u007f]/.test(L.org)) throw Object.assign(new Error('Kurum adı en çok 60 karakter olabilir.'), { code: 'invalid_argument' });
      cur = next;
      atomicWrite(file, JSON.stringify(cur, null, 1));
      return this.get();
    },
  };
}

// crypto: {isAvailable():bool, encrypt(str)->base64, decrypt(base64)->str}
function createSecrets({ file, crypto }) {
  const load = () => readJson(file, {});
  return {
    encrypted: () => !!crypto.isAvailable(),
    has: (name) => !!load()[name],
    get(name) {
      const e = load()[name];
      if (!e) return '';
      try { return e.enc ? crypto.decrypt(e.v) : Buffer.from(e.v, 'base64').toString('utf8'); } catch (x) { return ''; }
    },
    set(name, key) {
      if (!KEY_NAMES.includes(name)) throw Object.assign(new Error('Geçersiz sağlayıcı.'), { code: 'invalid_argument' });
      const k = String(key || '').trim();
      if (!/^[\x21-\x7e]{8,300}$/.test(k)) throw Object.assign(new Error('Anahtar boşluk içermemeli ve en az 8 karakter olmalı.'), { code: 'invalid_argument' });
      const all = load();
      all[name] = crypto.isAvailable() ? { enc: true, v: crypto.encrypt(k) } : { enc: false, v: Buffer.from(k, 'utf8').toString('base64') };
      atomicWrite(file, JSON.stringify(all), 0o600);
    },
    clear(name) { const all = load(); delete all[name]; atomicWrite(file, JSON.stringify(all), 0o600); },
  };
}

// Kurumun kendi logosu: ayrı bir PNG dosyasında durur (arayüz küçültüp PNG’ye çevirerek gönderir).
// Arayüz ayrıca kare simge boylarını gönderir; bunlardan masaüstü kısayolunun kullanacağı .ico dosyası yapılır.
const ICO = /^kurum-simge-[0-9a-f]{8}\.ico$/;
function makeIco(icon) {
  if (!icon || typeof icon !== 'object') return null;
  const parts = [];
  for (const n of [16, 32, 48]) {
    const px = Buffer.from(String(icon['s' + n] || ''), 'base64');  // RGBA, yukarıdan aşağıya
    if (px.length !== n * n * 4) return null;
    const row = Math.ceil(n / 32) * 4, b = Buffer.alloc(40 + n * n * 4 + row * n);
    b.writeUInt32LE(40, 0); b.writeInt32LE(n, 4); b.writeInt32LE(n * 2, 8); b.writeUInt16LE(1, 12); b.writeUInt16LE(32, 14); b.writeUInt32LE(n * n * 4, 20);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const s = (y * n + x) * 4, d = 40 + ((n - 1 - y) * n + x) * 4;
      b[d] = px[s + 2]; b[d + 1] = px[s + 1]; b[d + 2] = px[s]; b[d + 3] = px[s + 3];
      if (px[s + 3] < 128) b[40 + n * n * 4 + (n - 1 - y) * row + (x >> 3)] |= 0x80 >> (x & 7);
    }
    parts.push([n, b]);
  }
  const big = Buffer.from(String(icon.s256 || ''), 'base64');
  if (big.length < 60 || big.length > 400000 || big.readUInt32BE(0) !== 0x89504e47 || big.readUInt32BE(16) !== 256 || big.readUInt32BE(20) !== 256) return null;
  parts.push([256, big]);
  const head = Buffer.alloc(6 + 16 * parts.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(parts.length, 4);
  let off = head.length;
  parts.forEach(([n, b], i) => { const o = 6 + i * 16; head[o] = head[o + 1] = n === 256 ? 0 : n; head.writeUInt16LE(1, o + 4); head.writeUInt16LE(32, o + 6); head.writeUInt32LE(b.length, o + 8); head.writeUInt32LE(off, o + 12); off += b.length; });
  return Buffer.concat([head, ...parts.map((p) => p[1])]);
}
function createLogo({ dir }) {
  const bad = (m) => Object.assign(new Error(m), { code: 'invalid_argument' });
  const file = path.join(dir, 'kurum-logo.png');
  const icons = () => { try { return fs.readdirSync(dir).filter((f) => ICO.test(f)); } catch (e) { return []; } };
  const drop = (keep) => { for (const f of icons()) if (f !== keep) { try { fs.unlinkSync(path.join(dir, f)); } catch (e) { /* kullanımda olabilir */ } } };
  return {
    file,
    get() { try { return 'data:image/png;base64,' + fs.readFileSync(file).toString('base64'); } catch (e) { return ''; } },
    // Windows simgeyi dosya adına göre önbellekler; içerik değişince ad da değişsin diye özet eklenir.
    icon() { const f = fs.existsSync(file) ? icons() : []; return f.length ? path.join(dir, f.map((x) => [fs.statSync(path.join(dir, x)).mtimeMs, x]).sort((a, b) => b[0] - a[0])[0][1]) : ''; },
    set(dataUrl, icon) {
      const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(dataUrl || '').slice(0, 1500000));
      const b = m && Buffer.from(m[1], 'base64');
      if (!b || b.length < 60 || b.readUInt32BE(0) !== 0x89504e47) throw bad('Logo okunamadı. PNG ya da JPG bir resim seçin.');
      if (b.length > 1000000) throw bad('Logo çok büyük.');
      atomicWrite(file, b);
      const ico = makeIco(icon), name = ico && 'kurum-simge-' + crypto.createHash('sha1').update(ico).digest('hex').slice(0, 8) + '.ico';
      if (ico) atomicWrite(path.join(dir, name), ico);
      drop(name);
    },
    clear() { try { fs.unlinkSync(file); } catch (e) { /* zaten yok */ } drop(null); },
  };
}

module.exports = { createLogo, createSettings, createSecrets, PROVIDERS, KEY_NAMES, TIERS };
