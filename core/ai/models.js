'use strict';
// Çalışan modeli bulma. Ayardaki model anahtarda açık değilse, günlük hakkı dolduysa ya da yanıt vermiyorsa sıradaki uygun
// model denenir; çalışan model hatırlanır, çalışmayan bir süre denenmez. Kullanıcı model adıyla uğraşmaz.
// Sıra: ayardaki model → en son çalışan → aşağıdaki tercih listesi → anahtarın kendi listesindeki diğer metin modelleri.
const H = 3600e3;

// Tercih sırası (ilk uygun olan kullanılır). Google’da ücretsiz anahtarla açık olanlar öne alınmıştır (Aralık 2026 fiyat sayfası).
const PREFER = {
  gemini: {
    complex: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'],
    default: ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.6-flash', 'gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-flash-latest', 'gemini-flash-lite-latest'],
    quick: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-flash-lite-latest', 'gemini-flash-latest'],
    tts: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts', 'gemini-3.1-flash-tts-preview'],
    stt: ['gemini-3.5-transcribe', 'gemini-transcribe-1'],
  },
  openai: {
    complex: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-luna'], default: ['gpt-6.2-sol', 'gpt-6-luna', 'gpt-6.3-astra'], quick: ['gpt-6-luna', 'gpt-6.2-sol'], stt: ['gpt-transcribe'],
  },
};
const OTHER = /tts|transcri|live|image|embed|audio|robot|computer|veo|lyria|translat|aqa|learnlm|research|decision|realtime|whisper|moderation|dall|sora|search|instruct|codex|omni|genie|tool/i;
const kindOf = (k) => (k === 'tts' || k === 'stt' ? k : 'text');

// Anahtarın listesindeki, tanımadığımız modeller: yeni sürüm önce; güçlü iş için hafif olmayanlar, kısa iş için hafifler öne gelir.
function guess(provider, kind, ids) {
  if (kind === 'stt') return ids.filter((m) => /transcri/i.test(m) && !/live/i.test(m));
  if (kind === 'tts') return ids.filter((m) => /tts/i.test(m));
  const fam = provider === 'gemini' ? /^(gemini|gemma)-/i : /^gpt-/i;
  const sc = (m) => { const v = parseFloat((/(\d+(?:\.\d+)?)/.exec(m) || [])[1]) || 0, lite = /lite|nano|mini|luna|gemma/i.test(m) ? 1 : 0; return v + (kind === 'quick' ? lite * 5 : -lite * 5) - (/preview|exp/i.test(m) ? 0.5 : 0) - (/^gemma/i.test(m) ? 20 : 0); };
  return ids.filter((m) => fam.test(m) && !OTHER.test(m)).sort((a, b) => sc(b) - sc(a) || (a < b ? 1 : -1));
}
// Google’da günlük haklar Pasifik saatiyle gece yarısı yenilenir (Türkiye’de 10.00–11.00).
function nextReset(now) { const d = new Date(now); d.setUTCHours(8, 5, 0, 0); return d.getTime() > now ? d.getTime() : d.getTime() + 24 * H; }

// Bu hatadan sonra başka model denenir mi? → modelin denenmeyeceği süre (ms); 0: işaretleme, −1: deneme.
function rest(e, now) {
  const d = String((e && e.detail) || '');
  switch (e && e.code) {
    case 'model_not_found': return 24 * H;
    case 'quota': return /limit:\s*0\b/i.test(d) ? 24 * H : nextReset(now) - now;
    case 'auth': return e.status === 403 && !/api key|api_key/i.test(d) ? 6 * H : -1;  // model bu hesaba kapalı olabilir
    case 'timeout': return H / 2;
    case 'provider_error': return e.status >= 500 ? 5 * 60e3 : 0;
    case 'rate_limited': return 60e3;
    case 'bad_request': return /token|context|too long|exceed|not support|unsupported|not enabled/i.test(d) ? 0 : -1;
    case 'empty': case 'invalid_json': return 0;
    default: return -1;
  }
}

function createModels({ load, save }) {
  let st = null;
  const S = () => { if (!st) { st = {}; try { const x = load && load(); if (x && typeof x === 'object') st = x; } catch (e) { /* baştan */ } } return st; };
  const P = (p) => { const s = S(); const o = s[p] && typeof s[p] === 'object' ? s[p] : (s[p] = {}); o.good = o.good || {}; o.bad = o.bad || {}; return o; };
  const keep = () => { try { if (save) save(S()); } catch (e) { /* yalnızca bu oturumda hatırlanır */ } };
  const bad = (p, m) => { const b = P(p).bad[m]; return !!(b && b.until > Date.now()); };

  // fn(model, sıra) çalıştırılır; hata türüne göre sıradaki modele geçilir. list(): anahtarın model listesi (yalnızca gerektiğinde istenir).
  async function use({ provider, kind, wanted, list, stay }, fn) {
    const o = P(provider), pref = (PREFER[provider] && PREFER[provider][kind]) || [], uniq = (a) => [...new Set(a.filter(Boolean))];
    let q = uniq([wanted, o.good[kind], ...pref]), open = q.filter((m) => !bad(provider, m)), listed = false, first = null, denied = 0, slow = 0, soft = 0;
    // Yalnızca geçici olarak dinlendirilenler (yoğunluk, dakikalık sınır, yanıtsızlık): başka seçenek kalmazsa yine denenir.
    const resting = () => Object.keys(o.bad).filter((m) => q.includes(m) && !tried.includes(m) && bad(provider, m) && ['provider_error', 'rate_limited', 'timeout'].includes(o.bad[m].code)).sort((a, b) => q.indexOf(a) - q.indexOf(b));
    const tried = [], errs = [];
    if (!open.length) open = resting().slice(0, 3); if (!open.length) open = q.slice(0, 2);
    while (open.length && tried.length < 9) {
      const m = open.shift(); tried.push(m);
      try {
        const r = await fn(m, tried.length - 1);
        const had = o.good[kind]; if (m === wanted) delete o.good[kind]; else o.good[kind] = m;
        if (o.bad[m]) delete o.bad[m]; if (had !== o.good[kind] || tried.length > 1) keep();
        return r;
      } catch (e) {
        const ms = stay && stay(e) ? -1 : rest(e, Date.now());
        if (ms < 0) { if (first && e && e.code === 'auth') throw first; throw e; }
        if (ms) o.bad[m] = { until: Date.now() + ms, code: e.code };
        errs.push(e); if (!first || (first.code === 'model_not_found' && e.code !== 'model_not_found')) first = e;
        if (e.code === 'auth' && ++denied >= 3) break;
        if (e.code === 'timeout' && ++slow >= 3) break;
        if ((e.code === 'empty' || e.code === 'invalid_json') && ++soft >= 2) break;
        if (!listed && list) {
          listed = true; let ids = [];
          if (o.list && Date.now() - o.list.at < 24 * H) ids = o.list.ids; else { try { ids = (await list()) || []; o.list = { at: Date.now(), ids: ids.slice(0, 300) }; } catch (x) { ids = []; } }
          if (ids.length) { const has = new Set(ids); q = q.filter((x) => has.has(x) || /-latest$/.test(x) || x === wanted); open = uniq([...open.filter((x) => has.has(x) || /-latest$/.test(x)), ...guess(provider, kind, ids).filter((x) => !tried.includes(x) && !bad(provider, x))]); }
        }
        if (!open.length && slow < 2) open = resting().slice(0, 2);
      }
    }
    keep();
    // Bir model yalnızca yoğunsa beklemek işe yarar: günlük hak ya da kapalı model hatasından önce o bildirilir.
    const e = errs.find((x) => ['provider_error', 'rate_limited', 'timeout'].includes(x.code)) || errs.find((x) => x.code === 'quota') || first; if (tried.length > 1) e.tried = tried;
    throw e;
  }
  return {
    use,
    // Anahtar ya da model ayarı değişince eski sonuçlar geçersizdir.
    reset(p) { const s = S(); if (p) delete s[p]; else st = {}; keep(); },
    now(provider, kind, wanted) { const o = P(provider); return bad(provider, wanted) && o.good[kind] ? o.good[kind] : (o.good[kind] || wanted); },
    note(provider, m) { const b = P(provider).bad[m]; return b && b.until > Date.now() ? b.code : ''; },
  };
}

module.exports = { createModels, guess, rest, nextReset, PREFER };
