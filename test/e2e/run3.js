'use strict';
// G: mikrofonlu soru (kayıt → WAV → yazıya çevirme → cevap) · H: sessizlik, izin reddi, çeviri hataları
module.exports = async function (T) {
  const { ok, ONLY, txt, waitTxt, KEY, sleep, chromium, flags, silentWav, newCtx, open } = T;
  const p = T.p, w = T.w;
  const startSem = async (page) => { await page.click('[data-row="soy"] button'); await page.waitForSelector('#go'); await page.click('#go'); await page.waitForSelector('#sk', { timeout: 10000 }); };

  if (ONLY.includes('G')) {
    await startSem(p); await T.toEnd(p); await p.click('#qb');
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
    await p.click('#rs');
    await p.waitForSelector('.wkc');
  }
};
