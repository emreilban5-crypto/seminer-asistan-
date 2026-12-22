'use strict';
// P: ücretsiz anahtarla video bulma (Google web araması kapalı → YouTube Data API)
module.exports = async function (T) {
  const { ok, ONLY, txt, waitTxt, newCtx, open, browser, startWorld } = T;
  if (!ONLY.includes('P')) return;
  const w = await startWorld(), c = await newCtx(browser, w), YK = 'AIzaYOUTUBE-test-123456';
  const json = (st, b) => new Response(JSON.stringify(b), { status: st });
  const calls = [];
  const vid = (id, title, ch, d, x) => Object.assign({ id, snippet: { title, channelTitle: ch, description: '', defaultAudioLanguage: 'tr' }, contentDetails: { duration: d }, status: { embeddable: true } }, x || {});
  const good = async (u, o) => {
    calls.push({ u, key: o.headers['x-goog-api-key'] });
    if (u.includes('/search?')) return json(200, { items: ['goodvideo02', 'uzunvideo01', 'goodvideo01', 'yasvideo001'].map((v) => ({ id: { videoId: v } })) });
    return json(200, { items: [vid('goodvideo02', 'Türk Soyu ve Türk Dili &amp; Tarih', 'Ali', 'PT9M'), vid('uzunvideo01', 'Türk soyu', 'TRT 2', 'PT1H2M'), vid('goodvideo01', 'Türk Soyu ve Türk Dili', 'TRT Belgesel', 'PT8M10S'), vid('yasvideo001', 'Türk soyu', 'X', 'PT5M', { contentDetails: { duration: 'PT5M', contentRating: { ytRating: 'ytAgeRestricted' } } })] });
  };
  try {
    w.core.settings.patch({ provider: 'gemini' }); w.core.secrets.set('gemini', 'g-anahtar-12345');
    const p = await open(c, w.url);
    await p.waitForFunction(() => /anahtar kayıtlı/.test(document.getElementById('hx-who').textContent));
    await p.click('[data-row="soy"] button'); await p.waitForSelector('#vf');
    const href = await p.getAttribute('#hx-yts', 'href');
    ok('P “YouTube’da kendim arayayım” bağlantısı konuyla açılır', /^https:\/\/www\.youtube\.com\/results\?search_query=.*T%C3%BCrk/.test(href), href);
    w.ai.fail = { status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } } };
    await p.click('#vf'); await waitTxt(p, '#vres', 'Arama başarısız');
    ok('P ücretsiz anahtarda web araması kapalı: ne yapılacağı yazıyor', /Ücretsiz anahtarlarda web araması kapalıdır/.test(await txt(p, '#vres')) && /YouTube anahtarı/.test(await txt(p, '#vres')), await txt(p, '#vres'));

    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]');
    w.yt = async () => json(403, { error: { code: 403, message: 'YouTube Data API v3 has not been used in project 1 before or it is disabled.', errors: [{ reason: 'accessNotConfigured' }] } });
    await p.fill('#hx-ykey', YK); await p.click('#hx-ysave'); await waitTxt(p, '#hx-ystate', 'açık değil');
    ok('P API etkin değilse anlaşılır mesaj', true);
    w.yt = good;
    await p.fill('#hx-ykey', YK); await p.click('#hx-ysave'); await waitTxt(p, '#hx-ystate', 'çalışıyor');
    ok('P anahtar kaydedildi, denendi, alan boşaldı', (await p.inputValue('#hx-ykey')) === '' && /2 aday/.test(await txt(p, '#hx-ystate')), await txt(p, '#hx-ystate'));
    ok('P anahtar başlıkta gider, adreste ve sayfada yok', calls.length === 2 && calls.every((x) => x.key === YK && !x.u.includes(YK)) && !(await p.content()).includes(YK) && !JSON.stringify(await w.core.rpc('settingsGet', [])).includes(YK));
    await p.click('#hx-close');

    // yapay zekâ kotası dolu olsa da arama çalışır (puan sırası)
    await p.click('#vf'); await p.waitForSelector('#vres input[name=vc]', { timeout: 30000 });
    let l = await p.$$eval('#vres label.c', (e) => e.map((x) => x.textContent));
    ok('P kota doluyken bile video bulundu; kurumsal kanal ilk sırada, uzun ve yaş sınırlı videolar elendi', l.length === 2 && /TRT Belgesel.*8 dk · kurumsal kanal/.test(l[0]), l);
    ok('P ilk aday bağlantı kutusunda', (await p.inputValue('#vu')) === 'https://www.youtube.com/watch?v=goodvideo01');

    // yapay zekâ çalışıyorsa sıralamayı o yapar; web araması istenmez
    w.ai.fail = null; w.log.length = 0;
    w.mock.on('gemini.generate', (req, res, en) => { w.log.push({ tools: en.json.tools }); require('../mockprov').send(res, 200, { candidates: [{ content: { parts: [{ text: '{"sec":[{"no":2,"neden":"Konuya daha uygun"},{"no":9},{"no":2}]}' }] }, finishReason: 'STOP' }] }); });
    await p.click('#vf'); await waitTxt(p, '#vres', 'Konuya daha uygun', 30000);
    l = await p.$$eval('#vres label.c', (e) => e.map((x) => x.textContent));
    ok('P sıralamayı yapay zekâ yaptı, uydurma numaralar yok sayıldı, web araması kullanılmadı', l.length === 1 && w.log.length === 1 && !w.log[0].tools, [l, w.log]);
    w.yt = async () => json(403, { error: { errors: [{ reason: 'quotaExceeded' }], message: 'quota' } });
    await p.click('#vf'); await waitTxt(p, '#vres', 'günlük ücretsiz arama hakkı doldu');
    ok('P YouTube günlük hakkı dolunca anlaşılır mesaj', true);
    // bilgisayarda çalışan ücretsiz ses: Ayarlar’dan indir → dene → seminer sesini hazırla (Google’a istek yok)
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]');
    ok('P ses kaynağı başta Google; yerel kutu gizli', await p.isChecked('input[name=hx-veng][value=gemini]') && !(await p.isVisible('#hx-lbox')) && await p.isVisible('#hx-gbox'));
    await p.check('input[name=hx-veng][value=local]'); await p.waitForSelector('#hx-linst:visible');
    ok('P yerel ses seçilince indirme düğmesi görünür, Google alanları gizlenir', /Henüz indirilmedi/.test(await txt(p, '#hx-lstate')) && !(await p.isVisible('#hx-gbox')) && !(await p.isVisible('#hx-lvrow')));
    w.hf.hang = (x) => /text_encoder/.test(x); await p.click('#hx-linst'); await waitTxt(p, '#hx-lstate', 'İndiriliyor');
    ok('P indirme sürerken ilerleme ve durdurma var', await p.isVisible('#hx-lbar') && await p.isVisible('#hx-lcancel'));
    await p.click('#hx-lcancel'); await waitTxt(p, '#hx-lstate', 'Henüz indirilmedi'); w.hf.hang = null;
    await p.click('#hx-linst'); await waitTxt(p, '#hx-lstate', 'hazır; internet gerekmez');
    ok('P 10 ses listelenir', (await p.$$('#hx-lvoice option')).length === 10 && await p.isVisible('#hx-ltry'));
    await p.selectOption('#hx-lvoice', 'M2'); w.ttsReqs.length = 0;
    await p.click('#hx-ltry'); await waitTxt(p, '#hx-ltres', 'Ses çalındı', 40000);
    ok('P “Sesi dene” yerel sesle çaldı, Google’a istek gitmedi', w.ttsReqs.length === 0 && w.core.settings.get().voice.local === 'M2');
    await p.click('#hx-close');
    await waitTxt(p, '#hx-prep .hx-ps', '^Hazır değil'); w.core.secrets.clear('gemini');
    await p.click('#hx-pgo'); await waitTxt(p, '#hx-prep .hx-ps', '^Hazır: ', 60000);
    ok('P seminerin tüm sesleri anahtarsız ve ücretsiz hazırlandı', w.ttsReqs.length === 0 && /“Yapay zekâ sesi”/.test(await txt(p, '#hx-prep .hx-pw')), await txt(p, '#hx-prep'));
    await p.click('#hx-psel'); await p.check('#ok'); await p.click('#go'); await T.sleep(1500);
    ok('P seminer yerel sesle çalıyor: hata yok, Google isteği yok', w.ttsReqs.length === 0 && (await p.evaluate(() => window.__hx.ttsStats.played)) > 0 && await p.evaluate(() => document.getElementById('hx-banner').hidden || !/kullanılamadı/.test(document.getElementById('hx-banner').textContent)), await txt(p, '#hx-banner'));
    ok('P CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0);
  } finally { await c.close(); await w.close(); }
};
