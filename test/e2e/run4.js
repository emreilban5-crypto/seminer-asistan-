'use strict';
// I: yeni dönem sihirbazı (gerçek PDF, gerçek pdf.js, CSP altında) · J: kapatıp açınca kalıcılık · K: hata akışları
const fs = require('fs');
const path = require('path');

module.exports = async function (T) {
  const { ok, skip, ONLY, txt, waitTag, waitTxt, readJson, KEY, sleep, PDF, startWorld } = T;
  if (!['I', 'J', 'K'].some((x) => ONLY.includes(x))) return;
  const p = T.p || (T.p = await T.open(T.ctx, T.w.url));
  let w = T.w;
  if (!w.core.api.settingsGet().hasKey.openai) w.core.secrets.set('openai', KEY);
  const raw = (rel) => { try { return fs.readFileSync(path.join(w.dataDir, 'kayit', rel + '.json'), 'utf8'); } catch (e) { return null; } };
  const names = (c) => w.core.store.list(c).map((x) => x.id);
  const until = async (fn, ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { const v = fn(); if (v) return v; await sleep(50); } return null; };
  let tid = null, firstId = null;

  if (ONLY.includes('I')) {
    if (!fs.existsSync(PDF)) { skip('I yeni dönem sihirbazı atlandı: gerçek bir dönem PDF’i gerekir', 'SEMINER_TEST_PDF=<dosya yolu> verin (aranan: ' + PDF + ')'); } else {
      w.ai.calTitle = '2027-2028 Güz Dönemi';
      await p.goto(w.url); await p.waitForSelector('.wkc');
      const base = { pk: names('packages').length, st: names('status').length, terms: names('terms').length, texts: names('texts').length };
      const soyBefore = raw('packages/soy');
      await p.click('#nt'); await waitTag(p, 'Yeni dönem', 5000);
      ok('I sihirbaz açıldı: PDF seçme alanı var', !!(await p.$('#sf')));
      await p.setInputFiles('#sf', PDF);
      await p.waitForSelector('#sgo', { timeout: 120000 });
      const info = await txt(p, '#app');
      ok('I PDF bu bilgisayarda okundu (pdf.js CSP altında çalıştı): 432 sayfa', /432 sayfa okundu/.test(info), info.slice(0, 300));
      // sağlayıcı yoğun: kullanıcıdan bir şey istenmez, bekleyip kendisi sürer
      w.ai.fail = { status: 503, body: { error: { message: 'The model is overloaded.' } } }; await p.click('#sgo');
      await p.waitForFunction(() => /30 saniye sonra kendiliğinden yeniden denenecek/.test(document.querySelector('#app').textContent), null, { timeout: 30000 });
      ok('I sağlayıcı yoğunken yeni PDF okuma durmaz, bekler; Durdur düğmesi var', !!(await p.$('#sst')) && !(await p.$('#ssv')));
      w.ai.fail = null; w.core.ai.resetModels(); const n0 = w.log.length;
      await p.waitForSelector('#ssv', { timeout: 90000 });
      const calls = w.log.slice(n0);
      ok('I üç yapay zekâ çağrısı: takvim, haftalık öneri ve PDF’in üslubu, JSON kipinde', calls.length === 3 && /DİLİNİ VE ÜSLUBUNU incelemek/.test(calls[2].input) && (calls[2].input.match(/^### /gm) || []).length === 8 && /ilk sayfalarının metni/.test(calls[0].input) && /haftalık seminer yapılan/.test(calls[1].input) && calls[0].model === 'gpt-6.3-astra' && calls[1].model === 'gpt-6.2-sol' && calls.every((c) => c.json && !c.tools), calls.map((c) => [c.model, c.json, c.head]));
      ok('I PDF’in üslubu ekranda gösterilir, düzeltme alanı yok', /Deneme üslubu: sahiplenen/.test(await txt(p, '#us')) && !(await p.$('#us textarea, #us input')), await txt(p, '#us'));
      ok('I takvim ekranı: dönem adı yapay zekâdan geldi', (await p.inputValue('#tt')) === '2027-2028 Güz Dönemi', await p.inputValue('#tt'));
      const wk = await p.evaluate(() => ({ sec: document.querySelectorAll('[data-wk]').length, rows: document.querySelectorAll('.wkc').length, rec: document.querySelectorAll('.srd:checked').length }));
      const nonExtra = T.fake.calendar.weeks.filter((x) => !x.extra).length;
      ok('I haftalar ve konu satırları eksiksiz', wk.sec === T.fake.calendar.weeks.length && wk.rows === Object.values(T.fake.CAL.WK).reduce((n, x) => n + x[1].length, 0), wk);
      ok('I her normal hafta için bir önerilen konu işaretli', wk.rec === nonExtra, [wk.rec, nonExtra]);
      await p.click('#ssv');
      await waitTag(p, 'Dönem kaydedildi', 90000);
      const trow = w.core.store.list('terms').find((x) => x.data.title === '2027-2028 Güz Dönemi');
      const doc = trow && trow.data; tid = trow && trow.id;
      ok('I dönem belgesi kaydedildi (terms)', !!doc && names('terms').length === base.terms + 1, names('terms'));
      ok('I üslup notu dönemle birlikte saklandı', !!doc && /Yüce Türk Milleti/.test(doc.us) && /Kavramlar: ülkü, töre/.test(doc.us), doc && doc.us);
      const topics = doc ? Object.entries(doc.topics) : [];
      let parts = 0, missing = 0, badLen = 0;
      topics.forEach(([sg, t]) => t.p.forEach((q, k) => { parts++; const d = w.core.store.get('texts/' + tid + '~' + sg + '~' + k); if (!d.exists) missing++; else if (d.data.x.length !== q.c) badLen++; }));
      ok('I her konu metni parçası kaydedildi ve uzunlukları belgedeki sayıyla aynı', parts > 20 && missing === 0 && badLen === 0, { parts, missing, badLen });
      ok('I PDF’in kendisi diske yazılmadı, yalnızca metin parçaları var', names('texts').length === base.texts + parts && !fs.readdirSync(w.dataDir, { recursive: true }).some((f) => /\.pdf$/i.test(String(f))), names('texts').length);
      ok('I yeni dönem sıfırdan başladı: paket ve durum sayısı değişmedi', names('packages').length === base.pk && names('status').length === base.st, [names('packages').length, base.pk]);
      ok('I önceki dönemin paketi olduğu gibi duruyor', raw('packages/soy') === soyBefore);
      ok('I “Dönem kaydedildi” ekranı ve deneme düğmesi', /2027-2028 Güz Dönemi/.test(await txt(p, '#app')) && !!(await p.$('#dn')));
      // Deneme düğmesi: ilk önerilen konu (sahte yapay zekâda hazır cevabı yok → bozuk cevap) → hata düzgün gösterilir
      const n1 = w.log.length;
      await p.click('#dn'); await waitTag(p, 'Paket hazırlama', 5000);
      await p.waitForSelector('[data-retry]', { timeout: 60000 });
      ok('I deneme düğmesi ilk önerilen konuyu hazırlamayı denedi; bozuk yapay zekâ cevabı anlaşılır hatayla gösterildi', w.log.length > n1 && /Anadolu’nun Türkleşmesi/.test(w.log[n1].input) && /Hata/.test(await txt(p, '#jl')) && /Yapay zek/.test(await txt(p, '#jl')), [w.log.length - n1, await txt(p, '#jl')]);
      ok('I başarısız denemeden sonra kayıtlı paket yazılmadı', names('packages').length === base.pk);
      await p.click('#jhm'); await p.waitForSelector('.wkc');
      // yeni dönemde cevabı olan bir konunun satırından paketi hazırlat
      const rowId = await p.evaluate((t) => { const r = [...document.querySelectorAll('[data-row]')].find((e) => e.textContent.includes(t)); return r && r.dataset.row; }, T.fake.CAL.TOP.soy.t);
      ok('I yeni dönemin satırı bulundu (kimlik dönem öneki taşıyor)', !!rowId && rowId.startsWith(tid + '~'), rowId);
      const n2 = w.log.length;
      await p.click('[data-row="' + rowId + '"] button'); await waitTag(p, 'Paket hazırlama', 5000); await waitTag(p, 'Onay ekranı', 120000);
      const pk = names('packages').filter((n) => n.startsWith(tid + '~'));
      firstId = pk[0];
      ok('I yeni dönemin paketi hazırlandı ve yalnızca o paket yazıldı', pk.length === 1 && firstId === rowId && names('packages').length === base.pk + 1, names('packages').filter((n) => n.startsWith(tid)));
      { const q = w.log.slice(n2).map((c) => c.input);
        ok('I üslup slayt ve soru istemine girdi: dönemin notu + konunun kendi üslubu', /BU PDF’İN ÜSLUP NOTU[^]*Deneme üslubu/.test(q[0]) && /us alanına/.test(q[0]) && /BU KONUNUN ÜSLUBU[^]*coşkulu ve sahiplenen/.test(q[1]) && !/TARAFSIZ DİL/.test(q[0])); }
      ok('I paket için üç çağrı (slayt, quiz, kaynak denetimi)', w.log.length - n2 === 3 && w.log.slice(n2).every((c) => c.model === 'gpt-6.3-astra' && c.json), w.log.slice(n2).map((c) => c.head));
      const pdoc = w.core.store.get('packages/' + firstId).data;
      ok('I paket yapısı sağlam: video durağı, 4 quiz, kapanış', pdoc.slides.filter((s) => s.k === 'video').length === 1 && pdoc.slides.filter((s) => s.k === 'quiz').length === 4 && pdoc.slides[pdoc.slides.length - 1].k === 'end', pdoc.slides.map((s) => s.k || 'c').join(','));
      ok('I onay ekranında PDF kaynak metni görünüyor', (await txt(p, '.src') || '').length > 200);
      await p.goto(w.url); await p.waitForSelector('.wkc');
      const opts = await p.$$eval('#term option', (os) => os.map((o) => [o.value, o.textContent, o.selected]));
      ok('I dönem seçicide iki dönem var, yeni dönem seçili', opts.length === 2 && opts.some((o) => o[0] === tid && o[2]) && opts.some((o) => o[0] === 'guz2026'), opts);
      const readyNow = await p.evaluate(() => [...document.querySelectorAll('[data-row] .bd .tg2.rd')].length);
      ok('I yeni dönemde yalnızca hazırlanan konu “Hazır”', readyNow === 1, readyNow);
      await p.selectOption('#term', 'guz2026'); await p.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25);
      ok('I önceki dönem seçilince eski hazır paketler yerinde', (await p.evaluate(() => [...document.querySelectorAll('[data-row] .bd .tg2.rd')].length)) === T.readyExpected, T.readyExpected);
    }
  }

  if (ONLY.includes('J')) {
    const dataDir = w.dataDir, port = w.port;
    if (!tid) { const t = w.core.store.list('terms')[0]; tid = t && t.id; }
    const before = { soy: raw('packages/soy'), pk: names('packages').length, st: names('status').length, terms: names('terms'), texts: names('texts').length };
    if (tid && firstId) { await p.selectOption('#term', tid); await p.waitForFunction((t) => document.querySelector('#term').value === t, tid); await sleep(300); }
    await w.close();
    w = T.w = await startWorld({ dataDir, port });
    ok('J aynı kayıt klasörü ve aynı adres/kapı ile yeniden açıldı', w.dataDir === dataDir && w.port === port, [w.port, port]);
    await p.goto(w.url); await p.waitForSelector('.wkc', { timeout: 15000 });
    ok('J paketler, durumlar, dönemler ve metinler aynen duruyor', names('packages').length === before.pk && names('status').length === before.st && JSON.stringify(names('terms')) === JSON.stringify(before.terms) && names('texts').length === before.texts, [names('packages').length, before.pk]);
    ok('J tohum yeniden uygulandı ama elle hazırlanan paket ezilmedi', raw('packages/soy') === before.soy);
    ok('J anahtar ve sağlayıcı kalıcı', /OpenAI · anahtar kayıtlı/.test(await p.getAttribute('#hx-bar', 'data-ai')) && !(await p.evaluate(() => !!document.querySelector('#hx-dlg[open]'))), await p.getAttribute('#hx-bar', 'data-ai'));
    if (tid && firstId) {
      ok('J seçili dönem hatırlandı (yeni dönem açık)', (await p.inputValue('#term')) === tid, await p.inputValue('#term'));
      ok('J yeni dönemde hazırlanan paket “Aç ve incele”', /Aç ve incele/.test(await txt(p, '[data-row="' + firstId + '"] button')), await txt(p, '[data-row="' + firstId + '"] button'));
    }
    if (await p.$('#term')) { await p.selectOption('#term', 'guz2026'); await p.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25); }
    ok('J onaylanan konu yeniden açılışta “Seminere başla”', /Seminere başla/.test(await txt(p, '[data-row="soy"] button')), await txt(p, '[data-row="soy"] button'));
    // yeniden açılıştan sonra yapay zekâ çağrısı yeni sahte sağlayıcıya gider
    const n0 = w.log.length;
    await p.click('[data-row="soy"] button'); await p.waitForSelector('#go'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 10000 });
    await T.toEnd(p); await p.click('#qb'); await p.fill('#qi', 'Deneme sorusu'); await p.click('#qs'); await waitTxt(p, '#qa2', 'Bu olay', 15000);
    ok('J yeniden açılıştan sonra soru-cevap çalışıyor (yeni sağlayıcı bağlantısı, kayıtlı anahtarla)', w.log.length === n0 + 2 && w.log.slice(n0).every((c) => c.auth === 'Bearer ' + KEY), w.log.slice(n0).map((c) => c.auth));
    await p.click('#rs'); await p.waitForSelector('.wkc');
  }
  T.w = w;
  if (ONLY.includes('K')) {
    const openSoy = async () => {
      await p.goto(w.url); await p.waitForSelector('.wkc');
      if (await p.$('#term')) { await p.selectOption('#term', 'guz2026'); await p.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25); }
      await p.click('[data-row="soy"] button'); await p.waitForSelector('#rg');
    };
    const state = () => [raw('packages/soy'), raw('status/soy')];
    const bannerOn = () => p.evaluate(() => !document.getElementById('hx-banner').hidden);
    const regen = async (re, to) => { await p.click('#rg'); await waitTag(p, 'Paket hazırlama', 5000); await waitTxt(p, '#je', re, to || 30000); await sleep(300); };
    const QUOTA = { status: 429, body: { error: { message: 'You exceeded your current quota, please check your plan and billing details.', type: 'insufficient_quota', code: 'insufficient_quota' } } };
    let before = state(), n0;

    // K1 kota bitti: yeniden denemeyle kota yakılmaz, eski paket bozulmaz, kullanıcı ne yapacağını okur
    w.ai.fail = QUOTA; await openSoy(); n0 = w.log.length;
    await regen(/kullanım kotası/);
    ok('K1 kota bitince tek istek atıldı (yeniden deneme yok)', w.log.length - n0 === 1, w.log.length - n0);
    ok('K1 iş ekranında anlaşılır Türkçe mesaj, “Hata” etiketi ve “Yeniden dene”', /Faturalama/.test(await txt(p, '#je')) && /Hata/.test(await txt(p, '#jl')) && !!(await p.$('[data-retry]')), await txt(p, '#je'));
    ok('K1 üstte uyarı şeridi açıldı', (await bannerOn()) && /kotası/.test(await txt(p, '#hx-banner')), await txt(p, '#hx-banner'));
    ok('K1 eski paket ve onay durumu aynen duruyor', JSON.stringify(state()) === JSON.stringify(before));
    ok('K1 sıradaki konulara geçilmedi, kuyruk durdu (“Durdur” düğmesi yok)', !(await p.$('#jst')));

    // K2 anahtar yok: istek hiç atılmaz
    w.ai.fail = null; w.core.secrets.clear('openai'); await openSoy(); n0 = w.log.length;
    await regen(/anahtarı girilmemiş/);
    ok('K2 anahtar yokken hiç istek atılmadı, mesaj Ayarlar’a yönlendiriyor', w.log.length === n0 && /Ayarlar/.test(await txt(p, '#je')), await txt(p, '#je'));
    ok('K2 uyarı şeridi “API anahtarı gerekir”', (await bannerOn()) && /anahtar/i.test(await txt(p, '#hx-banner')), await txt(p, '#hx-banner'));
    ok('K2 paket ve durum bozulmadı', JSON.stringify(state()) === JSON.stringify(before));
    w.core.secrets.set('openai', KEY);

    // K3 geçersiz anahtar (401) ve K4 yanlış model adı (404)
    w.ai.fail = { status: 401, body: { error: { message: 'Incorrect API key provided: sk-test-****.', code: 'invalid_api_key' } } };
    await openSoy(); n0 = w.log.length; await regen(/kabul edilmedi/);
    ok('K3 geçersiz anahtar: tek istek, “anahtar kabul edilmedi”, şerit açık', w.log.length - n0 === 1 && (await bannerOn()), w.log.length - n0);
    ok('K3 hata mesajında anahtar sızmadı', !/sk-test-ABCDEFGH/.test(await txt(p, 'body')) && !JSON.stringify(w.core.api.settingsGet()).includes('ABCDEFGH'));
    w.ai.fail = { status: 404, body: { error: { message: 'The model `gpt-6.3-astra` does not exist or you do not have access to it.', code: 'model_not_found' } } };
    await openSoy(); n0 = w.log.length; await regen(/kullanılabilir bir model bulunamadı/);
    ok('K4 hiçbir model açık değil: uygun modeller birer kez denenir, denenenler söylenir', w.log.length - n0 === 3 && /gpt-6\.3-astra, gpt-6\.2-sol, gpt-6-luna/.test(await txt(p, '#je')), [w.log.length - n0, await txt(p, '#je')]);
    // yalnızca güçlü model kapalı: paket kullanıcıya bir şey sormadan başka modelle hazırlanır
    w.core.ai.resetModels(); w.ai.fail = (n) => (w.log[n - 1].model === 'gpt-6.3-astra' ? { status: 404, body: { error: { message: 'The model `gpt-6.3-astra` does not exist or you do not have access to it.', code: 'model_not_found' } } } : null);
    await openSoy(); n0 = w.log.length; await p.click('#rg'); await waitTag(p, 'Paket hazırlama', 5000); await waitTag(p, 'Onay ekranı', 60000);
    { const l = w.log.slice(n0).map((x) => x.model); ok('K4 güçlü model kapalıysa program çalışanı kendisi bulur; kapalı olanı bir kez dener', l.join() === 'gpt-6.3-astra,gpt-6.2-sol,gpt-6.2-sol,gpt-6.2-sol' && !(await bannerOn()), l); }
    w.ai.fail = null; w.core.ai.resetModels();

    // K5 internet yok: yapay zekâ adresine ulaşılamaz
    w.ai.fail = null; w.core.settings.patch({ baseUrl: { openai: 'http://127.0.0.1:9', gemini: w.mock.url } });
    before = state(); await openSoy(); await regen(/Yapay zekâ sunucusuna ulaşılamadı/);
    ok('K5 internet yokken anlaşılır mesaj ve kuyruk durdu', !(await p.$('#jst')) && JSON.stringify(state()) === JSON.stringify(before), await txt(p, '#je'));
    w.core.settings.patch({ baseUrl: { openai: w.mock.url, gemini: w.mock.url } });

    // K6 geçici sağlayıcı hatası (500) ve K7 hız sınırı (429, kota değil): kendiliğinden yeniden denenir, paket yine çıkar
    for (const [lab, fail] of [['K6 500 hatası', { status: 500, body: { error: { message: 'The server had an error while processing your request' } } }], ['K7 hız sınırı', { status: 429, body: { error: { message: 'Rate limit reached for requests per min', code: 'rate_limit_exceeded' } }, headers: { 'retry-after': '0' } }]]) {
      let c = 0; w.ai.fail = () => (c++ === 0 ? fail : null);
      await openSoy(); n0 = w.log.length; const pkBefore = readJson(w, 'packages/soy').pkgAt;
      await p.click('#rg'); await waitTag(p, 'Paket hazırlama', 5000); await waitTag(p, 'Onay ekranı', 90000);
      ok(lab + ': ilk istek başarısız, kendiliğinden yeniden denendi, paket tamamlandı (3 çağrı + 1 yeniden deneme)', w.log.length - n0 === 4 && readJson(w, 'packages/soy').pkgAt !== pkBefore, [w.log.length - n0, pkBefore]);
    }
    w.ai.fail = null;

    // K8 video aranırken yanlış anahtar: adaylar listesi bozulmaz, mesaj açık
    await p.goto(w.url); await p.waitForSelector('.wkc');
    if (await p.$('#term')) { await p.selectOption('#term', 'guz2026'); await p.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25); }
    await p.click('[data-row="soy"] button'); await p.waitForSelector('#vf');
    w.ai.fail = { status: 401, body: { error: { message: 'Incorrect API key provided', code: 'invalid_api_key' } } };
    await p.click('#vf'); await waitTxt(p, '#vres', 'kabul edilmedi', 20000);
    ok('K8 video aramasında geçersiz anahtar: ekranda anlaşılır mesaj, sayfa çalışmaya devam ediyor', !!(await p.$('#vf')) && !!(await p.$('#vu')), await txt(p, '#vres'));
    w.ai.fail = null;
    await p.click('#vf'); await p.waitForSelector('#vres input[name=vc]', { timeout: 20000 });
    ok('K8 anahtar düzelince aynı ekranda yeniden arama çalışıyor', (await p.$$('#vres input[name=vc]')).length === 2);
  }
};
