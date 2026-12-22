'use strict';
// Uçtan uca test ortamı: gerçek çekirdek + sahte sağlayıcı + CSP’li yerel sunucu + (yalnızca testte) HTTP köprüsü.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createMock, send } = require('../mockprov');
const { createCore } = require('../../core');
const { createStaticServer } = require('../../core/static-server');
const fake = require('./fakeai');

const ROOT = path.join(__dirname, '..', '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const oaMsg = (text) => ({ id: 'resp_t', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: [] }] }] });

// Tarayıcıda window.host yerine geçer: aynı sözleşme (rpc zarfı, onDbChange, openExternal).
const HOST_INIT = () => {
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  window.__opened = []; window.__csp = [];
  document.addEventListener('securitypolicyviolation', (e) => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
  window.host = {
    rpc: async (name, args) => {
      const a = (args || []).map((x) => (x && x.audio instanceof Uint8Array) ? Object.assign({}, x, { audio: undefined, audioB64: b64(x.audio) }) : x);
      const r = await fetch('/__rpc', { method: 'POST', body: JSON.stringify({ name, args: a }) });
      return r.json();
    },
    onDbChange: (cb) => { const es = new EventSource('/__events'); es.onmessage = (ev) => cb(ev.data); return () => es.close(); },
    openExternal: (u) => { window.__opened.push(u); },
  };
};

async function startWorld(opts) {
  opts = opts || {};
  const dataDir = opts.dataDir || fs.mkdtempSync(path.join(os.tmpdir(), 'seminer-e2e-'));
  const mock = createMock(); await mock.listen();
  const w = { dataDir, mock, log: [], ai: { fail: null, delay: 0, videos: null, transcript: 'Kurtuluş Savaşı ne zaman başladı?', transcribeFail: null }, rpcLog: [] };
  const crypt = { isAvailable: () => true, encrypt: (s) => Buffer.from('ENC1' + s).toString('base64'), decrypt: (b) => Buffer.from(b, 'base64').toString().slice(4) };
  w.hf = { hang: null }; const { ORT, server } = require('../fakeonnx'), hf = server(w.hf); process.env.SEMINER_ORT = ORT;
  // YouTube Data API: w.yt(url, init) → Response (senaryo P)
  const fetchImpl = (u, o) => String(u).startsWith('https://tr.wikipedia.org/') ? (w.wiki ? w.wiki(String(u), o) : Promise.resolve(new Response('{"batchcomplete":true}'))) : (w.yt && String(u).startsWith('https://www.googleapis.com/')) ? w.yt(String(u), o) : String(u).startsWith('https://huggingface.co/') ? hf(u, o) : fetch(String(u).replace('https://www.youtube.com', mock.url), o);
  const core = createCore({ dataDir, seedDir: path.join(ROOT, 'seed'), fetchImpl, secretCrypto: crypt, retryDelays: [5, 5], version: 'test' });
  core.applySeed();
  core.settings.patch({ baseUrl: { openai: mock.url, gemini: mock.url } });
  w.core = core;

  mock.on('openai.responses', async (req, res, entry) => {
    const b = entry.json || {};
    const input = typeof b.input === 'string' ? b.input : (b.input || []).map((m) => m.content).join('\n');
    w.log.push({ model: b.model, tools: b.tools, json: !!(b.text && b.text.format), len: input.length, head: input.slice(0, 80), auth: entry.headers.authorization, input });
    if (w.ai.delay) await sleep(w.ai.delay);
    if (w.ai.fail) { const f = typeof w.ai.fail === 'function' ? w.ai.fail(w.log.length) : w.ai.fail; if (f) return send(res, f.status, f.body, f.headers); }
    const out = fake.answer(input, { videos: w.ai.videos, calTitle: w.ai.calTitle });
    if (out && out.__bad) return send(res, 200, oaMsg('bozuk: ' + out.__bad));
    return send(res, 200, oaMsg(typeof out === 'string' ? out : JSON.stringify(out)));
  });
  mock.on('openai.models', (req, res) => send(res, 200, { data: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-transcribe'].map((id) => ({ id, object: 'model' })) }));
  mock.on('openai.transcribe', (req, res, entry) => {
    w.transcribeReqs = (w.transcribeReqs || 0) + 1; w.lastAudio = entry;
    if (w.ai.transcribeFail) return send(res, w.ai.transcribeFail.status, w.ai.transcribeFail.body);
    return send(res, 200, { text: w.ai.transcript, languages: ['tr'] });
  });
  // Gemini: aynı sahte yapay zekâ; ses parçası (inlineData) varsa yazıya çevirme isteğidir.
  const gmMsg = (text) => ({ candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP' }] });
  mock.on('gemini.generate', async (req, res, entry) => {
    const b = entry.json || {};
    const model = decodeURIComponent((/models\/([^:]+):/.exec(entry.url) || [])[1] || '');
    const cparts = [].concat(...(b.contents || []).map((c) => c.parts || []));
    const audio = cparts.find((x) => x.inlineData);
    if (audio) {
      w.geminiTranscribeReqs = (w.geminiTranscribeReqs || 0) + 1;
      w.lastGeminiAudio = { model, mime: audio.inlineData.mimeType, bytes: Buffer.from(audio.inlineData.data, 'base64'), key: entry.headers['x-goog-api-key'], cfg: b.generationConfig };
      if (w.ai.transcribeFail) return send(res, w.ai.transcribeFail.status, w.ai.transcribeFail.body);
      return send(res, 200, gmMsg(w.ai.transcript));
    }
    const input = cparts.map((x) => x.text || '').join('\n');
    w.log.push({ provider: 'gemini', model, tools: b.tools, json: !!(b.generationConfig && b.generationConfig.responseMimeType), len: input.length, head: input.slice(0, 80), auth: entry.headers['x-goog-api-key'], input });
    if (w.ai.delay) await sleep(w.ai.delay);
    if (w.ai.fail) { const f = typeof w.ai.fail === 'function' ? w.ai.fail(w.log.length) : w.ai.fail; if (f) return send(res, f.status, f.body, f.headers); }
    const out = fake.answer(input, { videos: w.ai.videos, calTitle: w.ai.calTitle });
    if (out && out.__bad) return send(res, 200, gmMsg('bozuk: ' + out.__bad));
    return send(res, 200, gmMsg(typeof out === 'string' ? out : JSON.stringify(out)));
  });
  mock.on('gemini.models', (req, res) => send(res, 200, { models: ['gemini-4-argon', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.5-transcribe', 'embedding-x'].map((n) => ({ name: 'models/' + n, supportedGenerationMethods: n === 'embedding-x' ? ['embedContent'] : ['generateContent'] })) }));
  // Gemini konuşma sentezi (Interactions): kısa bir WAV döndürür; istekler w.ttsReqs içinde tutulur.
  const tinyWav = (ms) => {
    const rate = 24000, n = Math.round(rate * ms / 1000), b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(6000 * Math.sin(i / 12)), 44 + i * 2);
    return b.toString('base64');
  };
  w.ttsReqs = []; w.ttsKeys = new Set();
  w.tts = { ms: 300, delay: 0, fail: null };
  mock.on('gemini.interactions', async (req, res, entry) => {
    const b = entry.json || {}, c = ((b.input || [])[0] || {}).content || [];
    const t = c[0] || {};
    w.ttsKeys.add(entry.headers['x-goog-api-key']);
    w.ttsReqs.push({ text: t.text, style: ((t.annotations || [])[0] || {}).style, model: b.model, voice: (((b.generation_config || {}).speech_config || [])[0] || {}).voice, key: entry.headers['x-goog-api-key'], fmt: b.response_format, at: Date.now() });
    if (w.tts.delay) await sleep(w.tts.delay);
    if (w.tts.fail) { const f = typeof w.tts.fail === 'function' ? w.tts.fail(w.ttsReqs.length) : w.tts.fail; if (f) return send(res, f.status, f.body); }
    return send(res, 200, { id: 'i1', status: 'completed', steps: [{ type: 'user_input', content: [{ type: 'text', text: t.text }] }, { type: 'model_output', content: [{ type: 'audio', data: tinyWav(w.tts.ms) }] }] });
  });
  mock.on('oembed', (req, res) => {
    if (/goodvideo01/.test(req.url)) return send(res, 200, { title: 'Gerçek Başlık Bir', author_name: 'TRT Belgesel' });
    if (/goodvideo02/.test(req.url)) return send(res, 200, { title: 'Gerçek Başlık İki', author_name: 'Üniversite Kanalı' });
    return send(res, 404, 'Not Found');
  });

  const sse = new Set();
  core.onDbChange((coll) => sse.forEach((r) => r.write('data: ' + coll + '\n\n')));
  const routes = (req, res) => {
    if (req.url === '/__events') { res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' }); res.write(': ok\n\n'); sse.add(res); req.on('close', () => sse.delete(res)); return true; }
    if (req.url === '/__rpc' && req.method === 'POST') {
      const chunks = []; req.on('data', (c) => chunks.push(c)); req.on('end', async () => {
        let m; try { m = JSON.parse(Buffer.concat(chunks).toString('utf8')); } catch (e) { return send(res, 400, { ok: false, error: { code: 'bad_request', message: 'x' } }); }
        const a = (m.args || []).map((x) => (x && x.audioB64) ? Object.assign({}, x, { audio: Buffer.from(x.audioB64, 'base64'), audioB64: undefined }) : x);
        w.rpcLog.push(m.name);
        send(res, 200, await core.rpc(m.name, a));
      });
      return true;
    }
    return false;
  };
  const stat = createStaticServer({ root: path.join(ROOT, 'renderer'), extraRoutes: routes });
  const l = await stat.listen(opts.port || 0);
  w.url = l.url; w.port = l.port; w.stat = stat;
  w.close = async () => { sse.forEach((r) => { try { r.end(); } catch (e) { /* kapalı */ } }); await stat.close(); await mock.close(); };
  return w;
}

module.exports = { startWorld, HOST_INIT, sleep };
