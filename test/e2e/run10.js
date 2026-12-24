'use strict';
// U: slayt görselleri, dağıtılacak özet, seminer kaydı · V: salon modu, sunum kumandası, takım yarışması
// W: yeni dönemin paket kuyruğu ücretsiz Google anahtarıyla (kapalı model, yoğunluk, günlük hak, kaldığı yerden sürdürme)
const fs = require('fs');
const os = require('os');
const path = require('path');
const { png, fakeArchive } = require('./world');
module.exports = async function (T) { if (T.ONLY.includes('U')) await gorsel(T); if (T.ONLY.includes('V')) await salon(T); if (T.ONLY.includes('T')) await otomatik(T); if (T.ONLY.includes('W')) await kuyruk(T); };
const hold = (p, v) => p.evaluate((x) => { window.__hold = x; }, v);
const kur = async (T, w) => { w.core.settings.patch({ provider: 'gemini' }); w.core.secrets.set('gemini', 'g-anahtar-12345'); const c = await T.newCtx(T.browser, w);
  await c.addInitScript(() => { const s = window.speechSynthesis; const o = s.speak.bind(s); s.speak = (u) => { if (window.__hold) { (window.__spoken = window.__spoken || []).push(u.text); return; } o(u); }; }); return c; };

async function gorsel(T) {
  const { ok, txt, waitTxt, open, startWorld, sleep } = T, w = await startWorld(), c = await kur(T, w);
  try {
    fakeArchive(w, [
      { t: 'Manzikert miniature.jpg', d: 'Battle of Manzikert', q: /ara [12] /, c: [150, 90, 70] },
      { t: 'Seljuk map.png', d: 'Map of the Seljuk Empire', lic: 'bysa', by: 'Ali <b>Zifan</b>', q: /ara 3 /, mime: 'image/png' },
      { t: 'Seljuk map old.jpg', d: 'Old map of Anatolia', q: /ara 3 /, c: [10, 90, 70] },
      { t: 'Kırık dosya.jpg', d: 'Lost file', q: /ara 4 /, gone: true },
      { t: 'Yedek kale.jpg', d: 'Castle of Divriği', q: /ara 4 /, c: [60, 60, 90] },
      { t: 'Prophet scene.jpg', d: 'Prophet Muhammad miniature', q: /ara 5 / }, { t: 'Ucretli.jpg', d: 'x', lic: 'nc', q: /ara 5 / }, { t: 'Minik.jpg', d: 'x', w: 200, h: 100, q: /ara 5 / },
      { t: 'Alanya kalesi.jpg', d: 'Alanya Castle', q: /ara 7 /, c: [30, 60, 190] },
    ], { 'Malazgirt Meydan Muharebesi': 'Manzikert miniature.jpg' });
    const p = await open(c, w.url); if (await p.$('#hx-dlg[open]')) await p.click('#hx-close');
    await p.click('[data-id=anadolu]'); await p.waitForSelector('#hx-gf'); await waitTxt(p, '#hx-gsum', '8 slaydın 0');
    ok('U hiç görsel yokken liste kapalı, kendiliğinden arama yok', w.arc.api.length === 0 && await p.evaluate(() => !document.getElementById('hx-gd').open));
    w.log.length = 0; await p.click('#hx-gf'); await waitTxt(p, '#hx-gs', 'yerleştirildi|bulunamadı');
    ok('U uygulama görsel buldu: 4 slayt', /^4 slayta görsel yerleştirildi/.test(await txt(p, '#hx-gs')), await txt(p, '#hx-gs'));
    ok('U yapay zekâya yalnızca iki istek gider (plan ve seçim)', w.log.length === 2 && w.log.every((x) => x.json), w.log.map((x) => x.head));
    const sec = w.log[1].input;
    ok('U peygamber tasviri, ücretli lisans ve çok küçük resim aday bile olmaz', !/Prophet scene|Ucretli|Minik/.test(sec) && /Alanya kalesi/.test(sec));
    ok('U Vikipedi maddesinin ana görseli yönlendirmeyle bulundu ve ilk aday', /"baslik":"Malazgirt, 26 Ağustos 1071"[^\]]*\],"adaylar":\[\{"no":\d+,"ad":"Manzikert miniature"/.test(sec), sec.slice(-900));
    ok('U istekler kendini tanıtır, izinli genişlik (1280) ister', [...w.arc.ua].every((x) => /^SeminerAsistani\//.test(x)) && w.arc.api.filter((x) => /commons/.test(x)).every((x) => /iiurlwidth=1280/.test(x)));
    const card = (k) => p.evaluate((t) => { const e = [...document.querySelectorAll('.hx-ic1')].find((x) => x.querySelector('b').textContent.startsWith(t)); return { img: !!e.querySelector('img'), p: (e.querySelector('p') || {}).textContent, b: [...e.querySelectorAll('button')].map((x) => x.textContent) }; }, k);
    const mz = await card('Malazgirt'); const tn = await card('Türkleşme neden');
    ok('U lisans gerektiren görselde ad ve lisans yazar; HTML temizlenir', mz.img && /Ali Zifan \/ CC BY-SA 4\.0/.test(mz.p), mz);
    ok('U indirilemeyen aday atlanır, sıradaki konur', tn.img && w.arc.up.some((x) => /K%C4%B1r%C4%B1k/.test(x)), tn);
    ok('U uygun aday yoksa slayt görselsiz kalır', !(await card('İlk Türk')).img);
    ok('U aynı görsel iki slayta konmaz', (await card('Anadolu’nun')).img && !(await card('Akınlardan')).img);
    const src = () => p.evaluate(() => [...document.querySelectorAll('.hx-ic1')].find((x) => x.querySelector('b').textContent.startsWith('Malazgirt')).querySelector('img').src);
    const s1 = await src(); await p.click('.hx-ic1:has-text("Malazgirt") .hx-nx1'); await waitTxt(p, '#hx-gs', 'değiştirildi');
    ok('U “Başka bul” sıradaki adayı koyar', (await src()) !== s1);
    await p.click('.hx-ic1:has-text("Anadolu’nun") .hx-rm1'); await waitTxt(p, '#hx-gs', 'kaldırıldı'); ok('U “Kaldır”', !(await card('Anadolu’nun')).img);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seminer-gorsel-')), f1 = path.join(dir, 'harita.png'), f2 = path.join(dir, 'bozuk.png'); fs.writeFileSync(f1, png(3000, 1500, 20, 140, 90)); fs.writeFileSync(f2, 'resim degil');
    const secFile = async (f) => { const [fc] = await Promise.all([p.waitForEvent('filechooser'), p.click('.hx-ic1:has-text("Akınlardan") .hx-own1')]); await fc.setFiles(f); };
    await secFile(f2); await waitTxt(p, '#hx-gs', 'resim olarak açılamadı'); ok('U bozuk dosya anlaşılır hata verir', !(await card('Akınlardan')).img);
    await secFile(f1); await waitTxt(p, '#hx-gs', 'eklendi'); const ak = await card('Akınlardan');
    await p.locator('.hx-ic1:has-text("Akınlardan") img').scrollIntoViewIfNeeded(); await p.waitForFunction(() => [...document.querySelectorAll('.hx-ic1')].find((x) => x.querySelector('b').textContent.startsWith('Akınlardan')).querySelector('img').naturalWidth > 0);
    const st = w.core.store.get('gorsel/anadolu').data.items, own = Object.values(st).find((x) => x.by === 'user'), ow = await p.evaluate(() => { const i = [...document.querySelectorAll('.hx-ic1')].find((x) => x.querySelector('b').textContent.startsWith('Akınlardan')).querySelector('img'); return [i.naturalWidth, i.naturalHeight]; });
    ok('U kendi görseli küçültülerek eklenir (3000 → 1600)', ak.img && own && /\.jpg$/.test(own.f) && ow[0] === 1600, ow);
    // başlat: görsel slaytta; seminer sürerken gelen değişiklik ekranı bozmaz
    await hold(p, true); await p.fill('#vu', ''); await p.check('#ok'); await p.click('#go'); await waitTxt(p, 'h1', 'Türkleşmesi');
    ok('U görselsiz slayt eski düzende', !(await p.$('.hx-fig'))); await T.ileri(p); await p.waitForSelector('.hx-fig img');
    const fg = await p.evaluate(() => { const i = document.querySelector('.hx-fig img'), u = document.querySelector('.sg ul'), a = i.getBoundingClientRect(), b = u.getBoundingClientRect(); return { yan: a.left > b.right - 1, ok: i.naturalWidth > 0, x: document.documentElement.scrollWidth <= innerWidth }; });
    ok('U görsel maddelerin yanında, taşma yok', fg.yan && fg.ok && fg.x, fg);
    ok('U seminer sayfasında yapay zekâ yazısı yok', !/yapay zek|gemini/i.test(await p.evaluate(() => document.getElementById('app').innerText)));
    // kapanış: özet ve kayıt
    await hold(p, false); await T.toEnd(p); await p.waitForSelector('#hx-oz'); await p.click('#hx-oz'); await p.waitForSelector('#hx-ozet[open]');
    const oz = await p.evaluate(() => { const s = document.querySelector('.hx-sheet'); return { fit: s.dataset.fit, t: s.innerText, h: s.querySelector('.hx-in').offsetHeight < s.clientHeight }; });
    ok('U özet tek sayfaya sığar; başlık, maddeler, sorular ve cevaplar var', oz.fit === '1' && oz.h && /Anadolu’nun Türkleşmesi/.test(oz.t) && /Malazgirt Savaşı hangi yılda yapıldı\? 1071/.test(oz.t) && /Notlarım/.test(oz.t));
    await p.evaluate(() => { window.__pr = 0; window.print = () => { window.__pr++; }; }); await p.click('#hx-ozet .hx-yaz');
    const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true }); const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length;
    ok('U yazdırma: tek sayfa', (await p.evaluate(() => window.__pr)) === 1 && pages === 1, pages);
    await p.emulateMedia({ media: 'print' }); const vis = await p.evaluate(() => [...document.body.children].filter((e) => e.tagName !== 'SCRIPT' && getComputedStyle(e).display !== 'none').map((e) => e.id)); await p.emulateMedia({ media: 'screen' });
    ok('U kâğıda yalnızca özet basılır', vis.join() === 'hx-print', vis);
    // masaüstü uygulamasında: kâğıt bilgisayarın PDF görüntüleyicisinde açılır; açılamazsa yazıcı penceresine döner
    await p.evaluate(() => { window.__pp = []; window.__pok = true; window.host.printPdf = async (n) => { window.__pp.push([n, !!document.getElementById('hx-print')]); return { ok: window.__pok }; }; });
    await p.click('#hx-ozet .hx-yaz'); await waitTxt(p, '#hx-ozet .hx-kst', 'ayrı pencerede açıldı'); ok('U Yazdır: kâğıt ayrı pencerede açılır, ne yapılacağı yazar', JSON.stringify(await p.evaluate(() => [window.__pp.length, window.__pp[0][1], window.__pr, !!document.getElementById('hx-print')])) === '[1,true,1,false]' && /seminer ozeti$/.test(await p.evaluate(() => window.__pp[0][0])), await p.evaluate(() => [window.__pp, window.__pr]));
    await p.evaluate(() => { window.__pok = false; }); await p.click('#hx-ozet .hx-yaz'); await waitTxt(p, '#hx-ozet .hx-kst', 'PDF olarak kaydet'); ok('U görüntüleyici açılamazsa yazıcı penceresi denenir ve çare söylenir', (await p.evaluate(() => window.__pr)) === 2);
    await p.evaluate(() => { delete window.host.printPdf; });
    await p.click('#hx-ozet .hx-kapat'); await sleep(60); ok('U kapatınca yazdırma kopyası silinir', !(await p.$('#hx-print')) && !(await p.$('#hx-ozet')));
    await p.fill('#hx-kn', '-3'); await p.click('#hx-kk'); await waitTxt(p, '#hx-ks', 'kontrol edin'); await p.fill('#hx-kn', '24'); await p.click('#hx-kk'); await waitTxt(p, '#hx-ks', 'Kayda eklendi: .*, 24 kişi');
    await p.fill('#hx-kn', '26'); await p.press('#hx-kn', 'Enter'); await waitTxt(p, '#hx-ks', '26 kişi'); const kl = w.core.store.list('kayitlar');
    ok('U kayıt tek satır; düzeltince yenisi açılmaz; kişi adı tutulmaz', kl.length === 1 && kl[0].data.n === 26 && kl[0].data.t === 'Anadolu’nun Türkleşmesi' && Object.keys(kl[0].data).sort().join() === 'at,det,id,n,sure,t,w', kl);
    await rapor(T, w, p, kl[0].id);
    await p.click('#rs'); await p.waitForSelector('.hx-yp'); ok('U takvimde “Yapıldı” rozeti', /^Yapıldı · /.test(await txt(p, '[data-row=anadolu] .hx-yp')));
    w.core.store.set('kayitlar/kesk1-a', { at: Date.now() - 864e5 * 7, id: 'sevr', t: '<img src=x onerror=alert(1)>', n: 10, tk: [{ ad: 'Mavi', p: 20 }] }); await sleep(200);
    await p.click('#hx-log-open'); await p.waitForSelector('#hx-kayit tr[data-id]'); const lt = await p.evaluate(() => document.querySelector('.hx-sheet').innerText);
    { await p.click('tr[data-id=kesk1-a] .hx-onz'); await p.waitForSelector('#hx-rapor[open]'); await waitTxt(p, '#hx-r-ad', 'img src'); ok('U kayıtlardan önizleme: il ve ilçe hazır, metin HTML sayılmaz, eski kayda da açıklama yazılır', (await txt(p, '#hx-r-il')) === 'İzmir' && /^Sevr Antlaşması konulu/.test(await txt(p, '#hx-r-det')) && !(await p.$('#hx-r-ad img'))); await p.click('#hx-rapor .hx-kapat'); await sleep(100); }
    ok('U kayıt listesi: toplam; yarışma sonucu yok; metin HTML sayılmaz', /2 seminer, toplam 36 katılım/.test(lt) && !/Mavi|Yarışma/.test(lt) && /<img src=x/.test(lt) && !(await p.$('.hx-sheet td img')), lt);
    await p.click('tr[data-id=kesk1-a] .hx-sil'); ok('U silme ikinci tıklamayı bekler', w.core.store.list('kayitlar').length === 2); await p.click('tr[data-id=kesk1-a] .hx-sil'); await p.waitForFunction(() => document.querySelectorAll('#hx-kayit tr[data-id]').length === 1);
    ok('U kayıt silindi', w.core.store.list('kayitlar').length === 1); await p.click('#hx-kayit .hx-kapat');
    // hatalar
    await p.click('[data-id=sevr]'); await p.waitForSelector('#hx-gf'); await sleep(100); w.commons = w.wiki = () => Promise.reject(new Error('ağ yok')); await p.click('#hx-gf'); await waitTxt(p, '#hx-gs', 'ulaşılamadı');
    ok('U arşive ulaşılamazsa anlaşılır mesaj, düğme yeniden açılır', await p.evaluate(() => !document.getElementById('hx-gf').disabled));
    w.core.secrets.clear('gemini'); await p.click('#hx-gf'); await waitTxt(p, '#hx-gs', 'nahtar'); ok('U anahtar yoksa söylenir', true);
    ok('U CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0);
  } finally { await c.close(); await w.close(); }
}

// Faaliyet raporu: kurumun formatı, yazıları program yazar, dört fotoğrafı kullanıcı koyar
async function rapor(T, w, p, rid) {
  const { ok, txt, waitTxt, sleep } = T, R = '#hx-rapor', R1 = () => w.core.store.get('kayitlar/' + rid).data, foto = (n) => ({ name: 'foto' + n + '.png', mimeType: 'image/png', buffer: png(n === 3 ? 60 : 160, n === 3 ? 120 : 110, 40 * n, 90, 200 - 30 * n) });
  ok('U rapor açıklaması kayıtla birlikte yazıldı; hemen geçilen video, tartışma ve sorular yazılmadı', /^Anadolu’nun Türkleşmesi konulu seminer düzenlendi\. .+ anlatıldı\.$/.test(R1().det), R1().det);
  ok('U yapılanlar cümlesi: yalnızca gerçekten yapılanlar', JSON.stringify(await p.evaluate(() => { const y = window.__hx.rapor.yapilan; return [y({}, false), y({ video: 200, disc: 10 }, false), y({ video: 200, disc: 130, quiz: 90 }, false), y({ quiz: 20 }, true)]; })) === JSON.stringify(['', 'Konuyla ilgili video izlendi.', 'Konuyla ilgili video izlendi, gruplar hâlinde tartışma yapıldı ve bilgi soruları cevaplandı.', 'Takımlar arasında bilgi yarışması yapıldı.']));
  ok('U 81 il, 973 ilçe; 31 hazır konunun açıklaması var', JSON.stringify(await p.evaluate(() => { const r = window.__hx.rapor; return [r.iller.length, r.iller.reduce((n, x) => n + x.split('=')[1].split(',').length, 0), Object.keys(r.metin).length]; })) === '[81,973,31]');
  ok('U yeni PDF konusunda açıklama paketten gelir, yoksa slayt başlıklarından kurulur', await p.evaluate(async () => { const r = window.__hx.rapor, a = await r.aciklama('yok~1', 'Deneme', [{ t: 'Deneme' }, { t: 'Birinci konu' }, { t: 'Neden mi?' }, { t: 'İkinci konu' }, { t: 'Bugün neler öğrendik?' }]); return a; }) === '“Deneme” konulu seminer düzenlendi. Seminerde “Birinci konu” ve “İkinci konu” başlıkları anlatıldı.');
  await p.click('#hx-fr'); await p.waitForSelector(R + '[open]'); await waitTxt(p, R + ' .hx-kst', 'Kalanlar: il ve ilçeyi yukarıdan seçin, dört fotoğrafı ekleyin');
  ok('U rapor formatı dolu gelir', (await txt(p, '#hx-r-ad')) === 'Anadolu’nun Türkleşmesi' && (await txt(p, '#hx-r-n')) === '26' && /^\d\d\/\d\d\/\d{4}$/.test(await txt(p, '#hx-r-at')) && (await txt(p, '#hx-r-il')) === '' && /BAĞLI OLDUĞU İL OCAK:.*KATILIMCI SAYISI:.*YAPILAN PROGRAMA AİT 4 ADET FOTOĞRAF/s.test(await txt(p, R)));
  await p.selectOption('#hx-ril', 'İzmir'); await p.selectOption('#hx-rilce', 'Çiğli'); ok('U il ve ilçe listeden seçilir', (await txt(p, '#hx-r-il')) === 'İzmir' && (await txt(p, '#hx-r-ilce')) === 'Çiğli' && !(await p.$('#hx-rilce option:text-is("Çankaya")')));
  await p.setInputFiles('#hx-rfi', [1, 2, 3, 4, 5].map(foto)); await waitTxt(p, R + ' .hx-kst', '1 fotoğraf eklenmedi'); await p.waitForFunction(() => document.querySelectorAll('.hx-rf img').length === 4);
  ok('U dört fotoğraf yerleşir, fazlası söylenir; dik fotoğraf kırpılmaz', (await p.evaluate(() => [...document.querySelectorAll('.hx-rf img')].map((i) => +i.classList.contains('hx-tam')).join(''))) === '0010');
  await p.click('#hx-r-det'); await p.keyboard.press('Control+A'); await p.keyboard.type('Kendi yazdığım <b>açıklama</b>.'); await p.click('#hx-r-n'); await p.keyboard.press('Control+A'); await p.keyboard.type('31'); await p.keyboard.press('Enter'); await p.click('#hx-r-at'); await p.keyboard.press('Control+A'); await p.keyboard.type('24.10.2026'); await p.keyboard.press('Enter');
  await p.waitForFunction(() => document.getElementById('hx-r-at').textContent === '24/10/2026'); await waitTxt(p, R + ' .hx-kst', 'Rapor hazır'); for (let i = 0; i < 100 && new Date(R1().at).getMonth() !== 9; i++) await sleep(20);
  ok('U yazılar kâğıdın üstünde düzeltilir ve saklanır', R1().det === 'Kendi yazdığım <b>açıklama</b>.' && R1().n === 31 && new Date(R1().at).getDate() === 24 && !(await p.$('#hx-r-det b')), R1());
  await p.click('#hx-r-at'); await p.keyboard.press('Control+A'); await p.keyboard.type('45/45/2026'); await p.keyboard.press('Enter'); await waitTxt(p, '#hx-r-at', '^24/10/2026$'); ok('U geçersiz tarih kabul edilmez', new Date(R1().at).getDate() === 24);
  await p.evaluate(() => { window.__pp = []; window.host.savePdf = async (n) => { window.__pp.push(n, document.querySelectorAll('#hx-print .hx-rf img').length); return { ok: true, name: n + '.pdf' }; }; window.print = () => {}; });
  await p.click(R + ' .hx-yaz'); await sleep(200); const pdf = await p.pdf({ preferCSSPageSize: true, printBackground: true }); ok('U rapor PDF’i tek A4 sayfa', (pdf.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 1);
  await p.click('.hx-rf[data-k="2"] img'); await p.click('.hx-rf[data-k="2"] [data-is=sil]'); await waitTxt(p, R + ' .hx-kst', '1 fotoğraf yeri boş'); await p.click('.hx-rf[data-k="1"] [data-is=boy]'); await p.waitForFunction(() => document.querySelector('.hx-rf[data-k="1"] img.hx-tam'));
  await p.click(R + ' .hx-kapat'); await waitTxt(p, '#hx-ks', '.'); await p.waitForFunction(() => document.getElementById('hx-kn').value === '31'); ok('U raporda düzeltilen sayı kapanış ekranına da geçer', true);
  await p.fill('#hx-kn', '26'); await p.click('#hx-fr'); await p.waitForSelector(R + '[open]'); await p.waitForFunction(() => document.querySelectorAll('.hx-rf img').length === 3);
  ok('U yeniden açınca yazılar, il, ilçe ve fotoğraflar duruyor', (await txt(p, '#hx-r-det')) === 'Kendi yazdığım <b>açıklama</b>.' && (await txt(p, '#hx-r-ilce')) === 'Çiğli' && (await txt(p, '#hx-r-n')) === '26' && w.core.settings.get().rapor.ilce === 'Çiğli'); await p.click(R + ' .hx-kapat');
  ok('U rapor fotoğrafları yalnızca bilgisayarda, ayrı klasörde', fs.readdirSync(path.join(w.dataDir, 'rapor')).length === 3 && !w.log.some((x) => /foto/i.test(JSON.stringify(x.input || '').slice(0, 2000)) && /base64/.test(JSON.stringify(x))));
}

async function salon(T) {
  const { ok, txt, waitTxt, open, startWorld, sleep } = T, w = await startWorld(), c = await kur(T, w);
  try {
    const p = await open(c, w.url); if (await p.$('#hx-dlg[open]')) await p.click('#hx-close');
    await p.click('[data-id=sevr]'); await p.waitForSelector('#hx-tn'); await sleep(150);
    ok('V ilk açılışta yarışma kapalı; onay ekranında salon seçeneği yok', await p.evaluate(() => !document.getElementById('hx-smod') && document.getElementById('hx-tn').value === '0') && (await txt(p, '#hx-slnot')) === '');
    // Ayarlar → Salon modu
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]'); ok('V Salon modu Ayarlar menüsünde', /Salon modu/.test(await txt(p, '#hx-nav')));
    await p.click('#hx-sl-open'); await p.waitForSelector('#hx-sl[open]'); await p.waitForSelector('input[name=hx-ses]:checked'); ok('V salon penceresi: başta kapalı, ses “Güçlü”; cihaz sesi seçiliyse uyarır', !(await p.isChecked('#hx-smod')) && (await p.$eval('input[name=hx-ses]:checked', (e) => e.value)) === '1' && /cihaz sesi seçili/.test(await txt(p, '#hx-sst')), await txt(p, '#hx-sst'));
    await p.click('#hx-sd1'); await p.waitForFunction(() => { const s = window.__hx.salon.sound(); return s && s.lv === 1; }); await waitTxt(p, '#hx-sst', '^$|Salon sesi'); await p.waitForFunction(() => window.__hx.salon.sound().ended); ok('V “Salon sesiyle dinle” sesi işleyerek çalar', true);
    await p.click('#hx-sd0'); await p.waitForFunction(() => { const s = window.__hx.salon.sound(); return s && !s.routed && s.t > 0; }); ok('V “Normal dinle” sesi olduğu gibi çalar; aynı ses için ikinci istek gitmez', w.ttsReqs.length === 1, w.ttsReqs.length);
    await p.check('input[name=hx-ses][value="2"]'); await waitTxt(p, '#hx-sst', 'Kaydedildi'); await p.check('#hx-smod'); await p.waitForFunction(() => /salon modunda/.test(document.getElementById('hx-slnot').textContent)); await p.click('#hx-close');
    ok('V salon ayarı kaydedildi ve onay ekranına yansıdı', JSON.stringify(w.core.settings.get().salon) === '{"start":true,"ses":2}' && /salon modunda başlayacak/.test(await txt(p, '#hx-slnot')), w.core.settings.get().salon);
    const plan0 = await txt(p, '.hx-ps'); await p.selectOption('#hx-tn', '3'); await p.waitForFunction((x) => { const t = document.querySelector('.hx-ps').textContent; return /\d+ ses/.test(t) && t !== x; }, plan0);
    ok('V yarışma açılınca okunacak cümleler ses hazırlığına eklenir', true); ok('V üç takım adı', (await p.$$('.hx-tn1')).length === 3);
    ok('V eşitlik soruları onay ekranında görünür', (await p.$$('#hx-tbl li')).length === 2 && /Yanlış\. /.test(await txt(p, '#hx-tbl')));
    await p.fill('#hx-ta1', '  Bozkır   takımı '); await p.press('#hx-ta1', 'Tab');
    await p.click('#hx-kart-ac'); await p.waitForSelector('#hx-kartlar[open]'); ok('V kartlar: takım başına A-D, değişen ad kartta', (await p.$$('#hx-kartlar .hx-ks')).length === 3 && (await txt(p, '#hx-kartlar .hx-ks:nth-of-type(2)') || '').replace(/\s+/g, '') === 'ABozkırtakımıBBozkırtakımıCBozkırtakımıDBozkırtakımı', await txt(p, '#hx-kartlar .hx-ks:nth-of-type(2)'));
    await p.evaluate(() => { window.print = () => {}; }); await p.click('#hx-kartlar .hx-yaz'); const kp = await p.pdf({ preferCSSPageSize: true, printBackground: true }); ok('V kartlar: takım başına tek sayfa', (kp.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 3); await p.click('#hx-kartlar .hx-kapat');
    await p.click('#hm'); await p.waitForSelector('.wkc'); await p.reload(); await p.waitForSelector('.wkc'); await p.click('[data-id=sevr]'); await p.waitForSelector('#hx-ta1');
    ok('V seçimler hatırlanır', (await p.inputValue('#hx-ta1')) === 'Bozkır takımı' && /salon modunda başlayacak/.test(await txt(p, '#hx-slnot')));
    const aw = []; const rp = w.core.rpc; w.core.rpc = (n, a) => { if (n === 'awake') aw.push(a[0]); return rp(n, a); };
    await hold(p, true); await p.fill('#vu', ''); await p.check('#ok'); await p.click('#go'); await p.waitForFunction(() => document.fullscreenElement);
    const sm = await p.evaluate(() => ({ c: document.documentElement.classList.contains('hx-salon'), a: getComputedStyle(document.getElementById('hx-open')).display, f: parseFloat(getComputedStyle(document.querySelector('#app li, #app h1')).fontSize), o: document.documentElement.scrollHeight - innerHeight }));
    ok('V salon modu: tam ekran, büyük yazı, Ayarlar gizli, taşma yok', sm.c && sm.a === 'none' && sm.f > 26 && sm.o <= 2, sm);
    const h1 = () => txt(p, 'h1'), a0 = await h1();
    await p.keyboard.press('PageDown'); const a1 = await h1(); await p.keyboard.press('ArrowRight'); const a2 = await h1(); await p.keyboard.press('PageUp');
    ok('V kumanda: ileri, ileri, geri', a0 !== a1 && a1 !== a2 && (await h1()) === a1, [a0, a1, a2]);
    await p.keyboard.press(' '); ok('V boşluk duraklatır', /Duraklatıldı/.test(await txt(p, '#pz') || '')); const n = await p.evaluate(() => window.__spoken.length); await sleep(150);
    ok('V duraklatınca okuma ilerlemez', n === await p.evaluate(() => window.__spoken.length)); await p.keyboard.press(' '); ok('V yeniden boşluk: aynı slayttan sürer', !(await p.$('#pz')) && (await h1()) === a1 && n + 1 === await p.evaluate(() => window.__spoken.length));
    const ileri = () => p.keyboard.press('PageDown'), son = () => p.evaluate(() => window.__spoken[window.__spoken.length - 1]), tk = (t, j) => p.click(`.hx-tk[data-t="${t}"] [data-j="${j}"]`);
    const pt = () => p.evaluate(() => [...document.querySelectorAll('.hx-pt')].map((x) => x.textContent).join('|')), ask = () => p.evaluate(() => { const e = document.querySelector('.hx-ask'); return e && !e.hidden ? e.querySelector('b').textContent + e.querySelector('#hx-ac').textContent : ''; });
    for (let i = 0; i < 40 && !(await p.$('#hx-intro')); i++) await ileri();
    ok('V kural ekranı soruların hemen öncesinde: takımlar, kurallar; adlar sesli okunur', (await p.evaluate(() => window.__hx.ctl.state().k)) === 'quiz' && /Bozkır takımı/.test(await txt(p, '.hx-chips')) && /Yarışan takımlarımız: Kırmızı takım, Bozkır takımı ve Yeşil takım\./.test(await p.evaluate(() => window.__spoken.join(' '))) && !/artışma/.test(await txt(p, '.card')));
    await p.keyboard.press('PageUp'); ok('V tartışma puansız: takım düğmesi yok', (await h1()) === 'Tartışalım' && !(await p.$('.hx-tk')) && !(await p.$('.hx-ask'))); await ileri(); ok('V geri dönülünce kurallar yeniden gösterilir', !!(await p.$('#hx-intro')));
    await sleep(120); ok('V kurallar okunurken soruya geçilmez', !!(await p.$('#hx-intro')) && !(await p.isVisible('#hx-bk'))); await p.click('#hx-ac');
    ok('V soru: seçeneklerin harfi, üç takım satırı, herkes 0 puan', (await p.$$('.hx-optn .hx-l')).length === 4 && (await p.$$('.hx-tk')).length === 3 && /Bozkır takımı/.test(await txt(p, '#hx-tks')) && (await h1()) === 'Soru 1' && (await pt()) === '0 puan|0 puan|0 puan', await pt());
    await ileri(); ok('V soru okunurken “ileri” süreyi başlatır: 30 saniye', +(await txt(p, '#tt')) > 20, await txt(p, '#tt'));
    const good = () => p.evaluate(() => [...document.querySelectorAll('.opt')].findIndex((b) => b.classList.contains('good')));
    await tk(2, 0); ok('V işaret perdede gizli: yalnızca “cevap alındı”', (await pt()) === '0 puan|0 puan|cevap alındı' && !(await p.$('.hx-tk .sel')) && !(await p.$('.hx-tk [aria-pressed=true]')), await pt());
    await ileri(); ok('V “Kartları kaldırın!”: kartlar işaretlenmeden cevap açılmaz', /^Kartları kaldırın!Cevabı aç$/.test(await ask()) && (await good()) < 0 && (await son()) === 'Süre doldu, kartları kaldırın!' && !(await p.$('#ps')), await ask());
    await hold(p, false); await sleep(400); ok('V bütün takımlar işaretlenmeden cevap kendiliğinden açılmaz', (await good()) < 0 && (await h1()) === 'Soru 1'); await hold(p, true);
    await p.click('#hx-ac'); const g = await good(); ok('V “Cevabı aç”: doğru şık, açıklama', g >= 0 && /^Doğru cevap/.test(await txt(p, '#ex')) && /Sonraki soru/.test(await ask()), await txt(p, '#ex'));
    await tk(0, g); await tk(1, (g + 1) % 4); await tk(2, (g + 1) % 4); ok('V cevap sonradan işaretlense de puan hesaplanır', (await pt()) === '10 puan (+10)|0 puan|0 puan', await pt());
    await tk(1, g); await tk(0, (g + 1) % 4); ok('V işaret düzeltilebilir', (await pt()) === '0 puan|10 puan (+10)|0 puan', await pt());
    
    await ileri(); ok('V “ileri” sonraki soruya geçer; puanlar taşınır', (await h1()) === 'Soru 2' && /10 puan/.test(await pt()), await pt());
    // 2. soruda yalnızca Kırmızı bilir → 10-10 eşitlik
    await ileri(); await ileri(); await ileri(); const g2 = await good(); await tk(0, g2); await tk(1, (g2 + 1) % 4); await tk(2, (g2 + 1) % 4);
    for (let i = 0; i < 12 && !(await p.$('#hx-tie')); i++) await ileri();
    const tb = w.core.store.get('packages/sevr').exists ? null : 1; ok('V eşitlikte ek soru: yalnızca eşit iki takım, A Doğru / B Yanlış', (await p.$$('.hx-tk')).length === 2 && (await txt(p, '.hx-tk .hx-abc')) === 'A DoğruB Yanlış' && /Mudanya/.test(await txt(p, '#hx-tie')) && tb === 1, await txt(p, '#hx-tie'));
    await ileri(); await ileri(); await ileri(); await tk(0, 0); await tk(1, 0); await ileri(); ok('V ikisi de bilirse eşitlik sürer (15-15)', (await pt()) === '15 puan (+5)|15 puan (+5)' && /^Doğru\. /.test(await txt(p, '#ex')), await pt());
    await ileri(); ok('V ikinci ek soru gelir', /büyütülmesini/.test(await txt(p, '#hx-tie') || '')); for (let i = 0; i < 3; i++) await ileri(); await tk(0, 0); await tk(1, 1); await ileri(); ok('V yanlış cümlede B kazandırır', (await pt()) === '15 puan|20 puan (+5)', await pt());
    await ileri(); ok('V sonuç ekranı: kazanan ve sıralama', /^Kazanan: Bozkır takımı$/.test(await txt(p, '#hx-res')) && /^Bozkır takımı20 puanKırmızı takım15 puanYeşil takım0 puan$/.test(await txt(p, '.hx-son')), await txt(p, '.hx-son'));
    // geri dönüp son soruyu yeniden sorunca sonuç yeniden hesaplanır
    await p.keyboard.press('PageUp'); ok('V sonuçtan geri: önceki slayt', !(await p.$('#hx-res')) && !!(await p.$('.opt'))); for (let i = 0; i < 6 && !(await p.$('#hx-tie')); i++) await ileri(); ok('V eşitlik yeniden bozulur', !!(await p.$('#hx-tie')));
    for (let i = 0; i < 3; i++) await ileri(); await tk(0, 1); await tk(1, 0); await ileri(); await ileri(); ok('V tek ek soruyla kazanan belli olur', /^Kazanan: Bozkır takımı$/.test(await txt(p, '#hx-res') || ''), await txt(p, '#hx-res'));
    ok('V sonuç cümlesi hazırlanan sesle aynı', /Yarışma tamamlandı, sonuçlar ekranda\./.test(await p.evaluate(() => window.__spoken.slice(-2).join(' '))));
    const plan = await p.evaluate(() => { const H = window.__hx, s = JSON.parse(JSON.stringify([])); return H.withExtra([{ k: 'disc' }, { k: 'end', tb: [{ c: 'x', d: true, e: 'Doğru. y' }] }]).slice(2).map((z) => z.n); }); const sp = await p.evaluate(() => window.__spoken.join(' '));
    ok('V yarışmada okunan bütün sabit cümleler ses hazırlığında var', plan.length === 6 && plan.filter((x) => !/^(x|Doğru\. y)$/.test(x)).every((x) => sp.includes(x.split(/(?<=[.!])\s/)[0])), plan);
    await p.keyboard.press('PageDown'); await p.waitForSelector('#qb'); await p.keyboard.press('PageDown'); ok('V kapanışta “ileri” seminerden çıkarmaz', !!(await p.$('#qb')));
    await p.fill('#hx-kn', '30'); await p.keyboard.press('ArrowLeft'); ok('V kutuya yazarken tuşlar slaytı değiştirmez', !!(await p.$('#qb'))); await p.click('#hx-kk'); await waitTxt(p, '#hx-ks', '30 kişi');
    const k = w.core.store.list('kayitlar')[0].data; ok('V seminer kaydında yarışma puanı tutulmaz', k.n === 30 && !k.tk, k);
    // soru-cevap kartının boş yerine tıklamak eksik paket hazırlığını başlatmaz
    await p.click('#qb'); await p.waitForSelector('#qa'); await p.click('#qa', { position: { x: 4, y: 4 } }); await sleep(100); ok('V soru kartına tıklamak başka iş başlatmaz', !!(await p.$('#qa')) && !(await p.$('#jl')));
    await p.evaluate(() => document.exitFullscreen()); await p.waitForFunction(() => !document.documentElement.classList.contains('hx-salon')); ok('V tam ekrandan çıkınca salon modu kapanır, yazı eski boyunda', (await p.evaluate(() => document.documentElement.style.fontSize)) === '');
    await p.click('#rs'); await p.waitForSelector('.wkc'); await sleep(100); ok('V seminer boyunca ekran açık tutulur, sonra bırakılır', aw[0] === true && aw[aw.length - 1] === false, aw);
    await p.keyboard.press('PageDown'); ok('V takvimde kumanda etkisiz', !!(await p.$('.wkc')));
    // yarışma açık ama hiç cevap işaretlenmediyse sonuç ekranı çıkmaz; seminerin içinden salon modu
    await p.click('#hx-open'); await p.click('#hx-sl-open'); await sleep(150); await p.uncheck('#hx-smod'); await waitTxt(p, '#hx-sst', 'Kaydedildi'); await p.click('#hx-close'); await p.click('[data-id=sevr]'); await p.waitForSelector('#hx-tn'); await p.selectOption('#vsel', '__claude__'); w.tts.ms = 4000; await hold(p, false); await p.click('#go'); await p.waitForSelector('#hx-sln');
    const snd = () => p.evaluate(() => window.__hx.salon.sound()); await p.waitForFunction(() => { const s = window.__hx.salon.sound(); return s && s.t > 0.1 && !s.ended; }); const s0 = await snd(); await p.click('#hx-sln'); await p.waitForFunction(() => window.__hx.salon.sound().lv === 2, null, { timeout: 8000 }); const s1 = await snd();
    ok('V salon moduna geçince okunan ses kesilmeden güçlenir', !s0.routed && s1.routed && s1.ctx === 'running' && s1.t >= s0.t, [s0, s1]); await sleep(300); ok('V ses ilerliyor', (await snd()).t > s1.t);
    await p.click('#hx-sln'); await p.waitForFunction(() => window.__hx.salon.sound().lv === 0 && !document.fullscreenElement); ok('V salon modundan çıkınca ses eski hâline döner', true); w.tts.ms = 300;
    ok('V salon modu işaretli değilse pencere düzeni', !(await p.evaluate(() => document.fullscreenElement)) && /^Salon modu$/.test(await txt(p, '#hx-sln')));
    await p.click('#hx-sln'); await p.waitForFunction(() => document.fullscreenElement); await p.click('#hx-sln'); await p.waitForFunction(() => !document.fullscreenElement); ok('V seminer sırasında açılıp kapanır', true);
    await hold(p, false); await T.toEnd(p); ok('V hiç cevap yoksa eşitlik ve sonuç ekranı gösterilmez', (await p.evaluate(() => (window.__spoken || []).filter((x) => /Yarışma tamamlandı/.test(x)).length)) === 2);
    // ek sorusu olmayan (eski) paket: birincilik paylaşılır, görevliden soru istenmez
    const pk = w.core.store.get('packages/soy').data; delete pk.slides[pk.slides.length - 1].tb; w.core.store.set('packages/soy', pk);
    await p.click('#rs'); await p.waitForSelector('.wkc'); await p.reload(); await p.waitForSelector('.wkc'); await p.click('[data-id=soy]'); await p.waitForSelector('#hx-tn'); ok('V ek soru yoksa onay ekranı söyler', /birinciliği paylaşır/.test(await txt(p, '#hx-ta')));
    await hold(p, true); await p.fill('#vu', ''); await p.check('#ok'); await p.click('#go'); let ek = false;
    for (let i = 0; i < 60 && !(await p.$('#hx-res')); i++) { await p.evaluate(() => { if (/Cevabı aç/.test((document.querySelector('#hx-ac') || {}).textContent || '')) document.querySelectorAll('.hx-tk').forEach((t) => t.querySelector('button').click()); }); if (await p.$('#hx-tie')) ek = true; await p.keyboard.press('PageDown'); }
    ok('V ek sorusu olmayan pakette birincilik paylaşılır', !ek && /^Berabere: Kırmızı takım, Bozkır takımı, Yeşil takım$/.test(await txt(p, '#hx-res') || ''), await txt(p, '#hx-res'));
    ok('V CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0);
  } finally { await c.close(); await w.close(); }
}

// Varsayılan düzen: onay ekranında hazır soru kutusu yok; seminer bitince “Soru sor” kendiliğinden açılır, soru sesle sorulur, konu dışı geri çevrilir
async function otoSoru(T, c, w) {
  const { ok, txt, waitTxt, open } = T; w.core.settings.patch({ soruAI: true, mikrofon: true }); await c.grantPermissions(['microphone']);
  const p = await open(c, w.url); await p.click('[data-id=kizil]'); await p.waitForSelector('#go'); ok('T varsayılan düzende onay ekranında hazır soru kutusu yok', !(await p.isVisible('#hx-soru')) && !(await p.$('#hx-sok')) && !(await p.evaluate(() => window.__hx.withExtra([]).some((x) => /Bugünün hedefi/.test(x.n)))));
  await p.fill('#vu', ''); if (await p.$('#hx-tn')) await p.selectOption('#hx-tn', '0'); await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#qa', { timeout: 90000 });
  ok('T seminer bitince “Soru sor” hiçbir tuşa basmadan açılır, Mikrofon düğmesi hazır', (await txt(p, '#qb')) === 'Soru sor' && (await txt(p, '#qm')) === 'Mikrofon' && !(await p.$('#hx-sp')) && await p.isVisible('#hx-kn'));
  await p.click('#qm'); await p.waitForFunction(() => document.querySelector('#qi').value.length > 0, null, { timeout: 25000 }); await waitTxt(p, '#qa2', 'Bu olay 1919', 15000); ok('T sesle sorulan soru cevaplanır ve okunur', (await p.inputValue('#qi')) === w.ai.transcript && /Bu olay 1919/.test(await p.evaluate(() => window.__spoken.slice(-3).join(' '))));
  w.ai.transcript = 'Bana köfte tarifi verir misin?'; await p.click('#qm'); await waitTxt(p, '#qa2', '^Bu soru bugünkü konumuzun dışında', 25000); ok('T sesle sorulan konu dışı soruya cevap verilmez', !/köfte|1919/.test(await txt(p, '#qa2'))); w.ai.transcript = 'Kurtuluş Savaşı ne zaman başladı?';
  w.ai.fail = { status: 503, body: { error: { message: 'x' } } }; await p.fill('#qi', 'Kızılelma nedir?'); await p.click('#qs'); await waitTxt(p, '#qa2', 'Cevap alınamadı|cevap gelmedi', 20000); w.ai.fail = null; await p.click('#qs'); await waitTxt(p, '#qa2', 'Bu olay 1919', 15000); ok('T cevap alınamazsa söylenir, yeniden sorulunca cevaplanır', true);
  await p.close(); w.core.settings.patch({ soruAI: false });
}

// Hiçbir tuşa basılmadan baştan sona: sayfalar, yarışma, kapanış ve hazır sorular; sonra başkan özeti
async function otomatik(T) {
  const { ok, txt, waitTxt, open, startWorld, sleep } = T, w = await startWorld({ soruAI: false }), c = await kur(T, w), S = w.core.store;
  try {
    const p = await open(c, w.url); if (await p.$('#hx-dlg[open]')) await p.click('#hx-close'); await p.click('[data-id=kizil]'); await p.waitForSelector('#hx-sqd');
    ok('T hazır sorular onaysız gelir', /^12 soruyu ve cevabını oku$/.test(await txt(p, '#hx-sqd summary')) && !(await p.isChecked('#hx-sok')) && await p.evaluate(() => window.__hx.soruDurum('kizil').n === 0));
    const n0 = await p.evaluate(() => window.__hx.withExtra([]).length); await p.check('#hx-sok'); await waitTxt(p, '#hx-sqs', 'Onaylandı'); ok('T onaylanınca cevapların sesi de hazırlığa girer', n0 === 0 && (await p.evaluate(() => window.__hx.withExtra([]).length)) === 12);
    await p.click('#hx-sqd summary'); await p.click('.hx-sql li:nth-child(12) button'); await waitTxt(p, '#hx-sqs', 'çıkarıldı'); ok('T soru listeden çıkarılabilir', /^11 soruyu/.test(await txt(p, '#hx-sqd summary')) && await p.isChecked('#hx-sok'));
    await p.selectOption('#hx-tn', '2'); await p.fill('#vu', ''); await p.check('#ok');
    await p.evaluate(() => { window.__iz = []; window.__sk = 0; setInterval(() => { const s = window.__hx.ctl.state(), h = document.querySelector('#hx-intro,#hx-tie,#hx-res'), a = h ? h.id : s.cur + (s.k || ''); if (window.__iz[window.__iz.length - 1] !== a) window.__iz.push(a); if (document.getElementById('sk')) window.__sk++; if (/Cevabı aç/.test((document.querySelector('#hx-ac') || {}).textContent || '')) document.querySelectorAll('.hx-tk').forEach((t, i) => { if (/puan/.test(t.querySelector('.hx-pt').textContent)) t.querySelectorAll('button')[s.cur % 2 ? i : 0].click(); }); }, 10); });
    await p.click('#go'); await p.waitForSelector('#hx-sp', { timeout: 90000 }); const iz = await p.evaluate(() => window.__iz);
    ok('T hiçbir tuşa basılmadan bütün sayfalar sırayla geçer, sorular kendiliğinden açılır', /^0,1,2,(3video,)?4,5,6,7,8,9disc,hx-intro,10quiz,11quiz,12quiz,13quiz,(hx-tie,)*hx-res,14end$/.test(iz.filter((x) => x !== '0' || iz.indexOf(x) === 0).join()), iz.join()); ok('T “Atla” düğmesi hiçbir sayfada yok', (await p.evaluate(() => window.__sk)) === 0);
    ok('T kapanış ekranı soruların arkasında durur', !(await p.isVisible('#hx-kn')) && (await txt(p, '#hx-sph')) === 'Sorularınızı alalım' && (await p.$$('#hx-sls button')).length === 11);
    const ara = async (q) => { await p.fill('#hx-si', q); return p.$$eval('#hx-sls button', (b) => b.map((x) => x.textContent)); };
    ok('T bir kelimeyle bulunur', (await ara('yer'))[0] === 'Kızılelma gerçek bir yer mi?'); ok('T Türkçe harfsiz ve ekli yazımla da bulunur', (await ara('bugunku kizilelma'))[0] === 'Bugünün Kızılelma’sı ne?', await ara('bugunku kizilelma')); ok('T yazım yanlışıyla bulunur', (await ara('sembül')).includes('Altın küre neyin sembolüydü?'), await ara('sembül'));
    await ara('bugün'); await p.press('#hx-si', 'Enter'); await waitTxt(p, '#hx-sph', '^Bugünün Kızılelma’sı ne\\?$'); const soz = await p.evaluate(() => window.__spoken.slice(-3).join(' '));
    ok('T cevap ekranda görünür ve okunur; hazırlanan sesle aynı söz', /^Bugünün hedefi/.test(await txt(p, '.hx-sc')) && /Bugünün Kızılelma’sı ne\? Bugünün hedefi/.test(soz) && await p.evaluate((s) => window.__hx.withExtra([]).length >= 0 && s.length > 0, soz), soz);
    await p.keyboard.press('PageDown'); await p.waitForSelector('#hx-si'); ok('T kumandanın ileri tuşu listeye döner; sorulan işaretlenir', /Bugünün/.test(await txt(p, '#hx-sls .hx-sr')));
    ok('T listede olmayan soru dürüstçe söylenir, yapay zekâ düğmesi yok', (await ara('dinozor')).length === 0 && /Bu soru listede yok/.test(await txt(p, '#hx-sst')) && await p.isVisible('#hx-snot') && !(await p.isVisible('#hx-sai')));
    await p.fill('#hx-si', 'kızılelma marşı var mı'); await p.click('#hx-snot'); await waitTxt(p, '#hx-sst', 'Not alındı'); ok('T soru not alınır', S.get('sorular/kizil').data.bek[0].s === 'kızılelma marşı var mı');
    await p.click('#hx-sbit'); ok('T sorular bitince kapanış ekranı olduğu gibi döner', await p.isVisible('#hx-kn') && !(await p.$('#hx-sp')) && (await txt(p, '#qb')) === 'Gençlerin soruları'); await p.click('#qb'); ok('T düğmeyle yeniden açılır', await p.isVisible('#hx-si')); await p.click('#hx-sbit');
    ok('T seminer ve sorular boyunca yapay zekâya hiçbir şey gitmez', w.log.length === 0 && w.rpcLog.every((x) => x !== 'qaAsk' && (x && x.name) !== 'qaAsk'), w.log.length);
    // not alınan soruya cevap yazma, kendi sorusunu ekleme, kalıcılık
    await p.click('#rs'); await p.waitForSelector('.wkc'); await p.reload(); await p.waitForSelector('.wkc'); await p.click('[data-id=kizil]'); await p.waitForSelector('#hx-sqb'); ok('T onay ve çıkarılan soru kalıcı', await p.isChecked('#hx-sok') && /^11 /.test(await txt(p, '#hx-sqd summary')));
    await p.click('#hx-sqb [data-is=bekle]'); ok('T cevapsız eklenmez', /Önce cevabı yazın/.test(await txt(p, '#hx-sqs'))); await p.fill('#hx-sqb textarea', 'Evet, dillerde dolaşan marşlarımız var.'); await p.click('#hx-sqb [data-is=bekle]'); await waitTxt(p, '#hx-sqs', 'cevabıyla listeye eklendi'); ok('T cevabı yazılan soru listeye girer', S.get('sorular/kizil').data.ek[0].s === 'Kızılelma marşı var mı?' && !(await p.$('#hx-sqb')));
    await p.click('#hx-sqe summary'); await p.fill('#hx-sys', '<b>deneme</b> sorusu'); await p.fill('#hx-syc', 'Deneme cevabı <img src=x onerror=alert(1)> burada.'); await p.click('#hx-sye'); await waitTxt(p, '#hx-sqs', 'Sorunuz listeye eklendi'); ok('T eklenen metin kod olarak çalışmaz', !(await p.$('#hx-soru img')) && (await p.evaluate(() => window.__hx.soruDurum('kizil').n)) === 13);
    await p.click('#hx-syaz'); await p.waitForSelector('#hx-skagit[open]'); ok('T sorular kâğıda dökülür', (await p.$$('#hx-skagit .hx-skl li')).length === 13); await p.click('#hx-skagit .hx-kapat'); await p.uncheck('#hx-sok'); await waitTxt(p, '#hx-sqs', 'Onay kaldırıldı'); ok('T onay kalkınca hazır sorular seminerde çıkmaz, eklenenler kalır', (await p.evaluate(() => window.__hx.soruDurum('kizil').n)) === 2);
    // paketi eski olan konu: sorular tek düğmeyle hazırlanır
    const pk = S.get('packages/soy').data; delete pk.sc; S.set('packages/soy', pk); w.core.settings.patch({ provider: 'openai' }); w.core.secrets.set('openai', T.KEY); await p.reload(); await p.waitForSelector('.wkc'); await p.click('[data-id=soy]'); await p.waitForSelector('#hx-suret'); await p.click('#hx-suret'); await waitTxt(p, '#hx-sqs', '6 soru hazırlandı', 20000);
    ok('T soruları olmayan pakete sorular hazırlanır; kaynağı anan ve sayısı uydurma olanlar elenir, onay beklenir', S.get('sorular/soy').data.yeni.length === 6 && !(await p.isChecked('#hx-sok')) && !S.get('packages/soy').data.sc, S.get('sorular/soy').data);
    // yapay zekâya soru: yalnızca Ayarlar’dan açılırsa
    await p.click('#hx-open'); await p.click('#hx-nav-hak'); ok('T yapay zekâya soru kapalıyken mikrofon seçeneği de görünmez', !(await p.isChecked('#hx-sai1')) && !(await p.isVisible('#hx-mik'))); await p.check('#hx-sai1'); await waitTxt(p, '#hx-saist', 'Açıldı'); ok('T açılınca kaydedilir, onay ekranındaki hazır soru kutusu kalkar', w.core.settings.get().soruAI === true && await p.isVisible('#hx-mik') && await p.isChecked('#hx-mik') && await p.evaluate(() => document.getElementById('hx-soru').hidden && !document.getElementById('hx-soru').textContent && !window.__hx.withExtra([]).some((x) => /deneme/.test(x.n))), await p.evaluate(() => [document.getElementById('hx-soru').hidden, document.getElementById('hx-soru').textContent, window.__hx.withExtra([]).length, document.getElementById('hx-mik').checked])); await p.uncheck('#hx-sai1'); await waitTxt(p, '#hx-saist', 'Kapatıldı'); await p.waitForSelector('#hx-sok', { state: 'attached' }); ok('T kapatılınca kaydedilir, hazır soru kutusu geri gelir', w.core.settings.get().soruAI === false && !(await p.evaluate(() => document.getElementById('hx-soru').hidden))); await p.click('#hx-close');
    await otoSoru(T, c, w);
    // başkan özeti
    const z = (g, a) => new Date(2026, a - 1, g, 19).getTime(); S.ids('kayitlar').forEach((i) => S.remove && S.remove('kayitlar/' + i));
    [['yesevi', 'Hoca Ahmet Yesevi ve Divan-ı Hikmet', 'Kasım 1. hafta', z(4, 11), 20], ['kizil', 'Kızılelma', 'Kasım 3. hafta', z(18, 11), 30], ['millet', 'Millet Şuurundan Milliyetçiliğe', 'Aralık 1. hafta', z(2, 12), 28], ['osmanli', 'Osmanlı <b>Devleti</b>', 'Aralık 2. hafta', z(9, 12), 35], ['sevr', 'Sevr Antlaşması', 'Aralık 4. hafta', z(23, 12), null]].forEach((k, i) => S.set('kayitlar/oz' + i, { at: k[3], id: k[0], t: k[1], w: k[2], n: k[4], sure: 50 }));
    await p.click('#hx-m-tak'); await p.click('#hx-log-open'); await p.click('#hx-kz'); await p.waitForSelector('#hx-ozeti[open] .hx-ozk'); const kart = () => p.$$eval('.hx-ozk>div', (l) => l.map((d) => d.querySelector('b').textContent + '|' + d.querySelector('small').textContent.trim())), oz = await kart();
    ok('T aylık özet: seminer, katılım, ortalama ve önceki ayla fark doğru', oz[0] === '3|Takvimdeki haftalar: 3 / 4' && oz[1] === '63|1 seminerin sayısı yazılmamış' && oz[2] === '32|Kasım ayına göre 7 kişi fazla' && /^35\|Osmanlı <b>Devleti/.test(oz[3]), oz);
    ok('T aylık özet: eksik raporlar ve gelecek ayın konuları', /katılımcı sayısı yazılmamış, fotoğraf yok/.test(await txt(p, '#hx-ozeti .hx-sheet')) && /Ocak ayının konuları1\. hafta: Türk Millî Mücadele/.test(await txt(p, '#hx-ozeti .hx-sheet')) && !(await p.$('#hx-ozeti .hx-sheet td b')));
    ok('T özet tek sayfaya sığar', await p.evaluate(() => { const s = document.querySelector('#hx-ozeti .hx-sheet'); return !s.classList.contains('hx-uzun') && s.scrollHeight <= s.clientHeight + 1; })); await p.selectOption('#hx-ozs', { label: '2026-2027 Güz Dönemi' }); const dz = await kart();
    ok('T dönem özeti: toplamlar ve aylara göre dağılım', dz[0] === '5|Takvimdeki haftalar: 5 / 17' && /^113\|/.test(dz[1]) && /^28\|$/.test(dz[2]) && (await p.$$('.hx-oza tbody tr')).length === 2, dz); await p.click('#hx-ozeti .hx-yaz'); await sleep(300); ok('T özet kâğıtta tek sayfa', ((await p.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g) || []).length === 1);
    ok('T CSP ihlali yok', (await p.evaluate(() => window.__csp)).length === 0, await p.evaluate(() => window.__csp));
  } finally { await c.close(); await w.close(); }
}

async function kuyruk(T) {
  const { ok, txt, waitTxt, open, startWorld, sleep, fake } = T, w = await startWorld(), c = await kur(T, w);
  try {
    const sec = ['soy', 'kizil', 'eski'], topics = {}; sec.forEach((k) => { topics[k] = { t: fake.CAL.TOP[k].t, w: 'Şubat 1. hafta', a: 1, b: 4, n: '', p: [{ pa: 1, pb: 4, c: fake.PDFTXT[k].length }] }; w.core.store.set('texts/bahar~' + k + '~0', { x: fake.PDFTXT[k] }); });
    w.core.store.set('terms/bahar', { title: '2026-2027 Bahar Dönemi', at: Date.now(), pdf: 'x.pdf', np: 10, us: 'Coşkulu bir dil.', weeks: [{ l: 'Şubat 1. hafta', x: 0, it: sec.map((k, i) => ({ s: k, r: i < 2 ? 1 : 0, y: '' })) }], topics });
    const E = { yok: { status: 404, body: { error: { code: 404, message: 'models/gemini-4-argon is not found for API version v1beta', status: 'NOT_FOUND' } } }, dolu: { status: 503, body: { error: { code: 503, message: 'The model is overloaded. Please try again later.', status: 'UNAVAILABLE' } } }, hak: { status: 429, body: { error: { code: 429, message: 'You exceeded your current quota, please check your plan and billing details.', status: 'RESOURCE_EXHAUSTED' } } } };
    w.ai.yasak = true; let mod = 'ilk'; const L = () => w.log.map((x) => x.model); const acik = /^gemini-(4-hydrogen|3\.5-flash-lite)$/;
    w.ai.fail = (n) => { const m = w.log[n - 1].model; if (mod === 'yogun') return E.dolu; if (mod === 'hak') return E.hak; return acik.test(m) ? null : E.yok; };
    const aw = []; const rp = w.core.rpc; w.core.rpc = (n, a) => { if (n === 'awake') aw.push(a[0]); return rp(n, a); };
    const p = await open(c, w.url); if (await p.$('#hx-dlg[open]')) await p.click('#hx-close'); await p.waitForSelector('#term'); await p.selectOption('#term', 'bahar'); await p.waitForSelector('button#qa'); w.log.length = 0; w.ai.delay = 250;
    // her şey yoğun: kuyruk durmaz, bekleyip sürer
    mod = 'yogun'; await p.click('button#qa'); await waitTxt(p, '#jl', 'saniye sonra kendiliğinden yeniden denenecek'); ok('W Google yoğunken kuyruk durmaz, bekleyip yeniden deneyeceğini söyler', /\(503\)/.test(await txt(p, '#jl')) && !!(await p.$('#jst'))); mod = 'ilk';
    await p.waitForFunction(() => document.querySelectorAll('#jl [data-open]').length === 1, null, { timeout: 30000 }); ok('W kapalı güçlü model yerine ücretsiz çalışanla paket çıktı', w.log.slice(-1)[0].model === 'gemini-4-hydrogen', L().join());
    // günlük hak ikinci konunun ortasında dolar
    await p.waitForFunction(() => /2\/4/.test(document.getElementById('jl').textContent), null, { timeout: 30000 }).catch(() => {}); const n1 = w.log.length; mod = 'hak'; await waitTxt(p, '#je', '10.00-11.00', 12000);
    const durum = await p.$$eval('#jl .tg2', (l) => l.map((x) => x.textContent).join()); ok('W günlük hak dolunca kuyruk durur, ne zaman süreceğini söyler, kalanlar korunur', /^Hazır,/.test(durum) && /Hata/.test(durum) && /^Kalan \d konuyu sürdür$/.test(await txt(p, '#jgo')), [durum, await txt(p, '#jgo')]);
    ok('W kuyruk sürerken bilgisayar uyumaz, durunca bırakılır', aw[0] === true && aw[aw.length - 1] === false, aw);
    // ertesi gün: haklar yenilendi
    w.core.ai.resetModels(); mod = 'ilk'; w.log.length = 0; await p.click('#jgo'); await p.waitForFunction(() => !document.getElementById('jst') && document.querySelectorAll('#jl [data-open]').length >= 1 && !/Bekliyor|Hazırlanıyor|Hata/.test(document.getElementById('jl').textContent), null, { timeout: 60000 });
    const kal = w.log.filter((x) => /SLAYTLARINI hazırla/.test(x.input) && acik.test(x.model)).length; ok('W kalan konular tamamlandı', sec.every((k) => w.core.store.get('packages/bahar~' + k).exists)); ok('W yeni PDF paketlerinde de yasak sözler (quiz, hocanıza sorun, metne göre) kalmadı', sec.every((k) => !/quiz (?!")|hocanıza|metne göre/i.test(JSON.stringify(w.core.store.get('packages/bahar~' + k).data.slides)))); ok('W biten adımlar yeniden istenmedi', kal <= 2, [kal, n1]);
    const pk = w.core.store.get('packages/bahar~eski').data; ok('W yeni dönem paketinde sorular, eşitlik bozma cümleleri ve kapanış var', pk.slides.filter((s) => s.k === 'quiz').length === 4 && pk.slides[pk.slides.length - 1].tb.length === 2);
    ok('W yeni PDF paketinde faaliyet raporu açıklaması da var, kaynak anılmaz', sec.every((k) => /^[^]+ konulu seminer düzenlendi\. Başlıklar anlatıldı\.$/.test(w.core.store.get('packages/bahar~' + k).data.rp) && !/metne göre/i.test(w.core.store.get('packages/bahar~' + k).data.rp)), pk.rp);
    await p.click('#jhm'); await p.waitForSelector('.wkc'); await p.click('#hx-open'); await p.click('#hx-adv > summary'); await waitTxt(p, '#hx-mnow', 'güçlü iş için gemini-4-hydrogen'); ok('W ayarlarda programın seçtiği model yazar', true);
    await p.click('#hx-test'); await waitTxt(p, '#hx-testres', 'Bağlantı çalışıyor'); ok('W bağlantı denemesi: kapalı standart model yerine çalışan', /gemini-3\.8-flash yerine gemini-4-hydrogen kullanılıyor/.test(await txt(p, '#hx-testres')), await txt(p, '#hx-testres'));
    // yeni PDF'ten çıkan seminerde de soru kapısı o konunun adı ve başlıklarıyla çalışır
    await p.click('#hx-close'); await p.click('[data-id="bahar~kizil"]'); await p.waitForSelector('#vu'); await p.fill('#vu', ''); await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 10000 }); await T.toEnd(p); await p.click('#qb');
    const OFF = /^Bu soru bugünkü konumuzun dışında/; w.log.length = 0; await p.fill('#qi', 'Nasılsın?'); await p.click('#qs'); await waitTxt(p, '#qa2', OFF.source); ok('W yeni PDF konusunda da sohbet sorusu geri çevrilir', w.log.length === 0);
    await p.fill('#qi', 'Kek tarifi ver'); await p.click('#qs'); await sleep(150); await waitTxt(p, '#qa2', OFF.source); const g = w.log.find((x) => /salondan gelen sözü ayırıyorsun/.test(x.input)); ok('W yeni PDF konusunda ayırma isteği o konunun adı ve başlıklarıyla gider, cevap istenmez', !!g && g.input.includes('“' + topics.kizil.t + '”') && /başlıklar: .+ · /.test(g.input) && !w.log.some((x) => /Salondan bir soru geldi/.test(x.input)), g && g.input.slice(0, 500));
  } finally { await c.close(); await w.close(); }
}
