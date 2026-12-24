'use strict';
// L: yerel sunucu güvenliği ve CSP (gerçek tarayıcıda) · M: Gemini yolu (ayar, paket, video, soru, sesli soru)
const http = require('http');
const fs = require('fs');
const path = require('path');

module.exports = async function (T) {
  const { ok, ONLY, txt, waitTag, waitTxt, readJson, KEY, chromium, flags, speechWav, newCtx, open } = T;
  if (!['L', 'M'].some((x) => ONLY.includes(x))) return;
  const w = T.w, p = T.p;
  const req = (opts, body) => new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port: w.port, ...opts }, (res) => { const ch = []; res.on('data', (c) => ch.push(c)); res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(ch) })); });
    r.on('error', reject); if (body) r.write(body); r.end();
  });

  if (ONLY.includes('L')) {
    const r1 = await req({ path: '/' }), csp = String(r1.headers['content-security-policy'] || '');
    ok('L ana sayfa 200; CSP, nosniff ve no-store başlıkları var', r1.status === 200 && r1.headers['x-content-type-options'] === 'nosniff' && r1.headers['cache-control'] === 'no-store' && /default-src 'none'/.test(csp) && /frame-ancestors 'none'/.test(csp), r1.headers);
    ok('L CSP: betiklerde unsafe-inline ve unsafe-eval yok; yalnızca YouTube çerçevelenebilir', !/script-src[^;]*unsafe/.test(csp) && /frame-src https:\/\/www\.youtube-nocookie\.com https:\/\/www\.youtube\.com(;|$)/.test(csp) && /connect-src 'self'(;|$)/.test(csp), csp);
    const bad = ['/../core/index.js', '/%2e%2e/core/index.js', '/..%2fcore%2findex.js', '/renderer/../../core/index.js', '/%2e%2e%2f%2e%2e%2fcore/index.js', '//core/index.js', '/..\\core\\index.js', '/%00', '/%E0%A4%A', '/seminer-pdf.json/../../core/store.js'];
    const res = [];
    for (const u of bad) { const r = await req({ path: u }); res.push([u, r.status, r.body.toString('utf8').includes('createCore')]); }
    ok('L klasör dışına çıkma denemeleri dosya sızdırmıyor (400/403/404)', res.every((x) => [400, 403, 404].includes(x[1]) && !x[2]), res);
    const hosts = [];
    for (const h of ['evil.example.com', 'evil.example.com:' + w.port, '127.0.0.1:1', '[::1]:' + w.port]) { const r = await req({ path: '/', headers: { Host: h } }); hosts.push([h, r.status]); }
    // Host başlığı hiç yoksa (HTTP/1.0) da reddedilir
    const noHost = await new Promise((resolve) => { const sock = require('net').connect(w.port, '127.0.0.1', () => sock.write('GET / HTTP/1.0\r\n\r\n')); let b = ''; sock.on('data', (c) => { b += c; }); sock.on('close', () => resolve(b)); sock.on('error', () => resolve(b)); });
    hosts.push(['(başlık yok)', Number((/^HTTP\/1\.\d (\d+)/.exec(noHost) || [])[1])]);
    ok('L yanlış Host başlığı (DNS yeniden bağlama) 421 ile reddedilir', hosts.every((x) => x[1] === 421), hosts);
    const okHost = await req({ path: '/', headers: { Host: 'localhost:' + w.port } });
    ok('L localhost:kapı adresi de kabul edilir', okHost.status === 200, okHost.status);
    const meths = [];
    for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) { const r = await req({ path: '/index.html', method: m }, m === 'POST' || m === 'PUT' ? '{}' : null); meths.push([m, r.status]); }
    ok('L GET/HEAD dışındaki yöntemler 405', meths.every((x) => x[1] === 405), meths);
    const hd = await req({ path: '/', method: 'HEAD' });
    ok('L HEAD isteği gövdesiz 200', hd.status === 200 && hd.body.length === 0 && Number(hd.headers['content-length']) > 1000, [hd.status, hd.body.length]);
    const nf = await req({ path: '/yok.html' });
    ok('L olmayan dosya 404', nf.status === 404);
    const js = await req({ path: '/app.js' });
    ok('L betik doğru türle sunuluyor', /javascript/.test(js.headers['content-type']) && js.status === 200, js.headers['content-type']);

    // gerçek tarayıcıda CSP: eklenen satır içi betik, dış ağ, eval ve yabancı çerçeve engellenir
    const pc = await T.ctx.newPage();
    try {
      await pc.goto(w.url); await pc.waitForSelector('.wkc');
      const out = await pc.evaluate(async () => {
        window.__csp.length = 0; const o = {};
        const s = document.createElement('script'); s.textContent = 'window.__injected = 1'; document.head.appendChild(s);
        await new Promise((r) => setTimeout(r, 100)); o.inline = window.__injected === 1;
        try { o.ext = await fetch('https://example.com/').then(() => 'açık', () => 'engellendi'); } catch (e) { o.ext = 'engellendi'; }
        try { o.evalOk = !!new Function('return 1')(); } catch (e) { o.evalOk = false; }
        const f = document.createElement('iframe'); f.src = 'https://example.org/'; document.body.appendChild(f);
        const im = new Image(); im.src = 'https://example.org/x.png';
        await new Promise((r) => setTimeout(r, 400));
        o.csp = window.__csp.map((x) => x.split(' ')[0]);
        o.ls = typeof require + typeof process + typeof module;
        return o;
      });
      ok('L tarayıcıda: eklenen satır içi betik çalışmadı', out.inline === false, out);
      ok('L tarayıcıda: dış siteye istek (fetch) engellendi', out.ext === 'engellendi', out.ext);
      ok('L tarayıcıda: eval/new Function engellendi', out.evalOk === false);
      ok('L tarayıcıda: yabancı çerçeve ve dış görsel engellendi, ihlaller kaydedildi', out.csp.some((x) => /frame-src/.test(x)) && out.csp.some((x) => /img-src/.test(x)) && out.csp.some((x) => /connect-src/.test(x)) && out.csp.some((x) => /script-src/.test(x)), out.csp);
      ok('L sayfada Node nesneleri (require/process/module) yok', out.ls === 'undefinedundefinedundefined', out.ls);
    } finally { await pc.close(); }
  }

  if (ONLY.includes('M')) {
    const GKEY = 'AIza-test-GEMINIKEY-98765';
    w.ai.fail = null; w.ai.videos = null; w.ai.transcribeFail = null;
    const gem = () => w.log.filter((c) => c.provider === 'gemini');
    await p.goto(w.url); await p.waitForSelector('.wkc');
    await p.click('#hx-open'); await p.waitForSelector('#hx-dlg[open]');
    await p.check('input[name=hx-prov][value=gemini]'); await waitTxt(p, '#hx-keystate', 'Henüz anahtar girilmemiş');
    await p.fill('#hx-key', GKEY); await p.click('#hx-keysave'); await waitTxt(p, '#hx-keystate', 'Anahtar kayıtlı');
    const sg = w.core.api.settingsGet();
    ok('M Gemini anahtarı kaydedildi, OpenAI anahtarı ayrı duruyor', sg.hasKey.gemini === true && sg.hasKey.openai === true && sg.settings.provider === 'gemini', sg.hasKey);
    const keyFile = fs.readFileSync(path.join(w.dataDir, 'anahtarlar.json'), 'utf8');
    ok('M iki anahtar da dosyada düz metin değil', !keyFile.includes('GEMINIKEY') && !keyFile.includes('ABCDEFGH'));
    ok('M üst şerit: Google Gemini · anahtar kayıtlı', /Google Gemini · anahtar kayıtlı/.test(await p.getAttribute('#hx-bar', 'data-ai')), await p.getAttribute('#hx-bar', 'data-ai'));
    await p.click('#hx-test'); await waitTxt(p, '#hx-testres', 'Bağlantı çalışıyor');
    ok('M bağlantı denemesi: yalnızca metin üreten 5 model listelendi', /5 model listelendi/.test(await txt(p, '#hx-testres')), await txt(p, '#hx-testres'));
    ok('M deneme isteği Gemini’ye gitti, anahtar x-goog-api-key başlığında', gem().length >= 1 && gem()[gem().length - 1].auth === GKEY, gem().map((c) => c.auth));
    await p.click('#hx-close');

    // paket hazırlama
    await p.click('[data-row="soy"] button'); await p.waitForSelector('#rg');
    const n0 = w.log.length, pk0 = readJson(w, 'packages/soy').pkgAt;
    await p.click('#rg'); await waitTag(p, 'Paket hazırlama', 5000); await waitTag(p, 'Onay ekranı', 90000);
    const calls = w.log.slice(n0);
    ok('M Gemini ile paket: 3 çağrı, hepsi Gemini’ye, güçlü model, JSON kipinde, aramasız', calls.length === 3 && calls.every((c) => c.provider === 'gemini' && c.model === 'gemini-4-argon' && c.json && !c.tools && c.auth === GKEY), calls.map((c) => [c.provider, c.model, c.json, !!c.tools]));
    const pk = readJson(w, 'packages/soy');
    ok('M paket yazıldı, yapısı sağlam, denetim temiz', pk.pkgAt !== pk0 && pk.slides.filter((s) => s.k === 'quiz').length === 4 && pk.chk && pk.chk.hard.length === 0, [pk0, pk.pkgAt]);

    // video arama (google_search aracı)
    await p.click('#vf'); await p.waitForSelector('#vres input[name=vc]', { timeout: 20000 });
    const vr = gem()[gem().length - 1];
    ok('M video araması Gemini’de google_search aracıyla ve JSON kipi olmadan', !!(vr.tools && vr.tools[0] && vr.tools[0].google_search) && !vr.json, vr.tools);
    ok('M adaylar yine YouTube’da doğrulandı (uydurma eleği çalışıyor)', (await p.$$('#vres input[name=vc]')).length === 2);

    // yazılı soru
    await p.check('#ok'); await p.click('#go'); await p.waitForSelector('#st', { timeout: 10000 });
    await T.toEnd(p); await p.click('#qb'); await p.fill('#qi', 'Kurtuluş Savaşı ne zaman başladı?'); const n1 = w.log.length; await p.click('#qs');
    await waitTxt(p, '#qa2', 'Bu olay 1919');
    const qa = w.log.slice(n1).find((x) => /Salondan bir soru geldi/.test(x.input)), kp = w.log[n1];
    ok('M soru önce hafif modelle konuya göre ayrılır', kp.model === 'gemini-3.5-flash-lite' && /salondan gelen sözü ayırıyorsun/.test(kp.input) && !kp.tools, kp.model);
    ok('M yazılı soru Gemini’de, orta modelle, düz metin olarak, web aramasıyla', qa.provider === 'gemini' && qa.model === 'gemini-3.8-flash' && !qa.json && !!qa.tools, [qa.provider, qa.model]);
    await p.click('#rs'); await p.waitForSelector('.wkc');

    // sesli soru: Gemini WAV’ı satır içi ses olarak alır
    const bm = await chromium.launch({ args: flags(speechWav) });
    try {
      w.core.settings.patch({ mikrofon: true }); const cm = await newCtx(bm, w); await cm.grantPermissions(['microphone']);
      const pm = await open(cm, w.url);
      if (await pm.$('#term')) { await pm.selectOption('#term', 'guz2026'); await pm.waitForFunction(() => document.querySelectorAll('[data-row]').length > 25); }
      await pm.click('[data-row="soy"] button'); await pm.waitForSelector('#go'); await pm.click('#go'); await pm.waitForSelector('#st', { timeout: 10000 });
      await T.toEnd(pm); await pm.click('#qb'); const t0 = w.geminiTranscribeReqs || 0, oa0 = w.transcribeReqs || 0;
      await pm.click('#qm');
      await pm.waitForFunction(() => document.querySelector('#qi').value.length > 0, null, { timeout: 25000 });
      ok('M sesli soru Gemini ile yazıya çevrildi', (await pm.inputValue('#qi')) === w.ai.transcript, await pm.inputValue('#qi'));
      await waitTxt(pm, '#qa2', 'Bu olay 1919', 15000);
      const a = w.lastGeminiAudio;
      ok('M tek çeviri isteği, özel çeviri modeli, Türkçe, WAV içeriği, doğru anahtar', (w.geminiTranscribeReqs || 0) === t0 + 1 && a.model === 'gemini-3.5-transcribe' && /wav/.test(a.mime) && a.bytes.slice(0, 4).toString() === 'RIFF' && a.key === GKEY && JSON.stringify(a.cfg) === JSON.stringify({ audioTranscriptionConfig: { languageCodes: ['tr-TR'] } }), [a.model, a.mime, a.bytes.length, a.cfg]);
      ok('M OpenAI çeviri servisine istek gitmedi (sağlayıcı ayrımı)', (w.transcribeReqs || 0) === oa0, [oa0, w.transcribeReqs]);
      await pm.close(); await cm.close();
    } finally { await bm.close(); }
    w.core.settings.patch({ provider: 'openai' });
  }
};
