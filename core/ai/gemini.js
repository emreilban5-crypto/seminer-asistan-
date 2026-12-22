'use strict';
// Google Gemini API bağdaştırıcısı (POST /v1beta/models/{model}:generateContent).
const { ApiError } = require('./util');
const ttsLib = require('./tts');

const id = 'gemini';
const label = 'Google (Gemini)';
const defaults = {
  baseUrl: 'https://generativelanguage.googleapis.com',
  models: { quick: 'gemini-3.5-flash-lite', default: 'gemini-3.8-flash', complex: 'gemini-4-argon' },
  stt: 'gemini-3.5-transcribe',
  tts: { model: ttsLib.MODEL, voices: ttsLib.VOICES, defaultVoice: ttsLib.DEFAULT_VOICE },
  keyUrl: 'https://aistudio.google.com/apikey',
};

function headers(key) { return { 'x-goog-api-key': key }; }
const modelPath = (m) => 'models/' + encodeURIComponent(String(m).replace(/^models\//, ''));

function buildRequest(ctx, cfg) {
  const msgs = typeof ctx.input === 'string' ? [{ role: 'user', content: ctx.input }] : ctx.input;
  const body = {
    contents: msgs.map((m) => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] })),
    generationConfig: { maxOutputTokens: ctx.maxTokens },
  };
  if (ctx.system) body.systemInstruction = { parts: [{ text: ctx.system }] };
  if (ctx.webSearch) body.tools = [{ google_search: {} }];
  else if (ctx.json && ctx.jsonMode !== false) body.generationConfig.responseMimeType = 'application/json';
  return { url: cfg.baseUrl.replace(/\/+$/, '') + '/v1beta/' + modelPath(ctx.model) + ':generateContent', headers: { 'Content-Type': 'application/json', ...headers(cfg.key) }, body };
}

function parseResponse(j) {
  if (!j || typeof j !== 'object') throw new ApiError('provider_error', 'Google’dan geçersiz yanıt geldi.');
  if (j.error) throw new ApiError('provider_error', 'Google hata döndürdü: ' + String(j.error.message || '').slice(0, 200));
  const pf = j.promptFeedback;
  if (pf && pf.blockReason) return { text: '', sources: [], truncated: false, blocked: true, refusal: String(pf.blockReason) };
  const cand = Array.isArray(j.candidates) ? j.candidates[0] : null;
  if (!cand) return { text: '', sources: [], truncated: false, blocked: false, refusal: '' };
  let text = '';
  const parts = cand.content && Array.isArray(cand.content.parts) ? cand.content.parts : [];
  for (const p of parts) if (p && typeof p.text === 'string' && !p.thought) text += p.text;
  const sources = [], seen = new Set();
  const gm = cand.groundingMetadata;
  if (gm && Array.isArray(gm.groundingChunks)) {
    for (const c of gm.groundingChunks) {
      const w = c && c.web;
      if (w && w.uri && !seen.has(w.uri)) { seen.add(w.uri); sources.push({ url: String(w.uri), title: String(w.title || '') }); }
    }
  }
  const fr = String(cand.finishReason || '');
  return {
    text: text.trim(), sources,
    truncated: fr === 'MAX_TOKENS',
    blocked: /SAFETY|BLOCKLIST|PROHIBITED|SPII|RECITATION/.test(fr) && !text.trim(),
    refusal: fr,
  };
}

async function listModels(cfg, fetchImpl, signal) {
  return fetchImpl(cfg.baseUrl.replace(/\/+$/, '') + '/v1beta/models?pageSize=200', { headers: headers(cfg.key), signal });
}
function modelIdsFrom(j) {
  return (j && Array.isArray(j.models) ? j.models : [])
    .filter((m) => !Array.isArray(m.supportedGenerationMethods) || m.supportedGenerationMethods.includes('generateContent'))
    .map((m) => String(m.name || '').replace(/^models\//, '')).filter(Boolean).sort();
}

// Ses → yazı: önce özel yazıya-çevirme modeli, olmazsa genel metin modeli (istemle).
function buildTranscribe(ctx, cfg) {
  const b64 = Buffer.from(ctx.audio).toString('base64');
  const mime = String(ctx.mime || 'audio/webm').split(';')[0];
  const parts = [{ inlineData: { mimeType: mime, data: b64 } }];
  const body = { contents: [{ role: 'user', parts }] };
  if (ctx.asPrompt) {
    parts.unshift({ text: 'Bu ses kaydındaki Türkçe konuşmayı olduğu gibi yazıya çevir. Yalnızca konuşulan metni döndür; açıklama ekleme.' });
  } else {
    body.generationConfig = { audioTranscriptionConfig: { languageCodes: [ctx.langTag || 'tr-TR'] } };
  }
  return { url: cfg.baseUrl.replace(/\/+$/, '') + '/v1beta/' + modelPath(ctx.model) + ':generateContent', headers: { 'Content-Type': 'application/json', ...headers(cfg.key) }, body };
}
function parseTranscribe(j) {
  const r = parseResponse(j);
  return { text: r.text };
}

module.exports = { id, label, defaults, buildRequest, parseResponse, listModels, modelIdsFrom, buildTranscribe, parseTranscribe, headers };
