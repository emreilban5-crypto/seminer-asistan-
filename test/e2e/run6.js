'use strict';
// N: bulut sesi (Gemini konuşma sentezi): ayar ekranı, çalma, parçalama, önceden getirme, durdurma/değiştirme, hata ve cihaz sesine dönüş
const fs = require('fs');
const path = require('path');

module.exports = async function (T) {
  const { ok, ONLY, txt, waitTxt, sleep } = T;
  if (!ONLY.includes('N')) return;
  const w = T.w, p = T.p;
  const GKEY = 'AIza-test-VOICEKEY-24680';
  const HELLO = 'Merhaba! Bugünkü seminerimize hoş geldiniz. Birlikte ilginç bir hikâyeyi dinleyeceğiz.';
  const stats = () => p.evaluate(() => Object.assign({}, window.__hx.ttsStats));
  const reqs = () => w.ttsReqs;
  const spoken = () => p.evaluate(() => window.__spoken || []);
  // Çalınan sesler diske de kaydedilir (core/tts-cache.js); bu senaryo her adımda sağlayıcıya gidilmesini beklediği için o adımlardan önce diski boşaltır.
  const clearDisk = () => w.core.rpc('ttsCacheClear', []);
  w.ai.fail = null; w.ai.videos = null; w.tts.fail = null; w.tts.delay = 0; w.tts.ms = 300; w.ttsReqs.length = 0; w.ttsKeys.clear();
  const oa0 = w.mock.reqs('openai.responses').length;
  try { w.core.api.keyClear('gemini'); } catch (e) { /* zaten yoktu */ }
  w.core.settings.patch({ provider: 'openai', voice: { name: 'Kore' } });

  await p.goto(w.url); await p.waitForSelector('.wkc');
  if (await p.$('#term')) { await p.selectOption('#term', 'guz2026'); await p.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25); }
  await p.click('[data-row="soy"] button'); await p.waitForSelector('#vsel');
  const opts = await p.$$eval('#vsel option', (o) => o.map((x) => x.value));
  ok('N sayfadaki Ses listesinde “Bulut sesi” var (anahtar yokken de)', opts.includes('__claude__') && opts.includes('Yelda'), opts);

  // 1) anahtar yokken: istek gitmez, cihaz sesine dönülür, neden şeritte yazar
  await p.selectOption('#vsel', '__claude__');
  await p.evaluate(() => { window.__spoken = []; });
  await p.click('#vt');
  await waitTxt(p, '#hx-banner', 'Seçilen ses kullanılamadı', 8000);
  const fl = await txt(p, '#fl');
  ok('N anahtar yokken sunucuya istek gitmedi', reqs().length === 0, reqs().length);
  ok('N neden şeritte yazıyor (Google anahtarı gerekir)', /Google \(Gemini\) anahtarı gerekir/.test(await txt(p, '#hx-banner')), await txt(p, '#hx-banner'));
  ok('N sayfa cihaz sesine geçti ve metni cihaz sesiyle okudu', /cihaz sesine geçildi/.test(fl || '') && (await spoken()).some((t) => /Merhaba/.test(t)), [fl, await spoken()]);

  // 2) Ayarlar: ses anahtarı, ses seçimi, deneme
  await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-nav-ses'); 
  const vo = await p.$$eval('#hx-voice option', (o) => o.map((x) => x.value));
  ok('N ayarlar: 30 hazır ses, kayıtlı ses seçili, anahtar kutusu görünür', vo.length === 30 && (await p.inputValue('#hx-voice')) === 'Kore' && await p.isVisible('#hx-vkeybox'), [vo.length]);
  await p.fill('#hx-vkey', GKEY); await p.click('#hx-vkeysave'); await waitTxt(p, '#hx-vstate', 'yalnızca konuşma için');
  const sg = w.core.api.settingsGet();
  ok('N Google anahtarı kaydedildi, etkin sağlayıcı OpenAI kaldı, kutu gizlendi', sg.hasKey.gemini === true && sg.settings.provider === 'openai' && !(await p.isVisible('#hx-vkeybox')), [sg.hasKey, sg.settings.provider]);
  const kf = fs.readFileSync(path.join(w.dataDir, 'anahtarlar.json'), 'utf8');
  const leak = await p.evaluate((k) => document.documentElement.outerHTML.includes(k) || JSON.stringify(Object.assign({}, localStorage)).includes(k), GKEY);
  ok('N anahtar dosyada düz metin değil; sayfada ve yerel depolamada yok', !kf.includes('VOICEKEY') && !leak);
  ok('N ayar yanıtı anahtarı içermiyor', !JSON.stringify(await w.core.rpc('settingsGet', [])).includes('VOICEKEY'));

  await p.selectOption('#hx-voice', 'Puck'); await waitTxt(p, '#hx-vstate', 'Ses kaydedildi: Puck');
  ok('N seçilen ses kalıcı', w.core.settings.get().voice.name === 'Puck');
  await p.click('#hx-vtry'); await waitTxt(p, '#hx-vstate', 'Ses çalındı', 15000);
  const q1 = reqs()[0] || {};
  ok('N “Sesi dene”: tek istek; Puck, varsayılan model, doğru anahtar, ses biçimi, metin değişmeden', reqs().length === 1 && q1.voice === 'Puck' && q1.model === 'gemini-3.8-flash-tts' && q1.key === GKEY && q1.text === HELLO && q1.fmt && q1.fmt.type === 'audio', q1);
  ok('N üslup yönergesi gitti (öğretmen gibi, sıcak)', /teacher/.test(q1.style || ''), q1.style);
  ok('N ses gerçekten çalındı; blob: ses için CSP ihlali yok', (await stats()).played === 1 && (await p.evaluate(() => window.__csp)).length === 0, [await stats(), await p.evaluate(() => window.__csp)]);

  await p.click('#hx-vadv > summary'); await p.fill('#hx-m-tts', 'gemini-ozel-tts-1'); await p.click('#hx-vmsave'); await waitTxt(p, '#hx-vstate', 'Konuşma modeli kaydedildi');
  await p.click('#hx-vtry'); await waitTxt(p, '#hx-vstate', 'Ses çalındı', 15000);
  ok('N model adı değişince önbellek boşaldı; yeni istek yeni modelle gitti', reqs().length === 2 && reqs()[1].model === 'gemini-ozel-tts-1' && reqs()[1].voice === 'Puck', reqs().map((r) => [r.model, r.voice]));
  await p.fill('#hx-m-tts', 'bu model!'); await p.click('#hx-vmsave'); await waitTxt(p, '#hx-vstate', 'Geçersiz');
  ok('N geçersiz konuşma modeli adı reddedildi, kayıtlı ad değişmedi', w.core.settings.get().tts.gemini === 'gemini-ozel-tts-1' && await p.evaluate(() => document.getElementById('hx-vstate').classList.contains('hx-bad')));
  await p.click('#hx-vmreset'); await waitTxt(p, '#hx-vstate', 'Varsayılan konuşma modeli');
  ok('N varsayılana dön', w.core.settings.get().tts.gemini === 'gemini-3.8-flash-tts' && (await p.inputValue('#hx-m-tts')) === 'gemini-3.8-flash-tts');

  await p.click('#hx-nav-video'); await p.click('#hx-refd > summary'); await p.fill('#hx-referer', 'http://x.example'); await p.click('#hx-refsave'); await waitTxt(p, '#hx-refres', 'https://');
  ok('N Referer: https olmayan adres reddedildi', w.core.settings.get().referer === '' && await p.evaluate(() => document.getElementById('hx-refres').classList.contains('hx-bad')));
  await p.fill('#hx-referer', 'https://kurumunuz.org'); await p.click('#hx-refsave'); await waitTxt(p, '#hx-refres', 'Kaydedildi: https://kurumunuz.org');
  ok('N Referer kaydedildi', w.core.settings.get().referer === 'https://kurumunuz.org');
  await p.fill('#hx-referer', ''); await p.click('#hx-refsave'); await waitTxt(p, '#hx-refres', 'Kaydedildi \\(boş');
  ok('N Referer boşaltıldı (varsayılan davranış)', w.core.settings.get().referer === '');
  await p.click('#hx-close'); await p.waitForFunction(() => !document.querySelector('#hx-dlg[open]'));

  // 3) sayfanın kendi akışı: Bulut sesi seçili, çalar, cihaz sesi kullanılmaz
  await clearDisk(); w.ttsReqs.length = 0;
  await p.selectOption('#vsel', '__claude__');
  await p.evaluate(() => { window.__spoken = []; });
  const s0 = (await stats()).played;
  await p.click('#vt'); await p.waitForFunction((n) => window.__hx.ttsStats.played > n, s0, { timeout: 15000 });
  ok('N sayfadan “Sesi dene” bulut sesiyle çaldı, cihaz sesi kullanılmadı', reqs().length === 1 && reqs()[0].voice === 'Puck' && (await spoken()).length === 0, [reqs().length, await spoken()]);
  await p.evaluate(() => { window.__hx.ttsStats.fetched = 0; window.__hx.ttsStats.cached = 0; window.__hx.ttsStats.played = 0; });

  // 4) uzun metin: parçalama, sıradakini önceden getirme, bitince söz çözülür
  w.ttsReqs.length = 0; w.tts.ms = 800;
  const long = Array.from({ length: 12 }, (_, i) => 'Bu, ' + (i + 1) + '. cümledir ve yeterince uzundur, çünkü parçalama sınamasında uzun metin gerekir.').join(' ');
  const t0 = Date.now();
  const done = await p.evaluate(async (txt0) => { const t = await window.claude.use('tts'); try { await t.speak([{ text: txt0 }], { rate: 1 }); return 'ok'; } catch (e) { return e; } }, long);
  const took = Date.now() - t0, rq = reqs(), st = await stats();
  ok('N uzun metin bitince söz çözüldü', done === 'ok', done);
  ok('N metin ≤450 karakterlik parçalara bölündü, ilk parça kısa, hiçbir şey kaybolmadı', rq.length >= 3 && rq.length <= 6 && rq.every((r) => r.text.length <= 450) && rq[0].text.length <= 280 && rq.map((r) => r.text).join(' ') === long, rq.map((r) => r.text.length));
  ok('N her parça bir kez istendi ve çalındı', st.fetched === rq.length && st.played === rq.length, [st, rq.length]);
  ok('N sıradaki parça önceden getirildi (ilki çalarken), ikiden fazlası öne alınmadı', rq[1].at - rq[0].at < 450 && rq[2].at - rq[1].at > 500, rq.map((r) => r.at - rq[0].at));
  ok('N toplam süre parça sürelerinin toplamına yakın (boşluksuz)', took < rq.length * 800 + 2500, [took, rq.length]);

  // 5) durdurma ve değiştirme
  await clearDisk(); w.tts.ms = 800; w.ttsReqs.length = 0;
  const r1 = await p.evaluate(async (txt0) => {
    const t = await window.claude.use('tts'); const pr = t.speak([{ text: txt0 }], { rate: 1 }).then(() => 'ok', (e) => e);
    await new Promise((r) => setTimeout(r, 500)); const a = t.active(); await t.stop(); const res = await pr; return { a, b: t.active(), res };
  }, long);
  ok('N stop(): okuma durur, söz {stopped,stopped} ile reddedilir, active() false olur', r1.a === true && r1.b === false && r1.res.code === 'stopped' && r1.res.reason === 'stopped', r1);
  const n1 = reqs().length; await sleep(1500);
  ok('N durdurulduktan sonra yeni parça istenmedi', reqs().length === n1, [n1, reqs().length]);
  const r2 = await p.evaluate(async (txt0) => {
    const t = await window.claude.use('tts'); const a = t.speak([{ text: txt0 }], { rate: 1 }).then(() => 'ok', (e) => e);
    await new Promise((r) => setTimeout(r, 400)); const b = t.speak([{ text: 'Kısa bir cümle.' }], { rate: 1 }).then(() => 'ok', (e) => e); return { a: await a, b: await b };
  }, long);
  ok('N yeni okuma eskisini {stopped,replaced} ile değiştirir; yenisi tamamlanır', r2.a.code === 'stopped' && r2.a.reason === 'replaced' && r2.b === 'ok', r2);
  const rate = await p.evaluate(async () => {
    const t = await window.claude.use('tts'); const one = async (r) => { const s = performance.now(); await t.speak([{ text: 'Kısa bir cümle.' }], { rate: r }); return performance.now() - s; };
    await one(1); const a = await one(1), b = await one(2); return [Math.round(a), Math.round(b)];
  });
  ok('N hız ayarı çalma süresini değiştiriyor (2× daha kısa)', rate[1] < rate[0] * 0.8, rate);

  // 6) önbellek: aynı metin ikinci kez istenmez (bellekte); bellek boşalınca diskten gelir; ses/model gerçekten değişince yeniden istenir
  await clearDisk(); w.ttsReqs.length = 0; w.tts.ms = 300;
  await p.evaluate(async () => { const t = await window.claude.use('tts'); await t.speak([{ text: 'Önbellek denemesi.' }]); await t.speak([{ text: 'Önbellek denemesi.' }]); });
  const c1 = reqs().length, d1 = (await stats()).disk;
  await p.evaluate(async () => { window.dispatchEvent(new Event('hx-settings-changed')); const t = await window.claude.use('tts'); await t.speak([{ text: 'Önbellek denemesi.' }]); });
  ok('N aynı metin bellekten çalındı (tek istek); bellek boşalınca diskten geldi, sağlayıcıya gidilmedi', c1 === 1 && reqs().length === 1 && (await stats()).disk === d1 + 1, [c1, reqs().length, d1, (await stats()).disk]);
  w.core.settings.patch({ voice: { name: 'Zephyr' } });
  await p.evaluate(async () => { window.dispatchEvent(new Event('hx-settings-changed')); const t = await window.claude.use('tts'); await t.speak([{ text: 'Önbellek denemesi.' }]); });
  ok('N ses değişince aynı metin yeniden istendi (kayıtlı ses eski sese aitti)', reqs().length === 2 && reqs()[1].voice === 'Zephyr', reqs().map((r) => r.voice));
  w.core.settings.patch({ voice: { name: 'Puck' } });

  // 7) hata: tek istek, cihaz sesine dönüş, anlaşılır neden; sonra toparlanma (diskteki sesler hata vermez, o yüzden önce boşaltılır)
  await clearDisk();
  for (const [code, status, body, re] of [['401', 401, { error: { message: 'API key not valid. Please pass a valid API key.', status: 'UNAUTHENTICATED' } }, /anahtar/i], ['429', 429, { error: { message: 'Quota exceeded', status: 'RESOURCE_EXHAUSTED' } }, /ses hakkı doldu/]]) {
    w.tts.fail = { status, body }; w.ttsReqs.length = 0;
    await p.selectOption('#vsel', '__claude__'); await p.evaluate(() => { window.__spoken = []; const b = document.getElementById('hx-banner'); b.hidden = true; b.querySelector('p').textContent = ''; });
    await p.click('#vt'); await p.waitForFunction(() => !document.getElementById('hx-banner').hidden && /Seçilen ses kullanılamadı/.test(document.getElementById('hx-banner').textContent), null, { timeout: 8000 });
    const bt = await txt(p, '#hx-banner');
    ok('N ' + code + ': tek istek, cihaz sesine geçildi, neden anlaşılır', reqs().length === 1 && (await spoken()).some((t) => /Merhaba/.test(t)) && re.test(bt), [reqs().length, bt]);
  }
  w.tts.fail = { status: 500, body: { error: { message: 'boom' } } }; w.ttsReqs.length = 0;
  await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-nav-ses'); await p.click('#hx-vtry');
  await p.waitForFunction(() => !/hazırlanıyor/.test(document.getElementById('hx-vstate').textContent), null, { timeout: 20000 });
  ok('N ayarlarda “Sesi dene” hata verince nedeni orada yazar', await p.evaluate(() => document.getElementById('hx-vstate').classList.contains('hx-bad')), await txt(p, '#hx-vstate'));
  await p.click('#hx-close'); await p.waitForFunction(() => !document.querySelector('#hx-dlg[open]'));
  w.tts.fail = null; w.ttsReqs.length = 0;
  await p.selectOption('#vsel', 'Yelda'); await p.selectOption('#vsel', '__claude__');
  await p.evaluate(() => { window.__spoken = []; window.__hx.ttsStats.played = 0; });
  await p.click('#vt'); await p.waitForFunction(() => window.__hx.ttsStats.played > 0, null, { timeout: 15000 });
  ok('N sorun giderilince Bulut sesi yeniden seçilince çalıyor', reqs().length === 1 && (await spoken()).length === 0, [reqs().length, await spoken()]);
  ok('N tüm ses istekleri aynı Google anahtarıyla (başlıkta) gitti', [...w.ttsKeys].length === 1 && [...w.ttsKeys][0] === GKEY, [...w.ttsKeys]);
  ok('N ses işleri OpenAI’a hiç istek göndermedi', w.mock.reqs('openai.responses').length === oa0, [oa0, w.mock.reqs('openai.responses').length]);
};
