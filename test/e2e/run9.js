'use strict';
// R: renkler ve logo (hazır düzenler, kendi renkleri, açık/koyu, kurum adı ve logosu, simge)
module.exports = async function (T) {
  const { ok, ONLY, txt, waitTxt, newCtx, open, browser, startWorld } = T;
  if (!ONLY.includes('R')) return;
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
    await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]');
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
    await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]'); await p.check('input[name=hx-mode][value=light]'); await pick(p, 'ozel');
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
    await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]'); await p.click('#hx-logodel'); await waitTxt(p, '#hx-lookst', 'kaldırıldı');
    await p.click('#hx-lookreset'); await waitTxt(p, '#hx-lookst', 'başa döndü');
    ok('R logo kaldırılır, renkler başa döner, ad korunur', /simge\.png$/.test(await p.evaluate(() => document.getElementById('hx-logo').src)) && (await cur(p)).hd === L0.hd && w.core.settings.get().look.org !== '');
    await p.click('#hx-lookclose');
    // sistem koyuysa ve seçim “bilgisayara uy” ise koyu açılır
    await p.emulateMedia({ colorScheme: 'dark' }); await p.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark');
    ok('R bilgisayar koyuya geçince program da geçer', (await cur(p)).bg === TH.tokens({ theme: 'ocaklar' }, true).bg);
    await p.emulateMedia({ colorScheme: 'light' });
    // dar pencere: taşma yok
    await p.setViewportSize({ width: 900, height: 620 }); await p.click('#hx-look-open'); await p.waitForSelector('#hx-look[open]');
    ok('R en küçük pencerede yatay taşma yok', await p.evaluate(() => { const f = document.querySelector('#hx-look .hx-form'); return document.documentElement.scrollWidth <= innerWidth && f.scrollWidth <= f.clientWidth; }));
    ok('R CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
  } finally { await c.close(); await w.close(); }
};
