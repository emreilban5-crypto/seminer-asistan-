/* Salon özellikleri: salon modu (tam ekran, büyük yazı, güçlü ses, sunum kumandası; ayarı Ayarlar penceresinde), slayt görselleri, takım yarışması,
   dağıtılacak seminer özeti ve seminer kaydı. Sayfa bu dosyaya yalnızca __hx kancalarıyla (hk) bağlanır. */
(function () {
  'use strict';
  var HX = window.__hx, host = window.host;
  if (!HX || !HX.call) return;
  var call = HX.call, root = document.documentElement;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var html = function (h) { var t = document.createElement('template'); t.innerHTML = h; return t.content; };
  var day = function (ms) { try { return new Date(ms).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }); } catch (e) { return ''; } };

  // ---------- tercihler (bu bilgisayarda) ----------
  var COL = ['#c62828', '#1565c0', '#2e7d32', '#b45309'], DEF = ['Kırmızı takım', 'Mavi takım', 'Yeşil takım', 'Turuncu takım'];
  var P = { n: 0, ad: DEF.slice() };
  try {
    var pv = JSON.parse(localStorage.getItem('sem:salon')) || {};
    P.n = [2, 3, 4].indexOf(pv.n) >= 0 ? pv.n : 0;
    if (Array.isArray(pv.ad)) P.ad = DEF.map(function (d, i) { return typeof pv.ad[i] === 'string' && pv.ad[i].trim() ? pv.ad[i].slice(0, 30) : d; });
  } catch (e) { /* varsayılanlar kalır */ }
  function keep() { try { localStorage.setItem('sem:salon', JSON.stringify(P)); } catch (e) { /* yalnızca bu oturumda geçerli */ } }

  var SL = { start: false, ses: 1 };  // Ayarlar → Salon modu
  function readSl(x) { var z = x && x.settings && x.settings.salon; if (z) SL = { start: z.start === true, ses: z.ses }; }
  call('settingsGet', []).then(readSl).catch(function () { /* varsayılanlar kalır */ });

  var RUN = null;   // süren seminer: {id,title,week,slides,imgs,ans,at,rec}
  var view = '';

  // ---------- salon modu ----------
  var on = false, full = false, idle = null;
  function label() { var b = $('hx-sln'); if (b) b.textContent = on ? 'Salon modundan çık' : 'Salon modu'; }
  function enter() {
    if (on) return; on = true; root.classList.add('hx-salon');
    try { var r = root.requestFullscreen && root.requestFullscreen(); if (r && r.then) r.then(function () { full = true; fit(); }, function () { /* tam ekran olmazsa büyük yazı yine çalışır */ }); } catch (e) { /* aynı */ }
    label(); wake(); fit(); route(NOW);
  }
  function leave() {
    if (!on) return; on = false; full = false; root.classList.remove('hx-salon', 'hx-act'); root.style.fontSize = '';
    if (document.fullscreenElement && document.exitFullscreen) { try { document.exitFullscreen().catch(function () {}); } catch (e) { /* zaten çıktı */ } }
    label(); route(NOW);
  }
  HX.salon = { on: function () { return on; }, toggle: function () { if (on) leave(); else if (view === 'play') enter(); else return false; return on; },
    sound: function () { return NOW ? { lv: NOW._lv || 0, routed: !!NOW._hx, t: NOW.currentTime, ended: NOW.ended, ctx: AC ? AC.state : '' } : null; } };
  document.addEventListener('fullscreenchange', function () { if (!document.fullscreenElement && on && full) leave(); else fit(); });
  window.addEventListener('resize', function () { fit(); });
  function wake() { if (!on) return; root.classList.add('hx-act'); clearTimeout(idle); idle = setTimeout(function () { root.classList.remove('hx-act'); }, 3000); }
  document.addEventListener('mousemove', wake);
  document.addEventListener('mousedown', wake);
  // Yazı, perdeden okunacak kadar büyük; slayt ekrana sığmazsa kademeli küçülür.
  var fitting = false;
  function fit() {
    if (!on || fitting) return; fitting = true;
    var W = window.innerWidth, H = window.innerHeight, s = Math.max(17, Math.min(46, W * 0.0215, H * 0.038)), min = Math.max(15, s * 0.5);
    root.style.fontSize = s + 'px';
    for (var g = 0; g < 20 && s > min && root.scrollHeight > H + 2; g++) { s *= 0.95; root.style.fontSize = s.toFixed(2) + 'px'; }
    fitting = false;
  }
  var app = $('app');
  if (app) { new MutationObserver(fit).observe(app, { childList: true, subtree: true, characterData: true }); app.addEventListener('load', fit, true); }  // görsel yüklenince boyu belli olur

  // ---------- salon sesi ----------
  // Salon modunda doğal ses işlenir: uğultu süzülür, gövdesi ve anlaşılırlığı artar, kısık heceler öne çıkar, düzeyi yükselir;
  // sondaki sınırlayıcı çatlamayı önler. Cihaz sesi ile video işlenemez (tarayıcı bu seslere erişim vermez).
  var SES = [null, { low: 2, pres: 3, thr: -24, ratio: 3, out: 1.4 }, { low: 3, pres: 4.5, thr: -32, ratio: 4, out: 2.1 }];
  HX.salonGraph = function (ctx, lv) {
    var z = SES[lv], f = function (t, hz, g, q) { var b = ctx.createBiquadFilter(); b.type = t; b.frequency.value = hz; if (g) b.gain.value = g; if (q) b.Q.value = q; return b; };
    var c = function (thr, knee, ratio, at, rel) { var d = ctx.createDynamicsCompressor(); d.threshold.value = thr; d.knee.value = knee; d.ratio.value = ratio; d.attack.value = at; d.release.value = rel; return d; };
    var out = ctx.createGain(), clip = ctx.createWaveShaper(), cv = new Float32Array(2049); out.gain.value = z.out;
    for (var i = 0; i < 2049; i++) { var x = i / 1024 - 1, a = Math.abs(x); cv[i] = (a < 0.75 ? a : 0.75 + 0.22 * Math.tanh((a - 0.75) / 0.22)) * (x < 0 ? -1 : 1); }
    clip.curve = cv; clip.oversample = '2x';
    var l = [f('highpass', 85), f('lowshelf', 220, z.low), f('peaking', 2800, z.pres, 0.9), c(z.thr, 10, z.ratio, 0.004, 0.16), out, c(-3, 0, 20, 0.001, 0.09), clip];
    for (var k = 1; k < l.length; k++) l[k - 1].connect(l[k]);
    return { input: l[0], output: clip };
  };
  var AC = null, NOW = null, trial = 0;
  function route(a, again) {
    if (!a || a.ended) return;
    var lv = trial ? trial - 1 : on ? SL.ses : 0; if (!lv && !a._hx) return;
    try {
      AC = AC || new (window.AudioContext || window.webkitAudioContext)();
      if (AC.state !== 'running') { if (!again) AC.resume().then(function () { route(a, true); }).catch(function () {}); if (!a._hx) return; }  // ses çıkışı açılmadan bağlanmaz: ses hiç kesilmesin
      if (!a._hx) { a._hx = AC.createMediaElementSource(a); a.addEventListener('ended', function () { a._hx.disconnect(); }); }
      a._hx.disconnect();
      if (lv) { var g = HX.salonGraph(AC, lv); a._hx.connect(g.input); g.output.connect(AC.destination); } else a._hx.connect(AC.destination);
      a._lv = lv;
    } catch (e) { if (window.console) console.warn('salon sesi', e); }
  }
  HX.onAudio = function (a) { NOW = a; route(a); };

  // ---------- Ayarlar → Salon modu ----------
  var sdlg = null;
  function natural() { try { return (JSON.parse(localStorage.getItem('sem:pref')) || {}).vo === '__claude__'; } catch (e) { return false; } }
  function buildSl() {
    sdlg = document.createElement('div'); sdlg.id = 'hx-sl';
    sdlg.innerHTML = '<h3>Salon modu</h3><p class="mu">Tam ekran ve perdeden okunacak büyük yazı; Ayarlar düğmesi gizlenir, ses salona göre güçlenir. Seminer sırasında “Salon modu” düğmesiyle ya da F11 tuşuyla da açılıp kapanır.</p>' +
      '<label class="c"><input type="checkbox" id="hx-smod"> <span>Seminerler kendiliğinden salon modunda başlasın</span></label>' +
      '<section><h3>Salon sesi</h3><div role="radiogroup" aria-label="Salon sesi">' + [['Normal', 'Ses olduğu gibi çalar.'], ['Güçlü', 'Daha yüksek ve dolgun; kısık heceler öne çıkar.'], ['Çok güçlü', 'Büyük ya da gürültülü salon için.']].map(function (x, i) { return '<label class="c"><input type="radio" name="hx-ses" value="' + i + '"> <span><b>' + x[0] + '</b> ' + x[1] + '</span></label>'; }).join('') + '</div>' +
      '<div class="row"><button type="button" id="hx-sd0">Normal dinle</button><button type="button" id="hx-sd1" class="m">Salon sesiyle dinle</button></div><p id="hx-sst" class="mu" role="status"></p>' +
      '<p class="mu">Güçlendirme “Doğal ses”te çalışır; cihaz sesini ve videoyu bilgisayarın ya da hoparlörün ses düğmesinden açın. En doğru ayar için seminerden önce salondaki hoparlörle deneyin.</p></section>' +
      '<section><h3>Tuşlar ve sunum kumandası</h3><ul class="hx-tus"><li><b>İleri, geri:</b> kumandanın düğmeleri ya da sağ ve sol ok</li><li><b>Duraklat, sürdür:</b> boşluk</li><li><b>Salon modunu aç, kapat:</b> F11</li><li><b>Çık:</b> Esc</li></ul></section>';
    return sdlg;
  }
  var quiet = function () { trial = 0; if (HX.tts && HX.tts.active()) HX.tts.stop(); }, wired = false;
  function wireSl() {
    var st = function (t, cls) { var o = $('hx-sst'); o.className = cls || 'mu'; o.textContent = t; };
    var save = async function (p) { try { readSl(await call('settingsSet', [{ salon: p }])); st('Kaydedildi.', 'hx-ok'); } catch (e) { st((e && e.message) || 'Kaydedilemedi.', 'hx-bad'); } paintSl(); slNote(); if (trial) { trial = SL.ses + 1; route(NOW); } };
    $('hx-smod').onchange = function () { save({ start: this.checked }); };
    sdlg.querySelectorAll('input[name=hx-ses]').forEach(function (i) { i.onchange = function () { if (i.checked) save({ ses: +i.value }); }; });
    var listen = function (hall) {
      quiet(); trial = hall ? SL.ses + 1 : 1; var me = trial; st('Hazırlanıyor…');
      HX.makeTts().speak([{ text: 'Merhaba arkadaşlar, bugünkü seminerimize hoş geldiniz. Arka sıradakiler, sesim net geliyor mu?' }]).then(function () { if (trial === me) { trial = 0; st(''); } }, function (e) { if (e && e.code === 'stopped') return; trial = 0; st('Doğal ses çalınamadı. ' + ((e && e.message) || ''), 'hx-bad'); });
      st(hall ? 'Salon sesi çalıyor' + (SL.ses ? '.' : ' (şu an “Normal” seçili).') : 'Normal ses çalıyor.');
    };
    $('hx-sd0').onclick = function () { listen(false); }; $('hx-sd1').onclick = function () { listen(true); };
  }
  function paintSl() { if (!sdlg) return; $('hx-smod').checked = SL.start; sdlg.querySelectorAll('input[name=hx-ses]').forEach(function (i) { i.checked = +i.value === SL.ses; }); }
  async function openSl() {
    if (!wired) { wired = true; wireSl(); } try { readSl(await call('settingsGet', [])); } catch (e) { /* eldeki değerler */ } paintSl();
    var o = $('hx-sst'); o.className = 'mu'; o.textContent = natural() ? '' : 'Şu anda cihaz sesi seçili. Salon sesinin çalışması için onay ekranındaki “Ses” listesinden “Doğal ses”i seçin.';
  }
  (HX.quick = HX.quick || []).push({ id: 'hx-sl-open', title: 'Salon modu', build: buildSl, show: openSl, hide: function () { quiet(); },
    icon: '<path d="M3 4h18M4.500 4v10.500h15V4M12 14.500V18M8.500 21 12 18l3.500 3"/><path d="M8 9.500v0M12 8v3M16 7.500v4M10 7v5M14 8.500v2"/>' });

  HX.toolsHtml = function () { return '<button id="hx-sln">' + (on ? 'Salon modundan çık' : 'Salon modu') + '</button>'; };
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.id;
    if (t === 'hx-sln') HX.salon.toggle();
    if (e.target.closest && e.target.closest('#hx-log-open')) openLog();
  });
  // Sunum kumandaları klavye gibi davranır: PageDown/PageUp gönderir.
  document.addEventListener('keydown', function (e) {
    if (e.defaultPrevented || e.repeat || e.ctrlKey || e.altKey || e.metaKey || view !== 'play' || !HX.ctl) return;
    if (document.querySelector('dialog[open]')) return;
    var t = e.target, tn = t && t.tagName; if (/^(INPUT|TEXTAREA|SELECT)$/.test(tn || '')) return;
    if (e.key === 'PageDown' || e.key === 'ArrowRight') { e.preventDefault(); HX.ctl.next(); }
    else if (e.key === 'PageUp' || e.key === 'ArrowLeft') { e.preventDefault(); HX.ctl.prev(); }
    else if (e.key === ' ' && tn !== 'BUTTON' && tn !== 'A') { e.preventDefault(); HX.ctl.pause(); }
    else if (e.key === 'Escape' && on) leave();
  });
  HX.onView = function (v) {
    view = v;
    if (v !== 'play') { leave(); if (v === 'home') RUN = null; }
    stayAwake();
  };
  // Seminer ya da paket hazırlama sürerken bilgisayar uykuya geçmesin.
  var busy = false, awake = false;
  function stayAwake() { var w = view === 'play' || busy; if (w !== awake) { awake = w; call('awake', [w]).catch(function () { /* yalnızca ekranı açık tutar */ }); } }
  HX.onJob = function (on1) { busy = !!on1; stayAwake(); };

  // ---------- görseller ----------
  var IM = {}, URLS = {}, poll = null;
  function key(slides, i) {
    var f = function (s) { return ((HX.ctl && HX.ctl.alnum(s && s.t)) || '').slice(0, 60) || 'slayt'; }, k = f(slides[i]), n = 0;
    for (var j = 0; j < i; j++) if (slides[j] && !slides[j].k && f(slides[j]) === k) n++;
    return k + (n ? '-' + (n + 1) : '');
  }
  async function url(f, rpc) {
    if (URLS[f]) return URLS[f];
    var d = await call(rpc || 'imageFile', [f]); if (!d) return '';
    var m = /^data:([^;]+);base64,(.*)$/.exec(d), b = atob(m[2]), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
    return (URLS[f] = URL.createObjectURL(new Blob([u], { type: m[1] })));
  }
  async function take(id, r) {
    var it = (r && r.items) || {};
    await Promise.all(Object.keys(it).map(async function (k) { try { it[k].url = await url(it[k].f); } catch (e) { it[k].url = ''; } }));
    IM[id] = it; return it;
  }
  HX.slideImg = function (i) {
    if (!RUN || !RUN.slides[i]) return '';
    var x = RUN.imgs[key(RUN.slides, i)]; if (!x || !x.url) return '';
    var c = esc(x.cap) + (x.cr ? (x.cap ? ' ' : '') + '<small>' + esc(x.cr) + '</small>' : '');
    return '<figure class="hx-fig"><img src="' + esc(x.url) + '" alt="' + esc(x.cap || RUN.slides[i].t) + '">' + (c ? '<figcaption>' + c + '</figcaption>' : '') + '</figure>';
  };
  function shrink(file, en) {
    return new Promise(function (ok, no) {
      if (file.size > 40 * 1048576) { no(new Error('Bu dosya çok büyük (en çok 40 MB).')); return; }
      var u = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var k = Math.min(1, (en || 1600) / Math.max(im.naturalWidth || 1, im.naturalHeight || 1)), c = document.createElement('canvas'), g = c.getContext('2d');
        c.width = Math.max(1, Math.round((im.naturalWidth || 800) * k)); c.height = Math.max(1, Math.round((im.naturalHeight || 600) * k));
        g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(u); var v = c.toDataURL('image/jpeg', 0.87); ok(en ? { veri: v, oran: c.width / c.height } : v);
      };
      im.onerror = function () { URL.revokeObjectURL(u); no(new Error('Bu dosya resim olarak açılamadı. JPG ya da PNG seçin.')); };
      im.src = u;
    });
  }
  var STG = { plan: 'Slaytlar inceleniyor…', search: 'Arşivde aranıyor…', pick: 'En uygunları seçiliyor…', load: 'Görseller indiriliyor…' };
  function imgBox(ctx) {
    var box = $('hx-img'); if (!box) return;
    var id = ctx.id, L = ctx.slides.map(function (s, i) { return { s: s, i: i, k: key(ctx.slides, i) }; }).filter(function (x) { return x.s && !x.s.k; });
    box.className = 'hx-kutu';
    box.innerHTML = '<h3>Slayt görselleri</h3><p class="mu">Uygulama serbest arşivden gerçek fotoğraf, harita ve belge bulup slaytlara yerleştirir. Başlatmadan önce göz atın; beğenmediğinizi değiştirin, kaldırın ya da kendi görselinizi koyun.</p>' +
      '<div class="row"><button type="button" id="hx-gf">Uygun görselleri uygulama bulsun</button></div><p id="hx-gs" role="status"></p>' +
      '<details id="hx-gd"><summary id="hx-gsum"></summary><div class="hx-ig" id="hx-ig"></div></details>';
    var live = function () { return box.isConnected && $('hx-img') === box; };
    var say = function (t, cls) { if (live()) { var o = $('hx-gs'); o.className = cls || 'mu'; o.textContent = t; } };
    function paint() {
      if (!live()) return;
      var it = IM[id] || {}, g = $('hx-ig'), n = L.filter(function (x) { return it[x.k]; }).length;
      $('hx-gsum').textContent = 'Slaytları tek tek göster (' + L.length + ' slaydın ' + n + ' tanesinde görsel var)';
      $('hx-gf').textContent = n && n < L.length ? 'Görselsiz slaytlar için de uygulama bulsun' : 'Uygun görselleri uygulama bulsun'; $('hx-gf').hidden = n >= L.length;
      g.textContent = '';
      L.forEach(function (x) {
        var m = it[x.k], c = html('<div class="hx-ic1"><div class="hx-th"></div><b></b><p class="mu"></p><div class="row"></div></div>').firstChild, r = c.querySelector('.row');
        c.dataset.k = x.k; c.querySelector('b').textContent = x.s.t;
        if (m && m.url) { var im = document.createElement('img'); im.src = m.url; im.alt = m.cap || x.s.t; im.loading = 'lazy'; c.querySelector('.hx-th').appendChild(im); } else c.querySelector('.hx-th').textContent = 'Görsel yok';
        var p = c.querySelector('p'); if (m && (m.cap || m.cr)) p.textContent = [m.cap, m.cr].filter(Boolean).join(' · '); else p.remove();
        var btn = function (t, cls, fn) { var b = document.createElement('button'); b.type = 'button'; b.className = cls; b.textContent = t; b.onclick = fn; r.appendChild(b); return b; };
        btn(m ? 'Kendi görselim' : 'Görsel seç', 'hx-own1', function () { pick(x); });
        if (m && m.more) btn('Başka bul', 'hx-nx1', function () { act(this, 'imageNext', [id, x.k], 'Görsel değiştirildi.'); });
        if (m) btn('Kaldır', 'hx-rm1', function () { act(this, 'imageClear', [id, x.k], 'Görsel kaldırıldı.'); });
        g.appendChild(c);
      });
    }
    async function act(b, name, args, msg) {
      if (b) b.disabled = true;
      try { await take(id, await call(name, args)); say(msg); } catch (e) { say((e && e.message) || 'İşlem yapılamadı.', 'hx-bad'); }
      paint();
    }
    function pick(x) {
      var i = document.createElement('input'); i.type = 'file'; i.accept = 'image/png,image/jpeg,image/webp'; i.id = 'hx-gfile'; i.hidden = true; box.appendChild(i);
      i.onchange = async function () { var f = i.files && i.files[0]; i.remove(); if (!f) return; try { var d = await shrink(f); await act(null, 'imageSet', [id, x.k, d, ''], 'Görsel eklendi.'); } catch (e) { say(e.message, 'hx-bad'); } };
      i.oncancel = function () { i.remove(); }; i.click();
    }
    function watch() {
      clearInterval(poll); poll = setInterval(async function () {
        if (!live()) { clearInterval(poll); return; }
        var s = null; try { s = await call('imagesState', [id]); } catch (e) { return; }
        if (!live()) return;
        if (s.run) { $('hx-gf').disabled = true; say((STG[s.stage] || 'Çalışıyor…') + (s.stage === 'load' && s.total ? ' (' + s.done + '/' + s.total + ')' : '')); return; }
        clearInterval(poll); $('hx-gf').disabled = false; await take(id, await call('imagesGet', [id])); done(s);
      }, 700);
    }
    function done(s) {
      if (!live()) return; paint();
      if (s.err) { say(s.err.message, 'hx-bad'); return; }
      if (s.added) $('hx-gd').open = true;
      say(s.added ? s.added + ' slayta görsel yerleştirildi. Aşağıdan göz atın.' : 'Bu slaytlara uyan bir görsel bulunamadı; kendi görselinizi koyabilirsiniz.');
    }
    $('hx-gf').onclick = async function () {
      this.disabled = true; say(STG.plan); watch();
      try { await call('imagesFind', [{ id: id, title: ctx.title, slides: L.map(function (x) { return { key: x.k, t: x.s.t, b: x.s.b || [] }; }) }]); }
      catch (e) { clearInterval(poll); if (live()) { $('hx-gf').disabled = false; say((e && e.message) || 'Görsel aranamadı.', 'hx-bad'); if (HX.aiError && e && e.code === 'no_key') HX.aiError(e); } }
    };
    paint();
    call('imagesGet', [id]).then(async function (r) { await take(id, r); paint(); if (r.state && r.state.run) watch(); }).catch(function (e) { say((e && e.message) || 'Görseller okunamadı.', 'hx-bad'); });
  }

  // ---------- takım yarışması ----------
  // Puan yalnızca doğru cevabı belli olan sorulardan gelir; görevliden bilgi ya da değerlendirme beklenmez (tartışma puansızdır).
  // Akış: kurallar → sorular (30 sn, “Kartları kaldırın!”, görevli işaretler, “Cevabı aç”)
  //       → birincilik eşitse doğru/yanlış ek soru (5 puan) → sonuç. Sayfalar kendiliğinden ilerler; görevli yalnızca kartları işaretler.
  var ABC = 'ABCDEF';
  var SAY = {
    cards: 'Süre doldu, kartları kaldırın!',
    tie: 'Eşitlik var! Eşit kalan takımlara bir ek soru soruyoruz. Cümle doğruysa A, yanlışsa B kartını kaldırın.',
    res: 'Yarışma tamamlandı, sonuçlar ekranda. Yarışan bütün arkadaşlarımızı tebrik ederiz!'
  };
  var teams = function () { return P.ad.slice(0, P.n); };
  var has = function (slides, k) { return slides.some(function (x) { return x && x.k === k; }); };
  var tbOf = function (slides) { var e = slides[slides.length - 1]; return (e && Array.isArray(e.tb) ? e.tb : []).filter(function (x) { return x && typeof x.c === 'string' && typeof x.d === 'boolean' && typeof x.e === 'string'; }); };
  function introSay() {
    var l = teams(), ad = l.slice(0, -1).join(', ') + ' ve ' + l[l.length - 1];
    return 'Şimdi takım yarışması zamanı! Yarışan takımlarımız: ' + ad + '. Her takım bir sözcü seçsin. Her soruda aranızda konuşmak için otuz saniyeniz var. Süre bitince sözcüler cevabın kartını aynı anda kaldırsın. Her doğru cevap on puan, yanlış cevabın cezası yok. Hazırsanız başlıyoruz!';
  }
  // “Sesleri önceden hazırla” yarışmada okunacak cümleleri de hazırlasın.
  HX.withExtra = function (slides) {
    if (!P.n) return slides;
    var tb = tbOf(slides), l = [introSay(), SAY.cards];
    if (tb.length) { l.push(SAY.tie); tb.forEach(function (x) { l.push(x.c, x.e); }); }
    return slides.concat(l.concat(SAY.res).map(function (n) { return { n: n }; }));
  };
  function points(t) {
    var n = 0; Object.keys(RUN.ans).forEach(function (i) { var a = RUN.ans[i]; if (a.open && a.t[t] === a.a) n += 10; });
    RUN.eks.forEach(function (a) { if (a.open && a.t[t] === a.a) n += 5; }); return n;
  }
  // Takım satırları: her takım için ad, puan ve seçenek düğmeleri. hide() doğruyken seçim perdede gösterilmez, yalnızca “cevap alındı” yazar.
  function teamBox(o) {
    var el = html('<div class="hx-tks" id="hx-tks" role="group" aria-label="' + esc(o.label) + '"></div>').firstChild;
    o.list.forEach(function (t) {
      el.appendChild(html('<div class="hx-tk" data-t="' + t + '"><b>' + esc(P.ad[t]) + '</b><span class="hx-pt"></span><span class="hx-abc">' + o.opts.map(function (x) { return '<button type="button" data-j="' + x.v + '" aria-label="' + esc(P.ad[t]) + ': ' + esc(x.l) + '" aria-pressed="false">' + esc(x.l) + '</button>'; }).join('') + '</span></div>'));
      el.lastChild.style.setProperty('--t', COL[t]);
    });
    function paint() {
      var h = o.hide && o.hide();
      el.querySelectorAll('.hx-tk').forEach(function (r) {
        var t = +r.dataset.t, v = o.st[t], add = o.add ? o.add(t) : 0;
        r.classList.toggle('good', add > 0); r.classList.toggle('hx-in1', !!h && v !== undefined);
        r.querySelectorAll('button').forEach(function (b) { var s = !h && +b.dataset.j === v; b.classList.toggle('sel', s); b.setAttribute('aria-pressed', s ? 'true' : 'false'); });
        r.querySelector('.hx-pt').textContent = h && v !== undefined ? 'cevap alındı' : points(t) + ' puan' + (add ? ' (+' + add + ')' : '');
      });
    }
    el.onclick = function (e) { var b = e.target.closest('button'), r = e.target.closest('.hx-tk'); if (!b || !r) return; o.set(+r.dataset.t, +b.dataset.j); paint(); };
    paint(); return { el: el, paint: paint };
  }
  // Sıradaki adım: büyük yazı + düğme. oto(sn): düğmeye basılmazsa sn saniye sonra kendiliğinden geçilir, “Bekle” durdurur.
  // Sunum kumandasının “ileri” tuşu da aynı işi yapar.
  function askBar(card, before) {
    var el = html('<div class="hx-ask" hidden><b role="status"></b><button type="button" class="m" id="hx-ac"></button><button type="button" id="hx-bk" hidden>Bekle</button></div>').firstChild, ad = '', git = null; card.insertBefore(el, before || null);
    var m = el.querySelector('b'), b = el.querySelector('#hx-ac'), bk = el.querySelector('#hx-bk');
    var ask = function (msg, btn, fn) { el.hidden = false; m.textContent = msg; ad = btn; git = fn; b.textContent = btn; b.onclick = fn; bk.hidden = true; HX.ctl.onNext(fn); };
    ask.oto = function (sn) { if (!git) return; bk.hidden = false; HX.ctl.count(sn, function (n) { b.textContent = ad + ' (' + n + ')'; }, git); };
    bk.onclick = function () { HX.ctl.quiet(); bk.hidden = true; b.textContent = ad; HX.ctl.onNext(git); };
    return ask;
  }
  function noPause() { var b = $('ps'); if (b) b.remove(); }
  function redo() { RUN.res = false; RUN.tb = 0; RUN.eks = []; }  // geri dönülüp bir soru yeniden sorulursa eşitlik ve sonuç da yeniden hesaplanır

  HX.quizBegin = function (q) {
    if (!RUN || !P.n || !q.card) return null;
    redo();
    var C = HX.ctl, s = q.slide, A = RUN.ans[q.i] = { a: s.a, t: {}, open: false }, tt = $('tt'), O = q.card.querySelectorAll('.opt'), last = !has(RUN.slides.slice(q.i + 1), 'quiz');
    O.forEach(function (b, j) { b.classList.add('hx-optn'); b.insertBefore(html('<i class="hx-l">' + ABC[j] + '</i>'), b.firstChild); });
    var box = teamBox({ label: 'Takımların cevapları', list: teams().map(function (_, t) { return t; }), opts: s.o.map(function (_, j) { return { v: j, l: ABC[j] }; }), st: A.t,
      hide: function () { return !A.open; }, add: function (t) { return A.open && A.t[t] === A.a ? 10 : 0; }, set: function (t, v) { A.t[t] = v; tamam(); } });
    q.card.insertBefore(box.el, tt); var ask = askBar(q.card, box.el), kart = false;
    var tamam = function () { if (kart && !A.open && Object.keys(A.t).length === P.n) ask.oto(5); };  // bütün kartlar işaretlenince cevap kendiliğinden açılır; değişiklik süreyi yeniden başlatır
    function start() { C.count(30, function (n) { tt.textContent = n; }, cards); C.onNext(cards); }
    function cards() { noPause(); C.say(SAY.cards); tt.textContent = ''; kart = true; ask('Kartları kaldırın!', 'Cevabı aç', open); tamam(); }
    function open() {
      A.open = true; O.forEach(function (x, j) { x.disabled = true; if (j === s.a) x.classList.add('good'); }); box.paint();
      var tx = s.e || 'Doğru cevap: ' + s.o[s.a] + '.'; $('ex').textContent = tx; C.say(tx, function () { ask.oto(4); });
      ask('', last ? 'Devam' : 'Sonraki soru', function () { C.go(q.i + 1); });
    }
    C.onNext(function () { C.quiet(); start(); });  // okuma beklenmeden süre başlatılabilir
    return { start: start };
  };
  function standing() {
    if (!RUN || !P.n || !(RUN.eks.length || Object.keys(RUN.ans).some(function (i) { return Object.keys(RUN.ans[i].t).length; }))) return null;
    return teams().map(function (ad, t) { return { ad: ad, p: points(t), t: t }; }).sort(function (a, b) { return b.p - a.p || a.t - b.t; });
  }
  function introScreen(i) {
    return { html: '<p class="tag">Takım yarışması</p><h1 id="hx-intro">Sözcünüzü seçin, kartlarınızı hazırlayın</h1><div class="hx-chips">' + teams().map(function (ad, t) { return '<span style="--t:' + COL[t] + '">' + esc(ad) + '</span>'; }).join('') + '</div><ul>' +
      '<li>Her soruda 30 saniye aranızda konuşun.</li><li>“Kartları kaldırın!” denince sözcü tek kart kaldırsın.</li><li>Doğru cevap 10 puan, yanlış cevabın cezası yok.</li><li>Birincilik eşit kalırsa ek soru sorulur.</li></ul>',
      init: function (card) { var ask = askBar(card); HX.ctl.say(introSay(), function () { ask.oto(15); }); ask('', 'Hazırız, başlayalım', function () { HX.ctl.go(i); }); } };
  }
  function tieScreen(i, x, w) {
    var A = { a: x.d ? 0 : 1, t: {}, open: false }; RUN.eks.push(A);
    return { html: '<p class="tag">Eşitlik bozma sorusu</p><h1 id="hx-tie">' + esc(x.c) + '</h1><p class="hx-dy">Doğruysa A, yanlışsa B kartını kaldırın. Bilen takım 5 puan alır.</p><p class="time" id="tt" aria-live="off"></p><p class="mu" id="ex"></p>',
      init: function (card) {
        var C = HX.ctl, tt = $('tt'); A.t = {}; A.open = false;
        var box = teamBox({ label: 'Eşit kalan takımların cevapları', list: w.map(function (z) { return z.t; }), opts: [{ v: 0, l: 'A Doğru' }, { v: 1, l: 'B Yanlış' }], st: A.t, hide: function () { return !A.open; }, add: function (t) { return A.open && A.t[t] === A.a ? 5 : 0; }, set: function (t, v) { A.t[t] = v; tamam(); } });
        card.insertBefore(box.el, $('ex')); var ask = askBar(card, box.el), kart = false, tamam = function () { if (kart && !A.open && Object.keys(A.t).length === w.length) ask.oto(5); };
        function read() { C.say(x.c, start); C.onNext(function () { C.quiet(); start(); }); }
        function start() { C.count(15, function (n) { tt.textContent = n; }, cards); C.onNext(cards); }
        function cards() { C.say(SAY.cards); tt.textContent = ''; kart = true; ask('Kartları kaldırın!', 'Cevabı aç', open); tamam(); }
        function open() { A.open = true; box.paint(); $('ex').textContent = x.e; C.say(x.e, function () { ask.oto(4); }); ask('', 'Devam', function () { C.go(i); }); }
        C.say(SAY.tie, read); C.onNext(read);
      } };
  }
  function resultScreen(i, L, w) {
    var max = L[0].p, top = Math.max(10, max);
    var h1 = max === 0 ? 'Yarışma bitti' : w.length > 1 ? 'Berabere: ' + w.map(function (x) { return x.ad; }).join(', ') : 'Kazanan: ' + w[0].ad;
    return { html: '<p class="tag">Yarışma sonucu</p><h1 id="hx-res">' + esc(h1) + '</h1><ol class="hx-son">' + L.map(function (x) {
      return '<li style="--t:' + COL[x.t] + ';--w:' + Math.round(x.p / top * 100) + '%"' + (max && x.p === max ? ' class="hx-win"' : '') + '><b>' + esc(x.ad) + '</b><i></i><span>' + x.p + ' puan</span></li>'; }).join('') + '</ol>',
      init: function (card) { var ask = askBar(card); HX.ctl.say(SAY.res, function () { ask.oto(8); }); ask('', 'Kapanışa geç', function () { HX.ctl.go(i); }); } };
  }
  // Slayt i gösterilmeden önce araya girecek yarışma ekranı (yoksa null).
  // Raporda yalnızca gerçekten yapılanlar yazılsın diye video, tartışma ve sorularda geçen süre (saniye) tutulur.
  function sure(i) { var t = Date.now(), m = RUN.mk; if (m) RUN.sn[m.k] = (RUN.sn[m.k] || 0) + (t - m.at) / 1000; RUN.mk = { k: (RUN.slides[i] && RUN.slides[i].k) || 'anlatim', at: t }; }
  HX.between = function (i) {
    if (RUN) sure(i);
    if (!RUN || !P.n) return null;
    var s = RUN.slides[i], q = s && s.k === 'quiz'; if (!s) return null;
    if (q && !RUN.intro) { RUN.intro = true; return introScreen(i); }
    if (!q && !Object.keys(RUN.ans).length) RUN.intro = false;
    if (s.k !== 'end' || RUN.res) return null;
    var L = standing(); if (!L) return null;
    var w = L.filter(function (x) { return x.p === L[0].p; }), tb = tbOf(RUN.slides);
    if (w.length > 1 && tb[RUN.tb]) return tieScreen(i, tb[RUN.tb++], w);  // ek soru yoksa ya da bittiyse birincilik paylaşılır
    RUN.res = true; return resultScreen(i, L, w);
  };

  // ---------- onay ekranındaki seçenekler ----------
  function optBox(ctx) {
    var box = $('hx-seans'); if (!box) return;
    box.className = 'hx-kutu';
    box.innerHTML = '<h3>Takım yarışması</h3><div class="row"><label for="hx-tn">Yarışacak takım sayısı</label><select id="hx-tn"><option value="0">Kapalı</option><option value="2">2 takım</option><option value="3">3 takım</option><option value="4">4 takım</option></select></div>' +
      '<div id="hx-ta"></div><div class="row"><button type="button" id="hx-ozp">Seminer özetini yazdır (dağıtmak için)</button></div><p class="mu" id="hx-slnot"></p>';
    slNote();
    var names = function () {
      var a = $('hx-ta'); a.textContent = ''; if (!P.n) return;
      a.appendChild(html('<p class="mu">Kuralları uygulama anlatır. Her soruda takımlar 30 saniye konuşur, “Kartları kaldırın!” denince sözcüler kartını kaldırır; bilgisayar başındaki görevli harfleri işaretler. Bütün takımlar işaretlenince cevap kendiliğinden açılır, sayfalar kendiliğinden ilerler. Doğru cevap 10, eşitlik bozma sorusu 5 puandır. Tartışma puansızdır; görevlinin konuyu bilmesi gerekmez.</p><div class="hx-tad"></div>'));
      for (var t = 0; t < P.n; t++) (function (t) {
        var l = html('<label class="hx-tn1"><i></i><input type="text" maxlength="30"></label>').firstChild, i = l.querySelector('input');
        l.style.setProperty('--t', COL[t]); i.id = 'hx-ta' + t; i.value = P.ad[t]; i.setAttribute('aria-label', (t + 1) + '. takımın adı');
        i.onchange = function () { P.ad[t] = i.value.replace(/\s+/g, ' ').trim().slice(0, 30) || DEF[t]; i.value = P.ad[t]; keep(); if (ctx.reprep) ctx.reprep(); };
        a.lastChild.appendChild(l);
      })(t);
      var tb = tbOf(ctx.slides);
      a.appendChild(html('<div class="row"><button type="button" id="hx-kart-ac">Takım kartlarını yazdır</button></div>' + (tb.length ? '<details id="hx-tbl"><summary>Eşitlik bozma soruları (' + tb.length + ')</summary><ul>' + tb.map(function (x) { return '<li>' + esc(x.c) + ' <b>' + esc(x.e) + '</b></li>'; }).join('') + '</ul></details>' : '<p class="mu">Bu pakette hazır ek soru yok; birincilik eşit kalırsa takımlar birinciliği paylaşır. Paketi yeniden hazırlarsanız ek sorular da gelir.</p>')));
      $('hx-kart-ac').onclick = openCards;
    };
    $('hx-tn').value = String(P.n); names();
    $('hx-tn').onchange = function () { P.n = +this.value || 0; keep(); names(); if (ctx.reprep) ctx.reprep(); };
    $('hx-ozp').onclick = function () { openSummary(ctx); };
  }
  function slNote() { var o = $('hx-slnot'); if (o) o.textContent = SL.start ? 'Seminer salon modunda başlayacak (Ayarlar → Salon modu).' : ''; }
  HX.onApprove = function (ctx) { imgBox(ctx); optBox(ctx); };
  HX.onStart = function (ctx) {
    RUN = { id: ctx.id, title: ctx.title, week: ctx.week, slides: ctx.slides, imgs: Object.assign({}, IM[ctx.id] || {}), ans: {}, eks: [], tb: 0, at: Date.now(), rec: '', sn: {}, mk: null };
    view = 'play'; stayAwake();
    if (SL.start) enter();
  };

  // ---------- kapanış: özet ve kayıt ----------
  HX.onEnd = function (ctx) {
    if (!RUN || !ctx.card) return;
    var r = RUN;
    ctx.card.querySelector('.row').appendChild(html('<button type="button" id="hx-oz">Özeti yazdır</button>'));
    $('hx-oz').onclick = function () { openSummary(r); };
    ctx.card.appendChild(html('<div class="row" id="hx-kyt"><label for="hx-kn">Kaç kişi katıldı?</label><input type="number" id="hx-kn" min="0" max="9999" inputmode="numeric"><button type="button" id="hx-kk">Seminer kaydına ekle</button><button type="button" id="hx-fr">Faaliyet raporu</button><span id="hx-ks" role="status"></span></div>'));
    if (r.n != null) $('hx-kn').value = r.n;
    if (r.rec) { $('hx-kk').textContent = 'Kaydı düzelt'; $('hx-ks').textContent = 'Kayıtlı.'; }
    var kaydet = async function () {
      var v = $('hx-kn').value.trim(), n = v === '' ? null : Math.round(+v);
      if (n !== null && !(n >= 0 && n <= 9999)) { $('hx-ks').className = 'hx-bad'; $('hx-ks').textContent = 'Kişi sayısını kontrol edin.'; return false; }
      var id = r.rec || 'k' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      var d = { at: r.at, id: r.id, t: r.title, w: r.week || '', n: n, sure: Math.max(1, Math.round((Date.now() - r.at) / 60000)) }; if (r.sure) d.sure = r.sure;
      try {
        if (r.rec) await call('dbUpdate', ['kayitlar/' + id, { n: n, sure: d.sure }]);  // raporda düzeltilen yazılar korunur
        else {
          var yp = HX.rapor ? HX.rapor.yapilan(r.sn, Object.keys(r.ans).some(function (i) { return r.ans[i].open && Object.keys(r.ans[i].t).length; })) : '';
          if (HX.rapor) d.det = ((await HX.rapor.aciklama(r.id, r.title, r.slides)) + ' ' + yp).trim();
          await call('dbSet', ['kayitlar/' + id, d]);
        }
        r.rec = id; r.n = n; r.sure = d.sure;
        if ($('hx-ks')) { $('hx-ks').className = 'okt'; $('hx-ks').textContent = 'Kayda eklendi: ' + day(r.at) + (n !== null ? ', ' + n + ' kişi.' : '.'); $('hx-kk').textContent = 'Kaydı düzelt'; }
        return true;
      } catch (e) { $('hx-ks').className = 'hx-bad'; $('hx-ks').textContent = (e && e.message) || 'Kaydedilemedi.'; return false; }
    };
    $('hx-kk').onclick = kaydet;
    $('hx-fr').onclick = async function () { if (await kaydet()) rapor(r.rec, async function () { try { var x = await call('dbGet', ['kayitlar/' + r.rec]); if (x && x.exists && $('hx-kn')) { r.n = x.data.n; $('hx-kn').value = r.n == null ? '' : r.n; } } catch (e) { /* ekrandaki sayı kalır */ } }); };
    $('hx-kn').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('hx-kk').click(); } };
  };

  // ---------- yazdırma ----------
  function brand() { var l = $('hx-logo'), o = $('hx-org'); return { logo: l && l.src || 'simge.png', org: (o && o.textContent) || '' }; }
  function head(sub) { var b = brand(); return '<header><img src="' + esc(b.logo) + '" alt=""><div><b>' + esc(b.org === 'Seminer Asistanı' ? '' : b.org) + '</b><span>' + esc(sub) + '</span></div></header>'; }
  // Önizleme penceresi: içindeki kâğıt yazdırılır ya da PDF olur.
  async function rapor(id, bitti) { try { await HX.rapor.ac(id, bitti); } catch (e) { var o = $('hx-ks') || document.querySelector('#hx-kayit .hx-kst'); if (o) o.textContent = (e && e.message) || 'Rapor açılamadı.'; } }
  function paper(id, title, body, name, tune) {
    var d = $(id); if (d) d.remove();
    d = document.createElement('dialog'); d.id = id; d.className = 'hx-kagit'; d.setAttribute('aria-label', title);
    d.innerHTML = '<div class="row hx-kbar"><b>' + esc(title) + '</b><button type="button" class="m hx-yaz">Yazdır</button>' + (host && host.savePdf ? '<button type="button" class="hx-pdf">PDF olarak kaydet</button>' : '') + '<button type="button" class="hx-kapat">Kapat</button><span class="hx-kst" role="status"></span></div><div class="hx-kwrap"><div class="hx-sheet">' + body + '</div></div>';
    document.body.appendChild(d);
    var sh = d.querySelector('.hx-sheet'), st = d.querySelector('.hx-kst'), pr = null;
    var ad = function () { return typeof name === 'function' ? name() : name; };
    var prep = async function () {
      var o = $('hx-print'); if (o) o.remove(); pr = document.createElement('div'); pr.id = 'hx-print'; pr.appendChild(sh.cloneNode(true)); document.body.appendChild(pr);
      await Promise.all([].map.call(pr.querySelectorAll('img'), function (i) { return i.decode ? i.decode().catch(function () {}) : null; }));  // görseller açılmadan PDF alınmasın
    };
    var drop = function () { if (pr) pr.remove(); pr = null; };
    d.addEventListener('close', function () { drop(); d.remove(); });
    d.querySelector('.hx-kapat').onclick = function () { d.close(); };
    d.querySelector('.hx-yaz').onclick = async function () {
      var b = this; await prep(); if (!host || !host.printPdf) { window.print(); return; }
      b.disabled = true; st.textContent = 'Kâğıt hazırlanıyor…'; var r = null;
      try { r = await host.printPdf(ad()); } catch (e) { r = null; }
      b.disabled = false; if (r && r.ok) { drop(); st.textContent = 'Kâğıt ayrı pencerede açıldı: oradaki yazıcı simgesine ya da Ctrl+P’ye basın.'; return; }
      st.textContent = 'Kâğıdı açacak bir PDF programı bulunamadı. Yazıcı penceresi de açılmazsa “PDF olarak kaydet”i kullanın.'; await prep(); window.print();
    };
    var pdf = d.querySelector('.hx-pdf');
    if (pdf) pdf.onclick = async function () {
      pdf.disabled = true; await prep();
      try { var r = await host.savePdf(ad()); st.textContent = r && r.ok ? 'Kaydedildi: ' + r.name : r && r.cancelled ? '' : 'PDF kaydedilemedi.' + (r && r.message ? ' ' + r.message : ''); } catch (e) { st.textContent = 'PDF kaydedilemedi.'; }
      drop(); pdf.disabled = false;
    };
    try { var TH = HX.theme; sh.style.setProperty('--k', TH.tokens(JSON.parse(localStorage.getItem('hx:look')), false).ac); } catch (e) { /* varsayılan kırmızı */ }
    d.showModal(); if (tune) tune(sh);
    return d;
  }
  function openSummary(ctx) {
    var sl = ctx.slides, cut = function (n) {
      return '<div class="hx-cols">' + sl.filter(function (s) { return !s.k && s.b && s.b.length; }).map(function (s) { return '<section><h2>' + esc(s.t === ctx.title ? 'Giriş' : s.t) + '</h2><ul>' + s.b.slice(0, n).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>'; }).join('') + '</div>';
    };
    var qs = sl.filter(function (s) { return s.k === 'quiz'; }), ds = sl.filter(function (s) { return s.k === 'disc'; })[0];
    var tail = (qs.length ? '<section class="hx-q"><h2>Sorular ve cevapları</h2><ol>' + qs.map(function (q) { return '<li>' + esc(q.q) + ' <b>' + esc(q.o[q.a]) + '</b></li>'; }).join('') + '</ol></section>' : '') +
      (ds && ds.b && ds.b.length ? '<section class="hx-q"><h2>Üzerine düşünelim</h2><ul>' + ds.b.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul></section>' : '') + '<section class="hx-not"><h2>Notlarım</h2><p></p><p></p></section>';
    var top = head('Seminer özeti · ' + day(Date.now())) + '<h1>' + esc(ctx.title) + '</h1>';
    paper('hx-ozet', 'Seminer özeti', top + cut(9) + tail, ctx.title + ' - seminer ozeti', function (sh) {
      // Tek A4 sayfaya sığana kadar yazı küçülür (en az 9 punto); yetmezse her slayttan en çok 4, 3, 2 madde alınır, sonra not satırları ve düşünme soruları çıkar.
      var max = sh.clientHeight, inner = document.createElement('div'); inner.className = 'hx-in'; while (sh.firstChild) inner.appendChild(sh.firstChild); sh.appendChild(inner);
      var cs = getComputedStyle(sh), room = max - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 8;
      for (var st = 0, ok = false, n = [9, 4, 3, 2, 2, 2, 1]; st < n.length && !ok; st++) {
        if (st) inner.innerHTML = top + cut(n[st]) + tail;
        if (st > 3) inner.lastChild.remove();
        if (st > 4 && ds) inner.lastChild.remove();
        for (var f = 11.5; f >= 9; f -= 0.25) { inner.style.fontSize = f + 'pt'; if (inner.offsetHeight <= room) { ok = true; break; } }
      }
      for (var k = 0, nt = inner.querySelector('.hx-not'); ok && nt && k < 8; k++) { var p = document.createElement('p'); nt.appendChild(p); if (inner.offsetHeight > room) { p.remove(); break; } }  // boş kalan yer not satırı olur
      sh.dataset.fit = ok ? '1' : '0';
    });
  }

  // Takım cevap kartları: her takıma bir A4 sayfa, kesilince dört kart (A, B, C, D) çıkar.
  function openCards() {
    var b = brand(), body = '<label class="hx-ek hx-az"><input type="checkbox" id="hx-az"> Az boya harcasın (beyaz zemin, renkli harf)</label>' + teams().map(function (ad, t) {
      return '<div class="hx-ks" style="--t:' + COL[t] + '">' + ['A', 'B', 'C', 'D'].map(function (h) { return '<div class="hx-k1"><div class="hx-kh">' + h + '</div><div class="hx-kb"><img src="' + esc(b.logo) + '" alt=""><span>' + esc(ad) + '</span></div></div>'; }).join('') + '</div>'; }).join('');
    var d = paper('hx-kartlar', 'Takım kartları', body, 'Takim kartlari'), sh = d.querySelector('.hx-sheet'); sh.classList.add('hx-uzun', 'hx-kartlik');
    d.querySelector('#hx-az').onchange = function () { sh.classList.toggle('hx-azboya', this.checked); };
  }

  // ---------- seminer kaydı ----------
  var DONE = {};
  async function rows() { var l = await call('dbList', ['kayitlar']); return l.map(function (x) { return Object.assign({ _: x.id }, x.data); }).filter(function (x) { return x.at && x.t && !(HX.kapaliDonem && HX.kapaliDonem(x.id)); }).sort(function (a, b) { return b.at - a.at; }); }
  async function loadDone() { try { DONE = {}; (await rows()).forEach(function (r) { if (!DONE[r.id] || DONE[r.id] < r.at) DONE[r.id] = r.at; }); if (HX.ctl) HX.ctl.repaint(); } catch (e) { /* rozetler görünmez */ } }
  HX.doneTag = function (id) { var a = DONE[id]; if (!a) return ''; var t = ''; try { t = new Date(a).toLocaleDateString('tr-TR', { day: 'numeric', month: 'short' }); } catch (e) { /* tarihsiz */ } return '<span class="tg2 rd hx-yp">Yapıldı' + (t ? ' · ' + esc(t) : '') + '</span>'; };
  // Kayıtlar ve raporlar: dönem ve aya göre süzülür; süzülen seminerlerin raporları tek PDF olur.
  var ayKey = function (ms) { var x = new Date(ms); return x.getFullYear() + '-' + (x.getMonth() < 9 ? '0' : '') + (x.getMonth() + 1); };
  var ayAd = function (k) { var p = k.split('-'); try { return new Date(+p[0], +p[1] - 1, 1).toLocaleDateString('tr-TR', { month: 'long', year: 'numeric' }); } catch (e) { return k; } };
  async function openLog(f) {
    f = f || {}; var L = [], F = { donem: f.donem || '', ay: f.ay || '' }; try { L = await rows(); } catch (e) { L = []; }
    var uniq = function (l) { return l.filter(function (x, i) { return l.indexOf(x) === i; }); }, dn = HX.donemOf ? uniq(L.map(function (r) { return HX.donemOf(r.id); })) : [], ay = uniq(L.map(function (r) { return ayKey(r.at); }));
    if (F.donem && dn.indexOf(F.donem) < 0) F.donem = ''; if (F.ay && ay.indexOf(F.ay) < 0) F.ay = '';
    var sec = function () { return L.filter(function (r) { return (!F.donem || HX.donemOf(r.id) === F.donem) && (!F.ay || ayKey(r.at) === F.ay); }); };
    var govde = function () {
      var l = sec(), sum = l.reduce(function (n, r) { return n + (r.n || 0); }, 0), alt = [F.donem ? HX.donemAdi(F.donem) : '', F.ay ? ayAd(F.ay) : ''].filter(Boolean).join(' · ');
      return head('Seminer kayıtları · ' + day(Date.now())) + '<h1>Yapılan seminerler</h1>' + (alt ? '<p class="hx-top1"><b>' + esc(alt) + '</b></p>' : '') + (l.length ? '<p class="hx-top1">' + l.length + ' seminer, toplam ' + sum + ' katılım</p><table><thead><tr><th>Tarih</th><th>Konu</th><th>Katılan</th><th class="hx-ek">Rapor</th></tr></thead><tbody>' +
        l.map(function (r) { return '<tr data-id="' + esc(r._) + '"><td>' + esc(day(r.at)) + '</td><td>' + esc(r.ad || r.t) + '</td><td class="hx-sy">' + (r.n == null ? '–' : esc(r.n)) + '</td><td class="hx-ek"><button type="button" class="hx-onz">Önizleme</button> <button type="button" class="hx-sil">Sil</button></td></tr>'; }).join('') + '</tbody></table>'
        : '<p class="hx-top1">Henüz kayıt yok. Seminer bitince kapanış ekranından katılan kişi sayısını yazıp kaydedebilirsiniz.</p>');
    };
    var d = paper('hx-kayit', 'Kayıtlar ve raporlar', govde(), 'Seminer kayitlari'), sh = d.querySelector('.hx-sheet'); sh.classList.add('hx-uzun');
    if (L.length) {
      var sel = function (id, ad, hep, l, t, v) { return '<label>' + ad + ' <select id="' + id + '"><option value="">' + hep + '</option>' + l.map(function (x) { return '<option value="' + esc(x) + '"' + (x === v ? ' selected' : '') + '>' + esc(t(x)) + '</option>'; }).join('') + '</select></label>'; };
      d.querySelector('.hx-kbar').insertBefore(html('<div class="hx-rs">' + (dn.length > 1 ? sel('hx-kd', 'Dönem', 'Hepsi', dn, HX.donemAdi, F.donem) : '') + sel('hx-ka', 'Ay', 'Hepsi', ay, ayAd, F.ay) + '<button type="button" id="hx-kt"></button><button type="button" id="hx-kz">Başkan özeti</button></div>'), d.querySelector('.hx-kst'));
      var top = function () { $('hx-kt').textContent = sec().length > 1 ? sec().length + ' raporu tek PDF yap' : 'Raporu aç'; $('hx-kt').disabled = !sec().length; }; top();
      var ch = function () { if ($('hx-kd')) F.donem = $('hx-kd').value; F.ay = $('hx-ka').value; sh.innerHTML = govde(); top(); }; $('hx-ka').onchange = ch; if ($('hx-kd')) $('hx-kd').onchange = ch;
      $('hx-kz').onclick = async function () { try { await HX.rapor.ozet(F); } catch (e) { d.querySelector('.hx-kst').textContent = (e && e.message) || 'Özet açılamadı.'; } };
      $('hx-kt').onclick = async function () { var l = sec().slice().reverse(); try { if (l.length === 1) await rapor(l[0]._, yenile); else await HX.rapor.toplu(l.map(function (r) { return r._; }), [F.donem ? HX.donemAdi(F.donem) : '', F.ay ? ayAd(F.ay) : ''].filter(Boolean).join(' ')); } catch (e) { d.querySelector('.hx-kst').textContent = (e && e.message) || 'Raporlar açılamadı.'; } };
    }
    var yenile = function () { if (d.open) { d.close(); openLog(F); } };
    d.addEventListener('click', async function (e) {
      var o = e.target.closest && e.target.closest('.hx-onz'); if (o) { rapor(o.closest('tr').dataset.id, yenile); return; }
      var b = e.target.closest && e.target.closest('.hx-sil'); if (!b) return;
      if (b.dataset.arm !== '1') { b.dataset.arm = '1'; b.textContent = 'Emin misiniz?'; setTimeout(function () { b.dataset.arm = ''; b.textContent = 'Sil'; }, 4000); return; }
      try { await call('kayitSil', [b.closest('tr').dataset.id]); await loadDone(); yenile(); } catch (x) { d.querySelector('.hx-kst').textContent = (x && x.message) || 'Silinemedi.'; }
    });
  }
  HX.kayitlar = openLog; HX.kayitSatir = rows;
  window.addEventListener('hx-db', function (e) { if (e.detail === 'kayitlar') loadDone(); });
  loadDone();

  HX.kagit = { paper: paper, head: head, shrink: shrink, url: url, esc: esc, html: html };  // faaliyet raporu (host-rapor.js) kullanır
})();
