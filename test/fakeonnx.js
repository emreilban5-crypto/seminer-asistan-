'use strict';
// Bilgisayarda çalışan ses için sahte model sunucusu ve sahte onnxruntime-node (SEMINER_ORT ile yüklenir).
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
// Sahte onnxruntime-node: girdilerin adını, türünü ve boyutunu gerçek modelin beklediği gibi denetler.
const NM = fs.mkdtempSync(path.join(os.tmpdir(), 'sahte-onnx-')); fs.mkdirSync(path.join(NM, 'onnxruntime-node'));
fs.writeFileSync(path.join(NM, 'onnxruntime-node', 'index.js'), `
class Tensor { constructor(t, d, s) { if (d.length !== s.reduce((a, b) => a * b, 1)) throw new Error('boyut ' + s); if (t === 'int64' && !(d instanceof BigInt64Array)) throw new Error('tür'); if (t === 'float32' && !(d instanceof Float32Array)) throw new Error('tür'); this.data = d; this.dims = s; } }
const want = { duration_predictor: 'style_dp,text_ids,text_mask', text_encoder: 'style_ttl,text_ids,text_mask', vector_estimator: 'current_step,latent_mask,noisy_latent,style_ttl,text_emb,text_mask,total_step', vocoder: 'latent' };
exports.Tensor = Tensor;
exports.InferenceSession = { async create(p) { const n = require('path').basename(p, '.onnx'); return { async run(i) {
  if (Object.keys(i).sort().join() !== want[n]) throw new Error(n + ' girdileri: ' + Object.keys(i).sort());
  if (n === 'duration_predictor') { if (process.env.YAVAS) await new Promise(() => {}); return { duration: { data: new Float32Array([i.text_ids.dims[1] / 10]) } }; }
  if (n === 'text_encoder') return { text_emb: new Tensor('float32', new Float32Array(4), [1, 2, 2]) };
  if (n === 'vector_estimator') return { denoised_latent: { data: i.noisy_latent.data } };
  const T = i.latent.dims[2]; return { wav_tts: { data: new Float32Array(T * 480).fill(0.25) } };
} }; } };`);

const idx = new Array(9000).fill(-1); for (let c = 32; c < 900; c++) idx[c] = c - 30;
const body = (x) => Buffer.from(/tts\.json$/.test(x) ? JSON.stringify({ ae: { sample_rate: 8000, base_chunk_size: 80 }, ttl: { chunk_compress_factor: 6, latent_dim: 2 } })
  : /indexer/.test(x) ? JSON.stringify(idx) : /voice_styles/.test(x) ? JSON.stringify({ style_ttl: { dims: [1, 2, 3], data: [[[1, 2, 3], [4, 5, 6]]] }, style_dp: { dims: [1, 1, 2], data: [[[1, 2]]] } }) : 'veri:' + x);
const server = (o) => async (u, init) => {
  const x = String(u).split('/resolve/')[1].split('/').slice(1).join('/'), b = body(x);
  o.n = (o.n || 0) + 1;
  if (init && init.method === 'HEAD') return new Response(null, { status: 302, headers: { 'x-linked-size': String(b.length), 'x-linked-etag': '"' + sha(b) + '"' } });
  o.gets = (o.gets || []).concat(x);
  if (o.fail && o.fail(x)) throw new Error('ag');
  if (o.hang && o.hang(x)) return new Response(new ReadableStream({ start(c) { init.signal.addEventListener('abort', () => c.error(new Error('abort'))); } }));
  return new Response(o.bozuk && o.bozuk(x) ? 'bozuk' : b);
};

module.exports = { ORT: path.join(NM, 'onnxruntime-node'), idx, server };
