'use strict';
// O: “Sistem kontrolü” penceresi ve “Seminere hazırla” (bulut sesini önceden üretip diske kaydetme).
// Bu senaryo kendi dünyasını açar (anahtarsız, tohum paketli, boş ses önbellekli); önceki senaryolara bağlı değildir.
const fs = require('fs');
const path = require('path');

module.exports = async function (T) {
  const { ok, ONLY, txt, waitTxt, sleep, KEY, chromium, flags, silentWav, speechWav, browser, newCtx, open, startWorld } = T;
  if (!ONLY.includes('O')) return;
  const GKEY = 'AIza-test-PREPKEY-13579';
  const TOPIC = 'soy';
  const w = await startWorld(); w.core.settings.patch({ mikrofon: true });
  const pk = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'seed', 'packages', TOPIC + '.json'), 'utf8'));
  const sesDir = path.join(w.dataDir, 'ses');
  const files = () => (fs.existsSync(sesDir) && fs.statSync(sesDir).isDirectory() ? fs.readdirSync(sesDir).filter((f) => /\.wav$/.test(f)) : []);
  // Her bölüm temiz bir başlangıçla açılır (önceki bölümden kalan hata/gecikme ayarları sonrakini bozmasın).
  const sec = async (name, fn) => { w.tts.fail = null; w.tts.delay = 0; w.ai.fail = null; w.ai.delay = 0; w.ai.transcribeFail = null; try { await fn(); } catch (e) { ok('BEKLENMEYEN HATA (' + name + '): ' + String(e.message).split('\n')[0], false, String(e.stack).split('\n').slice(0, 4)); } };
  const prepContext = async (br, grant) => {
    const c = await newCtx(br, w);
    if (grant) await c.grantPermissions(['microphone', 'clipboard-read', 'clipboard-write']);
    await c.addInitScript(() => {
      window.__hxDiag = { micMs: 2200 };
      window.__hxPrep = { waitMs: 60 };
      window.__streams = [];
      const md = navigator.mediaDevices;
      if (md && md.getUserMedia) { const g = md.getUserMedia.bind(md); md.getUserMedia = async (x) => { const s = await g(x); window.__streams.push(s); return s; }; }
    });
    return c;
  };
  const rowsOf = (p) => p.$$eval('#hx-sys-list li', (l) => l.map((li) => [li.id.replace('hx-c-', ''), (/hx-c-(ok|warn|fail|skip|run)\b/.exec(li.className) || [])[1]]));
  const st = async (p) => Object.fromEntries(await rowsOf(p));
  const runCheck = async (p) => {
    await p.click('#hx-sys-run');
    await p.waitForFunction(() => { const s = (document.getElementById('hx-sys-sum') || {}).textContent || ''; return !!s && !/ediliyor/.test(s) && !document.getElementById('hx-sys-run').disabled; }, null, { timeout: 90000 });
  };
  const closeSettings = async (p) => { await p.click('#hx-close'); await p.waitForFunction(() => !document.querySelector('#hx-dlg[open]')); };
  const planOf = (p) => p.evaluate((sl) => window.__hx.ttsPlan(window.__hx.slideUtterances(sl)), pk.slides);
  const ps = (p) => txt(p, '#hx-prep .hx-ps');
  const waitPs = (p, re, t) => p.waitForFunction((r) => new RegExp(r).test((document.querySelector('#hx-prep .hx-ps') || {}).textContent || ''), re, { timeout: t || 20000 });
  const vis = (p, sel) => p.evaluate((s) => { const e = document.querySelector(s); return !!e && !e.hidden && e.offsetParent !== null; }, sel);
  // Onay ekranını açar (ilk açılışta kendiliğinden açılan ayar penceresi varsa kapatır).
  const openApproval = async (p, id) => {
    await p.goto(w.url); await p.waitForSelector('.wkc');
    await p.waitForFunction(() => /anahtar/.test((document.getElementById('hx-bar') || { dataset: {} }).dataset.ai || ''));
    if (await p.$('#hx-dlg[open]')) await closeSettings(p);
    if (await p.$('#term')) { await p.selectOption('#term', 'guz2026'); await p.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25); }
    await p.click('[data-row="' + (id || TOPIC) + '"] button'); await p.waitForSelector('#vsel'); await p.waitForSelector('#hx-prep .hx-ps');
  };

  const c = await prepContext(browser, true);
  let p, bm, bs, N = 0;
  try {
    p = await open(c, w.url);
    await p.waitForSelector('#hx-dlg[open]'); await closeSettings(p);
    w.mock.on('oembed', (req, res) => { const good = /jNQXAC9IOwo|goodvideo0[12]/.test(req.url); require('../mockprov').send(res, good ? 200 : 404, good ? { title: 'Gerçek Başlık', author_name: 'Kanal' } : 'Not Found'); });
    w.tts.ms = 150;

    // ---- O1: anahtar yokken sistem kontrolü ----
    await sec('O1', async () => {
      ok('O1 üst menü: Takvim, Kayıtlar ve raporlar, Dönemler, Ayarlar; sağlayıcı bilgisi yazmıyor', (await p.$$eval('#hx-bar .hx-top button', (l) => l.map((x) => x.textContent).join('|'))) === 'Takvim|Kayıtlar ve raporlar|Dönemler|Ayarlar' && !/yapay|gemini|openai|anahtar/i.test(await p.evaluate(() => document.querySelector('.hx-top').innerText)));
      await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]');
      ok('O1 Ayarlar sekiz bölümlü menüyle açılır, tek seferde tek bölüm görünür', (await p.$$eval('#hx-nav button', (l) => l.map((x) => x.textContent))).join('|') === 'Yapay zekâ|Ses|Video|Salon modu|Renkler ve logo|Sistem kontrolü|Yedekleme|Gizlilik ve sürüm' && await p.evaluate(() => [...document.querySelectorAll('.hx-pane')].filter((x) => !x.hidden).length === 1));
      await p.focus('#hx-nav-ai'); await p.keyboard.press('ArrowDown'); ok('O1 bölümler ok tuşlarıyla gezilir', await p.evaluate(() => document.activeElement.id === 'hx-nav-ses' && !document.getElementById('hx-p-ses').hidden && document.getElementById('hx-p-ai').hidden));
      await p.click('#hx-close');
      ok('O1 pencere kendiliğinden açılmıyor', await p.evaluate(() => !document.querySelector('#hx-sys[open]')));
      await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-sys-open'); await p.waitForSelector('#hx-sys[open]');
      ok('O1 açılışta liste boş, “Raporu kopyala” kapalı, “Kontrol et” hazır', (await p.$$('#hx-sys-list li')).length === 0 && await p.isDisabled('#hx-sys-copy') && (await txt(p, '#hx-sys-run')) === 'Kontrol et');
      await runCheck(p);
      const s1 = await st(p), order1 = (await rowsOf(p)).map((r) => r[0]).join(',');
      ok('O1 on dört satır, beklenen sırada (çekirdek 11 + cihaz 3)', order1 === 'app,disk,content,keys,net,text,models,search,stt,tts,video,speech,devices,prefs', order1);
      ok('O1 anahtar yok: “API anahtarları” sorun', s1.keys === 'fail', s1);
      ok('O1 anahtar gerektiren denemeler atlandı (bağlantı, modeller, arama, ses tanıma)', ['text', 'models', 'search', 'stt'].every((k) => s1[k] === 'skip'), s1);
      ok('O1 bulut sesi: Google anahtarı yok, atlandı', s1.tts === 'skip', s1);
      ok('O1 uygulama, kayıt klasörü, içerik, internet, video, cihaz sesi, mikrofon, tercihler tamam', ['app', 'disk', 'content', 'net', 'video', 'speech', 'devices', 'prefs'].every((k) => s1[k] === 'ok'), s1);
      ok('O1 hiçbir yapay zekâ isteği gitmedi (anahtarsız para harcanmaz)', w.log.length === 0 && w.ttsReqs.length === 0 && (w.transcribeReqs || 0) === 0, [w.log.length, w.ttsReqs.length]);
      const sum1 = await txt(p, '#hx-sys-sum');
      ok('O1 özet: sorun sayısı yazıyor, neyin yapılacağı satırlarda', /^1 sorun/.test(sum1) && /ne yapılacağı/.test(sum1), sum1);
      ok('O1 “API anahtarları” satırında yapılacak şey yazıyor', /Ayarlar/.test(await txt(p, '#hx-c-keys .hx-ch')), await txt(p, '#hx-c-keys'));
      const appd = await txt(p, '#hx-c-app .hx-cd'), diskd = await txt(p, '#hx-c-disk .hx-cd');
      ok('O1 uygulama satırı sürümü, kayıt klasörü satırı klasörü ve boş alanı yazıyor', /Sürüm test/.test(appd) && diskd.includes(w.dataDir) && /boş alan/.test(diskd), [appd, diskd]);
      ok('O1 içerik satırı 29 paketi sayıyor', /^29 hazır paket/.test(await txt(p, '#hx-c-content .hx-cd')), await txt(p, '#hx-c-content .hx-cd'));
      ok('O1 düğme “Yeniden kontrol et” oldu, “Raporu kopyala” açıldı', (await txt(p, '#hx-sys-run')) === 'Yeniden kontrol et' && !(await p.isDisabled('#hx-sys-copy')));
      const rep1 = await p.inputValue('#hx-sys-rep');
      ok('O1 rapor: başlık, her satır, özet', /^Seminer Asistanı sistem raporu/.test(rep1) && /\[✗\] API anahtarları — Sorun/.test(rep1) && /\[–\] Doğal ses \(isteğe bağlı\) — Atlandı/.test(rep1) && /Özet: \d+ tamam, 0 uyarı, 1 sorun, 5 atlandı\./.test(rep1) && rep1.split('\n').filter((l) => /^\[/.test(l)).length === 14, rep1);
      ok('O1 CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
      await p.click('#hx-close'); await p.waitForFunction(() => !document.querySelector('#hx-sys[open]'));
      ok('O1 pencere kapandı', true);
    });

    // ---- O2: onay ekranında “Seminere hazırla” (Google anahtarı yokken) ----
    await sec('O2', async () => {
      await openApproval(p);
      N = (await planOf(p)).length;
      await waitPs(p, 'Hazır değil');
      const t = await ps(p);
      ok('O2 hazırlık kutusu onay ekranında, Hız satırından sonra, başlığıyla', await p.evaluate(() => { const b = document.getElementById('hx-prep'), r = document.getElementById('rt'); return !!b && /Sesleri önceden hazırla/.test(b.querySelector('h3').textContent) && !!(r.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); }));
      ok('O2 durum: parça sayısı sayfanın planıyla aynı (' + N + '), süre ve boyut tahmini var', new RegExp('^Hazır değil: ' + N + ' ses parçası üretilecek \\(yaklaşık \\d+ dk( \\d+ sn)? ses, [\\d.,]+ MB\\)').test(t) && N > 20, [N, t]);
      ok('O2 plan, anlatım ve quiz metinlerinden çıkıyor (slayt sayısından az değil)', N >= pk.slides.length, [N, pk.slides.length]);
      ok('O2 anahtar yokken: “Şimdi hazırla” gizli; “Ayarları aç” ve nedeni görünür', !(await vis(p, '#hx-pgo')) && await vis(p, '#hx-pkey') && /Google \(Gemini\) anahtarı ya da/.test(await txt(p, '#hx-prep .hx-pw')), await txt(p, '#hx-prep .hx-pw'));
      ok('O2 hazır parça yokken Durdur, Bulut sesini seç, Sil ve ilerleme çubuğu gizli', !(await vis(p, '#hx-pstop')) && !(await vis(p, '#hx-psel')) && !(await vis(p, '#hx-pdel')) && !(await vis(p, '.hx-pb')));
      ok('O2 hiçbir istek gitmedi, kayıtlı ses dosyası yok', w.ttsReqs.length === 0 && files().length === 0);
      // Ayarlardan Google anahtarını girince (sayfa yenilenmeden) “Şimdi hazırla” belirir
      await p.click('#hx-pkey'); await p.waitForSelector('#hx-dlg[open]');
      await p.fill('#hx-vkey', GKEY); await p.click('#hx-vkeysave'); await waitTxt(p, '#hx-vstate', 'yalnızca konuşma için');
      await closeSettings(p);
      await p.waitForFunction(() => { const b = document.getElementById('hx-pgo'); return b && !b.hidden; }, null, { timeout: 8000 });
      ok('O2 anahtar kaydedilince sayfa yenilenmeden “Şimdi hazırla” görünür, uyarı kalkar', (await txt(p, '#hx-pgo')) === 'Şimdi hazırla' && (await txt(p, '#hx-prep .hx-pw')) === '' && !(await vis(p, '#hx-pkey')), [await txt(p, '#hx-pgo'), await txt(p, '#hx-prep .hx-pw')]);
      ok('O2 Google anahtarı sayfada ve yerel depolamada yok', await p.evaluate((k) => !document.documentElement.outerHTML.includes(k) && !JSON.stringify(Object.assign({}, localStorage)).includes(k), GKEY));
    });

    // ---- O3: anahtarlarla sistem kontrolü, hatalar, rapor ----
    await sec('O3', async () => {
      w.core.api.keySet('openai', KEY);
      await p.goto(w.url); await p.waitForSelector('.wkc');
      ok('O3 anahtarlar kayıtlıyken ayar penceresi kendiliğinden açılmıyor', await p.evaluate(() => !document.querySelector('#hx-dlg[open]')));
      await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]');
      ok('O3 ayarlarda “Sistem kontrolü” düğmesi görünür', await vis(p, '#hx-sys-open'));
      ok('O3 ayarlarda “Hazırlanan sesler (önbellek)” bölümü var; ses yokken silme düğmesi kapalı', /Hazırlanan sesler/.test(await txt(p, '#hx-cache')) && /Kayıtlı ses yok\./.test(await txt(p, '#hx-cinfo')) && await p.isDisabled('#hx-cclear'), await txt(p, '#hx-cinfo'));
      await p.click('#hx-sys-open'); await p.waitForSelector('#hx-sys[open]');
      ok('O3 sistem kontrolü Ayarlar’ın içinde açılır', await p.evaluate(() => !!document.querySelector('#hx-dlg[open] #hx-sys[open]')));
      w.ai.delay = 250;
      await p.click('#hx-sys-run');
      await p.waitForFunction(() => /Kontrol ediliyor… \(\d+\/14\)/.test(document.getElementById('hx-sys-sum').textContent) && !!document.querySelector('#hx-sys-list .hx-c-run'), null, { timeout: 15000 });
      ok('O3 çalışırken ilerleme (k/14) ve “deneniyor” satırı görünür; düğmeler kapalı', await p.isDisabled('#hx-sys-run') && await p.isDisabled('#hx-sys-copy'));
      await p.waitForFunction(() => !/ediliyor/.test(document.getElementById('hx-sys-sum').textContent) && !document.getElementById('hx-sys-run').disabled, null, { timeout: 90000 });
      w.ai.delay = 0;
      const s3 = await st(p);
      ok('O3 anahtarlar ve sunucular tamam: on dört satırın hepsi “tamam”', Object.values(s3).length === 14 && Object.values(s3).every((v) => v === 'ok'), s3);
      ok('O3 özet “Her şey hazır.”', (await txt(p, '#hx-sys-sum')) === 'Her şey hazır.', await txt(p, '#hx-sys-sum'));
      const m = w.core.settings.get().models.openai;
      const t = await Promise.all(['keys', 'text', 'models', 'search', 'stt', 'tts', 'video'].map((k) => txt(p, '#hx-c-' + k + ' .hx-cd')));
      ok('O3 ayrıntılar: şifreli saklama, model sayısı, hızlı/güçlü model, arama, ses tanıma, ses, video', /şifreli saklanıyor/.test(t[0]) && /4 model listelendi/.test(t[1]) && t[2].includes('Hızlı: ' + m.quick + ' · Güçlü: ' + m.complex + '. İkisi de yanıt verdi') && /Arama aracı yanıt verdi/.test(t[3]) && /Ses tanıma hizmeti yanıt verdi/.test(t[4]) && /Bulut sesi çalışıyor \(Kore/.test(t[5]) && /YouTube’a ulaşılıyor/.test(t[6]), t);
      ok('O3 bulut sesi denemesi tek istek: kısa cümle, Google anahtarı; diske kaydedilmedi', w.ttsReqs.length === 1 && w.ttsReqs[0].text === 'Merhaba, ses denemesi.' && w.ttsReqs[0].key === GKEY && files().length === 0, [w.ttsReqs.length, w.ttsReqs[0], files().length]);
      const aud = w.lastAudio && w.lastAudio.raw ? w.lastAudio.raw.length : 0;
      ok('O3 ses tanıma denemesi tek istek: 1 sn sessiz WAV', (w.transcribeReqs || 0) === 1 && aud > 32000 && aud < 34500, [w.transcribeReqs, aud]);
      const rep = await p.inputValue('#hx-sys-rep'), dom = await p.evaluate(() => document.getElementById('hx-sys').outerHTML);
      ok('O3 rapor ve pencerede anahtar yok', !/ABCDEFGH|PREPKEY|sk-test|AIza/.test(rep + dom));
      ok('O3 rapor özeti: 14 tamam, 0 uyarı, 0 sorun, 0 atlandı', /Özet: 14 tamam, 0 uyarı, 0 sorun, 0 atlandı\./.test(rep), rep.slice(-100));
      await p.click('#hx-sys-copy'); await waitTxt(p, '#hx-sys-copied', 'Kopyalandı');
      ok('O3 “Raporu kopyala”: panoya rapor yazıldı', (await p.evaluate(() => navigator.clipboard.readText())) === rep);
      await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('izin yok')); document.getElementById('hx-sys-copied').textContent = ''; document.getElementById('hx-sys-rd').open = false; });
      await p.click('#hx-sys-copy'); await p.waitForFunction(() => /Kopyaland|Kopyalanamad/.test(document.getElementById('hx-sys-copied').textContent));
      const sel = await p.evaluate(() => { const a = document.getElementById('hx-sys-rep'); return { open: document.getElementById('hx-sys-rd').open, all: a.selectionStart === 0 && a.selectionEnd === a.value.length, msg: document.getElementById('hx-sys-copied').textContent }; });
      ok('O3 pano reddedilirse metin seçilir, “Raporu göster” açılır; kopyalama yine olur', sel.open && sel.all && sel.msg === 'Kopyalandı.' && (await p.evaluate(() => navigator.clipboard.readText().catch(() => ''))) === rep, sel);
      // hatalar: bağlantı ve modeller sorun; arama, ses tanıma, bulut sesi uyarı
      w.tts.fail = { status: 401, body: { error: { message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } } };
      w.ai.fail = { status: 401, body: { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } } };
      w.ai.transcribeFail = { status: 429, body: { error: { message: 'Rate limit reached: too many requests per minute' } } };
      w.mock.on('openai.models', (req, res) => require('../mockprov').send(res, 401, { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } }));
      await runCheck(p);
      const s4 = await st(p), sum4 = await txt(p, '#hx-sys-sum');
      ok('O3 hatalar: bağlantı ve modeller “sorun”; arama, ses tanıma, bulut sesi “uyarı”; diğerleri tamam', s4.text === 'fail' && s4.models === 'fail' && s4.search === 'warn' && s4.stt === 'warn' && s4.tts === 'warn' && ['app', 'disk', 'content', 'keys', 'net', 'video', 'speech', 'devices', 'prefs'].every((k) => s4[k] === 'ok'), s4);
      ok('O3 özet: “2 sorun, 3 uyarı var.”', /^2 sorun, 3 uyarı var\./.test(sum4), sum4);
      const h = {}; for (const k of ['text', 'models', 'search', 'stt', 'tts']) h[k] = (await txt(p, '#hx-c-' + k + ' .hx-cd')) + ' || ' + (await txt(p, '#hx-c-' + k + ' .hx-ch'));
      ok('O3 hata metinleri sade Türkçe ve ne yapılacağını söylüyor', /kabul edilmedi.*Anahtar yanlış/.test(h.text) && /(Hızlı|Güçlü) model/.test(h.models) && /elle yapıştırabilirsiniz/.test(h.search) && /İstek sınırına takıldı/.test(h.stt) && /kabul edilmedi.*Anahtar yanlış.*cihaz sesini seçin/.test(h.tts), h);
      const rep2 = await p.inputValue('#hx-sys-rep');
      ok('O3 hatalı raporda “Öneri:” satırları var, anahtar yine yok', (rep2.match(/Öneri:/g) || []).length === 5 && !/ABCDEFGH|PREPKEY|sk-test|AIza/.test(rep2) && /Özet: 9 tamam, 3 uyarı, 2 sorun, 0 atlandı\./.test(rep2), rep2.slice(-160));
      w.tts.fail = null; w.ai.fail = null; w.ai.transcribeFail = null;
      w.mock.on('openai.models', (req, res) => require('../mockprov').send(res, 200, { data: ['gpt-6-luna', 'gpt-6.2-sol', 'gpt-6.3-astra', 'gpt-transcribe'].map((id) => ({ id })) }));
      await runCheck(p);
      ok('O3 sorun giderilip yeniden kontrol edilince yine “Her şey hazır.”', (await txt(p, '#hx-sys-sum')) === 'Her şey hazır.' && (await p.$$('#hx-sys-list li')).length === 14, await txt(p, '#hx-sys-sum'));
      // cihaz tarafı kontrolleri: Türkçe ses yok, mikrofon yok, tercihler saklanamıyor
      await p.evaluate(() => {
        Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => [], speak() {}, cancel() {}, onvoiceschanged: null }, configurable: true });
        navigator.mediaDevices.enumerateDevices = async () => [];
        const orig = Storage.prototype.setItem; Storage.prototype.setItem = function () { throw new Error('dolu'); };
        window.__restore = () => { Storage.prototype.setItem = orig; };
      });
      await runCheck(p);
      const s5 = await st(p), d5 = {}; for (const k of ['speech', 'devices', 'prefs']) d5[k] = (await txt(p, '#hx-c-' + k + ' .hx-cd')) + ' || ' + (await txt(p, '#hx-c-' + k + ' .hx-ch'));
      ok('O3 Türkçe ses yok, mikrofon yok, tercihler saklanamıyor: üç uyarı; çekirdek satırlar etkilenmedi', s5.speech === 'warn' && s5.devices === 'warn' && s5.prefs === 'warn' && ['app', 'disk', 'content', 'keys', 'net', 'text', 'models', 'search', 'stt', 'tts', 'video'].every((k) => s5[k] === 'ok'), s5);
      ok('O3 bu uyarılar yol gösteriyor (bulut sesi, mikrofon takma, yazarak sorma)', /Türkçe cihaz sesi bulunamadı.*Windows.*Bulut sesi/.test(d5.speech) && /Mikrofon bulunamadı.*yazarak/.test(d5.devices) && /Tercihler saklanamıyor/.test(d5.prefs), d5);
      await p.evaluate(() => window.__restore());
      await p.click('#hx-close'); await p.waitForFunction(() => !document.querySelector('#hx-sys[open]'));
    });

    // ---- O4: mikrofon ve hoparlör denemesi (sahte ses aygıtlarıyla) ----
    await sec('O4', async () => {
      bm = await chromium.launch({ args: flags(speechWav) });
      const cm = await prepContext(bm, true), pm = await open(cm, w.url);
      await pm.click('#hx-open'); await pm.waitForSelector('#hx-dlg[open]'); await pm.click('#hx-sys-open'); await pm.waitForSelector('#hx-sys[open]');
      await pm.click('#hx-sys-mic');
      await pm.waitForFunction(() => /Dinleniyor — konuşun \(\d+ sn\): [▮▯]{10}/.test(document.getElementById('hx-sys-aud').textContent), null, { timeout: 10000 });
      ok('O4 mikrofon denemesi: geri sayım ve düzey göstergesi görünür, düğme kapalı', await pm.isDisabled('#hx-sys-mic'));
      await pm.waitForFunction(() => /Ses algılandı|Ses çok zayıf/.test(document.getElementById('hx-sys-aud').textContent), null, { timeout: 15000 });
      const a1 = await txt(pm, '#hx-sys-aud');
      ok('O4 konuşma sesi algılandı (sahte mikrofon 1 sn ton çalıyor)', /^Ses algılandı \(en yüksek düzey 0\.\d\d\)/.test(a1) && await pm.evaluate(() => document.getElementById('hx-sys-aud').classList.contains('hx-ok')), a1);
      ok('O4 deneme bitince mikrofon kapandı (izler durdu) ve düğme yeniden açıldı', await pm.evaluate(() => window.__streams.length === 1 && window.__streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended'))) && !(await pm.isDisabled('#hx-sys-mic')));
      // pencere denemenin ortasında kapatılırsa mikrofon hemen kapanır
      await pm.click('#hx-sys-mic');
      await pm.waitForFunction(() => /Dinleniyor — konuşun/.test(document.getElementById('hx-sys-aud').textContent), null, { timeout: 10000 });
      await pm.click('#hx-close'); await pm.waitForFunction(() => !document.querySelector('#hx-sys[open]'));
      ok('O4 pencere ortada kapatılınca mikrofon kapandı (izler durdu)', await pm.waitForFunction(() => window.__streams.length === 2 && window.__streams.every((s) => s.getTracks().every((t) => t.readyState === 'ended')), null, { timeout: 3000 }).then(() => true, () => false));
      await pm.click('#hx-open'); await pm.waitForSelector('#hx-dlg[open]'); await pm.click('#hx-sys-open'); await pm.waitForSelector('#hx-sys[open]');
      ok('O4 yeniden açılınca “Mikrofonu dene” açık, eski gösterge temiz', !(await pm.isDisabled('#hx-sys-mic')) && (await txt(pm, '#hx-sys-aud')) === '', await txt(pm, '#hx-sys-aud'));
      await pm.click('#hx-sys-spk'); await waitTxt(pm, '#hx-sys-aud', 'bip sesi çalındı');
      ok('O4 hoparlör denemesi: bip çalındı, ne yapılacağı yazıyor', /Duymadıysanız bilgisayarın ses düzeyini/.test(await txt(pm, '#hx-sys-aud')));
      for (const [name, msg, re] of [['NotAllowedError', 'x', /^Mikrofon izni verilmedi\..*Windows.*macOS/], ['NotFoundError', 'x', /^Mikrofon bulunamadı\. Bir mikrofon takın\.$/], ['AbortError', 'boom', /^Mikrofon açılamadı: boom$/]]) {
        await pm.evaluate(([n, m]) => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException(m, n)); }, [name, msg]);
        await pm.click('#hx-sys-mic'); await pm.waitForFunction((r) => new RegExp(r).test(document.getElementById('hx-sys-aud').textContent), re.source, { timeout: 8000 });
        ok('O4 ' + name + ': anlaşılır Türkçe mesaj, kırmızı, düğme açık', re.test(await txt(pm, '#hx-sys-aud')) && await pm.evaluate(() => document.getElementById('hx-sys-aud').classList.contains('hx-bad')) && !(await pm.isDisabled('#hx-sys-mic')), await txt(pm, '#hx-sys-aud'));
      }
      await pm.evaluate(() => { navigator.mediaDevices.getUserMedia = undefined; });
      await pm.click('#hx-sys-mic'); await waitTxt(pm, '#hx-sys-aud', 'kullanılamıyor');
      ok('O4 ortamda mikrofon API’si yoksa bunu söyler', /Bu ortamda mikrofon kullanılamıyor\./.test(await txt(pm, '#hx-sys-aud')));
      await cm.close();
      // sessiz oda: “ses çok zayıf” uyarısı
      bs = await chromium.launch({ args: flags(silentWav) });
      const cs = await prepContext(bs, true), p2 = await open(cs, w.url);
      await p2.click('#hx-open'); await p2.waitForSelector('#hx-dlg[open]'); await p2.click('#hx-sys-open'); await p2.waitForSelector('#hx-sys[open]'); await p2.click('#hx-sys-mic');
      await p2.waitForFunction(() => /Ses algılandı|Ses çok zayıf/.test(document.getElementById('hx-sys-aud').textContent), null, { timeout: 15000 });
      const a2 = await txt(p2, '#hx-sys-aud');
      ok('O4 sessiz ortam: “Ses çok zayıf…” uyarısı ve ne yapılacağı', /^Ses çok zayıf ya da hiç gelmedi \(en yüksek düzey 0\.000\)\. Mikrofonun takılı/.test(a2) && await p2.evaluate(() => document.getElementById('hx-sys-aud').classList.contains('hx-bad')), a2);
      await cs.close();
    });

    // ---- O5: hazırlık çalışır, diske kaydeder; yenilenince “hazır” görünür; ses değişince geçersiz olur ----
    await sec('O5', async () => {
      await openApproval(p);
      await waitPs(p, 'Hazır değil: ' + N);
      w.ttsReqs.length = 0; w.tts.delay = 200; w.tts.ms = 150;
      await p.click('#hx-pgo');
      await waitPs(p, 'Hazırlanıyor: \\d+ / ' + N + ' parça');
      ok('O5 çalışırken ilerleme çubuğu ve “Durdur” görünür; “Şimdi hazırla” ve “Sil” gizli', await vis(p, '.hx-pb') && await vis(p, '#hx-pstop') && !(await vis(p, '#hx-pgo')) && !(await vis(p, '#hx-pdel')));
      ok('O5 ilerleme çubuğu toplamı parça sayısı', await p.evaluate((n) => { const b = document.querySelector('#hx-prep .hx-pb'); return +b.max === n && +b.value >= 0 && +b.value <= n; }, N));
      await waitPs(p, '^Hazır: ', 120000);
      const reqs = w.ttsReqs.slice(), uniq = new Set(reqs.map((r) => r.text));
      ok('O5 her ses parçası bir kez istendi: ' + N + ' istek, yinelenen yok', reqs.length === N && uniq.size === N, [reqs.length, uniq.size, N]);
      ok('O5 istekler: ≤450 karakter, Kore sesi, varsayılan model, Google anahtarı, üslup yönergesi', reqs.every((r) => r.text.length > 0 && r.text.length <= 450 && r.voice === 'Kore' && r.model === 'gemini-3.8-flash-tts' && r.key === GKEY && /teacher/.test(r.style || '')), reqs.find((r) => !(r.text.length <= 450 && r.voice === 'Kore')));
      ok('O5 istenen metinler sayfanın planıyla birebir aynı', JSON.stringify([...uniq].sort()) === JSON.stringify((await planOf(p)).slice().sort()));
      ok('O5 istekler aynı anda ikişer ikişer gitti (iki işçi)', reqs[1].at - reqs[0].at < 120 && reqs[2].at - reqs[0].at >= 180, reqs.slice(0, 4).map((r) => r.at - reqs[0].at));
      ok('O5 diskte ' + N + ' ses dosyası var; hepsi geçerli 24 kHz WAV', files().length === N && files().every((f) => { const b = fs.readFileSync(path.join(sesDir, f)); return b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WAVE' && b.readUInt32LE(24) === 24000 && b.length > 1000; }), files().length);
      const bytes = files().reduce((n, f) => n + fs.statSync(path.join(sesDir, f)).size, 0), t = await ps(p);
      const mbTxt = bytes / 1048576 >= 10 ? String(Math.round(bytes / 1048576)) : Math.max(0.1, bytes / 1048576).toFixed(1);
      ok('O5 bitince: “Hazır: ' + N + ' parçanın tamamı kayıtlı”, süre, doğru boyut (' + mbTxt + ' MB), internetsiz anlatılabilir', new RegExp('^Hazır: ' + N + ' parçanın tamamı kayıtlı · yaklaşık \\d+ (dk|sn)').test(t) && t.includes(' · ' + mbTxt + ' MB.') && /internetsiz ve ek ücret olmadan/.test(t), [t, mbTxt]);
      ok('O5 bitince çubuk ve Durdur gizli; Sil ve “Bulut sesini seç” görünür; “Şimdi hazırla” yok', !(await vis(p, '.hx-pb')) && !(await vis(p, '#hx-pstop')) && !(await vis(p, '#hx-pgo')) && await vis(p, '#hx-pdel') && await vis(p, '#hx-psel'));
      ok('O5 cihaz sesi seçiliyken “Bulut sesi”ni seçmeniz gerektiği yazıyor', /cihaz sesi seçili.*Doğal ses/.test(await txt(p, '#hx-prep .hx-pw')), await txt(p, '#hx-prep .hx-pw'));
      await p.click('#hx-psel');
      ok('O5 “Bulut sesini seç”: Ses listesi bulut sesine geçti; düğme ve uyarı kalktı', (await p.inputValue('#vsel')) === '__claude__' && !(await vis(p, '#hx-psel')) && (await txt(p, '#hx-prep .hx-pw')) === '', [await p.inputValue('#vsel'), await txt(p, '#hx-prep .hx-pw')]);
      // sayfa yenilenince durum diskten okunur
      const n0 = w.ttsReqs.length;
      await openApproval(p); await waitPs(p, '^Hazır: ' + N);
      ok('O5 sayfa yenilenince durum diskten okunur: “Hazır”, yeni istek yok', w.ttsReqs.length === n0 && !(await vis(p, '#hx-pgo')), [n0, w.ttsReqs.length]);
      ok('O5 seçilen bulut sesi yenilemeden sonra da seçili (tercih saklı)', (await p.inputValue('#vsel')) === '__claude__' && (await txt(p, '#hx-prep .hx-pw')) === '', await p.inputValue('#vsel'));
      // ayarlarda ses değişince eski dosyalar o sese ait olmadığı için durum “hazır değil”e döner
      await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]');
      await p.click('#hx-nav-ses'); await p.selectOption('#hx-voice', 'Puck'); await waitTxt(p, '#hx-vstate', 'Ses kaydedildi: Puck');
      await waitPs(p, '^Hazır değil: ' + N);
      ok('O5 ses Kore → Puck olunca durum “Hazır değil” (hazır sesler Kore’ye ait; dosyalar silinmedi)', files().length === N && (await vis(p, '#hx-pgo')), files().length);
      await p.selectOption('#hx-voice', 'Kore'); await waitTxt(p, '#hx-vstate', 'Ses kaydedildi: Kore'); await waitPs(p, '^Hazır: ' + N);
      ok('O5 Kore’ye dönülünce yeniden “Hazır” (yeniden üretim yok)', w.ttsReqs.length === n0 && !(await vis(p, '#hx-pgo')), [n0, w.ttsReqs.length]);
      await closeSettings(p);
    });

    // ---- O6: durdurma/sürdürme, ekrandan çıkınca süren iş, sınır, hata, silme ----
    const clearAll = async () => { await w.core.rpc('ttsCacheClear', []); };
    await sec('O6a', async () => {
      await clearAll(); await openApproval(p); await waitPs(p, '^Hazır değil: ' + N);
      w.ttsReqs.length = 0; w.tts.delay = 250;
      await p.click('#hx-pgo');
      await p.waitForFunction(() => { const m = /Hazırlanıyor: (\d+) \//.exec((document.querySelector('#hx-prep .hx-ps') || {}).textContent || ''); return !!m && +m[1] >= 4; }, null, { timeout: 30000 });
      await p.click('#hx-pstop');
      await waitPs(p, '^Durduruluyor… \\d+ / ' + N, 3000);
      await waitPs(p, '^Kısmen hazır: \\d+ / ' + N + ' parça kayıtlı', 15000);
      const k = +/Kısmen hazır: (\d+)/.exec(await ps(p))[1], r1 = w.ttsReqs.length;
      await sleep(900);
      ok('O6 “Durdur”: süren istekler bitirilir, yenisi başlamaz; kayıtlı parça sayısı doğru', w.ttsReqs.length === r1 && k >= 4 && k < N && files().length === k && r1 === k, [k, r1, files().length, w.ttsReqs.length]);
      ok('O6 durunca “Devam et” ve “Sil” görünür; “Durdur” gizli; çubuk kalır', (await txt(p, '#hx-pgo')) === 'Devam et' && await vis(p, '#hx-pgo') && await vis(p, '#hx-pdel') && !(await vis(p, '#hx-pstop')) && await vis(p, '.hx-pb'));
      w.tts.delay = 0;
      await p.click('#hx-pgo'); await waitPs(p, '^Hazır: ' + N, 60000);
      ok('O6 “Devam et” yalnızca eksikleri üretti: toplam istek = parça sayısı, yinelenen yok', w.ttsReqs.length === N && new Set(w.ttsReqs.map((r) => r.text)).size === N && files().length === N, [w.ttsReqs.length, N, files().length]);
    });
    await sec('O6b', async () => {
      await clearAll(); await openApproval(p); await waitPs(p, '^Hazır değil: ' + N);
      w.ttsReqs.length = 0; w.tts.delay = 200;
      await p.click('#hx-pgo');
      await p.waitForFunction(() => { const m = /Hazırlanıyor: (\d+) \//.exec((document.querySelector('#hx-prep .hx-ps') || {}).textContent || ''); return !!m && +m[1] >= 3; }, null, { timeout: 30000 });
      await p.click('#hm'); await p.waitForSelector('[data-row]');
      await sleep(700);
      const mid = files().length;
      await p.click('[data-row="' + TOPIC + '"] button'); await p.waitForSelector('#hx-prep .hx-ps');
      await waitPs(p, '^(Hazırlanıyor|Hazır:)', 10000);
      const t1 = await ps(p);
      ok('O6 onay ekranından çıkılınca iş arka planda sürer; geri dönünce ilerleme gösterilir', mid > 3 && /^(Hazırlanıyor: \d+ \/ |Hazır: )/.test(t1), [mid, t1]);
      await waitPs(p, '^Hazır: ' + N, 60000);
      ok('O6 iş ekran değişse de tek seferde bitti: toplam istek = parça sayısı', w.ttsReqs.length === N && files().length === N, [w.ttsReqs.length, N, files().length]);
      w.tts.delay = 0;
    });
    await sec('O6c', async () => {
      await clearAll(); await openApproval(p); await waitPs(p, '^Hazır değil: ' + N);
      await p.evaluate(() => { window.__hxPrep.waitMs = 700; });
      w.ttsReqs.length = 0;
      w.tts.fail = (n) => (n <= 6 ? { status: 429, body: { error: { message: 'Too many requests per minute', status: 'RESOURCE_EXHAUSTED' } } } : null);
      await p.click('#hx-pgo');
      await waitPs(p, 'sağlayıcı sınırına takıldı, \\d+ sn bekleniyor', 20000);
      ok('O6 istek sınırına takılınca “bekleniyor” yazar; hata gibi görünmez', !(await p.evaluate(() => document.querySelector('#hx-prep .hx-pw').classList.contains('hx-bad'))));
      await waitPs(p, '^Hazır: ' + N, 60000);
      ok('O6 sınır geçince kaldığı yerden bitti: tüm parçalar kayıtlı; ilk altı istek reddedilmişti', files().length === N && w.ttsReqs.length >= N + 3 && w.ttsReqs.length <= N + 6, [files().length, w.ttsReqs.length, N]);
      w.tts.fail = null;
    });
    await sec('O6d', async () => {
      await clearAll(); await openApproval(p); await waitPs(p, '^Hazır değil: ' + N);
      w.ttsReqs.length = 0;
      w.tts.fail = { status: 401, body: { error: { message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } } };
      await p.click('#hx-pgo');
      await p.waitForFunction(() => document.querySelector('#hx-prep .hx-pw').classList.contains('hx-bad'), null, { timeout: 15000 });
      const e1 = await txt(p, '#hx-prep .hx-pw');
      ok('O6 anahtar reddedilince: kırmızı hata, neden ve çözüm yazar; en çok iki istek; dosya yok', /kabul edilmedi/.test(e1) && /Google anahtarı kabul edilmedi; Ayarlar’dan kontrol edin\./.test(e1) && w.ttsReqs.length <= 2 && w.ttsReqs.length >= 1 && files().length === 0, [e1, w.ttsReqs.length]);
      ok('O6 hatadan sonra “Şimdi hazırla” yeniden kullanılabilir; çubuk ve Durdur gizli', await vis(p, '#hx-pgo') && (await txt(p, '#hx-pgo')) === 'Şimdi hazırla' && !(await vis(p, '#hx-pstop')));
      w.tts.fail = { status: 429, body: { error: { message: 'You exceeded your current quota, please check your plan and billing details.', status: 'RESOURCE_EXHAUSTED' } } };
      await p.click('#hx-pgo');
      await p.waitForFunction(() => /Bugünkü ses hakkı doldu/.test(document.querySelector('#hx-prep .hx-pw').textContent), null, { timeout: 15000 });
      ok('O6 kota bitince: günlük ücretsiz hak ve ne zaman yenileneceği yazıyor', /10\.00-11\.00/.test(await txt(p, '#hx-prep .hx-pw')), await txt(p, '#hx-prep .hx-pw'));
      w.tts.fail = null;
      fs.rmSync(sesDir, { recursive: true, force: true }); fs.writeFileSync(sesDir, 'dosya');
      await p.click('#hx-pgo');
      await p.waitForFunction(() => /diske kaydedilemedi/.test(document.querySelector('#hx-prep .hx-pw').textContent), null, { timeout: 15000 });
      const e3 = await txt(p, '#hx-prep .hx-pw');
      ok('O6 diske yazılamazsa: “Ses diske kaydedilemedi…” ve boş yer önerisi', /Ses diske kaydedilemedi/.test(e3) && /Bilgisayarda boş yer kalmamış olabilir/.test(e3), e3);
      fs.rmSync(sesDir, { force: true });
      w.ttsReqs.length = 0;
      await p.click('#hx-pgo'); await waitPs(p, '^Hazır: ' + N, 60000);
      ok('O6 sorun giderilince hata satırı kalkar ve hazırlık tamamlanır', files().length === N && !(await p.evaluate(() => document.querySelector('#hx-prep .hx-pw').classList.contains('hx-bad'))), [files().length, N]);
    });
    await sec('O6e', async () => {
      await w.core.rpc('ttsSpeak', [{ text: 'Başka bir metin, başka bir seminerden.' }]);
      const total = files().length;
      await p.click('#hx-pdel');
      ok('O6 silme önce onay ister (“Emin misiniz? Sil”); hiçbir şey silinmez', (await txt(p, '#hx-pdel')) === 'Emin misiniz? Sil' && files().length === total && total === N + 1, [total, N]);
      await sleep(4400);
      ok('O6 onay süresi dolunca düğme eski haline döner; dosyalar yerinde', (await txt(p, '#hx-pdel')) === 'Bu seminerin seslerini sil' && files().length === total);
      await p.click('#hx-pdel'); await p.click('#hx-pdel');
      await waitPs(p, '^Hazır değil: ' + N);
      ok('O6 ikinci basışta yalnızca bu seminerin sesleri silindi; başka ses korundu', files().length === 1 && !(await vis(p, '#hx-pdel')) && await vis(p, '#hx-pgo'), files().length);
    });

    // ---- O7: hazır seslerle seminer baştan sona çalınır: sağlayıcıya tek istek gitmez; sonra anahtar silinse de çalar ----
    await sec('O7', async () => {
      await clearAll(); await openApproval(p); await waitPs(p, '^Hazır değil: ' + N);
      w.tts.delay = 0; w.tts.ms = 120; w.ttsReqs.length = 0;
      await p.click('#hx-pgo'); await waitPs(p, '^Hazır: ' + N, 60000);
      if ((await p.inputValue('#vsel')) !== '__claude__') await p.click('#hx-psel');
      ok('O7 seminer hazır (' + N + ' parça) ve Ses listesinde bulut sesi seçili', files().length === N && (await p.inputValue('#vsel')) === '__claude__', [files().length, await p.inputValue('#vsel')]);
      w.ttsReqs.length = 0;
      const stats = () => p.evaluate(() => Object.assign({}, window.__hx.ttsStats));
      const spoken = () => p.evaluate(() => window.__spoken || []);
      await p.evaluate(() => { window.__spoken = []; });
      const s0 = await stats();
      await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 15000 });
      const quizzes = pk.slides.filter((s) => s.k === 'quiz'), kinds = ['timeout', 'wrong', 'correct', 'wrong'], head = { timeout: 'Süre doldu.', wrong: 'Yanlış cevap.', correct: 'Doğru!' }, seen = [];
      ok('O7 seminer paketinde 4 quiz var', quizzes.length === 4, quizzes.length);
      for (let qi = 0; qi < quizzes.length; qi++) {
        const q = quizzes[qi];
        for (let g = 0; g < 40 && !(await p.$('.opt')); g++) { if (await p.$('#st')) await T.ileri(p); await sleep(40); }
        await p.waitForFunction((o) => { const a = [...document.querySelectorAll('.opt')].map((b) => b.textContent); return a.length === o.length && a.every((t, i) => t === o[i]); }, q.o, { timeout: 60000 });
        await p.waitForFunction(() => /^\d+$/.test((document.getElementById('tt') || {}).textContent || ''), null, { timeout: 60000 });
        if (kinds[qi] === 'wrong') await p.evaluate((j) => document.querySelector('.opt[data-j="' + j + '"]').click(), (q.a + 1) % q.o.length);
        if (kinds[qi] === 'correct') await p.evaluate((j) => document.querySelector('.opt[data-j="' + j + '"]').click(), q.a);
        await p.waitForFunction(() => { const e = document.getElementById('ex'); return !!e && e.textContent.length > 0; }, null, { timeout: 30000 });
        const ex = await txt(p, '#ex');
        seen.push(ex.startsWith(head[kinds[qi]] + ' ' + q.e.slice(0, 25)));
      }
      await p.waitForSelector('#rs', { timeout: 60000 });
      await sleep(300);
      const s1 = await stats();
      ok('O7 üç sonuç da görüldü (süre doldu, yanlış, doğru): açıklama metni ekranda, doğru başlıkla', seen.length === 4 && seen.every(Boolean), seen);
      ok('O7 seminer baştan sona bulut sesiyle çalındı: Gemini’ye tek istek gitmedi', w.ttsReqs.length === 0, w.ttsReqs.slice(0, 3).map((r) => r.text));
      ok('O7 sesler diskten geldi: her getirme bir hazır dosyadan; en az 15 parça çalındı', s1.fetched - s0.fetched === s1.disk - s0.disk && s1.disk - s0.disk >= 15 && s1.played - s0.played >= 15, [s0, s1]);
      ok('O7 cihaz sesi kullanılmadı, uyarı şeridi kapalı, CSP ihlali yok', (await spoken()).length === 0 && await p.evaluate(() => document.getElementById('hx-banner').hidden) && (await p.evaluate(() => window.__csp)).length === 0, [await spoken(), await p.evaluate(() => window.__csp)]);
      // internet ve anahtar yokken de çalar
      w.core.api.keyClear('gemini');
      w.tts.fail = { status: 500, body: { error: { message: 'kapalı' } } };
      await openApproval(p);
      ok('O7 anahtar silinince hazırlık kutusu hâlâ “Hazır” diyor (sesler diskte)', /^Hazır: /.test(await ps(p)) && !(await vis(p, '#hx-pgo')) && (await p.inputValue('#vsel')) === '__claude__', [await ps(p), await p.inputValue('#vsel')]);
      await p.evaluate(() => { window.__spoken = []; });
      w.ttsReqs.length = 0;
      const s2 = await stats();
      await p.click('#go'); await p.waitForSelector('#st', { timeout: 15000 });
      await p.waitForFunction((n) => window.__hx.ttsStats.played >= n + 4, s2.played, { timeout: 30000 });
      ok('O7 Google anahtarı silinmiş ve sunucu kapalıyken de seminer bulut sesiyle başlar: istek yok, uyarı yok, cihaz sesi yok', w.ttsReqs.length === 0 && await p.evaluate(() => document.getElementById('hx-banner').hidden) && (await spoken()).length === 0, [w.ttsReqs.length, await spoken()]);
      await p.click('#st'); await p.waitForSelector('.wkc');
      w.tts.fail = null;
    });

    // ---- O8: ayarlarda ses önbelleği ----
    await sec('O8', async () => {
      await w.core.api.keySet('gemini', GKEY);
      await openApproval(p); await waitPs(p, '^Hazır: ' + N);
      const n = files().length;
      await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-nav-ses'); 
      await p.waitForFunction(() => /ses dosyası ·/.test(document.getElementById('hx-cinfo').textContent), null, { timeout: 8000 });
      ok('O8 ayarlarda ses önbelleği: dosya sayısı ve boyut yazar; silme düğmesi açık', new RegExp('^' + n + ' ses dosyası · [\\d.]+ MB$').test(await txt(p, '#hx-cinfo')) && !(await p.isDisabled('#hx-cclear')), [n, await txt(p, '#hx-cinfo')]);
      await p.click('#hx-cclear');
      ok('O8 “Tüm hazır sesleri sil” önce onay ister; hiçbir şey silinmez', (await txt(p, '#hx-cclear')) === 'Emin misiniz? Hepsini sil' && files().length === n);
      await p.click('#hx-cclear'); await waitTxt(p, '#hx-cinfo', 'ses dosyası silindi');
      ok('O8 ikinci basışta tüm hazır sesler silindi; kaç dosya silindiği yazar', files().length === 0 && (await txt(p, '#hx-cinfo')) === n + ' ses dosyası silindi.', [files().length, await txt(p, '#hx-cinfo')]);
      await waitPs(p, '^Hazır değil: ' + N);
      ok('O8 arkadaki onay ekranı da yenilendi: “Hazır değil”, “Şimdi hazırla” geri geldi', await vis(p, '#hx-pgo'));
      await closeSettings(p); await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); ok('O8 Ayarlar en son bakılan bölümle açılır', await p.isVisible('#hx-cache'));
      await p.waitForFunction(() => /Kayıtlı ses yok\./.test(document.getElementById('hx-cinfo').textContent), null, { timeout: 8000 });
      ok('O8 pencere yeniden açılınca “Kayıtlı ses yok.”; silme düğmesi kapalı', await p.isDisabled('#hx-cclear'));
      await closeSettings(p);
    });

    // ---- O9: yerleşik konu (Sevr) de aynı şekilde hazırlanır ve hiç istek atmadan çalınır ----
    await sec('O9', async () => {
      w.core.api.keySet('gemini', GKEY);
      await clearAll(); w.tts.delay = 0; w.tts.ms = 120; w.ttsReqs.length = 0;
      await openApproval(p, 'sevr'); await waitPs(p, '^Hazır değil: \\d+ ses parçası');
      const N2 = +/^Hazır değil: (\d+)/.exec(await ps(p))[1];
      ok('O9 yerleşik konuda da hazırlık kutusu var (' + N2 + ' parça); anahtar kayıtlı olduğundan “Şimdi hazırla” görünür', N2 > 20 && await vis(p, '#hx-pgo'), N2);
      await p.click('#hx-pgo'); await waitPs(p, '^Hazır: ' + N2, 60000);
      ok('O9 yerleşik konu hazırlandı: istek sayısı = parça sayısı; diskte aynı sayıda dosya', w.ttsReqs.length === N2 && new Set(w.ttsReqs.map((r) => r.text)).size === N2 && files().length === N2, [w.ttsReqs.length, N2, files().length]);
      if ((await p.inputValue('#vsel')) !== '__claude__') await p.click('#hx-psel');
      w.ttsReqs.length = 0;
      const stats = () => p.evaluate(() => Object.assign({}, window.__hx.ttsStats));
      await p.evaluate(() => { window.__spoken = []; });
      const s0 = await stats(), qn = +/(\d+) bilgi sorusu/.exec(await txt(p, '#app'))[1];
      await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 15000 });
      let prev = '';
      for (let qi = 0; qi < qn; qi++) {
        for (let g = 0; g < 80 && !(await p.$('.opt')); g++) { if (await p.$('#st')) await T.ileri(p); await sleep(40); }
        await p.waitForFunction((pv) => { const a = [...document.querySelectorAll('.opt')].map((b) => b.textContent).join('|'); return !!a && a !== pv; }, prev, { timeout: 60000 });
        prev = await p.evaluate(() => [...document.querySelectorAll('.opt')].map((b) => b.textContent).join('|'));
        await p.waitForFunction(() => /^\d+$/.test((document.getElementById('tt') || {}).textContent || ''), null, { timeout: 60000 });
        if (qi > 0) await p.evaluate((j) => { const b = document.querySelector('.opt[data-j="' + j + '"]'); if (b) b.click(); }, qi - 1);
        await p.waitForFunction(() => { const e = document.getElementById('ex'); return !!e && e.textContent.length > 0; }, null, { timeout: 30000 });
      }
      await p.waitForSelector('#rs', { timeout: 60000 }); await sleep(300);
      const s1 = await stats();
      ok('O9 Sevr seminerinin tamamı (' + qn + ' quiz dahil) hazır seslerle çalındı: Gemini’ye tek istek gitmedi', w.ttsReqs.length === 0 && qn >= 2, [w.ttsReqs.length, qn, w.ttsReqs.slice(0, 2).map((r) => r.text)]);
      ok('O9 her getirme hazır dosyadan geldi; cihaz sesi ve uyarı yok', s1.fetched - s0.fetched === s1.disk - s0.disk && s1.disk - s0.disk >= 15 && (await p.evaluate(() => (window.__spoken || []).length)) === 0 && await p.evaluate(() => document.getElementById('hx-banner').hidden), [s0, s1]);
    });
    // @@SECTIONS-END@@
  } catch (e) { ok('BEKLENMEYEN HATA (O): ' + String(e.message).split('\n')[0], false, String(e.stack).split('\n').slice(0, 4)); } finally {
    for (const x of [bm, bs]) { try { if (x) await x.close(); } catch (e) { /* kapalı */ } }
    try { await c.close(); } catch (e) { /* kapalı */ }
    try { await w.close(); } catch (e) { /* kapalı */ }
  }
};
