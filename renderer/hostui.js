/* Ayarlar ekranı: sağlayıcı seçimi, API anahtarı, model adları, bağlantı denemesi; anahtar yoksa uyarı şeridi.
   Anahtar yalnızca yazılırken bu sayfada bulunur; kaydedilince alan boşaltılır ve hiçbir yerde geri gösterilmez. */
(function () {
  'use strict';
  var HX = window.__hx, bar = document.getElementById('hx-bar');
  if (!bar) return;
  if (!window.host || !HX || !HX.call) {
    bar.textContent = 'Bu sayfa masaüstü uygulamasının içinde çalışmak için hazırlandı; yapay zekâ ve kayıt burada kullanılamaz.';
    bar.style.padding = '12px 16px'; return;
  }
  var call = HX.call, S = null, dlg = null, info = null;
  var NAMES = { openai: 'OpenAI', gemini: 'Google Gemini' };
  var $ = function (id) { return document.getElementById(id); };
  var el = function (tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { if (k === 'class') e.className = attrs[k]; else e.setAttribute(k, attrs[k]); });
    if (text != null) e.textContent = text;
    return e;
  };

  // ---------- üst şerit ----------
  var top = el('div', { 'class': 'hx-top' }), openBtn = el('button', { type: 'button', id: 'hx-open' });
  openBtn.innerHTML = '<svg class="hx-gear" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="M9.97 3.54L10.34 0.92L13.66 0.92L14.03 3.54L16.55 4.58L18.66 3.00L21.00 5.34L19.42 7.45L20.46 9.97L23.08 10.34L23.08 13.66L20.46 14.03L19.42 16.55L21.00 18.66L18.66 21.00L16.55 19.42L14.03 20.46L13.66 23.08L10.34 23.08L9.97 20.46L7.45 19.42L5.34 21.00L3.00 18.66L4.58 16.55L3.54 14.03L0.92 13.66L0.92 10.34L3.54 9.97L4.58 7.45L3.00 5.34L5.34 3.00L7.45 4.58ZM12 5.6a6.4 6.4 0 1 0 0 12.8a6.4 6.4 0 1 0 0-12.8Z"/><path fill="currentColor" d="M13.75 8.11A4.4 4.4 0 1 0 15.21 14.65A3.5 3.5 0 1 1 13.75 8.11Z"/></svg>' + '<span>Ayarlar</span>';  // özgün simge: dişli içinde hilal
  top.appendChild(openBtn); HX.top = top; HX.el = el;
  var banner = el('div', { id: 'hx-banner', role: 'status', hidden: '' }), bmsg = el('p'), bbtn = el('button', { type: 'button', id: 'hx-banner-open', 'class': 'm' }, 'Ayarları aç');
  banner.appendChild(bmsg); banner.appendChild(bbtn);
  bar.appendChild(top); bar.appendChild(banner);
  openBtn.onclick = bbtn.onclick = function () { openDlg(); };

  function showBanner(msg) { bmsg.textContent = msg; banner.hidden = false; }
  function hideBanner() { banner.hidden = true; }
  function provName(p) { return NAMES[p] || p; }

  HX.soruAI = true;  // ayar okunana kadar varsayılan düzen
  async function load() { S = await call('settingsGet'); soruAyar(); return S; }
  function soruAyar() { HX.soruAI = S.settings.soruAI === true; HX.mik = HX.soruAI && S.settings.mikrofon === true; }
  function paintTop() {
    if (!S) return;
    var p = S.settings.provider, has = S.hasKey[p];
    bar.dataset.ai = provName(p) + (has ? ' · anahtar kayıtlı' : ' · anahtar yok');  // ekranda gösterilmez
    if (!has) showBanner('Yapay zekâ henüz ayarlanmadı. Yeni konu hazırlama ve video arama için API anahtarı gerekir. Hazır konular ve hazır sorular anahtarsız çalışır.');
    else hideBanner();
  }
  async function refresh() { try { await load(); paintTop(); if (HX.soruMod) HX.soruMod(); } catch (e) { showBanner('Ayarlar okunamadı: ' + (e && e.message || '')); } }

  window.addEventListener('hx-ai-error', function (ev) {
    var d = ev.detail || {};
    if (d.blocking) showBanner(d.message || 'Yapay zekâ kullanılamıyor. Ayarları kontrol edin.');
  });
  window.addEventListener('hx-tts-error', function (ev) {
    if (dlg && dlg.open) return;  // ayarlar açıkken sonuç “Sesi dene” satırında gösterilir
    showBanner('Seçilen ses kullanılamadı, cihaz sesine geçildi. ' + ((ev.detail && ev.detail.message) || ''));
  });

  // ---------- ayarlar penceresi ----------
  var PANES = [], NOW = null;
  function leave() { if (!NOW) return; if (NOW.box) { NOW.box.hidden = true; NOW.box.removeAttribute('open'); } NOW.btn.setAttribute('aria-selected', 'false'); if (NOW.hide) NOW.hide(); NOW = null; }
  function select(q) {
    if (NOW === q) return; leave(); NOW = q;
    if (!q.box) { q.box = q.build(); q.box.className = 'hx-pane'; $('hx-panes').appendChild(q.box); }
    q.box.hidden = false; q.box.setAttribute('open', ''); q.btn.setAttribute('aria-selected', 'true'); last = q.id; $('hx-panes').scrollTop = 0;
    if (q.show) q.show();
  }
  var last = 'hx-nav-ai';
  function build() {
    dlg = el('dialog', { id: 'hx-dlg', 'aria-labelledby': 'hx-h' });
    var f = el('form', { 'class': 'hx-form', method: 'dialog' });
    var REF = '<details id="hx-refd"><summary>Gelişmiş: YouTube videosu açılmıyorsa</summary>' +
      '<p class="mu">Video “Hata 153” ya da “Bu video oynatılamıyor” diyorsa YouTube, gömülü oynatıcıdan bir site adresi (Referer) bekliyor olabilir. Önce boş bırakın; sorun sürerse kurumunuzun https:// ile başlayan bir adresini yazın (örneğin https://kurumunuz.org). Kaydedince videoyu yeniden açın.</p>' +
      '<div class="hx-row"><input type="text" id="hx-referer" spellcheck="false" aria-label="Referer adresi" placeholder="https://kurumunuz.org"><button type="button" id="hx-refsave">Kaydet</button></div><p id="hx-refres" class="mu" role="status"></p></details>';
    f.innerHTML =
      '<h2 id="hx-h">Ayarlar</h2><div class="hx-set"><div id="hx-nav" role="tablist" aria-label="Ayarlar bölümleri" aria-orientation="vertical"></div><div id="hx-panes">' +
      '<div class="hx-pane" id="hx-p-ai"><section><h3>Yapay zekâ sağlayıcısı</h3><div class="hx-row" role="radiogroup" aria-label="Sağlayıcı">' +
      '<label class="hx-radio"><input type="radio" name="hx-prov" value="openai"> OpenAI</label>' +
      '<label class="hx-radio"><input type="radio" name="hx-prov" value="gemini"> Google Gemini</label></div>' +
      '<p class="mu">Kurumunuzun kendi sağlayıcı hesabı kullanılır; kullanım ücreti doğrudan sağlayıcıya ödenir.</p></section>' +
      '<section><h3>API anahtarı</h3><div class="hx-row"><input type="password" id="hx-key" autocomplete="off" spellcheck="false" aria-label="API anahtarı" placeholder="Anahtarı buraya yapıştırın">' +
      '<button type="button" id="hx-keysave" class="m">Kaydet</button><button type="button" id="hx-keyclear">Sil</button></div>' +
      '<p id="hx-keystate" role="status"></p><p><a href="#" id="hx-keylink">Anahtarı nereden alırım?</a></p></section>' +
      '<section><h3>Bağlantı</h3><div class="hx-row"><button type="button" id="hx-test">Bağlantıyı dene</button></div><p id="hx-testres" class="mu" role="status"></p></section>' +
      '<details id="hx-adv"><summary>Gelişmiş: model adları</summary>' +
      '<p class="mu">Bunları değiştirmeniz gerekmez. Yazılı model anahtarınızda açık değilse, günlük hakkı dolduysa ya da yanıt vermiyorsa program çalışan başka bir modeli kendisi seçer.</p><p id="hx-mnow" class="mu"></p>' +
      '<div class="hx-grid"><label>Güçlü model (paket hazırlama, denetim)<input type="text" id="hx-m-complex" spellcheck="false"></label>' +
      '<label>Standart model (öneri, düzeltme, soru-cevap)<input type="text" id="hx-m-default" spellcheck="false"></label>' +
      '<label>Hızlı model (kısa işler)<input type="text" id="hx-m-quick" spellcheck="false"></label>' +
      '<label>Ses tanıma modeli (mikrofonla soru)<input type="text" id="hx-m-stt" spellcheck="false"></label></div>' +
      '<div class="hx-row"><button type="button" id="hx-msave">Model adlarını kaydet</button><button type="button" id="hx-mreset">Varsayılana dön</button></div><p id="hx-mres" class="mu" role="status"></p></details></div>' +
      '<div class="hx-pane" id="hx-p-video"><section id="hx-yt"><h3>Ücretsiz video araması (YouTube)</h3>' +
      '<p class="mu">Ücretsiz Google (Gemini) anahtarında web araması kapalıdır. Buraya ücretsiz bir YouTube Data API anahtarı girerseniz uygulama videoyu doğrudan YouTube’da arar (günde 100 arama, kart gerekmez).</p>' +
      '<div class="hx-row"><input type="password" id="hx-ykey" autocomplete="off" spellcheck="false" aria-label="YouTube Data API anahtarı" placeholder="YouTube anahtarını buraya yapıştırın"><button type="button" id="hx-ysave">Kaydet ve dene</button><button type="button" id="hx-yclear">Sil</button></div>' +
      '<p id="hx-ystate" class="mu" role="status"></p><p><a href="#" id="hx-ylink1">1. YouTube Data API’yi etkinleştir</a> · <a href="#" id="hx-ylink2">2. Anahtar oluştur</a></p></section>' + REF + '</div>' +
      '<div class="hx-pane" id="hx-p-ses"><section id="hx-vsec"><h3>Doğal ses (isteğe bağlı)</h3>' +
      '<p class="mu">Cihazın kendi sesi robot gibi duyulabilir. Daha doğal bir anlatım için iki seçenek var; seminer onay ekranındaki “Ses” listesinden “Doğal ses”i seçince devreye girer.</p>' +
      '<div role="radiogroup" aria-label="Ses kaynağı"><label class="hx-radio"><input type="radio" name="hx-veng" value="local"> <span><b>Bu bilgisayarda çalışan ses</b>: ücretsiz, sınırsız, internetsiz. Bir kez indirilir.</span></label>' +
      '<label class="hx-radio"><input type="radio" name="hx-veng" value="gemini"> <span><b>Google bulut sesi</b>: Gemini anahtarı gerekir, metin Google’a gönderilir. Ücretsiz anahtarda günlük sınır vardır.</span></label></div>' +
      '<div id="hx-lbox"><div class="hx-row"><button type="button" id="hx-linst" class="m">Ücretsiz sesi indir</button><button type="button" id="hx-lcancel">İndirmeyi durdur</button><button type="button" id="hx-lrem">İndirilen sesi sil</button></div>' +
      '<progress id="hx-lbar" class="hx-pb" max="1" value="0" aria-label="İndirme ilerlemesi"></progress><p id="hx-lstate" class="mu" role="status"></p>' +
      '<p class="mu">Model: Supertonic 3 (Supertone Inc.), OpenRAIL-M lisansı. Zararlı ve yanıltıcı kullanım yasaktır. <a href="#" id="hx-llic">Lisans</a></p>' +
      '<div class="hx-row" id="hx-lvrow"><label for="hx-lvoice">Ses</label><select id="hx-lvoice"></select><button type="button" id="hx-ltry">Sesi dene</button></div></div>' +
      '<div id="hx-gbox">' +
      '<div class="hx-row"><label for="hx-voice">Ses</label><select id="hx-voice"></select><button type="button" id="hx-vtry">Sesi dene</button></div>' +
      '<div class="hx-row" id="hx-vkeybox"><input type="password" id="hx-vkey" autocomplete="off" spellcheck="false" aria-label="Google (Gemini) API anahtarı" placeholder="Google (Gemini) anahtarı"><button type="button" id="hx-vkeysave">Kaydet</button></div>' +
      '<p id="hx-vstate" class="mu" role="status"></p>' +
      '<details id="hx-vadv"><summary>Gelişmiş: konuşma modeli</summary><div class="hx-grid"><label>Konuşma modeli adı<input type="text" id="hx-m-tts" spellcheck="false"></label></div>' +
      '<div class="hx-row"><button type="button" id="hx-vmsave">Kaydet</button><button type="button" id="hx-vmreset">Varsayılana dön</button></div></details></div><p id="hx-ltres" class="mu" role="status"></p></section><section id="hx-extra"></section></div>' +
      '<div class="hx-pane" id="hx-p-hak"><section><h3>Gizlilik</h3><p class="mu">Seminer kayıtları, raporlar ve fotoğraflar yalnızca bu bilgisayarda tutulur. Seminer sonundaki sorular aşağıda seçtiğiniz yolla cevaplanır. Yeni bir konu hazırlarken konunun metni seçtiğiniz yapay zekâ sağlayıcısına gönderilir; orada bir süre saklanır, geri alınamaz. API anahtarı bu bilgisayarda şifreli saklanır ve ekrana geri getirilmez.</p>' +
      '</section><section><h3>Seminer sonundaki sorular</h3><label class="hx-radio"><input type="checkbox" id="hx-sai1"> Soruları yapay zekâ cevaplasın</label><p class="mu"><b>Açıkken</b> salondan gelen soru sesle ya da yazarak sorulur, cevabı yapay zekâ verir; konu dışındaki sorular geri çevrilir, internet gerekir. Soru yapay zekâ sağlayıcısına gönderilir, orada bir süre saklanır ve geri alınamaz; ad, okul, telefon gibi bilgiler söylemeyin. <b>Kapatırsanız</b> sorular onay ekranında okuyup işaretlediğiniz hazır listeden cevaplanır; internet gerekmez, hiçbir şey dışarı çıkmaz. Google’ın şartları, Gemini’nin 18 yaşından küçüklere yönelik uygulamalarda kullanılmasına izin vermez; salonda 18 yaşından küçükler varsa kapatın.</p><p id="hx-saist" class="mu" role="status"></p></section>' +
      '<section id="hx-mikb"><h3>Mikrofonla soru</h3><label class="hx-radio"><input type="checkbox" id="hx-mik"> Sorular mikrofonla da sorulabilsin</label><p class="mu"><b>Açıkken</b> yalnızca Mikrofon düğmesine basılınca kayıt alınır; soranın ses kaydı yazıya çevrilmek için yapay zekâ sağlayıcısına gider, orada bir süre saklanır ve geri alınamaz. <b>Kapatırsanız</b> ses kaydı alınmaz, hiçbir yere gönderilmez; sorular yazılır. Ücretsiz anahtarda sağlayıcı bu kaydı kendi ürünlerini geliştirmek için de kullanabilir.</p><p id="hx-mikst" class="mu" role="status"></p></section>' +
      '<section><h3>Sürüm ve kayıt klasörü</h3><p class="mu hx-info" id="hx-info"></p></section></div></div></div>' +
      '<div class="hx-row hx-foot"><button value="close" class="m" id="hx-close">Kapat</button></div>';
    dlg.appendChild(f); document.body.appendChild(dlg);
    info = $('hx-info');
    f.querySelectorAll('input[name=hx-prov]').forEach(function (r) {
      r.onchange = async function () { if (!r.checked) return; try { S = await call('settingsSet', [{ provider: r.value }]); } catch (e) { $('hx-testres').textContent = e.message; } paintAll(); window.dispatchEvent(new Event('hx-settings-changed')); };
    });
    $('hx-sai1').onchange = async function () {
      var c = this, o = $('hx-saist'); HX.soruAI = HX.mik = false;  // kaydedilene kadar kapalı sayılır
      try { S = await call('settingsSet', [{ soruAI: c.checked }]); soruAyar(); o.className = 'hx-ok'; o.textContent = HX.soruAI ? 'Açıldı. Seminer sonunda soruları yapay zekâ cevaplar.' : 'Kapatıldı. Sorular hazır listeden cevaplanır, hiçbir yere gönderilmez. Konunun onay ekranında hazır soruları okuyup işaretleyin.'; }
      catch (e) { c.checked = false; o.className = 'hx-bad'; o.textContent = e.message || 'Kaydedilemedi.'; }
      $('hx-mikb').hidden = !HX.soruAI; $('hx-mik').checked = !!S && S.settings.mikrofon === true; if (HX.soruMod) HX.soruMod();
    };
    $('hx-mik').onchange = async function () {
      var c = this, o = $('hx-mikst'); HX.mik = false;  // kaydedilene kadar kapalı sayılır
      try { S = await call('settingsSet', [{ mikrofon: c.checked }]); soruAyar(); o.className = 'hx-ok'; o.textContent = HX.mik ? 'Açıldı. Soru ekranında Mikrofon düğmesi görünür.' : 'Kapatıldı. Ses kaydı alınmaz, gönderilmez.'; }
      catch (e) { c.checked = false; o.className = 'hx-bad'; o.textContent = e.message || 'Kaydedilemedi.'; }
    };
    $('hx-keysave').onclick = saveKey; $('hx-keyclear').onclick = clearKey;
    $('hx-key').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); saveKey(); } };
    $('hx-keylink').onclick = function (e) { e.preventDefault(); var u = S && S.providers[S.settings.provider].keyUrl; if (u && window.host.openExternal) window.host.openExternal(u); };
    $('hx-test').onclick = testConn; $('hx-msave').onclick = saveModels; $('hx-mreset').onclick = resetModels;
    $('hx-voice').onchange = saveVoice; $('hx-vtry').onclick = tryVoice; $('hx-vkeysave').onclick = saveVoiceKey;
    $('hx-vkey').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); saveVoiceKey(); } };
    $('hx-vmsave').onclick = function () { saveVoiceModel(false); }; $('hx-vmreset').onclick = function () { saveVoiceModel(true); };
    $('hx-refsave').onclick = saveReferer;
    f.querySelectorAll('input[name=hx-veng]').forEach(function (r) { r.onchange = function () { if (r.checked) setVoice({ engine: r.value }); }; });
    $('hx-lvoice').onchange = function () { setVoice({ local: $('hx-lvoice').value }); };
    $('hx-ltry').onclick = tryVoice;
    $('hx-linst').onclick = async function () { try { L = await call('localTtsInstall'); } catch (e) { $('hx-lstate').textContent = e.message || 'İndirilemedi.'; } paintLocal(true); poll(); };
    $('hx-lcancel').onclick = async function () { try { L = await call('localTtsCancel'); } catch (e) { /* durum yenilenir */ } };
    $('hx-lrem').onclick = async function () {
      var b = $('hx-lrem');
      if (b.dataset.arm !== '1') { b.dataset.arm = '1'; b.textContent = 'Emin misiniz? Sil'; setTimeout(function () { b.dataset.arm = ''; b.textContent = 'İndirilen sesi sil'; }, 4000); return; }
      b.dataset.arm = ''; b.textContent = 'İndirilen sesi sil';
      try { L = await call('localTtsRemove'); S = await call('settingsGet'); } catch (e) { $('hx-lstate').textContent = e.message || 'Silinemedi.'; }
      paintLocal(true); window.dispatchEvent(new Event('hx-settings-changed'));
    };
    $('hx-llic').onclick = function (e) { e.preventDefault(); if (L && window.host.openExternal) window.host.openExternal(L.licenseUrl); };
    $('hx-ysave').onclick = saveYt; $('hx-ykey').onkeydown = function (e) { if (e.key === 'Enter') { e.preventDefault(); saveYt(); } };
    $('hx-yclear').onclick = async function () { try { S = await call('keyClear', ['youtube']); paintYt(); } catch (e) { ysay('hx-bad', e.message || 'Silinemedi.'); } };
    [['hx-ylink1', 'https://console.cloud.google.com/apis/library/youtube.googleapis.com'], ['hx-ylink2', 'https://console.cloud.google.com/apis/credentials']].forEach(function (x) { $(x[0]).onclick = function (e) { e.preventDefault(); if (window.host.openExternal) window.host.openExternal(x[1]); }; });
    dlg.addEventListener('close', function () { if (testing && HX.tts) HX.tts.stop(); testing = false; leave(); });
    // Sol menü: programın kendi bölümleri ve diğer betiklerin eklediği bölümler (Salon modu, Renkler ve logo, Sistem kontrolü)
    PANES = [{ id: 'hx-nav-ai', title: 'Yapay zekâ', box: $('hx-p-ai'), icon: '<path d="M12 3.5 13.900 9 19.500 11l-5.600 2L12 18.500 10.100 13 4.500 11l5.600-2Z"/><path d="M18.500 16.500v4M16.500 18.500h4"/>' },
      { id: 'hx-nav-ses', title: 'Ses', box: $('hx-p-ses'), icon: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500Z"/><path d="M15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a8 8 0 0 1 0 11"/>' },
      { id: 'hx-nav-video', title: 'Video', box: $('hx-p-video'), icon: '<rect x="3" y="5.500" width="18" height="13" rx="2.500"/><path d="m10.300 9.300 4.700 2.700-4.700 2.700Z"/>' }]
      .concat(HX.quick || [], [{ id: 'hx-nav-hak', title: 'Gizlilik ve sürüm', box: $('hx-p-hak'), icon: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 7.800v.1"/>' }]);
    PANES.forEach(function (q) {
      var b = el('button', { type: 'button', id: q.id, role: 'tab', 'aria-selected': 'false' }); b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">' + q.icon + '</g></svg>'; b.appendChild(el('span', null, q.title));
      b.onclick = function () { select(q); }; q.btn = b; $('hx-nav').appendChild(b); if (q.box) q.box.hidden = true;
    });
    $('hx-nav').onkeydown = function (e) { var d = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!d) return; e.preventDefault(); var i = PANES.indexOf(NOW) + d; if (PANES[i]) { select(PANES[i]); PANES[i].btn.focus(); } };
    if (HX.extraSettings) HX.extraSettings($('hx-extra'), { call: call, get: function () { return S; }, reload: load });
  }

  function paintKey() {
    var p = S.settings.provider, has = S.hasKey[p], o = $('hx-keystate');
    o.className = has ? 'hx-ok' : 'mu';
    o.textContent = has ? ('Anahtar kayıtlı' + (S.encrypted ? ' (bu bilgisayarda şifreli saklanıyor).' : '. Uyarı: bu bilgisayarda şifreleme kullanılamadığı için anahtar şifrelenmeden saklanıyor.')) : 'Henüz anahtar girilmemiş.';
    $('hx-keyclear').disabled = !has;
  }
  function paintModels() {
    var p = S.settings.provider, m = Object.assign({}, S.providers[p].models, (S.settings.models && S.settings.models[p]) || {});
    ['complex', 'default', 'quick'].forEach(function (t) { $('hx-m-' + t).value = m[t] || ''; });
    paintNow();
    $('hx-m-stt').value = (S.settings.stt && S.settings.stt[p]) || S.providers[p].stt || '';
  }
  function paintVoice() {
    var t = (S.providers.gemini && S.providers.gemini.tts) || {}, sel = $('hx-voice'), has = !!S.hasKey.gemini, o = $('hx-vstate');
    if (!sel.options.length) (t.voices || []).forEach(function (v) { sel.appendChild(el('option', { value: v }, v)); });
    sel.value = (S.settings.voice && S.settings.voice.name) || t.defaultVoice || '';
    $('hx-vkeybox').hidden = has; $('hx-vkey').value = '';
    o.className = has ? 'hx-ok' : 'mu';
    o.textContent = has ? ((S.settings.provider === 'gemini' ? 'Metin yapay zekâsıyla aynı Google anahtarı kullanılıyor.' : 'Google anahtarı kayıtlı; yalnızca konuşma için kullanılır.') + ' Kullanmak için seminer onay ekranındaki “Ses” listesinden “Doğal ses”i seçin.') : 'Bulut sesi için Google (Gemini) anahtarı gerekir. Anahtar yoksa cihaz sesi kullanılır.';
    $('hx-m-tts').value = (S.settings.tts && S.settings.tts.gemini) || t.model || '';
    $('hx-referer').value = S.settings.referer || ''; $('hx-refres').textContent = '';
  }
  function paintAll() {
    if (!S) return;
    dlg.querySelectorAll('input[name=hx-prov]').forEach(function (r) { r.checked = r.value === S.settings.provider; });
    paintKey(); paintModels(); paintVoice(); paintLocal(); paintYt(); paintTop();
    $('hx-testres').textContent = ''; $('hx-mres').textContent = ''; $('hx-mik').checked = S.settings.mikrofon === true; $('hx-mikst').textContent = ''; $('hx-sai1').checked = HX.soruAI === true; $('hx-saist').textContent = ''; $('hx-mikb').hidden = !HX.soruAI;
  }
  var testing = false;
  function vsay(cls, text) { var o = $(S && S.settings.voice.engine === 'local' ? 'hx-ltres' : 'hx-vstate'); o.className = cls; o.textContent = text; }
  async function saveVoice() {
    try { S = await call('settingsSet', [{ voice: { name: $('hx-voice').value } }]); vsay('hx-ok', 'Ses kaydedildi: ' + S.settings.voice.name + '. “Sesi dene” ile dinleyebilirsiniz.'); window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { vsay('hx-bad', e.message || 'Ses kaydedilemedi.'); }
  }
  async function tryVoice() {
    var b = $(S.settings.voice.engine === 'local' ? 'hx-ltry' : 'hx-vtry'), t = HX.makeTts && HX.makeTts();
    if (!t) { vsay('hx-bad', 'Doğal ses bu ortamda kullanılamıyor.'); return; }
    if (t.active()) { vsay('mu', 'Şu anda bir okuma sürüyor. Bitince ya da durdurunca deneyin.'); return; }
    b.disabled = true; testing = true; vsay('mu', 'Ses hazırlanıyor…');
    try { await t.speak([{ text: 'Merhaba! Bugünkü seminerimize hoş geldiniz. Birlikte ilginç bir hikâyeyi dinleyeceğiz.' }], { rate: 1 }); vsay('hx-ok', 'Ses çalındı.'); }
    catch (e) { if (e && e.code === 'stopped') vsay('mu', ''); else vsay('hx-bad', (e && e.message) || 'Ses çalınamadı.'); }
    testing = false; b.disabled = false;
  }
  async function saveVoiceKey() {
    var v = $('hx-vkey').value.trim();
    if (v.length < 8) { vsay('hx-bad', 'Anahtar çok kısa görünüyor; tamamını yapıştırın.'); return; }
    try { S = await call('keySet', ['gemini', v]); $('hx-vkey').value = ''; paintAll(); window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { vsay('hx-bad', e.message || 'Anahtar kaydedilemedi.'); }
  }
  async function saveVoiceModel(reset) {
    var name = reset ? ((S.providers.gemini.tts || {}).model || '') : $('hx-m-tts').value.trim();
    try { S = await call('settingsSet', [{ tts: { gemini: name } }]); paintVoice(); vsay('hx-ok', reset ? 'Varsayılan konuşma modeli yüklendi.' : 'Konuşma modeli kaydedildi.'); window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { vsay('hx-bad', e.message || 'Kaydedilemedi.'); }
  }
  // ---------- bilgisayarda çalışan ses ----------
  var L = null, polling = false;
  async function setVoice(v) {
    try { S = await call('settingsSet', [{ voice: v }]); $('hx-ltres').textContent = ''; paintLocal(true); window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { vsay('hx-bad', e.message || 'Ses kaydedilemedi.'); }
  }
  async function paintLocal(have) {
    if (!have || !L) { try { L = await call('localTtsStatus'); } catch (e) { return; } if (L.running) poll(); }
    var eng = S.settings.voice.engine, sel = $('hx-lvoice'), o = $('hx-lstate'), mb = function (n) { return Math.round(n / 1048576); };
    dlg.querySelectorAll('input[name=hx-veng]').forEach(function (r) { r.checked = r.value === eng; });
    if (!sel.options.length) L.voices.forEach(function (v) { sel.appendChild(el('option', { value: v }, (v[0] === 'F' ? 'Kadın ' : 'Erkek ') + v[1])); });
    sel.value = S.settings.voice.local;
    $('hx-lbox').hidden = eng !== 'local'; $('hx-gbox').hidden = eng === 'local';
    $('hx-linst').hidden = L.installed || L.running; $('hx-lcancel').hidden = !L.running; $('hx-lrem').hidden = !L.installed; $('hx-lvrow').hidden = !L.installed;
    $('hx-lbar').hidden = !L.running; $('hx-lbar').max = L.total || 1; $('hx-lbar').value = L.total ? Math.min(L.got, L.total) : 0;
    o.className = L.error ? 'hx-bad' : (L.installed ? 'hx-ok' : 'mu');
    o.textContent = L.running ? 'İndiriliyor: ' + mb(L.got) + (L.total ? ' / ' + mb(L.total) : '') + ' MB. Pencereyi kapatabilirsiniz; program açık kalmalı.' : L.installed ? 'Ses bu bilgisayarda hazır; internet gerekmez.' : (L.error || 'Henüz indirilmedi (yaklaşık 400 MB).');
  }
  async function poll() {
    if (polling) return; polling = true;
    try { do { await new Promise(function (r) { setTimeout(r, 700); }); L = await call('localTtsStatus'); if (S) await paintLocal(true); } while (L.running); if (L.installed) window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { /* sonraki açılışta yeniden okunur */ }
    polling = false;
  }
  function ysay(cls, text) { var o = $('hx-ystate'); o.className = cls; o.textContent = text; }
  function paintYt() { var has = !!S.hasKey.youtube; $('hx-ykey').value = ''; $('hx-yclear').disabled = !has; ysay(has ? 'hx-ok' : 'mu', has ? 'YouTube anahtarı kayıtlı; video araması ücretsiz yapılır.' : 'Henüz anahtar girilmemiş.'); }
  async function saveYt() {
    var v = $('hx-ykey').value.trim(), b = $('hx-ysave');
    if (v.length < 8) { ysay('hx-bad', 'Anahtar çok kısa görünüyor; tamamını yapıştırın.'); return; }
    b.disabled = true;
    try { S = await call('keySet', ['youtube', v]); paintYt(); ysay('mu', 'Deneniyor…'); var l = await call('videoSearch', ['Anadolu Selçuklu tarihi']); ysay('hx-ok', 'YouTube araması çalışıyor (' + l.length + ' aday bulundu). Anahtar kayıtlı.'); }
    catch (e) { ysay('hx-bad', e.message || 'Denenemedi.'); }
    b.disabled = false;
  }
  async function saveReferer() {
    var o = $('hx-refres');
    try { S = await call('settingsSet', [{ referer: $('hx-referer').value.trim() }]); o.className = 'hx-ok'; o.textContent = S.settings.referer ? 'Kaydedildi: ' + S.settings.referer : 'Kaydedildi (boş: varsayılan davranış).'; }
    catch (e) { o.className = 'hx-bad'; o.textContent = e.message || 'Kaydedilemedi.'; }
  }

  async function saveKey() {
    var inp = $('hx-key'), v = inp.value.trim(), o = $('hx-keystate');
    if (v.length < 8) { o.className = 'hx-bad'; o.textContent = 'Anahtar çok kısa görünüyor; tamamını yapıştırın.'; return; }
    try { S = await call('keySet', [S.settings.provider, v]); inp.value = ''; paintAll(); window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { o.className = 'hx-bad'; o.textContent = e.message || 'Anahtar kaydedilemedi.'; }
  }
  async function clearKey() {
    try { S = await call('keyClear', [S.settings.provider]); paintAll(); window.dispatchEvent(new Event('hx-settings-changed')); }
    catch (e) { $('hx-keystate').textContent = e.message || 'Anahtar silinemedi.'; }
  }
  async function testConn() {
    var b = $('hx-test'), o = $('hx-testres'); b.disabled = true; o.className = 'mu'; o.textContent = 'Deneniyor…';
    try {
      var r = await call('aiTest', []);
      o.className = r.ok ? 'hx-ok' : 'hx-bad';
      o.textContent = r.message || (r.ok ? 'Bağlantı çalışıyor.' : 'Bağlantı kurulamadı.');
      if (r.ok && r.models && r.models.length) o.textContent += ' (' + r.models.length + ' model listelendi.)';
    } catch (e) { o.className = 'hx-bad'; o.textContent = e.message || 'Deneme başarısız.'; }
    b.disabled = false;
  }
  // Şu anda gerçekte kullanılan modeller (yazılandan farklıysa)
  async function paintNow() {
    var o = $('hx-mnow'), N = { complex: 'güçlü', 'default': 'standart', quick: 'hızlı' }; if (!o) return;
    try { var m = await call('modelState', []), d = Object.keys(N).filter(function (t) { return m[t] && m[t].use !== m[t].want; }); o.textContent = d.length ? 'Şu anda programın seçtiği: ' + d.map(function (t) { return N[t] + ' iş için ' + m[t].use; }).join(', ') + '.' : ''; } catch (e) { o.textContent = ''; }
  }
  async function saveModels() {
    var p = S.settings.provider, o = $('hx-mres'), models = {}, stt = {};
    models[p] = { complex: $('hx-m-complex').value.trim(), default: $('hx-m-default').value.trim(), quick: $('hx-m-quick').value.trim() };
    stt[p] = $('hx-m-stt').value.trim();
    try { S = await call('settingsSet', [{ models: models, stt: stt }]); paintModels(); o.className = 'hx-ok'; o.textContent = 'Kaydedildi.'; }
    catch (e) { o.className = 'hx-bad'; o.textContent = e.message || 'Kaydedilemedi.'; }
  }
  async function resetModels() {
    var p = S.settings.provider, d = S.providers[p], models = {}, stt = {};
    models[p] = Object.assign({}, d.models); stt[p] = d.stt;
    try { S = await call('settingsSet', [{ models: models, stt: stt }]); paintModels(); $('hx-mres').className = 'hx-ok'; $('hx-mres').textContent = 'Varsayılan adlar yüklendi.'; }
    catch (e) { $('hx-mres').className = 'hx-bad'; $('hx-mres').textContent = e.message || 'Yüklenemedi.'; }
  }

  async function openDlg(pane) {
    if (!dlg) build();
    try { await load(); } catch (e) { /* eski değerle aç */ }
    if (!S) return;
    paintAll();
    try { var a = await call('appInfo'); info.textContent = 'Sürüm ' + (a.version || '?') + ' · Kayıt klasörü: ' + (a.dataDir || '?'); } catch (e) { info.textContent = ''; }
    if (!dlg.open) { if (dlg.showModal) dlg.showModal(); else dlg.setAttribute('open', ''); }
    var want = typeof pane === 'string' ? pane : S.hasKey[S.settings.provider] ? last : 'hx-nav-ai'; select(PANES.filter(function (q) { return q.id === want; })[0] || PANES[0]);
    var k = $('hx-key'); if (k && !S.hasKey[S.settings.provider]) k.focus();
  }
  HX.openSettings = openDlg;

  // ---------- başlangıç ----------
  // Diğer betikler (host-diag.js) ayarlar penceresine bölüm ekler; hepsi yüklendikten sonra başlanır.
  function init() {
    refresh().then(function () {
      var first = false;
      try { first = !localStorage.getItem('hx:seen'); if (first) localStorage.setItem('hx:seen', '1'); } catch (e) { first = false; }
      if (first && S && !S.hasKey[S.settings.provider]) (HX.acilisBitti || Promise.resolve()).then(function () { openDlg(); });
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  window.addEventListener('hx-settings-changed', refresh);
})();
