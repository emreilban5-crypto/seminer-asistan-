'use strict';
// YouTube bağlantılarını gerçekten var mı diye denetler (oEmbed; anahtar gerekmez).
// ok: true  → video var ve gömülebilir; false → yok/gömülemez; null → denetlenemedi (çevrimdışı vb.)
const ID_RE = /(?:youtu\.be\/|[?&]v=|\/embed\/)([\w-]{11})(?![\w-])/;

const { agMetni } = require('./ai/util');
function videoId(u) { const m = ID_RE.exec(String(u || '')); return m ? m[1] : ''; }

async function checkOne(url, fetchImpl, timeoutMs, base) {
  const id = videoId(url);
  if (!id) return { url, ok: false };
  const watch = 'https://www.youtube.com/watch?v=' + id;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r = await fetchImpl((base || 'https://www.youtube.com') + '/oembed?format=json&url=' + encodeURIComponent(watch), { signal: ctl.signal });
    if (r.status === 200) {
      const j = await r.json().catch(() => ({}));
      return { url: watch, ok: true, title: String(j.title || ''), author: String(j.author_name || '') };
    }
    if (r.status === 401 || r.status === 403 || r.status === 404) return { url, ok: false };
    return { url, ok: null };
  } catch (e) { return { url, ok: null }; } finally { clearTimeout(t); }
}

async function checkVideos(urls, fetchImpl, opts) {
  const list = (Array.isArray(urls) ? urls : []).slice(0, 8).map(String);
  return Promise.all(list.map((u) => checkOne(u, fetchImpl, (opts && opts.timeoutMs) || 20000, opts && opts.base)));
}

// --- YouTube Data API v3 ile arama (ücretsiz anahtar; günde 100 arama) ---
const TRUST = /\btrt\b|üniversite|university|türk tarih kurumu|\bttk\b|bakanlığı|müze|atatürk araştırma|anadolu ajansı|diyanet|yunus emre|belgesel|akademi/i;
const low = (s) => String(s || '').toLocaleLowerCase('tr');
function isoMinutes(d) { const m = /^P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/.exec(String(d || '')); return m ? (+(m[1] || 0)) * 1440 + (+(m[2] || 0)) * 60 + (+(m[3] || 0)) + (+(m[4] || 0)) / 60 : 0; }
const unesc = (s) => String(s || '').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
function ytError(status, j) {
  const e = (j && j.error) || {}, rs = JSON.stringify([e.errors, e.details, e.status]) + ' ' + String(e.message || '');
  const mk = (code, m) => Object.assign(new Error(m), { code, status, detail: String(e.message || '').slice(0, 300) });
  if (/accessNotConfigured|SERVICE_DISABLED|has not been used|is disabled/i.test(rs)) return mk('auth', 'Bu anahtarın projesinde “YouTube Data API v3” açık değil. Google Cloud’da etkinleştirip birkaç dakika sonra yeniden deneyin.');
  if (/quotaExceeded|rateLimitExceeded|RESOURCE_EXHAUSTED/i.test(rs) || status === 429) return mk('quota', 'YouTube’un günlük ücretsiz arama hakkı doldu; yarın yeniden deneyin ya da bağlantıyı elle yapıştırın.');
  if (status === 400 || status === 401 || status === 403) return mk('auth', 'YouTube anahtarı kabul edilmedi. Ayarlar’daki “Ücretsiz video araması” anahtarını kontrol edin.');
  return mk('provider_error', 'YouTube araması yapılamadı (' + status + ').');
}
async function ytGet(path, params, key, fetchImpl, base, ikinci) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 30000);
  try {
    let r, raw;
    // Anahtar adres yerine başlıkta gider; adres günlüğe düşse bile anahtar görünmez.
    try { r = await fetchImpl((base || 'https://www.googleapis.com') + '/youtube/v3/' + path + '?' + new URLSearchParams(params), { headers: { 'x-goog-api-key': key }, signal: ctl.signal }); raw = await r.text(); }
    catch (e) {
      if (!ikinci && !ctl.signal.aborted) return await ytGet(path, params, key, fetchImpl, base, true);  // kopan bağlantıda bir kez daha
      const k = agMetni(e); throw ctl.signal.aborted ? Object.assign(new Error('Bağlantı yavaş olduğu için YouTube zamanında yanıt vermedi. Yeniden deneyin.'), { code: 'timeout' })
        : Object.assign(new Error('YouTube’a ulaşılamadı. İnternet bağlantınızı kontrol edip yeniden deneyin.' + (k ? ' (' + k + ')' : '')), { code: 'network' });
    }
    let j = null; try { j = JSON.parse(raw); } catch (e) { /* metin */ }
    if (!r.ok || !j) throw ytError(r.status, j);
    return j;
  } finally { clearTimeout(t); }
}
async function searchVideos(topic, key, fetchImpl, base) {
  if (!key) throw Object.assign(new Error('YouTube arama anahtarı girilmemiş.'), { code: 'no_key' });
  const s = await ytGet('search', { part: 'snippet', type: 'video', q: topic, maxResults: '25', videoEmbeddable: 'true', videoDuration: 'medium', relevanceLanguage: 'tr', regionCode: 'TR', safeSearch: 'strict' }, key, fetchImpl, base);
  const ids = (s.items || []).map((x) => x && x.id && x.id.videoId).filter((x) => /^[\w-]{11}$/.test(x || ''));
  if (!ids.length) return [];
  const d = await ytGet('videos', { part: 'snippet,contentDetails,status', id: ids.join(',') }, key, fetchImpl, base);
  const words = [...new Set(low(topic).split(/[^\p{L}\d]+/u).filter((w) => w.length > 3))];
  return (d.items || []).map((v) => {
    const sn = v.snippet || {}, min = isoMinutes((v.contentDetails || {}).duration), hay = low(sn.title + ' ' + sn.description);
    const lang = String(sn.defaultAudioLanguage || sn.defaultLanguage || '');
    // YouTube'un ilgi sırası temel alınır; güvenilir kanal, konu sözcükleri ve 3-12 dakika öne geçirir.
    const score = -ids.indexOf(v.id) * 0.4 + (TRUST.test(sn.channelTitle || '') ? 6 : 0) + (min >= 3 && min <= 12.5 ? 4 : 0) + (words.length ? 5 * words.filter((w) => hay.includes(w.slice(0, 6))).length / words.length : 0) + (/^tr/i.test(lang) ? 2 : lang ? -5 : 0);
    return { id: v.id, ok: /^[\w-]{11}$/.test(v.id || '') && (v.status || {}).embeddable !== false && !((v.contentDetails || {}).contentRating || {}).ytRating && min >= 2 && min <= 20.5, score, minutes: Math.round(min), title: unesc(sn.title).slice(0, 200), channel: unesc(sn.channelTitle).slice(0, 100) };
  }).filter((v) => v.ok).sort((a, b) => b.score - a.score).slice(0, 10)
    .map((v) => ({ url: 'https://www.youtube.com/watch?v=' + v.id, title: v.title, channel: v.channel, minutes: v.minutes, why: v.minutes + ' dk' + (TRUST.test(v.channel) ? ' · kurumsal kanal' : '') }));
}

module.exports = { checkVideos, videoId, searchVideos };
