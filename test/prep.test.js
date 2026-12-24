'use strict';
// Ses önbelleği, “Seminere hazırla” çekirdeği ve sistem kontrolü.
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { createMock, send } = require('./mockprov');
const { createCore } = require('../core');
const { createTtsCache } = require('../core/tts-cache');
const { silentWav, maskSecrets } = require('../core/diag');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seminer-prep-'));
const SEED = path.join(__dirname, '..', 'seed');
const wav = (ms, rate) => {
  rate = rate || 24000; const n = Math.round(rate * ms / 1000), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
};
const GKEY = 'AIza-test-gemini-key-1234', OKEY = 'sk-test-openai-key-5678';
const ttsOk = (ms) => (req, res) => send(res, 200, { id: 'i', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'audio', data: wav(ms || 500).toString('base64') }] }] });

async function world(opts) {
  opts = opts || {};
  const mock = createMock(); await mock.listen();
  const dataDir = opts.dataDir || tmp();
  const core = createCore({ dataDir, seedDir: opts.seed ? SEED : null, retryDelays: [1, 1], fetchImpl: (u, o) => (/^https:\/\/\w+\.wikimedia\.org\//.test(String(u)) ? (opts.arsiv ? opts.arsiv() : Promise.resolve(new Response('{}'))) : fetch(String(u).replace('https://www.youtube.com', mock.url), o)), version: 'test' });
  if (opts.seed) core.applySeed();
  core.settings.patch({ baseUrl: { openai: mock.url, gemini: mock.url } });
  if (opts.gemini !== false) core.secrets.set('gemini', GKEY);
  mock.on('gemini.interactions', ttsOk(500));
  return { mock, core, dataDir, close: () => mock.close() };
}
const speak = (c, p) => c.rpc('ttsSpeak', [p]);

test('Önbellek: anahtar, yaz/oku, bozuk dosya, geçersiz anahtar, sınır, silme', () => {
  const dir = path.join(tmp(), 'ses'); const c = createTtsCache({ dir, maxBytes: 5000 });
  const k1 = c.key('m', 'Kore', 'üslup', 'merhaba'), k2 = c.key('m', 'Puck', 'üslup', 'merhaba'), k3 = c.key('m2', 'Kore', 'üslup', 'merhaba'), k4 = c.key('m', 'Kore', 'üslup', 'merhaba!');
  assert.match(k1, /^[0-9a-f]{64}$/);
  assert.equal(k1, c.key('m', 'Kore', 'üslup', 'merhaba'), 'aynı girdi aynı anahtar');
  assert.equal(new Set([k1, k2, k3, k4]).size, 4, 'ses, model ve metin anahtarı değiştirir');
  assert.equal(c.has(k1), false); assert.equal(c.get(k1), null);
  const w = wav(100); c.put(k1, w);
  assert.equal(c.has(k1), true); assert.equal(c.size(k1), w.length); assert.ok(c.get(k1).equals(w));
  assert.deepEqual({ files: c.stats().files, bytes: c.stats().bytes }, { files: 1, bytes: w.length });
  // geçersiz anahtarlar yola dönüşmez
  for (const bad of ['../x', 'a', k1 + '/..', '', null, 5]) { assert.equal(c.get(bad), null); assert.equal(c.has(bad), false); }
  assert.throws(() => c.put('../../x', w), (e) => e.code === 'invalid_argument');
  assert.throws(() => c.put(k2, Buffer.from('kısa')), (e) => e.code === 'invalid_argument');
  // bozuk (WAV olmayan) dosya okununca atılır
  fs.writeFileSync(path.join(dir, k2 + '.wav'), Buffer.alloc(200, 7));
  assert.equal(c.get(k2), null); assert.equal(fs.existsSync(path.join(dir, k2 + '.wav')), false);
  // sınır: 5000 bayt; her dosya ~3884 bayt → yenisi yazılınca eskisi silinir
  const big = wav(80), kA = c.key('a', 'v', 's', 'A'), kB = c.key('a', 'v', 's', 'B'), kC = c.key('a', 'v', 's', 'C');
  c.clear(); c.put(kA, big); const old = new Date(Date.now() - 60000); fs.utimesSync(path.join(dir, kA + '.wav'), old, old);
  c.put(kB, big);
  assert.equal(c.has(kA), false, 'en eski silindi'); assert.equal(c.has(kB), true, 'yeni yazılan dosya kendini silmez');
  fs.utimesSync(path.join(dir, kB + '.wav'), old, old);
  c.put(kC, big);
  assert.equal(c.has(kB), false); assert.equal(c.has(kC), true, 'en yeni kaldı');
  assert.ok(c.stats().bytes <= 5000);
  // drop / clear (yarım .tmp dosyaları da temizlenir)
  fs.writeFileSync(path.join(dir, kB + '.wav.123.abcd.tmp'), 'x');
  c.put(kA, wav(1)); assert.equal(c.drop([kC, 'geçersiz']), 1);
  assert.equal(c.clear(), 1);
  assert.deepEqual(fs.readdirSync(dir), []);
});

test('Ses: ikinci istek diskten gelir, sağlayıcıya gidilmez; anahtar silinse de çalar', async () => {
  const w = await world();
  try {
    const a = await speak(w.core, { text: 'Merhaba   arkadaşlar.' });
    assert.equal(a.ok, true); assert.equal(a.value.cached, false); assert.match(a.value.b64, /^UklGR/);
    assert.equal(w.mock.reqs('gemini.interactions').length, 1);
    const b = await speak(w.core, { text: 'Merhaba arkadaşlar.' });   // boşluk düzeltilince aynı metin
    assert.equal(b.value.cached, true); assert.equal(b.value.b64, a.value.b64); assert.equal(w.mock.reqs('gemini.interactions').length, 1);
    assert.ok(b.value.ms > 400 && b.value.ms < 600, 'süre ms: ' + b.value.ms);
    w.core.secrets.clear('gemini');
    const c = await speak(w.core, { text: 'Merhaba arkadaşlar.' });
    assert.equal(c.ok, true, 'hazır ses anahtarsız ve internetsiz çalar'); assert.equal(c.value.cached, true);
    const d = await speak(w.core, { text: 'Hiç üretilmemiş bir cümle.' });
    assert.equal(d.ok, false); assert.equal(d.error.code, 'no_key');
    // ses ya da model değişince önbellek eşleşmez
    w.core.secrets.set('gemini', GKEY);
    assert.equal((await speak(w.core, { text: 'Merhaba arkadaşlar.', voice: 'Puck' })).value.cached, false);
    w.core.settings.patch({ tts: { gemini: 'baska-model-1' } });
    assert.equal((await speak(w.core, { text: 'Merhaba arkadaşlar.' })).value.cached, false);
    w.core.settings.patch({ tts: { gemini: 'gemini-3.8-flash-tts' } });
    assert.equal((await speak(w.core, { text: 'Merhaba arkadaşlar.' })).value.cached, true, 'eski ayara dönünce eski ses bulunur');
    // anahtar dosyada ve önbellek dosyalarında düz yazı olarak geçmez
    for (const f of fs.readdirSync(path.join(w.dataDir, 'ses'))) assert.ok(!fs.readFileSync(path.join(w.dataDir, 'ses', f)).includes(GKEY));
  } finally { await w.close(); }
});

test('Seminere hazırla: cacheOnly ses döndürmez, diske yazar; ttsHave/Drop/Clear/Info', async () => {
  const w = await world();
  try {
    const t = ['Birinci parça.', 'İkinci parça.', 'Üçüncü parça.'];
    let h = (await w.core.rpc('ttsHave', [t])).value; assert.deepEqual(h, { have: [false, false, false], bytes: 0, ms: 0 });
    const r = await speak(w.core, { text: t[0], cacheOnly: true });
    assert.equal(r.ok, true); assert.equal(r.value.b64, undefined); assert.equal(r.value.cached, false); assert.ok(r.value.bytes > 20000);
    assert.equal(w.mock.reqs('gemini.interactions').length, 1);
    const r2 = await speak(w.core, { text: t[0], cacheOnly: true });
    assert.equal(r2.value.cached, true); assert.equal(w.mock.reqs('gemini.interactions').length, 1, 'zaten hazırsa istek yok');
    await speak(w.core, { text: t[1], cacheOnly: true });
    h = (await w.core.rpc('ttsHave', [t])).value; assert.deepEqual(h.have, [true, true, false]); assert.ok(h.bytes > 40000);
    const info = (await w.core.rpc('ttsCacheInfo', [])).value; assert.equal(info.files, 2); assert.equal(info.bytes, h.bytes);
    assert.equal((await w.core.rpc('ttsCacheDrop', [[t[0], 'hiç olmayan']])).value.removed, 1);
    assert.deepEqual((await w.core.rpc('ttsHave', [t])).value.have, [false, true, false]);
    assert.equal((await w.core.rpc('ttsCacheClear', [])).value.removed, 1);
    assert.equal((await w.core.rpc('ttsCacheInfo', [])).value.files, 0);
    // doğrulama
    for (const bad of [null, 'metin', [1], new Array(601).fill('a')]) { const e = await w.core.rpc('ttsHave', [bad]); assert.equal(e.ok, false); assert.equal(e.error.code, 'bad_request'); }
    assert.equal((await w.core.rpc('ttsCacheDrop', ['x'])).ok, false);
    // boş ve çok uzun metin parça listesinde “hazır değil” sayılır, hata vermez
    assert.deepEqual((await w.core.rpc('ttsHave', [['', 'x'.repeat(3001)]])).value.have, [false, false]);
  } finally { await w.close(); }
});

test('Ses: fresh önbelleği kullanmaz ve yazmaz; disk yazılamazsa çalarken ses yine gelir, hazırlıkta hata verir', async () => {
  const w = await world();
  try {
    await w.core.ai.speak({ text: 'Deneme sesi.', fresh: true }); await w.core.ai.speak({ text: 'Deneme sesi.', fresh: true });
    assert.equal(w.mock.reqs('gemini.interactions').length, 2); assert.equal(w.core.ttsCache.stats().files, 0);
  } finally { await w.close(); }
  const w2 = await world();
  try {
    fs.writeFileSync(path.join(w2.dataDir, 'ses'), 'bu bir dosya, klasör değil');   // önbellek klasörü açılamaz
    const play = await speak(w2.core, { text: 'Çalarken yazılamasa da ses gelir.' });
    assert.equal(play.ok, true); assert.match(play.value.b64, /^UklGR/);
    const prep = await speak(w2.core, { text: 'Hazırlıkta yazılamazsa hata gerekir.', cacheOnly: true });
    assert.equal(prep.ok, false); assert.equal(prep.error.code, 'disk'); assert.match(prep.error.message, /diske kaydedilemedi/);
  } finally { await w2.close(); }
});

test('Ses: hazırlık sırasında sağlayıcı hatası olduğu gibi iletilir ve yarım dosya bırakmaz', async () => {
  const w = await world();
  try {
    w.mock.on('gemini.interactions', (req, res) => send(res, 401, { error: { message: 'API key not valid', status: 'UNAUTHENTICATED' } }));
    const r = await speak(w.core, { text: 'Anahtar geçersiz.', cacheOnly: true });
    assert.equal(r.ok, false); assert.equal(r.error.code, 'auth');
    assert.equal(w.core.ttsCache.stats().files, 0);
    const d = path.join(w.dataDir, 'ses');
    assert.deepEqual(fs.existsSync(d) ? fs.readdirSync(d) : [], [], 'artık dosya yok');
  } finally { await w.close(); }
});

// ---------- sistem kontrolü ----------
const okHandlers = (w) => {
  const m = w.mock;
  m.on('openai.models', (q, s) => send(s, 200, { data: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-transcribe'].map((id) => ({ id })) }));
  m.on('openai.responses', (q, s, e) => {
    const j = e.json || {}, tools = j.tools && j.tools.length;
    const text = tools ? 'Ankara.' : (j.text && j.text.format ? '{"tamam": true}' : 'tamam');
    send(s, 200, { status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: tools ? [{ type: 'url_citation', url: 'https://tr.wikipedia.org', title: 'x' }] : [] }] }] });
  });
  m.on('openai.transcribe', (q, s) => send(s, 200, { text: '' }));
  m.on('oembed', (q, s) => (/jNQXAC9IOwo/.test(q.url) ? send(s, 200, { title: 'Me at the zoo', author_name: 'jawed' }) : send(s, 404, 'nf')));
};
async function runAll(core, prev) {
  const out = {}, p = Object.assign({}, prev);
  for (const c of (await core.rpc('diagList', [])).value) { const r = (await core.rpc('diagRun', [c.id, p])).value; out[c.id] = r; p[c.id] = r.status; }
  return out;
}

test('Sistem kontrolü: her şey yolundayken tüm kontroller geçer; anahtar çıktıda yok', async () => {
  const w = await world({ seed: true }); okHandlers(w); w.core.secrets.set('openai', OKEY); w.core.runtime.port = 47821; w.core.runtime.preferred = true;
  try {
    w.core.settings.patch({ mikrofon: false }); const kapali = (await w.core.rpc('diagRun', ['stt', { keys: 'ok', net: 'ok' }])).value; assert.equal(kapali.status, 'ok'); assert.match(kapali.detail, /Mikrofonla soru kapalı/); assert.equal(w.mock.reqs('openai.transcribe').length, 0, 'mikrofon kapalıyken deneme kaydı da gitmez'); w.core.settings.patch({ mikrofon: true });
    const list = (await w.core.rpc('diagList', [])).value;
    assert.deepEqual(list.map((c) => c.id), ['app', 'disk', 'content', 'keys', 'net', 'text', 'models', 'search', 'stt', 'tts', 'video']);
    const r = await runAll(w.core);
    for (const [id, x] of Object.entries(r)) assert.ok(['ok', 'warn'].includes(x.status), id + ': ' + x.status + ' ' + x.detail);
    assert.deepEqual(Object.values(r).map((x) => x.status), ['ok', 'ok', 'ok', 'warn', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok', 'ok'], JSON.stringify(Object.values(r).map((x) => x.id + ':' + x.status)));
    assert.match(r.keys.detail, /OpenAI/); assert.match(r.keys.hint, /şifrelen/, 'bu testte şifreleme yok → uyarı');
    assert.match(r.content.detail, /29 hazır paket/); assert.match(r.app.detail, /47821/);
    assert.match(r.text.detail, /4 model listelendi/); assert.match(r.models.detail, /gpt-6-luna.*gpt-6\.3-astra/);
    assert.match(r.search.detail, /1 kaynak/); assert.match(r.stt.detail, /sessiz kayıt/); assert.match(r.tts.detail, /Kore, 0\.5 sn/);
    assert.match(r.video.detail, /YouTube’a ulaşılıyor/); assert.match(r.disk.detail, /ses önbelleği 0 dosya/);
    assert.equal(w.core.ttsCache.stats().files, 0, 'deneme sesi önbelleğe yazılmaz');
    const all = JSON.stringify(r); assert.ok(!all.includes(OKEY) && !all.includes(GKEY));
    // yapay zekâ istekleri: hızlı ve güçlü model + arama + metin
    const models = w.mock.reqs('openai.responses').map((q) => q.json.model);
    assert.ok(models.includes('gpt-6-luna') && models.includes('gpt-6.3-astra') && models.includes('gpt-6.2-sol'), models.join());
    assert.ok(w.mock.reqs('openai.responses').some((q) => q.json.tools && q.json.tools[0].type === 'web_search'));
  } finally { await w.close(); }
});

test('Sistem kontrolü: anahtar yoksa sorun bildirir, bağımlı denemeleri yapmaz; Gemini anahtarı yoksa bulut sesi atlanır', async () => {
  const w = await world({ gemini: false }); okHandlers(w);
  try {
    const r = await runAll(w.core);
    assert.equal(r.keys.status, 'fail'); assert.match(r.keys.hint, /Ayarlar/);
    for (const id of ['text', 'models', 'search', 'stt']) { assert.equal(r[id].status, 'skip', id); assert.match(r[id].detail, /Anahtar girilmediği/); }
    assert.equal(r.tts.status, 'skip'); assert.match(r.tts.detail, /anahtarı yok/);
    assert.equal(r.net.status, 'ok'); assert.equal(r.video.status, 'ok');
    assert.equal(w.mock.reqs('openai.responses').length, 0, 'anahtarsız hiçbir yapay zekâ isteği gitmez');
  } finally { await w.close(); }
});

test('Sistem kontrolü: yanlış anahtar, eksik model, kota, arama ve ses hataları anlaşılır Türkçe verir', async () => {
  const w = await world({ seed: true }); okHandlers(w); w.core.secrets.set('openai', OKEY);
  try {
    w.mock.on('openai.models', (q, s) => send(s, 401, { error: { message: 'Incorrect API key provided: sk-test-openai-key-5678', code: 'invalid_api_key' } }));
    w.mock.on('openai.responses', (q, s) => send(s, 401, { error: { message: 'Incorrect API key provided: sk-test-openai-key-5678', code: 'invalid_api_key' } }));
    let r = await runAll(w.core);
    assert.equal(r.text.status, 'fail'); assert.match(r.text.detail + r.text.hint, /anahtar/i); assert.equal(r.models.status, 'fail');
    assert.ok(!JSON.stringify(r).includes(OKEY), 'sağlayıcı anahtarı yansıtsa bile raporda görünmez');
    // eksik model adı → uyarı
    okHandlers(w); w.mock.on('openai.models', (q, s) => send(s, 200, { data: [{ id: 'gpt-6-luna' }, { id: 'gpt-6.2-sol' }] }));
    r = await runAll(w.core);
    assert.equal(r.text.status, 'ok', 'eksik ad artık sorun değil: program uygun modeli kendisi seçer');
    w.mock.on('openai.responses', (q, s, e) => (e.json.model === 'gpt-6.3-astra' ? send(s, 404, { error: { message: 'The model does not exist', code: 'model_not_found' } }) : send(s, 200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: '{"tamam":true}' }] }] })));
    r = await runAll(w.core); assert.equal(r.models.status, 'ok'); assert.match(r.models.detail, /Güçlü: gpt-6\.2-sol \(gpt-6\.3-astra anahtarınızda kullanılamadığı için program bunu seçti\)/);
    // kota
    okHandlers(w); w.mock.on('openai.responses', (q, s) => send(s, 429, { error: { message: 'You exceeded your current quota, please check your plan and billing details.', code: 'insufficient_quota' } }));
    r = await runAll(w.core);
    assert.equal(r.text.status, 'fail'); assert.match(r.text.hint, /bakiye|günlük hak/);
    w.core.settings.patch({ mikrofon: true });
    // arama ve ses tanıma çalışmıyor → yalnızca uyarı (seminer yine yapılır)
    okHandlers(w);
    w.mock.on('openai.responses', (q, s, e) => (e.json.tools ? send(s, 400, { error: { message: 'web_search is not supported' } }) : send(s, 200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: e.json.text ? '{"tamam":true}' : 'tamam' }] }] })));
    w.mock.on('openai.transcribe', (q, s) => send(s, 404, { error: { message: 'model not found' } }));
    w.mock.on('gemini.interactions', (q, s) => send(s, 429, { error: { message: 'rate limit per minute exceeded' } }));
    w.mock.on('oembed', (q, s) => send(s, 500, 'x'));
    r = await runAll(w.core);
    assert.equal(r.search.status, 'warn'); assert.match(r.search.hint, /elle yapıştırabilirsiniz/);
    assert.equal(r.stt.status, 'warn'); assert.match(r.stt.hint, /Ses tanıma modeli/);
    assert.equal(r.tts.status, 'warn'); assert.match(r.tts.hint, /cihaz sesini seçin/);
    assert.equal(r.video.status, 'warn'); assert.match(r.video.detail, /ulaşılamadı/);
    assert.equal(r.text.status, 'ok');
  } finally { await w.close(); }
});

test('Sistem kontrolü: internet yoksa bağımlı denemeler atlanır; kayıt klasörü yazılamıyorsa sorun; kapı uyarısı', async () => {
  const mock = createMock(); await mock.listen(); const url = mock.url; await mock.close();   // kapatılmış sunucu = erişilemeyen sağlayıcı
  const dataDir = tmp();
  const core = createCore({ dataDir, seedDir: null, retryDelays: [1, 1], fetchImpl: (u, o) => (/wikimedia/.test(String(u)) ? Promise.reject(new TypeError('fetch failed')) : fetch(u, o)) });
  core.settings.patch({ baseUrl: { openai: url, gemini: url } }); core.secrets.set('openai', OKEY);
  const r = await runAll(core);
  assert.equal(r.net.status, 'fail'); assert.match(r.net.detail, /ulaşılamadı/); assert.match(r.net.hint, /bağlantınızı/);
  for (const id of ['text', 'models', 'search', 'stt', 'tts', 'video']) assert.equal(r[id].status, 'skip', id);
  assert.match(r.content.detail + r.content.hint, /yok|paket/);
  // kapı uyarısı
  core.runtime.port = 51234; core.runtime.preferred = false;
  const a = (await core.rpc('diagRun', ['app', {}])).value; assert.equal(a.status, 'warn'); assert.match(a.hint, /47821/);
  // klasör yazılamıyor: veri klasörü yerine dosya
  const f = path.join(tmp(), 'dosya'); fs.writeFileSync(f, 'x');
  const { createDiag } = require('../core/diag');
  const dg = createDiag({ dataDir: f, settings: core.settings, secrets: core.secrets, ai: core.ai, store: core.store, ttsCache: core.ttsCache, appInfo: core.api.appInfo });
  const d = await dg.run('disk', {}); assert.equal(d.status, 'fail'); assert.match(d.detail, /yazılamıyor/);
  // bilinmeyen kontrol / geçersiz istek
  assert.equal((await core.rpc('diagRun', ['yok', {}])).error.code, 'bad_request');
  assert.equal((await core.rpc('diagRun', [5, {}])).error.code, 'bad_request');
  assert.equal((await core.rpc('diagRun', ['x'.repeat(30), {}])).error.code, 'bad_request');
});

test('Sistem kontrolü: yalnızca görsel arşivi kapalıysa “internet yok” denmez, diğer denemeler sürer', async () => {
  const w = await world({ seed: true, arsiv: () => Promise.reject(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ETIMEDOUT' }, yedek: 'ERR_TIMED_OUT' })) }); okHandlers(w); w.core.secrets.set('openai', OKEY);
  try { const r = await runAll(w.core); assert.equal(r.net.status, 'warn'); assert.match(r.net.detail, /OpenAI sunucusuna ulaşıldı.*Görsel arşivi sunucusuna ulaşılamadı: ETIMEDOUT \/ ERR_TIMED_OUT/); assert.match(r.net.hint, /İnternet var ama görsel arşivi ve görsel dosyaları/); assert.equal(r.text.status, 'ok'); } finally { await w.close(); }
});

test('Sistem kontrolü yardımcıları: sessiz WAV geçerli, anahtar maskeleme', () => {
  const b = silentWav(1000);
  assert.equal(b.length, 44 + 32000); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.readUInt32LE(24), 16000); assert.ok(b.subarray(44).every((x) => x === 0));
  assert.equal(maskSecrets('hata sk-abcdef123456 ve AIzaSyABCDEFG1234 geçti'), 'hata sk-*** ve AIza*** geçti');
});

// ---------- parça planı (renderer/host-shim.js) ----------
const vm = require('vm');
function loadShim() {
  const ctx = { console, URL, Blob, atob, setTimeout, clearTimeout, Audio: function () {}, CustomEvent: function () {}, document: {} };
  ctx.window = { host: { rpc: async () => ({ ok: true, value: null }), onDbChange() {} }, addEventListener() {}, dispatchEvent() {}, CustomEvent: ctx.CustomEvent };
  vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'renderer', 'host-shim.js'), 'utf8'), ctx);
  // vm içinde üretilen diziler başka bir “realm”e ait; katı karşılaştırma için düz JSON'a çeviriyoruz
  const raw = ctx.window.__hx, J = (x) => JSON.parse(JSON.stringify(x));
  return { pageChunks: (t, m) => J(raw.pageChunks(t, m)), ttsPlan: (u) => J(raw.ttsPlan(u)), slideUtterances: (s) => J(raw.slideUtterances(s)) };
}
const APP = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');

test('Hazırlık planı: parçalama sayfanınkiyle birebir aynı; quiz sonuçları ortak parçaları paylaşır', () => {
  const HX = loadShim();
  const pageChunks = new Function(APP.slice(APP.indexOf('function chunks(t,max)'), APP.indexOf('function txt(id)')) + '; return chunks;')();
  const samples = ['', 'Kısa.', 'Bir. İki! Üç? Dört…', 'a'.repeat(1700), 'kelime '.repeat(400), 'Cümle bir. '.repeat(300), 'Soru mu? "Evet." dedi (belki)? Tamam.'];
  const dir = path.join(__dirname, '..', 'seed', 'packages');
  for (const f of fs.readdirSync(dir)) for (const sl of JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).slides) { samples.push(sl.n || ''); if (sl.e) samples.push('Doğru! ' + sl.e); }
  assert.ok(samples.length > 300);
  for (const t of samples) assert.deepEqual(HX.pageChunks(t, 1500), pageChunks(t, 1500), t.slice(0, 40));
  // sayfanın quiz sonrası okuduğu üç metin hâlâ aynı biçimde (kod değişirse bu test uyarır)
  for (const v of ['"Süre doldu. "', '"Doğru! "', '"Yanlış cevap. "']) assert.ok(APP.includes(v), v);
  assert.ok(APP.includes('tx=vd+s.e'));
  assert.ok(APP.includes('chunks(txt,1500)'), 'sayfa metni 1500 karakterlik parçalara bölüyor');
  // quiz: üç sonuç, ortak açıklama parçaları
  const e = 'Doğru cevap 1920. Sevr, 10 Ağustos 1920’de imzalandı. ' + 'Bu önemli bir tarihtir. '.repeat(30);
  const slides = [{ n: 'Anlatım bir. Anlatım iki.' }, { k: 'quiz', n: 'Birinci soru. Hangi yıl? Birinci seçenek 1918.', e }, { k: 'end', n: 'Teşekkürler.' }];
  const u = HX.slideUtterances(slides);
  assert.equal(u.length, 6); assert.deepEqual(u.slice(2, 5).map((x) => x.split(' ')[0]), ['Doğru!', 'Yanlış', 'Süre']);
  const plan = HX.ttsPlan(u);
  assert.deepEqual(plan.slice(0, 1), ['Anlatım bir. Anlatım iki.']);
  const verdicts = plan.filter((t) => ['Doğru!', 'Yanlış cevap.', 'Süre doldu.'].includes(t));
  assert.equal(verdicts.length, 3, 'her tepki kendi kısa parçası');
  const body = HX.ttsPlan(['Doğru! ' + e]).filter((t) => t !== 'Doğru!');
  assert.deepEqual(HX.ttsPlan(['Yanlış cevap. ' + e]).filter((t) => t !== 'Yanlış cevap.'), body, 'açıklama parçaları üç durumda aynı');
  assert.deepEqual(HX.ttsPlan(['Süre doldu. ' + e]).filter((t) => t !== 'Süre doldu.'), body);
  assert.equal(plan.length, 1 + 3 + body.length + 1 + 1, 'yinelenen parça yok: ' + plan.length);
  assert.ok(plan.every((t) => t.length <= 450), 'parçalar en çok 450 karakter');
  assert.ok(body[0].length <= 280, 'ilk parça kısa (ses çabuk başlar)');
  // kaybolan metin yok
  assert.equal(HX.ttsPlan([e]).join(' ').replace(/\s+/g, ' '), e.replace(/\s+/g, ' ').trim());
  assert.deepEqual(HX.ttsPlan([]), []); assert.deepEqual(HX.ttsPlan(['', '   ']), []); assert.deepEqual(HX.slideUtterances(null), []);
  // tek başına “Doğru!” ve tepki ile başlamayan metinler değişmez
  assert.deepEqual(HX.ttsPlan(['Doğru!']), ['Doğru!']); assert.deepEqual(HX.ttsPlan(['Doğrusu şudur. Evet.']), ['Doğrusu şudur. Evet.']);
});

test('Hazırlık planı: seçili tüm tohum paketleri için ses hacmi makul ve parçalar sınırlar içinde', () => {
  const HX = loadShim(), dir = path.join(__dirname, '..', 'seed', 'packages');
  let maxClips = 0, minClips = 1e9;
  for (const f of fs.readdirSync(dir)) {
    const pk = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), plan = HX.ttsPlan(HX.slideUtterances(pk.slides));
    assert.ok(plan.length > 10 && plan.length < 200, f + ': ' + plan.length);
    assert.ok(plan.every((t) => t.length > 0 && t.length <= 450), f);
    assert.equal(new Set(plan).size, plan.length, f + ' yinelenen parça');
    maxClips = Math.max(maxClips, plan.length); minClips = Math.min(minClips, plan.length);
  }
  assert.ok(maxClips < 200, 'en çok ' + maxClips + ' parça');
});
