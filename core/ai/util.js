'use strict';
// Ortak yardımcılar: hata sınıfı, JSON çıkarma, zaman aşımı, bekleme.

class ApiError extends Error {
  constructor(code, message, extra) {
    super(message);
    this.code = code;
    if (extra) Object.assign(this, extra);
  }
  toJSON() { return { code: this.code, message: this.message, status: this.status, detail: this.detail }; }
}

const sleep = (ms, signal) => new Promise((res, rej) => {
  if (signal && signal.aborted) return rej(new ApiError('cancelled', 'Durduruldu.'));
  const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', onAbort); res(); }, ms);
  const onAbort = () => { clearTimeout(t); rej(new ApiError('cancelled', 'Durduruldu.')); };
  if (signal) signal.addEventListener('abort', onAbort, { once: true });
});

// Metinden JSON değeri çıkarır: kod çitlerini, öncesindeki/sonrasındaki açıklamayı ve sondaki virgülleri tolere eder.
function extractJson(text) {
  if (typeof text !== 'string') return { ok: false };
  let s = text.replace(/^\uFEFF/, '').trim();
  if (!s) return { ok: false };
  const tryParse = (x) => {
    try { const v = JSON.parse(x); return (v !== null && typeof v === 'object') ? { ok: true, value: v } : null; } catch (e) { return null; }
  };
  const loose = (x) => tryParse(x) || tryParse(x.replace(/,\s*([}\]])/g, '$1'));
  let r = loose(s);
  if (r) return r;
  const fence = /```(?:json|JSON)?\s*([\s\S]*?)```/g;
  let m;
  while ((m = fence.exec(s))) { r = loose(m[1].trim()); if (r) return r; }
  // Dengeli ilk {…} ya da […] bloğunu bul (dizgeleri atlayarak)
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c !== '{' && c !== '[') continue;
    const end = matchClose(s, i);
    if (end < 0) continue;
    r = loose(s.slice(i, end + 1));
    if (r) return r;
  }
  return { ok: false };
}

function matchClose(s, i) {
  const open = s[i], close = open === '{' ? '}' : ']';
  let depth = 0, inStr = false, esc = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (inStr) {
      if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') { inStr = true; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) return j; }
  }
  return -1;
}

// Kullanıcı iptali ve zaman aşımını tek bir AbortSignal'e bağlar.
function linkedSignal(userSignal, timeoutMs) {
  const ctl = new AbortController();
  let timedOut = false;
  const t = timeoutMs > 0 ? setTimeout(() => { timedOut = true; ctl.abort(); }, timeoutMs) : null;
  const onAbort = () => ctl.abort();
  if (userSignal) {
    if (userSignal.aborted) ctl.abort(); else userSignal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: ctl.signal,
    timedOut: () => timedOut,
    done: () => { if (t) clearTimeout(t); if (userSignal) userSignal.removeEventListener('abort', onAbort); },
  };
}

const PROVIDER_NAMES = { openai: 'OpenAI', gemini: 'Google (Gemini)' };

// HTTP hatasını anlaşılır kodlara çevirir. body: ayrıştırılmış JSON ya da metin.
function classifyHttp(provider, status, body, headers) {
  const name = PROVIDER_NAMES[provider] || provider;
  let msg = '', type = '', code = '', gstatus = '';
  if (body && typeof body === 'object' && body.error) {
    const e = body.error;
    msg = String(e.message || ''); type = String(e.type || ''); code = String(e.code || ''); gstatus = String(e.status || '');
  } else if (typeof body === 'string') msg = body.slice(0, 300);
  const low = (msg + ' ' + type + ' ' + code + ' ' + gstatus).toLowerCase();
  let ra = headers && headers.get ? parseFloat(headers.get('retry-after')) : NaN;
  // Google, dakikalık sınırda da "quota/billing" metni döndürür; gerçek ayrım ayrıntılardaki quotaId ve retryDelay'dedir.
  const det = body && body.error && Array.isArray(body.error.details) ? body.error.details : [];
  const qids = det.flatMap((d) => (d && Array.isArray(d.violations) ? d.violations : [])).map((v) => String((v && v.quotaId) || ''));
  const perMinute = qids.some((q) => /PerMinute/i.test(q)) && !qids.some((q) => /PerDay/i.test(q));
  const rd = det.map((d) => parseFloat(d && d.retryDelay)).find((x) => isFinite(x));
  if (!isFinite(ra) && perMinute && rd) ra = rd;
  const extra = { status, detail: msg.slice(0, 400), retryAfterMs: isFinite(ra) ? Math.min(ra * 1000, 30000) : undefined };
  if (status === 401 || status === 403 || /invalid_api_key|api key not valid|api_key_invalid|unauthenticated|permission_denied|incorrect api key/.test(low)) {
    return new ApiError('auth', name + ' anahtarı kabul edilmedi. Anahtarı Ayarlar’dan kontrol edin.', extra);
  }
  if (status === 429) {
    if (/insufficient_quota|quota|billing|exceeded your current|credit|resource_exhausted/.test(low) && !/rate limit|per minute|too many/.test(low) && !perMinute) {
      return new ApiError('quota', name + ' hesabınızın kullanım kotası ya da bakiyesi bitmiş görünüyor. Faturalama ayarlarını kontrol edin.', extra);
    }
    return new ApiError('rate_limited', 'Kullanım sınırına ya da istek sınırına ulaşıldı. Biraz bekleyip yeniden deneyin.', extra);
  }
  if (status === 404 || /model.*(not found|does not exist|not supported)|not_found|unknown model/.test(low)) {
    return new ApiError('model_not_found', 'Model bulunamadı ya da hesabınızda yok: Ayarlar’daki model adını kontrol edin.', extra);
  }
  if (status === 402) return new ApiError('quota', name + ' hesabında ödeme gerekiyor.', extra);
  if (status >= 500) return new ApiError('provider_error', name + ' şu anda yanıt veremiyor (' + status + '). Biraz sonra yeniden deneyin.', extra);
  if (status === 400 || status === 422) return new ApiError('bad_request', name + ' isteği reddetti: ' + (msg.slice(0, 200) || status), extra);
  return new ApiError('provider_error', name + ' beklenmeyen bir yanıt verdi (' + status + ').', extra);
}

// ---------- dayanıklı bağlantı ----------
// Node’un kendi bağlantısı her adrese yalnızca 250 ms tanır; telefon interneti gibi geç yanıt veren ağlarda bütün adresler
// denenip “bağlanılamadı” hatası çıkar (nodejs/node#54359). Süre uzatılır, önce IPv4 denenir. Yine kurulamazsa aynı istek
// tarayıcının ağ yolundan (Chromium: sistemin vekil sunucusu ve sertifikalarıyla) gönderilir; çalışan yol sonraki isteklerde başa geçer.
const HAT = /^(ETIMEDOUT|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ENETDOWN|EADDRNOTAVAIL|ENOTFOUND|EAI_\w+|UND_ERR_CONNECT_TIMEOUT|CERT_\w+|UNABLE_TO_\w+|SELF_SIGNED\w*|DEPTH_ZERO\w*|ERR_(TLS|SSL)_\w+|ERR_TIMED_OUT|ERR_(NAME|INTERNET|ADDRESS|NETWORK|PROXY|TUNNEL|CERT|SSL|DNS|SOCKS)_\w+|ERR_CONNECTION_(REFUSED|TIMED_OUT|FAILED))$/;
const KOPMA = /^(ECONNRESET|EPIPE|UND_ERR_SOCKET|ERR_CONNECTION_(ABORTED|RESET|CLOSED)|ERR_EMPTY_RESPONSE)$/;
function agKodu(e) {
  const l = [e, e && e.cause, ...((e && e.cause && e.cause.errors) || []), ...((e && e.errors) || [])];
  for (const x of l) { const c = x && typeof x.code === 'string' && x.code; if (c) return c; }
  const m = /net::(ERR_\w+)/.exec(String((e && e.message) || '')); return m ? m[1] : '';
}
// Ekranda ve raporda görünen kısa kod: iki yol da denendiyse ikisinin kodu.
const agMetni = (e) => [agKodu(e), e && e.yedek].filter(Boolean).join(' / ');
function agAyari() {
  try { const net = require('net'); if (net.setDefaultAutoSelectFamilyAttemptTimeout) net.setDefaultAutoSelectFamilyAttemptTimeout(2500); require('dns').setDefaultResultOrder('ipv4first'); } catch (e) { /* eski sürüm: varsayılanla sürer */ }
}
function createFetch({ node, tarayici, log, bekleMs = 5000 }) {
  const yollar = [['node', node], ['tarayici', tarayici]].filter((y) => y[1]), iyi = new Set(); let ilk = 0;
  const f = async (url, init) => {
    const o = init || {}, guvenli = !o.method || /^(GET|HEAD)$/i.test(o.method); let ad = ''; try { ad = new URL(String(url)).hostname; } catch (e) { /* adres okunamadı */ }
    if (yollar.length < 2 || o.redirect === 'manual') return yollar[0][1](url, init);  // tarayıcı yolu yönlendirme başlığını vermez
    const a = ilk, b = 1 - a, t0 = Date.now(), git = async (i) => { const r = await yollar[i][1](url, init); iyi.add(i + ad); return r; };
    try { return await git(a); } catch (e) {
      const k = agKodu(e);
      if (o.signal && o.signal.aborted) { if (Date.now() - t0 >= bekleMs && !iyi.has(a + ad)) ilk = b; throw e; }  // bu yoldan hiç yanıt gelmemişken süre dolduysa sıradaki istek öbür yoldan başlar
      if (!(HAT.test(k) || (guvenli && KOPMA.test(k)))) throw e;  // sunucuya ulaşmış bir istek ikinci kez gönderilmez
      if (log) log('bağlantı (' + yollar[a][0] + '): ' + ad + ' ' + k);
      let r; try { r = await git(b); } catch (e2) {
        if (o.signal && o.signal.aborted) throw e2;
        const k2 = agKodu(e2) || String((e2 && e2.message) || '').slice(0, 60); if (log) log('bağlantı (' + yollar[b][0] + '): ' + ad + ' ' + k2);
        try { e.yedek = k2; } catch (x) { /* salt okunur hata */ } throw e;
      }
      ilk = b; return r;
    }
  };
  f.yol = () => yollar[ilk][0];
  return f;
}

module.exports = { ApiError, sleep, extractJson, linkedSignal, classifyHttp, PROVIDER_NAMES, createFetch, agKodu, agMetni, agAyari };
