'use strict';
// Sahte yapay zekâ: sayfanın istemlerini tanır ve hazır (tohum) paketlerden gerçekçi cevaplar üretir.
const fs = require('fs');
const path = require('path');
const ROOT = path.join(__dirname, '..', '..');
const html = fs.readFileSync(path.join(ROOT, 'renderer', 'index.html'), 'utf8');
const CAL = JSON.parse(/<script type="application\/json" id="cal">(.*?)<\/script>/s.exec(html)[1]);
const PDFTXT = JSON.parse(fs.readFileSync(path.join(ROOT, 'renderer', 'seminer-pdf.json'), 'utf8'));
const TOC = [{"title":"ANADOLU'NUN TÜRKLEŞMESİ ve TÜRKİYE TARİHİ","page":6},{"title":"ATATÜRK ve TÜRK DÜNYASINDA BİRLİK DÜŞÜNCESİ","page":33},{"title":"32 FARZ ve 54 FARZ","page":39},{"title":"BİLGE KAĞAN YAZITI","page":43},{"title":"BAŞBUĞ ALPARSLAN TÜRKEŞ’İN HAYATI","page":50},{"title":"BÜYÜK TÜRK DİN BİLGİNİ MATURİDİ’NİN TEMEL GÖRÜŞLERİ VE AHLAK ANLAYIŞI","page":129},{"title":"CİHAN HÂKİMİYETİ MEFKÛRESİNİN TARİHÎ AKİSLERİ","page":136},{"title":"DESTAN VE EFSANELERE GÖRE İSLÂM'DAN ÖNCE TÜRK CİHAN HÂKİMİYETİ MEFKURESİ","page":140},{"title":"DEVLET FELSEFEMİZ ve TÜRK MİLLİYETÇİLİĞİ","page":146},{"title":"DOKUZ IŞIK DOKTRİNİ","page":152},{"title":"ESKİ TÜRKLERDE MİLLET VE DEVLET","page":179},{"title":"DUA SURELERİ","page":183},{"title":"LİDERİMİZ DEVLET BAHÇELİ BEY’İN TÜRK GENÇLİK TASAVVURU BAĞLAMINDA ÜLKÜ – ŞUUR KAVRAMLARI","page":196},{"title":"HOCA AHMET YESEVİ ve DİVAN-I HİKMET","page":201},{"title":"İBADET ve İSLAM’IN ŞARTLARI","page":206},{"title":"II. DÜNYA SAVAŞI'NDAN SONRA TÜRKÇÜLÜK VE XX. YÜZYILDAN SONRA ONUN GELİŞİMİ","page":212},{"title":"İSLÂMİYET ve TÜRKLER","page":229},{"title":"KIZIL ELMA","page":232},{"title":"KÜL TİGİN ANITI","page":235},{"title":"LİDER, TEŞKİLAT, DOKTRİN","page":241},{"title":"ORHUN ABİDELERİ VE TÜRK DÜŞÜNCE SİSTEMİNDEKİ YERİ","page":245},{"title":"MHP'NİN DOĞUŞU","page":254},{"title":"MİLLET ŞUURUNDAN MİLLİYETÇİLİĞE","page":296},{"title":"NEDEN TÜRK-İSLÂM ÜLKÜSÜ?","page":302},{"title":"OSMANLI DEVLETİ","page":305},{"title":"PEYGAMBER KAVRAMI ve PEYGAMBERLERE İMAN","page":343},{"title":"RÖNESANS VE REFORM HAREKETLERİ","page":350},{"title":"SEVR ANTLAŞMASI","page":369},{"title":"TEMİZLİK VE ABDEST","page":384},{"title":"TONYUKUK YAZITI","page":394},{"title":"TURANCILIK","page":398},{"title":"TÜRK MİLLİ MÜCADELE HAREKETİ VE KUVA-YI MİLLİYE RUHU","page":401},{"title":"TÜRK SOYU ve TÜRK DİLİ","page":413},{"title":"TÜRK MİLLİYETÇİLİĞİNİN DOĞUŞU ve GELİŞİMİ","page":415},{"title":"TÜRKLERİN IRKÎ HUSUSİYETLERİNE DÂİR","page":423},{"title":"ÜLKÜCÜ HAREKET","page":429}];

const calendar = {
  title: '2026-2027 Güz Dönemi', toc: TOC,
  weeks: CAL.WK.map((w) => ({ label: w[0], extra: /ayı ·/.test(w[0]), items: w[1].map((o) => { const T = CAL.TOP[o[0]]; const ti = T.a ? TOC.findIndex((e) => e.page === T.a) : -1; return { t: T.t, page: ti >= 0 ? T.a : null }; }) })),
};
const recs = [];
CAL.WK.forEach((w, wi) => {
  if (calendar.weeks[wi].extra) return;
  let pick = w[1].findIndex((o) => o[1] === 1); if (pick < 0) pick = 0;
  recs.push({ week: wi, pick, why: w[1][pick][2] || 'Hikâye anlatımına uygun.', notes: w[1].map((o) => { const n = CAL.TOP[o[0]].note || ''; return /^Hassas/.test(n) ? 'hassas' : /^Dinî/.test(n) ? 'dini' : ''; }) });
});

function bestQuote(n, src) {
  const nw = new Set(n.toLowerCase().match(/[a-zçğıöşüâîû]{5,}/g) || []);
  let best = '', bs = 0;
  for (const l of src.split('\n').map((x) => x.trim()).filter((x) => x.length > 40)) {
    let s = 0; (l.toLowerCase().match(/[a-zçğıöşüâîû]{5,}/g) || []).forEach((w) => { if (nw.has(w)) s++; });
    if (s > bs) { bs = s; best = l; }
  }
  return best.slice(0, 130);
}

// başlık → {om, nt, slides, quiz, disc, videoq, closing}
const PKG = {};
for (const [id, T] of Object.entries(CAL.TOP)) {
  const f = path.join(ROOT, 'seed', 'packages', id + '.json');
  if (!fs.existsSync(f) || !PDFTXT[id]) continue;
  const pk = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (pk.parts > 1) continue;
  const src = PDFTXT[id];
  const d = { om: ['Deneme: kaynakta polemik bir cümle pakete alınmadı.'], nt: ['Deneme: bir yazım farkı PDF ile karşılaştırılacak.'], slides: [], quiz: [], disc: [], videoq: '', ek: [], closing: '' };
  for (const s of pk.slides) {
    if (!s.k) d.slides.push({ t: s.t, tg: s.tg, b: s.b, n: s.n, k: bestQuote(s.n, src) });
    else if (s.k === 'quiz') d.quiz.push({ q: s.q, o: s.o, a: s.a, e: s.e, k: bestQuote(s.e + ' ' + s.q, src) });
    else if (s.k === 'disc') d.disc = s.b;
    else if (s.k === 'video') d.videoq = String(s.b[0]).replace(/^Soru:\s*/, '');
    else if (s.k === 'end') { d.closing = s.n; d.ek = s.tb || []; }
  }
  PKG[T.t] = d;
}
const clone = (x) => JSON.parse(JSON.stringify(x));

// Çağrı türü + yanıt. Dönen değer nesne ise JSON olarak, dize ise düz metin olarak gönderilir.
function answer(input, M) {
  M = M || {};
  if (/seminer takvimi PDF’inin ilk sayfalarının metni/.test(input)) return Object.assign(clone(calendar), M.calTitle ? { title: M.calTitle } : {});
  if (/Gençlere haftalık seminer yapılan bir eğitim programının/.test(input)) return clone(recs);
  if (/en uygun videoyu web’de ara/.test(input)) {
    return clone(M.videos || [
      { title: 'Uydurma başlık bir', url: 'https://www.youtube.com/watch?v=goodvideo01', channel: 'Kanal Bir', why: 'Resmî kanal, 8 dk.' },
      { title: 'Var olmayan video', url: 'https://www.youtube.com/watch?v=fakevideo03', channel: 'Kanal Hayalet', why: 'Uydurma.' },
      { title: 'Uydurma başlık iki', url: 'https://youtu.be/goodvideo02', channel: 'Kanal İki', why: 'Üniversite kanalı.' },
    ]);
  }
  if (/salondan gelen sözü ayırıyorsun/.test(input)) { const z = input.slice(input.lastIndexOf('SÖZ:')); return M.kapi ? M.kapi(z) : /köfte|kek/i.test(z) ? 'DISI' : 'KONU'; }
  if (/Salondan bir soru geldi/.test(input) && /\nSORU: .*(köfte|maç)/.test(input)) return /maç/.test(input.slice(input.lastIndexOf('SORU:'))) ? ' **Konu dışı.** Bu sorunun konuyla ilgisi yok.' : 'KONU_DIŞI';
  if (/Salondan bir soru geldi/.test(input)) return 'Metne göre bu olay **1919**’da başladı [1]. ([Vikipedi](https://tr.wikipedia.org/wiki/X))\n\n- Milletimiz *zaferle* çıktı [2, 3].';  // biçim temizlenmeli
  // Slayt görselleri: arama planı ve aday seçimi. M.gorsel ile değiştirilebilir.
  if (/SEMİNER GÖRSELİ PLANI/.test(input)) {
    const L = JSON.parse(input.slice(input.lastIndexOf('\n') + 1));
    if (M.gplan) return M.gplan(L);
    return { slaytlar: L.map((s) => ({ no: s.no, madde: [/Malazgirt/.test(s.baslik) ? 'Malazgirt Savaşı' : s.baslik], ara: ['ara ' + s.no] })) };
  }
  if (/SEMİNER GÖRSELİ SEÇİMİ/.test(input)) {
    const L = JSON.parse(input.slice(input.lastIndexOf('\n') + 1));
    if (M.gsec) return M.gsec(L);
    return { sec: L.map((s) => ({ slayt: s.slayt, aday: s.adaylar.map((a) => a.no), yazi: 'Görsel ' + s.slayt })) };
  }
  if (/DİLİNİ VE ÜSLUBUNU incelemek/.test(input)) return M.style || { ozet: 'Deneme üslubu: sahiplenen, coşkulu ve öğretici bir anlatım.', hitap: ['Yüce Türk Milleti', 'atalarımız'], kavram: ['ülkü', 'töre'], cumle: 'Uzun ve vurgulu cümleler.' };
  // Sistem kontrolünün küçük denemeleri (hızlı/güçlü model JSON’u ve arama)
  if (/Yalnızca şu JSON nesnesini döndür/.test(input)) return { tamam: true };
  if (/Web’de arayarak tek cümleyle yanıtla/.test(input)) return 'Türkiye’nin başkenti Ankara’dır.';
  const title = ((/“([^”]+)” konulu/.exec(input)) || [])[1];
  const pk = PKG[title];
  if (!pk) return { __bad: 'bilinmeyen konu: ' + title };
  if (/SLAYTLARINI hazırla/.test(input)) {
    let from = 0, to = 99, m;
    if ((m = /SADECE ilk (\d+) slaytı/.exec(input))) to = +m[1]; else if ((m = /SADECE (\d+)\. slayttan (\d+)\. slayda/.exec(input))) { from = +m[1] - 1; to = +m[2]; }
    return { us: 'Bu konunun sesi: coşkulu ve sahiplenen.', om: pk.om, nt: pk.nt, plan: pk.slides.map((s) => ({ t: s.t, odak: 'odak' })), slides: clone(pk.slides).slice(from, to).map((x) => ({ ...x, b: x.b.map((y, i) => (i ? y : 'Metne göre ' + y)) })) };  // sahte yapay zekâ kuralı çiğner; uygulama temizlemeli
  }
  if (/BİLGİ SORULARI VE DİĞER ÖĞELER/.test(input)) return clone({ quiz: pk.quiz, disc: pk.disc, videoq: pk.videoq, ek: pk.ek, soru: SORU(M.yasak), closing: (M.yasak ? 'Quiz bitti, ayrıntısını hocanıza sorun. ' : '') + pk.closing, rapor: 'Metne göre ' + title + ' konulu seminer düzenlendi. Başlıklar anlatıldı.' });
  if (/otomatik denetim sorunlar buldu/.test(input)) {
    const items = JSON.parse(/ÖĞELER \(JSON[^\n]*\n(.*)\n/.exec(input)[1]), out = {};
    Object.keys(items).forEach((k) => { const m = /^([sq])(\d+)$/.exec(k); out[k] = m ? clone((m[1] === 's' ? pk.slides : pk.quiz)[+m[2]]) : clone(pk[k]); });
    return out;
  }
  if (/konulu seminer bitti; gençler soru soracak/.test(input)) return clone({ soru: SORU() });
  if (/titiz bir kaynak denetçisisin/.test(input)) return { issues: [] };
  return { __bad: 'tanınmayan istem' };
}

// hazır soru-cevap: biri kaynağı anıyor, biri kaynakta olmayan sayı içeriyor; ikisi de listeye alınmamalı
function SORU(yasak) { return ['Neden bu konu önemli?', 'Bugün bize ne söylüyor?', 'Sonra ne oldu peki?', 'Bunu kim başlattı?', 'Halk bunu nasıl karşıladı?', 'Bizim payımıza ne düşüyor?'].map((s, i) => ({ s, c: 'Bu konu milletimizin ortak hafızasında yer eden önemli bir adımdır ve bize birlik olmayı öğretir. Anlatılan ' + ['ilk', 'ikinci', 'üçüncü', 'dördüncü', 'beşinci', 'altıncı'][i] + ' nokta da budur.' })).concat([{ s: 'Kaynakta ne yazıyor?', c: 'Metne göre bu konu metinde uzun uzun anlatılır ve yazar böyle düşünür.' }, { s: 'Kaç kişi katıldı?', c: 'Tam 987654 kişi katıldı ve bu sayı herkesi çok şaşırttı, bunu unutmayın.' }], yasak ? [{ s: 'Bunu kime sorayım?', c: 'Bunun ayrıntısını hocanıza sorun, o size en doğru cevabı mutlaka verecektir.' }] : []); }
module.exports = { answer, CAL, calendar, recs, PKG, PDFTXT };
