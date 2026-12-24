'use strict';
// Uçtan uca denetim: gerçek Chromium + gerçek çekirdek + sahte sağlayıcı. Kullanım: node test/e2e/run.js [A,B,...]
const fs = require('fs');
const os = require('os');
const path = require('path');
const { chromium } = require('playwright');
const { startWorld, HOST_INIT, sleep } = require('./world');
const fake = require('./fakeai');

const ONLY = (process.argv[2] || 'A,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,R,S,T,U,V,W,X,Y').split(',');
const PDF = process.env.SEMINER_TEST_PDF || path.join(__dirname, '..', 'fixtures', 'takvim.pdf');
const KEY = 'sk-test-ABCDEFGH12345';
const results = [];
const skip = (name, why) => { results.push(['SKIP', name, why || '']); };
const ok = (name, cond, extra) => { results.push([cond ? 'OK  ' : 'FAIL', name, cond ? '' : (extra === undefined ? '' : JSON.stringify(extra).slice(0, 400))]); };

const SPEECH_INIT = () => {
  window.__hxSpeech = { noSpeechMs: 2500 };
  const _si = window.setInterval.bind(window); window.setInterval = (f, d, ...a) => _si(f, d === 1000 ? 40 : d, ...a);
  const voices = [{ name: 'Yelda', lang: 'tr-TR' }];
  Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voices, speak(u) { (window.__spoken = window.__spoken || []).push(u.text); setTimeout(() => u.onend && u.onend({}), 5); }, cancel() {}, onvoiceschanged: null }, configurable: true });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
};

function makeWav(file, toneSec, silenceSec) {
  const sr = 48000, n = Math.round((toneSec + silenceSec) * sr), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < Math.round(toneSec * sr); i++) b.writeInt16LE(Math.round(0.4 * 32767 * Math.sin(2 * Math.PI * 440 * i / sr)), 44 + i * 2);
  fs.writeFileSync(file, b);
}

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'seminer-wav-'));
  const speechWav = path.join(tmp, 'konusma.wav'), silentWav = path.join(tmp, 'sessiz.wav');
  makeWav(speechWav, 1.0, 6.0); makeWav(silentWav, 0, 12.0);
  const flags = (wav) => ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-audio-capture=' + wav + '%noloop', '--autoplay-policy=no-user-gesture-required'];
  const browser = await chromium.launch({ args: flags(speechWav) });
  const errs = [];
  const newCtx = async (br, w) => { const c = await br.newContext({ viewport: { width: 1000, height: 900 }, locale: 'tr-TR', permissions: br === browser ? ['microphone'] : [] }); await c.addInitScript(HOST_INIT); await c.addInitScript(SPEECH_INIT); return c; };
  const open = async (c, url, wait) => {
    const p = await c.newPage();
    p.on('pageerror', (e) => errs.push('pageerror: ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push('console: ' + m.text()); });
    await p.goto(url); await p.waitForSelector(wait || '.wkc', { timeout: 15000 }); return p;
  };
  const txt = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return e ? e.textContent : null; }, sel);
  const tag = (p) => txt(p, '.tag');
  const waitTag = (p, re, t) => p.waitForFunction((r) => new RegExp(r).test((document.querySelector('.tag') || {}).textContent || ''), re, { timeout: t || 30000 });
  const waitTxt = (p, sel, re, t) => p.waitForFunction(([s, r]) => new RegExp(r).test((document.querySelector(s) || {}).textContent || ''), [sel, re], { timeout: t || 15000 });
  const readJson = (w, rel) => { try { return JSON.parse(fs.readFileSync(path.join(w.dataDir, 'kayit', rel + '.json'), 'utf8')); } catch (e) { return null; } };
  const rows = Object.values(fake.CAL.WK).reduce((n, w) => n + w[1].length, 0);
  const seeded = new Set(fs.readdirSync(path.join(__dirname, '..', '..', 'seed', 'packages')).map((f) => f.slice(0, -5)));
  const readyExpected = fake.CAL.WK.reduce((n, w) => n + w[1].filter((o) => seeded.has(o[0]) || o[0] === 'sevr' || o[0] === 'anadolu').length, 0);

  let w = await startWorld(), ctx = await newCtx(browser, w), p;
  const S = {};
  try {
    if (ONLY.includes('A')) {
      p = await open(ctx, w.url);
      await waitTxt(p, '#dbn', 'bu bilgisayarda saklanıyor');
      ok('A ana ekran: ' + rows + ' konu satırı', (await p.evaluate(() => document.querySelectorAll('[data-row]').length)) === rows, await p.evaluate(() => document.querySelectorAll('[data-row]').length));
      ok('A kayıt notu “bu bilgisayarda saklanıyor”', /bu bilgisayarda saklanıyor/.test(await txt(p, '#dbn')));
      const ready = await p.evaluate(() => [...document.querySelectorAll('[data-row] .bd .tg2.rd')].length);
      ok('A hazır paketler: tohum + yerleşik iki konu (' + readyExpected + ')', ready === readyExpected, [ready, readyExpected]);
      ok('A ilk açılışta ayar penceresi kendiliğinden açık', await p.evaluate(() => !!document.querySelector('#hx-dlg[open]')));
      ok('A uyarı şeridi: anahtar gerekir', /API anahtarı gerekir/.test(await txt(p, '#hx-banner')) && await p.evaluate(() => !document.getElementById('hx-banner').hidden));
      ok('A üst şerit: OpenAI · anahtar yok', /OpenAI · anahtar yok/.test(await p.getAttribute('#hx-bar', 'data-ai')), await p.getAttribute('#hx-bar', 'data-ai'));
      ok('A ekranda “Claude” geçmiyor', !/Claude/i.test(await p.evaluate(() => document.body.innerText + document.title)));
      ok('A Google yazı tipi bağlantısı yok', await p.evaluate(() => !document.querySelector('link[href*="googleapis"]')));
      ok('A CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
      ok('A kayıt klasöründe 29 paket + 29 durum', w.core.store.list('packages').length === 29 && w.core.store.list('status').length === 29);
    }
    if (ONLY.includes('B')) {
      await p.check('input[name=hx-prov][value=openai]');
      await p.fill('#hx-key', KEY); await p.click('#hx-keysave');
      await waitTxt(p, '#hx-keystate', 'Anahtar kayıtlı');
      ok('B anahtar kaydedildi, alan boşaldı', (await p.inputValue('#hx-key')) === '');
      ok('B şifreli saklanıyor yazısı', /şifreli saklanıyor/.test(await txt(p, '#hx-keystate')));
      ok('B üst şerit: anahtar kayıtlı, uyarı kalktı', /anahtar kayıtlı/.test(await p.getAttribute('#hx-bar', 'data-ai')) && await p.evaluate(() => document.getElementById('hx-banner').hidden));
      const raw = fs.readFileSync(path.join(w.dataDir, 'anahtarlar.json'), 'utf8');
      ok('B anahtar dosyada düz metin değil', !raw.includes(KEY) && /"enc":true/.test(raw));
      const leak = await p.evaluate((k) => document.documentElement.outerHTML.includes(k) || JSON.stringify(Object.assign({}, localStorage)).includes(k) || JSON.stringify(Object.assign({}, sessionStorage)).includes(k), KEY);
      ok('B anahtar sayfada ve yerel depolamada yok', !leak);
      ok('B ayarlar yanıtı anahtarı içermiyor', !JSON.stringify(await w.core.rpc('settingsGet', [])).includes('ABCDEFGH'));
      await p.click('#hx-test'); await waitTxt(p, '#hx-testres', 'Bağlantı çalışıyor');
      const auth = w.log[w.log.length - 1].auth;
      ok('B bağlantı denemesi: yanıt alındı, 4 model listelendi', /4 model listelendi/.test(await txt(p, '#hx-testres')), await txt(p, '#hx-testres'));
      ok('B istek başlığında anahtar var (yalnızca ana süreçten)', auth === 'Bearer ' + KEY, auth);
      w.mock.on('openai.models', (req, res) => require('../mockprov').send(res, 200, { data: [{ id: 'gpt-6-luna' }, { id: 'gpt-6.2-sol' }] }));
      await p.click('#hx-test'); await waitTxt(p, '#hx-testres', 'listesinde olmayan model');
      ok('B eksik model adı uyarısı', /gpt-6\.3-astra/.test(await txt(p, '#hx-testres')), await txt(p, '#hx-testres'));
      w.ai.fail = { status: 401, body: { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } } };
      w.mock.on('openai.models', (req, res) => require('../mockprov').send(res, 401, { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }));
      await p.click('#hx-test'); await waitTxt(p, '#hx-testres', 'anahtar');
      ok('B geçersiz anahtar: anlaşılır Türkçe mesaj', /anahtar/i.test(await txt(p, '#hx-testres')) && await p.evaluate(() => document.getElementById('hx-testres').classList.contains('hx-bad')), await txt(p, '#hx-testres'));
      w.ai.fail = null;
      w.mock.on('openai.models', (req, res) => require('../mockprov').send(res, 200, { data: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-transcribe'].map((id) => ({ id })) }));
    }
    if (ONLY.includes('C')) {
      await p.click('#hx-adv > summary');
      await p.fill('#hx-m-complex', 'ozel-model-1'); await p.click('#hx-msave'); await waitTxt(p, '#hx-mres', 'Kaydedildi');
      ok('C model adı kaydedildi', w.core.settings.get().models.openai.complex === 'ozel-model-1');
      await p.fill('#hx-m-complex', 'bu model!'); await p.click('#hx-msave'); await waitTxt(p, '#hx-mres', 'Geçersiz model');
      ok('C geçersiz model adı reddedildi', /Geçersiz model/.test(await txt(p, '#hx-mres')) && w.core.settings.get().models.openai.complex === 'ozel-model-1');
      await p.click('#hx-mreset'); await waitTxt(p, '#hx-mres', 'Varsayılan adlar');
      ok('C varsayılana dön', w.core.settings.get().models.openai.complex === 'gpt-6.3-astra' && (await p.inputValue('#hx-m-complex')) === 'gpt-6.3-astra');
      await p.check('input[name=hx-prov][value=gemini]'); await waitTxt(p, '#hx-keystate', 'Henüz anahtar girilmemiş');
      ok('C Gemini seçilince anahtar yok, model adları Gemini’ye döndü', (await p.inputValue('#hx-m-default')) === 'gemini-3.8-flash' && /Google Gemini · anahtar yok/.test(await p.getAttribute('#hx-bar', 'data-ai')) && await p.evaluate(() => !document.getElementById('hx-banner').hidden), await p.getAttribute('#hx-bar', 'data-ai'));
      ok('C sağlayıcı seçimi kalıcı', w.core.settings.get().provider === 'gemini');
      await p.check('input[name=hx-prov][value=openai]'); await waitTxt(p, '#hx-keystate', 'Anahtar kayıtlı');
      ok('C OpenAI’ya dönünce uyarı kalktı', await p.evaluate(() => document.getElementById('hx-banner').hidden));
      await p.click('#hx-close'); await p.waitForFunction(() => !document.querySelector('#hx-dlg[open]'));
      ok('C pencere kapandı', true);
      await p.reload(); await p.waitForSelector('.wkc');
      ok('C yeniden açılışta pencere kendiliğinden açılmıyor, anahtar kayıtlı', await p.evaluate(() => !document.querySelector('#hx-dlg[open]')) && /anahtar kayıtlı/.test(await p.getAttribute('#hx-bar', 'data-ai')));
    }
  } catch (e) { ok('BEKLENMEYEN HATA (A-C): ' + e.message.split('\n')[0], false, e.stack.split('\n').slice(0, 3)); }

  // Sonraki bölümler ayrı dosyada
  // “Soru sor” yalnızca kapanış slaytında vardır: sona kadar ilerle
  const ileri = (pg) => pg.evaluate(() => window.__hx.ctl.next());  // “Atla” düğmesi yok; kumandanın ve sağ okun yaptığı iş
  const toEnd = async (pg) => { for (let g = 0; g < 400 && !(await pg.$('#qb')); g++) { if (await pg.$('#st')) await ileri(pg).catch(() => {}); await sleep(15); } await pg.waitForSelector('#qb', { timeout: 5000 }); };
  const T = { ileri, toEnd, w, ctx, browser, p, S, readyExpected, rows, ok, skip, open, newCtx, txt, tag, waitTag, waitTxt, readJson, ONLY, KEY, errs, fake, flags, silentWav, speechWav, startWorld, PDF, sleep, chromium, results };
  for (const f of ['run2', 'run4', 'run5', 'run6', 'run7', 'run8', 'run9', 'run10']) {
    if (!fs.existsSync(path.join(__dirname, f + '.js'))) continue;
    try { await require('./' + f)(T); } catch (e) { ok('BEKLENMEYEN HATA (' + f + '): ' + e.message.split('\n')[0], false, e.stack.split('\n').slice(0, 4)); }
  }

  ok('Z sayfa hataları yok', errs.length === 0, errs.slice(0, 5));
  const bad = results.filter((r) => r[0] === 'FAIL');
  console.log(results.map((r) => r.join(' ')).join('\n'));
  console.log(`\n${results.length - bad.length}/${results.length} geçti`);
  try { if (T.w) await T.w.close(); } catch (e) { /* kapalı */ }
  await browser.close();
  process.exit(bad.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
