'use strict';
// Yapay zekâ motoru: sağlayıcıyı seçer, isteği yollar, yeniden dener, hataları Türkçe kodlara çevirir.
const openai = require('./openai');
const gemini = require('./gemini');
const ttsLib = require('./tts');
const { MODEL: LOCAL_MODEL, VOICES: LOCAL_VOICES } = require('../local-tts');
const { ApiError, sleep, extractJson, linkedSignal, classifyHttp, agMetni } = require('./util');
const { createModels } = require('./models');

const PROVIDERS = { openai, gemini };
const DEFAULT_TOKENS = { quick: 4000, default: 12000, complex: 32000 };
const DEFAULT_WAIT = { quick: 60000, default: 90000, complex: 240000 };  // yanıt vermeyen modelde uzun beklenmesin, sıradaki denensin
const RESET_TR = 'Ücretsiz haklar her gün Türkiye saatiyle 10.00-11.00 arasında yenilenir; o zaman kaldığı yerden sürdürebilirsiniz.';

function createAI(deps) {
  const fetchImpl = deps.fetchImpl || fetch;
  const delays = deps.retryDelays || [1500, 4000];
  const active = new Map();
  const models = createModels({ load: deps.loadModels, save: deps.saveModels });

  function cfgFor(name) {
    const st = deps.getSettings();
    const p = PROVIDERS[name];
    if (!p) throw new ApiError('bad_request', 'Bilinmeyen yapay zekâ sağlayıcısı: ' + name);
    const key = deps.getKey(name);
    if (!key) throw new ApiError('no_key', 'Yapay zekâ anahtarı girilmemiş. Ana ekrandaki Ayarlar’dan ekleyin.');
    const baseUrl = (st.baseUrl && st.baseUrl[name]) || p.defaults.baseUrl;
    return { st, p, cfg: { baseUrl, key } };
  }

  async function send(req, signalInfo, name) {
    let res;
    try {
      const init = { method: 'POST', headers: { ...req.headers }, signal: signalInfo.signal };
      if (req.form) init.body = req.form; else init.body = JSON.stringify(req.body);
      res = await fetchImpl(req.url, init);
    } catch (e) {
      if (signalInfo.timedOut()) throw new ApiError('timeout', 'Yapay zekâ yanıtı zamanında gelmedi. Yeniden deneyin.');
      if (signalInfo.signal.aborted) throw new ApiError('cancelled', 'Durduruldu.');
      const k = agMetni(e); throw new ApiError('network', 'Yapay zekâ sunucusuna ulaşılamadı. İnternetiniz kapalı ya da çok yavaş olabilir; kontrol edip yeniden deneyin.' + (k ? ' (' + k + ')' : ''), { detail: String(k || (e && e.message)).slice(0, 120) });
    }
    let raw = '';
    try { raw = await res.text(); } catch (e) {
      if (signalInfo.timedOut()) throw new ApiError('timeout', 'Yapay zekâ yanıtı zamanında gelmedi. Yeniden deneyin.');
      if (signalInfo.signal.aborted) throw new ApiError('cancelled', 'Durduruldu.');
      throw new ApiError('network', 'Yanıt okunurken bağlantı koptu.', { retryable: true });
    }
    let json = null;
    try { json = raw ? JSON.parse(raw) : null; } catch (e) { json = null; }
    if (!res.ok) throw classifyHttp(name, res.status, json || raw, res.headers);
    if (json === null) throw new ApiError('provider_error', 'Sağlayıcıdan okunamayan bir yanıt geldi.');
    return json;
  }

  const retryable = (e) => e && (e.code === 'rate_limited' || e.code === 'provider_error' || e.code === 'network');

  async function withRetry(fn, userSignal, timeoutMs, once) {
    let last;
    for (let i = 0; i <= delays.length; i++) {
      const sig = linkedSignal(userSignal, timeoutMs);
      try { return await fn(sig); } catch (e) {
        last = e;
        if (once || !retryable(e) || i === delays.length) throw e;
        await sleep(Math.max(delays[i], e.retryAfterMs || 0), userSignal);
      } finally { sig.done(); }
    }
    throw last;
  }

  function lastUserAppend(input, extra) {
    if (typeof input === 'string') return input + '\n\n' + extra;
    const a = input.slice();
    for (let i = a.length - 1; i >= 0; i--) if (a[i].role !== 'assistant') { a[i] = { ...a[i], content: String(a[i].content) + '\n\n' + extra }; return a; }
    a.push({ role: 'user', content: extra });
    return a;
  }

  // payload: {id, input, opts:{tier, webSearch, json, system, maxTokens}}
  async function run(payload) {
    const opts = payload.opts || {};
    const { st, p, cfg } = cfgFor(st0().provider);
    const tier = ['quick', 'default', 'complex'].includes(opts.tier) ? opts.tier : 'default';
    const wanted = wantedModel(st, p, tier);
    const wantJson = !!opts.json;
    const ctl = new AbortController();
    if (payload.id) active.set(payload.id, ctl);
    const timeoutMs = Math.min(payload.timeoutMs > 0 ? payload.timeoutMs : DEFAULT_WAIT[tier], st.timeoutMs || 300000);
    // Tek modelle dener; model uygun değilse hata döner ve sıradaki modele geçilir (core/ai/models.js).
    const once = async (model, nth) => {
      let maxTokens = opts.maxTokens || (st.maxTokens && st.maxTokens[tier]) || DEFAULT_TOKENS[tier];
      let jsonMode = true, input = payload.input, repaired = false, expanded = 0, emptyRetry = false;
      for (let guard = 0; guard < 6; guard++) {
        const ctx = { model, input, system: opts.system, json: wantJson && !opts.webSearch, jsonMode, webSearch: !!opts.webSearch, maxTokens };
        const req = p.buildRequest(ctx, cfg);
        let r;
        try {
          const j = await withRetry((sig) => send(req, sig, p.id), ctl.signal, timeoutMs, payload.noRetry || nth > 0);  // yedek modellerde bekleyip yineleme yok, sıradakine geçilir
          r = p.parseResponse(j);
        } catch (e) {
          // JSON kipi desteklenmiyorsa bir kez JSON kipsiz dene
          if (e && e.code === 'bad_request' && ctx.json && jsonMode && /format|mime|json/i.test(e.detail || e.message || '')) { jsonMode = false; continue; }
          if (e && e.code === 'quota' && opts.webSearch && p.id === 'gemini') throw new ApiError('quota', 'Google’da web araması yapılamadı. Ücretsiz anahtarlarda web araması kapalıdır: Ayarlar’daki “Ücretsiz video araması” bölümüne YouTube anahtarı girin ya da bağlantıyı elle yapıştırın. (Faturalandırma açıksa kotanız dolmuş olabilir.)', { status: e.status, detail: e.detail });
          throw e;
        }
        if (r.truncated && expanded < 2 && maxTokens < 64000) { expanded++; maxTokens = Math.min(maxTokens * 2, 64000); continue; }
        if (!r.text) {
          if (r.blocked) throw new ApiError('blocked', 'Sağlayıcı bu isteğe cevap vermedi (içerik süzgeci). Konu metnini ya da isteği gözden geçirin.', { detail: r.refusal });
          if (!emptyRetry) { emptyRetry = true; continue; }
          throw new ApiError('empty', 'Yapay zekâ boş yanıt verdi. Yeniden deneyin.');
        }
        const out = { text: r.text, sources: r.sources, truncated: r.truncated, model };
        if (opts.parse || wantJson) {
          const x = extractJson(r.text);
          if (!x.ok) {
            if (!repaired) { repaired = true; input = lastUserAppend(payload.input, 'ÖNEMLİ: Yalnızca geçerli JSON döndür. Açıklama, başlık ya da kod bloğu ekleme; yanıt doğrudan { ya da [ ile başlasın.'); continue; }
            throw new ApiError('invalid_json', 'Yapay zekâ cevabı beklenen biçimde (JSON) gelmedi. Yeniden deneyin.', { detail: r.text.slice(0, 200) });
          }
          out.value = x.value;
        }
        return out;
      }
      throw new ApiError('provider_error', 'Yapay zekâdan kullanılabilir bir yanıt alınamadı.');
    };
    try {
      return await models.use({ provider: p.id, kind: tier, wanted, list: () => modelList(p, cfg), stay: (e) => (e.code === 'quota' && (opts.webSearch || p.id === 'openai')) || ctl.signal.aborted }, once);  // OpenAI’da bakiye hesaba aittir, model değiştirmek çözmez
    } catch (e) { throw explain(e, wanted, p.id === 'gemini' && !opts.webSearch); } finally { if (payload.id) active.delete(payload.id); }
  }
  function wantedModel(st, p, tier) { return { ...p.defaults.models, ...((st.models && st.models[p.id]) || {}) }[tier] || p.defaults.models[tier]; }
  // Anahtarın kullanabildiği modeller (kısa süre sınırıyla). Listede görünen bir model yine de kapalı olabilir; bu yüzden denenerek anlaşılır.
  async function modelList(p, cfg) {
    const sig = linkedSignal(null, 15000);
    try { const res = await p.listModels(cfg, fetchImpl, sig.signal); return res.ok ? p.modelIdsFrom(await res.json()) : []; } finally { sig.done(); }
  }
  // Birkaç model denenip hepsi olmadıysa kullanıcının ne yapacağı açık olsun.
  function explain(e, wanted, daily) {
    if (e && e.code === 'quota' && daily === 'ses') { e.message = 'Bugünkü ses hakkı doldu; hak her gün Türkiye saatiyle 10.00-11.00 arasında yenilenir.'; return e; }
    if (e && e.code === 'quota' && daily && !e.tried) { e.message = 'Bugünkü kullanım hakkı doldu. ' + RESET_TR; return e; }
    if (!e || !e.tried) { if (e && e.code === 'model_not_found' && wanted) e.message = 'Model bulunamadı ya da hesabınızda yok (' + wanted + '): Ayarlar’daki model adını kontrol edin.'; return e; }
    const n = e.tried.length;
    if (e.code === 'quota') e.message = 'Bugünkü kullanım hakkı doldu (' + n + ' model denendi). ' + RESET_TR;
    else if (e.code === 'model_not_found') e.message = 'Anahtarınızda kullanılabilir bir model bulunamadı (denenen: ' + e.tried.slice(0, 4).join(', ') + (n > 4 ? '…' : '') + '). Anahtarı Ayarlar’dan kontrol edin.';
    else if (e.code === 'timeout') e.message = 'Yapay zekâ şu anda yanıt vermiyor (' + n + ' model denendi). Biraz sonra yeniden deneyin.';
    return e;
  }
  const st0 = () => deps.getSettings();

  function cancel(id) { const c = active.get(id); if (c) c.abort(); return !!c; }

  // Anahtar, model ve istek biçimini sınar: önce model listesi, sonra küçük bir üretim.
  async function test(o) {
    const st = st0();
    const { p, cfg } = cfgFor(st.provider);
    const out = { provider: p.id, ok: false, models: [], missing: [], message: '' };
    const want = { ...p.defaults.models, ...((st.models && st.models[p.id]) || {}) };
    try {
      const r = await withRetry(async (sig) => {
        const res = await p.listModels(cfg, fetchImpl, sig.signal);
        const raw = await res.text(); let j = null; try { j = JSON.parse(raw); } catch (e) { /* metin */ }
        if (!res.ok) throw classifyHttp(p.id, res.status, j || raw, res.headers);
        return j;
      }, null, 30000);
      out.models = p.modelIdsFrom(r);
    } catch (e) { out.message = e.message; out.code = e.code; return out; }
    for (const t of ['quick', 'default', 'complex']) if (want[t] && out.models.length && !out.models.includes(want[t])) out.missing.push(want[t]);
    try {
      // Yeniden denemeler dahil toplam süre sınırlıdır; düğme dakikalarca "Deneniyor…" diye kalmasın.
      const total = (o && o.timeoutMs) || 60000, each = Math.max(50, Math.round(total / 3));
      let late = false;
      const tm = setTimeout(() => { late = true; cancel('test'); }, total);
      let g;
      try { g = await run({ id: 'test', input: 'Yalnızca "tamam" yaz.', opts: { tier: 'default', maxTokens: 2000 }, timeoutMs: each }); }
      catch (e) {
        if (late || e.code === 'timeout') throw new ApiError('timeout', 'Anahtar geçerli ve internet çalışıyor, ama yapay zekâ ' + Math.round(total / 1000) + ' saniyede yanıt vermedi. Biraz sonra yeniden deneyin.');
        throw e;
      } finally { clearTimeout(tm); }
      out.ok = !!g.text;
      out.used = g.model;
      out.message = 'Bağlantı çalışıyor. Yanıt alındı.' + (g.model !== want.default ? ' ' + want.default + ' yerine ' + g.model + ' kullanılıyor.' : '') +
        (out.missing.length ? ' Hesabınızın listesinde olmayan model (' + out.missing.join(', ') + ') yerine de program uygun olanı kendisi seçer.' : '');
    } catch (e) { out.message = e.message; out.code = e.code; }
    return out;
  }

  // Ses kaydı → yazı. audio: Buffer/Uint8Array
  async function transcribe({ audio, mime }) {
    const st = st0();
    const { p, cfg } = cfgFor(st.provider);
    if (!audio || !audio.length) throw new ApiError('bad_request', 'Ses kaydı boş.');
    if (audio.length > 24 * 1024 * 1024) throw new ApiError('bad_request', 'Ses kaydı çok büyük.');
    const sttModel = (st.stt && st.stt[p.id]) || p.defaults.stt;
    const timeoutMs = Math.min(st.timeoutMs || 300000, 120000);
    const call = (ctx) => withRetry((sig) => send(p.buildTranscribe(ctx, cfg), sig, p.id), null, timeoutMs);
    const list = () => modelList(p, cfg);
    let j;
    try { j = await models.use({ provider: p.id, kind: 'stt', wanted: sttModel, list, stay: (e) => p.id === 'gemini' && e.code === 'bad_request' }, (m) => call({ audio, mime, model: m, lang: 'tr', langTag: 'tr-TR' })); } catch (e) {
      if (p.id === 'gemini' && ['bad_request', 'model_not_found', 'quota', 'timeout', 'provider_error', 'rate_limited'].includes(e.code)) {
        // Özel ses tanıma modeli olmadı: sesi genel metin modeline yazdır.
        try { j = await models.use({ provider: p.id, kind: 'default', wanted: wantedModel(st, p, 'default'), list }, (m) => call({ audio, mime, model: m, asPrompt: true })); } catch (e2) { throw explain(e2, '', true); }
      } else throw explain(e);
    }
    const t = p.parseTranscribe(j);
    if (!t.text) throw new ApiError('empty', 'Ses anlaşılamadı.');
    return t;
  }

  // Konuşma sentezi (bulut sesi). Etkin yapay zekâ sağlayıcısından bağımsız olarak her zaman Gemini kullanılır.
  // Önce disk önbelleğine bakılır (anahtar ve internet gerekmez); yoksa üretilir ve önbelleğe yazılır.
  // cacheOnly: sesi geri göndermez, yalnızca önbellekte olmasını sağlar ("Seminere hazırla"). fresh: önbelleği hiç kullanmaz (denemeler).
  // Bilgisayardaki ses istenen hızda ÜRETİLİR (kayıt esnetilmez, ses dağılmaz). Bulut sesi 1 hızında üretilir, çalarken ayarlanır.
  const hiz = (x) => { const r = Math.round((+x || 1) * 100) / 100; return Math.max(0.7, Math.min(1.3, r)); };
  function ttsParams(text, voice, speed) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) throw new ApiError('bad_request', 'Okunacak metin boş.');
    if (t.length > 3000) throw new ApiError('bad_request', 'Okunacak metin çok uzun.');
    const st = st0();
    if (st.voice && st.voice.engine === 'local' && deps.localTts) return { t, st, local: true, model: LOCAL_MODEL, v: LOCAL_VOICES.includes(st.voice.local) ? st.voice.local : 'F1', h: hiz(speed), style: 'k2' + (hiz(speed) === 1 ? '' : ' h' + hiz(speed)) };  // k2: okunuş ve kalite düzeltmesinden sonraki sesler (öncekiler yeniden üretilir)
    const model = (st.tts && st.tts.gemini) || ttsLib.MODEL;
    const v = ttsLib.VOICES.includes(voice) ? voice : (st.voice && ttsLib.VOICES.includes(st.voice.name) ? st.voice.name : ttsLib.DEFAULT_VOICE);
    return { t, st, model, v, style: ttsLib.STYLE };
  }
  function ttsKey(text, voice, speed) {
    if (!deps.ttsCache) return '';
    const { t, model, v, style } = ttsParams(text, voice, speed);
    return deps.ttsCache.key(model, v, style, t);
  }
  async function speak({ text, voice, fresh, cacheOnly, speed, again }) {  // again: kayıtlı ses beğenilmedi, yenisi üretilip onun yerine yazılır
    const { t, st, model, v, style, local, h } = ttsParams(text, voice, speed);
    const cache = fresh ? null : deps.ttsCache;
    const k = cache ? cache.key(model, v, style, t) : '';
    if (k && !again) {
      if (cacheOnly) { if (cache.has(k)) { const n = cache.size(k); return { cached: true, bytes: n, ms: Math.round(Math.max(0, n - 44) / (local ? 88.2 : 48)) }; } }
      else { const hit = cache.get(k); if (hit) return { mime: 'audio/wav', b64: hit.toString('base64'), cached: true, bytes: hit.length, ms: ttsLib.wavMs(hit), hiz: h }; }
    }
    if (local) {
      const buf = await deps.localTts.speak(t, v, h);
      if (k) { try { cache.put(k, buf); } catch (e) { if (cacheOnly) throw new ApiError('disk', e.message); } }
      const ms = ttsLib.wavMs(buf);
      return cacheOnly ? { cached: false, bytes: buf.length, ms } : { mime: 'audio/wav', b64: buf.toString('base64'), cached: false, bytes: buf.length, ms, hiz: h };
    }
    if (!deps.getKey('gemini')) throw new ApiError('no_key', 'Bulut sesi için Google (Gemini) anahtarı gerekir. Ayarlar’dan ekleyin ya da cihaz sesini seçin.');
    const { cfg } = cfgFor('gemini');
    const timeoutMs = Math.min(st.timeoutMs || 300000, 90000);
    // Günlük ses hakkı model başınadır: biri dolunca aynı sesle sıradaki konuşma modeline geçilir.
    const one = async (m) => {
      const ctx = { text: t, voice: v, style: ttsLib.STYLE, model: m };
      const go = (build) => withRetry((sig) => send(build(ctx, cfg), sig, 'gemini'), null, timeoutMs);
      let j;
      try { j = await go(ttsLib.buildInteraction); } catch (e) {
        if (e.code !== 'model_not_found' && e.code !== 'bad_request') throw e;
        try { j = await go(ttsLib.buildGenerateContent); } catch (e2) { throw e; }
      }
      const x = ttsLib.parseAudio(j);
      if (!x) throw new ApiError('empty', 'Ses üretilemedi (yanıt boş ya da okunamadı).');
      return x;
    };
    let a;
    try { a = await models.use({ provider: 'gemini', kind: 'tts', wanted: model, list: () => modelList(PROVIDERS.gemini, cfg), stay: (e) => e.code === 'empty' || e.code === 'rate_limited' || e.code === 'provider_error' }, one); } catch (e) {
      // Seminer sırasında bulut sesi alınamazsa ve bilgisayardaki doğal ses indirilmişse robot sese değil ona geçilir.
      if (!cacheOnly && deps.localTts && deps.localTts.installed && deps.localTts.installed() && ['quota', 'rate_limited', 'network', 'timeout', 'provider_error', 'empty', 'model_not_found'].includes(e.code)) {
        try { const b = await deps.localTts.speak(t, LOCAL_VOICES.includes(st.voice && st.voice.local) ? st.voice.local : 'F1', hiz(speed)); return { mime: 'audio/wav', b64: b.toString('base64'), cached: false, bytes: b.length, ms: ttsLib.wavMs(b), hiz: hiz(speed), yedek: true }; } catch (e2) { /* asıl hata bildirilir */ }
      }
      throw explain(e, '', 'ses');
    }
    const buf = Buffer.from(a.b64, 'base64'), ms = ttsLib.wavMs(buf);
    if (k) {
      try { cache.put(k, buf); } catch (e) { if (cacheOnly) throw new ApiError('disk', e.message); /* çalarken yazılamazsa ses yine de çalınır */ }
    }
    return cacheOnly ? { cached: false, bytes: buf.length, ms } : { mime: a.mime, b64: a.b64, cached: false, bytes: buf.length, ms };
  }

  // Şu anda hangi iş için hangi model kullanılıyor? (ayarlar ve sistem kontrolü gösterir)
  function modelState() {
    const st = st0(), p = PROVIDERS[st.provider], o = {};
    for (const t of ['complex', 'default', 'quick']) { const w = wantedModel(st, p, t); o[t] = { want: w, use: models.now(p.id, t, w), why: models.note(p.id, w) }; }
    return o;
  }
  return { modelState, resetModels: (p) => models.reset(p), run, cancel, test, transcribe, speak, ttsKey, providers: Object.keys(PROVIDERS), defaults: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, ...v.defaults }])) };
}

module.exports = { createAI, PROVIDERS };
