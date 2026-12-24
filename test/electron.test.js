'use strict';
// Masaüstü kabuğunun sınaması: gerçek çekirdek ve gerçek yerel sunucu, ama SAHTE Electron nesneleri.
// Bu testler kabuğun kendi mantığını (güvenlik ayarları, izinler, IPC doğrulaması, kapı yedeği…) denetler;
// gerçek Electron’un davranışını (pencere, mikrofon sürücüsü, kurulum programı) denetlemez.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const net = require('net');
const path = require('path');
const Module = require('module');
const { run, menuTemplate } = require('../electron/app');
const guard = require('../electron/url-guard');
const { makeSecretCrypto } = require('../electron/secret-crypto');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seminer-el-'));

function fakeElectron(over) {
  over = over || {};
  const rec = { app: {}, ipc: {}, ses: {}, opened: [], quits: 0, exits: [], boxes: [], menus: [], sent: [], tmpl: null };
  const app = {
    name: 'Seminer Asistanı', isPackaged: !!over.packaged,
    getPath: (n) => (over.paths && over.paths[n]) || over.appData || os.tmpdir(), getFileIcon: async () => 'exe-simgesi', setPath() {}, getVersion: () => '9.9.9',
    requestSingleInstanceLock: () => over.lock !== false,
    quit() { rec.quits++; }, exit(c) { rec.exits.push(c); },
    whenReady: async () => {},
    on(ev, f) { rec.app[ev] = f; },
  };
  class WebContents {
    constructor() { this.h = {}; this.mainFrame = { url: '' }; }
    on(ev, f) { this.h[ev] = f; }
    setWindowOpenHandler(f) { this.openHandler = f; }
    send(ch, ...a) { rec.sent.push([ch, ...a]); }
    async printToPDF(o) { rec.pdf = o; return Buffer.from('%PDF-1.7 deneme'); }
    async executeJavaScript(c, g) { rec.js = [c, g]; if (over.js instanceof Error) throw over.js; return over.js; }
  }
  class BrowserWindow {
    constructor(o) {
      this.opts = o; this.webContents = new WebContents(); this.h = {}; this.destroyed = false; rec.win = this;
      if (rec.app['web-contents-created']) rec.app['web-contents-created']({}, this.webContents);
    }
    once(ev, f) { this.h[ev] = f; } on(ev, f) { this.h[ev] = f; }
    async loadURL(u) { this.url = u; this.webContents.mainFrame.url = u; const r = await fetch(u); this.html = await r.text(); this.csp = r.headers.get('content-security-policy'); }
    isFullScreen() { return !!this.fs; } setFullScreen(v) { this.fs = v; }
    show() { this.shown = true; } isDestroyed() { return this.destroyed; } isMinimized() { return !!over.minimized; } restore() { this.restored = true; } focus() { this.focused = true; } setBackgroundColor(c) { this.bg = c; } setIcon(i) { this.icon = i; }
  }
  const mods = {
    app, BrowserWindow,
    ipcMain: { handle(ch, f) { rec.ipc[ch] = f; } },
    session: { ...(over.ag ? { fromPartition: (p) => { rec.bolum = p; return { fetch: over.ag }; } } : {}), defaultSession: {
      setPermissionRequestHandler(f) { rec.ses.req = f; }, setPermissionCheckHandler(f) { rec.ses.chk = f; },
      webRequest: { onBeforeSendHeaders(filter, f) { rec.ses.hdrFilter = filter; rec.ses.hdr = f; } },
    } },
    shell: { openExternal(u) { rec.opened.push(u); return Promise.resolve(); }, openPath: async (p) => { rec.path = p; return over.pathErr || ''; },
      readShortcutLink: (p) => JSON.parse(fs.readFileSync(p, 'utf8')), writeShortcutLink: (p, op, o) => { rec.lnk = (rec.lnk || 0) + 1; assert.equal(op, 'update'); fs.writeFileSync(p, JSON.stringify(o)); return true; } },
    safeStorage: { isEncryptionAvailable: () => over.encrypt !== false, encryptString: (s) => Buffer.from('E1:' + s), decryptString: (b) => b.toString().slice(3) },
    systemPreferences: { askForMediaAccess: async (t) => { rec.asked = t; return over.mediaGranted !== false; } },
    Menu: { buildFromTemplate: (t) => { rec.tmpl = t; return { t }; }, setApplicationMenu: (m) => rec.menus.push(m) },
    nativeTheme: rec.nt = { themeSource: 'system', shouldUseDarkColors: !!over.osDark },
    dialog: { showErrorBox: (t, c) => rec.boxes.push([t, c]), showSaveDialog: async (w, o) => { rec.save = o; return over.save || { canceled: true }; }, showOpenDialog: async (w, o) => { rec.pick = o; return over.pick || { canceled: true, filePaths: [] }; } },
    powerSaveBlocker: { start: (t) => { (rec.psb = rec.psb || []).push('+' + t); return 7; }, stop: (i) => { rec.psb.push('-' + i); } },
  };
  return { mods, rec };
}

async function start(over, opts) {
  const dataDir = tmp();
  const { mods, rec } = fakeElectron(over);
  const h = await run(mods, Object.assign({ dataDir, port: 0, processHooks: false }, opts || {}));
  return { h, rec, mods, dataDir };
}
const trustedEvent = (rec, h) => ({ sender: rec.win.webContents, senderFrame: rec.win.webContents.mainFrame });
const origin = (h) => h.origin;

test('pencere güvenli ayarlarla açılır, arayüz CSP başlığıyla yerelden sunulur', async () => {
  const { h, rec } = await start();
  try {
    const p = rec.win.opts.webPreferences;
    assert.equal(p.contextIsolation, true); assert.equal(p.sandbox, true); assert.equal(p.nodeIntegration, false); assert.equal(p.webSecurity, true);
    assert.equal(p.allowRunningInsecureContent, false);
    for (const k of ['nodeIntegrationInWorker', 'nodeIntegrationInSubFrames', 'enableRemoteModule', 'webviewTag']) assert.ok(!p[k], k);
    assert.ok(fs.existsSync(p.preload) && path.basename(p.preload) === 'preload.js');
    assert.equal(p.devTools, true);
    assert.match(rec.win.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.match(rec.win.html, /host-shim\.js/);
    assert.match(rec.win.csp, /default-src 'none'/);
    assert.equal(rec.menus.length, 1);
    assert.equal(rec.win.opts.title, 'Seminer Asistanı');
    rec.win.h['ready-to-show'](); assert.equal(rec.win.shown, true);
    assert.equal(h.core.store.list('packages').length, 29, 'tohum paketleri yazıldı');
    const info = h.core.api.appInfo();
    assert.equal(info.port, Number(new URL(h.origin).port), 'sistem kontrolü için kapı bilgisi ana süreçten doldurulur');
    assert.equal(info.preferred, true);
  } finally { await h.close(); }
});

test('paketlenmiş uygulamada geliştirici araçları kapalıdır', async () => {
  const { h, rec } = await start({ packaged: true });
  try { assert.equal(rec.win.opts.webPreferences.devTools, false); } finally { await h.close(); }
});

test('IPC: yalnızca ana pencerenin ana çerçevesi ve kendi adresi çağırabilir', async () => {
  const { h, rec } = await start();
  try {
    const call = rec.ipc['seminer:rpc'];
    const ok1 = await call(trustedEvent(rec), 'settingsGet', []);
    assert.equal(ok1.ok, true); assert.equal(ok1.value.hasKey.openai, false);
    assert.ok(!JSON.stringify(ok1).includes('sk-'));
    const other = { sender: { mainFrame: {} }, senderFrame: { url: origin(h) + '/' } };
    assert.equal((await call(other, 'settingsGet', [])).error.code, 'forbidden');
    const sub = { sender: rec.win.webContents, senderFrame: { url: origin(h) + '/' } };
    assert.equal((await call(sub, 'settingsGet', [])).error.code, 'forbidden', 'alt çerçeve');
    rec.win.webContents.mainFrame.url = 'https://evil.example/';
    assert.equal((await call({ sender: rec.win.webContents, senderFrame: rec.win.webContents.mainFrame }, 'settingsGet', [])).error.code, 'forbidden', 'yabancı adres');
    rec.win.webContents.mainFrame.url = origin(h) + '/';
    assert.equal((await call(trustedEvent(rec), 'bilinmeyen', [])).error.code, 'bad_request');
    assert.equal((await call(trustedEvent(rec), 'settingsGet', 'dizi-degil')).ok, true, 'geçersiz argüman dizisi boş sayılır');
    assert.equal((await call(trustedEvent(rec), 'constructor', [])).ok, false, 'prototip adları çağrılamaz');
    assert.equal((await call(trustedEvent(rec), '__proto__', [])).ok, false);
    rec.win.destroyed = true;
    assert.equal((await call(trustedEvent(rec), 'settingsGet', [])).error.code, 'forbidden', 'kapanan pencere');
  } finally { await h.close(); }
});

test('IPC: dış bağlantı yalnızca güvenli https adresleri için açılır', async () => {
  const { h, rec } = await start();
  try {
    const f = rec.ipc['seminer:open-external'];
    assert.equal(await f(trustedEvent(rec), 'https://platform.openai.com/api-keys'), true);
    assert.equal(await f(trustedEvent(rec), 'https://www.youtube.com/watch?v=abcdefghijk'), true);
    for (const bad of ['http://example.com', 'file:///etc/passwd', 'javascript:alert(1)', 'data:text/html,x', 'https://127.0.0.1/', 'https://localhost:3000/', 'https://user:pw@example.com/', 'ftp://x.y/', '', 'https://192.168.1.5/', 'https://[::1]/', 'x'.repeat(3000)]) assert.equal(await f(trustedEvent(rec), bad), false, bad.slice(0, 40));
    assert.equal(await f({ sender: {}, senderFrame: {} }, 'https://example.com/'), false, 'güvenilmeyen gönderici');
    assert.deepEqual(rec.opened, ['https://platform.openai.com/api-keys', 'https://www.youtube.com/watch?v=abcdefghijk']);
  } finally { await h.close(); }
});

test('izinler: yalnızca kendi sayfasına mikrofon (görüntüsüz) ve tam ekran', async () => {
  const { h, rec } = await start();
  try {
    const o = origin(h);
    const req = (permission, details) => new Promise((res) => rec.ses.req({}, permission, res, details));
    assert.equal(await req('media', { requestingUrl: o + '/', mediaTypes: ['audio'] }), true);
    assert.equal(await req('media', { requestingUrl: o + '/', mediaTypes: ['audio', 'video'] }), false, 'kamera yok');
    assert.equal(await req('media', { requestingUrl: o + '/', mediaTypes: ['video'] }), false);
    assert.equal(await req('media', { requestingUrl: 'https://evil.example/', mediaTypes: ['audio'] }), false, 'yabancı site');
    assert.equal(await req('media', { requestingUrl: 'https://www.youtube-nocookie.com/embed/x', mediaTypes: ['audio'] }), false, 'YouTube çerçevesi');
    for (const p of ['geolocation', 'notifications', 'clipboard-read', 'midi', 'display-capture', 'openExternal', 'pointerLock', 'unknown']) assert.equal(await req(p, { requestingUrl: o + '/' }), false, p);
    assert.equal(await req('fullscreen', { requestingUrl: o + '/' }), true);
    assert.equal(await req('fullscreen', { requestingUrl: 'https://www.youtube-nocookie.com/embed/x' }), true);
    assert.equal(await req('fullscreen', { requestingUrl: 'https://evil.example/' }), false);
    const chk = (permission, org, d) => rec.ses.chk({}, permission, org, d || {});
    assert.equal(chk('media', o, { mediaType: 'audio' }), true);
    assert.equal(chk('media', o, { mediaType: 'unknown' }), true, 'cihaz adlarını görebilmek için genel denetim');
    assert.equal(chk('media', o, { mediaType: 'video' }), false);
    assert.equal(chk('media', 'https://evil.example', { mediaType: 'audio' }), false);
    assert.equal(chk('geolocation', o), false);
  } finally { await h.close(); }
});

test('macOS: mikrofon izni sistemden de istenir ve sistem reddederse verilmez', async () => {
  for (const granted of [true, false]) {
    const { h, rec } = await start({ mediaGranted: granted }, { platform: 'darwin' });
    try {
      const r = await new Promise((res) => rec.ses.req({}, 'media', res, { requestingUrl: origin(h) + '/', mediaTypes: ['audio'] }));
      assert.equal(r, granted); assert.equal(rec.asked, 'microphone');
      const r2 = await new Promise((res) => rec.ses.req({}, 'media', res, { requestingUrl: 'https://evil.example/', mediaTypes: ['audio'] }));
      assert.equal(r2, false); // yabancı site için sistem penceresi hiç açılmaz
      assert.equal(rec.menus.length, 1);
      assert.match(JSON.stringify(rec.tmpl[0]), /Hakkında/);
    } finally { await h.close(); }
  }
});

test('yeni pencere açılmaz; yabancı adrese gezinme engellenir, güvenli olanlar varsayılan tarayıcıya gider', async () => {
  const { h, rec } = await start();
  try {
    const wc = rec.win.webContents;
    assert.deepEqual(wc.openHandler({ url: 'https://example.com/a' }), { action: 'deny' });
    assert.deepEqual(wc.openHandler({ url: 'javascript:alert(1)' }), { action: 'deny' });
    assert.deepEqual(wc.openHandler({ url: 'http://127.0.0.1:8080/' }), { action: 'deny' });
    assert.deepEqual(rec.opened, ['https://example.com/a']);
    const nav = (url) => { let prevented = false; wc.h['will-navigate']({ url, preventDefault() { prevented = true; } }, url); return prevented; };
    assert.equal(nav(origin(h) + '/index.html'), false);
    assert.equal(nav('https://evil.example/login'), true);
    assert.equal(nav('file:///C:/x.html'), true);
    assert.equal(nav('http://127.0.0.1:1/'), true);
    assert.deepEqual(rec.opened, ['https://example.com/a', 'https://evil.example/login']);
    let w = false; wc.h['will-attach-webview']({ preventDefault() { w = true; } }); assert.equal(w, true);
  } finally { await h.close(); }
});

test('YouTube gömme isteğine ayardaki Referer yazılır; başka isteklere dokunulmaz', async () => {
  const { h, rec } = await start();
  try {
    assert.deepEqual(rec.ses.hdrFilter.urls.sort(), ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*']);
    const go = (url, rt) => new Promise((res) => rec.ses.hdr({ url, resourceType: rt, requestHeaders: { Referer: 'http://127.0.0.1:1/', 'User-Agent': 'x' } }, (r) => res(r.requestHeaders)));
    let hd = await go('https://www.youtube-nocookie.com/embed/abcdefghijk', 'subFrame');
    assert.equal(hd.Referer, 'http://127.0.0.1:1/', 'ayar boşken değişmez');
    h.core.settings.patch({ referer: 'https://seminer.example.org/' });
    hd = await go('https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1', 'subFrame');
    assert.equal(hd.Referer, 'https://seminer.example.org/'); assert.equal(hd['User-Agent'], 'x');
    assert.equal((await go('https://www.youtube.com/s/player/x.js', 'script')).Referer, 'http://127.0.0.1:1/');
    assert.equal((await go('https://www.youtube-nocookie.com/embed/abcdefghijk', 'script')).Referer, 'http://127.0.0.1:1/', 'yalnızca çerçeve isteği');
  } finally { await h.close(); }
});

test('veri değişiklikleri pencereye bildirilir; kapanan pencereye gönderilmez', async () => {
  const { h, rec } = await start();
  try {
    h.core.store.set('status/deneme', { a: 1 });
    assert.ok(rec.sent.some((x) => x[0] === 'seminer:db' && x[1] === 'status'));
    rec.win.destroyed = true; const n = rec.sent.length;
    h.core.store.set('status/deneme2', { a: 1 });
    assert.equal(rec.sent.length, n);
  } finally { await h.close(); }
});

test('ikinci açılış: kilit alınamazsa uygulama kapanır; çalışan pencere öne gelir', async () => {
  const { mods, rec } = fakeElectron({ lock: false });
  const r = await run(mods, { dataDir: tmp(), port: 0, processHooks: false });
  assert.equal(r, null); assert.equal(rec.quits, 1);
  const { h, rec: rec2 } = await start({ minimized: true });
  try {
    rec2.app['second-instance']();
    assert.equal(rec2.win.restored, true); assert.equal(rec2.win.focused, true);
    rec2.app['window-all-closed'](); assert.equal(rec2.quits, 1);
  } finally { await h.close(); }
});

test('başlatma hatası: anlaşılır kutu gösterilir ve uygulama kapanır', async () => {
  const dir = tmp(); const bad = path.join(dir, 'dosya'); fs.writeFileSync(bad, 'x');
  const { mods, rec } = fakeElectron();
  const r = await run(mods, { dataDir: bad, port: 0, processHooks: false });
  assert.equal(r, null); assert.equal(rec.boxes.length, 1); assert.deepEqual(rec.exits, [1]);
  assert.match(rec.boxes[0][0], /başlatılamadı/); assert.match(rec.boxes[0][1], /Klasör:/);
});

test('tercih edilen kapı doluysa rastgele kapıya geçilir ve günlüğe yazılır', async () => {
  const busy = net.createServer(); await new Promise((r) => busy.listen(0, '127.0.0.1', r));
  const port = busy.address().port;
  const dataDir = tmp(); const { mods, rec } = fakeElectron();
  const h = await run(mods, { dataDir, port, processHooks: false });
  try {
    assert.notEqual(new URL(h.origin).port, String(port));
    assert.match(rec.win.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.match(fs.readFileSync(path.join(dataDir, 'gunluk.txt'), 'utf8'), /Tercih edilen kapı doluydu/);
    const info = h.core.api.appInfo();
    assert.equal(info.preferred, false, 'sistem kontrolü yedek kapıyı uyarı olarak gösterebilsin');
    assert.equal(info.port, Number(new URL(h.origin).port));
  } finally { await h.close(); await new Promise((r) => busy.close(r)); }
});

test('anahtar dosyada şifreli saklanır (safeStorage), şifreleme yoksa uyarı verilir ve izin 0600 olur', async () => {
  for (const enc of [true, false]) {
    const { h, dataDir } = await start({ encrypt: enc });
    try {
      const r = await h.core.rpc('keySet', ['openai', 'sk-test-SECRETSECRET1234']);
      assert.equal(r.value.encrypted, enc); assert.equal(r.value.hasKey.openai, true);
      const f = path.join(dataDir, 'anahtarlar.json'), raw = fs.readFileSync(f, 'utf8');
      if (enc) assert.ok(!raw.includes('SECRETSECRET') && /"enc":true/.test(raw)); else assert.ok(/"enc":false/.test(raw));
      if (process.platform !== 'win32') assert.equal(fs.statSync(f).mode & 0o777, 0o600);
      assert.ok(!JSON.stringify(r).includes('SECRETSECRET'));
    } finally { await h.close(); }
  }
});

test('tohum klasörü yoksa ürün boş açılır (yerleşik paket yok)', async () => {
  const { h } = await start({}, { seedDir: path.join(tmp(), 'yok') });
  try { assert.equal(h.core.store.list('packages').length, 0); } finally { await h.close(); }
});

test('menü: yalnızca bilinen rollerden oluşur, Türkçe etiketler ve macOS uygulama menüsü var', () => {
  const ROLES = new Set(['undo', 'redo', 'cut', 'copy', 'paste', 'selectAll', 'zoomIn', 'zoomOut', 'resetZoom', 'togglefullscreen', 'quit', 'about', 'hide', 'hideOthers', 'unhide']);
  for (const mac of [false, true]) {
    const t = menuTemplate({ name: 'Seminer Asistanı' }, mac);
    const items = t.flatMap((m) => m.submenu);
    for (const it of items) if (it.type !== 'separator') { assert.ok(ROLES.has(it.role), it.role); assert.ok(it.label && it.label.length > 0); }
    assert.ok(!items.some((i) => /dev|toggleDevTools|reload/i.test(i.role || '')), 'geliştirici araçları ve yeniden yükleme yok');
    assert.equal(t.length, 3);
    assert.equal(t[0].label, mac ? 'Seminer Asistanı' : 'Dosya');
  }
});

test('salon: seminer sürerken ekran açık kalır; F11 salon modunu, seminer yokken tam ekranı açar', async () => {
  const over = { js: 'yok' }, { h, rec } = await start(over), ev = trustedEvent(rec, h);
  try {
    const aw = (v) => rec.ipc['seminer:rpc'](ev, 'awake', [v]);
    await aw(true); await aw(true); await aw(false); await aw(false); assert.deepEqual(rec.psb, ['+prevent-display-sleep', '-7'], 'iki kez başlatılmaz, bitince bırakılır');
    const full = rec.tmpl.flatMap((m) => m.submenu).find((i) => i.accelerator === 'F11' || i.accelerator === 'Ctrl+Command+F'); assert.ok(full);
    await full.click(); assert.equal(rec.win.fs, true, 'seminer yok: yalnızca pencere tam ekran'); await full.click(); assert.equal(rec.win.fs, false);
    over.js = 'oldu'; await full.click(); assert.equal(rec.win.fs, false, 'salon modunu sayfa açtı'); assert.equal(rec.js[1], true, 'kullanıcı hareketi sayılır');
    over.js = new Error('sayfa yok'); await full.click(); assert.equal(rec.win.fs, true);
  } finally { await h.close(); }
});

test('özet PDF’i: yeri kullanıcı seçer, ad temizlenir, vazgeçince dosya yazılmaz, yabancı çerçeve kullanamaz', async () => {
  const dir = tmp(), over = {}, { h, rec } = await start(over), ev = trustedEvent(rec, h);
  try {
    assert.deepEqual(await rec.ipc['seminer:pdf'](ev, '../II. Dünya: Savaşı?/x'), { ok: false, cancelled: true }); assert.equal(rec.pdf, undefined);
    assert.equal(path.basename(rec.save.defaultPath), '.. II. Dünya Savaşı x.pdf');
    over.save = { canceled: false, filePath: path.join(dir, 'özet') };
    assert.deepEqual(await rec.ipc['seminer:pdf'](ev, 'Sevr'), { ok: true, name: 'özet.pdf' }); assert.match(fs.readFileSync(path.join(dir, 'özet.pdf'), 'utf8'), /^%PDF/); assert.equal(rec.pdf.preferCSSPageSize, true);
    over.save.filePath = path.join(dir, 'olmayan', 'x.pdf'); assert.equal((await rec.ipc['seminer:pdf'](ev, 'Sevr')).ok, false);
    assert.equal((await rec.ipc['seminer:pdf']({ sender: {}, senderFrame: { url: 'https://kotu.example/' } }, 'Sevr')).ok, false);
  } finally { await h.close(); }
});

test('yazdır: kâğıt geçici PDF olarak bilgisayarın görüntüleyicisinde açılır; açılamazsa bildirir; yabancı çerçeve kullanamaz', async () => {
  const dir = tmp(), over = { paths: { temp: dir } }, { h, rec } = await start(over), ev = trustedEvent(rec, h);
  try {
    assert.deepEqual(await rec.ipc['seminer:yazdir'](ev, 'Sevr: özet?'), { ok: true });
    assert.equal(path.basename(rec.path), 'Sevr özet.pdf'); assert.match(fs.readFileSync(rec.path, 'utf8'), /^%PDF/); assert.equal(path.basename(path.dirname(rec.path)), 'SeminerAsistani-yazdir');
    const ilk = rec.path; await rec.ipc['seminer:yazdir'](ev, 'Kayit'); assert.equal(fs.existsSync(ilk), false, 'eski kâğıt birikmez');
    fs.mkdirSync(path.join(path.dirname(rec.path), 'Kilitli.pdf')); await rec.ipc['seminer:yazdir'](ev, 'Kilitli'); assert.match(path.basename(rec.path), /^Kilitli [a-z0-9]+\.pdf$/, 'dosya açıksa yeni adla');
    over.pathErr = 'program yok'; assert.deepEqual(await rec.ipc['seminer:yazdir'](ev, 'x'), { ok: false });
    rec.path = ''; assert.equal((await rec.ipc['seminer:yazdir']({ sender: {}, senderFrame: { url: 'https://kotu.example/' } }, 'x')).ok, false); assert.equal(rec.path, '');
  } finally { await h.close(); }
});

test('yedek: yeri kullanıcı seçer, sayfa yol gönderemez; seçilmeden yüklenmez, geri alınır; yabancı çerçeve kullanamaz', async () => {
  const dir = tmp(), over = { paths: { documents: dir } }, { h, rec } = await start(over), ev = trustedEvent(rec, h), I = (n, ...a) => rec.ipc['seminer:' + n](ev, ...a);
  try {
    assert.deepEqual(await I('yedek-al', {}), { ok: false, cancelled: true }); assert.match(rec.save.defaultPath, /Seminer Asistani yedek \d{4}-\d\d-\d\d\.zip$/); assert.equal(path.dirname(rec.save.defaultPath), dir);
    h.core.store.set('kayitlar/kilk11', { at: 1 }); over.save = { canceled: false, filePath: path.join(dir, 'usb yedek') }; const r = await I('yedek-al', { 'sem:term': 'x' }); assert.equal(r.ok, true); assert.equal(r.ad, 'usb yedek.zip'); assert.equal(r.say.seminer, 1); assert.ok(!JSON.stringify(r).includes(dir), 'sayfaya tam yol verilmez');
    h.core.store.set('kayitlar/kiki22', { at: 2 }); assert.match((await I('yedek-yukle', path.join(dir, 'usb yedek.zip'))).message, /Önce yedek dosyasını seçin/); assert.deepEqual(await I('yedek-sec'), { ok: false, cancelled: true });
    fs.writeFileSync(path.join(dir, 'kotu.zip'), 'değil'); over.pick = { canceled: false, filePaths: [path.join(dir, 'kotu.zip')] }; assert.match((await I('yedek-sec')).message, /yedeği değil/); assert.equal((await I('yedek-yukle')).ok, false);
    over.pick.filePaths = [path.join(dir, 'usb yedek.zip')]; const s = await I('yedek-sec'); assert.equal(s.ok, true); assert.equal(s.say.seminer, 1); assert.equal(h.core.store.ids('kayitlar').length, 2, 'seçmek değiştirmez'); assert.equal(rec.pick.defaultPath, dir);
    assert.deepEqual(await I('yedek-yukle'), { ok: true, tercih: { 'sem:term': 'x' } }); assert.deepEqual(h.core.store.ids('kayitlar'), ['kilk11']); assert.deepEqual(await I('yedek-gerial'), { ok: true }); assert.equal(h.core.store.ids('kayitlar').length, 2);
    const kotu = { sender: {}, senderFrame: { url: 'https://kotu.example/' } }; for (const n of ['al', 'sec', 'yukle', 'gerial']) assert.equal((await rec.ipc['seminer:yedek-' + n](kotu, {})).ok, false, n);
  } finally { await h.close(); }
});

test('preload: sayfaya yalnızca rpc, onDbChange, openExternal, yazdırma ve yedek işlemleri verilir', () => {
  const calls = { invoke: [], on: [], off: [], exposed: null };
  const fake = {
    contextBridge: { exposeInMainWorld: (n, api) => { calls.exposed = [n, api]; } },
    ipcRenderer: { invoke: (...a) => { calls.invoke.push(a); return Promise.resolve('x'); }, on: (ch, h) => calls.on.push([ch, h]), removeListener: (ch, h) => calls.off.push([ch, h]) },
  };
  const orig = Module._load;
  Module._load = function (req, ...rest) { return req === 'electron' ? fake : orig.call(this, req, ...rest); };
  try { delete require.cache[require.resolve('../electron/preload.js')]; require('../electron/preload.js'); } finally { Module._load = orig; }
  const [name, api] = calls.exposed;
  assert.equal(name, 'host'); assert.deepEqual(Object.keys(api).sort(), ['backup', 'onDbChange', 'openExternal', 'printPdf', 'restoreApply', 'restorePick', 'restoreUndo', 'rpc', 'savePdf']);
  api.backup('x'); assert.deepEqual(calls.invoke.pop(), ['seminer:yedek-al', {}]); api.restorePick('C:/x'); assert.deepEqual(calls.invoke.pop(), ['seminer:yedek-sec']); api.restoreApply('C:/x'); assert.deepEqual(calls.invoke.pop(), ['seminer:yedek-yukle']); api.restoreUndo(); assert.deepEqual(calls.invoke.pop(), ['seminer:yedek-gerial']);
  api.printPdf('Özet'); assert.deepEqual(calls.invoke.pop(), ['seminer:yazdir', 'Özet']);
  api.savePdf(5); assert.deepEqual(calls.invoke.pop(), ['seminer:pdf', '5']);
  api.rpc('aiRun', [{ a: 1 }]); api.rpc(123, 'dizi-degil'); api.openExternal('https://example.com/');
  assert.deepEqual(calls.invoke, [['seminer:rpc', 'aiRun', [{ a: 1 }]], ['seminer:rpc', '123', []], ['seminer:open-external', 'https://example.com/']]);
  const got = []; const off = api.onDbChange((c) => got.push(c));
  calls.on[0][1]({}, 'status'); assert.deepEqual(got, ['status']);
  calls.on[0][1]({}, 'x'); off(); assert.equal(calls.off.length, 1); assert.equal(calls.off[0][1], calls.on[0][1]);
  const bad = api.onDbChange(() => { throw new Error('sayfa hatası'); }); calls.on[1][1]({}, 'a'); bad();
});

test('safeStorage uyarlayıcısı: gidiş-dönüş, Linux düz metin yedeği şifreleme sayılmaz', () => {
  const ss = (over) => Object.assign({ isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('E:' + s), decryptString: (b) => b.toString().slice(2), getSelectedStorageBackend: () => 'gnome_libsecret' }, over);
  const c = makeSecretCrypto(ss(), 'linux');
  assert.equal(c.isAvailable(), true); assert.equal(c.decrypt(c.encrypt('gizli-ş')), 'gizli-ş');
  assert.equal(makeSecretCrypto(ss({ getSelectedStorageBackend: () => 'basic_text' }), 'linux').isAvailable(), false);
  assert.equal(makeSecretCrypto(ss({ getSelectedStorageBackend: () => 'basic_text' }), 'win32').isAvailable(), true, 'basic_text yalnızca Linux’ta anlamlı');
  assert.equal(makeSecretCrypto(ss({ isEncryptionAvailable: () => false }), 'darwin').isAvailable(), false);
  assert.equal(makeSecretCrypto(ss({ isEncryptionAvailable: () => { throw new Error('x'); } }), 'darwin').isAvailable(), false);
  assert.equal(makeSecretCrypto(null, 'darwin').isAvailable(), false);
});

test('url-guard: dış bağlantı, kaynak ve Referer kuralları', () => {
  assert.equal(guard.isSafeExternal('https://aistudio.google.com/apikey'), true);
  assert.equal(guard.isSafeExternal('https://youtu.be/abcdefghijk'), true);
  for (const bad of [null, undefined, 42, 'https://', 'https:///x', 'HTTP://example.com', 'https://10.0.0.1/', 'https://172.16.5.5/', 'https://169.254.1.1/', 'https://printer.local/', 'https://a.localhost/', 'https://0.0.0.0/']) assert.equal(guard.isSafeExternal(bad), false, String(bad));
  assert.equal(guard.isSafeExternal('https://172.32.0.1/'), true, '172.32 özel aralıkta değil');
  assert.equal(guard.sameOrigin('http://127.0.0.1:5/x', 'http://127.0.0.1:5'), true);
  assert.equal(guard.sameOrigin('http://127.0.0.1:6/x', 'http://127.0.0.1:5'), false);
  assert.equal(guard.sameOrigin('http://127.0.0.1.evil.com:5/', 'http://127.0.0.1:5'), false);
  assert.equal(guard.sameOrigin('not a url', 'http://127.0.0.1:5'), false);
  const d = { url: 'https://www.youtube.com/embed/abcdefghijk', resourceType: 'subFrame', requestHeaders: { referer: 'x', A: 'b' } };
  assert.deepEqual(guard.rewriteReferer(d, 'https://r.example/'), { A: 'b', Referer: 'https://r.example/' }, 'küçük harfli başlık da değiştirilir');
  assert.deepEqual(guard.rewriteReferer(d, ''), { referer: 'x', A: 'b' });
  assert.deepEqual(guard.rewriteReferer({ url: 'https://example.com/embed/x', resourceType: 'subFrame', requestHeaders: { a: 1 } }, 'https://r.example/'), { a: 1 });
  assert.equal(d.requestHeaders.referer, 'x', 'girdi değiştirilmez');
});

test('görünüm: açılış zemini ve pencere çerçevesi seçilen renk düzenine uyar, ayar değişince yenilenir', async () => {
  const T = require('../renderer/host-theme');
  const { h, rec } = await start({ osDark: true });
  try {
    assert.equal(rec.win.opts.backgroundColor, T.tokens({ theme: 'ocaklar' }, true).bg); assert.equal(rec.nt.themeSource, 'system');
    const r = await rec.ipc['seminer:rpc'](trustedEvent(rec, h), 'settingsSet', [{ look: { theme: 'turkuaz', mode: 'light' } }]);
    assert.equal(r.ok, true); assert.equal(rec.nt.themeSource, 'light'); assert.equal(rec.win.bg, T.tokens({ theme: 'turkuaz' }, false).bg);
    const bad = await rec.ipc['seminer:rpc'](trustedEvent(rec, h), 'settingsSet', [{ look: { theme: 'yok' } }]);
    assert.equal(bad.ok, false); assert.equal(rec.nt.themeSource, 'light');
  } finally { if (h && h.close) await h.close(); }
});

test('kurum logosu masaüstü ve Başlat menüsü kısayoluna, pencereye uygulanır; başka programın kısayoluna dokunulmaz; geri alınır', async () => {
  const desk = tmp(), appData = tmp(), menu = path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs'), pub = tmp(), N = 'Seminer Asistanı.lnk';
  fs.mkdirSync(menu, { recursive: true }); fs.mkdirSync(path.join(pub, 'Desktop'));
  const exe = 'C:\\Programs\\Seminer Asistanı\\Seminer Asistanı.exe', L = { target: exe, icon: exe, iconIndex: 0, appUserModelId: 'tr.seminer.asistani' };
  const put = (d, o) => fs.writeFileSync(path.join(d, N), JSON.stringify(o)), get = (d) => JSON.parse(fs.readFileSync(path.join(d, N), 'utf8'));
  put(desk, L); put(menu, L); put(path.join(pub, 'Desktop'), { target: 'C:\\baska.exe', icon: '' });
  const old = process.env.PUBLIC; process.env.PUBLIC = pub;
  const over = { appData, paths: { desktop: desk } }, png = (w) => { const b = Buffer.alloc(120, 7); Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]).copy(b); b.writeUInt32BE(w, 16); b.writeUInt32BE(w, 20); return b.toString('base64'); };
  const raw = (n) => Buffer.alloc(n * n * 4, 200).toString('base64'), set = { s256: png(256), s48: raw(48), s32: raw(32), s16: raw(16) };
  const { h, rec, dataDir } = await start(over, { platform: 'win32', execPath: exe }); let h2 = null;
  const rpc = (n, a) => rec.ipc['seminer:rpc'](trustedEvent(rec, h), n, a);
  try {
    assert.equal(rec.lnk, undefined, 'logo yokken kısayola dokunulmaz');
    assert.equal((await rpc('logoSet', ['data:image/png;base64,' + png(10), set])).ok, true);
    const ico = get(desk).icon; assert.match(ico, /kurum-simge-[0-9a-f]{8}\.ico$/); assert.ok(fs.existsSync(ico));
    assert.deepEqual(get(desk), { ...L, icon: ico }, 'diğer kısayol bilgileri korunur'); assert.equal(get(menu).icon, ico); assert.equal(rec.win.icon, ico);
    assert.equal(get(path.join(pub, 'Desktop')).icon, ''); assert.deepEqual((await rpc('iconState', [])).value, { found: 2, set: 2, own: true });
    await rpc('settingsSet', [{ look: { icon: false } }]); assert.equal(get(desk).icon, exe); assert.equal(rec.win.icon, 'exe-simgesi');
    await rpc('settingsSet', [{ look: { icon: true } }]); assert.equal(get(desk).icon, ico);
    // kurulum programı kısayolu yenilerse sonraki açılışta yeniden uygulanır
    put(desk, L); await h.close(); h2 = await start(over, { platform: 'win32', execPath: exe, dataDir });
    assert.equal(get(desk).icon, ico);
    await h2.rec.ipc['seminer:rpc'](trustedEvent(h2.rec, h2.h), 'logoClear', []); assert.equal(get(desk).icon, exe); assert.ok(!fs.existsSync(ico));
  } finally { if (h2) await h2.h.close(); else await h.close(); if (old === undefined) delete process.env.PUBLIC; else process.env.PUBLIC = old; }
});

test('Node bağlantısı kurulamazsa istek ayrı, diske yazmayan ve çerez göndermeyen oturumdan geçer', async () => {
  const git = []; const { h, rec } = await start({ ag: async (u, o) => { git.push([String(u), o.credentials]); return new Response('{}'); } });
  try {
    // kapatılmış bir kapı: Node yolu “bağlantı reddedildi” der, yedek yol yanıtlar
    const s = net.createServer(); await new Promise((ok) => s.listen(0, '127.0.0.1', ok)); const kapali = 'http://127.0.0.1:' + s.address().port; await new Promise((ok) => s.close(ok));
    await rec.ipc['seminer:rpc'](trustedEvent(rec, h), 'settingsSet', [{ baseUrl: { openai: kapali, gemini: kapali } }]);
    const r = await rec.ipc['seminer:rpc'](trustedEvent(rec, h), 'diagRun', ['net', {}]);
    assert.equal(rec.bolum, 'ag', 'persist: ile başlamaz'); assert.ok(git.length >= 1 && git.every((x) => x[1] === 'omit')); assert.notEqual(r.value.status, 'fail'); assert.match(r.value.detail, /yedek bağlantı yolu/);
  } finally { await h.close(); }
});
