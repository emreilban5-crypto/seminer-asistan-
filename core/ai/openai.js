'use strict';
// OpenAI Responses API bağdaştırıcısı (POST /v1/responses). Anahtar yalnızca bu süreçte kullanılır.
const { ApiError } = require('./util');

const id = 'openai';
const label = 'OpenAI';
const defaults = {
  baseUrl: 'https://api.openai.com',
  models: { quick: 'gpt-6-luna', default: 'gpt-6.2-sol', complex: 'gpt-6.3-astra' },
  stt: 'gpt-transcribe',
  keyUrl: 'https://platform.openai.com/api-keys',
};

function headers(key) { return { Authorization: 'Bearer ' + key }; }

// ctx: {model, input, system, json, webSearch, maxTokens}
function buildRequest(ctx, cfg) {
  const body = {
    model: ctx.model,
    input: typeof ctx.input === 'string' ? ctx.input : ctx.input.map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content) })),
    max_output_tokens: ctx.maxTokens,
    store: false,
  };
  if (ctx.system) body.instructions = ctx.system;
  if (ctx.webSearch) {
    body.tools = [{ type: 'web_search' }];
    body.tool_choice = 'auto';
  } else if (ctx.json && ctx.jsonMode !== false) {
    body.text = { format: { type: 'json_object' } };
    // OpenAI JSON kipi, istemde "JSON" sözcüğü geçmezse isteği reddeder.
    if (!/json/i.test(JSON.stringify(body.input) + (body.instructions || ''))) body.instructions = (body.instructions ? body.instructions + '\n' : '') + 'Yanıtı yalnızca geçerli JSON olarak ver.';
  }
  return { url: cfg.baseUrl.replace(/\/+$/, '') + '/v1/responses', headers: { 'Content-Type': 'application/json', ...headers(cfg.key) }, body };
}

// Yanıttan metin, kaynaklar ve durum bilgisini çıkarır.
function parseResponse(j) {
  if (!j || typeof j !== 'object') throw new ApiError('provider_error', 'OpenAI’dan geçersiz yanıt geldi.');
  if (j.error) throw new ApiError('provider_error', 'OpenAI hata döndürdü: ' + String(j.error.message || '').slice(0, 200));
  const out = Array.isArray(j.output) ? j.output : [];
  let text = '', refusal = '';
  const sources = [], seen = new Set();
  for (const it of out) {
    if (!it || it.type !== 'message' || !Array.isArray(it.content)) continue;
    for (const c of it.content) {
      if (c.type === 'output_text' && typeof c.text === 'string') {
        text += (text ? '\n' : '') + c.text;
        for (const a of c.annotations || []) {
          if (a && a.type === 'url_citation' && a.url && !seen.has(a.url)) { seen.add(a.url); sources.push({ url: String(a.url), title: String(a.title || '') }); }
        }
      } else if (c.type === 'refusal' && typeof c.refusal === 'string') refusal += c.refusal;
    }
  }
  const truncated = j.status === 'incomplete' && j.incomplete_details && j.incomplete_details.reason === 'max_output_tokens';
  const filtered = j.status === 'incomplete' && j.incomplete_details && j.incomplete_details.reason === 'content_filter';
  return { text: text.trim(), sources, truncated: !!truncated, blocked: !!filtered || (!text && !!refusal), refusal };
}

async function listModels(cfg, fetchImpl, signal) {
  const r = await fetchImpl(cfg.baseUrl.replace(/\/+$/, '') + '/v1/models', { headers: headers(cfg.key), signal });
  return r;
}
function modelIdsFrom(j) {
  return (j && Array.isArray(j.data) ? j.data : []).map((m) => String(m.id || '')).filter(Boolean).sort();
}

// Ses kaydını yazıya çevirir (çok parçalı form). Yanıt: {text}
function buildTranscribe(ctx, cfg) {
  const fd = new FormData();
  fd.append('file', new Blob([ctx.audio], { type: ctx.mime || 'audio/webm' }), 'ses.' + (/ogg/.test(ctx.mime || '') ? 'ogg' : /mp4|m4a/.test(ctx.mime || '') ? 'm4a' : /wav/.test(ctx.mime || '') ? 'wav' : 'webm'));
  fd.append('model', ctx.model);
  if (/^gpt-transcribe/.test(ctx.model)) fd.append('languages[]', ctx.lang || 'tr'); else fd.append('language', ctx.lang || 'tr');
  return { url: cfg.baseUrl.replace(/\/+$/, '') + '/v1/audio/transcriptions', headers: headers(cfg.key), form: fd };
}
function parseTranscribe(j) {
  const t = j && typeof j.text === 'string' ? j.text.trim() : '';
  return { text: t };
}

module.exports = { id, label, defaults, buildRequest, parseResponse, listModels, modelIdsFrom, buildTranscribe, parseTranscribe, headers };
