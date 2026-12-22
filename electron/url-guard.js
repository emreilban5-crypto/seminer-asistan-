'use strict';
// Güvenlik kuralları. Electron’a bağlı değildir; aynı kurallar testlerde doğrudan denenir.
const YT = new Set(['https://www.youtube-nocookie.com', 'https://www.youtube.com']);
const PRIVATE_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|0\.0\.0\.0|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|169\.254\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|\[.*\])$/i;

function parse(u) { try { return new URL(String(u)); } catch (e) { return null; } }

// Varsayılan tarayıcıda açılabilecek adres: https, kullanıcı adı/parola yok, yerel ya da özel ağ adresi değil.
function isSafeExternal(u) {
  const s = String(u === undefined || u === null ? '' : u);
  if (!s || s.length > 2000) return false;
  const x = parse(s);
  if (!x || x.protocol !== 'https:' || x.username || x.password || !x.hostname) return false;
  // Noktasız adlar ("intranet", "yazici") yerel ağ adresi olabilir; yalnızca tam alan adları ve IPv4 kabul edilir.
  return x.hostname.includes('.') && !PRIVATE_HOST.test(x.hostname);
}

function sameOrigin(u, origin) { const x = parse(u); return !!x && x.origin === origin; }

// İzin kararı. İstek işleyicisi details.requestingUrl ve details.mediaTypes, denetim işleyicisi requestingOrigin
// ve details.mediaType verir. Yalnızca uygulamanın kendi sayfasına mikrofon (görüntü yok) ve tam ekran izni verilir.
function permissionAllowed({ permission, requestingOrigin, details, appOrigin }) {
  const d = details || {};
  const fromUrl = d.requestingUrl ? (parse(d.requestingUrl) || {}).origin : '';
  const org = requestingOrigin || fromUrl || '';
  if (permission === 'media') {
    if (org !== appOrigin) return false;
    if (Array.isArray(d.mediaTypes)) return d.mediaTypes.length > 0 && d.mediaTypes.every((t) => t === 'audio');
    return d.mediaType !== 'video';
  }
  if (permission === 'fullscreen') return org === appOrigin || YT.has(org);
  return false;
}

// YouTube gömme isteğine ayarlardaki Referer değerini yazar (yalnızca "embed" çerçeve isteğine).
function rewriteReferer(details, referer) {
  const h = Object.assign({}, (details && details.requestHeaders) || {});
  const isEmbed = /^https:\/\/www\.youtube(-nocookie)?\.com\/embed\//.test(String((details && details.url) || ''));
  const frameLike = !details || !details.resourceType || details.resourceType === 'subFrame';
  if (referer && isEmbed && frameLike) {
    for (const k of Object.keys(h)) if (k.toLowerCase() === 'referer') delete h[k];
    h.Referer = referer;
  }
  return h;
}

module.exports = { isSafeExternal, sameOrigin, permissionAllowed, rewriteReferer };
