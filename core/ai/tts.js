'use strict';
// Bulut sesi (konuşma sentezi): Google Gemini konuşma modelleri.
// Belgelenen yol Interactions API'dir (POST /v1beta/interactions). Bu yol 404/400 verirse eski generateContent
// biçimi (responseModalities: AUDIO) yedek olarak denenir. İkisinin de yanıtı aynı ayrıştırıcıdan geçer.
// OpenAI'ın /v1/audio/speech modelleri 6 Ocak 2027'de kapatılacağı için bilerek eklenmedi.

const MODEL = 'gemini-3.8-flash-tts';
const VOICES = ['Zephyr', 'Puck', 'Charon', 'Kore', 'Fenrir', 'Leda', 'Orus', 'Aoede', 'Callirrhoe', 'Autonoe', 'Enceladus', 'Iapetus', 'Umbriel', 'Algieba', 'Despina', 'Erinome', 'Algenib', 'Rasalgethi', 'Laomedeia', 'Achernar', 'Alnilam', 'Schedar', 'Gacrux', 'Pulcherrima', 'Achird', 'Zubenelgenubi', 'Vindemiatrix', 'Sadachbia', 'Sadaltager', 'Sulafat'];
const DEFAULT_VOICE = 'Kore';
// Anlatım üslubu: metin olduğu gibi okunur, üslup ayrı bir alanda verilir.
const STYLE = 'Warm, calm and engaging, like a good teacher telling a story to teenagers. Natural pace, clear Turkish pronunciation.';
const MAX_AUDIO_B64 = 28 * 1024 * 1024;

const modelPath = (m) => 'models/' + encodeURIComponent(String(m).replace(/^models\//, ''));

function buildInteraction({ text, voice, style, model }, cfg) {
  const content = { type: 'text', text };
  if (style) content.annotations = [{ type: 'speech_metadata', style }];
  return {
    url: cfg.baseUrl.replace(/\/+$/, '') + '/v1beta/interactions',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
    body: {
      model,
      input: [{ type: 'user_input', content: [content] }],
      response_format: { type: 'audio' },
      generation_config: { speech_config: [{ voice }] },
    },
  };
}

function buildGenerateContent({ text, voice, style, model }, cfg) {
  return {
    url: cfg.baseUrl.replace(/\/+$/, '') + '/v1beta/' + modelPath(model) + ':generateContent',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.key },
    body: {
      contents: [{ role: 'user', parts: [{ text: style ? style + '\n\n' + text : text }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } } } },
    },
  };
}

// Yanıtın içinde ses verisini arar: Interactions ({type:'audio', data}) ya da generateContent ({inlineData}).
function findAudio(node, depth) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (typeof node.data === 'string' && node.type === 'audio') return { b64: node.data, mime: String(node.mime_type || node.mimeType || '') };
  const inl = node.inlineData || node.inline_data;
  if (inl && typeof inl.data === 'string' && /^audio\//i.test(String(inl.mimeType || inl.mime_type || ''))) return { b64: inl.data, mime: String(inl.mimeType || inl.mime_type) };
  const kids = Array.isArray(node) ? node : Object.values(node);
  for (const k of kids) { const r = findAudio(k, depth + 1); if (r) return r; }
  return null;
}

function wavHeader(dataLen, rate) {
  const b = Buffer.alloc(44);
  b.write('RIFF', 0); b.writeUInt32LE(36 + dataLen, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(dataLen, 40);
  return b;
}

// {b64, mime} → {mime:'audio/wav', b64}. WAV ise olduğu gibi geçer; ham PCM (16 bit, tek kanal) ise başlık eklenir.
function toWav(a) {
  if (!a || typeof a.b64 !== 'string' || !a.b64) return null;
  if (a.b64.length > MAX_AUDIO_B64) return null;
  const buf = Buffer.from(a.b64, 'base64');
  if (buf.length < 64) return null;
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WAVE') return { mime: 'audio/wav', b64: a.b64 };
  const m = /rate=(\d{4,6})/i.exec(a.mime || '');
  const rate = m ? Math.min(96000, Math.max(8000, +m[1])) : 24000;
  return { mime: 'audio/wav', b64: Buffer.concat([wavHeader(buf.length - (buf.length % 2), rate), buf.subarray(0, buf.length - (buf.length % 2))]).toString('base64') };
}

function parseAudio(j) { return toWav(findAudio(j, 0)); }

// WAV süresi (ms): 16 bit tek kanal varsayılır; başlıktaki örnekleme hızı okunur, bozuksa 24 kHz alınır.
function wavMs(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 44) return 0;
  let rate = buf.readUInt32LE(24);
  if (!(rate >= 8000 && rate <= 96000)) rate = 24000;
  return Math.round((buf.length - 44) / (rate * 2) * 1000);
}

module.exports = { MODEL, VOICES, DEFAULT_VOICE, STYLE, buildInteraction, buildGenerateContent, parseAudio, toWav, findAudio, wavMs };
