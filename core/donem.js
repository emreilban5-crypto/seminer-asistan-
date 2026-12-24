'use strict';
// Dönemler: biten dönem, seminer kayıtları ve raporlarıyla birlikte kapatılır (takvimden ve listelerden kalkar), istenirse geri açılır.
// Hiçbir şey kapatırken silinmez; kalıcı silme ayrı bir adımdır ve yalnızca kapalı dönemde yapılır.
// Programla gelen dönemin kimliği “guz2026”dır; yeni PDF’lerin konu kimlikleri “<dönem>~<konu>” biçimindedir.
const YERLI = 'guz2026', TID = /^[a-z0-9-]{1,60}$/;
const bad = (m) => Object.assign(new Error(m), { code: 'bad_request' });

function createDonem({ store, images, fotolar }) {
  const donemi = (konu) => { const s = String(konu || ''), i = s.indexOf('~'); return i > 0 ? s.slice(0, i) : YERLI; };
  const kapali = () => { const r = store.get('meta/donem'); return (r.exists && r.data && r.data.kapali && typeof r.data.kapali === 'object') ? r.data.kapali : {}; };
  const yaz = (k) => { store.set('meta/donem', { kapali: k }); store.touch('kayitlar'); };
  const var_ = (tid) => typeof tid === 'string' && TID.test(tid) && (tid === YERLI || store.get('terms/' + tid).exists);

  // {kapali:{tid:zaman}, donem:{tid:{t,at,konu,paket,seminer,katilim,son}}}
  function ozet() {
    const o = {}, al = (tid) => (o[tid] = o[tid] || { t: '', at: 0, konu: 0, paket: 0, seminer: 0, katilim: 0, son: 0 });
    al(YERLI);
    for (const x of store.list('terms')) { const d = x.data || {}; if (!d.title || !d.topics) continue; const z = al(x.id); z.t = String(d.title); z.at = d.at || 0; z.konu = Object.values(d.topics).filter((t) => t && t.a).length; }
    for (const id of store.ids('packages')) { const z = o[donemi(id)]; if (z) z.paket++; }
    o[YERLI].paket += 2;  // iki konu sayfanın içinde gömülüdür
    for (const x of store.list('kayitlar')) { const d = x.data || {}, z = o[donemi(d.id)]; if (!z || !d.at) continue; z.seminer++; z.katilim += d.n || 0; z.son = Math.max(z.son, d.at); }
    const k = {}; for (const [tid, at] of Object.entries(kapali())) if (o[tid]) k[tid] = at;
    return { kapali: k, donem: o };
  }
  function kapat(tid) { if (!var_(tid)) throw bad('Dönem bulunamadı.'); yaz({ ...kapali(), [tid]: Date.now() }); return ozet(); }
  function ac(tid) { const k = { ...kapali() }; delete k[tid]; yaz(k); return ozet(); }
  function sil(tid) {
    if (!var_(tid) || !kapali()[tid]) throw bad('Yalnızca kapatılmış bir dönem silinebilir.');
    for (const x of store.list('kayitlar')) if (donemi(x.data && x.data.id) === tid) { store.del('kayitlar/' + x.id); try { fotolar.drop(x.id); } catch (e) { /* fotoğrafı yoktu */ } }
    if (tid !== YERLI) {  // programla gelen dönemin içeriği silinmez; kapalı kalır
      const on = tid + '~';
      for (const id of store.ids('gorsel')) if (id.startsWith(on)) { try { images.drop(id); } catch (e) { /* sonra temizlenir */ } }
      for (const c of ['packages', 'status', 'texts', 'sorular']) for (const id of store.ids(c)) if (id.startsWith(on)) store.del(c + '/' + id);
      store.del('terms/' + tid); const k = { ...kapali() }; delete k[tid]; yaz(k);
    }
    return ozet();
  }
  return { ozet, kapat, ac, sil, donemi, kapali };
}

module.exports = { createDonem, YERLI };
