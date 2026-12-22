/* Sistem kontrolü penceresi: çekirdekteki kontrolleri (anahtar, internet, modeller, arama, ses tanıma, bulut sesi, YouTube, disk)
   sırayla çalıştırır; bu pencereye özgü olanları (cihaz sesi, mikrofon/hoparlör, tercihler) kendisi yapar.
   Sonuç sade Türkçe ile listelenir; “Raporu kopyala” anahtar içermeyen bir metin verir (destek için paylaşılabilir). */
(function () {
  'use strict';
  var HX = window.__hx, bar = document.getElementById('hx-bar');
  if (!bar || !window.host || !HX || !HX.call) return;
  var call = HX.call, dlg = null, running = false, results = [], seq = 0;
  var el = function (tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  };
  var $ = function (id) { return document.getElementById(id); };
  var ICON = { ok: '✓', warn: '⚠', fail: '✗', skip: '–', run: '…' };
  var WORD = { ok: 'Tamam', warn: 'Uyarı', fail: 'Sorun', skip: 'Atlandı', run: 'Deneniyor' };
  var res = function (status, detail, hint) { return { status: status, detail: detail || '', hint: hint || '' }; };
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  // ---------- bu pencereye özgü kontroller ----------
  var CLIENT = [
    { id: 'speech', title: 'Cihaz sesi (Türkçe)', run: async function () {
      if (!window.speechSynthesis) return res('warn', 'Bu bilgisayarda konuşma motoru yok.', 'Bulut sesini kullanın (Ayarlar’dan Google anahtarı ekleyin).');
      var tr = function () { return speechSynthesis.getVoices().filter(function (x) { return x.lang && x.lang.toLowerCase().replace('_', '-').indexOf('tr') === 0; }); };
      var l = tr();
      for (var i = 0; !l.length && i < 6; i++) { await sleep(250); l = tr(); }
      if (!l.length) return res('warn', 'Türkçe cihaz sesi bulunamadı.', 'Windows’ta Ayarlar > Zaman ve dil > Konuşma bölümünden Türkçe ses ekleyebilirsiniz (internet gerekir); macOS’ta Sistem Ayarları > Erişilebilirlik > Konuşulan içerik bölümünden. Bulut sesi de bu sorunu çözer.');
      var nat = l.filter(function (x) { return /natural|online|neural|google|siri|enhanced|premium/i.test(x.name); });
      return res('ok', l.length + ' Türkçe ses: ' + l.slice(0, 4).map(function (x) { return x.name; }).join(', ') + (l.length > 4 ? '…' : '') + (nat.length ? ' (daha doğal olanlar var)' : ''));
    } },
    { id: 'devices', title: 'Mikrofon ve hoparlör', run: async function () {
      var md = navigator.mediaDevices;
      if (!md || !md.enumerateDevices) return res('warn', 'Ses aygıtları listelenemedi.', 'Sesli soru çalışmayabilir; soruları yazarak sorabilirsiniz.');
      var d = [];
      try { d = await md.enumerateDevices(); } catch (e) { return res('warn', 'Ses aygıtları listelenemedi.', 'Sesli soru çalışmayabilir; soruları yazarak sorabilirsiniz.'); }
      var mi = d.filter(function (x) { return x.kind === 'audioinput'; }).length, so = d.filter(function (x) { return x.kind === 'audiooutput'; }).length;
      if (!mi) return res('warn', 'Mikrofon bulunamadı' + (so ? ' (hoparlör: ' + so + ')' : '') + '.', 'Sesli soru için bir mikrofon takın; soruları yazarak da sorabilirsiniz.');
      return res('ok', 'Mikrofon: ' + mi + ' · hoparlör: ' + so + '. Mikrofonu “Mikrofonu dene” ile sınayabilirsiniz.');
    } },
    { id: 'prefs', title: 'Tercihlerin saklanması', run: async function () {
      var ok = false;
      try { localStorage.setItem('hx:probe', '1'); ok = localStorage.getItem('hx:probe') === '1'; localStorage.removeItem('hx:probe'); } catch (e) { ok = false; }
      return ok ? res('ok', 'Ses, hız ve seçili dönem gibi tercihler bu bilgisayarda saklanıyor (' + location.host + ').') : res('warn', 'Tercihler saklanamıyor.', 'Her açılışta ses ve hız yeniden seçilmek zorunda kalabilir.');
    } }
  ];

  // ---------- pencere ----------
  function build() {
    dlg = el('dialog', { id: 'hx-sys', 'aria-labelledby': 'hx-sys-h' });
    var f = el('form', { 'class': 'hx-form', method: 'dialog' });
    f.innerHTML =
      '<h2 id="hx-sys-h">Sistem kontrolü</h2>' +
      '<p class="mu">Uygulamanın çalışması için gereken her şey tek tek denenir ve sonuç burada sade bir dille yazılır. Yapay zekâ sağlayıcınıza birkaç küçük istek gönderilir (toplam birkaç kuruş tutabilir). Yaklaşık yarım dakika sürer.</p>' +
      '<div class="hx-row"><button type="button" class="m" id="hx-sys-run">Kontrol et</button><button type="button" id="hx-sys-mic">Mikrofonu dene</button><button type="button" id="hx-sys-spk">Hoparlörü dene</button></div>' +
      '<p id="hx-sys-sum" class="hx-sum" role="status" aria-live="polite"></p>' +
      '<ul id="hx-sys-list" class="hx-chk"></ul>' +
      '<p id="hx-sys-aud" class="mu" role="status" aria-live="polite"></p>' +
      '<div class="hx-row"><button type="button" id="hx-sys-copy" disabled>Raporu kopyala</button><span id="hx-sys-copied" class="mu" role="status"></span></div>' +
      '<details id="hx-sys-rd"><summary>Raporu göster</summary><textarea id="hx-sys-rep" readonly rows="9" aria-label="Sistem raporu"></textarea></details>' +
      '<div class="hx-row"><button value="close" class="m" id="hx-sys-close">Kapat</button></div>';
    dlg.appendChild(f); document.body.appendChild(dlg);
    $('hx-sys-run').onclick = runAll; $('hx-sys-mic').onclick = micTest; $('hx-sys-spk').onclick = spkTest; $('hx-sys-copy').onclick = copyReport;
    dlg.addEventListener('close', function () {
      seq++; stopAudio();
      $('hx-sys-mic').disabled = false; $('hx-sys-aud').className = 'mu'; $('hx-sys-aud').textContent = '';   // deneme yarıda kaldıysa düğme ve eski gösterge temizlenir
    });
  }

  function rowFor(r) {
    var li = el('li', { 'class': 'hx-c hx-c-' + r.status, id: 'hx-c-' + r.id });
    li.appendChild(el('span', { 'class': 'hx-ic', 'aria-hidden': 'true' }, ICON[r.status] || '?'));
    var b = el('div', { 'class': 'hx-cb' });
    var t = el('b', null, r.title); t.appendChild(el('span', { 'class': 'hx-st' }, ' — ' + (WORD[r.status] || '')));
    b.appendChild(t);
    if (r.detail) b.appendChild(el('p', { 'class': 'hx-cd' }, r.detail));
    if (r.hint && r.status !== 'ok') b.appendChild(el('p', { 'class': 'hx-ch' }, r.hint));
    li.appendChild(b);
    return li;
  }
  function paintList() {
    var ul = $('hx-sys-list'); ul.textContent = '';
    results.forEach(function (r) { ul.appendChild(rowFor(r)); });
  }
  function counts() { var c = { ok: 0, warn: 0, fail: 0, skip: 0 }; results.forEach(function (r) { if (c[r.status] != null) c[r.status]++; }); return c; }
  function summary(final) {
    var c = counts(), o = $('hx-sys-sum');
    if (!final) { o.className = 'hx-sum mu'; o.textContent = 'Kontrol ediliyor… (' + results.filter(function (r) { return r.status !== 'run'; }).length + '/' + results.length + ')'; return; }
    if (c.fail) { o.className = 'hx-sum hx-bad'; o.textContent = c.fail + ' sorun' + (c.warn ? ', ' + c.warn + ' uyarı' : '') + ' var. Aşağıda her birinin yanında ne yapılacağı yazıyor.'; }
    else if (c.warn) { o.className = 'hx-sum hx-ok'; o.textContent = 'Seminer yapılabilir; ' + c.warn + ' uyarı var (isteğe bağlı özellikler ya da küçük eksikler).'; }
    else { o.className = 'hx-sum hx-ok'; o.textContent = 'Her şey hazır.'; }
  }

  async function runAll() {
    if (running) return;
    running = true; var my = ++seq;
    $('hx-sys-run').disabled = true; $('hx-sys-copy').disabled = true; $('hx-sys-copied').textContent = ''; $('hx-sys-rep').value = '';
    var list;
    try { list = (await call('diagList')).concat(CLIENT.map(function (c) { return { id: c.id, title: c.title, client: true }; })); }
    catch (e) { running = false; $('hx-sys-run').disabled = false; $('hx-sys-sum').className = 'hx-sum hx-bad'; $('hx-sys-sum').textContent = (e && e.message) || 'Kontrol listesi alınamadı.'; return; }
    results = list.map(function (c) { return { id: c.id, title: c.title, status: 'run', detail: '', hint: '' }; });
    paintList(); summary(false);
    var prev = {};
    for (var i = 0; i < list.length; i++) {
      if (my !== seq) break;
      var c = list[i], r;
      try {
        if (c.client) r = await CLIENT.filter(function (x) { return x.id === c.id; })[0].run();
        else r = await call('diagRun', [c.id, prev]);
      } catch (e) { r = res('fail', (e && e.message) || 'Kontrol çalışmadı.', ''); }
      if (my !== seq) break;
      r.id = c.id; r.title = c.title; prev[c.id] = r.status; results[i] = r;
      var old = $('hx-c-' + c.id); if (old) old.replaceWith(rowFor(r)); else paintList();
      summary(false);
    }
    running = false; $('hx-sys-run').disabled = false;
    if (my !== seq) return;
    summary(true);
    var txt = report(); $('hx-sys-rep').value = txt; $('hx-sys-copy').disabled = false;
    $('hx-sys-run').textContent = 'Yeniden kontrol et';
  }

  function report() {
    var c = counts(), L = ['Seminer Asistanı sistem raporu', new Date().toLocaleString('tr-TR'), ''];
    results.forEach(function (r) {
      L.push('[' + (ICON[r.status] || '?') + '] ' + r.title + ' — ' + (WORD[r.status] || r.status));
      if (r.detail) L.push('    ' + r.detail);
      if (r.hint && r.status !== 'ok') L.push('    Öneri: ' + r.hint);
    });
    L.push('', 'Özet: ' + c.ok + ' tamam, ' + c.warn + ' uyarı, ' + c.fail + ' sorun, ' + c.skip + ' atlandı.');
    return L.join('\n');
  }

  async function copyReport() {
    var t = $('hx-sys-rep').value, o = $('hx-sys-copied'), ok = false;
    try { if (navigator.clipboard && navigator.clipboard.writeText) { await navigator.clipboard.writeText(t); ok = true; } } catch (e) { ok = false; }
    if (!ok) {
      try { var ta = $('hx-sys-rep'); $('hx-sys-rd').open = true; ta.focus(); ta.select(); ok = document.execCommand('copy'); } catch (e) { ok = false; }
    }
    o.textContent = ok ? 'Kopyalandı.' : 'Kopyalanamadı: “Raporu göster”den metni seçip kopyalayın.';
  }

  // ---------- mikrofon ve hoparlör denemesi ----------
  var audio = { stream: null, ctx: null, iv: 0, osc: null };
  function stopAudio() {
    clearInterval(audio.iv); audio.iv = 0;
    if (audio.stream) audio.stream.getTracks().forEach(function (t) { t.stop(); });
    if (audio.ctx) { try { audio.ctx.close(); } catch (e) { /* yok say */ } }
    audio.stream = audio.ctx = null;
  }
  async function micTest() {
    var o = $('hx-sys-aud'), b = $('hx-sys-mic'), md = navigator.mediaDevices, my = ++seq;
    stopAudio();
    if (!md || !md.getUserMedia) { o.className = 'mu hx-bad'; o.textContent = 'Bu ortamda mikrofon kullanılamıyor.'; return; }
    b.disabled = true; o.className = 'mu'; o.textContent = 'Mikrofon açılıyor…';
    try {
      var stream = await md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
      if (my !== seq || !dlg.open) { stream.getTracks().forEach(function (t) { t.stop(); }); b.disabled = false; return; }
      audio.stream = stream;
      var Ctx = window.AudioContext || window.webkitAudioContext, ctx = audio.ctx = new Ctx();
      if (ctx.resume) ctx.resume().catch(function () {});
      var an = ctx.createAnalyser(); an.fftSize = 1024; ctx.createMediaStreamSource(stream).connect(an);
      var buf = new Float32Array(an.fftSize), peak = 0, t0 = Date.now(), MS = (window.__hxDiag && window.__hxDiag.micMs) || 4000;
      o.textContent = 'Dinleniyor — birkaç saniye konuşun…';
      audio.iv = setInterval(function () {
        an.getFloatTimeDomainData(buf); var s = 0; for (var i = 0; i < buf.length; i++) s += buf[i] * buf[i];
        var rms = Math.sqrt(s / buf.length); if (rms > peak) peak = rms;
        var n = Math.min(10, Math.round(rms * 40)), left = Math.max(0, Math.ceil((MS - (Date.now() - t0)) / 1000));
        o.textContent = 'Dinleniyor — konuşun (' + left + ' sn): ' + '▮'.repeat(n) + '▯'.repeat(10 - n);
        if (Date.now() - t0 >= MS) {
          stopAudio(); b.disabled = false;
          if (peak > 0.015) { o.className = 'mu hx-ok'; o.textContent = 'Ses algılandı (en yüksek düzey ' + peak.toFixed(2) + '). Sesli soru için mikrofon yeterli görünüyor.'; }
          else { o.className = 'mu hx-bad'; o.textContent = 'Ses çok zayıf ya da hiç gelmedi (en yüksek düzey ' + peak.toFixed(3) + '). Mikrofonun takılı ve sesinin açık olduğunu, doğru mikrofonun seçildiğini kontrol edin.'; }
        }
      }, 100);
    } catch (e) {
      stopAudio(); b.disabled = false; o.className = 'mu hx-bad';
      var n = e && e.name;
      o.textContent = n === 'NotAllowedError' || n === 'SecurityError' ? 'Mikrofon izni verilmedi. Windows: Ayarlar > Gizlilik ve güvenlik > Mikrofon; macOS: Sistem Ayarları > Gizlilik ve Güvenlik > Mikrofon bölümünden Seminer Asistanı’na izin verin.' : n === 'NotFoundError' ? 'Mikrofon bulunamadı. Bir mikrofon takın.' : 'Mikrofon açılamadı' + (e && e.message ? ': ' + e.message : '.');
    }
  }
  async function spkTest() {
    var o = $('hx-sys-aud'); stopAudio();
    try {
      var Ctx = window.AudioContext || window.webkitAudioContext, ctx = audio.ctx = new Ctx(), osc = ctx.createOscillator(), g = ctx.createGain();
      if (ctx.resume) await ctx.resume();
      osc.frequency.value = 523; g.gain.value = 0.2; osc.connect(g); g.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + 0.5);
      o.className = 'mu'; o.textContent = 'Kısa bir bip sesi çalındı. Duymadıysanız bilgisayarın ses düzeyini ve çıkış aygıtını (hoparlör ya da kulaklık) kontrol edin.';
      setTimeout(function () { if (audio.ctx === ctx) { try { ctx.close(); } catch (e) { /* yok say */ } audio.ctx = null; } }, 800);
    } catch (e) { o.className = 'mu hx-bad'; o.textContent = 'Ses çalınamadı' + (e && e.message ? ': ' + e.message : '.'); }
  }

  // ---------- açma düğmeleri ----------
  function open() {
    if (!dlg) build();
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
  }
  HX.openSysCheck = open;
  var top = bar.querySelector('.hx-top'), settingsBtn = document.getElementById('hx-open');
  if (top) { var b = el('button', { type: 'button', id: 'hx-sys-open' }, 'Sistem kontrolü'); b.onclick = open; top.insertBefore(b, settingsBtn || null); }

  // Ayarlar penceresinde de kısayol
  var prevExtra = HX.extraSettings;
  HX.extraSettings = function (box, api) {
    if (prevExtra) prevExtra(box, api);
    var s = el('section'), r = el('div', { 'class': 'hx-row' }), bt = el('button', { type: 'button', id: 'hx-sys-from-set' }, 'Sistem kontrolünü aç');
    s.appendChild(el('h3', null, 'Sorun mu var?')); s.appendChild(el('p', { 'class': 'mu' }, 'Anahtar, internet, modeller, ses ve video gibi her şeyi tek tek dener; neyin düzeltilmesi gerektiğini yazar.'));
    r.appendChild(bt); s.appendChild(r); box.appendChild(s);
    bt.onclick = function () { var d = box.closest && box.closest('dialog'); if (d && d.close) d.close(); open(); };
  };
})();
