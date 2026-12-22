'use strict';
// Yerel yapay zekâ sesi: modeli bir kez indirir, sonra internetsiz ve sınırsız konuşma üretir.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { fork } = require('child_process');

const MODEL = 'supertonic-3';
const REV = 'aafc6e32416a594460b32413efc49d7fe4ce6d46';
const BASE = 'https://huggingface.co/supertone-oss-archive/supertonic-3/resolve/' + REV + '/';
const LICENSE_URL = 'https://huggingface.co/supertone-oss-archive/supertonic-3/blob/' + REV + '/LICENSE';
const VOICES = ['F1', 'F2', 'F3', 'F4', 'F5', 'M1', 'M2', 'M3', 'M4', 'M5'];
const RATE = 44100;  // süre tahmini için
const FILES = ['LICENSE', 'onnx/tts.json', 'onnx/unicode_indexer.json', ...VOICES.map((v) => 'voice_styles/' + v + '.json'),
  'onnx/duration_predictor.onnx', 'onnx/text_encoder.onnx', 'onnx/vector_estimator.onnx', 'onnx/vocoder.onnx'];
const err = (code, m, detail) => Object.assign(new Error(m), { code, detail });

function createLocalTts({ dir, fetchImpl, childPath, base, idleMs, jobMs }) {
  const f = (...a) => (fetchImpl || fetch)(...a), root = base || BASE, done = path.join(dir, 'tamam.json');
  let job = null, last = null;

  const installed = () => { try { const j = JSON.parse(fs.readFileSync(done, 'utf8')); return j.rev === REV && FILES.every((x) => fs.statSync(path.join(dir, x)).size === j.sizes[x]); } catch (e) { return false; } };
  const status = () => ({ installed: !job && installed(), running: !!job, got: job ? job.got : 0, total: job ? job.total : 0, error: !job && last ? last.message : '', voices: VOICES, model: MODEL, licenseUrl: LICENSE_URL });

  async function meta(x, signal) {
    // Yönlendirme yanıtındaki başlıklar dosyanın gerçek boyutunu ve SHA-256 özetini verir.
    const r = await f(root + x, { method: 'HEAD', redirect: 'manual', signal });
    if (r.status >= 400) throw err('provider_error', 'Ses dosyası bulunamadı (' + r.status + ').', x);
    const tag = String(r.headers.get('x-linked-etag') || '').replace(/^W\//, '').replace(/"/g, '');
    return { size: +(r.headers.get('x-linked-size') || 0), sha: /^[0-9a-f]{64}$/.test(tag) ? tag : '' };
  }
  async function getFile(x, m, j) {
    const to = path.join(dir, x), part = to + '.part';
    fs.mkdirSync(path.dirname(to), { recursive: true });
    if (m.sha) { try { if (fs.statSync(to).size === m.size) { j.got += m.size; return m.size; } } catch (e) { /* henüz yok */ } }
    const r = await f(root + x, { signal: j.ctl.signal });
    if (!r.ok || !r.body) throw err('provider_error', 'Ses dosyası indirilemedi (' + r.status + ').', x);
    const h = crypto.createHash('sha256'), fd = fs.openSync(part, 'w');
    let n = 0;
    try {
      for await (const c of r.body) { j.at = Date.now(); const b = Buffer.from(c); try { fs.writeSync(fd, b); } catch (e) { throw err('disk', 'Diske yazılamadı; bilgisayarda boş yer kalmamış olabilir.'); } h.update(b); n += b.length; j.got += b.length; }
    } finally { fs.closeSync(fd); }
    if (!n || (m.sha && (h.digest('hex') !== m.sha))) { try { fs.unlinkSync(part); } catch (e) { /* yok say */ } throw err('provider_error', 'İnen dosya eksik ya da bozuk; yeniden deneyin.', x); }
    fs.renameSync(part, to);
    return n;
  }
  // İndirmeyi başlatır ve hemen döner; ilerleme status() ile izlenir. Yarıda kalırsa biten dosyalar korunur.
  function install() {
    if (job || installed()) return status();
    const j = job = { got: 0, total: 0, ctl: new AbortController(), at: Date.now() }; last = null;
    const wd = setInterval(() => { if (Date.now() - j.at > 60000) { j.stall = true; j.ctl.abort(); } }, 5000); if (wd.unref) wd.unref();
    j.promise = (async () => {
      try {
        fs.mkdirSync(dir, { recursive: true });
        const ms = await Promise.all(FILES.map((x) => meta(x, j.ctl.signal)));
        j.total = ms.reduce((a, m) => a + m.size, 0);
        if (fs.statfsSync) { const s = fs.statfsSync(dir); if (s.bavail * s.bsize < j.total * 1.2) throw err('disk', 'Bilgisayarda yeterli boş yer yok; yaklaşık ' + Math.ceil(j.total * 1.2 / 1048576) + ' MB gerekir.'); }
        const sizes = {};
        for (let i = 0; i < FILES.length; i++) sizes[FILES[i]] = await getFile(FILES[i], ms[i], j);
        fs.writeFileSync(done, JSON.stringify({ rev: REV, sizes }));
      } catch (e) {
        last = j.cancelled ? null : (e.code && typeof e.code === 'string' && e.name === 'Error' && /^(disk|provider_error)$/.test(e.code) ? e : err('network', j.stall ? 'İndirme durdu; internetinizi kontrol edip yeniden deneyin.' : 'İndirilemedi; internetinizi kontrol edip yeniden deneyin.', String(e && e.message)));
      } finally { clearInterval(wd); job = null; }
    })();
    return status();
  }
  function cancel() { if (job) { job.cancelled = true; job.ctl.abort(); } return status(); }
  async function remove() { cancel(); if (job) await job.promise; stop(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); last = null; return status(); }

  let child = null, seq = 0, idle = null; const wait = new Map();
  function stop() { if (child) { const c = child; child = null; c.kill(); } }
  function failAll(c, m) { for (const [k, w] of wait) if (w.c === c) { wait.delete(k); clearTimeout(w.t); w.rej(err('local_tts', 'Bilgisayardaki yapay zekâ sesi çalışmadı. (' + String(m).replace(/\s+/g, ' ').trim().slice(-160) + ')', m)); } }
  function getChild() {
    if (child) return child;
    let errTail = '';
    const c = child = fork(childPath || path.join(__dirname, 'child.js'), [], { serialization: 'advanced', stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
    if (c.stderr) c.stderr.on('data', (d) => { errTail = (errTail + d).slice(-300); });
    c.on('message', (m) => { const w = wait.get(m.id); if (!w) return; wait.delete(m.id); clearTimeout(w.t); if (m.error) w.rej(err('local_tts', 'Bilgisayardaki yapay zekâ sesi çalışmadı: ' + m.error.slice(0, 160), m.error)); else w.res(Buffer.from(m.wav)); });
    c.unref(); if (c.channel) c.channel.unref(); if (c.stderr && c.stderr.unref) c.stderr.unref();  // boşta duran süreç programın kapanmasını engellemez
    const gone = (x) => { if (child === c) child = null; failAll(c, String(x) + ' ' + errTail); };
    c.on('error', gone); c.on('exit', gone);
    return c;
  }
  async function speak(text, voice, speed) {
    if (!installed()) throw err('no_model', 'Bilgisayarda çalışan ses henüz indirilmemiş. Ayarlar’dan indirin ya da cihaz sesini seçin.');
    const c = getChild(), id = ++seq;
    clearTimeout(idle);
    try {
      return await new Promise((res, rej) => {
        const t = setTimeout(() => { wait.delete(id); rej(err('timeout', 'Ses zamanında üretilemedi; bilgisayar yavaş kalmış olabilir.')); if (child === c) stop(); }, jobMs || 240000);
        wait.set(id, { res, rej, t, c });
        c.send({ id, dir, text, voice, opts: { steps: 12, speed: speed || 1 } }, (e) => { if (e) { wait.delete(id); clearTimeout(t); rej(err('local_tts', 'Bilgisayardaki yapay zekâ sesi başlatılamadı.', String(e.message))); } });
      });
    } finally { if (!wait.size) { idle = setTimeout(stop, idleMs || 180000); if (idle.unref) idle.unref(); } }  // boşta belleği bırak
  }
  return { status, install, cancel, remove, speak, stop, installed, _dir: dir, _job: () => job && job.promise };
}
module.exports = { createLocalTts, MODEL, VOICES, FILES, RATE, REV };
