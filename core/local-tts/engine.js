'use strict';
// Yerel yapay zekâ sesi motoru (Supertonic 3, ONNX). Akış, Supertone Inc.'in MIT lisanslı Node.js örneğinden uyarlanmıştır:
// https://github.com/supertone-oss-archive/supertonic (nodejs/helper.js). Model ağırlıkları OpenRAIL-M lisanslıdır ve uygulamayla dağıtılmaz.
const fs = require('fs');
const path = require('path');

const MAP = { '–': '-', '‑': '-', '—': '-', '_': ' ', '“': '"', '”': '"', '‘': "'", '’': "'", '´': "'", '`': "'", '[': ' ', ']': ' ', '|': ' ', '/': ' ', '#': ' ', '→': ' ', '←': ' ', '…': '...' };
// ---------- Türkçe okunuş ----------
// Model yazıyı harf harf okur; rakam, kısaltma, kesme işareti ve düzeltme işareti kelimelerin yuvarlanmasına yol açar.
// Bu yüzden metin seslendirilmeden önce okunduğu gibi yazılır (ekrandaki yazı değişmez).
const BIR = ['', 'bir', 'iki', 'üç', 'dört', 'beş', 'altı', 'yedi', 'sekiz', 'dokuz'], ON = ['', 'on', 'yirmi', 'otuz', 'kırk', 'elli', 'altmış', 'yetmiş', 'seksen', 'doksan'], KAT = ['', 'bin', 'milyon', 'milyar'];
function sayi(n) {
  n = Math.floor(n); if (!(n > 0)) return 'sıfır'; if (n >= 1e12) return String(n).split('').map((x) => (x === '0' ? 'sıfır' : BIR[x])).join(' ');
  const out = [];
  for (let k = 3; k >= 0; k--) {
    const u = Math.floor(n / 1000 ** k) % 1000; if (!u) continue;
    const y = Math.floor(u / 100); if (y) out.push(y > 1 ? BIR[y] + ' yüz' : 'yüz');
    const o = Math.floor(u / 10) % 10, b = u % 10; if (o) out.push(ON[o]); if (b && !(k === 1 && u === 1)) out.push(BIR[b]);
    if (KAT[k]) out.push(KAT[k]);
  }
  return out.join(' ');
}
const SIRA = { bir: 'birinci', iki: 'ikinci', üç: 'üçüncü', dört: 'dördüncü', beş: 'beşinci', altı: 'altıncı', yedi: 'yedinci', sekiz: 'sekizinci', dokuz: 'dokuzuncu', on: 'onuncu', yirmi: 'yirminci', otuz: 'otuzuncu', kırk: 'kırkıncı', elli: 'ellinci', altmış: 'altmışıncı', yetmiş: 'yetmişinci', seksen: 'sekseninci', doksan: 'doksanıncı', yüz: 'yüzüncü', bin: 'bininci', milyon: 'milyonuncu', milyar: 'milyarıncı', sıfır: 'sıfırıncı' };
const sirali = (n) => sayi(n).replace(/\S+$/, (x) => SIRA[x] || x);
const romen = (s) => { const V = { I: 1, V: 5, X: 10, L: 50 }; let n = 0; for (let i = 0; i < s.length; i++) n += V[s[i]] < (V[s[i + 1]] || 0) ? -V[s[i]] : V[s[i]]; return n; };
const HARF = { A: 'a', B: 'be', C: 'ce', Ç: 'çe', D: 'de', E: 'e', F: 'fe', G: 'ge', Ğ: 'yumuşak ge', H: 'he', I: 'ı', İ: 'i', J: 'je', K: 'ke', L: 'le', M: 'me', N: 'ne', O: 'o', Ö: 'ö', P: 'pe', R: 're', S: 'se', Ş: 'şe', T: 'te', U: 'u', Ü: 'ü', V: 've', Y: 'ye', Z: 'ze', Q: 'kü', W: 'dabılyu', X: 'iks' };
const KIS = [[/\(?s\.a\.v\.?\)?/gi, 'sallallahu aleyhi ve sellem'], [/\bM\.\s?Ö\./g, 'milattan önce'], [/\bM\.\s?S\./g, 'milattan sonra'], [/\bProf\./g, 'Profesör'], [/\bDoç\./g, 'Doçent'], [/\bDr\./g, 'Doktor'], [/\bHz\./g, 'Hazreti'], [/\bvb\./g, 've benzeri'], [/\bvs\./g, 'vesaire'], [/\byy\./g, 'yüzyıl'], [/\bbkz\./gi, 'bakınız'], [/\bs\.\s?(?=\d)/g, 'sayfa ']];
const BUYUK = 'A-ZÇĞİÖŞÜÂÎÛ', KUCUK = 'a-zçğıöşüâîû';
function okunus(text) {
  let t = ' ' + String(text).normalize('NFC') + ' ';
  t = t.replace(/[’‘´`]/g, "'").replace(/[“”„«»"]/g, '').replace(/\s*[–—]\s*/g, (m, i, s) => (/\d/.test(s[i - 1]) && /\d/.test(s[i + m.length]) ? '-' : ', ')).replace(/\s*[([]\s*/g, ', ').replace(/\s*[)\]]\s*(?=[.,;:!?])/g, '').replace(/\s*[)\]]\s*/g, ', ').replace(/…|\.{3,}/g, '.');
  for (const [a, b] of KIS) t = t.replace(a, b);
  t = t.replace(/%\s?(\d)/g, 'yüzde $1').replace(/(\d)\s?%/g, 'yüzde $1').replace(/&/g, ' ve ').replace(/(\d)\.(?=\d{3}(?!\d))/g, '$1');
  t = t.replace(new RegExp('(^|[\\s,])([IVXL]{1,6})\\.(?=\\s+[' + BUYUK + KUCUK + '])', 'g'), (m, a, r) => a + (a.trim() || r.length > 1 || r !== 'L' ? bas(sirali(romen(r))) : r + '.')).replace(/(^|\s)([IVX]{2,6})(?=[\s,.;:!?'])/g, (m, a, r) => a + sayi(romen(r)));
  t = t.replace(/(\d+)-(\d+)(\s+aras)?/g, (m, a, b, c) => sayi(+a) + ' ile ' + sayi(+b) + (c || ' arası')).replace(/(\d+),(\d+)/g, (m, a, b) => sayi(+a) + ' virgül ' + (b[0] === '0' ? 'sıfır ' : '') + sayi(+b));
  t = t.replace(new RegExp('(\\d+)\\.(?=\\s+[' + KUCUK + '])', 'g'), (m, a) => sirali(+a)).replace(new RegExp("(\\d+)'?(?=[" + KUCUK + '])', 'g'), (m, a) => sayi(+a) + (/'$/.test(m) ? '' : ' ')).replace(/\d+/g, (a) => sayi(+a));
  // Büyük harfli kısaltmalar harf harf (MHP, TBMM), okunabilenler sözcük gibi (NATO)
  t = t.replace(new RegExp('(^|[^' + BUYUK + KUCUK + '])([' + BUYUK + "]{2,})(?=[^" + BUYUK + KUCUK + "]|'|$)", 'g'), (m, a, w) => a + (w.length > 3 && /[AEIİOÖUÜ]/.test(w.slice(1)) && !/[^AEIİOÖUÜÂÎÛ]{3}/.test(w) ? w[0] + w.slice(1).toLocaleLowerCase('tr') : [...w].map((h) => HARF[h] || h).join(' ')));
  t = t.replace(new RegExp('([' + BUYUK + KUCUK + "])'(?=[" + BUYUK + KUCUK + '])', 'g'), '$1').replace(/'/g, ' ').replace(new RegExp('([' + KUCUK + '])-(?=[' + BUYUK + KUCUK + '])', 'g'), '$1 ');
  t = t.replace(/[âîûÂÎÛ]/g, (c) => ({ â: 'a', î: 'i', û: 'u', Â: 'A', Î: 'İ', Û: 'U' })[c]).replace(/[;:]/g, ',').replace(/\s+([.,!?])/g, '$1').replace(/,(?:\s*,)+/g, ',').replace(/,\s*([.!?])/g, '$1').replace(/^[\s,]+/, '').replace(/\s+/g, ' ');
  return t.trim();
}
const bas = (s) => s.charAt(0).toLocaleUpperCase('tr') + s.slice(1);

function prepText(text) {
  let t = String(text).normalize('NFKD').replace(/\p{Extended_Pictographic}/gu, '');
  t = t.replace(/[–‑—_“”‘’´`[\]|/#→←…]/g, (c) => MAP[c]).replace(/[♥☆♡©\\]/g, '');
  t = t.replace(/ ([,.!?;:'])/g, '$1').replace(/"{2,}/g, '"').replace(/'{2,}/g, "'").replace(/\s+/g, ' ').trim();
  if (!/[.!?;:,'")\]}»]$/.test(t)) t += '.';
  return '<tr>' + t + '</tr>';
}
// Uzun metin cümle sınırından bölünür; tek başına uzun kalan cümle virgülden ayrılır. Parça uzadıkça model kelimeleri yutar.
function chunkText(text, max) {
  const out = []; let cur = '';
  const uzun = (s) => {
    const l = []; let c = '';
    for (const p of s.split(/(?<=,)\s+/)) { if (c && c.length + p.length + 1 > max) { l.push(c); c = p; } else c += (c ? ' ' : '') + p; }
    if (c) l.push(c); return l;
  };
  for (const s0 of String(text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)) for (const s of (s0.length > max ? uzun(s0) : [s0])) {
    if (cur && cur.length + s.length + 1 > max) { out.push(cur); cur = s; } else cur += (cur ? ' ' : '') + s;
  }
  if (cur) out.push(cur);
  return out;
}
// Parçaların ses düzeyi birbirine yaklaştırılır, uçları yumuşatılır (parça geçişinde tıkırtı ve düzey sıçraması olmasın).
function duzle(p, rate) {
  let s = 0, m = 0; for (let i = 0; i < p.length; i++) { const v = Number.isFinite(p[i]) ? p[i] : 0; s += v * v; m = Math.max(m, Math.abs(v)); }
  const rms = Math.sqrt(s / Math.max(1, p.length)), k = rms > 0.002 ? Math.min(0.95 / m, Math.max(0.6, Math.min(1.8, 0.09 / rms))) : 1, f = Math.min(Math.floor(rate * 0.008), Math.floor(p.length / 4)), o = new Float32Array(p.length);
  for (let i = 0; i < p.length; i++) o[i] = (Number.isFinite(p[i]) ? p[i] : 0) * k * (i < f ? i / f : i >= p.length - f ? (p.length - 1 - i) / f : 1);
  return o;
}
function toIds(text, indexer) {
  const ids = [];
  for (let i = 0; i < text.length; i++) { const v = indexer[text.charCodeAt(i)]; if (Number.isInteger(v) && v >= 0) ids.push(BigInt(v)); }  // modelin tanımadığı karakter atlanır
  return ids;
}
function wavFrom(parts, rate) {
  const n = parts.reduce((a, p) => a + p.length, 0), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  let o = 44;
  for (const p of parts) for (let i = 0; i < p.length; i++, o += 2) b.writeInt16LE(Math.floor(Math.max(-1, Math.min(1, p[i] || 0)) * 32767), o);
  return b;
}

async function createEngine({ dir, ort, threads }) {
  const J = (f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
  const cfg = J('onnx/tts.json'), indexer = J('onnx/unicode_indexer.json'), rate = cfg.ae.sample_rate;
  const opts = threads ? { intraOpNumThreads: threads } : {};
  const load = (f) => ort.InferenceSession.create(path.join(dir, 'onnx', f + '.onnx'), opts);
  const dp = await load('duration_predictor'), enc = await load('text_encoder'), est = await load('vector_estimator'), voc = await load('vocoder');
  const F = (d, s) => new ort.Tensor('float32', d, s);
  const styles = {};
  const style = (v) => styles[v] || (styles[v] = (() => {
    const s = J('voice_styles/' + v + '.json'), t = (x) => F(Float32Array.from(x.data.flat(Infinity)), [1, x.dims[1], x.dims[2]]);
    return { ttl: t(s.style_ttl), dp: t(s.style_dp) };
  })());

  async function infer(text, st, steps, speed) {
    const ids = toIds(prepText(text), indexer), L = ids.length;
    const text_ids = new ort.Tensor('int64', BigInt64Array.from(ids), [1, L]), text_mask = F(new Float32Array(L).fill(1), [1, 1, L]);
    const dur = Number((await dp.run({ text_ids, style_dp: st.dp, text_mask })).duration.data[0]) / speed;
    if (!(dur > 0 && dur < 120)) throw new Error('Geçersiz süre: ' + dur);
    const text_emb = (await enc.run({ text_ids, style_ttl: st.ttl, text_mask })).text_emb;
    const chunk = cfg.ae.base_chunk_size * cfg.ttl.chunk_compress_factor, dim = cfg.ttl.latent_dim * cfg.ttl.chunk_compress_factor;
    const T = Math.max(1, Math.floor((Math.floor(dur * rate) + chunk - 1) / chunk));
    let x = new Float32Array(dim * T);
    for (let i = 0; i < x.length; i++) x[i] = Math.sqrt(-2 * Math.log(Math.max(1e-10, Math.random()))) * Math.cos(2 * Math.PI * Math.random());
    const latent_mask = F(new Float32Array(T).fill(1), [1, 1, T]), total_step = F(new Float32Array([steps]), [1]);
    for (let s = 0; s < steps; s++) {
      const r = await est.run({ noisy_latent: F(x, [1, dim, T]), text_emb, style_ttl: st.ttl, text_mask, latent_mask, total_step, current_step: F(new Float32Array([s]), [1]) });
      x = Float32Array.from(r.denoised_latent.data);
    }
    const wav = (await voc.run({ latent: F(x, [1, dim, T]) })).wav_tts.data;
    return wav.slice(0, Math.min(wav.length, Math.floor(rate * dur)));
  }
  return {
    rate,
    async speak(text, voice, o) {
      const st = style(voice), parts = [], ara = (sn) => new Float32Array(Math.floor(rate * sn)), L = chunkText(okunus(text), 180);
      for (let i = 0; i < L.length; i++) {
        if (i) parts.push(ara(/[.!?]$/.test(L[i - 1]) ? 0.3 : 0.12));
        parts.push(duzle(await infer(L[i], st, (o && o.steps) || 12, (o && o.speed) || 1.0), rate));
      }
      return wavFrom(parts, rate);
    },
  };
}
module.exports = { createEngine, prepText, chunkText, toIds, wavFrom, okunus, sayi, duzle };
