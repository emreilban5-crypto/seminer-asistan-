'use strict';
// Bilgisayarda çalışan ses: indirme, bütünlük, üretim (sahte ONNX ile) ve çekirdek bağlantısı.
// GitHub Actions'ta en sondaki test GERÇEK modeli indirip gerçek ses üretir.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { createLocalTts, FILES } = require('../core/local-tts');
const { prepText, chunkText, toIds } = require('../core/local-tts/engine');
const { createCore } = require('../core');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'yerel-ses-'));

const { ORT, idx, server } = require('./fakeonnx');
process.env.SEMINER_ORT = ORT;

test('metin hazırlığı: Türkçe etiketi, tırnak ve çizgiler, bölme, bilinmeyen karakter', () => {
  assert.equal(prepText('Atatürk’ün “sözü” – 1920'), '<tr>' + 'Atatürk\'ün "sözü" - 1920.'.normalize('NFKD') + '</tr>');
  assert.equal(prepText('Bitti mi ?'), '<tr>Bitti mi?</tr>');
  const c = chunkText(Array(12).fill('Bu cümle yaklaşık olarak elli karakter uzunluğundadır.').join(' '), 300);
  assert.ok(c.length === 3 && c.every((x) => x.length <= 300), c.map((x) => x.length));
  assert.deepEqual(toIds('A漢b', idx), [35n, 68n]);
});

test('indirme: ilerleme, özet denetimi, yarıda kalınca biten dosyalar korunur, iptal ve silme', async () => {
  const dir = path.join(tmp(), 'm'), o = { fail: (x) => /text_encoder/.test(x) };
  const L = createLocalTts({ dir, fetchImpl: server(o) });
  assert.equal(L.status().installed, false);
  await assert.rejects(L.speak('a', 'F1'), (e) => e.code === 'no_model');
  assert.equal(L.install().running, true); await L._job();
  assert.match(L.status().error, /internetinizi/); assert.equal(L.status().installed, false);
  o.fail = null; o.bozuk = (x) => /vocoder/.test(x); L.install(); await L._job();
  assert.match(L.status().error, /eksik ya da bozuk/);
  o.bozuk = null; o.gets = []; L.install(); await L._job();
  assert.deepEqual(o.gets, ['onnx/vocoder.onnx'], 'yalnızca eksik dosya indi');
  assert.equal(L.status().installed, true); assert.ok(FILES.every((x) => fs.existsSync(path.join(dir, x))));
  fs.writeFileSync(path.join(dir, 'onnx/vocoder.onnx'), 'x'); assert.equal(L.status().installed, false, 'bozulan kurulum fark edilir');
  assert.equal((await L.remove()).installed, false); assert.equal(fs.existsSync(dir), false);
  o.hang = (x) => /LICENSE/.test(x); L.install(); const j = L._job(); await new Promise((r) => setTimeout(r, 50)); L.cancel(); await j;
  assert.deepEqual([L.status().running, L.status().error], [false, '']);
});

test('Türkçe okunuş: sayı, tarih, kısaltma ve işaretler okunduğu gibi yazılır; uzun cümle virgülden bölünür', () => {
  const { okunus, chunkText, duzle } = require('../core/local-tts/engine');
  for (const [a, b] of [['1920’de Sevr imzalandı.', 'bin dokuz yüz yirmide Sevr imzalandı.'], ['II. Dünya Savaşı’ndan sonra MHP’nin kuruluşu ve NATO.', 'İkinci Dünya Savaşından sonra me he penin kuruluşu ve Nato.'], ['XI. yüzyılda, M.Ö. 209 yılında', 'On birinci yüzyılda, milattan önce iki yüz dokuz yılında'],
    ['2.500 kişinin %50’si', 'iki bin beş yüz kişinin yüzde ellisi'], ['1071-1075 arası, 2,5 milyon', 'bin yetmiş bir ile bin yetmiş beş arası, iki virgül beş milyon'], ['Kâşgarlı Mahmud “Dîvân”ı (1072) yazdı', 'Kaşgarlı Mahmud Divanı, bin yetmiş iki, yazdı'], ['16. yüzyılda 3. sırada. 1920. Millet', 'on altıncı yüzyılda üçüncü sırada. bin dokuz yüz yirmi. Millet'], ['I. Murat, TBMM, Hz. Ömer', 'Birinci Murat, te be me me, Hazreti Ömer'], ['1000, 1001, 100., 21', 'bin, bin bir, yüz., yirmi bir'], ['Oğuz Kağan’ın oğlu', 'Oğuz Kağanın oğlu']]) assert.equal(okunus(a), b, a);
  const uzun = 'Bir ' + 'kelime kelime kelime, '.repeat(20) + 'son.'; assert.ok(chunkText(uzun, 180).every((x) => x.length <= 181)); assert.equal(chunkText(uzun, 180).join(' '), uzun); assert.deepEqual(chunkText('Bir. İki. Üç.', 180), ['Bir. İki. Üç.']);
  const p = duzle(Float32Array.from({ length: 4000 }, (_, i) => Math.sin(i / 5) * 0.02), 8000), r = Math.sqrt(p.reduce((n, x) => n + x * x, 0) / p.length); assert.ok(p[0] === 0 && p[3999] === 0 && r > 0.02 && r < 0.1); assert.ok(duzle(new Float32Array([NaN, 1, 1, 1, 1, 1, 1, 1]), 8000).every(Number.isFinite));
  const dir = path.join(__dirname, '..', 'seed', 'packages'); for (const f of fs.readdirSync(dir)) JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).slides.forEach((s) => [s.n, s.e].forEach((t) => { if (t) assert.ok(!/[\d’'"“”()%;:âîû]/.test(okunus(t)), f + ': ' + okunus(t)); }));
});

test('üretim ayrı süreçte: WAV döner, önbelleğe yazılır, anahtar gerekmez; hata ve takılma anlaşılır', async () => {
  const dataDir = tmp(), o = {}, core = createCore({ dataDir, fetchImpl: server(o), localTtsOpts: { jobMs: 1500 } });
  const rpc = async (n, ...a) => { const r = await core.rpc(n, a); return r.ok ? r.value : Promise.reject(r.error); };
  await rpc('localTtsInstall'); await core.localTts._job(); assert.equal((await rpc('localTtsStatus')).installed, true);
  await rpc('settingsSet', { voice: { engine: 'local', local: 'M2' } });
  await assert.rejects(rpc('settingsSet', { voice: { local: '../x' } }), (e) => e.code === 'invalid_argument');
  const n0 = o.n, [a, b] = await Promise.all([rpc('ttsSpeak', { text: 'Merhaba dünya.' }), rpc('ttsSpeak', { text: 'İkinci cümle.', cacheOnly: true })]);
  const w = Buffer.from(a.b64, 'base64');
  assert.equal(w.toString('latin1', 0, 4), 'RIFF'); assert.equal(w.readUInt32LE(24), 8000); assert.ok(a.ms > 1000 && w.readInt16LE(44 + 2 * 4000) > 1000);
  assert.equal(b.cached, false); assert.equal(o.n, n0, 'ağ isteği yok');
  assert.equal((await rpc('ttsSpeak', { text: 'Merhaba dünya.' })).cached, true);
  assert.deepEqual((await rpc('ttsHave', ['Merhaba dünya.', 'yok'])).have, [true, false]);
  await rpc('settingsSet', { voice: { local: 'F1' } }); assert.deepEqual((await rpc('ttsHave', ['Merhaba dünya.'])).have, [false]);
  // hız üretirken uygulanır: her hız ayrı kaydedilir, 1 ile aynı metin karışmaz; beğenilmeyen ses yeniden üretilir
  await rpc('settingsSet', { voice: { local: 'M2' } }); const y = await rpc('ttsSpeak', { text: 'Merhaba dünya.', rate: 0.8 }); assert.ok(y.hiz === 0.8 && !y.cached && y.ms > a.ms * 1.15 && a.hiz === 1);
  assert.deepEqual([(await rpc('ttsHave', ['Merhaba dünya.'], 0.8)).have[0], (await rpc('ttsHave', ['Merhaba dünya.'], 0.9)).have[0], (await rpc('ttsHave', ['Merhaba dünya.'])).have[0]], [true, false, true]);
  assert.equal((await rpc('ttsSpeak', { text: 'Merhaba dünya.', cacheOnly: true, again: true })).cached, false); assert.equal((await rpc('ttsSpeak', { text: 'Merhaba dünya.' })).cached, true);
  // bulut sesi alınamazsa indirilmiş doğal ses devreye girer (robot sese düşülmez); önceden hazırlarken hata bildirilir
  await rpc('settingsSet', { voice: { engine: 'gemini' } }); core.secrets.set('gemini', 'g-anahtar-12345');
  const yd = await rpc('ttsSpeak', { text: 'Bulut kapalı.' }); assert.ok(yd.yedek && yd.ms > 500); await assert.rejects(rpc('ttsSpeak', { text: 'Bulut kapalı.', cacheOnly: true })); await rpc('settingsSet', { voice: { engine: 'local', local: 'F1' } });
  // takılan süreç zaman aşımıyla kapatılır, sonraki istek yeni süreçte çalışır
  core.localTts.stop(); process.env.YAVAS = '1';
  await assert.rejects(rpc('ttsSpeak', { text: 'takıl' }), (e) => e.code === 'timeout'); delete process.env.YAVAS;
  assert.ok((await rpc('ttsSpeak', { text: 'takıl' })).ms > 0);
  // paket yoksa sebep mesajda görünür
  core.localTts.stop(); process.env.SEMINER_ORT = 'olmayan-paket';
  await assert.rejects(rpc('ttsSpeak', { text: 'yeni metin' }), (e) => e.code === 'local_tts' && /olmayan-paket/.test(e.message));
  process.env.SEMINER_ORT = ORT;
  await rpc('localTtsRemove'); assert.equal((await rpc('settingsGet')).settings.voice.engine, 'gemini');
});

test('GERÇEK model: indir ve Türkçe konuşma üret (yalnızca GitHub Actions)', { skip: (!process.env.GITHUB_ACTIONS || process.platform === 'darwin') && 'yalnızca CI (Linux, Windows)', timeout: 420000 }, async (t) => {
  delete process.env.SEMINER_ORT;
  const L = createLocalTts({ dir: path.join(tmp(), 'm') });
  const tm = setTimeout(() => L.cancel(), 200000);  // yavaş indirme kurulum üretimini engellemesin
  L.install(); if (L._job()) await L._job(); clearTimeout(tm);
  if (!L.status().installed) { t.skip('model indirilemedi: ' + L.status().error); return; }
  const mb = FILES.reduce((n, x) => n + fs.statSync(path.join(L._dir, x)).size, 0) / 1048576;
  for (const v of ['F1', 'M1']) {
    const t0 = Date.now(), w = await L.speak('Merhaba! Bugünkü seminerimizde Kurtuluş Savaşı’nın dönüm noktalarını, 1920 yılında yaşananları birlikte dinleyeceğiz.', v);
    const rate = w.readUInt32LE(24), n = (w.length - 44) / 2, sec = n / rate; let s = 0; for (let i = 44; i < w.length; i += 2) s += (w.readInt16LE(i) / 32768) ** 2;
    const rms = Math.sqrt(s / n);
    console.log(`GERCEK SES ${v}: ${sec.toFixed(1)} sn ses, ${((Date.now() - t0) / 1000).toFixed(1)} sn'de üretildi, ${rate} Hz, rms ${rms.toFixed(3)}, model ${mb.toFixed(0)} MB, ${process.platform}`);
    assert.ok(sec > 4 && sec < 20, 'süre ' + sec); assert.ok(rms > 0.01 && rms < 0.5, 'rms ' + rms);
  }
  L.stop();
});
