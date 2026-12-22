/* Bağımsız masaüstü sürümünün köprüsü.
   Sayfanın beklediği window.claude arayüzünü (sample, db, tts) uygulamanın kendi yapay zekâ ve kayıt katmanına bağlar,
   ses tanımayı (SpeechRecognition) mikrofon kaydı + sağlayıcıya çevirtme ile yapar.
   Ana süreçle yalnızca window.host (preload) üzerinden konuşur; API anahtarı bu tarafa hiç gelmez. */
(function () {
  'use strict';
  var host = window.host;
  if (!host || typeof host.rpc !== 'function') return;

  // ---------- ortak çağrı ----------
  function toErr(e) { e = e || {}; return { code: e.code || 'error', message: e.message || 'Beklenmeyen hata', status: e.status, detail: e.detail }; }
  async function call(name, args) {
    var env;
    try { env = await host.rpc(name, args || []); } catch (e) { throw { code: 'ipc', message: 'Uygulama içi iletişim kurulamadı.' }; }
    if (!env || !env.ok) throw toErr(env && env.error);
    return env.value;
  }
  var HX = window.__hx = window.__hx || {};
  HX.call = call;
  var AI_ERR = { no_key: 1, auth: 1, quota: 1, model_not_found: 1 };
  function aiError(e) {
    try { window.dispatchEvent(new CustomEvent('hx-ai-error', { detail: { code: e.code, message: e.message, blocking: !!AI_ERR[e.code] } })); } catch (x) { /* yok say */ }
  }
  HX.aiError = aiError;

  // ---------- sample: yapay zekâ ----------
  var seq = 0;
  async function runAI(input, opts, json) {
    opts = opts || {};
    var sig = opts.signal;
    if (sig && sig.aborted) throw { code: 'cancelled', message: 'Durduruldu.' };
    var id = 'r' + Date.now().toString(36) + '-' + (++seq);
    var onAbort = function () { call('aiCancel', [id]).catch(function () {}); };
    if (sig) sig.addEventListener('abort', onAbort, { once: true });
    try {
      return await call('aiRun', [{ id: id, input: input, opts: { tier: opts.modelTier, webSearch: !!opts.webSearch, json: !!json } }]);
    } catch (e) {
      if (e && e.code !== 'cancelled') aiError(e);
      throw e;
    } finally {
      if (sig) sig.removeEventListener('abort', onAbort);
    }
  }
  var smp = async function (input, opts) { var r = await runAI(input, opts, false); return { text: r.text, truncated: !!r.truncated, sources: r.sources || [] }; };
  smp.json = async function (input, opts) { var r = await runAI(input, opts, true); return r.value; };
  smp.limits = async function () { return { webSearch: true, images: false }; };

  // ---------- db: yerel kayıt ----------
  var subs = new Set();
  function clean(d) { return JSON.parse(JSON.stringify(d)); }
  function docRef(path) {
    var id = path.split('/').pop();
    return {
      id: id, path: path,
      get: async function () { var r = await call('dbGet', [path]); return { id: id, exists: !!r.exists, data: function () { return r.exists ? r.data : undefined; }, metadata: { fromCache: false } }; },
      set: async function (d) { await call('dbSet', [path, clean(d)]); },
      update: async function (d) { await call('dbUpdate', [path, clean(d)]); }
    };
  }
  function qsnap(rows) {
    var docs = rows.map(function (r) { return { id: r.id, exists: true, data: function () { return r.data; }, metadata: { fromCache: false } }; });
    return { docs: docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false } };
  }
  function collection(name) {
    return {
      doc: function (id) { return docRef(name + '/' + id); },
      onSnapshot: function (next, err) {
        var s = { coll: name, dead: false, busy: false, again: false, t: 0 };
        var load = async function () {
          if (s.dead) return;
          if (s.busy) { s.again = true; return; }
          s.busy = true;
          try { var rows = await call('dbList', [name]); if (!s.dead) next(qsnap(rows)); }
          catch (e) { if (!s.dead && typeof err === 'function') err(e); }
          s.busy = false;
          if (s.again) { s.again = false; load(); }
        };
        s.fire = function () { clearTimeout(s.t); s.t = setTimeout(load, 25); };
        subs.add(s); load();
        return function () { s.dead = true; clearTimeout(s.t); subs.delete(s); };
      }
    };
  }
  var DB = { doc: docRef, collection: collection };
  if (typeof host.onDbChange === 'function') host.onDbChange(function (coll) { subs.forEach(function (s) { if (s.coll === coll) s.fire(); }); try { window.dispatchEvent(new CustomEvent('hx-db', { detail: coll })); } catch (e) { /* yok say */ } });

  // ---------- video adaylarını denetle ----------
  HX.vv = async function (a) {
    var items = (Array.isArray(a) ? a : []).filter(function (x) { return x && x.url; }).slice(0, 8);
    if (!items.length) return Array.isArray(a) ? a : [];
    var o = document.getElementById('vres'); if (o) o.textContent = 'Bulunan videolar denetleniyor…';
    var res;
    try { res = await call('videoCheck', [items.map(function (x) { return x.url; })]); } catch (e) { return items; }
    var good = [], unknown = [];
    items.forEach(function (x, i) {
      var r = res[i]; if (!r || r.ok === false) return;
      if (r.ok === true) good.push(Object.assign({}, x, { url: r.url, title: r.title || x.title, channel: r.author || x.channel }));
      else unknown.push(x);
    });
    return good.concat(unknown);
  };

  // ---------- soru-cevap: seminer metni + internet bilgisi (çekirdek harmanlar) ----------
  HX.qa = async function (prompt, question, topic, heads) {
    try { return await call('qaAsk', [{ id: 'qa' + Date.now().toString(36), prompt: prompt, question: question, topic: topic, heads: heads }]); }
    catch (e) { if (e && e.code !== 'cancelled') aiError(e); throw e; }
  };

  // ---------- video araması ----------
  // YouTube anahtarı kayıtlıysa ücretsiz YouTube araması, yoksa yapay zekânın web araması (orig) kullanılır.
  HX.vs = async function (topic, orig) {
    var s = await call('settingsGet');
    if (!s.hasKey || !s.hasKey.youtube) return orig();
    return call('videoSearch', [topic]);
  };

  // ---------- tts (bulut sesi) ----------
  // Sayfanın beklediği arayüz: speak(satırlar,{rate}) okunduğunda çözülen söz, stop(), active(), setRate().
  // Metin cümlelere bölünür; parçalar çekirdekten (ttsSpeak) WAV olarak alınır, çalarken sıradaki parça önceden getirilir.
  // Durdurma ya da yeni okuma {code:'stopped',reason} ile reddedilir; başka bir hata sayfayı cihaz sesine döndürür.
  var TTS_MAX = 450, TTS_FIRST = 240, TTS_KEEP = 12;
  HX.ttsStats = { fetched: 0, played: 0, cached: 0, disk: 0 };
  function ttsGroups(text, max) {
    var s = String(text == null ? '' : text).replace(/\s+/g, ' ').trim();
    if (!s) return [];
    var parts = s.match(/[^.!?…]+(?:[.!?…]+["'”’)\]]*|$)/g) || [s], out = [], cur = '';
    parts.forEach(function (p) {
      p = p.trim();
      while (p.length > max) {
        var cut = p.lastIndexOf(', ', max); if (cut < max * 0.4) cut = p.lastIndexOf(' ', max); if (cut < 1) cut = max;
        if (cur) { out.push(cur); cur = ''; }
        out.push(p.slice(0, cut + 1).trim()); p = p.slice(cut + 1).trim();
      }
      if (!p) return;
      if (cur && cur.length + 1 + p.length > max) { out.push(cur); cur = p; } else cur = cur ? cur + ' ' + p : p;
    });
    if (cur) out.push(cur);
    return out;
  }
  // Quiz cevabından sonra okunan “Doğru! ” / “Yanlış cevap. ” / “Süre doldu. ” kısa tepkisi ayrı parça olur:
  // açıklama metni üç durumda da aynı parçalardan oluşur, böylece önbellekte bir kez saklanır.
  var VERDICT = /^(Doğru!|Yanlış cevap\.|Süre doldu\.)\s+(?=\S)/;
  function planLines(lines) {
    var texts = [], first = true;
    (Array.isArray(lines) ? lines : [lines]).forEach(function (l) {
      var t = typeof l === 'string' ? l : (l && l.text);
      t = String(t == null ? '' : t);
      var m = VERDICT.exec(t.trim());
      if (m) { texts.push(m[1]); t = t.trim().slice(m[0].length); }
      var g = ttsGroups(t, TTS_MAX);
      if (first && g.length) { if (g[0].length > TTS_FIRST + 40) g.splice.apply(g, [0, 1].concat(ttsGroups(g[0], TTS_FIRST))); first = false; }  // ilk parça kısa olsun: ses çabuk başlar
      g.forEach(function (x) { texts.push(x); });
    });
    return texts;
  }
  // Sayfanın anlatımı parçalara böldüğü işlevin birebir kopyası (chunks): hazırlık aynı parçaları üretsin diye.
  function pageChunks(t, max) {
    var m = String(t).match(/[^.!?…]+[.!?…]+["”’)]*\s*|[^.!?…]+$/g) || [String(t)], out = [], c = '', res = [];
    m.forEach(function (s) { s = s.trim(); if (!s) return; if (c && (c + ' ' + s).length > max) { out.push(c); c = s; } else c = c ? c + ' ' + s : s; });
    if (c) out.push(c);
    out.forEach(function (x) { while (x.length > max + 100) { var j = x.lastIndexOf(' ', max); if (j < 50) j = max; res.push(x.slice(0, j)); x = x.slice(j + 1); } res.push(x); });
    return res;
  }
  // Seminerde sesli okunacak tüm metinler: her slaytın anlatımı; quiz sorularında üç olası sonuç (doğru, yanlış, süre doldu) + açıklama.
  HX.slideUtterances = function (slides) {
    var out = [];
    (Array.isArray(slides) ? slides : []).forEach(function (s) {
      if (!s) return;
      if (typeof s.n === 'string' && s.n.trim()) out.push(s.n);
      if (s.k === 'quiz' && typeof s.e === 'string' && s.e.trim()) ['Doğru! ', 'Yanlış cevap. ', 'Süre doldu. '].forEach(function (v) { out.push(v + s.e); });
    });
    return out;
  };
  // Bu metinler okunurken istenecek benzersiz ses parçaları (sırayla).
  HX.ttsPlan = function (utterances) {
    var seen = {}, out = [];
    (Array.isArray(utterances) ? utterances : []).forEach(function (u) {
      planLines(pageChunks(u, 1500).map(function (x) { return { text: x }; })).forEach(function (t) { if (!seen[t]) { seen[t] = 1; out.push(t); } });
    });
    return out;
  };
  HX.pageChunks = pageChunks;
  var clips = new Map();  // metin → { url }; ses ya da model değişince boşaltılır
  function clipsClear() { clips.forEach(function (c) { try { URL.revokeObjectURL(c.url); } catch (e) { /* yok say */ } }); clips.clear(); }
  window.addEventListener('hx-settings-changed', clipsClear);
  HX.clipsClear = clipsClear;
  // Okuma hızı sayfadaki tercihtir (onay ekranı). Hazırlık ve seminer aynı hızı kullanır.
  HX.rate = function () { try { var r = +(JSON.parse(localStorage.getItem('sem:pref')) || {}).rt; return r >= 0.5 && r <= 2 ? r : 1; } catch (e) { return 1; } };
  async function clipFor(text, rate) {
    var k0 = text + '\u0001' + rate, hit = clips.get(k0);
    if (hit) { clips.delete(k0); clips.set(k0, hit); HX.ttsStats.cached++; return hit; }
    var r = await call('ttsSpeak', [{ text: text, rate: rate }]);
    if (!r || !r.b64) throw { code: 'bad_audio', message: 'Ses verisi alınamadı.' };
    var bin = atob(r.b64), bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    var c = { url: URL.createObjectURL(new Blob([bytes], { type: r.mime || 'audio/wav' })), hiz: r.hiz || 0 };  // hiz: ses zaten bu hızda üretildi, çalarken esnetilmez
    HX.ttsStats.fetched++; if (r.cached) HX.ttsStats.disk++; clips.set(k0, c);
    while (clips.size > TTS_KEEP) { var k = clips.keys().next().value; try { URL.revokeObjectURL(clips.get(k).url); } catch (e) { /* yok say */ } clips.delete(k); }
    return c;
  }
  HX.makeTts = function () {
    if (HX.tts) return HX.tts;
    var cur = null, rate = 1;
    function end(s, err) {
      if (s.done) return; s.done = true; clearTimeout(s.wd);
      if (s.cancel) s.cancel();
      var a = s.audio; s.audio = null; if (a) { a.onended = a.onerror = null; try { a.pause(); } catch (e) { /* yok say */ } }
      if (cur === s) cur = null;
      if (err) s.rej(err); else s.res();
    }
    function playClip(s, clip) {
      return new Promise(function (resolve, reject) {
        var a = new Audio(), over = false; s.audio = a; a.preload = 'auto'; a.src = clip.url; a.playbackRate = clip.hiz ? 1 : rate; s.hiz = clip.hiz;
        if (HX.onAudio) { try { HX.onAudio(a); } catch (e) { /* işlenemezse ses olduğu gibi çalar */ } }  // salon modunda ses güçlendirilir (host-salon.js)
        var fin = function (e) { if (over) return; over = true; clearTimeout(s.wd); s.cancel = null; a.onended = a.onerror = null; if (e) reject(e); else resolve(); };
        s.cancel = function () { fin({ code: 'stopped', reason: 'stopped' }); };
        s.wd = setTimeout(function () { fin({ code: 'playback', message: 'Ses çalınamadı (zaman aşımı).' }); }, 20000);
        a.onloadedmetadata = function () {
          var d = a.duration; if (!isFinite(d) || d <= 0) return;
          clearTimeout(s.wd); s.wd = setTimeout(function () { fin(); }, d / Math.max(0.5, a.playbackRate) * 1000 + 4000);
        };
        a.onended = function () { HX.ttsStats.played++; fin(); };
        a.onerror = function () { fin({ code: 'playback', message: 'Ses çalınamadı.' }); };
        var p = a.play();
        if (p && p.catch) p.catch(function (e) { fin(e && e.name === 'NotAllowedError' ? { code: 'no_gesture', message: 'Sesi başlatmak için sayfaya bir kez tıklayın.' } : { code: 'playback', message: 'Ses çalınamadı.' }); });
      });
    }
    async function run(s, texts) {
      var next = null;
      for (var i = 0; i < texts.length && !s.done; i++) {
        var clip = await (next || clipFor(texts[i], rate)); next = null;
        if (s.done) return;
        if (i + 1 < texts.length) { next = clipFor(texts[i + 1], rate); next.catch(function () { /* sıra gelince yeniden denenir */ }); }
        await playClip(s, clip);
      }
    }
    function speak(lines, opts) {
      opts = opts || {};
      var texts = planLines(lines);
      if (opts.rate) rate = Math.max(0.5, Math.min(2, +opts.rate || 1));
      if (cur) end(cur, { code: 'stopped', reason: 'replaced' });
      if (!texts.length) return Promise.resolve();
      return new Promise(function (res, rej) {
        var s = { res: res, rej: rej, done: false, audio: null, wd: 0, cancel: null };
        cur = s;
        run(s, texts).then(function () { end(s); }, function (e) {
          var err = { code: (e && e.code) || 'error', reason: e && e.reason, message: (e && e.message) || 'Bulut sesi çalışmadı.' };
          if (!s.done && err.code !== 'no_gesture') { try { window.dispatchEvent(new CustomEvent('hx-tts-error', { detail: err })); } catch (x) { /* yok say */ } }
          end(s, err);
        });
      });
    }
    HX.tts = {
      speak: speak,
      active: function () { return !!cur; },
      stop: function () { if (cur) end(cur, { code: 'stopped', reason: 'stopped' }); return Promise.resolve(); },
      setRate: function (r) { rate = Math.max(0.5, Math.min(2, +r || 1)); if (cur && cur.audio && !cur.hiz) cur.audio.playbackRate = rate; return Promise.resolve(); }
    };
    return HX.tts;
  };

  // ---------- window.claude ----------
  window.claude = {
    use: async function (name) {
      if (name === 'sample') return smp;
      if (name === 'db') return DB;
      if (name === 'tts') return HX.makeTts();
      return null;
    }
  };
})();
