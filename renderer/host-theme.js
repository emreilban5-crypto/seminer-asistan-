/* Renk düzenleri: hazır düzenler, kendi rengini seçme, açık/koyu görünüm.
   Sayfanın en başında çalışır (yanlış renkle açılıp değişmesin). Node testleri ve ana süreç de aynı dosyayı kullanır. */
(function (root, make) {
  var T = make();
  if (typeof module === 'object' && module.exports) { module.exports = T; return; }
  (root.__hx = root.__hx || {}).theme = T;
  T.start(root);
})(typeof window === 'undefined' ? null : window, function () {
  'use strict';
  // bg zemin, sf kart, ink yazı, mu ikincil yazı, ac vurgu, onac vurgu üstü, ln çizgi, ok doğru, onok, bad yanlış/uyarı, hd üst şerit, onhd üst şerit yazısı
  var KEYS = ['bg', 'sf', 'ink', 'mu', 'ac', 'onac', 'ln', 'ok', 'onok', 'bad', 'hd', 'onhd'];
  var LOK = { ok: '#1d6b3f', onok: '#ffffff', bad: '#a8232b' }, DOK = { ok: '#6fd49b', onok: '#0b2417', bad: '#ff8a8f' };
  var row = function (s, b) { var v = s.split(' '), o = {}; ['bg', 'sf', 'ink', 'mu', 'ac', 'onac', 'ln', 'hd', 'onhd'].forEach(function (k, i) { o[k] = '#' + v[i]; }); Object.keys(b).forEach(function (k) { o[k] = b[k]; }); return o; };
  var THEMES = [
    { id: 'ocaklar', name: 'Ülkü Ocakları', note: 'Amblemin mavisi ve beyaz',
      light: row('eef8fd ffffff 08283a 45646f 0074ab ffffff c3dfec 0074ab ffffff', LOK), dark: row('08181f 0f2631 e8f5fb 9cbccb 4fc4f5 03212f 244756 005a85 ffffff', DOK) },
    { id: 'albayrak', name: 'Al Bayrak', note: 'Kırmızı ve beyaz',
      light: row('faf4f4 ffffff 2a1214 6d5254 b3121d ffffff e4d0d1 b3121d ffffff', LOK), dark: row('1b0f11 291719 f7eaeb c9adaf ff8f92 2b0b0e 4f3135 8c0f18 ffffff', DOK) },
    { id: 'kizilelma', name: 'Kızılelma', note: 'Koyu kırmızı ve altın',
      light: row('f8f1e4 fffdf7 2f1513 6a5044 8a1a20 ffffff dfcdb0 6a1117 f8dc94', LOK), dark: row('1c1110 2b1a18 f8ecd9 ceb59c f2bb52 2a1600 553731 5a0e14 f8dc94', DOK) },
    { id: 'otuken', name: 'Ötüken', note: 'Orman yeşili ve bronz',
      light: row('f1f5ee ffffff 14291d 4e6455 85500f ffffff cbd8c8 1e4d35 ffffff', LOK), dark: row('0f1a14 18271f e9f2ea a6bcac e9b266 291803 314a3b 173f2b ffffff', DOK) },
    { id: 'koz', name: 'Köz', note: 'Demir ve köz turuncusu',
      light: row('f7f3ef ffffff 241c18 63554d a8420a ffffff ddd3ca 2b2320 ffc58a', LOK), dark: row('171210 241c19 f6eee8 c2b1a6 ffa15c 2a1100 473931 2b2320 ffc58a', DOK) },
    { id: 'turkuaz', name: 'Turkuaz', note: 'Turkuaz ve al',
      light: row('eaf6f5 ffffff 0d2b2b 446565 b0202e ffffff bddbd9 0b6b6b ffffff', LOK), dark: row('0b1c1c 122b2b e6f5f4 9cc0be ff9096 2b0b0e 28494a 0a5252 ffffff', DOK) },
    { id: 'bozkir', name: 'Bozkır', note: 'Kurşuni ve taş rengi',
      light: row('f1f0ed ffffff 22262b 575c62 3b4c60 ffffff d3d2cc 2c343d ffffff', LOK), dark: row('14171a 1f2429 eceef0 aab2ba a9c3dd 101c28 3a434c 2c343d ffffff', DOK) },
    { id: 'lacivert', name: 'Lacivert', note: 'İlk sürümdeki görünüm',
      light: row('eef2f4 ffffff 16293a 546675 a8232b ffffff c9d4db 16293a ffffff', LOK), dark: row('101d28 182b3a e8eef2 9fb2c0 ff8a8f 101d28 2f4658 0b1620 ffffff', DOK) },
  ];
  var DEFAULT = { theme: 'ocaklar', mode: 'system', main: '#0074ab', accent: '#0074ab', org: '', icon: true };
  var IDS = THEMES.map(function (t) { return t.id; }).concat('ozel'), MODES = ['system', 'light', 'dark'], HEX = /^#[0-9a-f]{6}$/i;

  // ---------- renk hesabı ----------
  function rgb(h) { return [1, 3, 5].map(function (i) { return parseInt(h.substr(i, 2), 16) / 255; }); }
  function hex(c) { return '#' + c.map(function (v) { return ('0' + Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16)).slice(-2); }).join(''); }
  function lum(h) { var c = rgb(h).map(function (v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  function hsl(h) {
    var c = rgb(h), mx = Math.max.apply(null, c), mn = Math.min.apply(null, c), d = mx - mn, l = (mx + mn) / 2, H = 0;
    if (d) H = mx === c[0] ? ((c[1] - c[2]) / d + 6) % 6 : mx === c[1] ? (c[2] - c[0]) / d + 2 : (c[0] - c[1]) / d + 4;
    return [H * 60, d ? d / (1 - Math.abs(2 * l - 1)) : 0, l];
  }
  function mk(H, s, l) { var f = function (n) { var k = (n + H / 30) % 12; return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }; return hex([f(0), f(8), f(4)]); }
  // Rengin tonunu koruyarak, verilen zeminlerin hepsinde okunana kadar koyultur ya da açar.
  function fit(h, grounds, darker) {
    var c = hsl(h), l = c[2];
    for (var i = 0; i < 101; i++) {
      var x = mk(c[0], c[1], l);
      if (grounds.every(function (g) { return contrast(x, g) >= 4.6; })) return x;
      l = Math.max(0, Math.min(1, l + (darker ? -0.01 : 0.01)));
    }
    return darker ? '#000000' : '#ffffff';
  }
  function over(h) { return contrast('#ffffff', h) >= 4.5 ? '#ffffff' : '#000000'; }
  function custom(main, accent, dark) {
    var m = hsl(main), H = m[0], s = Math.min(m[1], 0.5), o = {}, b = dark ? DOK : LOK;
    if (dark) {
      o.bg = mk(H, s * 0.6, 0.085); o.sf = mk(H, s * 0.56, 0.135); o.ink = mk(H, s * 0.7, 0.94); o.ln = mk(H, s * 0.5, 0.27);
      o.mu = fit(mk(H, s * 0.4, 0.7), [o.bg, o.sf], false); o.ac = fit(accent, [o.bg, o.sf], false);
      o.hd = mk(H, m[1], Math.min(m[2], 0.3));
    } else {
      o.bg = mk(H, s * 0.8, 0.965); o.sf = '#ffffff'; o.ink = mk(H, s * 0.8, 0.12); o.ln = mk(H, s * 0.55, 0.85);
      o.mu = fit(mk(H, s * 0.3, 0.4), [o.bg, o.sf], true); o.ac = fit(accent, [o.bg, o.sf], true);
      o.hd = main.toLowerCase();
    }
    o.onac = over(o.ac); o.onhd = over(o.hd);
    Object.keys(b).forEach(function (k) { o[k] = b[k]; });
    return o;
  }

  function norm(look) {
    var l = look || {};
    return {
      theme: IDS.indexOf(l.theme) >= 0 ? l.theme : DEFAULT.theme, mode: MODES.indexOf(l.mode) >= 0 ? l.mode : DEFAULT.mode,
      main: HEX.test(l.main) ? l.main : DEFAULT.main, accent: HEX.test(l.accent) ? l.accent : DEFAULT.accent,
      org: typeof l.org === 'string' ? l.org.slice(0, 60) : '', icon: l.icon !== false,
    };
  }
  function tokens(look, dark) {
    var l = norm(look);
    if (l.theme === 'ozel') return custom(l.main, l.accent, dark);
    var t = THEMES.filter(function (x) { return x.id === l.theme; })[0];
    return dark ? t.dark : t.light;
  }

  // ---------- sayfaya uygulama ----------
  var W = null, cur = null, mq = null;
  function isDark(l) { return l.mode === 'dark' || (l.mode === 'system' && !!(mq && mq.matches)); }
  function paint() {
    var d = isDark(cur), t = tokens(cur, d), r = W.document.documentElement;
    r.setAttribute('data-theme', d ? 'dark' : 'light');
    KEYS.forEach(function (k) { r.style.setProperty('--' + k, t[k]); });
  }
  function apply(look) {
    cur = norm(look); paint();
    try { W.localStorage.setItem('hx:look', JSON.stringify(cur)); } catch (e) { /* yalnızca ilk boyamayı hızlandırır */ }
  }
  function start(win) {
    W = win; mq = W.matchMedia ? W.matchMedia('(prefers-color-scheme: dark)') : null;
    var l = null; try { l = JSON.parse(W.localStorage.getItem('hx:look')); } catch (e) { l = null; }
    cur = norm(l); paint();
    // Açılış geçişi: ilk boyamada takvim görünüp kaybolmasın diye ekran baştan örtülür (geçişi host-menu.js oynatır). Pencere başına bir kez.
    try { if (!W.__acilisYok && W.localStorage.getItem('hx:acilis') !== '0' && !W.sessionStorage.getItem('hx:acildi')) { W.document.documentElement.classList.add('hx-ilk'); W.sessionStorage.setItem('hx:acildi', '1'); } } catch (e) { /* geçişsiz açılır */ }
    if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (cur.mode === 'system') paint(); });
  }
  return { KEYS: KEYS, THEMES: THEMES, IDS: IDS, MODES: MODES, HEX: HEX, DEFAULT: DEFAULT, contrast: contrast, tokens: tokens, norm: norm, apply: apply, start: start, dark: function () { return isDark(cur); } };
});
