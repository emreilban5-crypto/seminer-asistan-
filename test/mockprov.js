'use strict';
// Sahte sağlayıcı sunucusu: OpenAI (responses, models, transcriptions), Gemini (generateContent, models) ve oEmbed.
const http = require('http');

function routeOf(m, u) {
  if (m === 'POST' && u === '/v1/responses') return 'openai.responses';
  if (m === 'GET' && u === '/v1/models') return 'openai.models';
  if (m === 'POST' && u === '/v1/audio/transcriptions') return 'openai.transcribe';
  if (m === 'POST' && u === '/v1beta/interactions') return 'gemini.interactions';
  if (m === 'POST' && /^\/v1beta\/models\/[^/]+:generateContent$/.test(u)) return 'gemini.generate';
  if (m === 'GET' && /^\/v1beta\/models(\?|$)/.test(u)) return 'gemini.models';
  if (m === 'GET' && /^\/oembed\?/.test(u)) return 'oembed';
  return 'unknown';
}

const send = (res, status, obj, headers) => {
  const body = typeof obj === 'string' ? obj : JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json', ...(headers || {}) });
  res.end(body);
};

function createMock() {
  const state = { reqs: [], script: {} };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks);
    let json = null; try { json = JSON.parse(raw.toString('utf8')); } catch (e) { /* çok parçalı olabilir */ }
    const entry = { method: req.method, url: req.url, headers: req.headers, raw, json, route: routeOf(req.method, req.url) };
    state.reqs.push(entry);
    const q = state.script[entry.route] || [];
    const h = q.length > 1 ? q.shift() : q[0];
    if (!h) return send(res, 500, { error: { message: 'betik yok: ' + entry.route } });
    await h(req, res, entry);
  });
  const api = {
    state, server,
    listen: () => new Promise((r) => server.listen(0, '127.0.0.1', () => { api.url = 'http://127.0.0.1:' + server.address().port; r(api.url); })),
    close: () => new Promise((r) => { server.closeAllConnections && server.closeAllConnections(); server.close(r); }),
    on(route, ...handlers) { state.script[route] = handlers; return api; },
    reset() { state.reqs.length = 0; state.script = {}; },
    reqs: (route) => state.reqs.filter((r) => !route || r.route === route),
  };
  return api;
}

// --- hazır yanıt üreticileri ---
const oaText = (text, extra) => (req, res) => send(res, 200, { id: 'resp_1', status: 'completed', output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: [], ...(extra && extra.content) }] }], ...(extra && extra.top) });
const oaSearch = (text, cites) => (req, res) => send(res, 200, { status: 'completed', output: [{ type: 'web_search_call', id: 'ws_1', status: 'completed', action: { type: 'search', query: 'x' } }, { type: 'message', role: 'assistant', content: [{ type: 'output_text', text, annotations: cites.map((c) => ({ type: 'url_citation', url: c.url, title: c.title, start_index: 0, end_index: 1 })) }] }] });
const oaIncomplete = (partial) => (req, res) => send(res, 200, { status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text: partial }] }] });
const gmText = (text, extra) => (req, res) => send(res, 200, { candidates: [{ content: { role: 'model', parts: [{ text }] }, finishReason: 'STOP', ...(extra || {}) }] });
const err = (status, obj, headers) => (req, res) => send(res, status, obj, headers);
const slow = (ms, then) => async (req, res, e) => { await new Promise((r) => setTimeout(r, ms)); if (!res.destroyed) await then(req, res, e); };
const drop = () => (req, res) => { req.socket.destroy(); };

module.exports = { createMock, send, oaText, oaSearch, oaIncomplete, gmText, err, slow, drop };
