/* “Seminere hazırla”: seminerdeki tüm anlatım, quiz sorusu ve açıklama seslerini önceden üretip bu bilgisayara kaydeder.
   Böylece seminer sırasında beklenmez, internet kopsa da ses çalar ve aynı ses için ikinci kez ücret çıkmaz.
   Onay ekranındaki #hx-prep kutusuna yerleşir (sayfa her çizimde HX.approveHook'u çağırır). Ayarlarda önbellek bölümünü de ekler. */
(function () {
  'use strict';
  var HX = window.__hx;
  if (!window.host || !HX || !HX.call || !HX.ttsPlan) return;
  var call = HX.call;
  var jobs = {};    // seminer kimliği → çalışan ya da biten hazırlık işi
  var views = {};   // seminer kimliği → ekrandaki en güncel görünüm
  var AVG_CPS = 15; // Türkçe anlatımda saniyede yaklaşık karakter (yalnızca ön tahmin için)
  var CLOUD = '__claude__';

  var el = function (tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  };
  function dur(ms) { var s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? m + ' dk' + (s % 60 ? ' ' + (s % 60) + ' sn' : '') : s + ' sn'; }
  function size(n) { return n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : (n / 1048576 >= 10 ? Math.round(n / 1048576) : Math.max(0.1, n / 1048576).toFixed(1)) + ' MB'; }
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var HINT = {
    no_key: 'Ayarlar’dan Google (Gemini) anahtarını ekleyin.',
    auth: 'Google anahtarı kabul edilmedi; Ayarlar’dan kontrol edin.',
    quota: 'Hazır parçalar kayıtlı kalır; hak yenilenince “Devam et”e basın.',
    model_not_found: 'Ayarlar’daki “Gelişmiş: konuşma modeli” adını kontrol edin.',
    network: 'İnternet bağlantınızı kontrol edip “Devam et”e basın; hazır parçalar korunur.',
    timeout: 'Yanıt zamanında gelmedi; “Devam et”e basın, hazır parçalar korunur.',
    rate_limited: 'Sağlayıcının istek sınırına takıldı; biraz bekleyip “Devam et”e basın.',
    disk: 'Bilgisayarda boş yer kalmamış olabilir; Ayarlar’dan ses önbelleğini silin.'
  };

  // ---------- görünüm ----------
  function build(box) {
    box.textContent = '';
    box.className = 'hx-prep';
    var h = el('h3', null, 'Sesleri önceden hazırla');
    var st = el('p', { 'class': 'hx-ps', role: 'status', 'aria-live': 'polite' });
    var bar = el('progress', { 'class': 'hx-pb', max: '1', value: '0', 'aria-label': 'Hazırlık ilerlemesi' });
    var warn = el('p', { 'class': 'hx-pw', role: 'status' });
    var row = el('div', { 'class': 'row hx-prow' });
    var go = el('button', { type: 'button', 'class': 'm', id: 'hx-pgo' }, 'Şimdi hazırla');
    var stop = el('button', { type: 'button', id: 'hx-pstop' }, 'Durdur');
    var sel = el('button', { type: 'button', id: 'hx-psel' }, 'Doğal sesi seç');
    var del = el('button', { type: 'button', id: 'hx-pdel' }, 'Bu seminerin seslerini sil');
    var key = el('button', { type: 'button', id: 'hx-pkey' }, 'Ayarları aç');
    [go, stop, sel, del, key].forEach(function (b) { row.appendChild(b); });
    var note = el('p', { 'class': 'mu hx-pn' }, 'Anlatımın tamamı (slaytlar, sorular ve açıklamalar) doğal sesle şimdiden üretilip bu bilgisayara kaydedilir. Seminer sırasında beklemek ve internete bağlı olmak gerekmez; aynı ses için ikinci kez ücret çıkmaz. Hazırlık, Ayarlar’daki ses ve konuşma modeli için yapılır; seminerde “Ses” listesinden “Doğal ses” seçili olmalıdır. Google sesi seçiliyse metin Google’a gönderilir ve kullanım ücretlendirilebilir; bilgisayardaki ses ücretsizdir.');
    var lis = el('details', { id: 'hx-psl' }); lis.appendChild(el('summary', null, 'Slaytların sesini dinle, beğenmediğini yenile'));
    lis.appendChild(el('p', { 'class': 'mu' }, 'Bir kelime yuvarlanıyor ya da robot gibi çıkıyorsa “Yeniden üret”e basın; ses baştan üretilip kaydedilir.')); lis.appendChild(el('ul', { 'class': 'hx-psu' }));
    [h, st, bar, warn, row, lis, note].forEach(function (x) { box.appendChild(x); });
    return { lis: lis, box: box, st: st, bar: bar, warn: warn, go: go, stop: stop, sel: sel, del: del, key: key };
  }

  function cloudSelected() { var s = document.getElementById('vsel'); return !!s && s.value === CLOUD; }

  function paint(id) {
    var v = views[id]; if (!v || !v.box.isConnected) return;
    var job = jobs[id], d = v.data || { have: 0, total: 0, bytes: 0 }, running = !!(job && job.running);
    var have = running ? job.done : d.have, total = running ? job.total : d.total;
    var ready = total > 0 && have >= total;
    v.bar.max = Math.max(1, total); v.bar.value = have;
    v.bar.hidden = !(running || (have > 0 && !ready));
    var txt;
    if (running) txt = (job.stop ? 'Durduruluyor… ' : 'Hazırlanıyor: ') + have + ' / ' + total + ' parça' + (job.note ? ' · ' + job.note : '');
    else if (ready) txt = 'Hazır: ' + total + ' parçanın tamamı kayıtlı · yaklaşık ' + dur(d.ms) + ' ses · ' + size(d.bytes) + '. Bu seminer doğal sesle internetsiz ve ek ücret olmadan anlatılabilir.';
    else if (have > 0) txt = 'Kısmen hazır: ' + have + ' / ' + total + ' parça kayıtlı. “Devam et” kalanları üretir.';
    else txt = 'Hazır değil: ' + total + ' ses parçası üretilecek (yaklaşık ' + dur(d.chars / AVG_CPS * 1000) + ' ses, ' + size(d.chars / AVG_CPS * 48000) + ').';
    v.st.textContent = txt;
    var err = job && !job.running && job.err ? job.err : null;
    v.warn.className = 'hx-pw' + (err ? ' hx-bad' : '');
    v.warn.textContent = err ? ((err.message || 'Hazırlık durdu.') + ' ' + (HINT[err.code] || '')).trim() : (!running && !ready && !d.hasKey && have < total ? 'Hazırlamak için Google (Gemini) anahtarı ya da Ayarlar’dan indirilen ücretsiz ses gerekir. İkisi de yoksa seminer cihaz sesiyle anlatılabilir.' : (!running && have > 0 && !cloudSelected() ? 'Şu an “Ses” listesinde cihaz sesi seçili; hazırlanan sesleri kullanmak için “Doğal ses”nı seçin.' : ''));
    v.go.hidden = running || ready || !d.hasKey && have < total;
    v.go.textContent = have > 0 ? 'Devam et' : 'Şimdi hazırla';
    v.stop.hidden = !running || !!job.stop;
    v.sel.hidden = running || have === 0 || cloudSelected();
    v.del.hidden = running || have === 0;
    v.key.hidden = running || d.hasKey || ready;
  }

  async function refresh(id) {
    var v = views[id]; if (!v) return;
    try {
      var s = await call('settingsGet'), r = await call('ttsHave', [v.plan, HX.rate()]);
      var have = r.have.filter(Boolean).length;
      v.data = { have: have, total: v.plan.length, bytes: r.bytes, chars: v.plan.reduce(function (n, t) { return n + t.length; }, 0), ms: r.ms, hasKey: s.settings.voice.engine === 'local' ? (await call('localTtsStatus')).installed : !!s.hasKey.gemini };
      var no = document.getElementById('rtn'); if (no) no.textContent = s.settings.voice.engine === 'gemini' && cloudSelected() && HX.rate() !== 1 ? 'Google sesinde 1,00 dışındaki hız kelimeleri dağıtabilir; en temiz ses doğal hızdadır.' : '';
    } catch (e) { v.data = { have: 0, total: v.plan.length, bytes: 0, chars: 0, hasKey: false }; v.warn.textContent = (e && e.message) || 'Durum okunamadı.'; }
    paint(id);
  }

  // ---------- hazırlık işi ----------
  async function start(id) {
    var v = views[id]; if (!v || (jobs[id] && jobs[id].running)) return;
    var have;
    var hz = HX.rate();
    try { have = (await call('ttsHave', [v.plan, hz])).have; } catch (e) { jobs[id] = { running: false, err: e, done: 0, total: v.plan.length }; paint(id); return; }
    var queue = [], done = 0;
    v.plan.forEach(function (t, i) { if (have[i]) done++; else queue.push(t); });
    var job = jobs[id] = { running: true, stop: false, done: done, total: v.plan.length, err: null, note: '' };
    paint(id);
    async function worker() {
      while (!job.stop && queue.length) {
        var t = queue.shift(), tries = 0;
        for (;;) {
          try { await call('ttsSpeak', [{ text: t, cacheOnly: true, rate: hz }]); job.done++; paint(id); break; }
          catch (e) {
            if (job.stop) { queue.unshift(t); break; }
            if (e && e.code === 'rate_limited' && tries < 4) {
              tries++; var wait = 10 * tries; job.note = 'sağlayıcı sınırına takıldı, ' + wait + ' sn bekleniyor';
              paint(id); await sleep((window.__hxPrep && window.__hxPrep.waitMs) || wait * 1000); job.note = ''; continue;
            }
            job.err = e || { message: 'Bilinmeyen hata' }; job.stop = true; break;
          }
        }
      }
    }
    await Promise.all([worker(), worker()]);
    job.running = false; job.note = '';
    await refresh(id);
  }

  // Slayt slayt dinleme ve yenileme
  function slideList(v, slides, id) {
    var ul = v.lis.querySelector('ul'), L = (slides || []).filter(function (s) { return s && s.t && s.n; });
    v.lis.ontoggle = function () {
      if (!v.lis.open || ul.firstChild) return;
      L.forEach(function (s, i) {
        var li = el('li'), t = el('span', null, (i + 1) + '. ' + s.t), a = el('button', { type: 'button', 'data-is': 'dinle' }, 'Dinle'), b = el('button', { type: 'button', 'data-is': 'yenile' }, 'Yeniden üret'), o = el('small', { role: 'status' });
        [t, a, b, o].forEach(function (x) { li.appendChild(x); }); ul.appendChild(li);
        a.onclick = async function () {
          var T = HX.makeTts(); if (a.dataset.on) { T.stop(); return; }
          T.stop(); a.dataset.on = '1'; a.textContent = 'Durdur'; o.textContent = 'Hazırlanıyor…';
          var p = T.speak(HX.pageChunks(s.n, 1500).map(function (x) { return { text: x }; }), { rate: HX.rate() }); o.textContent = '';
          try { await p; } catch (e) { if (!e || e.code !== 'stopped') o.textContent = (e && e.message) || 'Ses çalınamadı.'; }
          delete a.dataset.on; a.textContent = 'Dinle';
        };
        b.onclick = async function () {
          var P = HX.ttsPlan([s.n]), hz = HX.rate(); HX.makeTts().stop(); b.disabled = true;
          try { for (var k = 0; k < P.length; k++) { o.textContent = 'Üretiliyor ' + (k + 1) + '/' + P.length + '…'; await call('ttsSpeak', [{ text: P[k], cacheOnly: true, again: true, rate: hz }]); } HX.clipsClear(); o.textContent = 'Yenilendi, dinleyin.'; refresh(id); }
          catch (e) { o.textContent = (e && e.message) || 'Üretilemedi.'; }
          b.disabled = false;
        };
      });
    };
  }

  HX.approveHook = function (ctx) {
    var box = ctx && ctx.box; if (!box) return;
    var id = String(ctx.id), plan = [];
    try { plan = HX.ttsPlan(HX.slideUtterances(ctx.slides)); } catch (e) { plan = []; }
    if (!plan.length) { box.textContent = ''; return; }
    var v = build(box); v.plan = plan; v.data = null;
    views[id] = v;
    v.go.onclick = function () { start(id); };
    slideList(v, ctx.slides, id);
    v.stop.onclick = function () { if (jobs[id]) { jobs[id].stop = true; paint(id); } };
    v.key.onclick = function () { if (HX.openSettings) HX.openSettings('hx-nav-ses'); };
    v.sel.onclick = function () { var s = document.getElementById('vsel'); if (s) { s.value = CLOUD; s.dispatchEvent(new Event('change')); } paint(id); };
    v.del.onclick = async function () {
      if (v.del.dataset.arm !== '1') { v.del.dataset.arm = '1'; v.del.textContent = 'Emin misiniz? Sil'; setTimeout(function () { v.del.dataset.arm = ''; v.del.textContent = 'Bu seminerin seslerini sil'; }, 4000); return; }
      v.del.dataset.arm = ''; v.del.textContent = 'Bu seminerin seslerini sil';
      try { await call('ttsCacheDrop', [v.plan, HX.rate()]); } catch (e) { /* durum yenilenince görünür */ }
      await refresh(id);
    };
    var vs = document.getElementById('vsel'); if (vs) vs.addEventListener('change', function () { paint(id); });
    var hz = document.getElementById('rt'); if (hz) hz.addEventListener('change', function () { refresh(id); });  // bilgisayardaki ses hıza göre yeniden üretilir
    HX.prepState = function () { var d = v.data; return d ? { have: d.have, total: d.total } : null; };
    paint(id);        // henüz veri yok: boş görünüm yerine kısa bir bekleme yazısı
    v.st.textContent = 'Durum okunuyor…';
    refresh(id);
  };
  window.addEventListener('hx-settings-changed', function () { Object.keys(views).forEach(function (id) { if (views[id].box.isConnected) refresh(id); }); });

  // ---------- ayarlarda ses önbelleği ----------
  var prevExtra = HX.extraSettings;
  HX.extraSettings = function (box, api) {
    if (prevExtra) prevExtra(box, api);
    var sec = el('section', { id: 'hx-cache' }), h = el('h3', null, 'Hazırlanan sesler (önbellek)');
    var info = el('p', { 'class': 'mu', id: 'hx-cinfo', role: 'status' }), row = el('div', { 'class': 'hx-row' });
    var clr = el('button', { type: 'button', id: 'hx-cclear' }, 'Tüm hazır sesleri sil');
    row.appendChild(clr);
    sec.appendChild(h); sec.appendChild(el('p', { 'class': 'mu' }, 'Doğal sesle üretilen parçalar bu bilgisayara kaydedilir; aynı metin tekrar okunurken yeniden üretilmez. Seminer başına yaklaşık 30 MB yer tutar.')); sec.appendChild(info); sec.appendChild(row);
    box.appendChild(sec);
    async function paintInfo() { try { var c = await call('ttsCacheInfo'); info.textContent = c.files ? (c.files + ' ses dosyası · ' + size(c.bytes)) : 'Kayıtlı ses yok.'; clr.disabled = !c.files; } catch (e) { info.textContent = ''; } }
    clr.onclick = async function () {
      if (clr.dataset.arm !== '1') { clr.dataset.arm = '1'; clr.textContent = 'Emin misiniz? Hepsini sil'; setTimeout(function () { clr.dataset.arm = ''; clr.textContent = 'Tüm hazır sesleri sil'; }, 4000); return; }
      clr.dataset.arm = ''; clr.textContent = 'Tüm hazır sesleri sil';
      try { var r = await call('ttsCacheClear'); info.textContent = r.removed + ' ses dosyası silindi.'; } catch (e) { info.textContent = (e && e.message) || 'Silinemedi.'; }
      Object.keys(views).forEach(function (id) { if (views[id].box.isConnected) refresh(id); });
    };
    var dlg = box.closest ? box.closest('dialog') : null;
    if (dlg) new MutationObserver(function () { if (dlg.open) paintInfo(); }).observe(dlg, { attributes: true, attributeFilter: ['open'] });
    paintInfo();
  };
})();
