'use strict';
// D: paket hazırlama · E: video arama ve denetimi · F: onay, seminer ve yazılı soru
module.exports = async function (T) { await paket(T); await mikrofon(T); };

async function paket(T) {
  const { ok, ONLY, txt, waitTag, waitTxt, readJson, KEY, sleep } = T;
  const until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { const v = fn(); if (v) return v; await sleep(50); } return null; };
  const p = T.p, w = T.w;

  if (ONLY.includes('D')) {
    const before = readJson(w, 'packages/soy');
    await p.click('[data-row="soy"] button'); await waitTag(p, 'Onay ekranı');
    ok('D hazır paket açıldı (onay ekranı, “Yeniden hazırla” düğmesi var)', !!(await p.$('#rg')));
    const n0 = w.log.length;
    await p.click('#rg'); await waitTag(p, 'Paket hazırlama', 5000); await waitTag(p, 'Onay ekranı', 60000);
    const after = readJson(w, 'packages/soy'), calls = w.log.slice(n0);
    ok('D yeni hazırlanan pakette iki eşitlik bozma cümlesi var', ((after.slides[after.slides.length - 1] || {}).tb || []).length === 2, after.slides[after.slides.length - 1]);
    ok('D yeni paket yazıldı (sürüm değişti)', after && after.pkgAt !== before.pkgAt, [before && before.pkgAt, after && after.pkgAt]);
    ok('D üç yapay zekâ çağrısı: slayt, quiz, kaynak denetimi', calls.length === 3 && /SLAYTLARINI/.test(calls[0].input) && /BİLGİ SORULARI VE DİĞER/.test(calls[1].input) && /titiz bir kaynak/.test(calls[2].input), calls.map((c) => c.head));
    ok('D hepsi güçlü model, JSON kipinde, anahtarla', calls.every((c) => c.model === 'gpt-6.3-astra' && c.json && c.auth === 'Bearer ' + KEY), calls.map((c) => [c.model, c.json, c.auth]));
    ok('D paket yapısı: video durağı, 4 quiz, kapanış', after.slides.filter((s) => s.k === 'video').length === 1 && after.slides.filter((s) => s.k === 'quiz').length === 4 && after.slides[after.slides.length - 1].k === 'end', after.slides.map((s) => s.k || 'c').join(','));
    ok('D yapay zekâ “metne göre” yazsa bile pakette kalmadı; talimatta yasak yazılı', !/metne göre/i.test(JSON.stringify(after.slides)) && /Kaynağı ANMA/.test(calls[0].input) && /Kaynağı ANMA/.test(calls[1].input));
    ok('D denetim: sorun kalmadı', after.chk && after.chk.hard.length === 0, after.chk);
    const st = readJson(w, 'status/soy');
    ok('D durum belgesi yeni paket sürümüyle', st && st.pkgAt === after.pkgAt);
    ok('D onay ekranında PDF kaynak metni ve denetim notu', /Pakete alınmayanlar/.test(await txt(p, '#app')) && /Sayfa 413|Tanrı Dağları|Mondros/.test(await txt(p, '.src')));
  }

  if (ONLY.includes('E')) {
    const n0 = w.log.length;
    await p.click('#vf'); await p.waitForSelector('#vres input[name=vc]', { timeout: 20000 });
    const labels = await p.$$eval('#vres label.c', (els) => els.map((e) => e.textContent));
    const hrefs = await p.$$eval('#vres label.c a', (els) => els.map((e) => e.href));
    ok('E yalnızca var olan 2 video listelendi (uydurma olan elendi)', labels.length === 2, labels);
    ok('E başlık ve kanal YouTube’dan doğrulanan gerçek bilgiler', /Gerçek Başlık Bir \(TRT Belgesel\)/.test(labels[0]) && /Gerçek Başlık İki \(Üniversite Kanalı\)/.test(labels[1]), labels);
    ok('E kısa bağlantı tam adrese çevrildi', hrefs[1] === 'https://www.youtube.com/watch?v=goodvideo02', hrefs);
    ok('E ilk aday seçili ve bağlantı kutusunda', (await p.inputValue('#vu')) === 'https://www.youtube.com/watch?v=goodvideo01');
    const req = w.log[w.log.length - 1];
    ok('E arama isteği web aramalı ve JSON kipsiz', w.log.length === n0 + 1 && req.tools && req.tools[0].type === 'web_search' && !req.json, req);
    const st = await until(() => { const s = readJson(w, 'status/soy'); return s && s.cands && s.cands.length === 2 ? s : null; });
    ok('E adaylar durum belgesine yazıldı', !!st, readJson(w, 'status/soy'));
    // hepsi uydurma ise
    w.ai.videos = [{ title: 'x', url: 'https://www.youtube.com/watch?v=fakevideo03', channel: 'y', why: 'z' }];
    await p.click('#vf'); await waitTxt(p, '#vres', 'Uygun aday bulunamadı');
    ok('E hepsi uydurmaysa “uygun aday bulunamadı” (elle yapıştırma)', true);
    w.ai.videos = null;
    // denetim ağı yoksa (oEmbed 503) adaylar elenmez
    w.mock.on('oembed', (req, res) => require('../mockprov').send(res, 503, 'x'));
    await p.click('#vf'); await p.waitForSelector('#vres input[name=vc]', { timeout: 20000 });
    ok('E denetlenemezse adaylar korunur', (await p.$$('#vres input[name=vc]')).length === 3);
    w.mock.on('oembed', (req, res) => {
      const { send } = require('../mockprov');
      if (/goodvideo01/.test(req.url)) return send(res, 200, { title: 'Gerçek Başlık Bir', author_name: 'TRT Belgesel' });
      if (/goodvideo02/.test(req.url)) return send(res, 200, { title: 'Gerçek Başlık İki', author_name: 'Üniversite Kanalı' });
      return send(res, 404, 'Not Found');
    });
    await p.click('#vf'); await p.waitForFunction(() => document.querySelectorAll('#vres input[name=vc]').length === 2, null, { timeout: 20000 });
  }

  if (ONLY.includes('F')) {
    await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 10000 });
    const st = await until(() => { const s = readJson(w, 'status/soy'); return s && s.ap ? s : null; });
    const pk = readJson(w, 'packages/soy');
    ok('F onay kaydı: seçilen video ve paket sürümü', st && st.ap.vid === 'https://www.youtube.com/watch?v=goodvideo01' && st.ap.pkgAt === pk.pkgAt, st && st.ap);
    ok('F yeni hazırlanan pakette soru-cevap da var; uydurma sayılı ve kaynağı anan elenmiş', pk.sc && pk.sc.length === 6 && !/987654|etne göre/.test(JSON.stringify(pk.sc)), pk.sc);
    ok('F anlatım cihaz sesiyle okundu', (await p.evaluate(() => (window.__spoken || []).length)) >= 1);
    ok('F seminer sürerken “Soru sor” ve “Atla” yok, Durdur var', !(await p.$('#qb')) && !(await p.$('#sk')) && !!(await p.$('#st')));
    await T.toEnd(p); await p.click('#qb'); await p.fill('#qi', 'Kurtuluş Savaşı ne zaman başladı?'); await p.click('#qs');
    await waitTxt(p, '#qa2', 'Bu olay 1919');
    const last = w.log[w.log.length - 1], ans = await txt(p, '#qa2');
    ok('F yazılı soru: cevap ekranda', /1919/.test(await txt(p, '#qa2')));
    ok('F soru isteği düz metin, kaynak bağlamı ve soru içeriyor', !last.json && /SORU: Kurtuluş Savaşı ne zaman başladı\?/.test(last.input) && /SEMİNERDE ANLATILANLAR/.test(last.input) && /PDF METNİ/.test(last.input), last.head);
    ok('F cevap cihaz sesiyle okundu', await p.evaluate(() => (window.__spoken || []).some((t) => /1919/.test(t))));
    ok('F “Soruları bitir” ile soru kutusu kapanır; cevapta “metne göre” geçmez', await (async () => { await p.click('#qc'); return !(await p.$('#qa')) && !/metne göre/i.test(ans); })());
    await p.click('#rs');
    await p.waitForSelector('.wkc');
    ok('F onaylı konu ana ekranda “Seminere başla”', /Seminere başla/.test(await txt(p, '[data-row="soy"] button')));
  }
}

// G: mikrofonlu soru (kayıt → WAV → yazıya çevirme → cevap) · H: sessizlik, izin reddi, çeviri hataları
async function mikrofon(T) {
  const { ok, ONLY, txt, waitTxt, KEY, sleep, chromium, flags, silentWav, newCtx, open } = T;
  const p = T.p, w = T.w;
  const startSem = async (page) => { await page.click('[data-row="soy"] button'); await page.waitForSelector('#go'); await page.click('#go'); await page.waitForSelector('#st', { timeout: 10000 }); };

  if (ONLY.includes('G')) {
    ok('G sesli soru açık gelir', w.core.settings.get().mikrofon === true && w.core.settings.get().soruAI === true); await p.click('#hx-open'); await p.click('#hx-nav-hak'); ok('G ayar sesin nereye gideceğini söyler', await p.isChecked('#hx-sai1') && await p.isChecked('#hx-mik') && /ses kaydı yazıya çevrilmek için yapay zekâ sağlayıcısına gider/.test(await txt(p, '#hx-p-hak')) && /18 yaşından küçük/.test(await txt(p, '#hx-p-hak')));
    await p.uncheck('#hx-mik'); await waitTxt(p, '#hx-mikst', 'Kapatıldı'); await p.click('#hx-close');
    await startSem(p); await T.toEnd(p); await p.click('#qb');
    // kapatılınca: düğme yok, tarayıcının ses tanıması görünmez, kayıt istenmez, çekirdek de reddeder
    ok('G mikrofon kapatılınca: düğme yok, yalnızca yazarak', !(await p.$('#qm')) && !!(await p.$('#qi')) && /merak ettiğinizi yazarak sorun/.test(await txt(p, '#qa')) && !/mikrofon/i.test(await txt(p, '#qa')), await txt(p, '#qa'));
    ok('G kapalıyken ses tanıma sayfada yok, çekirdek sesi göndermez', await p.evaluate(async () => window.SpeechRecognition === undefined && window.webkitSpeechRecognition === undefined && (await window.host.rpc('sttTranscribe', [{ audio: new Uint8Array([1, 2, 3]), mime: 'audio/wav' }])).error.code === 'mic_off') && !(w.transcribeReqs || 0));
    await p.click('#hx-open'); await p.click('#hx-sys-open'); ok('G sistem kontrolünde mikrofon denemesi de gizli', !(await p.isVisible('#hx-sys-mic')) && await p.isVisible('#hx-sys-spk')); await p.click('#hx-nav-hak'); ok('G ayar kapalı görünür', !(await p.isChecked('#hx-mik')) && /ses kaydı alınmaz, hiçbir yere gönderilmez/.test(await txt(p, '#hx-p-hak')));
    await p.check('#hx-mik'); await waitTxt(p, '#hx-mikst', 'Açıldı'); await p.click('#hx-close'); ok('G ayar kaydedildi', w.core.settings.get().mikrofon === true); await p.click('#qc'); await p.click('#qb'); await p.waitForSelector('#qm');
    const t0 = w.transcribeReqs || 0;
    await p.click('#qm');
    await p.waitForFunction(() => { const m = document.querySelector('#ml'); return m && m.className === 'rec'; }, null, { timeout: 8000 });
    ok('G mikrofon açıkken “Mikrofon açık” göstergesi görünür', /Mikrofon açık/.test(await txt(p, '#ml')));
    ok('G düğme “Dinleniyor… (durdur)”', /Dinleniyor/.test(await txt(p, '#qm')));
    await p.waitForFunction(() => document.querySelector('#qi').value.length > 0, null, { timeout: 25000 });
    ok('G konuşma kendiliğinden bitti ve yazıya çevrildi', (await p.inputValue('#qi')) === w.ai.transcript, await p.inputValue('#qi'));
    await waitTxt(p, '#qa2', 'Bu olay 1919', 15000);
    ok('G cevap geldi', /1919/.test(await txt(p, '#qa2')));
    ok('G gösterge kapandı, düğme eski haline döndü', (await txt(p, '#ml')) === '' && (await txt(p, '#qm')) === 'Mikrofon');
    ok('G tam bir çeviri isteği gitti', (w.transcribeReqs || 0) === t0 + 1, [t0, w.transcribeReqs]);
    const e = w.lastAudio, raw = e.raw.toString('latin1');
    ok('G ses 16 kHz WAV olarak gitti', /RIFF/.test(raw) && /WAVE/.test(raw) && /filename="ses\.wav"/.test(raw) && e.raw.length > 20000, [e.raw.length, raw.slice(0, 300)]);
    ok('G model, dil ve anahtar doğru', /name="model"\r\n\r\ngpt-transcribe/.test(raw) && /name="languages\[\]"\r\n\r\ntr/.test(raw) && e.headers.authorization === 'Bearer ' + KEY, e.headers.authorization);
    const wavBytes = e.raw.slice(e.raw.indexOf('RIFF'));
    const sr = wavBytes.readUInt32LE(24), ch = wavBytes.readUInt16LE(22), bits = wavBytes.readUInt16LE(34);
    ok('G WAV başlığı: 16000 Hz, tek kanal, 16 bit', sr === 16000 && ch === 1 && bits === 16, [sr, ch, bits]);
    let peak = 0; for (let i = 44; i < Math.min(wavBytes.length - 1, 44 + 16000 * 2 * 3); i += 2) peak = Math.max(peak, Math.abs(wavBytes.readInt16LE(i)));
    ok('G kayıtta gerçekten ses var (ilk saniyelerde tepe değer yüksek)', peak > 3000, peak);
    // elle durdurma: ikinci basış kaydı bitirir
    await p.fill('#qi', ''); await p.click('#qm');
    await p.waitForFunction(() => { const m = document.querySelector('#ml'); return m && m.className === 'rec'; }, null, { timeout: 8000 });
    await p.click('#qm');
    await p.waitForFunction(() => { const m = document.querySelector('#ml'); return !m || m.className !== 'rec'; }, null, { timeout: 8000 });
    ok('G ikinci basış kaydı durdurur, gösterge kapanır', (await txt(p, '#ml')) === '');
    await p.waitForTimeout(500);
  }

  if (ONLY.includes('H')) {
    // H1 sessiz ortam: istek atılmaz
    const bs = await chromium.launch({ args: flags(silentWav) });
    try {
      const cs = await newCtx(bs, w); cs.grantPermissions && await cs.grantPermissions(['microphone']);
      const ps = await open(cs, w.url);
      await startSem(ps); await T.toEnd(ps); await ps.click('#qb');
      const t1 = w.transcribeReqs || 0;
      await ps.click('#qm'); await waitTxt(ps, '#qa2', 'Ses duyulmadı', 15000);
      ok('H sessiz ortam: “Ses duyulmadı”, sağlayıcıya istek atılmadı', (w.transcribeReqs || 0) === t1, [t1, w.transcribeReqs]);
      ok('H sessizlikte gösterge kapandı', (await txt(ps, '#ml')) === '' && (await txt(ps, '#qm')) === 'Mikrofon');
      await ps.close(); await cs.close();
    } finally { await bs.close(); }

    // H2 izin reddi ve mikrofon yok: tarayıcı API’si bilinen hatalarla reddeder
    for (const [errName, re, label] of [['NotAllowedError', /Mikrofon ya da ses tanıma çalışmadı[^]*şimdilik soruyu yazabilirsiniz/, 'izin verilmezse'], ['NotFoundError', /Mikrofon kullanılamadı; lütfen yazın/, 'mikrofon yoksa']]) {
      const cd = await T.browser.newContext({ viewport: { width: 1000, height: 900 }, locale: 'tr-TR' });
      await cd.addInitScript(require('./world').HOST_INIT);
      await cd.addInitScript((n) => { window.__hxSpeech = { noSpeechMs: 2500 }; if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('x', n)); const voices = [{ name: 'Yelda', lang: 'tr-TR' }]; Object.defineProperty(window, 'speechSynthesis', { value: { getVoices: () => voices, speak(u) { setTimeout(() => u.onend && u.onend({}), 5); }, cancel() {}, onvoiceschanged: null }, configurable: true }); window.SpeechSynthesisUtterance = function (t) { this.text = t; }; }, errName);
      const pd = await open(cd, w.url);
      await startSem(pd); await T.toEnd(pd); await pd.click('#qb'); await pd.click('#qm');
      await pd.waitForFunction((r) => new RegExp(r).test((document.querySelector('#qa2') || {}).textContent || ''), re.source, { timeout: 10000 });
      ok('H mikrofon ' + label + ': anlaşılır mesaj, düğme eski halinde', (await txt(pd, '#qm')) === 'Mikrofon' && (await txt(pd, '#ml')) === '', await txt(pd, '#qa2'));
      await pd.fill('#qi', 'yazılı soru'); await pd.click('#qs'); await waitTxt(pd, '#qa2', 'Bu olay', 15000);
      ok('H ' + label + ' yazılı soru yine çalışır', true);
      await pd.close(); await cd.close();
    }

    // H3 çeviri hatası: geçersiz anahtar
    await p.fill('#qi', '');
    w.ai.transcribeFail = { status: 401, body: { error: { message: 'Incorrect API key provided' } } };
    await p.click('#qm');
    await p.waitForFunction(() => { const m = document.querySelector('#ml'); return m && m.className === 'rec'; }, null, { timeout: 8000 });
    await p.waitForFunction(() => /anahtarı kabul edilmedi/.test((document.querySelector('#qa2') || {}).textContent || ''), null, { timeout: 25000 });
    ok('H ses çevirisinde anahtar reddedilirse gerçek neden gösterilir', /anahtarı kabul edilmedi/.test(await txt(p, '#qa2')), await txt(p, '#qa2'));
    ok('H aynı hata uyarı şeridine de düştü', await p.evaluate(() => !document.getElementById('hx-banner').hidden && /kabul edilmedi/.test(document.getElementById('hx-banner').textContent)));
    w.ai.transcribeFail = null;
    await p.evaluate(() => document.getElementById('hx-banner').hidden = true);
    // H4 konuşma anlaşılamadı (boş çeviri)
    w.ai.transcript = '';
    await p.click('#qm');
    await p.waitForFunction(() => /Ses duyulmadı/.test((document.querySelector('#qa2') || {}).textContent || ''), null, { timeout: 25000 });
    ok('H boş çeviri “ses duyulmadı” sayılır', true);
    w.ai.transcript = 'Kurtuluş Savaşı ne zaman başladı?';
    // yeniden kapatılınca düğme de kalkar
    await p.click('#hx-open'); await p.click('#hx-nav-hak'); await p.uncheck('#hx-mik'); await waitTxt(p, '#hx-mikst', 'Kapatıldı'); await p.click('#hx-close'); const son = w.transcribeReqs; await p.click('#qm'); await waitTxt(p, '#qa2', 'Mikrofonla soru kapalı'); await p.click('#qc'); await p.click('#qb');
    ok('H yeniden kapatılınca açık kalan düğme de kayıt yapmaz, sonra kalkar', !(await p.$('#qm')) && w.transcribeReqs === son && w.core.settings.get().mikrofon === false);
    await p.click('#rs');
    await p.waitForSelector('.wkc');
  }
}
