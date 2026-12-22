/* Görünüm penceresi: hazır renk düzenleri, kendi renkleri, açık/koyu, kurum adı ve logosu; üst şeritteki simge ve ad. */
(function () {
  'use strict';
  var HX = window.__hx, TH = HX && HX.theme;
  if (!HX || !HX.call || !HX.top || !TH) return;
  var call = HX.call, el = HX.el, top = HX.top, L = TH.norm(null), logo = '', dlg = null, NAME = 'Seminer Asistanı';
  var $ = function (id) { return document.getElementById(id); };

  // ---------- üst şerit ----------
  var brand = el('div', { id: 'hx-brand' }), img = el('img', { id: 'hx-logo', alt: '' }), org = el('span', { id: 'hx-org' }, NAME);
  img.hidden = true; brand.appendChild(img); brand.appendChild(org);
  top.insertBefore(brand, top.firstChild);
  (HX.quick = HX.quick || []).push({ id: 'hx-look-open', title: 'Renkler ve logo', build: build, show: open, hide: function () { TH.apply(L); },
    icon: '<path d="M12 3a9 9 0 1 0 0 18c1.7 0 2.2-1.1 1.7-2.2-.6-1.4.2-2.8 1.8-2.8H18a3 3 0 0 0 3-3.2C20.700 7.200 17 3 12 3Z"/><g fill="currentColor" stroke="none"><circle cx="7.600" cy="11.500" r="1.400"/><circle cx="10.400" cy="7.400" r="1.400"/><circle cx="15.200" cy="7.900" r="1.400"/></g>' });
  function paintBrand() {
    org.textContent = L.org || NAME;
    img.className = logo ? 'hx-own' : ''; img.src = logo || 'simge.png'; img.hidden = false;
  }

  // ---------- pencere ----------
  function swatch(t) {
    var s = el('span', { 'class': 'hx-sw', 'aria-hidden': 'true' }), i = [0, 1, 2, 3, 4].map(function () { return s.appendChild(el('i')); });
    s.style.background = t.bg; s.style.borderColor = t.ln; i[0].style.background = t.hd; i[1].style.background = t.sf; i[1].style.borderColor = t.ln;
    i[2].style.background = t.ink; i[3].style.background = t.mu; i[4].style.background = t.ac;
    return s;
  }
  function build() {
    dlg = el('div', { id: 'hx-look' }); var f = dlg;
    f.innerHTML =
      '<p class="mu">Seçtiğiniz anda uygulanır ve bu bilgisayarda hatırlanır.</p>' +
      '<section><h3>Renk düzeni</h3><div id="hx-themes" role="radiogroup" aria-label="Renk düzeni"></div>' +
      '<div id="hx-cust"><div class="hx-row"><label class="hx-color"><input type="color" id="hx-cmain"> Ana renk (üst şerit ve zemin tonu)</label>' +
      '<label class="hx-color"><input type="color" id="hx-cacc"> Vurgu rengi (düğmeler, başlıklar)</label></div>' +
      '<p class="mu">Yazılar okunaklı kalsın diye çok açık ya da çok koyu renklerin tonu kendiliğinden ayarlanır.</p></div></section>' +
      '<section><h3>Açık ya da koyu</h3><div class="hx-row" role="radiogroup" aria-label="Açık ya da koyu görünüm">' +
      '<label class="hx-radio"><input type="radio" name="hx-mode" value="system"> Bilgisayarın ayarına uy</label>' +
      '<label class="hx-radio"><input type="radio" name="hx-mode" value="light"> Açık</label>' +
      '<label class="hx-radio"><input type="radio" name="hx-mode" value="dark"> Koyu</label></div></section>' +
      '<section><h3>Kurum adı ve logosu</h3><div class="hx-row"><input type="text" id="hx-orgin" maxlength="60" spellcheck="false" aria-label="Kurum adı" placeholder="Üst şeritte görünecek ad"><button type="button" id="hx-orgsave">Kaydet</button></div>' +
      '<div class="hx-row"><button type="button" id="hx-logopick">Logo seç</button><button type="button" id="hx-logodel">Logoyu kaldır</button><input type="file" id="hx-logofile" accept="image/png,image/jpeg,image/webp,image/svg+xml" aria-label="Logo dosyası" hidden></div>' +
      '<label class="hx-radio" id="hx-icrow"><input type="checkbox" id="hx-icon"> Bu logoyu masaüstü simgesi olarak da kullan</label>' +
      '<p class="mu">Programla Ülkü Ocakları amblemi gelir. Başka bir logo seçerseniz onun yerine görünür. Yalnızca kullanma yetkiniz olan bir logo ekleyin.</p></section>' +
      '<section><h3>Açılış</h3><label class="hx-radio"><input type="checkbox" id="hx-acl"> Program açılırken amblemli geçişi göster</label></section>' +
      '<p id="hx-lookst" class="mu" role="status"></p>' +
      '<div class="hx-row"><button type="button" id="hx-lookreset">Renkleri başa döndür</button></div>';
    return dlg;
  }
  function wire() {
    var f = dlg;
    f.querySelectorAll('input[name=hx-mode]').forEach(function (r) { r.onchange = function () { if (r.checked) save({ mode: r.value }); }; });
    [['hx-cmain', 'main'], ['hx-cacc', 'accent']].forEach(function (x) {
      var i = $(x[0]), p = function () { var o = {}; o[x[1]] = i.value.toLowerCase(); return o; };
      i.oninput = function () { TH.apply(Object.assign({}, L, p())); };  // seçerken canlı önizleme; bırakınca kaydedilir
      i.onchange = function () { save(p()); };
    });
    $('hx-orgsave').onclick = function () { save({ org: $('hx-orgin').value.replace(/\s+/g, ' ').trim() }, 'Ad kaydedildi.'); };
    $('hx-orgin').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); $('hx-orgsave').onclick(); } };
    $('hx-logopick').onclick = function () { $('hx-logofile').click(); };
    $('hx-logofile').onchange = pickLogo;
    $('hx-logodel').onclick = async function () { try { logo = await call('logoClear', []); await iconNote('Logo kaldırıldı.'); } catch (e) { say('hx-bad', e.message || 'Kaldırılamadı.'); } paint(); };
    $('hx-icon').onchange = async function () { await save({ icon: $('hx-icon').checked }); iconNote(''); };
    try { $('hx-acl').checked = localStorage.getItem('hx:acilis') !== '0'; } catch (e) { $('hx-acl').checked = true; }
    $('hx-acl').onchange = function () { try { localStorage.setItem('hx:acilis', this.checked ? '1' : '0'); say('hx-ok', 'Kaydedildi. Bir sonraki açılışta uygulanır.'); } catch (e) { say('hx-bad', 'Kaydedilemedi.'); } };
    $('hx-lookreset').onclick = function () { var d = TH.DEFAULT; save({ theme: d.theme, mode: d.mode, main: d.main, accent: d.accent }, 'Renkler başa döndü.'); };
  }
  function say(cls, t) { var o = $('hx-lookst'); if (!o) return; o.className = cls; o.textContent = t; }
  function paint() {
    paintBrand();
    if (!wired) return;
    var box = $('hx-themes'), foc = document.activeElement && box.contains(document.activeElement), dark = TH.dark();
    box.textContent = '';
    TH.THEMES.concat([{ id: 'ozel', name: 'Kendi renklerim', note: 'İki rengi siz seçin' }]).forEach(function (t) {
      var lb = el('label'), r = el('input', { type: 'radio', name: 'hx-theme', value: t.id });
      r.checked = t.id === L.theme; r.onchange = function () { if (r.checked) save({ theme: t.id }); };
      lb.appendChild(r); lb.appendChild(swatch(TH.tokens(Object.assign({}, L, { theme: t.id }), dark)));
      lb.appendChild(el('b', null, t.name)); lb.appendChild(el('small', null, t.note)); box.appendChild(lb);
      if (foc && r.checked) r.focus();
    });
    $('hx-cust').hidden = L.theme !== 'ozel'; $('hx-cmain').value = L.main; $('hx-cacc').value = L.accent;
    dlg.querySelectorAll('input[name=hx-mode]').forEach(function (r) { r.checked = r.value === L.mode; });
    $('hx-orgin').value = L.org; $('hx-logodel').disabled = !logo; $('hx-icrow').hidden = !logo; $('hx-icon').checked = L.icon; $('hx-logopick').textContent = logo ? 'Logoyu değiştir' : 'Logo seç';
  }
  async function save(p, msg) {
    try { var s = await call('settingsSet', [{ look: p }]); L = TH.norm(s.settings.look); say('hx-ok', msg || 'Kaydedildi.'); }
    catch (e) { say('hx-bad', e.message || 'Kaydedilemedi.'); }
    TH.apply(L); paint();
  }
  // Kare simge boyları: 256 PNG, küçükler ham piksel (çekirdek .ico dosyasına çevirir).
  function icons(im) {
    var sq = function (src, n) {
      var c = document.createElement('canvas'), w = src.naturalWidth || src.width || n, h = src.naturalHeight || src.height || n, k = n / Math.max(w, h), g = c.getContext('2d');
      c.width = c.height = n; g.imageSmoothingQuality = 'high'; g.drawImage(src, (n - w * k) / 2, (n - h * k) / 2, w * k, h * k); return c;
    };
    var px = function (c) { var d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, s = ''; for (var i = 0; i < d.length; i++) s += String.fromCharCode(d[i]); return btoa(s); };
    var b = sq(im, 256), half = sq(b, 128), q = sq(half, 64);
    return { s256: b.toDataURL('image/png').split(',')[1], s48: px(sq(q, 48)), s32: px(sq(q, 32)), s16: px(sq(sq(q, 32), 16)) };
  }
  async function iconNote(msg) {
    var st = null; try { st = await call('iconState', []); } catch (e) { st = null; }
    var t = !st || !st.found ? '' : st.set === st.found ? (st.own ? ' Masaüstü simgesi de bu logo oldu.' : ' Masaüstü simgesi programın kendi simgesi oldu.') + ' Eskisi görünüyorsa masaüstünde F5’e basın.' : ' Masaüstü simgesi değiştirilemedi.';
    say('hx-ok', ((msg || 'Kaydedildi.') + t).trim());
  }
  // Seçilen resim burada küçültülüp PNG’ye çevrilir; özgün dosya hiçbir yere kopyalanmaz.
  async function pickLogo() {
    var i = $('hx-logofile'), f = i.files && i.files[0]; i.value = '';
    if (!f) return;
    if (f.size > 15 * 1048576) { say('hx-bad', 'Bu dosya çok büyük (en çok 15 MB).'); return; }
    var url = URL.createObjectURL(f);
    try {
      var im = await new Promise(function (ok, no) { var x = new Image(); x.onload = function () { ok(x); }; x.onerror = function () { no(new Error('Bu dosya resim olarak açılamadı. PNG ya da JPG seçin.')); }; x.src = url; });
      var w = im.naturalWidth || 256, h = im.naturalHeight || 256, k = Math.min(1, 360 / Math.max(w, h)), c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(h * k));
      var g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height);
      logo = await call('logoSet', [c.toDataURL('image/png'), icons(im)]); await iconNote('Logo kaydedildi.');
    } catch (e) { say('hx-bad', (e && e.message) || 'Logo eklenemedi.'); }
    URL.revokeObjectURL(url); paint();
  }
  async function load() {
    try { L = TH.norm((await call('settingsGet', [])).settings.look); TH.apply(L); } catch (e) { /* önceki görünüm kalır */ }
    try { logo = await call('logoGet', []) || ''; } catch (e) { logo = ''; }
    paint();
  }
  var wired = false;
  async function open() { if (!wired) { wired = true; wire(); } say('mu', ''); await load(); }
  if (window.matchMedia) { var mq = window.matchMedia('(prefers-color-scheme: dark)'); if (mq.addEventListener) mq.addEventListener('change', function () { if (wired && dlg.hasAttribute('open')) paint(); }); }
  load();
})();
