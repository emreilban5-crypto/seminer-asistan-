'use strict';
// Arayüz dosyalarını yalnızca bu bilgisayardan (127.0.0.1) sunan küçük sunucu.
// file:// yerine HTTP kullanılır: YouTube gömme (hata 153) ve kalıcı yerel depolama için gerçek bir adres gerekir.
const http = require('http');
const fs = require('fs');
const path = require('path');

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
};

const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "media-src 'self' blob: data:",
  "font-src 'self' data:",
  "connect-src 'self'",
  'frame-src https://www.youtube-nocookie.com https://www.youtube.com',
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

// extraRoutes(req, res): true döndürürse istek ele alınmıştır (yalnızca testlerde köprü uçları için kullanılır).
function createStaticServer({ root, extraHeaders, extraRoutes }) {
  const base = path.resolve(root);
  let port = 0;
  const server = http.createServer((req, res) => {
    const fail = (code) => { res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(); };
    const host = String(req.headers.host || '');
    if (host !== '127.0.0.1:' + port && host !== 'localhost:' + port) return fail(421);
    if (extraRoutes && extraRoutes(req, res)) return;
    if (req.method !== 'GET' && req.method !== 'HEAD') return fail(405);
    let p;
    try { p = decodeURIComponent(String(req.url || '/').split('?')[0].split('#')[0]); } catch (e) { return fail(400); }
    if (p.includes('\0')) return fail(400);
    if (p === '/') p = '/index.html';
    const file = path.resolve(base, '.' + path.posix.normalize(p));
    if (file !== base && !file.startsWith(base + path.sep)) return fail(403);
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) return fail(404);
      const headers = {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Content-Length': st.size, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': CSP, ...(extraHeaders || {}),
      };
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
    });
  });
  return {
    server,
    // preferred: tercih edilen kapı (kalıcı yerel depolama için sabit adres); doluysa rastgele bir kapı alınır.
    listen(preferred) {
      return new Promise((resolve, reject) => {
        const tryPort = (n, fallback) => {
          const onErr = (e) => { if (e.code === 'EADDRINUSE' && fallback) tryPort(0, false); else reject(e); };
          server.once('error', onErr);
          server.listen(n, '127.0.0.1', () => { server.removeListener('error', onErr); port = server.address().port; resolve({ port, url: 'http://127.0.0.1:' + port + '/', preferred: !preferred || port === preferred }); });
        };
        tryPort(preferred || 0, !!preferred);
      });
    },
    close() { return new Promise((r) => { if (server.closeAllConnections) server.closeAllConnections(); server.close(() => r()); }); },
  };
}

module.exports = { createStaticServer, CSP };
