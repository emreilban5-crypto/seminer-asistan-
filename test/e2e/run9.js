'use strict';
// R: renkler ve logo (hazır düzenler, kendi renkleri, açık/koyu, kurum adı ve logosu, simge)
module.exports = async function (T) { if (T.ONLY.includes('R')) await look(T); if (T.ONLY.includes('S')) await ask(T); };

// S: “Soru sor” seminer metnini internet bilgisiyle harmanlar (ücretsiz anahtarda da çalışır)
async function ask(T) {
  const { ok, txt, waitTxt, newCtx, open, browser, startWorld, KEY } = T;
  const w = await startWorld(), c = await newCtx(browser, w), wiki = [];
  const J = (b) => Promise.resolve(new Response(JSON.stringify(b)));
  w.wiki = (u, o) => { const q = new URL(u).searchParams; wiki.push({ q, ua: o.headers['User-Agent'] });
    if (q.get('titles')) return J({ query: { pages: [{ title: q.get('titles'), extract: 'Giriş paragrafı burada, konuyu genel olarak anlatan uzunca bir cümledir.\n\n== Başlık ==\nBu paragraf hiç ilgisiz bir şeyden, örneğin hava durumundan ve yemeklerden söz eder durur.\nOğuz Kağan destanında yirmi dört boy vardır ve bu bilgi yalnızca maddenin gövdesinde yer alır.' }] } });
    return J({ query: { pages: [{ index: 2, title: 'İkinci madde', extract: 'İkinci maddenin girişi, konuyla ilgili kısa ama yeterli bir bilgi.' }, { index: 1, title: 'Oğuz Kağan', extract: 'Oğuz Kağan, Türk destanlarının büyük kahramanıdır ve boyların atası sayılır.' }] } }); };
  try {
    w.core.settings.patch({ provider: 'gemini' }); w.core.secrets.set('gemini', 'g-anahtar-12345');
    const p = await open(c, w.url);
    await p.click('[data-row="soy"] button'); await p.waitForSelector('#vf'); await p.fill('#vu', ''); await p.check('#ok');
    const go = await p.$('#go'); await go.click(); if (!(await p.$('#sk'))) { await T.sleep(300); }
    await p.waitForSelector('#sk', { timeout: 10000 }); await T.toEnd(p); await p.click('#qb');
    // ücretsiz anahtar: web araması kota hatası verir, cevap yine gelir
    const tools = []; w.ai.fail = (n) => { const l = w.log[n - 1]; tools.push(!!l.tools); return l.tools ? { status: 429, body: { error: { code: 429, status: 'RESOURCE_EXHAUSTED', message: 'You exceeded your current quota, please check your plan and billing details.' } } } : null; };
    w.log.length = 0; await p.fill('#qi', 'Oğuz Kağan kaç boyun atasıdır?'); await p.click('#qs'); await waitTxt(p, '#qa2', 'Bu olay 1919');
    const an = await txt(p, '#qa2'), last = w.log[w.log.length - 1].input;
    ok('S web araması kapalı ücretsiz anahtarda da cevap gelir; kullanıcıya hata gösterilmez', tools.join() === 'false,true,false' && await p.evaluate(() => document.getElementById('hx-banner').hidden), tools);
    ok('S cevapta bağlantı, dipnot, yıldız ve “metne göre” yok (sesli okunur)', an === 'Bu olay 1919’da başladı. Milletimiz zaferle çıktı.', an);
    ok('S internet bilgisi isteme eklendi: giriş + maddenin ilgili bölümü, ilgisiz bölüm yok', /İNTERNET BİLGİSİ:\n## Oğuz Kağan\n[^]*yirmi dört boy vardır/.test(last) && /## İkinci madde/.test(last) && !/hava durumundan/.test(last) && !/\{\{INTERNET/.test(last));
    ok('S seminer metni de istemde; “hocanıza sorun” demesi yasak', /SEMİNERDE ANLATILANLAR/.test(last) && /PDF METNİ/.test(last) && /geçiştirme/.test(last) && /SORU: Oğuz Kağan kaç boyun atasıdır\?/.test(last));
    ok('S Vikipedi’ye yalnızca anahtar sözcükler gider', wiki[0].q.get('gsrsearch') === 'oğuz kağan boyun atasıdır' && /SeminerAsistani/.test(wiki[0].ua), wiki[0].q.get('gsrsearch'));
    tools.length = 0; await p.fill('#qi', 'Peki Turan ne demek?'); await p.click('#qs'); await T.sleep(100); await p.waitForFunction(() => /1919/.test(document.getElementById('qa2').textContent));
    ok('S ikinci soruda kapalı olan web araması yeniden denenmez (beklenmez)', tools.join() === 'false,false', tools);
    // konu dışı soru: cevap verilmez, nazik sabit mesaj
    const OFF = 'Bu soru bugünkü konumuzun dışında. Konumuzla ilgili bir sorunuz varsa seve seve cevaplarım.';
    ok('S istem: konu adı ve konu dışı kuralı var; şüphede cevap verilmez', /seminerin konusuyla \(“Türk Soyu ve Türk Dili”\)/.test(last) && /KONU_DIŞI/.test(last) && /emin değilsen konu dışı say/.test(last));
    for (const q of ['Bana köfte tarifi verir misin?', 'Dünkü maç kaç kaç bitti?']) { await p.fill('#qi', q); await p.click('#qs'); await waitTxt(p, '#qa2', 'konumuzun dışında'); ok('S konu dışı soruya cevap verilmez: ' + q, (await txt(p, '#qa2')) === OFF, await txt(p, '#qa2')); }
    // sohbet: yapay zekâya hiç sorulmadan aynı sabit mesaj; ilgisiz soruda cevap hiç istenmez
    { w.log.length = 0; await p.fill('#qi', 'Nasılsın?'); await p.click('#qs'); await waitTxt(p, '#qa2', 'konumuzun dışında'); ok('S “Nasılsın?” sorusuna cevap verilmez, istek harcanmaz', (await txt(p, '#qa2')) === OFF && w.log.length === 0, [await txt(p, '#qa2'), w.log.length]);
      await p.fill('#qi', 'Kek tarifi ver'); await p.click('#qs'); await T.sleep(150); await waitTxt(p, '#qa2', 'konumuzun dışında'); ok('S ilgisiz soruda yalnızca ayırma isteği gider; konu ve başlıklar istemde', w.log.length === 1 && /Seminerde anlatılan başlıklar: .+ · /.test(w.log[0].input) && /“Türk Soyu ve Türk Dili”/.test(w.log[0].input), w.log.length);
      await p.fill('#qi', 'Teşekkür ederim'); await p.click('#qs'); await waitTxt(p, '#qa2', '^Rica ederim'); ok('S teşekküre kısa karşılık', w.log.length === 1); }
    ok('S konu dışı mesajı sesli de okunur', (await p.evaluate(() => (window.__spoken || []).join(' '))).includes('konumuzun dışında') || w.ttsReqs.some((x) => /konumuzun dışında/.test(x.text)));
    // internet yoksa bile cevap
    w.wiki = () => Promise.reject(new Error('ağ yok')); w.log.length = 0; await p.fill('#qi', 'Kızılelma nedir?'); await p.click('#qs'); await T.sleep(100); await p.waitForFunction(() => /1919/.test(document.getElementById('qa2').textContent));
    ok('S Vikipedi’ye ulaşılamazsa genel bilgiyle cevap verir', /internetten bilgi alınamadı/.test(w.log[w.log.length - 1].input));
    // arama izni olan anahtar: tek istek, web araması açık
    w.ai.fail = null; w.core.api.keySet('gemini', 'g-anahtar-ucretli-1'); w.log.length = 0; await p.fill('#qi', 'Ergenekon nedir?'); await p.click('#qs'); await T.sleep(100); await p.waitForFunction(() => /1919/.test(document.getElementById('qa2').textContent));
    ok('S arama izni olan anahtarda web araması da kullanılır', w.log.length === 2 && !w.log[0].tools && !!w.log[1].tools, w.log.map((x) => !!x.tools));
    ok('S seminer ekranında “quiz” ve yapay zekâ yazısı yok', !/quiz|yapay zek|gemini/i.test(await p.evaluate(() => document.body.innerText)));
  } finally { await c.close(); await w.close(); }
}

async function look(T) {
  const { ok, txt, waitTxt, newCtx, open, browser, startWorld } = T;
  const TH = require('../../renderer/host-theme'), w = await startWorld(), c = await newCtx(browser, w);
  const cur = (p) => p.evaluate(() => { const r = document.documentElement, s = getComputedStyle(r); return { mode: r.getAttribute('data-theme'), bg: s.getPropertyValue('--bg').trim(), hd: s.getPropertyValue('--hd').trim(), ac: s.getPropertyValue('--ac').trim(), body: getComputedStyle(document.body).backgroundColor }; });
  const css = (h) => 'rgb(' + [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16)).join(', ') + ')';
  const pick = async (p, id) => {
    await p.click('#hx-themes label:has(input[value=' + id + '])');
    for (let i = 0; i < 200 && w.core.settings.get().look.theme !== id; i++) await T.sleep(20);
    await p.waitForFunction((hd) => getComputedStyle(document.documentElement).getPropertyValue('--hd').trim() === hd, TH.tokens(w.core.settings.get().look, w.core.settings.get().look.mode === 'dark').hd, { timeout: 5000 });
  };
  try {
    w.core.secrets.set('openai', T.KEY);
    let p = await open(c, w.url); await p.waitForSelector('#hx-logo:not([hidden])');
    ok('R simge üst şeritte görünür ve yüklenir', await p.evaluate(() => { const i = document.getElementById('hx-logo'); return i.complete && i.naturalWidth > 0 && /simge\.png$/.test(i.src); }) && (await txt(p, '#hx-org')) === 'Seminer Asistanı');
    const L0 = TH.tokens({ theme: 'ocaklar' }, false);
    ok('R ilk açılışta Ülkü Ocakları (amblem mavisi) düzeni', (await cur(p)).hd === L0.hd && (await cur(p)).body === css(L0.bg), await cur(p));
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]');
    ok('R tüm düzenler ve “Kendi renklerim” listelenir', (await p.$$('#hx-themes label')).length === TH.IDS.length && !(await p.isVisible('#hx-cust')));
    let bad = [];
    for (const t of TH.THEMES) { await pick(p, t.id); const s = await cur(p); if (s.hd !== t.light.hd || s.ac !== t.light.ac || s.body !== css(t.light.bg)) bad.push([t.id, s]); }
    ok('R her düzen seçilince hemen uygulanır', bad.length === 0, bad);
    await p.keyboard.press('ArrowLeft'); await p.waitForFunction(() => (document.querySelector('#hx-themes input:checked') || {}).value === 'bozkir');
    for (let i = 0; i < 100 && w.core.settings.get().look.theme !== 'bozkir'; i++) await T.sleep(20); await T.sleep(150);
    ok('R klavye ile de seçilir, odak kaybolmaz', await p.evaluate(() => document.activeElement && document.activeElement.value === 'bozkir'));
    await p.check('input[name=hx-mode][value=dark]'); await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    ok('R koyu görünüm', (await cur(p)).bg === TH.tokens({ theme: 'bozkir' }, true).bg);
    await pick(p, 'turkuaz'); await p.click('#hx-lookclose'); await p.reload(); await p.waitForSelector('.wkc');
    ok('R yeniden açılışta düzen ve koyu görünüm hatırlanır; ilk boyama da doğru', (await cur(p)).hd === TH.tokens({ theme: 'turkuaz' }, true).hd && w.core.settings.get().look.mode === 'dark');
    // kendi renkleri
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]'); await p.check('input[name=hx-mode][value=light]'); await pick(p, 'ozel');
    ok('R “Kendi renklerim” seçilince renk kutuları açılır', await p.isVisible('#hx-cmain') && await p.isVisible('#hx-cacc'));
    await p.fill('#hx-cmain', '#ffe600'); await p.waitForFunction(() => getComputedStyle(document.documentElement).getPropertyValue('--hd').trim() === '#ffe600');
    await p.fill('#hx-cacc', '#00c8ff'); await p.locator('#hx-cacc').dispatchEvent('change');
    for (let i = 0; i < 50 && w.core.settings.get().look.accent !== '#00c8ff'; i++) await T.sleep(40);
    const C = TH.tokens({ theme: 'ozel', main: '#ffe600', accent: '#00c8ff' }, false); await T.sleep(150); const s = await cur(p);
    ok('R kendi renkleri uygulanır; açık renk okunacak tona çekilir', s.hd === '#ffe600' && s.ac === C.ac && C.ac !== '#00c8ff' && w.core.settings.get().look.main === '#ffe600', [s, w.core.settings.get().look]);
    // kurum adı ve logosu
    await p.fill('#hx-orgin', '  Örnek <b>Şube</b> '); await p.click('#hx-orgsave'); await waitTxt(p, '#hx-lookst', 'Ad kaydedildi');
    ok('R kurum adı üst şeritte düz yazı olarak görünür', (await txt(p, '#hx-org')) === 'Örnek <b>Şube</b>' && (await p.$('#hx-org b')) === null);
    const svg = (n) => Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="' + n + '" height="' + n / 2 + '"><rect width="100%" height="100%" fill="#0a0"/></svg>');
    await p.setInputFiles('#hx-logofile', { name: 'logo.svg', mimeType: 'image/svg+xml', buffer: svg(2000) }); await waitTxt(p, '#hx-lookst', 'Logo kaydedildi');
    const g = await p.evaluate(async () => { const i = document.getElementById('hx-logo'); await i.decode(); return [i.className, i.naturalWidth, i.naturalHeight, i.src.slice(0, 22)]; });
    ok('R logo küçültülüp PNG olarak saklanır ve gösterilir', g[0] === 'hx-own' && g[1] === 360 && g[2] === 180 && g[3] === 'data:image/png;base64,', g);
    const ico = require('fs').readFileSync(w.core.logo.icon()), dir = [0, 1, 2, 3].map((i) => [ico[6 + i * 16] || 256, ico.readUInt32LE(6 + i * 16 + 8), ico.readUInt32LE(6 + i * 16 + 12)]);
    const o32 = dir[1][2] + 40, at = (x, y) => [...ico.subarray(o32 + ((31 - y) * 32 + x) * 4, o32 + ((31 - y) * 32 + x) * 4 + 4)];
    ok('R masaüstü simgesi için .ico üretilir: 16/32/48/256, ortası yeşil, üstü saydam', JSON.stringify(dir.map((d) => d[0])) === '[16,32,48,256]' && dir[3][1] + dir[3][2] === ico.length && at(16, 16)[1] > 150 && at(16, 16)[0] < 20 && at(16, 16)[3] === 255 && at(16, 1)[3] === 0, [dir, at(16, 16), at(16, 1)]);
    if (process.env.KEEP_ICO) require('fs').writeFileSync(process.env.KEEP_ICO, ico);
    ok('R “masaüstü simgesi olarak da kullan” kutusu logo varken görünür ve işaretli', await p.isVisible('#hx-icrow') && await p.isChecked('#hx-icon'));
    await p.setInputFiles('#hx-logofile', { name: 'x.png', mimeType: 'image/png', buffer: Buffer.from('resim değil') }); await waitTxt(p, '#hx-lookst', 'resim olarak açılamadı');
    ok('R bozuk dosya anlaşılır mesaj verir, eski logo kalır', w.core.api.logoGet().length > 100 && (await p.getAttribute('#hx-logo', 'class')) === 'hx-own');
    await p.click('#hx-lookclose'); await p.reload(); await p.waitForSelector('#hx-logo.hx-own');
    ok('R logo ve ad yeniden açılışta duruyor', (await txt(p, '#hx-org')) === 'Örnek <b>Şube</b>');
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]'); await p.click('#hx-logodel'); await waitTxt(p, '#hx-lookst', 'kaldırıldı');
    await p.click('#hx-lookreset'); await waitTxt(p, '#hx-lookst', 'başa döndü');
    ok('R logo kaldırılır, renkler başa döner, ad korunur', /simge\.png$/.test(await p.evaluate(() => document.getElementById('hx-logo').src)) && (await cur(p)).hd === L0.hd && w.core.settings.get().look.org !== '');
    await p.click('#hx-lookclose');
    // sistem koyuysa ve seçim “bilgisayara uy” ise koyu açılır
    await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    ok('R bilgisayar koyuya geçince program da geçer', (await cur(p)).bg === TH.tokens({ theme: 'ocaklar' }, true).bg);
    await p.emulateMedia({ colorScheme: 'light' });
    // dar pencere: taşma yok
    await p.setViewportSize({ width: 900, height: 620 }); await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]');
    ok('R en küçük pencerede yatay taşma yok', await p.evaluate(() => { const f = document.querySelector('#hx-look .hx-form'); return document.documentElement.scrollWidth <= innerWidth && f.scrollWidth <= f.clientWidth; }));
    ok('R CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
  } finally { await c.close(); await w.close(); }
}
