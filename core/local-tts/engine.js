'use strict';
// Yerel yapay zekâ sesi motoru (Supertonic 3, ONNX). Akış, Supertone Inc.'in MIT lisanslı Node.js örneğinden uyarlanmıştır:
// https://github.com/supertone-oss-archive/supertonic (nodejs/helper.js). Model ağırlıkları OpenRAIL-M lisanslıdır ve uygulamayla dağıtılmaz.
const fs = require('fs');
const path = require('path');

const MAP = { '–': '-', '‑': '-', '—': '-', '_': ' ', '“': '"', '”': '"', '‘': "'", '’': "'", '´': "'", '`': "'", '[': ' ', ']': ' ', '|': ' ', '/': ' ', '#': ' ', '→': ' ', '←': ' ', '…': '...' };
function prepText(text) {
  let t = String(text).normalize('NFKD').replace(/\p{Extended_Pictographic}/gu, '');
  t = t.replace(/[–‑—_“”‘’´`[\]|/#→←…]/g, (c) => MAP[c]).replace(/[♥☆♡©\\]/g, '');
  t = t.replace(/ ([,.!?;:'])/g, '$1').replace(/"{2,}/g, '"').replace(/'{2,}/g, "'").replace(/\s+/g, ' ').trim();
  if (!/[.!?;:,'")\]}»]$/.test(t)) t += '.';
  return '<tr>' + t + '</tr>';
}
// Uzun metin cümle sınırından bölünür (parça başına en çok ~300 karakter).
function chunkText(text, max) {
  const out = []; let cur = '';
  for (const s of String(text).replace(/\s+/g, ' ').trim().split(/(?<=[.!?])\s+/)) {
    if (cur && cur.length + s.length + 1 > max) { out.push(cur); cur = s; } else cur += (cur ? ' ' : '') + s;
  }
  if (cur) out.push(cur);
  return out;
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
      const st = style(voice), parts = [], gap = new Float32Array(Math.floor(rate * 0.3));
      for (const c of chunkText(text, 300)) { if (parts.length) parts.push(gap); parts.push(await infer(c, st, (o && o.steps) || 8, (o && o.speed) || 1.0)); }
      return wavFrom(parts, rate);
    },
  };
}
module.exports = { createEngine, prepText, chunkText, toIds, wavFrom };
