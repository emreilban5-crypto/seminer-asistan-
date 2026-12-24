/* Yedekleme, üst menü (Takvim, Kayıtlar ve raporlar, Dönemler, Ayarlar), dönem kapatma, “Seminere hazır mı?” kontrolü, geçen seminerin
   hatırlatılması, duyuru afişi ve video bitince kendiliğinden devam. Sayfaya __hx kancalarıyla bağlanır. */
(function () {
  'use strict';
  var HX = window.__hx, K = HX && HX.kagit, host = window.host; if (!K || !HX.top) return;
  var call = HX.call, el = HX.el, esc = K.esc, html = K.html, $ = function (id) { return document.getElementById(id); };
  var gun = function (ms) { try { return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };
  var svg = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' + d + '</g></svg>'; };
  function ekle(ad, f) { var o = HX[ad]; HX[ad] = function () { var a = arguments, r = o ? o.apply(HX, a) : undefined, y = f.apply(HX, a); return r === undefined || r === null ? y : r; }; }

  // ---------- üst menü ----------
  var nav = el('nav', { id: 'hx-menu', 'aria-label': 'Ana menü' }), view = '';
  [['hx-m-tak', 'Takvim', '<rect x="4" y="5.500" width="16" height="14.500" rx="2"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>', function () { if (HX.ctl) HX.ctl.home(); }],
    ['hx-log-open', 'Kayıtlar ve raporlar', '<path d="M6 3.500h8.500L19 8v12.500H6Z"/><path d="M14 3.500V8.500h5M9 12.500h6.500M9 16h6.500"/>', null],
    ['hx-m-don', 'Dönemler', '<path d="M4 7.500 12 4l8 3.500-8 3.500ZM4 12l8 3.500 8-3.500M4 16.500 12 20l8-3.500"/>', function () { donemler(); }]].forEach(function (x) {
    var b = el('button', { type: 'button', id: x[0] }); b.innerHTML = svg(x[2]); b.appendChild(el('span', null, x[1])); if (x[3]) b.onclick = x[3]; nav.appendChild(b);
  });
  HX.top.insertBefore(nav, $('hx-open')); nav.appendChild($('hx-open'));
  // Seminer sürerken yanlışlıkla basılmasın: yalnızca Ayarlar kalır.
  ekle('onView', function (v) { view = v; ['hx-m-tak', 'hx-log-open', 'hx-m-don'].forEach(function (i) { $(i).hidden = v === 'play'; }); $('hx-m-tak').setAttribute('aria-current', v === 'home' ? 'page' : 'false'); });

  // ---------- açılış geçişi ----------
  HX.acilisBitti = new Promise(function (bitti) {
    var kok = document.documentElement, az = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (!kok.classList.contains('hx-ilk')) { bitti(); return; }
    var d = html('<div id="hx-acilis" aria-hidden="true"><i class="hx-ay"></i><div class="hx-am"><svg viewBox="0 0 240 240"><circle cx="120" cy="120" r="114" pathLength="100"/></svg><img alt="" src="simge.png"></div><b></b><small>Seminer Asistanı</small></div>').firstChild, son = false;
    var doldur = function () { var l = $('hx-logo'), o = $('hx-org'), a = (o && o.textContent) || ''; if (l && l.getAttribute('src')) d.querySelector('img').src = l.src; d.querySelector('b').textContent = a && a !== 'Seminer Asistanı' ? a : 'Ülkü Ocakları'; };
    doldur(); document.body.appendChild(d); kok.classList.remove('hx-ilk'); setTimeout(doldur, 150);
    var kapat = function () { if (son) return; son = true; document.removeEventListener('keydown', kapat); d.classList.add('hx-son'); setTimeout(function () { d.remove(); bitti(); }, az ? 0 : 520); };
    d.onclick = kapat; document.addEventListener('keydown', kapat); setTimeout(kapat, az ? 700 : 2000);
  });

  // ---------- dönemler ----------
  var OZ = { kapali: {}, donem: {} };
  var tidOf = function (konu) { var s = String(konu || ''), i = s.indexOf('~'); return i > 0 ? s.slice(0, i) : 'guz2026'; };
  function uygula(o) { OZ = o; HX.kapaliDonem = function (konu) { return !!OZ.kapali[tidOf(konu)]; }; HX.donemOf = tidOf; if (HX.ctl) HX.ctl.kapali(OZ.kapali); }
  function adi(tid) { var t = HX.ctl ? HX.ctl.terms().filter(function (x) { return x.id === tid; })[0] : null; return (t && t.t) || (OZ.donem[tid] && OZ.donem[tid].t) || tid; }
  HX.donemAdi = adi;
  call('donemOzet').then(uygula).catch(function () { /* bütün dönemler açık görünür */ });

  var ddlg = null;
  async function donemler(sec) {
    try { uygula(await call('donemOzet')); } catch (e) { /* eldeki durum */ }
    if (!ddlg) {
      ddlg = el('dialog', { id: 'hx-don', 'class': 'hx-pen', 'aria-labelledby': 'hx-donh' });
      ddlg.innerHTML = '<div class="hx-pic"><h2 id="hx-donh">Dönemler</h2><p class="mu">Dönem bitince onu kapatın: takvimden kalkar, seminer kayıtları ve raporları da listeden çıkar. Kapatmak hiçbir şeyi silmez; istediğinizde geri açabilirsiniz.</p><div class="row"><button type="button" class="m" id="hx-dyeni">Yeni dönem PDF’i ekle</button></div><div id="hx-dl"></div><p id="hx-dst" role="status"></p><div class="row"><button type="button" id="hx-dkap">Pencereyi kapat</button></div></div>';
      document.body.appendChild(ddlg);
      $('hx-dkap').onclick = function () { ddlg.close(); };
      $('hx-dyeni').onclick = function () { ddlg.close(); if (HX.ctl) { HX.ctl.home(); setTimeout(function () { var b = $('nt'); if (b) b.click(); }, 0); } };
      $('hx-dl').onclick = tikla;
    }
    $('hx-dst').textContent = ''; ciz(sec); if (!ddlg.open) ddlg.showModal();
  }
  function satir(tid, kapali, sec) {
    var z = OZ.donem[tid] || {}, s = z.seminer ? z.seminer + ' seminer yapıldı, ' + z.katilim + ' katılım, sonuncusu ' + gun(z.son) : 'Henüz seminer kaydı yok';
    var h = '<div class="wkc" data-tid="' + esc(tid) + '"><b>' + esc(adi(tid)) + '</b>' + (kapali ? '<span class="tg2">Kapalı · ' + esc(gun(OZ.kapali[tid])) + '</span>' : HX.ctl && HX.ctl.term() === tid ? '<span class="tg2 ok">Takvimde açık</span>' : '') + '<div class="mu">' + (z.konu ? z.konu + ' konu, ' : '') + (z.paket || 0) + ' hazır paket · ' + esc(s) + '</div>';
    if (sec === tid) h += '<div class="hx-onay">' + (kapali
      ? '<p><b>Kalıcı olarak silinsin mi?</b> ' + (z.seminer ? z.seminer + ' seminer kaydı, raporları ve fotoğrafları' : 'Bu döneme ait kayıtlar') + (tid === 'guz2026' ? ' silinir. Konular programla birlikte geldiği için dönem kapalı kalır, silinmez.' : ', konu metinleri, hazırlanan paketler ve onaylar silinir.') + ' Bu işlem geri alınamaz.</p><div class="row"><button type="button" class="m" data-is="sil2">Evet, kalıcı olarak sil</button><button type="button" data-is="yok">Vazgeç</button></div>'
      : '<p><b>Dönem kapatılsın mı?</b> Takvimden kalkar' + (z.seminer ? ', ' + z.seminer + ' seminer kaydı ve raporu listeden çıkar. İsterseniz önce raporları tek PDF olarak kaydedin.' : '.') + ' Sonradan geri açabilirsiniz.</p><div class="row"><button type="button" class="m" data-is="kapat2">Dönemi kapat</button>' + (z.seminer ? '<button type="button" data-is="rapor">Önce raporları aç</button>' : '') + '<button type="button" data-is="yok">Vazgeç</button></div>') + '</div>';
    else h += '<div class="row">' + (kapali ? '<button type="button" data-is="ac">Geri aç</button><button type="button" data-is="sil">Kalıcı olarak sil…</button>' : '<button type="button" data-is="git">Takvimde göster</button><button type="button" data-is="kapat">Dönemi kapat…</button>') + '</div>';
    return h + '</div>';
  }
  function ciz(sec) {
    var hep = HX.ctl ? HX.ctl.terms().map(function (x) { return x.id; }) : Object.keys(OZ.donem), a = hep.filter(function (t) { return !OZ.kapali[t]; }).reverse(), k = hep.filter(function (t) { return OZ.kapali[t]; }).reverse();
    $('hx-dl').innerHTML = '<h3>Açık dönemler</h3>' + (a.length ? a.map(function (t) { return satir(t, false, sec); }).join('') : '<p class="mu">Açık dönem yok. Yeni dönemin PDF’ini ekleyin ya da aşağıdan birini geri açın.</p>') + (k.length ? '<h3>Kapatılan dönemler</h3>' + k.map(function (t) { return satir(t, true, sec); }).join('') : '');
  }
  async function tikla(e) {
    var b = e.target.closest && e.target.closest('button[data-is]'); if (!b) return; var tid = b.closest('[data-tid]').dataset.tid, is = b.dataset.is, st = $('hx-dst'); st.textContent = ''; st.className = '';
    try {
      if (is === 'kapat' || is === 'sil') { ciz(tid); var y = document.querySelector('.hx-onay .m'); if (y) y.focus(); return; }
      if (is === 'yok') { ciz(); return; }
      if (is === 'git') { ddlg.close(); HX.ctl.goster(tid); return; }
      if (is === 'rapor') { ddlg.close(); HX.kayitlar({ donem: tid }); return; }
      var ad = adi(tid); uygula(await call({ kapat2: 'donemKapat', ac: 'donemAc', sil2: 'donemSil' }[is], [tid]));
      st.className = 'okt'; st.textContent = is === 'kapat2' ? ad + ' kapatıldı.' : is === 'ac' ? ad + ' geri açıldı.' : ad + (tid === 'guz2026' ? ' kayıtları silindi.' : ' silindi.'); ciz(); if (is === 'ac') HX.ctl.goster(tid);
    } catch (x) { st.className = 'hx-bad'; st.textContent = (x && x.message) || 'İşlem yapılamadı.'; }
  }
  HX.donemler = donemler;
  // Yeni dönem kaydedilince biten dönemi kapatmayı hatırlatır.
  HX.onTerm = function (x) {
    var eski = HX.ctl.terms().filter(function (t) { return t.id !== x.id && !OZ.kapali[t.id]; }); if (!eski.length || !x.card) return; var t = eski[eski.length - 1];
    x.card.appendChild(html('<div class="hx-kutu"><h3>Önceki dönem bitti mi?</h3><p>“' + esc(t.t) + '” bittiyse kapatabilirsiniz: takvimden ve kayıtlardan kalkar, silinmez.</p><div class="row"><button type="button" id="hx-okap">Önceki dönemi kapat…</button></div></div>'));
    $('hx-okap').onclick = function () { donemler(t.id); };
  };

  // ---------- “Seminere hazır mı?” ----------
  var IM = { ok: '✓', eksik: '!', bilgi: '–' };
  function hazir(ctx) {
    var ok = $('ok'); if (!ok || $('hx-hz')) return;
    var box = html('<div class="hx-kutu" id="hx-hz"><h3>Seminere hazır mı?</h3><p class="mu">Video, sesler, internet ve onay tek dokunuşla kontrol edilir.</p><div class="row"><button type="button" class="m" id="hx-hzb">Kontrol et</button><button type="button" id="hx-afb">Duyuru afişi hazırla</button></div><ul id="hx-hzl"></ul><p id="hx-hzs" role="status"></p></div>').firstChild;
    var l = ok.closest('label'); l.parentNode.insertBefore(box, l);
    $('hx-afb').onclick = function () { afis(ctx); };
    $('hx-hzb').onclick = async function () {
      var b = $('hx-hzb'), u = $('hx-hzl'), S = $('hx-hzs'), n = 0, uy = 0; b.disabled = true; u.textContent = ''; S.className = 'mu'; S.textContent = 'Kontrol ediliyor…';
      var ek = function (tur, t, ne) { if (!u.isConnected) return; if (tur === 'eksik') n++; if (tur === 'bilgi') uy++; var li = el('li', { 'class': 'hx-h-' + tur }); li.appendChild(el('b', { 'aria-hidden': 'true' }, IM[tur])); var d = el('span', null, t); if (ne) d.appendChild(el('small', null, ne)); li.appendChild(d); u.appendChild(li); };
      var s = null; try { s = await call('settingsGet'); } catch (e) { s = null; }
      // ses
      var dogal = ($('vsel') || {}).value === '__claude__';
      if (!dogal) ek('bilgi', 'Cihaz sesi seçili.', 'Daha doğal bir anlatım için “Ses” listesinden “Doğal ses”i seçin.');
      else { var p = null; for (var i = 0; i < 40 && !(p = HX.prepState && HX.prepState()); i++) await new Promise(function (r) { setTimeout(r, 100); }); if (p && p.have >= p.total) ek('ok', 'Bütün sesler hazır (' + p.total + ' parça); internet kesilse de anlatım sürer.'); else ek('eksik', 'Sesler hazır değil' + (p ? ' (' + p.have + '/' + p.total + ')' : '') + '.', 'Yukarıdaki “Sesleri önceden hazırla” bölümünde “' + (p && p.have ? 'Devam et' : 'Şimdi hazırla') + '”ya basın.'); }
      // internet ve video
      var net = null; try { net = await call('diagRun', ['net', {}]); } catch (e) { net = null; }
      var bag = !!net && net.status !== 'fail'; if (bag) ek('ok', 'İnternet bağlantısı var.'); else ek('eksik', 'İnternete ya da yapay zekâ sağlayıcısına ulaşılamadı.', 'Video internet ister. Bağlantıyı kontrol edin.');
      var v = ($('vu') || {}).value || ''; v = v.trim();
      if (!v) ek('eksik', 'Video seçilmedi; video durağı atlanır.', '“En uygun videoyu uygulama bulsun”a basın ya da bağlantıyı yapıştırın.');
      else if (bag) { var c = null; try { c = (await call('videoCheck', [[v]]))[0]; } catch (e) { c = null; } if (c && c.ok) ek('ok', 'Video bulundu' + (c.title ? ': ' + c.title : '') + '.'); else if (c && c.ok === false) ek('eksik', /youtu\.?be/.test(v) ? 'Bu video artık yok, gizli ya da burada oynatılamıyor.' : 'Bu bağlantı YouTube videosu değil; seminer içinde oynamaz.', 'Başka bir video seçin.'); else ek('bilgi', 'Video denetlenemedi.', 'Başlamadan önce bir kez açıp bakın.'); }
      var q = HX.soruDurum && HX.soruDurum(ctx.id);
      if (HX.soruAI) { if (!s || !s.hasKey[s.settings.provider]) ek('eksik', 'Yapay zekâ anahtarı yok; seminer sonunda sorulara cevap verilemez.', 'Ayarlar → Yapay zekâ bölümünden ekleyin.'); else if (!bag) ek('eksik', 'Seminer sonundaki sorular için internet gerekir.', 'Bağlantıyı kontrol edin.'); else ek('ok', 'Seminer sonunda sorular ' + (HX.mik ? 'sesle ya da yazarak' : 'yazarak') + ' sorulabilir.'); }
      else if (q && q.n) ek('ok', q.n + ' hazır soru ve cevap onaylı; internet gerekmez.'); else if (q && q.var) ek('eksik', 'Hazır sorular henüz onaylanmadı.', 'Yukarıdaki “Hazır sorular ve cevaplar” bölümünü okuyup işaretleyin.'); else ek('bilgi', 'Bu konunun hazır sorusu yok.', 'İsterseniz “Hazır sorular ve cevaplar” bölümünden hazırlayın ya da kendiniz ekleyin.');
      if ($('ok') && $('ok').checked) ek('ok', 'İçerik onaylandı.'); else ek('eksik', 'İçerik henüz onaylanmadı.', 'PDF ile karşılaştırıp aşağıdaki onay kutusunu işaretleyin.');
      if (!u.isConnected) return; b.disabled = false; b.textContent = 'Yeniden kontrol et'; S.className = n ? 'hx-bad' : 'okt'; S.textContent = n ? n + ' eksik var. Tamamlayıp yeniden kontrol edin.' : 'Seminere hazır.' + (uy ? ' Yukarıdaki not isteğe bağlıdır.' : '');
    };
  }

  // ---------- geçen semineri hatırlatma ----------
  var HAT = null, HT = { ac: true };
  try { HT.ac = localStorage.getItem('sem:hatirlat') !== '0'; } catch (e) { /* açık */ }
  async function sonSeminer(ctx) {
    var l = await call('dbList', ['kayitlar']), z = Date.now(), r = l.map(function (x) { return x.data; }).filter(function (x) { return x && x.at && x.id && x.id !== ctx.id && x.at < z && z - x.at < 45 * 864e5 && !(HX.kapaliDonem && HX.kapaliDonem(x.id)); }).sort(function (a, b) { return b.at - a.at; })[0];
    if (!r) return null; var S = await HX.ctl.pkg(r.id).catch(function () { return null; }); if (!S) return null;
    var o = S.filter(function (s) { return !s.k && s.b && s.b.length; }).pop(), b = (o ? o.b : []).map(function (x) { return String(x).replace(/\s+/g, ' ').trim(); }).filter(Boolean).slice(0, 3); if (!b.length) return null;
    return { t: r.t, b: b, n: 'Başlamadan önce geçen seminerimizi kısaca hatırlayalım. Konumuz şuydu: ' + r.t + '. ' + b.map(function (x) { return x.replace(/\s*:\s*/g, ', ').replace(/[.;]$/, '') + '.'; }).join(' ') + ' Şimdi bugünkü konumuza geçelim.' };
  }
  function hatirlat(ctx) {
    HAT = null; var yer = $('hx-hz'); if (!yer) return;
    sonSeminer(ctx).then(function (h) {
      if (!h || !yer.isConnected) return; HAT = h;
      var l = html('<label class="c" id="hx-htl"><input type="checkbox" id="hx-ht"> <span>Başta geçen semineri kısaca hatırlat: “' + esc(h.t) + '”</span></label>').firstChild; yer.parentNode.insertBefore(l, yer);
      $('hx-ht').checked = HT.ac; $('hx-ht').onchange = function () { HT.ac = this.checked; try { localStorage.setItem('sem:hatirlat', HT.ac ? '1' : '0'); } catch (e) { /* bu oturumda */ } if (ctx.reprep) ctx.reprep(); };
      if (HT.ac && ctx.reprep) ctx.reprep();
    }).catch(function () { /* hatırlatma olmadan sürer */ });
  }
  var we = HX.withExtra; HX.withExtra = function (s) { var o = we ? we.call(HX, s) : s; return HAT && HT.ac ? [{ n: HAT.n }].concat(o) : o; };  // sesi de önceden hazırlanır
  var RUN = null, bt = HX.between;
  ekle('onStart', function () { RUN = { hat: HAT && HT.ac ? HAT : null }; });
  HX.between = function (i) {
    if (i === 0 && RUN && RUN.hat) { var h = RUN.hat; RUN.hat = null; return { html: '<p class="tag">Geçen seminer</p><h1 id="hx-hat">' + esc(h.t) + '</h1><ul>' + h.b.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>', init: function () { HX.ctl.say(h.n, function () { HX.ctl.go(0); }); } }; }
    return bt ? bt.call(HX, i) : null;
  };

  // ---------- video bitince kendiliğinden devam ----------
  // YouTube oynatıcısı durumunu sayfaya bildirir (enablejsapi): bitince ya da video oynatılamayınca kendiliğinden ilerlenir. Bildirim hiç gelmezse “Videoyu bitir, devam et” düğmesi çalışır.
  HX.onVideo = function (x) {
    var f = x.frame, bitti = false, tm = 0, iv = 0, n = 0;
    var yolla = function (o) { try { f.contentWindow.postMessage(JSON.stringify(o), '*'); } catch (e) { /* çerçeve kapandı */ } };
    var temiz = function () { clearInterval(iv); clearInterval(tm); window.removeEventListener('message', al); };
    function son(neden, sn) {
      if (bitti || !f.isConnected) return; bitti = true; clearInterval(iv); var k = sn || 5, bas = neden || 'Video bitti.', d = $('nx'), p = html('<p id="hx-vs" role="status"></p>').firstChild, bek = el('button', { type: 'button', id: 'hx-vb' }, 'Bekle'); if (!d) return;
      d.parentNode.parentNode.insertBefore(p, d.parentNode.nextSibling); var yaz = function () { p.textContent = bas + ' ' + k + ' saniye sonra devam ediliyor. '; p.appendChild(bek); }; yaz();
      bek.onclick = function () { clearInterval(tm); p.textContent = 'Hazır olunca “Videoyu bitir, devam et”e basın.'; };
      tm = setInterval(function () { if (!f.isConnected) { temiz(); return; } if (--k <= 0) { temiz(); x.next(); } else yaz(); }, 1000);
    }
    function al(e) {
      if (!f.isConnected) { temiz(); return; } if (e.source !== f.contentWindow || !/^https:\/\/(www\.)?youtube(-nocookie)?\.com$/.test(e.origin)) return;
      var m = null; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch (z) { return; } if (!m) return; clearInterval(iv);
      if ((m.event === 'onStateChange' && m.info === 0) || (m.event === 'infoDelivery' && m.info && m.info.playerState === 0)) son();
      if (m.event === 'onError') son('Video burada oynatılamıyor; izlemek isterseniz “Bekle”ye basıp yeni sekmede açın.', 15);
    }
    window.addEventListener('message', al);
    // Windows telefon internetinde yanlışlıkla “internet yok” diyebilir: hemen atlanmaz, 20 saniye oynatıcıdan haber beklenir.
    iv = setInterval(function () { if (!f.isConnected || ++n > 40) { clearInterval(iv); if (f.isConnected && navigator.onLine === false) son('İnternet yok, video açılamıyor.', 10); return; } yolla({ event: 'listening', id: 1, channel: 'widget' }); yolla({ event: 'command', func: 'addEventListener', args: ['onStateChange'], id: 1, channel: 'widget' }); yolla({ event: 'command', func: 'addEventListener', args: ['onError'], id: 1, channel: 'widget' }); }, 500);
  };

  // ---------- duyuru afişi ----------
  function kanca(S) {
    var a = S.filter(function (s) { return !s.k; })[0] || {}, m = (String(a.n || '').match(/[^.!?…]+\?/g) || []).map(function (x) { return x.trim(); }).filter(function (x) { return x.length > 24 && x.length < 130; })[0];
    return m || (a.b && a.b[0]) || '';
  }
  function resimYukle(u) { return new Promise(function (ok) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { ok(null); }; i.src = u; }); }
  async function afis(ctx) {
    var A = {}; try { A = JSON.parse(localStorage.getItem('sem:afis')) || {}; } catch (e) { A = {}; }
    var F = { t: ctx.title, k: kanca(ctx.slides), tarih: '', saat: A.saat || '', yer: A.yer || '', son: A.son || 'Bütün gençlerimizi bekliyoruz.' };
    var d = K.paper('hx-afis', 'Duyuru afişi', '<img alt="Afiş önizlemesi">', function () { return 'Afis ' + F.t; }), sh = d.querySelector('.hx-sheet'), st = d.querySelector('.hx-kst'); sh.classList.add('hx-tamsayfa');
    d.querySelector('.hx-kbar').insertBefore(html('<div class="hx-rs hx-afr"><label>Tarih <input type="date" id="hx-a-tarih"></label><label>Saat <input type="time" id="hx-a-saat"></label><label class="hx-gen">Yer <input type="text" id="hx-a-yer" maxlength="70" placeholder="Örneğin: Çiğli Ülkü Ocakları"></label><label class="hx-gen">Tanıtım cümlesi <input type="text" id="hx-a-k" maxlength="150"></label><label class="hx-gen">Alt yazı <input type="text" id="hx-a-son" maxlength="70"></label><button type="button" id="hx-a-png">Resim olarak kaydet</button></div>'), st);
    var logo = await resimYukle(($('hx-logo') || {}).src || 'simge.png'), im = sh.querySelector('img'), png = '';
    var oku = function () { F.tarih = $('hx-a-tarih').value; F.saat = $('hx-a-saat').value; F.yer = $('hx-a-yer').value.trim(); F.k = $('hx-a-k').value.trim(); F.son = $('hx-a-son').value.trim(); };
    var ciz2 = function () { oku(); png = afisCiz(F, logo).toDataURL('image/png'); im.src = png; st.textContent = !F.tarih || !F.saat || !F.yer ? 'Tarih, saat ve yeri yazın; boş bıraktığınız afişte görünmez.' : 'Afiş hazır. WhatsApp’ta paylaşmak için “Resim olarak kaydet”, asmak için “Yazdır”.'; };
    $('hx-a-saat').value = F.saat; $('hx-a-yer').value = F.yer; $('hx-a-k').value = F.k; $('hx-a-son').value = F.son;
    d.querySelectorAll('.hx-afr input').forEach(function (i) { i.oninput = function () { ciz2(); try { localStorage.setItem('sem:afis', JSON.stringify({ saat: F.saat, yer: F.yer, son: F.son })); } catch (e) { /* bu oturumda */ } }; });
    $('hx-a-png').onclick = function () { var a = document.createElement('a'), b = atob(png.split(',')[1]), z = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) z[i] = b.charCodeAt(i); var u = URL.createObjectURL(new Blob([z], { type: 'image/png' })); setTimeout(function () { URL.revokeObjectURL(u); }, 60000); a.href = u; a.download = ('Afis ' + F.t).replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() + '.png'; document.body.appendChild(a); a.click(); a.remove(); };
    ciz2();
  }
  function afisCiz(F, logo) {
    var c = document.createElement('canvas'), W = c.width = 1240, H = c.height = 1754, g = c.getContext('2d'), L = null; try { L = HX.theme.norm(JSON.parse(localStorage.getItem('hx:look'))); } catch (e) { L = HX.theme.norm(null); }
    var T = HX.theme.tokens(L, false), SER = 'Literata, Georgia, "Times New Roman", serif', SAN = 'system-ui, "Segoe UI", Arial, sans-serif', M = 104, y = 0;
    g.fillStyle = T.hd; g.fillRect(0, 0, W, H);
    // hilal: zeminle aynı renkten, hafif
    g.save(); g.globalAlpha = 0.1; g.fillStyle = '#fff'; g.beginPath(); g.arc(W - 150, 700, 520, 0, 7); g.arc(W + 10, 640, 430, 0, 7, true); g.fill('evenodd'); g.restore();
    if (logo) { var s = 168; g.fillStyle = '#fff'; g.beginPath(); g.arc(M + s / 2, 104 + s / 2, s / 2, 0, 7); g.fill(); var k = (s - 10) / Math.max(logo.naturalWidth, logo.naturalHeight); g.drawImage(logo, M + (s - logo.naturalWidth * k) / 2, 104 + (s - logo.naturalHeight * k) / 2, logo.naturalWidth * k, logo.naturalHeight * k); }
    var org = ($('hx-org') || {}).textContent || ''; if (org === 'Seminer Asistanı') org = 'Ülkü Ocakları';
    g.fillStyle = T.onhd; g.textBaseline = 'middle'; g.font = '700 46px ' + SER; sar(g, org, W - M * 2 - 210, 2).forEach(function (l, i, a) { g.fillText(l, M + 204, 188 + (i - (a.length - 1) / 2) * 54); });
    // başlık: sığan en büyük boy
    var p = 136, l = []; for (; p >= 62; p -= 4) { g.font = '700 ' + p + 'px ' + SER; l = sar(g, F.t, W - M * 2, 9); if (l.length <= (p > 100 ? 3 : 4) && l.length * p * 1.12 <= 500) break; }
    g.font = 'italic 400 44px ' + SER; var kl = F.k ? sar(g, F.k, W - M * 2 - 60, 4) : [], B = 1284;
    // yazı bloğu alt bölümün hemen üstüne oturur
    g.textBaseline = 'alphabetic'; y = Math.max(430, B - 96 - (40 + l.length * p * 1.12 + (kl.length ? 40 + kl.length * 60 : 0))); g.font = '700 34px ' + SAN; g.globalAlpha = 0.85; harfli(g, 'SEMİNER', M, y, 10); g.globalAlpha = 1;
    g.font = '700 ' + p + 'px ' + SER; y += 40; l.forEach(function (x) { y += p * 1.12; g.fillText(x, M, y); });
    if (kl.length) { g.font = 'italic 400 44px ' + SER; y += 40; g.globalAlpha = 0.92; kl.forEach(function (x) { y += 60; g.fillText(x, M, y); }); g.globalAlpha = 1; }
    // alt bölüm: ne zaman, nerede
    var D = F.tarih ? new Date(F.tarih + 'T12:00:00') : null, a = []; g.fillStyle = '#fff'; g.fillRect(0, B, W, H - B);
    if (D && !isNaN(D)) a.push(['TARİH', D.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' }), D.toLocaleDateString('tr-TR', { weekday: 'long' })]); if (F.saat) a.push(['SAAT', F.saat, '']);
    var x0 = M; a.forEach(function (z) { g.fillStyle = T.mu; g.font = '700 26px ' + SAN; harfli(g, z[0], x0, B + 82, 4); g.fillStyle = T.ink; g.font = '700 76px ' + SER; g.fillText(z[1], x0, B + 164); var w = g.measureText(z[1]).width; if (z[2]) { g.font = '400 36px ' + SER; g.fillStyle = T.mu; g.fillText(z[2], x0, B + 214); } x0 += Math.max(w, 180) + 100; });
    var yy = a.length ? B + 268 : B + 82; if (F.yer) { g.fillStyle = T.mu; g.font = '700 26px ' + SAN; harfli(g, 'YER', M, yy, 4); g.fillStyle = T.ink; g.font = '700 46px ' + SER; sar(g, F.yer, W - M * 2, 2).forEach(function (z, i) { g.fillText(z, M, yy + 58 + i * 52); }); }
    if (F.son) { g.fillStyle = T.ac; g.font = '700 34px ' + SER; g.fillText(sar(g, F.son, W - M * 2, 1)[0] || '', M, H - 52); }
    return c;
  }
  function harfli(g, t, x, y, a) { for (var i = 0; i < t.length; i++) { g.fillText(t[i], x, y); x += g.measureText(t[i]).width + a; } }
  function sar(g, t, w, en) {
    var o = [], c = ''; String(t || '').split(/\s+/).forEach(function (s) { var n = c ? c + ' ' + s : s; if (c && g.measureText(n).width > w) { o.push(c); c = s; } else c = n; }); if (c) o.push(c);
    if (o.length > en) { o = o.slice(0, en); while (o[en - 1] && g.measureText(o[en - 1] + '…').width > w) o[en - 1] = o[en - 1].replace(/\s*\S+$/, ''); o[en - 1] += '…'; } return o;
  }

  // ---------- yedekleme ----------
  var TERCIH = /^(sem:(pref|term|salon|afis|hatirlat)|hx:(look|acilis))$/;
  var tercih = function () { var o = {}; try { for (var i = 0; i < localStorage.length; i++) { var k = localStorage.key(i); if (TERCIH.test(k)) o[k] = localStorage.getItem(k); } } catch (e) { /* tercihsiz */ } return o; };
  var boyut = function (n) { return n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; };
  var sayi = function (s) { return [s.seminer + ' seminer kaydı', s.paket + ' konu paketi', s.donem ? s.donem + ' ek dönem' : '', s.foto ? s.foto + ' rapor fotoğrafı' : ''].filter(Boolean).join(', '); };
  var ybox = null, YD = null;
  function yedekBolum() {
    ybox = el('div', { id: 'hx-yed' });
    ybox.innerHTML = '<h3>Yedek al</h3><p class="mu">Seminer kayıtları, raporlar, fotoğraflar, onaylar, dönemler ve ayarlar tek dosyaya yazılır. Dosyayı USB belleğe ya da başka bir bilgisayara koyun: aynı bilgisayarda duran yedek, bilgisayar bozulunca işe yaramaz.</p><div class="row"><button type="button" class="m" id="hx-yal">Yedek al</button></div><p id="hx-yson" class="mu"></p>' +
      '<h3>Yedekten geri yükle</h3><p class="mu">Seçtiğiniz yedek şimdiki kayıtların yerine geçer. Şimdiki kayıtlar silinmez, bu bilgisayarda saklanır.</p><div class="row"><button type="button" id="hx-ysec">Yedek dosyası seç…</button><button type="button" id="hx-ygeri" hidden>Son yüklemeyi geri al</button></div><div id="hx-yonay"></div><p id="hx-yst" role="status"></p>' +
      '<p class="mu">API anahtarları güvenlik için yedeğe konmaz; yeni bilgisayarda bir kez girilir. Hazırlanan sesler de konmaz, yeniden hazırlanır. Yedekte fotoğraflar ve konu metinleri şifresiz durur, dosyayı yalnızca yetkili kişilerle paylaşın.</p>'; return ybox;
  }
  var yst = function (t, c) { var o = $('hx-yst'); o.className = c || 'mu'; o.textContent = t; };
  async function yedekGoster() {
    if (!$('hx-yal').onclick) {
      $('hx-yal').onclick = yedekAl; $('hx-ysec').onclick = yedekSec;
      $('hx-ygeri').onclick = async function () { var b = this; if (b.dataset.arm !== '1') { b.dataset.arm = '1'; b.textContent = 'Emin misiniz? Geri al'; setTimeout(function () { b.dataset.arm = ''; b.textContent = 'Son yüklemeyi geri al'; }, 4000); return; } var r = await host.restoreUndo(); if (r && r.ok) location.reload(); else yst((r && r.message) || 'Geri alınamadı.', 'hx-bad'); };
    }
    yst(''); $('hx-yonay').textContent = ''; try { YD = await call('yedekDurum'); } catch (e) { YD = null; }
    $('hx-yson').textContent = YD && YD.son ? 'Son yedek: ' + gun(YD.son.at) + ' (' + YD.son.ad + ')' : 'Henüz yedek alınmadı.'; $('hx-ygeri').hidden = !(YD && YD.geri);
  }
  async function yedekAl() {
    if (!host || !host.backup) return; var b = $('hx-yal'); b.disabled = true; yst('Yedek hazırlanıyor…'); var r = null; try { r = await host.backup(tercih()); } catch (e) { r = null; } b.disabled = false;
    if (r && r.ok) { await yedekGoster(); yst('Yedek alındı ve doğrulandı: ' + r.ad + ' (' + boyut(r.bayt) + ', ' + sayi(r.say) + ').' + (r.atlanan ? ' ' + r.atlanan + ' bozuk kayıt alınamadı.' : '') + (r.ayni ? ' Bu dosya aynı bilgisayarda; bir kopyasını USB belleğe de koyun.' : ''), 'okt'); var h = $('hx-yhat'); if (h) h.remove(); } else yst(r && r.cancelled ? '' : (r && r.message) || 'Yedek alınamadı.', 'hx-bad');
  }
  async function yedekSec() {
    if (!host || !host.restorePick) return; yst('Yedek denetleniyor…'); var r = null; try { r = await host.restorePick(); } catch (e) { r = null; } $('hx-yonay').textContent = '';
    if (!r || !r.ok) { yst(r && r.cancelled ? '' : (r && r.message) || 'Yedek okunamadı.', 'hx-bad'); return; } yst('');
    $('hx-yonay').appendChild(html('<div class="hx-onay"><p><b>Bu yedek yüklensin mi?</b> ' + esc(gun(r.at)) + ' tarihli, ' + esc(sayi(r.say)) + '. Şimdiki kayıtların yerine geçer' + (YD && YD.seminer > r.say.seminer ? '; şu anda ' + YD.seminer + ' seminer kaydınız var, yedekte ' + r.say.seminer + ' tane' : '') + '. Yanlış olursa “Son yüklemeyi geri al” ile dönebilirsiniz.</p><div class="row"><button type="button" class="m" id="hx-yevet">Evet, yükle</button><button type="button" id="hx-yhayir">Vazgeç</button></div></div>'));
    $('hx-yhayir').onclick = function () { $('hx-yonay').textContent = ''; };
    $('hx-yevet').onclick = async function () {
      this.disabled = true; yst('Yükleniyor…'); var x = null; try { x = await host.restoreApply(); } catch (e) { x = null; }
      if (!x || !x.ok) { yst((x && x.message) || 'Yüklenemedi; hiçbir şey değişmedi.', 'hx-bad'); this.disabled = false; return; }
      try { Object.keys(x.tercih || {}).forEach(function (k) { if (TERCIH.test(k) && typeof x.tercih[k] === 'string' && x.tercih[k].length < 5000) localStorage.setItem(k, x.tercih[k]); }); } catch (e) { /* tercihler elle seçilir */ } location.reload();
    };
  }
  (HX.quick = HX.quick || []).push({ id: 'hx-nav-yed', title: 'Yedekleme', build: yedekBolum, show: yedekGoster, icon: '<path d="M6 3.500h9.500L19.500 7.500v13H4.500v-17Z"/><path d="M8.500 3.500v5h6.500v-5M8 20.500v-6.500h8v6.500"/>' });
  // Takvimde kısa hatırlatma: kayıt ya da onay var, son bir aydır yedek alınmamış
  ekle('onHome', function (card) {
    call('yedekDurum').then(function (d) { var n = $('dbn'); if (!d.oner || !n || !card.contains(n) || $('hx-yhat')) return; n.parentNode.insertBefore(html('<p class="mu" id="hx-yhat">' + (d.son ? 'Son yedek ' + esc(gun(d.son.at)) + ' tarihinde alındı.' : 'Kayıtlarınızın henüz yedeği yok.') + ' <button type="button" id="hx-yhb">Yedek al</button></p>'), n.nextSibling); $('hx-yhb').onclick = function () { HX.openSettings('hx-nav-yed'); }; }).catch(function () { /* hatırlatma gösterilmez */ });
  });

  ekle('onApprove', function (ctx) { hazir(ctx); hatirlat(ctx); });
})();
