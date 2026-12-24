'use strict';
const fs = require('fs');
// P: ücretsiz anahtarla video bulma (Google web araması kapalı → YouTube Data API)
// Y: yedek alma ve geri yükleme
// X: üst menü, dönem kapatma, toplu rapor, seminere hazır mı, geçen semineri hatırlatma, video bitince devam, afiş, ses hızı, açılış geçişi
module.exports = async function (T) { await video(T); if (T.ONLY.includes('X')) await yeni(T); if (T.ONLY.includes('Y')) await yedekSen(T); };

async function video(T) {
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
    await p.waitForFunction(() => /anahtar kayıtlı/.test(document.getElementById('hx-bar').dataset.ai));
    await p.click('[data-row="soy"] button'); await p.waitForSelector('#vf');
    const href = await p.getAttribute('#hx-yts', 'href');
    ok('P “YouTube’da kendim arayayım” bağlantısı konuyla açılır', /^https:\/\/www\.youtube\.com\/results\?search_query=.*T%C3%BCrk/.test(href), href);
    w.ai.fail = { status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } } };
    await p.click('#vf'); await waitTxt(p, '#vres', 'Arama başarısız');
    ok('P ücretsiz anahtarda web araması kapalı: ne yapılacağı yazıyor', /Ücretsiz anahtarlarda web araması kapalıdır/.test(await txt(p, '#vres')) && /YouTube anahtarı/.test(await txt(p, '#vres')), await txt(p, '#vres'));

    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-nav-video');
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
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-nav-ses'); 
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
    ok('P seminerin tüm sesleri anahtarsız ve ücretsiz hazırlandı', w.ttsReqs.length === 0 && /“Doğal ses”/.test(await txt(p, '#hx-prep .hx-pw')), await txt(p, '#hx-prep'));
    await p.click('#hx-psel'); await p.check('#ok'); await p.click('#go'); await T.sleep(1500);
    ok('P seminer yerel sesle çalıyor: hata yok, Google isteği yok', w.ttsReqs.length === 0 && (await p.evaluate(() => window.__hx.ttsStats.played)) > 0 && await p.evaluate(() => document.getElementById('hx-banner').hidden || !/kullanılamadı/.test(document.getElementById('hx-banner').textContent)), await txt(p, '#hx-banner'));
    ok('P CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0);
  } finally { await c.close(); await w.close(); }
}

async function yeni(T) {
  const { ok, txt, waitTxt, newCtx, open, browser, startWorld, sleep } = T, w = await startWorld(), c = await newCtx(browser, w), S = w.core.store, G = (g) => Date.now() - g * 864e5;
  try {
    w.core.settings.patch({ provider: 'gemini' }); w.core.secrets.set('gemini', 'g-anahtar-12345');
    // sahte YouTube oynatıcısı: dinleyici bağlanınca “bitti” bildirir
    await c.route('https://www.youtube-nocookie.com/**', (r) => r.fulfill({ contentType: 'text/html', body: '<script>let n=0;onmessage=(e)=>{const m=JSON.parse(e.data);if(m.event==="listening"&&!n++){parent.postMessage(JSON.stringify({event:"infoDelivery",info:{playerState:1}}),"*");setTimeout(()=>parent.postMessage(JSON.stringify({event:"onStateChange",info:0}),"*"),300)}}</script>' }));
    S.set('terms/bahar', { title: '2026-2027 Bahar Dönemi', at: 5, pdf: 'x.pdf', np: 9, us: '', weeks: [{ l: 'Şubat 1. hafta', x: 0, it: [{ s: 'soy', r: 1, y: '' }] }], topics: { soy: { t: 'Bahar konusu', w: 'Şubat 1. hafta', a: 1, b: 4, n: '', p: [{ pa: 1, pb: 4, c: 10 }] } } });
    S.set('kayitlar/kxaaa1', { at: G(7), id: 'eski', t: 'Eski Türklerde Millet ve Devlet', n: 12 }); S.set('kayitlar/kxaaa2', { at: G(8), id: 'devlet', t: 'Devlet Felsefemiz', n: 18, det: 'Kısa açıklama.' }); S.set('kayitlar/kxaaa3', { at: G(70), id: 'turkes', t: 'Başbuğ', n: 22 }); S.set('kayitlar/kxbbb1', { at: G(80), id: 'bahar~soy', t: 'Bahar konusu', n: 5 });
    await c.addInitScript(() => { if (!localStorage.getItem('sem:term')) { localStorage.setItem('sem:term', '"guz2026"'); localStorage.setItem('sem:pref', JSON.stringify({ vo: '', rt: 0.95, sh: false })); } });
    const p = await open(c, w.url); if (await p.$('#hx-dlg[open]')) await p.click('#hx-close');
    ok('X üst menüde açık sayfa işaretli', (await p.getAttribute('#hx-m-tak', 'aria-current')) === 'page');
    // kayıtlar: dönem ve ay süzgeci, toplu PDF
    await p.click('#hx-log-open'); await p.waitForSelector('#hx-kayit[open]'); ok('X kayıtlar: dört seminer, dönem ve ay seçilebilir', (await p.$$('#hx-kayit tr[data-id]')).length === 4 && (await p.$$('#hx-kd option')).length === 3 && (await txt(p, '#hx-kt')) === '4 raporu tek PDF yap');
    await p.selectOption('#hx-kd', 'guz2026'); ok('X dönem seçilince yalnızca onun kayıtları', (await p.$$('#hx-kayit tr[data-id]')).length === 3 && /2026-2027 Güz Dönemi/.test(await txt(p, '#hx-kayit .hx-sheet')) && !/Bahar konusu/.test(await txt(p, '#hx-kayit .hx-sheet')));
    await p.click('#hx-kt'); await p.waitForSelector('#hx-raporlar[open]'); ok('X toplu rapor: üç sayfa, eksikler yazılır, eski kayda açıklama gelir', (await p.$$('#hx-raporlar .hx-rk')).length === 3 && /Eksikleri olan raporlar: .*fotoğraf yok, il ve ilçe yok/.test(await txt(p, '#hx-raporlar .hx-kst')) && /Kısa açıklama\./.test(await txt(p, '#hx-raporlar')) && /Başbuğ Alparslan Türkeş’in hayatını/.test(await txt(p, '#hx-raporlar')));
    await p.evaluate(() => { window.print = () => {}; }); await p.click('#hx-raporlar .hx-yaz'); await sleep(200); const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true }); ok('X toplu PDF üç A4 sayfa', (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 3); await p.click('#hx-raporlar .hx-kapat'); await p.click('#hx-kayit .hx-kapat');
    // dönemi kapat, geri aç, kalıcı sil
    await p.click('#hx-m-don'); await p.waitForSelector('#hx-don[open]'); await p.click('[data-tid=guz2026] [data-is=kapat]'); ok('X kapatmadan önce ne olacağı yazar ve sorulur', /3 seminer kaydı ve raporu listeden çıkar/.test(await txt(p, '.hx-onay')) && !S.get('meta/donem').exists);
    await p.click('[data-is=kapat2]'); await waitTxt(p, '#hx-dst', 'kapatıldı'); await p.click('#hx-dkap'); ok('X kapatılan dönem takvimden kalkar, öteki dönem açılır', (await txt(p, '#app h1')) === '2026-2027 Bahar Dönemi' && !(await p.$('#term')));
    await p.click('#hx-log-open'); await p.waitForSelector('#hx-kayit[open]'); ok('X kapalı dönemin kayıtları listede yok, silinmedi', (await p.$$('#hx-kayit tr[data-id]')).length === 1 && S.list('kayitlar').length === 4); await p.click('#hx-kayit .hx-kapat');
    await p.reload(); await p.waitForSelector('.wkc'); await p.waitForFunction(() => /Bahar/.test(document.querySelector('#app h1').textContent)); ok('X yeniden açılışta da kapalı kalır', !(await p.$('#term')));
    await p.click('#hx-m-don'); await p.click('[data-tid=bahar] [data-is=kapat]'); await p.click('[data-is=kapat2]'); await waitTxt(p, '#hx-dst', 'Bahar Dönemi kapatıldı'); await p.click('#hx-dkap'); ok('X açık dönem kalmayınca ne yapılacağı yazar', (await txt(p, '#app h1')) === 'Açık dönem yok' && !!(await p.$('#nt')));
    await p.click('#hx-m-don'); await p.click('[data-tid=bahar] [data-is=sil]'); ok('X kalıcı silme de sorulur', /geri alınamaz/.test(await txt(p, '.hx-onay')) && S.get('terms/bahar').exists); await p.click('[data-is=sil2]'); await waitTxt(p, '#hx-dst', 'silindi'); ok('X kalıcı silinen dönem ve kayıtları gider, ötekiler durur', !S.get('terms/bahar').exists && !S.get('kayitlar/kxbbb1').exists && S.list('kayitlar').length === 3);
    await p.click('[data-tid=guz2026] [data-is=ac]'); await waitTxt(p, '#hx-dst', 'geri açıldı'); await p.click('#hx-dkap'); await p.waitForSelector('.wkc'); ok('X geri açılan dönem takvime döner', (await txt(p, '#app h1')) === '2026-2027 Güz Dönemi');
    // yeni dönem kaydedilince biten dönem hatırlatılır
    ok('X yeni dönem eklenince önceki dönemi kapatma önerilir', await p.evaluate(() => { const d = document.createElement('div'); document.body.appendChild(d); window.__hx.onTerm({ id: 'yenidonem', card: d }); const t = d.textContent; d.remove(); return /Önceki dönem bitti mi\?.*2026-2027 Güz Dönemi/.test(t); }));
    // onay ekranı: hız, hatırlatma, hazır mı, afiş
    await p.click('[data-id=kizil]'); await p.waitForSelector('#hx-ht'); ok('X eski varsayılan hız (0,95) doğal hıza (1,00) çevrildi', (await txt(p, '#rtv')) === '1,00' && !(await p.isVisible('#rt1')));
    await p.focus('#rt'); await p.keyboard.press('ArrowLeft'); ok('X hız sayıyla görünür, tek tuşla doğal hıza dönülür', (await txt(p, '#rtv')) === '0,95' && await p.isVisible('#rt1')); await p.click('#rt1'); ok('X doğal hız', (await txt(p, '#rtv')) === '1,00' && await p.evaluate(() => JSON.parse(localStorage.getItem('sem:pref')).rt === 1));
    ok('X geçen seminer önerilir: en son yapılan', /“Eski Türklerde Millet ve Devlet”/.test(await txt(p, '#hx-htl')) && await p.isChecked('#hx-ht'));
    await p.fill('#vu', ''); await p.click('#hx-hzb'); await waitTxt(p, '#hx-hzs', 'eksik var'); ok('X hazır değilken eksikler ve ne yapılacağı yazar', /Video seçilmedi/.test(await txt(p, '#hx-hzl')) && /İçerik henüz onaylanmadı/.test(await txt(p, '#hx-hzl')) && /Cihaz sesi seçili/.test(await txt(p, '#hx-hzl')), await txt(p, '#hx-hzl'));
    await p.fill('#vu', 'https://www.youtube.com/watch?v=goodvideo01'); ok('X seminer sonu soruları için durum yazar', /Seminer sonunda sorular sesle ya da yazarak sorulabilir/.test(await txt(p, '#hx-hzl')), await txt(p, '#hx-hzl')); await p.click('#hx-open'); await p.click('#hx-nav-hak'); await p.uncheck('#hx-sai1'); await waitTxt(p, '#hx-saist', 'Kapatıldı'); await p.click('#hx-close'); await p.click('#hx-hzb'); await waitTxt(p, '#hx-hzl', 'Hazır sorular henüz onaylanmadı'); ok('X hazır listeye geçilince onaylanmamış sorular eksik sayılır', true); await p.check('#hx-sok'); await waitTxt(p, '#hx-sqs', 'Onaylandı'); await p.check('#ok'); await p.click('#hx-hzb'); await waitTxt(p, '#hx-hzs', '^Seminere hazır'); ok('X eksikler tamamlanınca “Seminere hazır”', /Video bulundu/.test(await txt(p, '#hx-hzl')) && /12 hazır soru ve cevap onaylı/.test(await txt(p, '#hx-hzl')), await txt(p, '#hx-hzl'));
    await p.click('#hx-afb'); await p.waitForSelector('#hx-afis[open]'); await p.fill('#hx-a-tarih', '2026-12-26'); await p.fill('#hx-a-saat', '19:30'); await p.fill('#hx-a-yer', 'Çiğli Ülkü Ocakları'); await waitTxt(p, '#hx-afis .hx-kst', '^Afiş hazır');
    const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#hx-a-png')]); ok('X afiş resim olarak iner', /^(Afis Kızılelma\.png|download)$/.test(dl.suggestedFilename()) && fs.statSync(await dl.path()).size > 20000, dl.suggestedFilename());
    await p.click('#hx-afis .hx-yaz'); await sleep(200); ok('X afiş tek A4 sayfa', ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 1); await p.click('#hx-afis .hx-kapat'); ok('X yer ve saat bir sonraki afişte hazır', await p.evaluate(() => JSON.parse(localStorage.getItem('sem:afis')).yer === 'Çiğli Ülkü Ocakları'));
    // seminer: hatırlatma ekranı, menü gizli, video bitince devam
    await p.evaluate(() => { const s = speechSynthesis, o = s.speak.bind(s); s.speak = (u) => { (window.__sp = window.__sp || []).push(u.text); if (/düşünün/.test(u.text)) { window.__tut = false; } if (window.__tut) return; o(u); }; window.__tut = true; });
    await p.click('#go'); await p.waitForSelector('#hx-hat'); ok('X seminer geçen seminerin hatırlatmasıyla başlar', (await txt(p, '#hx-hat')) === 'Eski Türklerde Millet ve Devlet' && (await p.$$('#app .card li')).length === 3 && /^Başlamadan önce geçen seminerimizi/.test(await p.evaluate(() => window.__sp[0])));
    ok('X seminer sürerken menüde yalnızca Ayarlar var', (await p.$$eval('#hx-menu button', (l) => l.filter((x) => !x.hidden).map((x) => x.id).join())) === 'hx-open');
    await T.ileri(p); await waitTxt(p, '#app h1', 'Kızılelma'); ok('X hatırlatmadan sonra ilk slayt gelir', !(await p.$('#hx-hat'))); await p.evaluate(() => { new MutationObserver(() => { const v = document.getElementById('hx-vs'); if (v && !window.__vs) window.__vs = v.textContent; }).observe(document.body, { childList: true, subtree: true, characterData: true }); window.__tut = false; window.__hx.ctl.next(); });  // okuma hızlı biter, slaytlar videoya kadar kendisi ilerler
    await p.waitForFunction(() => window.__vs && !document.getElementById('fr'), null, { timeout: 30000 }); ok('X video bitince geri sayımla kendisi sıradaki slayta geçer', /Video bitti\. \d saniye sonra/.test(await p.evaluate(() => window.__vs)), await p.evaluate(() => window.__vs));
    await p.evaluate(() => { window.__tut = true; }); await p.click((await p.$('#st')) ? '#st' : '#rs'); await p.waitForSelector('.wkc'); ok('X seminerden çıkınca menü geri gelir', await p.isVisible('#hx-m-don'));
    // slayt slayt ses dinleme ve yenileme
    await p.click('[data-id=kizil]'); await p.waitForSelector('#hx-psl'); await p.click('#hx-psl > summary'); await p.waitForSelector('.hx-psu li'); const n0 = w.ttsReqs.length; await p.click('.hx-psu li:nth-child(1) [data-is=yenile]'); await waitTxt(p, '.hx-psu li:nth-child(1) small', 'Yenilendi'); const n1 = w.ttsReqs.length; await p.click('.hx-psu li:nth-child(1) [data-is=dinle]'); await p.waitForFunction(() => window.__hx.ttsStats.played > 0, null, { timeout: 15000 }); ok('X slaytın sesi yeniden üretilir ve yenisi kayıttan çalar', n1 > n0 && w.ttsReqs.length === n1, [n0, n1, w.ttsReqs.length]);
    ok('X CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
    // açılış geçişi: bir kez oynar, tıklayınca geçer, kapatılabilir
    const c2 = await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: 'tr-TR' }); await c2.addInitScript(() => { window.__acilisGoster = true; }); await c2.addInitScript(require('./world').HOST_INIT);
    const q = await c2.newPage(); await q.goto(w.url, { waitUntil: 'commit' }); await q.waitForSelector('#hx-acilis'); await q.click('#hx-acilis'); await q.waitForFunction(() => !document.getElementById('hx-acilis'), null, { timeout: 3000 }); ok('X açılış geçişi tıklayınca biter, takvim görünür', await q.isVisible('.wkc'));
    await q.reload(); await q.waitForSelector('.wkc'); ok('X geçiş aynı pencerede yinelenmez', !(await q.$('#hx-acilis')) && await q.evaluate(() => !document.documentElement.classList.contains('hx-ilk')));
    await q.click('#hx-open'); await q.click('#hx-look-open'); await q.uncheck('#hx-acl'); const q2 = await c2.newPage(); await q2.goto(w.url); await q2.waitForSelector('.wkc'); ok('X geçiş Ayarlar’dan kapatılabilir', !(await q2.$('#hx-acilis'))); await c2.close();
  } finally { await c.close(); await w.close(); }
}

async function yedekSen(T) {
  const { ok, txt, waitTxt, newCtx, open, browser, startWorld, sleep } = T, w = await startWorld(), c = await newCtx(browser, w), S = w.core.store, path = require('path'), usb = path.join(w.dataDir, 'usb.zip');
  try {
    w.core.settings.patch({ provider: 'gemini' }); w.core.secrets.set('gemini', 'g-anahtar-12345');
    let secim = 'iptal'; const Y = w.core.yedek;
    await c.exposeFunction('__y', async (is, a) => { try { if (is === 'al') return { ok: true, ...Y.al(usb, a) }; if (is === 'sec') return secim === 'iptal' ? { ok: false, cancelled: true } : { ok: true, ...Y.oku(secim) }; if (is === 'yukle') return { ok: true, tercih: Y.yukle(secim).tercih }; Y.geriAl(); return { ok: true }; } catch (e) { return { ok: false, message: e.message }; } });
    await c.addInitScript(() => { host.backup = (t) => window.__y('al', t); host.restorePick = () => window.__y('sec'); host.restoreApply = () => window.__y('yukle'); host.restoreUndo = () => window.__y('geri'); });
    const p = await open(c, w.url); if (await p.$('#hx-dlg[open]')) await p.click('#hx-close'); ok('Y yeni kurulumda yedek hatırlatması çıkmaz', !(await p.$('#hx-yhat')));
    // videolu onay verilince hatırlatma gelir
    await p.click('[data-id=kizil]'); await p.waitForSelector('#vu'); await p.fill('#vu', 'https://www.youtube.com/watch?v=goodvideo01'); await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 15000 }); const onay = JSON.stringify(S.get('status/kizil').data.ap); await p.reload(); await p.waitForSelector('.wkc');
    await p.waitForSelector('#hx-yhat'); ok('Y onaylı içerik varsa yedek hatırlatılır', /henüz yedeği yok/.test(await txt(p, '#hx-yhat'))); S.set('kayitlar/kaaaa1', { at: Date.now(), id: 'kizil', t: 'Kızılelma', n: 9 });
    await p.click('#hx-yhb'); await p.waitForSelector('#hx-dlg[open] #hx-yal'); ok('Y “Yedek al” doğrudan Yedekleme bölümünü açar', await p.isVisible('#hx-yal') && /Henüz yedek alınmadı/.test(await txt(p, '#hx-yson')) && !(await p.isVisible('#hx-ygeri')));
    await p.click('#hx-yal'); await waitTxt(p, '#hx-yst', 'Yedek alındı ve doğrulandı: usb\\.zip'); ok('Y yedek alınır; içinde ne olduğu ve USB uyarısı yazar, hatırlatma kalkar', /1 seminer kaydı, 29 konu paketi/.test(await txt(p, '#hx-yst')) && /bir kopyasını USB belleğe de koyun/.test(await txt(p, '#hx-yst')) && !(await p.$('#hx-yhat')), await txt(p, '#hx-yst'));
    // yedekten sonra değişiklik; vazgeçme, yabancı dosya, yükleme, geri alma
    S.set('kayitlar/kaaaa2', { at: Date.now(), id: 'soy', t: 'Türk Soyu', n: 5 }); await p.click('#hx-nav-ses, #hx-nav button:nth-child(2)'); await p.click('#hx-nav button:has-text("Yedekleme")'); await waitTxt(p, '#hx-yson', 'Son yedek'); await p.click('#hx-ysec'); await sleep(150); ok('Y dosya seçmeden kapatınca bir şey olmaz', (await txt(p, '#hx-yst')) === '' && !(await p.$('#hx-yevet')));
    secim = path.join(w.dataDir, 'baska.zip'); require('fs').writeFileSync(secim, 'PK degil'); await p.click('#hx-ysec'); await waitTxt(p, '#hx-yst', 'yedeği değil ya da bozulmuş'); ok('Y yabancı dosya anlaşılır biçimde reddedilir', !(await p.$('#hx-yevet')));
    secim = usb; await p.click('#hx-ysec'); await p.waitForSelector('#hx-yevet'); ok('Y yüklemeden önce sorar, kaybolacak kaydı söyler', /1 seminer kaydı/.test(await txt(p, '#hx-yonay')) && /şu anda 2 seminer kaydınız var, yedekte 1 tane/.test(await txt(p, '#hx-yonay')), await txt(p, '#hx-yonay')); await p.click('#hx-yhayir'); ok('Y vazgeçilebilir', !(await p.$('#hx-yevet')) && S.ids('kayitlar').length === 2);
    await p.click('#hx-ysec'); await p.waitForSelector('#hx-yevet'); await Promise.all([p.waitForNavigation(), p.click('#hx-yevet')]); await p.waitForSelector('.wkc'); ok('Y yedek yüklenir, sayfa yenilenir', S.ids('kayitlar').join() === 'kaaaa1' && JSON.stringify(S.get('status/kizil').data.ap) === onay && /goodvideo01/.test(onay)); ok('Y yüklemeden sonra API anahtarı yerinde', /anahtar kayıtlı/.test(await p.getAttribute('#hx-bar', 'data-ai')));
    await p.click('#hx-open'); await p.click('#hx-nav button:has-text("Yedekleme")'); await p.waitForSelector('#hx-ygeri:not([hidden])'); await p.click('#hx-ygeri'); ok('Y geri alma bir kez daha sorar', /Emin misiniz/.test(await txt(p, '#hx-ygeri')) && S.ids('kayitlar').length === 1); await Promise.all([p.waitForNavigation(), p.click('#hx-ygeri')]); await p.waitForSelector('.wkc'); ok('Y yükleme geri alınır', S.ids('kayitlar').length === 2);
    ok('Y CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
  } finally { await c.close(); await w.close(); }
}
