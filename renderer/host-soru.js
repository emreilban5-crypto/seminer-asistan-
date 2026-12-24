/* Seminer sonundaki sorular iki düzenden biriyle alınır (Ayarlar → Gizlilik ve sürüm):
   HX.soruAI açıkken (varsayılan) “Soru sor” ekranı açılır; soru sesle ya da yazarak sorulur, yapay zekâ cevaplar, konu dışı geri çevrilir.
   Kapalıyken hazır soru-cevap kullanılır: her konunun soru ve cevapları önceden yazılır, onay ekranında okunup onaylanır, sesleri önceden hazırlanır.
   Seminer bitince görevli bir iki kelime yazar, soruyu seçer; cevap ekranda görünür ve okunur. İnternet gerekmez, hiçbir şey dışarı gitmez.
   Listede olmayan soru not alınır, cevabı sonra eklenir. Kayıt: sorular/<konu> = {ok, cik, ek, bek, yeni, yeniPk}. */
(function () {
  'use strict';
  var HX = window.__hx, K = HX && HX.kagit; if (!K || !HX.call) return;
  var call = HX.call, el = HX.el, esc = K.esc, html = K.html, $ = function (id) { return document.getElementById(id); };
  function ekle(ad, f) { var o = HX[ad]; HX[ad] = function () { var a = arguments, r = o ? o.apply(HX, a) : undefined, y = f.apply(HX, a); return r === undefined || r === null ? y : r; }; }
  var D = {}, CUR = '', RUN = null, SON = null;  // D: konu → yüklenmiş soru listesi; SON: açık onay ekranı
  var okunan = function (x) { return x.s + ' ' + x.c; };
  function imza(l) { var h = 5381, t = JSON.stringify(l.map(function (x) { return [x.s, x.c]; })); for (var i = 0; i < t.length; i++) h = ((h * 33) ^ t.charCodeAt(i)) >>> 0; return h.toString(36) + '-' + l.length; }
  var gecerli = function (l) { return (Array.isArray(l) ? l : []).filter(function (x) { return x && typeof x.s === 'string' && typeof x.c === 'string' && x.s && x.c; }); };
  function kur(o) {
    var d = o.doc; o.taban = d.yeni && d.yeniPk === o.pk ? gecerli(d.yeni) : gecerli(o.sc); o.cik = Array.isArray(d.cik) ? d.cik : []; o.ek = gecerli(d.ek);
    o.bek = (Array.isArray(d.bek) ? d.bek : []).filter(function (x) { return x && typeof x.s === 'string'; }); o.onay = !!o.taban.length && d.ok === imza(o.taban);
    o.liste = (o.onay ? o.taban.filter(function (x) { return o.cik.indexOf(x.s) < 0; }) : []).concat(o.ek); return o;
  }
  async function yukle(id) {
    var pk = await HX.ctl.paket(id), d = await call('dbGet', ['sorular/' + id]);
    return (D[id] = kur({ id: id, pk: (pk && pk.pkgAt) || 0, sc: pk && pk.sc, doc: (d && d.exists && d.data) || {} }));
  }
  async function yaz(o, p) { var n = Object.assign({}, o.doc, p); await call('dbSet', ['sorular/' + o.id, n]); o.doc = n; kur(o); }
  HX.soruDurum = function (id) { var o = D[id]; return o ? { n: o.liste.length, var: o.taban.length, onay: o.onay } : null; };
  HX.soruYukle = yukle;
  ekle('onView', function (v) { if (v !== 'approve') CUR = ''; });
  var we = HX.withExtra; HX.withExtra = function (s) { var o = we ? we.call(HX, s) : s, d = D[CUR]; return d && d.liste.length && !HX.soruAI ? o.concat(d.liste.map(function (x) { return { n: okunan(x) }; })) : o; };  // cevapların sesi de önceden hazırlanır

  // ---------- onay ekranı ----------
  function kutu(ctx) {
    var box = $('hx-soru'); if (!box) return; var acik = {}; box.hidden = !!HX.soruAI;
    if (HX.soruAI) { box.className = ''; box.textContent = ''; box.onclick = box.onchange = null; return; }
    box.className = 'hx-kutu'; box.innerHTML = '<h3>Hazır sorular ve cevaplar</h3><p class="mu" id="hx-sq0">Okunuyor…</p>';
    var canli = function () { return box.isConnected && $('hx-soru') === box; };
    var de = function (t, c) { var o = $('hx-sqs'); if (o) { o.className = c || 'mu'; o.textContent = t; } };
    function ciz() {
      if (!canli()) return; var o = D[ctx.id]; box.querySelectorAll('details').forEach(function (d) { acik[d.id] = d.open; });
      var say = o.taban.length, madde = function (x, i, tur) { var c = tur === 't' && o.cik.indexOf(x.s) >= 0; return '<li' + (c ? ' class="hx-scik"' : '') + '><b>' + esc(x.s) + '</b><p>' + esc(x.c) + '</p><button type="button" data-is="' + (tur === 'e' ? 'esil' : c ? 'koy' : 'cik') + '" data-i="' + i + '">' + (tur === 'e' ? 'Sil' : c ? 'Listeye geri al' : 'Listeden çıkar') + '</button></li>'; };
      var h = '<h3>Hazır sorular ve cevaplar</h3><p class="mu">Seminer bitince gençler sorar; görevli bir iki kelime yazıp soruyu seçer, cevap ekranda görünür ve okunur. İnternet gerekmez, sorular hiçbir yere gönderilmez.</p>';
      if (say) h += '<details id="hx-sqd"><summary>' + (say - o.taban.filter(function (x) { return o.cik.indexOf(x.s) >= 0; }).length) + ' soruyu ve cevabını oku</summary><ol class="hx-sql">' + o.taban.map(function (x, i) { return madde(x, i, 't'); }).join('') + '</ol></details><label class="c"><input type="checkbox" id="hx-sok"' + (o.onay ? ' checked' : '') + '> <span>Bu soruları ve cevapları okudum, seminer sonunda kullanılsın</span></label>';
      else h += '<p>Bu konunun hazır soruları yok.</p><div class="row"><button type="button" id="hx-suret">Soruları ve cevapları hazırla</button></div>';
      if (o.bek.length) h += '<details id="hx-sqb" open><summary>Salonda sorulan, listede olmayan sorular (' + o.bek.length + ')</summary><ul class="hx-sql">' + o.bek.map(function (x, i) { return '<li><b>' + esc(x.s) + '</b><textarea rows="3" maxlength="760" data-b="' + i + '" aria-label="Cevap: ' + esc(x.s) + '" placeholder="Cevabını yazın; bundan sonra listede çıkar."></textarea><button type="button" data-is="bekle" data-i="' + i + '">Cevabıyla listeye ekle</button> <button type="button" data-is="bsil" data-i="' + i + '">Sil</button></li>'; }).join('') + '</ul></details>';
      h += '<details id="hx-sqe"><summary>Kendi sorunuzu ekleyin' + (o.ek.length ? ' (' + o.ek.length + ' eklendi)' : '') + '</summary>' + (o.ek.length ? '<ul class="hx-sql">' + o.ek.map(function (x, i) { return madde(x, i, 'e'); }).join('') + '</ul>' : '') + '<p><input type="text" id="hx-sys" maxlength="170" aria-label="Soru" placeholder="Soru"></p><p><textarea id="hx-syc" rows="3" maxlength="760" aria-label="Cevap" placeholder="Cevap (iki dört cümle; sesli okunacak)"></textarea></p><div class="row"><button type="button" id="hx-sye">Listeye ekle</button></div></details>';
      h += (o.liste.length ? '<div class="row"><button type="button" id="hx-syaz">Soruları yazdır</button></div>' : '') + '<p id="hx-sqs" class="mu" role="status"></p>';
      box.innerHTML = h; box.querySelectorAll('details').forEach(function (d) { if (d.id in acik) d.open = acik[d.id]; });
    }
    async function isle(p, msg) { try { await yaz(D[ctx.id], p); ciz(); de(msg, 'okt'); if (ctx.reprep) ctx.reprep(); } catch (e) { de((e && e.message) || 'Kaydedilemedi.', 'hx-bad'); } }
    box.onchange = function (e) { if (e.target.id === 'hx-sok') { var o = D[ctx.id]; isle({ ok: e.target.checked ? imza(o.taban) : '' }, e.target.checked ? 'Onaylandı; seminer sonunda kullanılacak.' : 'Onay kaldırıldı; bu sorular seminerde çıkmaz.'); } };
    box.onclick = async function (e) {
      var b = e.target.closest && e.target.closest('button'), o = D[ctx.id]; if (!b || !o) return; var i = +b.dataset.i, is = b.dataset.is;
      if (is === 'cik') return isle({ cik: o.cik.concat(o.taban[i].s) }, 'Soru listeden çıkarıldı.');
      if (is === 'koy') return isle({ cik: o.cik.filter(function (s) { return s !== o.taban[i].s; }) }, 'Soru listeye geri alındı.');
      if (is === 'esil') return isle({ ek: o.ek.filter(function (_, k) { return k !== i; }) }, 'Sorunuz silindi.');
      if (is === 'bsil') return isle({ bek: o.bek.filter(function (_, k) { return k !== i; }) }, 'Not silindi.');
      if (is === 'bekle') { var c = duz(box.querySelector('textarea[data-b="' + i + '"]').value); if (c.length < 10) return de('Önce cevabı yazın.', 'hx-bad'); return isle({ bek: o.bek.filter(function (_, k) { return k !== i; }), ek: o.ek.concat({ s: soruYap(o.bek[i].s), c: c }) }, 'Soru cevabıyla listeye eklendi.'); }
      if (b.id === 'hx-sye') { var s = duz($('hx-sys').value), y = duz($('hx-syc').value); if (s.length < 4 || y.length < 10) return de('Soruyu ve cevabını yazın.', 'hx-bad'); return isle({ ek: o.ek.concat({ s: soruYap(s), c: y }) }, 'Sorunuz listeye eklendi.'); }
      if (b.id === 'hx-syaz') yazdir(ctx.title, o.liste);
      if (b.id === 'hx-suret') {
        b.disabled = true; de('Sorular hazırlanıyor… Bir iki dakika sürebilir.');
        try { var l = await HX.ctl.scUret(ctx.id); await yaz(o, { yeni: l, yeniPk: o.pk, ok: '', cik: [] }); ciz(); de(l.length + ' soru hazırlandı. Okuyup onaylayın.', 'okt'); }
        catch (x) { if (canli()) { b.disabled = false; de((x && x.message) || 'Sorular hazırlanamadı.', 'hx-bad'); } if (HX.aiError && x && x.code === 'no_key') HX.aiError(x); }
      }
    };
    yukle(ctx.id).then(function () { ciz(); if (canli() && D[ctx.id].liste.length && ctx.reprep) ctx.reprep(); }, function (e) { var x = $('hx-sq0'); if (x) x.textContent = (e && e.message) || 'Sorular okunamadı.'; });
  }
  var duz = function (s) { return String(s || '').replace(/\s+/g, ' ').trim(); };
  var soruYap = function (s) { s = duz(s); s = s.charAt(0).toLocaleUpperCase('tr') + s.slice(1); return /[?!.]$/.test(s) ? s : s + '?'; };
  function yazdir(t, l) { var d = K.paper('hx-skagit', 'Hazır sorular', (K.head ? K.head('Hazır sorular ve cevaplar') : '') + '<h1>' + esc(t) + '</h1><ol class="hx-skl">' + l.map(function (x) { return '<li><b>' + esc(x.s) + '</b><p>' + esc(x.c) + '</p></li>'; }).join('') + '</ol>', t + ' - hazir sorular'); d.querySelector('.hx-sheet').classList.add('hx-uzun'); }
  ekle('onApprove', function (ctx) { CUR = ctx.id; SON = ctx; kutu(ctx); });
  HX.soruMod = function () { var x = $('hx-soru'); if (CUR && SON && x && x.hidden !== !!HX.soruAI) { kutu(SON); if (HX.soruAI && SON.reprep) SON.reprep(); } };  // Ayarlar’dan düzen değişince

  // ---------- arama: bir iki kelime, yazım yanlışı ve ek farkı olsa da bulur ----------
  var sade = function (s) { return String(s || '').toLocaleLowerCase('tr').replace(/[’'‘`]/g, ' ').replace(/[âàä]/g, 'a').replace(/[îı]/g, 'i').replace(/û/g, 'u').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ç/g, 'c').replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/[^a-z0-9 ]+/g, ' '); };
  var BOS = {}; 'ne neden nedir nasil kim kimdir kac hangi mi mu bir bu su o ve ile icin de da var yok olur oldu demek peki acaba gibi cok daha en her bize bizim biz ben sen onu onun'.split(' ').forEach(function (w) { BOS[w] = 1; });
  function fark(a, b) { var p = [], i, j; for (j = 0; j <= b.length; j++) p[j] = j; for (i = 1; i <= a.length; i++) { var c = [i]; for (j = 1; j <= b.length; j++) c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); p = c; } return p[b.length]; }
  function uyar(t, w) { if (w.indexOf(t) === 0) return 1; if (t.length >= 5 && w.length >= 4 && t.slice(0, 5) === w.slice(0, 5)) return 0.9; if (t.length > w.length && w.length >= 4 && t.indexOf(w) === 0) return 0.9; if (t.length >= 5 && w.length >= 4 && fark(t.slice(0, 6), w.slice(0, Math.min(6, t.length))) <= 1) return 0.6; return 0; }
  HX.soruAra = function (l, q) {
    var T = sade(q).split(' ').filter(function (t) { return t.length > 1; }), oz = T.filter(function (t) { return !BOS[t]; }); if (!T.length) return l.slice();
    var r = l.map(function (x, i) {
      var a = sade(x.s).split(' ').filter(Boolean), b = sade(x.c).split(' ').filter(Boolean), p = 0, n = 0, en = function (t, L) { return L.reduce(function (m, w) { return Math.max(m, uyar(t, w)); }, 0); };
      T.forEach(function (t) { var s = en(t, a), c = en(t, b), v = s * 3 || c; if (BOS[t]) v = s * 0.5; if (v && !BOS[t]) n++; p += v; }); return { x: x, i: i, p: oz.length && !n ? 0 : p };
    }).filter(function (z) { return z.p > 0; }).sort(function (a, b) { return b.p - a.p || a.i - b.i; });
    return r.filter(function (z) { return z.p >= r[0].p * 0.4; }).slice(0, 8).map(function (z) { return z.x; });
  };

  // ---------- kapanış: gençlerin soruları ----------
  ekle('onStart', function (ctx) { RUN = { id: ctx.id, d: D[ctx.id] || null, sor: {} }; var r = RUN; yukle(ctx.id).then(function (d) { r.d = d; }, function () { /* eldeki liste */ }); });
  ekle('onEnd', function () { var b = $('qb'); if (b) b.textContent = HX.soruAI ? 'Soru sor' : 'Gençlerin soruları'; });
  // Kapanış konuşması bitince sorular kendiliğinden açılır; görevli o sırada bir şey yazıyorsa ya da pencere açıksa beklenir.
  HX.onEndSaid = function () {
    var a = document.activeElement; if (!RUN || $('hx-sp') || $('qa') || document.querySelector('dialog[open]') || (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return;
    if (HX.soruAI) HX.ctl.soruSor(); else if (RUN.d && RUN.d.liste.length) ac();
  };
  HX.soruAc = function () {
    if (!RUN || HX.soruAI) return false; if (!RUN.d) { var r = RUN; yukle(r.id).then(function (d) { r.d = d; ac(); }, function () { /* kayıt okunamadı */ }); return true; }
    ac(); return true;
  };
  function ac() {
    var app = $('app'), kap = app && app.querySelector('.card'), r = RUN, L = r.d.liste; if (!kap || $('hx-sp')) return;
    HX.ctl.quiet(); kap.hidden = true; var qa = $('qa'); if (qa) qa.remove();
    var p = html('<div class="card" id="hx-sp"><p class="tag">Gençlerin soruları</p><h1 id="hx-sph"></h1><div id="hx-spg"></div></div>').firstChild; app.appendChild(p);
    var bitir = function () { HX.ctl.quiet(); p.remove(); kap.hidden = false; }, say = function () { return $('hx-si') ? duz($('hx-si').value) : ''; };
    function liste(q) {
      HX.ctl.quiet(); $('hx-sph').textContent = 'Sorularınızı alalım'; p.classList.remove('hx-scv');
      $('hx-spg').innerHTML = '<div class="row"><input type="text" id="hx-si" maxlength="170" autocomplete="off" aria-label="Soru ara" placeholder="Sorudan bir iki kelime yazın"></div><div class="hx-sls" id="hx-sls"></div><p id="hx-sst" class="mu" role="status"></p><div class="row"><button type="button" id="hx-snot" hidden>Soruyu not al</button><button type="button" id="hx-sbit">Soruları bitir</button></div>';
      var i = $('hx-si'); i.value = q || ''; i.oninput = ara; i.onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); var b = $('hx-sls').querySelector('button'); if (b && say()) b.click(); } };
      $('hx-sbit').onclick = bitir; $('hx-snot').onclick = notAl;
      ara(); try { i.focus({ preventScroll: true }); } catch (e) { /* tıklanınca odaklanır */ }
    }
    function ara() {
      var q = say(), b = HX.soruAra(L, q), k = $('hx-sls'); k.textContent = '';
      b.forEach(function (x) { var d = el('button', { type: 'button' }, x.s); if (r.sor[x.s]) d.classList.add('hx-sr'); d.onclick = function () { cevap(x); }; k.appendChild(d); });
      var yok = q.length > 1 && !b.length; $('hx-snot').hidden = q.length < 4; $('hx-snot').disabled = false;
      $('hx-sst').textContent = !L.length ? 'Bu konu için onaylanmış hazır soru yok. Soruyu bilen bir arkadaşımız cevaplayabilir; isterseniz soruyu yazıp not alın.' : yok ? 'Bu soru listede yok. Cevabını bilen bir arkadaşımız anlatabilir; isterseniz soruyu not alın.' : '';
    }
    async function notAl() {
      var s = say(), d = r.d; if (s.length < 4) return; $('hx-snot').disabled = true;
      try { if (!d.bek.some(function (x) { return x.s === s; })) await yaz(d, { bek: d.bek.concat({ s: s, at: Date.now() }).slice(-40) }); if ($('hx-sst')) { $('hx-si').value = ''; ara(); $('hx-sst').textContent = 'Not alındı. Cevabını onay ekranından ekleyebilirsiniz.'; } }
      catch (e) { if ($('hx-sst')) { $('hx-snot').disabled = false; $('hx-sst').textContent = 'Not alınamadı.'; } }
    }
    function cevap(x) {
      r.sor[x.s] = 1; p.classList.add('hx-scv'); $('hx-sph').textContent = x.s;
      $('hx-spg').innerHTML = '<p class="hx-sc">' + esc(x.c) + '</p><div class="row"><button type="button" class="m" id="hx-sbs">Başka soru</button><button type="button" id="hx-syo">Yeniden oku</button><button type="button" id="hx-sbit">Soruları bitir</button></div>';
      var oku = function () { HX.ctl.say(okunan(x)); HX.ctl.onNext(function () { liste(''); }); };
      $('hx-sbs').onclick = function () { liste(''); }; $('hx-syo').onclick = oku; $('hx-sbit').onclick = bitir; oku();
    }
    liste('');
  }
})();
