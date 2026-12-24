'use strict';
// Sistem kontrolü: uygulamanın çalışması için gereken her şeyi tek tek dener ve sonucu sade Türkçe ile söyler.
// Her kontrol {id, title, status: 'ok'|'warn'|'fail'|'skip', detail, hint, ms} döndürür. Anahtar hiçbir çıktıya girmez.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { checkVideos } = require('./video');
const { PROVIDER_NAMES, agMetni } = require('./ai/util');

const HINTS = {
  no_key: 'Ayarlar’dan API anahtarını ekleyin.',
  auth: 'Anahtar yanlış, eksik kopyalanmış ya da iptal edilmiş olabilir. Sağlayıcının sitesinden yeni bir anahtar alıp Ayarlar’a yapıştırın.',
  quota: 'Ücretsiz anahtarda günlük hak dolmuş olabilir; hak her gün Türkiye saatiyle 10.00-11.00 arasında yenilenir. Ücretli hesapta bakiyeyi sağlayıcının sayfasından kontrol edin.',
  rate_limited: 'İstek sınırına takıldı. Bir dakika bekleyip yeniden deneyin.',
  model_not_found: 'Program anahtarınızdaki modelleri sırayla denedi ama hiçbiri açılmadı. Google AI Studio’dan (aistudio.google.com/apikey) yeni bir anahtar alıp Ayarlar’a yapıştırmayı deneyin.',
  network: 'İnternet bağlantınızı, güvenlik duvarını ya da kurum ağındaki vekil sunucuyu (proxy) kontrol edin.',
  timeout: 'Yanıt zamanında gelmedi. İnternetiniz yavaş olabilir; yeniden deneyin.',
  provider_error: 'Sağlayıcı geçici olarak yanıt vermiyor olabilir; biraz sonra yeniden deneyin.',
  bad_request: 'Sağlayıcı isteği kabul etmedi; model adı ya da hesap izinleri uygun olmayabilir.',
  blocked: 'Sağlayıcının içerik süzgecine takıldı; bu deneme için önemli değil, gerçek kullanımda konu metnini gözden geçirin.',
};
const maskSecrets = (s) => String(s == null ? '' : s).replace(/(sk-|AIza|AQ\.)[A-Za-z0-9_-]{6,}/g, '$1***');
const short = (s, n) => maskSecrets(s).replace(/\s+/g, ' ').trim().slice(0, n || 160);

// 1 sn sessiz, 16 kHz, tek kanal WAV: ses tanıma hizmetinin ayakta olup olmadığını ucuza denemek için.
function silentWav(ms) {
  const rate = 16000, n = Math.round(rate * ms / 1000), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

const mb = (n) => (n >= 1073741824 ? (n / 1073741824).toFixed(1) + ' GB' : n < 1024 ? '0 MB' : Math.max(0.1, n / 1048576).toFixed(n >= 10485760 ? 0 : 1) + ' MB');

function createDiag(d) {
  const fetchOf = () => d.fetchImpl || fetch;
  const res = (status, detail, hint, extra) => Object.assign({ status, detail: detail || '', hint: hint || '' }, extra || {});
  const fromErr = (e, status) => res(status || 'fail', (e && e.message) || 'Hata', HINTS[e && e.code] || '', { code: e && e.code, raw: short(e && e.detail, 140) });
  const label = () => PROVIDER_NAMES[d.settings.get().provider] || d.settings.get().provider;

  const checks = [
    {
      id: 'app', title: 'Uygulama ve bilgisayar',
      async run() {
        const a = d.appInfo();
        const line = ['Sürüm ' + (a.version || '?'), a.platform + ' ' + a.arch, 'Electron ' + (a.versions.electron || '—'), 'Node ' + a.versions.node, os.release()].join(' · ');
        if (a.preferred === false) return res('warn', line + ' · yerel kapı: ' + a.port, 'Uygulama her zamanki kapıyı (47821) başka bir program kullandığı için yedek bir kapıyla açıldı. Seçili dönem, ses ve hız gibi tercihler kapanışta unutulabilir. Diğer programı kapatıp uygulamayı yeniden açın.');
        return res('ok', line + (a.port ? ' · yerel kapı: ' + a.port : ''));
      },
    },
    {
      id: 'disk', title: 'Kayıt klasörü ve boş alan',
      async run() {
        const dir = d.dataDir;
        try {
          fs.mkdirSync(dir, { recursive: true });
          const probe = path.join(dir, '.yazma-denemesi-' + process.pid);
          fs.writeFileSync(probe, 'x'); fs.unlinkSync(probe);
        } catch (e) { return res('fail', 'Kayıt klasörüne yazılamıyor: ' + dir, 'Klasörün izinlerini kontrol edin ya da uygulamayı başka bir klasörle başlatın (SEMINER_DATA_DIR).'); }
        let free = null;
        try { const s = fs.statfsSync(dir); free = Number(s.bavail) * Number(s.bsize); } catch (e) { free = null; }
        const c = d.ttsCache ? d.ttsCache.stats() : { files: 0, bytes: 0 };
        const base = 'Yazılabiliyor' + (free != null ? ' · boş alan ' + mb(free) : '') + ' · ses önbelleği ' + c.files + ' dosya, ' + mb(c.bytes) + ' · ' + dir;
        if (free != null && free < 1073741824) return res('warn', base, 'Boş alan az. Önceden hazırlanan sesler seminer başına yaklaşık 30 MB yer tutar; gerekirse Ayarlar’dan ses önbelleğini silin.');
        return res('ok', base);
      },
    },
    {
      id: 'content', title: 'Hazır seminer paketleri',
      async run() {
        let n = 0;
        try { n = d.store.list('packages').length; } catch (e) { return res('fail', 'Paket kayıtları okunamadı.', 'Uygulamayı kapatıp yeniden açın; sürerse kayıt klasöründeki “kayit” klasörünü yedekleyip yeniden kurun.'); }
        return n > 0 ? res('ok', n + ' hazır paket kayıtlı (yerleşik iki konu ayrıca vardır).') : res('warn', 'Kayıtlı hazır paket yok.', 'Uygulamayı kapatıp açın; sürerse programı yeniden kurun. İsterseniz konuları Ayarlar’daki anahtarla kendiniz de hazırlayabilirsiniz.');
      },
    },
    {
      id: 'keys', title: 'API anahtarları',
      async run() {
        const st = d.settings.get(), p = st.provider, hp = d.secrets.has(p), hg = d.secrets.has('gemini');
        const g = hg ? (p === 'gemini' ? 'Google (Gemini) anahtarı kayıtlı.' : 'Google (Gemini) anahtarı da kayıtlı (bulut sesi için).') : 'Google (Gemini) anahtarı yok (yalnızca bulut sesi için gerekir; isteğe bağlı).';
        if (!hp) return res('fail', 'Seçili sağlayıcı: ' + label() + '. Anahtar girilmemiş. ' + g, HINTS.no_key);
        if (!d.secrets.encrypted()) return res('warn', 'Seçili sağlayıcı: ' + label() + '. Anahtar kayıtlı ama bu bilgisayarda şifreleme kullanılamıyor. ' + g, 'Anahtar şifrelenmeden saklanıyor. Bilgisayarı başkalarıyla paylaşıyorsanız işletim sistemi hesabınızı parolayla koruyun.');
        return res('ok', 'Seçili sağlayıcı: ' + label() + '. Anahtar kayıtlı (şifreli saklanıyor). ' + g);
      },
    },
    {
      id: 'net', title: 'İnternet ve sağlayıcıya erişim',
      async run() {
        // Programın bağlandığı adresler tek tek denenir; rapor hangisine ulaşılamadığını ve kısa hata kodunu yazar.
        const st = d.settings.get(), saglayici = [st.provider], UA = { 'User-Agent': 'SeminerAsistani/1.0 (masaustu egitim uygulamasi)' };
        if (d.secrets.has('gemini') && st.provider !== 'gemini') saglayici.push('gemini');
        const L = saglayici.map((p) => ({ ad: PROVIDER_NAMES[p] || p, url: (st.baseUrl && st.baseUrl[p]) || '', ana: true }));
        L.push({ ad: 'Görsel arşivi', url: 'https://commons.wikimedia.org/w/api.php?action=query&meta=siteinfo&format=json' }, { ad: 'Görsel dosyaları', url: 'https://upload.wikimedia.org/robots.txt' });
        if (d.secrets.has('youtube')) L.push({ ad: 'YouTube araması', url: 'https://www.googleapis.com/discovery/v1/apis?name=youtube' });
        await Promise.all(L.map(async (x) => {
          const t0 = Date.now(), ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 25000);
          try { const r = await fetchOf()(x.url, { signal: ctl.signal, headers: UA }); x.ms = Date.now() - t0; try { await r.arrayBuffer(); } catch (e) { /* gövde önemsiz */ } }
          catch (e) { x.hata = short(agMetni(e) || (e && e.name === 'AbortError' && 'zaman aşımı') || (e && e.message), 80); } finally { clearTimeout(tm); }
        }));
        const yok = L.filter((x) => x.hata), out = L.map((x) => (x.hata ? x.ad + ' sunucusuna ulaşılamadı: ' + x.hata : x.ad + ' sunucusuna ulaşıldı (' + x.ms + ' ms)')).join(' · ') + (fetchOf().yol && fetchOf().yol() === 'tarayici' ? ' · yedek bağlantı yolu kullanılıyor' : '');
        if (!yok.length) return res('ok', out);
        if (yok.some((x) => x.ana)) return res('fail', out, (yok.length < L.length ? 'İnternet var ama yapay zekâ sunucusuna ulaşılamıyor. ' : '') + HINTS.network, { code: 'network' });
        return res('warn', out, 'İnternet var ama ' + yok.map((x) => x.ad.toLocaleLowerCase('tr').replace('youtube', 'YouTube')).join(' ve ') + ' bu ağda açılmıyor. Başka bir internetle deneyin ya da görseli ve video bağlantısını kendiniz ekleyin.');
      },
    },
    {
      id: 'text', title: 'Yapay zekâ bağlantısı (anahtar ve model)', needs: ['keys', 'net'],
      async run() {
        let r;
        try { r = await d.ai.test({ timeoutMs: 45000 }); } catch (e) { return fromErr(e); }
        if (!r.ok) return res('fail', r.message || 'Bağlantı kurulamadı.', HINTS[r.code] || '', { code: r.code });
        return res('ok', 'Yanıt alındı' + (r.models && r.models.length ? ' · hesabınızda ' + r.models.length + ' model listelendi' : '') + '.');
      },
    },
    {
      id: 'models', title: 'Hızlı ve güçlü model (paket hazırlama için)', needs: ['keys', 'net'], paid: true,
      async run() {
        const p = d.settings.get().provider, names = { quick: 'Hızlı', complex: 'Güçlü' };
        const one = async (tier) => {
          try {
            const g = await d.ai.run({ id: 'diag-' + tier, input: 'Yalnızca şu JSON nesnesini döndür: {"tamam": true}', opts: { tier, json: true, maxTokens: 2000 }, timeoutMs: 60000 });
            return g && g.value && typeof g.value === 'object' ? { ok: true, model: g.model } : { ok: false, e: { message: 'Yanıt JSON olarak okunamadı.', code: 'invalid_json' } };
          } catch (e) { return { ok: false, e }; }
        };
        const [q, c] = await Promise.all([one('quick'), one('complex')]);
        const bad = [['quick', q], ['complex', c]].filter((x) => !x[1].ok);
        const m = Object.assign({}, d.settings.get().models[p]);
        const say = (t, x) => names[t] + ': ' + x.model + (x.model !== m[t] ? ' (' + m[t] + ' anahtarınızda kullanılamadığı için program bunu seçti)' : '');
        if (!bad.length) return res('ok', say('quick', q) + ' · ' + say('complex', c) + '. İkisi de yanıt verdi.');
        const e = bad[0][1].e;
        return res('fail', bad.map((x) => names[x[0]] + ' model (' + m[x[0]] + '): ' + (x[1].e.message || 'hata')).join(' · '), HINTS[e.code] || '', { code: e.code });
      },
    },
    {
      id: 'search', title: 'Web araması (video bulma için)', needs: ['keys', 'net'], paid: true,
      async run() {
        try {
          const g = await d.ai.run({ id: 'diag-search', input: 'Türkiye’nin başkenti neresidir? Web’de arayarak tek cümleyle yanıtla.', opts: { tier: 'default', webSearch: true, maxTokens: 2000 }, timeoutMs: 90000 });
          return res('ok', 'Arama aracı yanıt verdi' + (g.sources && g.sources.length ? ' (' + g.sources.length + ' kaynak)' : '') + '.');
        } catch (e) {
          return res('warn', e.message || 'Arama başarısız.', (HINTS[e.code] || '') + ' Arama çalışmazsa onay ekranında video bağlantısını elle yapıştırabilirsiniz.', { code: e.code });
        }
      },
    },
    {
      id: 'stt', title: 'Ses tanıma (mikrofonla soru için)', needs: ['keys', 'net'], paid: true,
      async run() {
        if (d.settings.get().mikrofon !== true || d.settings.get().soruAI !== true) return res('ok', 'Mikrofonla soru kapalı; ses kaydı alınmaz ve gönderilmez. Sorular yazılarak sorulur.');
        try {
          await d.ai.transcribe({ audio: silentWav(1000), mime: 'audio/wav' });
          return res('ok', 'Ses tanıma hizmeti yanıt verdi.');
        } catch (e) {
          if (e && e.code === 'empty') return res('ok', 'Ses tanıma hizmeti yanıt verdi (sessiz kayıttan yazı çıkmadı; beklenen budur).');
          return res('warn', e.message || 'Ses tanıma çalışmadı.', (HINTS[e.code] || '') + ' Çalışmazsa Ayarlar’daki “Ses tanıma modeli” adını kontrol edin; sorular yazılarak da sorulabilir.', { code: e.code });
        }
      },
    },
    {
      id: 'tts', title: 'Doğal ses (isteğe bağlı)', needs: ['net'], paid: true,
      async run() {
        const vo = d.settings.get().voice, loc = vo.engine === 'local';
        if (!loc && !d.secrets.has('gemini')) return res('skip', 'Google (Gemini) anahtarı yok; bulut sesi kullanılmayacak, cihaz sesi okur.', 'Daha doğal bir ses için Ayarlar’dan Gemini anahtarı ekleyebilirsiniz.');
        const t0 = Date.now();
        try {
          const g = await d.ai.speak({ text: 'Merhaba, ses denemesi.', fresh: true });
          return res('ok', (loc ? 'Bilgisayardaki ücretsiz ses' : 'Bulut sesi') + ' çalışıyor (' + (loc ? vo.local : vo.name) + ', ' + (g.ms / 1000).toFixed(1) + ' sn ses, ' + (Date.now() - t0) + ' ms).');
        } catch (e) {
          return res('warn', e.message || 'Bulut sesi çalışmadı.', (HINTS[e.code] || '') + ' Çalışmazsa seminer onay ekranından “Ses” listesinde cihaz sesini seçin.', { code: e.code });
        }
      },
    },
    {
      id: 'video', title: 'YouTube video denetimi', needs: ['net'],
      async run() {
        const r = await checkVideos(['https://www.youtube.com/watch?v=jNQXAC9IOwo'], fetchOf());
        const x = r && r[0];
        if (x && x.ok === true) return res('ok', 'YouTube’a ulaşılıyor; video denetimi çalışıyor.');
        if (x && x.ok === false) return res('warn', 'YouTube örnek videoyu bulamadı ya da gömülmesine izin vermedi.', 'Bu bir ağ engeli ya da YouTube kısıtlaması olabilir. Video “Hata 153” derse Ayarlar’daki “YouTube videosu açılmıyorsa” bölümünü kullanın.');
        return res('warn', 'YouTube’a ulaşılamadı; video adayları denetlenemeyecek.', 'İnternet ya da güvenlik duvarı YouTube’u engelliyor olabilir. Video bağlantısı yine de elle girilebilir.');
      },
    },
  ];

  const byId = Object.fromEntries(checks.map((c) => [c.id, c]));

  return {
    list: () => checks.map((c) => ({ id: c.id, title: c.title, paid: !!c.paid })),
    // prev: daha önceki sonuçların {id: durum} özeti; bağımlı kontroller (anahtar, internet) başarısızsa atlanır.
    async run(id, prev) {
      const c = byId[id];
      if (!c) throw Object.assign(new Error('Bilinmeyen kontrol.'), { code: 'bad_request' });
      const p = prev && typeof prev === 'object' ? prev : {};
      const t0 = Date.now();
      for (const n of c.needs || []) {
        if (p[n] === 'fail') return Object.assign({ id, title: c.title, ms: 0 }, res('skip', n === 'keys' ? 'Anahtar girilmediği için denenmedi.' : 'İnternete ulaşılamadığı için denenmedi.', n === 'keys' ? HINTS.no_key : HINTS.network));
      }
      let out;
      try {
        out = await Promise.race([c.run(), new Promise((_, rej) => { const t = setTimeout(() => rej(Object.assign(new Error('Bu kontrol zamanında bitmedi.'), { code: 'timeout' })), 120000); t.unref && t.unref(); })]);
      } catch (e) { out = fromErr(e); }
      return Object.assign({ id, title: c.title, ms: Date.now() - t0 }, out);
    },
  };
}

module.exports = { createDiag, silentWav, maskSecrets };
