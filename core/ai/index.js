'use strict';
// Yapay zekâ motoru: sağlayıcıyı seçer, isteği yollar, yeniden dener, hataları Türkçe kodlara çevirir.
const openai = require('./openai');
const gemini = require('./gemini');
const ttsLib = require('./tts');
const { MODEL: LOCAL_MODEL, VOICES: LOCAL_VOICES } = require('../local-tts');
const { ApiError, sleep, extractJson, linkedSignal, classifyHttp } = require('./util');

const PROVIDERS = { openai, gemini };
const DEFAULT_TOKENS = { quick: 4000, default: 12000, complex: 32000 };

function createAI(deps) {
  const fetchImpl = deps.fetchImpl || fetch;
  const delays = deps.retryDelays || [1500, 4000];
  const active = new Map();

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
      throw new ApiError('network', 'İnternet bağlantısı kurulamadı. Bağlantınızı kontrol edip yeniden deneyin.', { detail: String(e && (e.cause && e.cause.code || e.message)).slice(0, 120) });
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
    const models = { ...p.defaults.models, ...((st.models && st.models[p.id]) || {}) };
    const model = models[tier] || p.defaults.models[tier];
    const wantJson = !!opts.json;
    const ctl = new AbortController();
    if (payload.id) active.set(payload.id, ctl);
    const timeoutMs = payload.timeoutMs > 0 ? Math.min(payload.timeoutMs, st.timeoutMs || 300000) : (st.timeoutMs || 300000);
    let maxTokens = opts.maxTokens || (st.maxTokens && st.maxTokens[tier]) || DEFAULT_TOKENS[tier];
    let jsonMode = true, input = payload.input, repaired = false, expanded = false, emptyRetry = false;
    try {
      for (let guard = 0; guard < 6; guard++) {
        const ctx = { model, input, system: opts.system, json: wantJson && !opts.webSearch, jsonMode, webSearch: !!opts.webSearch, maxTokens };
        const req = p.buildRequest(ctx, cfg);
        let r;
        try {
          const j = await withRetry((sig) => send(req, sig, p.id), ctl.signal, timeoutMs, payload.noRetry);
          r = p.parseResponse(j);
        } catch (e) {
          // JSON kipi desteklenmiyorsa bir kez JSON kipsiz dene
          if (e && e.code === 'bad_request' && ctx.json && jsonMode && /format|mime|json/i.test(e.detail || e.message || '')) { jsonMode = false; continue; }
          if (e && e.code === 'quota' && opts.webSearch && p.id === 'gemini') throw new ApiError('quota', 'Google’da web araması yapılamadı. Ücretsiz anahtarlarda web araması kapalıdır: Ayarlar’daki “Ücretsiz video araması” bölümüne YouTube anahtarı girin ya da bağlantıyı elle yapıştırın. (Faturalandırma açıksa kotanız dolmuş olabilir.)', { status: e.status, detail: e.detail });
          throw e;
        }
        if (r.truncated && !expanded && maxTokens < 64000) { expanded = true; maxTokens = Math.min(maxTokens * 2, 64000); continue; }
        if (!r.text) {
          if (r.blocked) throw new ApiError('blocked', 'Sağlayıcı bu isteğe cevap vermedi (içerik süzgeci). Konu metnini ya da isteği gözden geçirin.', { detail: r.refusal });
          if (!emptyRetry) { emptyRetry = true; continue; }
          throw new ApiError('empty', 'Yapay zekâ boş yanıt verdi. Yeniden deneyin.');
        }
        const out = { text: r.text, sources: r.sources, truncated: r.truncated };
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
    } finally { if (payload.id) active.delete(payload.id); }
  }
  const st0 = () => deps.getSettings();

  function cancel(id) { const c = active.get(id); if (c) c.abort(); return !!c; }

  // Anahtar, model ve istek biçimini sınar: önce model listesi, sonra küçük bir üretim.
  async function test(o) {
    const st = st0();
    const { p, cfg } = cfgFor(st.provider);
    const out = { provider: p.id, ok: false, models: [], missing: [], message: '' };
    const models = { ...p.defaults.models, ...((st.models && st.models[p.id]) || {}) };
    try {
      const r = await withRetry(async (sig) => {
        const res = await p.listModels(cfg, fetchImpl, sig.signal);
        const raw = await res.text(); let j = null; try { j = JSON.parse(raw); } catch (e) { /* metin */ }
        if (!res.ok) throw classifyHttp(p.id, res.status, j || raw, res.headers);
        return j;
      }, null, 30000);
      out.models = p.modelIdsFrom(r);
    } catch (e) { out.message = e.message; out.code = e.code; return out; }
    for (const t of ['quick', 'default', 'complex']) if (models[t] && out.models.length && !out.models.includes(models[t])) out.missing.push(models[t]);
    try {
      // Yeniden denemeler dahil toplam süre sınırlıdır; düğme dakikalarca "Deneniyor…" diye kalmasın.
      const total = (o && o.timeoutMs) || 45000;
      let late = false;
      const tm = setTimeout(() => { late = true; cancel('test'); }, total);
      let g;
      try { g = await run({ id: 'test', input: 'Yalnızca "tamam" yaz.', opts: { tier: 'default', maxTokens: 2000 }, timeoutMs: total }); }
      catch (e) {
        if (late || e.code === 'timeout') throw new ApiError('timeout', 'Anahtar geçerli ve internet çalışıyor, ama ' + models.default + ' modeli ' + Math.round(total / 1000) + ' saniyede yanıt vermedi. Biraz sonra yeniden deneyin; sürerse Gelişmiş: model adları bölümünden başka bir model yazın.');
        throw e;
      } finally { clearTimeout(tm); }
      out.ok = !!g.text;
      out.message = out.missing.length
        ? 'Bağlantı çalışıyor. Ancak şu model adları hesabınızın listesinde yok: ' + out.missing.join(', ') + '. Ayarlar’dan düzeltin.'
        : 'Bağlantı çalışıyor. Yanıt alındı.';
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
    let j;
    try { j = await call({ audio, mime, model: sttModel, lang: 'tr', langTag: 'tr-TR' }); } catch (e) {
      if (p.id === 'gemini' && (e.code === 'bad_request' || e.code === 'model_not_found')) {
        const m = { ...p.defaults.models, ...((st.models && st.models.gemini) || {}) }.default;
        j = await call({ audio, mime, model: m, asPrompt: true });
      } else throw e;
    }
    const t = p.parseTranscribe(j);
    if (!t.text) throw new ApiError('empty', 'Ses anlaşılamadı.');
    return t;
  }

  // Konuşma sentezi (bulut sesi). Etkin yapay zekâ sağlayıcısından bağımsız olarak her zaman Gemini kullanılır.
  // Önce disk önbelleğine bakılır (anahtar ve internet gerekmez); yoksa üretilir ve önbelleğe yazılır.
  // cacheOnly: sesi geri göndermez, yalnızca önbellekte olmasını sağlar ("Seminere hazırla"). fresh: önbelleği hiç kullanmaz (denemeler).
  function ttsParams(text, voice) {
    const t = String(text || '').replace(/\s+/g, ' ').trim();
    if (!t) throw new ApiError('bad_request', 'Okunacak metin boş.');
    if (t.length > 3000) throw new ApiError('bad_request', 'Okunacak metin çok uzun.');
    const st = st0();
    if (st.voice && st.voice.engine === 'local' && deps.localTts) return { t, st, local: true, model: LOCAL_MODEL, v: LOCAL_VOICES.includes(st.voice.local) ? st.voice.local : 'F1', style: '' };
    const model = (st.tts && st.tts.gemini) || ttsLib.MODEL;
    const v = ttsLib.VOICES.includes(voice) ? voice : (st.voice && ttsLib.VOICES.includes(st.voice.name) ? st.voice.name : ttsLib.DEFAULT_VOICE);
    return { t, st, model, v, style: ttsLib.STYLE };
  }
  function ttsKey(text, voice) {
    if (!deps.ttsCache) return '';
    const { t, model, v, style } = ttsParams(text, voice);
    return deps.ttsCache.key(model, v, style, t);
  }
  async function speak({ text, voice, fresh, cacheOnly }) {
    const { t, st, model, v, style, local } = ttsParams(text, voice);
    const cache = fresh ? null : deps.ttsCache;
    const k = cache ? cache.key(model, v, style, t) : '';
    if (k) {
      if (cacheOnly) { if (cache.has(k)) { const n = cache.size(k); return { cached: true, bytes: n, ms: Math.round(Math.max(0, n - 44) / (local ? 88.2 : 48)) }; } }
      else { const hit = cache.get(k); if (hit) return { mime: 'audio/wav', b64: hit.toString('base64'), cached: true, bytes: hit.length, ms: ttsLib.wavMs(hit) }; }
    }
    if (local) {
      const buf = await deps.localTts.speak(t, v);
      if (k) { try { cache.put(k, buf); } catch (e) { if (cacheOnly) throw new ApiError('disk', e.message); } }
      const ms = ttsLib.wavMs(buf);
      return cacheOnly ? { cached: false, bytes: buf.length, ms } : { mime: 'audio/wav', b64: buf.toString('base64'), cached: false, bytes: buf.length, ms };
    }
    if (!deps.getKey('gemini')) throw new ApiError('no_key', 'Bulut sesi için Google (Gemini) anahtarı gerekir. Ayarlar’dan ekleyin ya da cihaz sesini seçin.');
    const { cfg } = cfgFor('gemini');
    const timeoutMs = Math.min(st.timeoutMs || 300000, 90000);
    const ctx = { text: t, voice: v, style: ttsLib.STYLE, model };
    const go = (build) => withRetry((sig) => send(build(ctx, cfg), sig, 'gemini'), null, timeoutMs);
    let j;
    try { j = await go(ttsLib.buildInteraction); } catch (e) {
      if (e.code !== 'model_not_found' && e.code !== 'bad_request') throw e;
      try { j = await go(ttsLib.buildGenerateContent); } catch (e2) { throw e; }
    }
    const a = ttsLib.parseAudio(j);
    if (!a) throw new ApiError('empty', 'Ses üretilemedi (yanıt boş ya da okunamadı).');
    const buf = Buffer.from(a.b64, 'base64'), ms = ttsLib.wavMs(buf);
    if (k) {
      try { cache.put(k, buf); } catch (e) { if (cacheOnly) throw new ApiError('disk', e.message); /* çalarken yazılamazsa ses yine de çalınır */ }
    }
    return cacheOnly ? { cached: false, bytes: buf.length, ms } : { mime: a.mime, b64: a.b64, cached: false, bytes: buf.length, ms };
  }

  return { run, cancel, test, transcribe, speak, ttsKey, providers: Object.keys(PROVIDERS), defaults: Object.fromEntries(Object.entries(PROVIDERS).map(([k, v]) => [k, { label: v.label, ...v.defaults }])) };
}

module.exports = { createAI, PROVIDERS };
