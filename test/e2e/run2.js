'use strict';
// D: paket hazırlama · E: video arama ve denetimi · F: onay, seminer ve yazılı soru
module.exports = async function (T) {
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
    await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#sk', { timeout: 10000 });
    const st = await until(() => { const s = readJson(w, 'status/soy'); return s && s.ap ? s : null; });
    const pk = readJson(w, 'packages/soy');
    ok('F onay kaydı: seçilen video ve paket sürümü', st && st.ap.vid === 'https://www.youtube.com/watch?v=goodvideo01' && st.ap.pkgAt === pk.pkgAt, st && st.ap);
    ok('F anlatım cihaz sesiyle okundu', (await p.evaluate(() => (window.__spoken || []).length)) >= 1);
    ok('F seminer sürerken “Soru sor” yok, yalnızca Atla ve Durdur var', !(await p.$('#qb')) && !!(await p.$('#sk')) && !!(await p.$('#st')));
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
};
