/* Ses tanıma: Electron’da tarayıcının yerleşik SpeechRecognition’ı çalışmaz (Google anahtarı yok).
   Bu dosya aynı arayüzü sunar: mikrofonu kaydeder, konuşma bitince (ya da kullanıcı durdurunca) kaydı
   16 kHz WAV’a çevirir ve seçili yapay zekâ sağlayıcısına yazıya çevirtir.
   Mikrofonla soru varsayılan olarak kapalıdır: HX.mik açılmadıkça sayfa ses tanımayı hiç görmez, “Mikrofon” düğmesi çıkmaz. */
(function () {
  'use strict';
  var HX = window.__hx;
  if (!window.host || !HX || !HX.call) return;
  var CFG = window.__hxSpeech || {};  // yalnızca testlerde zamanlamaları kısaltmak için
  var MAX_MS = CFG.maxMs || 30000, NOSPEECH_MS = CFG.noSpeechMs || 9000, SILENCE_MS = CFG.silenceMs || 1500, THRESH = CFG.threshold || 0.015;

  function status(text) { var o = document.getElementById('qa2'); if (o) o.textContent = text; }

  function pickMime() {
    var l = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
    for (var i = 0; i < l.length; i++) { try { if (window.MediaRecorder && MediaRecorder.isTypeSupported(l[i])) return l[i]; } catch (e) { /* sonraki */ } }
    return '';
  }

  function wavFrom(audio) {
    var sr = audio.sampleRate, ch = audio.numberOfChannels, n = audio.length, outSr = 16000;
    var mono = new Float32Array(n);
    for (var c = 0; c < ch; c++) { var d = audio.getChannelData(c); for (var i = 0; i < n; i++) mono[i] += d[i] / ch; }
    var ratio = sr / outSr, m = Math.max(1, Math.floor(n / ratio)), pcm = new Int16Array(m);
    for (var j = 0; j < m; j++) {
      var a = Math.floor(j * ratio), b = Math.min(n, Math.max(a + 1, Math.floor((j + 1) * ratio))), s = 0;
      for (var k = a; k < b; k++) s += mono[k];
      var v = s / Math.max(1, b - a);
      pcm[j] = Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    }
    var buf = new ArrayBuffer(44 + m * 2), dv = new DataView(buf);
    var w = function (o, t) { for (var q = 0; q < t.length; q++) dv.setUint8(o + q, t.charCodeAt(q)); };
    w(0, 'RIFF'); dv.setUint32(4, 36 + m * 2, true); w(8, 'WAVE'); w(12, 'fmt '); dv.setUint32(16, 16, true);
    dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, outSr, true); dv.setUint32(28, outSr * 2, true);
    dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); w(36, 'data'); dv.setUint32(40, m * 2, true);
    new Int16Array(buf, 44, m).set(pcm);
    return new Uint8Array(buf);
  }

  async function toWav(blob) {
    var Ctx = window.AudioContext || window.webkitAudioContext, ctx = new Ctx();
    try {
      var audio = await ctx.decodeAudioData(await blob.arrayBuffer());
      return { bytes: wavFrom(audio), mime: 'audio/wav' };
    } finally { try { ctx.close(); } catch (e) { /* yok say */ } }
  }

  var ERR = { no_key: 'service-not-allowed', auth: 'service-not-allowed', quota: 'service-not-allowed', model_not_found: 'service-not-allowed', empty: 'no-speech', network: 'network', timeout: 'network' };

  function Rec() {
    this.lang = 'tr-TR'; this.interimResults = false; this.maxAlternatives = 1; this.continuous = false;
    this.onstart = this.onend = this.onresult = this.onerror = this.onaudiostart = this.onspeechstart = this.onspeechend = this.onnomatch = null;
    this._s = null;
  }
  Rec.prototype._emit = function (name, ev) {
    var f = this['on' + name]; if (typeof f !== 'function') return;
    try { f.call(this, ev || { type: name }); } catch (e) { /* sayfa kodundaki hata ses tanımayı bozmasın */ }
  };
  Rec.prototype.start = function () {
    if (this._s) { var x = new Error('Ses tanıma zaten başlatıldı.'); x.name = 'InvalidStateError'; throw x; }
    var self = this, s = this._s = { stopped: false, aborted: false, ended: false, heard: false, stream: null, rec: null, chunks: [], mime: '', t: 0, iv: 0, ac: null };
    var md = navigator.mediaDevices;
    if (!HX.mik) { setTimeout(function () { self._fail(s, 'aborted'); status('Mikrofonla soru kapalı; lütfen yazın.'); }, 0); return; }
    if (!md || !md.getUserMedia || !window.MediaRecorder) { setTimeout(function () { self._fail(s, 'audio-capture'); }, 0); return; }
    md.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } }).then(function (stream) {
      if (s.aborted || s.ended) { stream.getTracks().forEach(function (t) { t.stop(); }); return; }
      s.stream = stream;
      var mime = pickMime(), rec;
      try { rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined); } catch (e) { stream.getTracks().forEach(function (t) { t.stop(); }); self._fail(s, 'audio-capture'); return; }
      s.rec = rec; s.mime = rec.mimeType || mime || 'audio/webm';
      rec.ondataavailable = function (ev) { if (ev.data && ev.data.size) s.chunks.push(ev.data); };
      rec.onstop = function () { self._finish(s); };
      rec.start(250);
      s.t = Date.now();
      self._meter(s, stream);
      self._emit('start'); self._emit('audiostart');
      if (s.stopped) self._halt(s);
    }, function (err) {
      var n = err && err.name;
      self._fail(s, n === 'NotAllowedError' || n === 'SecurityError' ? 'not-allowed' : 'audio-capture');
    });
  };
  // Konuşma var mı, bitti mi: ses düzeyinden (RMS) anlaşılır. Eşik sabittir: kullanıcı düğmeye basar basmaz konuşabilir,
  // bu yüzden “ilk anlardaki gürültüyü ölç” yöntemi konuşmayı gürültü sanardı. Gürültülü salonda sessizlik algılanmazsa
  // kullanıcı düğmeyi yeniden basarak kaydı bitirir (düğme “durdur” der); en fazla MAX_MS sonra kayıt kendiliğinden biter.
  Rec.prototype._meter = function (s, stream) {
    var self = this, Ctx = window.AudioContext || window.webkitAudioContext, an = null, buf = null, last = 0;
    try {
      s.ac = new Ctx(); if (s.ac.resume) s.ac.resume().catch(function () {});
      an = s.ac.createAnalyser(); an.fftSize = 1024; s.ac.createMediaStreamSource(stream).connect(an); buf = new Float32Array(an.fftSize);
    } catch (e) { an = null; }
    s.iv = setInterval(function () {
      var now = Date.now(), el = now - s.t;
      if (an) {
        an.getFloatTimeDomainData(buf); var sum = 0; for (var i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
        var rms = Math.sqrt(sum / buf.length);
        if (rms > THRESH) { if (!s.heard) { s.heard = true; self._emit('speechstart'); } last = now; }
        if (s.heard && now - last > SILENCE_MS) { self._halt(s); return; }
        if (!s.heard && el > NOSPEECH_MS) { self._halt(s); return; }
      } else { s.heard = true; if (el > 8000) { self._halt(s); return; } }
      if (el > MAX_MS) self._halt(s);
    }, 100);
  };
  Rec.prototype._halt = function (s) {
    clearInterval(s.iv);
    if (s.rec && s.rec.state !== 'inactive') { try { s.rec.stop(); } catch (e) { this._finish(s); } }
  };
  Rec.prototype.stop = function () {
    var s = this._s; if (!s || s.ended) return;
    s.stopped = true; if (s.rec) this._halt(s);
  };
  Rec.prototype.abort = function () {
    var s = this._s; if (!s || s.ended) return;
    s.aborted = true; s.stopped = true;
    if (s.rec && s.rec.state !== 'inactive') { try { s.rec.stop(); } catch (e) { this._finish(s); } } else this._finish(s);
  };
  Rec.prototype._release = function (s) {
    clearInterval(s.iv);
    if (s.stream) s.stream.getTracks().forEach(function (t) { t.stop(); });
    if (s.ac) { try { s.ac.close(); } catch (e) { /* yok say */ } }
    s.stream = null; s.ac = null;
  };
  Rec.prototype._fail = function (s, code, msg) {
    if (s.ended) return; s.ended = true; this._release(s);
    this._emit('error', { type: 'error', error: code, message: msg || '' });
    this._emit('end');
  };
  Rec.prototype._finish = async function (s) {
    if (s.ended) return; s.ended = true; this._release(s);
    var self = this, blob = new Blob(s.chunks, { type: s.mime || 'audio/webm' });
    if (s.aborted) { self._emit('end'); return; }
    if (!s.heard || blob.size < 1500) { self._emit('error', { type: 'error', error: 'no-speech' }); self._emit('end'); return; }
    self._emit('speechend'); self._emit('end');
    status('Ses yazıya çevriliyor…');
    try {
      var audio;
      try { audio = await toWav(blob); } catch (e) { audio = { bytes: new Uint8Array(await blob.arrayBuffer()), mime: s.mime || 'audio/webm' }; }
      var r = await HX.call('sttTranscribe', [{ audio: audio.bytes, mime: audio.mime }]);
      var alt = { transcript: String(r.text || ''), confidence: 0.9 }, list = [alt]; list.isFinal = true;
      self._emit('result', { type: 'result', resultIndex: 0, results: [list] });
    } catch (e) {
      if (e && e.code) HX.aiError(e);
      self._emit('error', { type: 'error', error: (e && ERR[e.code]) || 'network', message: (e && e.message) || '' });
      if (e && e.code !== 'empty' && e.message) setTimeout(function () { status(e.message); }, 0);
    }
  };

  ['SpeechRecognition', 'webkitSpeechRecognition'].forEach(function (n) {  // tarayıcının kendi ses tanıması da hiçbir durumda kullanılmaz
    Object.defineProperty(window, n, { configurable: true, get: function () { return HX.mik === true ? Rec : undefined; } });
  });
})();
