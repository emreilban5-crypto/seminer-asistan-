'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { createMock, send, oaText, oaSearch, oaIncomplete, gmText, err, slow, drop } = require('./mockprov');
const { createCore } = require('../core');
const { extractJson, createFetch, agKodu, agMetni, agAyari } = require('../core/ai/util');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seminer-'));
let mock;
test.before(async () => { mock = createMock(); await mock.listen(); });
test.after(async () => { await mock.close(); });

function mk(provider, keyed = true) {
  mock.reset();
  const c = createCore({ dataDir: tmp(), seedDir: null, retryDelays: [5, 5], version: 't' });
  c.settings.patch({ provider, baseUrl: { openai: mock.url, gemini: mock.url } });
  if (keyed) { c.secrets.set('openai', 'sk-test-openai-1234'); c.secrets.set('gemini', 'AIza-test-gemini-1234'); }
  return c;
}
const run = (c, input, opts, id) => c.rpc('aiRun', [{ id, input, opts }]);

test('extractJson: çit, açıklama, sondaki virgül', () => {
  assert.deepEqual(extractJson('{"a":1}').value, { a: 1 });
  assert.deepEqual(extractJson('Tabii:\n```json\n[{"u":"x"},]\n```\nbitti').value, [{ u: 'x' }]);
  assert.deepEqual(extractJson('Önce metin {"a":"}{"} sonra').value, { a: '}{' });
  assert.equal(extractJson('JSON yok').ok, false);
  assert.equal(extractJson('"yalnız dize"').ok, false);
  assert.equal(extractJson('{kırık').ok, false);
});

test('OpenAI: düz metin, katman→model, istek biçimi', async () => {
  const c = mk('openai');
  c.settings.patch({ models: { openai: { quick: 'q-model', default: 'd-model', complex: 'c-model' } } });
  mock.on('openai.responses', oaText('Merhaba'));
  let r = await run(c, 'selam', { tier: 'complex' });
  assert.equal(r.ok, true); assert.equal(r.value.text, 'Merhaba');
  const q = mock.reqs('openai.responses')[0];
  assert.equal(q.headers.authorization, 'Bearer sk-test-openai-1234');
  assert.equal(q.json.model, 'c-model'); assert.equal(q.json.input, 'selam'); assert.equal(q.json.store, false);
  assert.equal(q.json.max_output_tokens, 32000); assert.equal(q.json.tools, undefined); assert.equal(q.json.text, undefined);
  await run(c, 'x', { tier: 'quick' }); assert.equal(mock.reqs('openai.responses')[1].json.model, 'q-model');
  await run(c, 'x', {}); assert.equal(mock.reqs('openai.responses')[2].json.model, 'd-model');
});

test('OpenAI: json kipi ve parse', async () => {
  const c = mk('openai');
  mock.on('openai.responses', oaText('```json\n{"slides":[1,2]}\n```'));
  const r = await run(c, 'JSON ver', { tier: 'default', json: true });
  assert.equal(r.ok, true); assert.deepEqual(r.value.value, { slides: [1, 2] });
  assert.deepEqual(mock.reqs('openai.responses')[0].json.text, { format: { type: 'json_object' } });
});

test('OpenAI: web araması aracı, kaynaklar, JSON kipi yok', async () => {
  const c = mk('openai');
  mock.on('openai.responses', oaSearch('[{"title":"A","url":"https://www.youtube.com/watch?v=aaaaaaaaaaa"}]', [{ url: 'https://example.com/1', title: 'Kaynak' }]));
  const r = await run(c, 'ara', { webSearch: true, parse: true });
  assert.equal(r.ok, true); assert.equal(r.value.value[0].title, 'A'); assert.equal(r.value.sources[0].url, 'https://example.com/1');
  const q = mock.reqs('openai.responses')[0].json;
  assert.deepEqual(q.tools, [{ type: 'web_search' }]); assert.equal(q.text, undefined);
});

test('OpenAI: hata kodları ve yeniden deneme', async () => {
  const c = mk('openai');
  mock.on('openai.responses', err(401, { error: { message: 'Incorrect API key provided', type: 'invalid_request_error', code: 'invalid_api_key' } }));
  let r = await run(c, 'x', {}); assert.equal(r.error.code, 'auth'); assert.equal(mock.reqs('openai.responses').length, 1);
  mock.reset(); mock.on('openai.responses', err(429, { error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'quota'); assert.equal(mock.reqs('openai.responses').length, 1);
  mock.reset(); mock.on('openai.responses', err(429, { error: { message: 'Rate limit reached for requests per minute', type: 'requests', code: 'rate_limit_exceeded' } }, { 'retry-after': '0' }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'rate_limited'); assert.equal(mock.reqs('openai.responses').length, 5, 'ilk model üç kez, yedekler birer kez'); c.ai.resetModels();
  mock.reset(); mock.on('openai.responses', err(404, { error: { message: 'The model `zzz` does not exist or you do not have access to it.', code: 'model_not_found' } }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'model_not_found'); assert.equal(mock.reqs('openai.responses').length, 3, 'her uygun model bir kez denenir'); assert.match(r.error.message, /denenen: gpt-6\.2-sol, gpt-6-luna, gpt-6\.3-astra/); c.ai.resetModels();
  mock.reset(); mock.on('openai.responses', err(500, { error: { message: 'oops' } }), err(500, { error: { message: 'oops' } }), oaText('sonunda'));
  r = await run(c, 'x', {}); assert.equal(r.ok, true); assert.equal(r.value.text, 'sonunda'); assert.equal(mock.reqs('openai.responses').length, 3);
  mock.reset(); mock.on('openai.responses', err(500, 'not json at all'));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'provider_error');
  mock.reset(); mock.on('openai.responses', drop());
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'network');
  const c2 = mk('openai', false);
  r = await run(c2, 'x', {}); assert.equal(r.error.code, 'no_key');
});

test('OpenAI: kesilen yanıt iki katı token ile yeniden istenir', async () => {
  const c = mk('openai');
  mock.on('openai.responses', oaIncomplete('{"a":'), oaText('{"a":1}'));
  const r = await run(c, 'x', { tier: 'default', json: true });
  assert.equal(r.ok, true); assert.deepEqual(r.value.value, { a: 1 });
  const rs = mock.reqs('openai.responses');
  assert.equal(rs[0].json.max_output_tokens, 12000); assert.equal(rs[1].json.max_output_tokens, 24000);
});

test('JSON bozuksa bir kez onarım istemi, yine bozuksa invalid_json', async () => {
  const c = mk('openai');
  mock.on('openai.responses', oaText('Tabii, şöyle: yok'), oaText('{"ok":true}'));
  let r = await run(c, 'ver', { json: true });
  assert.equal(r.ok, true); assert.deepEqual(r.value.value, { ok: true });
  assert.match(mock.reqs('openai.responses')[1].json.input, /Yalnızca geçerli JSON döndür/);
  mock.reset(); mock.on('openai.responses', oaText('hâlâ düz yazı'));
  r = await run(c, 'ver', { json: true }); assert.equal(r.error.code, 'invalid_json');
  assert.deepEqual(mock.reqs('openai.responses').map((x) => x.json.model), ['gpt-6.2-sol', 'gpt-6.2-sol', 'gpt-6-luna', 'gpt-6-luna'], 'bir başka modelle de denenir, sonra bırakılır');
});

test('JSON kipi reddedilirse JSON kipsiz yeniden dener', async () => {
  const c = mk('openai');
  mock.on('openai.responses', err(400, { error: { message: "Unsupported parameter: 'text.format'.", type: 'invalid_request_error' } }), oaText('{"x":1}'));
  const r = await run(c, 'ver', { json: true });
  assert.equal(r.ok, true); assert.deepEqual(r.value.value, { x: 1 });
  assert.equal(mock.reqs('openai.responses')[1].json.text, undefined);
});

test('Boş yanıt bir kez yeniden denenir; reddetme blocked olur', async () => {
  const c = mk('openai');
  mock.on('openai.responses', (q, s) => send(s, 200, { status: 'completed', output: [] }), oaText('dolu'));
  let r = await run(c, 'x', {}); assert.equal(r.value.text, 'dolu');
  mock.reset(); mock.on('openai.responses', (q, s) => send(s, 200, { status: 'completed', output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'Yardımcı olamam' }] }] }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'blocked');
});

test('İptal: çalışan istek durdurulur', async () => {
  const c = mk('openai');
  mock.on('openai.responses', slow(2000, oaText('geç')));
  const p = run(c, 'x', {}, 'job1');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal((await c.rpc('aiCancel', ['job1'])).value, true);
  const r = await p; assert.equal(r.error.code, 'cancelled');
});

test('Zaman aşımı', async () => {
  const c = mk('openai');
  c.ai.run; // ayarlar doğrulaması 10 sn alt sınırı koyar; doğrudan motorla dene
  const { createAI } = require('../core/ai');
  const ai = createAI({ fetchImpl: fetch, retryDelays: [], getSettings: () => ({ ...c.settings.get(), timeoutMs: 150 }), getKey: () => 'k' });
  mock.on('openai.responses', slow(1500, oaText('geç')));
  await assert.rejects(ai.run({ input: 'x', opts: {} }), (e) => e.code === 'timeout');
});

test('Gemini: istek biçimi, JSON, arama, kaynaklar', async () => {
  const c = mk('gemini');
  c.settings.patch({ models: { gemini: { quick: 'g-q', default: 'g-d', complex: 'g-c' } } });
  mock.on('gemini.generate', gmText('{"a":1}'));
  let r = await run(c, [{ role: 'user', content: 'ilk' }, { role: 'assistant', content: 'cevap' }, { role: 'user', content: 'son' }], { tier: 'complex', json: true });
  assert.equal(r.ok, true); assert.deepEqual(r.value.value, { a: 1 });
  let q = mock.reqs('gemini.generate')[0];
  assert.equal(q.url, '/v1beta/models/g-c:generateContent'); assert.equal(q.headers['x-goog-api-key'], 'AIza-test-gemini-1234');
  assert.deepEqual(q.json.contents.map((x) => x.role), ['user', 'model', 'user']);
  assert.equal(q.json.generationConfig.responseMimeType, 'application/json'); assert.equal(q.json.generationConfig.maxOutputTokens, 32000);
  mock.reset();
  mock.on('gemini.generate', (req, res) => send(res, 200, { candidates: [{ content: { parts: [{ text: '[{"url":"u"}]' }] }, finishReason: 'STOP', groundingMetadata: { groundingChunks: [{ web: { uri: 'https://vertexaisearch.cloud.google.com/x', title: 'a.com' } }] } }] }));
  r = await run(c, 'ara', { webSearch: true, parse: true });
  assert.equal(r.ok, true); assert.equal(r.value.sources[0].title, 'a.com');
  q = mock.reqs('gemini.generate')[0].json;
  assert.deepEqual(q.tools, [{ google_search: {} }]); assert.equal(q.generationConfig.responseMimeType, undefined);
});

test('Gemini: düşünce parçaları atlanır, MAX_TOKENS, engel, hatalar', async () => {
  const c = mk('gemini');
  mock.on('gemini.generate', (q, s) => send(s, 200, { candidates: [{ content: { parts: [{ text: 'iç düşünce', thought: true }, { text: 'cevap' }] }, finishReason: 'STOP' }] }));
  let r = await run(c, 'x', {}); assert.equal(r.value.text, 'cevap');
  mock.reset(); mock.on('gemini.generate', (q, s) => send(s, 200, { candidates: [{ content: { parts: [{ text: '{"a"' }] }, finishReason: 'MAX_TOKENS' }] }), gmText('{"a":2}'));
  r = await run(c, 'x', { json: true }); assert.deepEqual(r.value.value, { a: 2 });
  assert.equal(mock.reqs('gemini.generate')[1].json.generationConfig.maxOutputTokens, 24000);
  mock.reset(); mock.on('gemini.generate', (q, s) => send(s, 200, { promptFeedback: { blockReason: 'SAFETY' } }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'blocked');
  mock.reset(); mock.on('gemini.generate', err(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'auth');
  mock.reset(); mock.on('gemini.generate', err(429, { error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED' } }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'quota');
  mock.reset(); mock.on('gemini.generate', err(404, { error: { code: 404, message: 'models/zzz is not found for API version v1beta', status: 'NOT_FOUND' } }));
  r = await run(c, 'x', {}); assert.equal(r.error.code, 'model_not_found');
});

test('Bağlantı denemesi: model listesi + küçük üretim, eksik model uyarısı', async () => {
  let c = mk('openai');
  mock.on('openai.models', (q, s) => send(s, 200, { data: [{ id: 'gpt-6.2-sol' }, { id: 'gpt-6-luna' }] }));
  mock.on('openai.responses', oaText('tamam'));
  let r = await c.rpc('aiTest', []);
  assert.equal(r.ok, true); assert.equal(r.value.ok, true); assert.deepEqual(r.value.missing, ['gpt-6.3-astra']); assert.match(r.value.message, /gpt-6\.3-astra/);
  assert.equal(mock.reqs('openai.models')[0].headers.authorization, 'Bearer sk-test-openai-1234');
  c = mk('gemini');
  mock.on('gemini.models', (q, s) => send(s, 200, { models: [{ name: 'models/gemini-3.8-flash', supportedGenerationMethods: ['generateContent'] }, { name: 'models/embed-x', supportedGenerationMethods: ['embedContent'] }] }));
  mock.on('gemini.generate', gmText('tamam'));
  r = await c.rpc('aiTest', []); assert.equal(r.value.ok, true); assert.deepEqual(r.value.models, ['gemini-3.8-flash']);
  mock.reset(); mock.on('openai.models', err(401, { error: { message: 'bad key', code: 'invalid_api_key' } }));
  c = mk('openai'); mock.on('openai.models', err(401, { error: { message: 'bad key', code: 'invalid_api_key' } }));
  r = await c.rpc('aiTest', []); assert.equal(r.value.ok, false); assert.equal(r.value.code, 'auth');
});

test('Mikrofonla soru: açık gelir; kapatılınca ya da yapay zekâya soru kapalıyken ses kaydı hiçbir sağlayıcıya gönderilmez', async () => {
  for (const pr of ['openai', 'gemini']) {
    const c = mk(pr), kac = () => mock.reqs('openai.transcribe').length + mock.reqs('gemini.generate').length; mock.on('openai.transcribe', (q, s) => send(s, 200, { text: 'merhaba' })); mock.on('gemini.generate', gmText('merhaba'));
    const sor = () => c.rpc('sttTranscribe', [{ audio: new Uint8Array([1, 2, 3, 4]), mime: 'audio/wav' }]), n0 = kac();
    assert.equal(c.settings.get().mikrofon, true); assert.equal(c.settings.get().soruAI, true); await c.rpc('settingsSet', [{ mikrofon: false }]); let r = await sor(); assert.equal(r.ok, false); assert.equal(r.error.code, 'mic_off'); assert.match(r.error.message, /gönderilmedi/); assert.equal(kac(), n0, 'hiçbir istek çıkmadı');
    r = await c.rpc('settingsSet', [{ mikrofon: 'evet' }]); assert.equal(r.ok, false); r = await sor(); assert.equal(r.error.code, 'mic_off');
    await c.rpc('settingsSet', [{ mikrofon: true }]); r = await sor(); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(kac(), n0 + 1);
    await c.rpc('settingsSet', [{ soruAI: false }]); r = await sor(); assert.equal(r.error.code, 'mic_off'); await c.rpc('settingsSet', [{ soruAI: true, mikrofon: false }]); r = await sor(); assert.equal(r.error.code, 'mic_off'); assert.equal(kac(), n0 + 1);
  }
});

test('Ses: OpenAI çok parçalı form; Gemini yedek yol', async () => {
  let c = mk('openai'); c.settings.patch({ mikrofon: true });
  mock.on('openai.transcribe', (req, res) => send(res, 200, { text: ' Merhaba dünya ', languages: [{ code: 'tr' }] }));
  let r = await c.rpc('sttTranscribe', [{ audio: new Uint8Array([1, 2, 3, 4]), mime: 'audio/webm;codecs=opus' }]);
  assert.equal(r.ok, true); assert.equal(r.value.text, 'Merhaba dünya');
  const q = mock.reqs('openai.transcribe')[0]; const body = q.raw.toString('latin1');
  assert.match(q.headers['content-type'], /^multipart\/form-data; boundary=/);
  assert.match(body, /name="model"\r\n\r\ngpt-transcribe/); assert.match(body, /name="languages\[\]"\r\n\r\ntr/); assert.match(body, /name="file"; filename="ses\.webm"/);
  assert.equal(q.headers.authorization, 'Bearer sk-test-openai-1234');
  c = mk('gemini'); c.settings.patch({ mikrofon: true });
  mock.on('gemini.generate', err(400, { error: { code: 400, message: 'audioTranscriptionConfig not supported', status: 'INVALID_ARGUMENT' } }), gmText('selam gençler'));
  r = await c.rpc('sttTranscribe', [{ audio: new Uint8Array([9, 9, 9]), mime: 'audio/webm' }]);
  assert.equal(r.ok, true); assert.equal(r.value.text, 'selam gençler');
  const g = mock.reqs('gemini.generate');
  assert.equal(g[0].url, '/v1beta/models/gemini-3.5-transcribe:generateContent');
  assert.deepEqual(g[0].json.generationConfig.audioTranscriptionConfig, { languageCodes: ['tr-TR'] });
  assert.equal(g[0].json.contents[0].parts[0].inlineData.data, Buffer.from([9, 9, 9]).toString('base64'));
  assert.equal(g[1].url, '/v1beta/models/gemini-3.8-flash:generateContent'); assert.match(g[1].json.contents[0].parts[0].text, /Türkçe konuşmayı/);
  mock.reset(); mock.on('openai.transcribe', (q2, s) => send(s, 200, { text: '' }));
  c = mk('openai'); c.settings.patch({ mikrofon: true }); mock.on('openai.transcribe', (q2, s) => send(s, 200, { text: '' }));
  r = await c.rpc('sttTranscribe', [{ audio: new Uint8Array([1]), mime: 'audio/webm' }]); assert.equal(r.error.code, 'empty');
});

// ---------- bulut sesi (konuşma sentezi) ----------
function wavB64(samples, rate) {
  const n = samples * 2, b = Buffer.alloc(44 + n);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  for (let i = 0; i < samples; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), 44 + i * 2);
  return b.toString('base64');
}
const pcmB64 = (samples) => { const b = Buffer.alloc(samples * 2); for (let i = 0; i < samples; i++) b.writeInt16LE(Math.round(8000 * Math.sin(i / 10)), i * 2); return b.toString('base64'); };
const inter = (data, extra) => (req, res) => send(res, 200, { id: 'i1', status: 'completed', steps: [{ type: 'user_input', content: [{ type: 'text', text: 'x' }] }, { type: 'model_output', content: [{ type: 'audio', data, ...(extra || {}) }] }] });
const speak = (c, p) => c.rpc('ttsSpeak', [p]);

test('bulut sesi: Interactions isteği belgelenen biçimde gider, WAV olduğu gibi döner', async () => {
  const c = mk('gemini');
  const w = wavB64(2400, 24000);
  mock.on('gemini.interactions', inter(w));
  const r = await speak(c, { text: 'Merhaba   gençler.\n Bugün Sevr’i konuşacağız.', voice: 'Charon' });
  assert.equal(r.ok, true); assert.equal(r.value.mime, 'audio/wav'); assert.equal(r.value.b64, w);
  const q = mock.reqs('gemini.interactions')[0];
  assert.equal(q.headers['x-goog-api-key'], 'AIza-test-gemini-1234');
  assert.equal(q.json.model, 'gemini-3.8-flash-tts');
  assert.equal(q.json.input[0].type, 'user_input');
  assert.equal(q.json.input[0].content[0].text, 'Merhaba gençler. Bugün Sevr’i konuşacağız.', 'boşluklar düzeltilir, metin değişmez');
  assert.equal(q.json.input[0].content[0].annotations[0].type, 'speech_metadata'); assert.match(q.json.input[0].content[0].annotations[0].style, /teacher/);
  assert.deepEqual(q.json.response_format, { type: 'audio' });
  assert.deepEqual(q.json.generation_config.speech_config, [{ voice: 'Charon' }]);
});

test('bulut sesi: etkin sağlayıcı OpenAI olsa da Gemini anahtarıyla çalışır; OpenAI’a istek gitmez', async () => {
  const c = mk('openai');
  mock.on('gemini.interactions', inter(wavB64(1200, 24000)));
  const r = await speak(c, { text: 'Deneme.' });
  assert.equal(r.ok, true);
  assert.equal(mock.reqs('openai.responses').length, 0);
  assert.deepEqual(mock.reqs('gemini.interactions')[0].json.generation_config.speech_config, [{ voice: 'Kore' }], 'ayardaki varsayılan ses');
  c.settings.patch({ voice: { name: 'Puck' } }); await speak(c, { text: 'Bir daha.' });
  assert.deepEqual(mock.reqs('gemini.interactions')[1].json.generation_config.speech_config, [{ voice: 'Puck' }]);
  await speak(c, { text: 'Bilinmeyen ses.', voice: 'YokBoyleSes' });
  assert.deepEqual(mock.reqs('gemini.interactions')[2].json.generation_config.speech_config, [{ voice: 'Puck' }], 'geçersiz ses adı ayardakine döner');
});

test('bulut sesi: ham PCM yanıtına WAV başlığı eklenir (örnekleme hızı yanıttan okunur)', async () => {
  const c = mk('gemini');
  mock.on('gemini.interactions', inter(pcmB64(4800), { mime_type: 'audio/l16;codec=pcm;rate=16000' }));
  const r = await speak(c, { text: 'Ham PCM.' });
  const b = Buffer.from(r.value.b64, 'base64');
  assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.toString('latin1', 8, 12), 'WAVE');
  assert.equal(b.readUInt32LE(24), 16000); assert.equal(b.readUInt16LE(22), 1); assert.equal(b.readUInt16LE(34), 16);
  assert.equal(b.readUInt32LE(40), 4800 * 2); assert.equal(b.length, 44 + 9600);
  mock.on('gemini.interactions', inter(pcmB64(4800)));
  assert.equal(Buffer.from((await speak(c, { text: 'Hız yok.' })).value.b64, 'base64').readUInt32LE(24), 24000, 'varsayılan 24 kHz');
});

test('bulut sesi: Interactions yolu yoksa (404) generateContent yedeği denenir', async () => {
  const c = mk('gemini');
  mock.on('gemini.interactions', err(404, { error: { code: 404, message: 'Not Found', status: 'NOT_FOUND' } }));
  mock.on('gemini.generate', (req, res) => send(res, 200, { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcmB64(2400) } }] }, finishReason: 'STOP' }] }));
  const r = await speak(c, { text: 'Yedek yol.', voice: 'Kore' });
  assert.equal(r.ok, true); assert.equal(Buffer.from(r.value.b64, 'base64').toString('latin1', 0, 4), 'RIFF');
  const g = mock.reqs('gemini.generate')[0];
  assert.equal(g.url, '/v1beta/models/gemini-3.8-flash-tts:generateContent');
  assert.deepEqual(g.json.generationConfig.responseModalities, ['AUDIO']);
  assert.equal(g.json.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName, 'Kore');
  assert.match(g.json.contents[0].parts[0].text, /Yedek yol\.$/);
  mock.reset(); mock.on('gemini.interactions', err(404, { error: { code: 404, message: 'x', status: 'NOT_FOUND' } })); mock.on('gemini.generate', err(404, { error: { code: 404, message: 'models/zzz is not found', status: 'NOT_FOUND' } }));
  const r2 = await speak(c, { text: 'İkisi de yok.' });
  assert.equal(r2.ok, false); assert.equal(r2.error.code, 'model_not_found'); assert.match(r2.error.message, /kullanılabilir bir model bulunamadı/);
});

test('bulut sesi: anahtar yok, boş ya da çok uzun metin, kota ve geçici hata', async () => {
  let c = mk('gemini', false);
  let r = await speak(c, { text: 'Merhaba' });
  assert.equal(r.error.code, 'no_key'); assert.match(r.error.message, /Bulut sesi için Google \(Gemini\) anahtarı gerekir/);
  c = mk('openai'); c.secrets.clear('gemini');
  assert.equal((await speak(c, { text: 'Merhaba' })).error.code, 'no_key', 'OpenAI anahtarı bulut sesi için yetmez');
  c = mk('gemini');
  assert.equal((await speak(c, { text: '   ' })).error.code, 'bad_request');
  assert.equal((await speak(c, { text: 'a'.repeat(3001) })).error.code, 'bad_request');
  assert.equal((await c.rpc('ttsSpeak', [{ text: 42 }])).error.code, 'bad_request');
  assert.equal((await c.rpc('ttsSpeak', [])).error.code, 'bad_request');
  assert.equal(mock.reqs('gemini.interactions').length, 0, 'geçersiz isteklerde sağlayıcıya gidilmez');
  mock.on('gemini.interactions', err(429, { error: { code: 429, message: 'Resource has been exhausted (e.g. check quota).', status: 'RESOURCE_EXHAUSTED' } }));
  r = await speak(c, { text: 'Kota' }); assert.equal(r.error.code, 'quota'); assert.deepEqual(mock.reqs('gemini.interactions').map((x) => x.json.model), ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview'], 'kotası dolan model bir kez denenir, sıradakine geçilir'); assert.match(r.error.message, /10\.00-11\.00/); c.ai.resetModels();
  mock.reset(); mock.on('gemini.interactions', err(500, { error: { message: 'Internal' } }), inter(wavB64(1200, 24000)));
  r = await speak(c, { text: 'Geçici' }); assert.equal(r.ok, true); assert.equal(mock.reqs('gemini.interactions').length, 2);
  mock.reset(); mock.on('gemini.interactions', (req, res) => send(res, 200, { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ses yok' }] }] }));
  r = await speak(c, { text: 'Boş yanıt' }); assert.equal(r.error.code, 'empty');
  mock.reset(); mock.on('gemini.interactions', inter('QUJD')); // 3 bayt: ses değil
  assert.equal((await speak(c, { text: 'Bozuk ses' })).error.code, 'empty');
});

test('bulut sesi ayarları: ses ve model adı doğrulanır, arayüze ses listesi verilir', async () => {
  const c = mk('gemini');
  const g = (await c.rpc('settingsGet', [])).value;
  assert.equal(g.providers.gemini.tts.voices.length, 30); assert.equal(g.providers.gemini.tts.model, 'gemini-3.8-flash-tts'); assert.equal(g.providers.openai.tts, undefined);
  assert.deepEqual(g.settings.voice, { name: 'Kore', engine: 'gemini', local: 'F1' }); assert.deepEqual(g.settings.tts, { gemini: 'gemini-3.8-flash-tts' });
  assert.equal((await c.rpc('settingsSet', [{ voice: { name: 'Sulafat' }, tts: { gemini: 'gemini-3.8-flash-lite-tts' } }])).ok, true);
  for (const bad of [{ voice: { name: 'robot' } }, { voice: { name: 'Kore; DROP' } }, { tts: { gemini: 'ad ile boşluk' } }, { tts: { gemini: '' } }, { referer: 'http://insecure.example/' }, { referer: 'https://user:pw@x.example/' }, { referer: 'javascript:alert(1)' }]) assert.equal((await c.rpc('settingsSet', [bad])).ok, false, JSON.stringify(bad));
  assert.equal((await c.rpc('settingsSet', [{ referer: 'https://seminer.example.org/oynat' }])).ok, true);
  assert.equal((await c.rpc('settingsSet', [{ referer: '' }])).ok, true);
  const d = (await c.rpc('settingsGet', [])).value.settings;
  assert.equal(d.voice.name, 'Sulafat'); assert.equal(d.tts.gemini, 'gemini-3.8-flash-lite-tts'); assert.equal(d.referer, '');
  mock.on('gemini.interactions', inter(wavB64(1200, 24000))); await speak(c, { text: 'Model adı' });
  assert.equal(mock.reqs('gemini.interactions')[0].json.model, 'gemini-3.8-flash-lite-tts');
});

test('gerçek denemede çıkan sorunlar: takılan bağlantı denemesi, arama kotası, dakikalık sınır', async () => {
  const { createAI } = require('../core/ai');
  const { classifyHttp } = require('../core/ai/util');
  const mk = (gen) => createAI({ getSettings: () => ({ provider: 'gemini', timeoutMs: 300000 }), getKey: () => 'k', retryDelays: [5, 5],
    fetchImpl: async (u, init) => /models\?/.test(u) ? new Response('{"models":[]}') : gen(init) });
  const hang = (init) => new Promise((_, rej) => init.signal.addEventListener('abort', () => rej(new Error('abort'))));
  const t0 = Date.now(), r = await mk(hang).test({ timeoutMs: 80 });
  assert.equal(r.ok, false); assert.equal(r.code, 'timeout'); assert.match(r.message, /yanıt vermedi/); assert.ok(Date.now() - t0 < 3000);
  // sürekli 5xx + yeniden deneme de toplam süreyi aşamaz
  const slow = createAI({ getSettings: () => ({ provider: 'gemini' }), getKey: () => 'k', retryDelays: [60000, 60000],
    fetchImpl: async (u) => /models\?/.test(u) ? new Response('{"models":[]}') : new Response('{}', { status: 503 }) });
  assert.equal((await slow.test({ timeoutMs: 80 })).code, 'timeout');
  const q = { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } };
  const ai = mk(() => new Response(JSON.stringify(q), { status: 429 }));
  await assert.rejects(ai.run({ input: 'x', opts: { webSearch: true } }), (e) => e.code === 'quota' && /Ücretsiz anahtarlarda/.test(e.message));
  await assert.rejects(ai.run({ input: 'x', opts: {} }), (e) => e.code === 'quota' && !/web araması/.test(e.message));
  const d = (id) => ({ error: { ...q.error, details: [{ violations: [{ quotaId: id }] }, { retryDelay: '21s' }] } });
  const m = classifyHttp('gemini', 429, d('GenerateRequestsPerMinutePerProjectPerModel-FreeTier'));
  assert.equal(m.code, 'rate_limited'); assert.equal(m.retryAfterMs, 21000);
  assert.equal(classifyHttp('gemini', 429, d('GenerateRequestsPerDayPerProjectPerModel-FreeTier')).code, 'quota');
});

test('kaynak anılmaz: “metne göre / yazara göre” temizlenir, kalan kaynak cümleleri denetime takılır; hazır konularda yok', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'app.js'), 'utf8');
  const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b));
  const { clean1, ATTRX, YASAK } = new Function(cut('var ATTR=', 'function tidy(d)') + ';return {clean1,ATTRX,YASAK}')();
  for (const x of ['Şimdi quiz zamanı!', 'Ayrıntısını hocanıza sorun.', 'Bunu hocamıza danışalım.', 'Gerisini salondaki hocanız anlatır.', 'Ben bir yapay zekâ olarak konuşuyorum.', 'Bunu bu seminerde ele almıyoruz.']) assert.ok(YASAK.test(x), x);
  for (const x of ['Hoca Ahmet Yesevi bu sorunu çözdü.', 'Nasrettin Hoca’ya sormuşlar.', 'Bugün yapay zekâ çağındayız.', 'Hocası ona danıştı.', 'Bu seminerde Sevr’i konuştuk.']) assert.ok(!YASAK.test(x), x);
  for (const [a, b] of [
    ['Metne göre Türkler Asya’dan geldi.', 'Türkler Asya’dan geldi.'], ['Metne göre insanlar 16. yüzyılda geldi.', 'İnsanlar 16. yüzyılda geldi.'],
    ['Savaş bitti. Yazara göre ilk adım buydu.', 'Savaş bitti. İlk adım buydu.'], ['Bu düzen, metne göre, uzun sürdü.', 'Bu düzen, uzun sürdü.'],
    ['Doğru cevap: Oğuz Han. Metindeki bilgiye göre o kurdu.', 'Doğru cevap: Oğuz Han. O kurdu.'], ['Rivayete göre 1071. yılda oldu.', 'Rivayete göre 1071. yılda oldu.'],
    ['Bugün destanları metinde anlatıldığı şekliyle dinledik.', 'Bugün destanları dinledik.']]) assert.equal(clean1(a), b);
  for (const x of ['Metin, bunun önemli olduğunu söyler.', 'Yazar bu görüşü savunuyor.', 'Metinde şöyle geçer: gel.', 'Makalenin yazarı bunu anlatır.', 'PDF’te devamı var.']) assert.ok(ATTRX.test(x), x);
  for (const x of ['Yusuf Akçura bunu savundu.', 'Kâşgarlı Mahmud bunu yazar.', 'Kitabın yazarı kimdir?', 'Bir görüşe göre Hunlar Türktü.', 'Çin kaynakları onları anar.']) assert.ok(!ATTRX.test(x), x);
  const rs = fs.readFileSync(path.join(__dirname, '..', 'renderer', 'host-rapor.js'), 'utf8'), RP = new Function('return ' + /var RP = (\{[^]*?\n  \});/.exec(rs)[1])();
  for (const [k, v] of Object.entries(RP)) { assert.ok(!ATTRX.test(v) && !YASAK.test(v) && v.length <= 230 && /düzenlendi\. .+ (?:anlatıldı|duruldu)\.$/.test(v), k + ': ' + v); assert.ok(['sevr', 'anadolu'].includes(k) || fs.existsSync(path.join(__dirname, '..', 'seed', 'packages', k + '.json')), k); }
  const dir = path.join(__dirname, '..', 'seed', 'packages');
  for (const f of fs.readdirSync(dir)) JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).slides.forEach((s, i) => {
    for (const v of [s.t, s.n, s.q, s.e, ...(s.b || []), ...(s.o || [])]) if (v) { assert.ok(!ATTRX.test(v) && !YASAK.test(v), f + ' ' + i + ': ' + v); assert.equal(clean1(v), v); }
  });
});

test('hazır soru-cevap: 31 konunun hepsinde 12 soru var, kurallara uyar, bilgi sorusunu yinelemez; bozuk öğe elenir', () => {
  const R = path.join(__dirname, '..', 'renderer'), src = fs.readFileSync(path.join(R, 'app.js'), 'utf8'), html = fs.readFileSync(path.join(R, 'index.html'), 'utf8'), metin = JSON.parse(fs.readFileSync(path.join(R, 'seminer-pdf.json'), 'utf8'));
  const cut = (a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, a); return src.slice(i, j); }, satir = (re) => src.split('\n').filter((x) => re.test(x)).join('\n');
  const kod = [cut('function fold(', 'function uniqSlug('), satir(/TN=\[|TO=\[|UN=\[|UO=\[/), cut('function numWord(', 'function fixE('), cut('var ATTR=', 'function tidy(d)'), satir(/^(var .*SW=|function nz\(|function stems\()/), cut('function scSec(', 'async function scUret(')].join('\n');
  const { scSec, alnum } = new Function(kod + ';return {scSec,alnum}')(), L = JSON.parse(/id="scb">([^]*?)<\/script>/.exec(html)[1]), Q = { anadolu: JSON.parse(/id="ana">([^]*?)<\/script>/.exec(html)[1]), sevr: new Function('return ' + /SEVR=(\[[^]*?\n\]);/.exec(src)[1])() };
  const dir = path.join(__dirname, '..', 'seed', 'packages'); for (const f of fs.readdirSync(dir)) { const p = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); L[f.slice(0, -5)] = p.sc; Q[f.slice(0, -5)] = p.slides; }
  assert.equal(Object.keys(L).length, 31); const hep = new Set();
  for (const id of Object.keys(L)) {
    const qz = Q[id].filter((s) => s.k === 'quiz'); assert.equal(L[id].length, 12, id); assert.deepEqual(scSec(L[id], metin[id], qz), L[id], id);
    for (const x of L[id]) { assert.ok(!hep.has(id + alnum(x.s))); hep.add(id + alnum(x.s)); assert.ok(!qz.some((q) => alnum(q.q) === alnum(x.s)), x.s); }
    const v = Q[id].find((s) => s.k === 'video'); assert.ok(!v || !/düğme/.test(v.n), id);  // video bitince kendiliğinden ilerler
  }
  const iyi = { s: 'Kızılelma neden önemli?', c: 'Milletimizin ortak ülküsünü anlattığı için önemlidir ve bizi birleştirir.' };
  const kotu = [{ s: 'Soru işareti yok', c: iyi.c }, { s: 'Kaç yıl sürdü acaba?', c: 'Tam 98765 yıl sürdü ve sonunda bütün millet bir araya geldi.' }, { s: 'Kim anlatıyor bunu?', c: 'Yazar bunu böyle anlatır, metinde uzun uzun geçer bu konu.' }, { s: 'Ayrıntısı nerede?', c: 'Bunun ayrıntısını hocanıza sorun, size en doğrusunu söyler.' }, { s: 'Kısa mı bu?', c: 'Evet.' }, { s: 'Parantez olur mu?', c: 'Olmaz çünkü sesli okunacak (parantez okunmaz) ve kulağa kötü gelir.' }, null, { s: 5, c: 6 }, iyi];
  assert.deepEqual(scSec([iyi, ...kotu], 'Kızılelma ülküsü', []), [iyi]); assert.deepEqual(scSec([iyi], 'x', [{ q: 'Kızılelma neden önemlidir?' }]), []);
});

// ---------- çalışan modeli kendisi bulma ----------
const gmodel = (q) => decodeURIComponent(/models\/([^:]+):/.exec(q.url)[1]);
const LISTE = ['gemini-4-argon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash-tts', 'gemini-4-live', 'gemini-9-flash', 'gemma-4-31b-it'];
const N404 = { error: { code: 404, message: 'models/x is not found for API version v1beta', status: 'NOT_FOUND' } }, LIM0 = { error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details. Quota exceeded for metric: generate_content_free_tier_requests, limit: 0', status: 'RESOURCE_EXHAUSTED' } };
const DOLU = { error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details.', status: 'RESOURCE_EXHAUSTED', details: [{ violations: [{ quotaId: 'GenerateRequestsPerDayPerProjectPerModel-FreeTier' }] }] } };
// açık: çalışan modeller; kapali: {model: [durum, gövde]}
function google(acik, kapali) {
  mock.on('gemini.models', (q, s) => send(s, 200, { models: LISTE.map((n) => ({ name: 'models/' + n, supportedGenerationMethods: ['generateContent'] })) }));
  mock.on('gemini.generate', (q, s, e) => { const m = gmodel(e), k = kapali && kapali[m]; if (k) return send(s, k[0], k[1]); return acik.includes(m) ? gmText('{"tamam":true}')(q, s) : send(s, 404, N404); });
}
const denenen = () => mock.reqs('gemini.generate').map(gmodel);

test('Ücretsiz anahtar: listede görünen ama kapalı olan güçlü model yerine çalışan seçilir, hatırlanır, yeniden açılışta da denenmez', async () => {
  const c = mk('gemini'); google(['gemini-4-hydrogen', 'gemini-3.5-flash-lite']);
  let r = await run(c, 'x', { tier: 'complex', json: true }); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(r.value.model, 'gemini-4-hydrogen');
  assert.deepEqual(denenen(), ['gemini-4-argon', 'gemini-4-hydrogen']);
  mock.state.reqs.length = 0; r = await run(c, 'x', { tier: 'complex', json: true }); assert.deepEqual(denenen(), ['gemini-4-hydrogen'], 'kapalı model yeniden denenmez'); assert.equal(mock.reqs('gemini.models').length, 0);
  assert.deepEqual((await c.rpc('modelState', [])).value.complex, { want: 'gemini-4-argon', use: 'gemini-4-hydrogen', why: 'model_not_found' });
  const c2 = createCore({ dataDir: c.api.appInfo().dataDir, seedDir: null, retryDelays: [5, 5], version: 't' }); c2.secrets.set('gemini', 'AIza-test-gemini-9999');
  mock.state.reqs.length = 0; await run(c2, 'x', { tier: 'complex' }); assert.deepEqual(denenen(), ['gemini-4-hydrogen'], 'program kapanıp açılınca da hatırlanır');
  await c2.rpc('keySet', ['gemini', 'AIza-yeni-anahtar-1']); mock.state.reqs.length = 0; await run(c2, 'x', { tier: 'complex' }); assert.deepEqual(denenen(), ['gemini-4-argon', 'gemini-4-hydrogen'], 'anahtar değişince baştan denenir');
});

test('Model seçimi: yanlış yazılmış ad, sıfır kota, 403, yoğunluk (503), dakikalık sınır ve yanıtsız model', async () => {
  let c = mk('gemini'); google(['gemini-3.8-flash']); await c.rpc('settingsSet', [{ models: { gemini: { default: 'gemini-3.8-flahs' } } }]);
  let r = await run(c, 'x', {}); assert.equal(r.value.model, 'gemini-3.8-flash');
  for (const k of [[429, LIM0], [429, DOLU], [403, { error: { code: 403, message: 'The caller does not have permission', status: 'PERMISSION_DENIED' } }], [503, { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } }], [402, { error: { message: 'payment required' } }]]) {
    c = mk('gemini'); google(['gemini-4-hydrogen'], { 'gemini-4-argon': k }); r = await run(c, 'x', { tier: 'complex' }); assert.equal(r.ok, true, k[0] + JSON.stringify(r)); assert.equal(r.value.model, 'gemini-4-hydrogen');
  }
  // yanıt vermeyen model: süre dolunca sıradaki
  c = mk('gemini'); google(['gemini-4-hydrogen']); const h = mock.state.script['gemini.generate'][0]; mock.on('gemini.generate', (q, s, e) => (gmodel(e) === 'gemini-3.8-flash' ? new Promise(() => {}) : h(q, s, e)));
  r = { value: await c.ai.run({ input: 'x', opts: { tier: 'default' }, timeoutMs: 150 }) }; assert.equal(r.value.model, 'gemini-4-hydrogen'); mock.state.reqs.length = 0; await run(c, 'x', {}); assert.deepEqual(denenen(), ['gemini-4-hydrogen']);
  // tanınmayan yeni model adları anahtarın kendi listesinden bulunur; ses, canlı ve gömme modelleri denenmez
  c = mk('gemini'); google(['gemini-9-flash']); r = await run(c, 'x', { tier: 'complex' }); assert.equal(r.value.model, 'gemini-9-flash'); assert.ok(!denenen().some((m) => /tts|live|gemma/.test(m)), denenen().join());
});

test('Model seçimi: hepsi doluysa ne zaman yenileneceği söylenir; geçersiz anahtar, ağ ve iptalde başka model denenmez', async () => {
  let c = mk('gemini'); google([], Object.fromEntries(LISTE.map((m) => [m, [429, DOLU]])));
  let r = await run(c, 'x', { tier: 'complex' }); assert.equal(r.error.code, 'quota'); assert.match(r.error.message, /Bugünkü kullanım hakkı doldu \(\d+ model denendi\).*10\.00-11\.00/); assert.ok(denenen().length <= 9);
  c = mk('gemini'); google([]); r = await run(c, 'x', { tier: 'complex' }); assert.equal(r.error.code, 'model_not_found'); assert.match(r.error.message, /kullanılabilir bir model bulunamadı/);
  c = mk('gemini'); mock.on('gemini.generate', err(400, { error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT' } })); r = await run(c, 'x', {}); assert.equal(r.error.code, 'auth'); assert.equal(denenen().length, 1);
  c = mk('gemini'); mock.on('gemini.generate', drop()); r = await run(c, 'x', {}); assert.equal(r.error.code, 'network'); assert.equal(new Set(denenen()).size, 1);
  c = mk('gemini'); mock.on('gemini.generate', () => new Promise(() => {})); const p = run(c, 'x', {}, 'iptal1'); await new Promise((x) => setTimeout(x, 60)); await c.rpc('aiCancel', ['iptal1']); r = await p; assert.equal(r.error.code, 'cancelled'); assert.equal(denenen().length, 1);
  const { nextReset } = require('../core/ai/models'); assert.equal(new Date(nextReset(Date.UTC(2026, 11, 22, 15, 0))).toISOString(), '2026-12-23T08:05:00.000Z'); assert.equal(new Date(nextReset(Date.UTC(2026, 11, 22, 3, 0))).toISOString(), '2026-12-22T08:05:00.000Z');
});

test('Ses tanıma ve bulut sesi de çalışan modele geçer; ses aynı önbellek anahtarıyla saklanır', async () => {
  let c = mk('gemini'); c.settings.patch({ mikrofon: true }); google(['gemini-4-hydrogen'], { 'gemini-3.5-transcribe': [429, LIM0], 'gemini-transcribe-1': [404, N404] });
  let r = await c.rpc('sttTranscribe', [{ audio: new Uint8Array([9, 9, 9]), mime: 'audio/webm' }]); assert.equal(r.ok, true, JSON.stringify(r)); assert.equal(denenen().pop(), 'gemini-4-hydrogen');
  c = mk('gemini'); mock.on('gemini.interactions', (q, s, e) => (e.json.model === 'gemini-3.8-flash-tts' ? send(s, 429, DOLU) : inter(wavB64(1200, 24000))(q, s, e)));
  r = await speak(c, { text: 'Birinci cümle.' }); assert.equal(r.ok, true, JSON.stringify(r)); r = await speak(c, { text: 'İkinci cümle.' }); assert.deepEqual(mock.reqs('gemini.interactions').map((x) => x.json.model), ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-lite-tts']);
  r = await speak(c, { text: 'Birinci cümle.' }); assert.equal(r.value.cached, true); assert.equal(mock.reqs('gemini.interactions').length, 3);
});

// ---------- dayanıklı bağlantı (telefon interneti) ----------
const agHata = (code) => Object.assign(new TypeError('fetch failed'), { cause: Object.assign(new Error(code), { code }) });

test('Bağlantı: kurulamazsa aynı istek tarayıcı yolundan gider, çalışan yol başa geçer; ulaşmış istek yinelenmez', async () => {
  const say = { n: 0, t: 0 }, gun = []; let n = async () => { throw agHata('ETIMEDOUT'); }, t = async () => new Response('tamam');
  const f = createFetch({ node: (...a) => { say.n++; return n(...a); }, tarayici: (...a) => { say.t++; return t(...a); }, log: (m) => gun.push(m) });
  assert.equal(await (await f('https://ornek.test/a?key=GIZLI', { method: 'POST', body: '{}' })).text(), 'tamam'); assert.deepEqual(say, { n: 1, t: 1 }); assert.equal(f.yol(), 'tarayici');
  assert.match(gun[0], /ornek\.test ETIMEDOUT/); assert.ok(!gun.join().includes('GIZLI'), 'günlüğe adresin yalnızca sunucu adı yazılır');
  await f('https://ornek.test/b'); assert.deepEqual(say, { n: 1, t: 2 }, 'çalışan yol hatırlanır');
  t = async () => { throw new Error('net::ERR_INTERNET_DISCONNECTED'); }; n = async () => new Response('n'); assert.equal(await (await f('https://ornek.test/c')).text(), 'n'); assert.equal(f.yol(), 'node');
  // ikisi de kapalı: iki yolun kodu da görünür
  n = async () => { throw agHata('ENOTFOUND'); }; await assert.rejects(f('https://ornek.test/d'), (e) => agKodu(e) === 'ENOTFOUND' && agMetni(e) === 'ENOTFOUND / ERR_INTERNET_DISCONNECTED');
  // istek sunucuya ulaşmışken kopma: POST ikinci kez gitmez, GET gider
  n = async () => { throw agHata('ECONNRESET'); }; t = async () => new Response('t'); say.t = 0; await assert.rejects(f('https://ornek.test/e', { method: 'POST', body: '{}' })); assert.equal(say.t, 0); assert.equal(await (await f('https://ornek.test/e')).text(), 't');
  // durdurulan istek ve HTTP hataları yedek yola gitmez
  const ac = new AbortController(); ac.abort(); const g = createFetch({ node: async () => { throw agHata('ETIMEDOUT'); }, tarayici: async () => { throw new Error('gitmemeli'); } }); await assert.rejects(g('https://ornek.test/f', { signal: ac.signal }), /fetch failed/);
  const h = createFetch({ node: async () => new Response('x', { status: 503 }), tarayici: async () => { throw new Error('gitmemeli'); } }); assert.equal((await h('https://ornek.test/g')).status, 503);
  // hiç yanıt gelmeden süre dolarsa sıradaki istek öbür yoldan başlar; önceden yanıt gelmiş adreste yol değişmez
  const asili = (u, o) => new Promise((_, no) => o.signal.addEventListener('abort', () => no(o.signal.reason))); let nn = asili; const k = createFetch({ node: (...a) => nn(...a), tarayici: async () => new Response('t'), bekleMs: 20 });
  await assert.rejects(k('https://ornek.test/h', { signal: AbortSignal.timeout(40) })); assert.equal(k.yol(), 'tarayici');
  const m = createFetch({ node: (...a) => nn(...a), tarayici: async () => new Response('t'), bekleMs: 20 }); nn = async () => new Response('n'); await m('https://ornek.test/i'); nn = asili; await assert.rejects(m('https://ornek.test/i', { signal: AbortSignal.timeout(40) })); assert.equal(m.yol(), 'node');
  assert.equal(agKodu(Object.assign(new TypeError('fetch failed'), { cause: new AggregateError([Object.assign(new Error('x'), { code: 'EHOSTUNREACH' })]) })), 'EHOSTUNREACH'); assert.equal(agKodu(null), '');
});

test('Bağlantı: adres başına bekleme süresi uzatılır', () => { const net = require('net'); agAyari(); assert.equal(net.getDefaultAutoSelectFamilyAttemptTimeout(), 2500); });

test('Slayt görselleri: tek aksaklıkta yeniden dener, hatanın gerçek nedenini söyler', async () => {
  const { createImages } = require('../core/images'), kay = new Map();
  const store = { get: (k) => (kay.has(k) ? { exists: true, data: kay.get(k) } : { exists: false }), set: (k, v) => kay.set(k, v), del: (k) => kay.delete(k), list: () => [] };
  const ai = { run: async ({ id }) => ({ value: /^gplan/.test(id) ? { slaytlar: [{ no: 1, madde: [], ara: ['Ankara Kalesi'] }] } : { sec: [{ slayt: 1, aday: [1], yazi: 'Ankara Kalesi' }] } }) };
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const SONUC = JSON.stringify({ query: { pages: [{ title: 'File:Ankara Kalesi.jpg', index: 1, imageinfo: [{ mime: 'image/jpeg', width: 1600, height: 1000, thumburl: 'https://upload.wikimedia.org/x.jpg', url: 'https://upload.wikimedia.org/x.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Ankara_Kalesi.jpg', extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, License: { value: 'cc-by-sa-4.0' }, Artist: { value: 'A' }, ImageDescription: { value: 'Ankara Kalesi' } } }] }] } });
  let ara, dosya; const mkI = (o) => { kay.clear(); return createImages({ dir: path.join(tmp(), 'g'), store, ai, tekrarMs: 1, ...o, fetchImpl: (u, x) => (String(u).startsWith('https://upload.') ? dosya(x) : ara(x)) }); };
  const git = (im) => im.find({ id: 'konu', title: 'Ankara', slides: [{ key: 's1', t: 'Ankara Kalesi', b: ['Kale'] }] });
  let k = 0; ara = async () => { if (!k++) throw agHata('ECONNRESET'); return new Response(SONUC); }; dosya = async () => new Response(PNG);
  const r = await git(mkI()); assert.equal(k, 2); assert.equal(r.added, 1, 'bir kez kopan arama yeniden denenir');
  ara = async () => { throw agHata('ETIMEDOUT'); }; await assert.rejects(git(mkI()), (e) => e.code === 'network' && /ulaşılamadı.*\(ETIMEDOUT\)/.test(e.message));
  ara = async () => new Response('x', { status: 429 }); await assert.rejects(git(mkI()), (e) => e.code === 'rate_limited' && /İnternetinizde sorun yok/.test(e.message));
  k = 0; ara = async () => { k++; return new Response('x', { status: 403 }); }; await assert.rejects(git(mkI()), (e) => e.code === 'provider_error' && /geri çevirdi \(403\)/.test(e.message)); assert.equal(k, 1, 'reddedilen istek yinelenmez');
  ara = (x) => new Promise((_, no) => x.signal.addEventListener('abort', () => no(x.signal.reason))); await assert.rejects(git(mkI({ istekMs: 30 })), (e) => e.code === 'timeout' && /Bağlantı yavaş/.test(e.message));
  ara = async () => new Response(SONUC); dosya = async () => { throw agHata('ETIMEDOUT'); }; await assert.rejects(git(mkI()), (e) => e.code === 'network');
});

test('YouTube araması: kopan istek bir kez yinelenir, ulaşılamazsa kısa kod yazar', async () => {
  const { searchVideos } = require('../core/video'); let k = 0;
  const f = async (u) => { if (!k++) throw agHata('ECONNRESET'); return new Response(JSON.stringify(/\/search/.test(u) ? { items: [{ id: { videoId: 'abcdefghijk' } }] } : { items: [{ id: 'abcdefghijk', snippet: { title: 'Sevr', channelTitle: 'TRT' }, contentDetails: { duration: 'PT6M' }, status: { embeddable: true } }] })); };
  assert.equal((await searchVideos('Sevr', 'k', f)).length, 1); assert.equal(k, 3);
  await assert.rejects(searchVideos('Sevr', 'k', async () => { throw agHata('ETIMEDOUT'); }), (e) => e.code === 'network' && /\(ETIMEDOUT\)/.test(e.message));
});

test('Soru: web aramalı istek bağlantı yüzünden düşerse web aramasız yeniden denenir', async () => {
  const c = mk('openai'); let ara = 0; c.ai.run = async (p) => { if (/sözü ayırıyorsun/.test(p.input)) return { text: 'KONU' }; if (p.opts.webSearch) { ara++; throw Object.assign(new Error('ağ'), { code: 'network' }); } return { text: 'cevap' }; };
  const sor = () => c.rpc('qaAsk', [{ prompt: 'x {{INTERNET}}', question: 'Sevr nedir?', topic: 'Sevr' }]); assert.equal((await sor()).value.text, 'cevap'); await sor(); assert.equal(ara, 2, 'web araması kapatılmaz');
});
