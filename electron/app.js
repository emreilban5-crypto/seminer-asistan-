'use strict';
// Masaüstü kabuğu. Electron modülleri dışarıdan verilir (E); böylece aynı kod testlerde sahte Electron ile denenir.
const fs = require('fs');
const path = require('path');
const { createCore } = require('../core');
const { createStaticServer } = require('../core/static-server');
const { makeSecretCrypto } = require('./secret-crypto');
const guard = require('./url-guard');
const THEME = require('../renderer/host-theme.js');

const ROOT = path.join(__dirname, '..');
// Sabit kapı: sayfanın yerel depolaması (seçili dönem, "ayarlar açıldı" bilgisi) adrese bağlıdır.
const PREFERRED_PORT = 47821;
const TITLE = 'Seminer Asistanı';

function menuTemplate(app, isMac, onFull) {
  const edit = { label: 'Düzen', submenu: [
    { role: 'undo', label: 'Geri al' }, { role: 'redo', label: 'Yinele' }, { type: 'separator' },
    { role: 'cut', label: 'Kes' }, { role: 'copy', label: 'Kopyala' }, { role: 'paste', label: 'Yapıştır' }, { role: 'selectAll', label: 'Tümünü seç' },
  ] };
  const view = { label: 'Görünüm', submenu: [
    { role: 'zoomIn', label: 'Yakınlaştır' }, { role: 'zoomOut', label: 'Uzaklaştır' }, { role: 'resetZoom', label: 'Gerçek boyut' }, { type: 'separator' },
    onFull ? { label: 'Tam ekran / salon modu', accelerator: isMac ? 'Ctrl+Command+F' : 'F11', click: onFull } : { role: 'togglefullscreen', label: 'Tam ekran' },
  ] };
  const t = [];
  if (isMac) t.push({ label: app.name || TITLE, submenu: [{ role: 'about', label: 'Hakkında' }, { type: 'separator' }, { role: 'hide', label: 'Gizle' }, { role: 'hideOthers', label: 'Diğerlerini gizle' }, { role: 'unhide', label: 'Tümünü göster' }, { type: 'separator' }, { role: 'quit', label: 'Çık' }] });
  else t.push({ label: 'Dosya', submenu: [{ role: 'quit', label: 'Çıkış' }] });
  t.push(edit, view);
  return t;
}

async function run(E, opts) {
  opts = opts || {};
  const { app, BrowserWindow, ipcMain, session, shell, safeStorage, systemPreferences, Menu, dialog, nativeTheme, powerSaveBlocker } = E;
  const platform = opts.platform || process.platform;

  // Veri klasörü: kullanıcı verisi uygulama klasörünün dışında, ASCII adlı bir klasörde durur.
  const dataDir = opts.dataDir || process.env.SEMINER_DATA_DIR || path.join(app.getPath('appData'), 'SeminerAsistani');
  if (!opts.dataDir) { try { app.setPath('userData', dataDir); } catch (e) { /* ayarlanamazsa varsayılan kalır */ } }

  if (!app.requestSingleInstanceLock()) { app.quit(); return null; }
  let win = null, core = null, stat = null, origin = '';
  const logFile = path.join(dataDir, 'gunluk.txt');
  const log = (m) => {
    try {
      fs.mkdirSync(dataDir, { recursive: true });
      try { if (fs.statSync(logFile).size > 512 * 1024) fs.renameSync(logFile, logFile + '.eski'); } catch (e) { /* dosya yok */ }
      fs.appendFileSync(logFile, new Date().toISOString() + ' ' + String(m).slice(0, 500).replace(/(sk-|AIza|AQ\.)[A-Za-z0-9_-]{6,}/g, '$1***') + '\n');
    } catch (e) { /* günlük yazılamıyorsa uygulama yine çalışır */ }
  };
  if (opts.processHooks !== false) {
    process.on('uncaughtException', (e) => log('uncaughtException: ' + (e && e.stack || e)));
    process.on('unhandledRejection', (e) => log('unhandledRejection: ' + (e && e.stack || e)));
  }

  app.on('second-instance', () => { if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', () => { try { if (stat) stat.close(); if (core) core.localTts.stop(); } catch (e) { /* kapanış */ } });

  await app.whenReady();
  // Node bağlantıyı kuramazsa kullanılan ikinci yol: tarayıcının ağ katmanı. Ayrı, diske yazmayan bir oturumdur; çerez tutmaz.
  let ag = null; try { ag = session.fromPartition ? session.fromPartition('ag') : null; } catch (e) { ag = null; }
  try {
    core = createCore({
      dataDir, seedDir: opts.seedDir || path.join(ROOT, 'seed'), version: app.getVersion(),
      secretCrypto: makeSecretCrypto(safeStorage, platform), fetchImpl: opts.fetchImpl, log,
      tarayiciFetch: ag && ag.fetch ? (u, o) => ag.fetch(u, { ...o, credentials: 'omit' }) : undefined,
    });
    core.applySeed();
    stat = createStaticServer({ root: opts.rendererDir || path.join(ROOT, 'renderer') });
    const l = await stat.listen(opts.port === undefined ? PREFERRED_PORT : opts.port);
    origin = new URL(l.url).origin;
    core.runtime.port = l.port; core.runtime.preferred = !!l.preferred;
    if (!l.preferred) log('Tercih edilen kapı doluydu; rastgele kapı kullanıldı: seçili dönem gibi tarayıcı tercihleri bu açılışta hatırlanmayabilir.');
  } catch (e) {
    log('başlatma hatası: ' + (e && e.stack || e));
    dialog.showErrorBox(TITLE + ' başlatılamadı', 'Veri klasörü açılamadı ya da yerel sunucu başlatılamadı.\n\n' + String(e && e.message || e).slice(0, 300) + '\n\nKlasör: ' + dataDir);
    app.exit(1);
    return null;
  }

  // Her pencere ve çerçeve için: yeni pencere açılmaz, adres çubuğu yoktur, dış bağlantı varsayılan tarayıcıya gider.
  app.on('web-contents-created', (_e, contents) => {
    contents.setWindowOpenHandler(({ url }) => { if (guard.isSafeExternal(url)) shell.openExternal(url); return { action: 'deny' }; });
    contents.on('will-navigate', (ev, url) => {
      const u = (ev && ev.url) || url;
      if (!guard.sameOrigin(u, origin)) { ev.preventDefault(); if (guard.isSafeExternal(u)) shell.openExternal(u); }
    });
    contents.on('will-attach-webview', (ev) => ev.preventDefault());
  });

  const ses = session.defaultSession;
  ses.setPermissionRequestHandler(async (wc, permission, cb, details) => {
    const allowed = guard.permissionAllowed({ permission, details, appOrigin: origin });
    if (allowed && permission === 'media' && platform === 'darwin' && systemPreferences && systemPreferences.askForMediaAccess) {
      try { cb(!!(await systemPreferences.askForMediaAccess('microphone'))); } catch (e) { cb(false); }
      return;
    }
    cb(allowed);
  });
  ses.setPermissionCheckHandler((wc, permission, requestingOrigin, details) => guard.permissionAllowed({ permission, requestingOrigin, details, appOrigin: origin }));
  ses.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube-nocookie.com/*', 'https://www.youtube.com/*'] }, (details, cb) => {
    let ref = ''; try { ref = core.settings.get().referer || ''; } catch (e) { /* ayar okunamazsa değiştirilmez */ }
    cb({ requestHeaders: guard.rewriteReferer(details, ref) });
  });

  const trusted = (e) => {
    try { const f = e.senderFrame; return !!(win && !win.isDestroyed() && e.sender === win.webContents && f && f === e.sender.mainFrame && guard.sameOrigin(f.url, origin)); } catch (x) { return false; }
  };
  ipcMain.handle('seminer:rpc', async (e, name, args) => {
    if (!trusted(e)) return { ok: false, error: { code: 'forbidden', message: 'Bu çağrıya izin verilmedi.' } };
    const r = await core.rpc(name, Array.isArray(args) ? args : []);
    if (r.ok && name === 'settingsSet') look();
    if (r.ok && name === 'awake') awake(r.value);
    if (r.ok && (name === 'logoSet' || name === 'logoClear' || (name === 'settingsSet' && args && args[0] && args[0].look && 'icon' in args[0].look))) await icon();
    return r;
  });
  // Seminer sürerken ekran kararmasın, bilgisayar uykuya geçmesin; seminer bitince eski hâline döner.
  let blocker = null;
  const awake = (on) => {
    try {
      if (!powerSaveBlocker) return;
      if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep');
      else if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; }
    } catch (x) { log('ekran açık tutma: ' + (x && x.message || x)); }
  };
  // Özet ya da kayıt kâğıdını PDF yapar: içerik sayfanın yazdırma görünümüdür, dosya yerini kullanıcı seçer.
  const pdfName = (name) => String(name || '').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'Seminer';
  const pdfOf = () => win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true });
  ipcMain.handle('seminer:pdf', async (e, name) => {
    if (!trusted(e)) return { ok: false, message: 'İzin verilmedi.' };
    try {
      const safe = pdfName(name);
      let dir = ''; try { dir = app.getPath('documents'); } catch (x) { /* varsayılan klasör */ }
      const r = await dialog.showSaveDialog(win, { title: 'PDF olarak kaydet', defaultPath: path.join(dir, safe + '.pdf'), filters: [{ name: 'PDF', extensions: ['pdf'] }] });
      if (!r || r.canceled || !r.filePath) return { ok: false, cancelled: true };
      const f = /\.pdf$/i.test(r.filePath) ? r.filePath : r.filePath + '.pdf';
      fs.writeFileSync(f, await pdfOf());
      return { ok: true, name: path.basename(f) };
    } catch (x) { log('pdf: ' + (x && x.message || x)); return { ok: false, message: x && (x.code === 'EBUSY' || x.code === 'EPERM' || x.code === 'EACCES') ? 'Dosya açık olabilir; kapatıp yeniden deneyin.' : '' }; }
  });
  // Yazdır: Electron’un yazdırma penceresi her bilgisayarda açılmıyor. Kâğıt geçici bir PDF olarak bilgisayarın kendi
  // görüntüleyicisinde (Windows’ta Edge) açılır; önizleme, yazıcı seçimi ve yazdırma oradan yapılır.
  ipcMain.handle('seminer:yazdir', async (e, name) => {
    if (!trusted(e)) return { ok: false, message: 'İzin verilmedi.' };
    try {
      const dir = path.join(app.getPath('temp'), 'SeminerAsistani-yazdir'), safe = pdfName(name), data = await pdfOf();
      fs.mkdirSync(dir, { recursive: true });
      for (const f of fs.readdirSync(dir)) { try { fs.unlinkSync(path.join(dir, f)); } catch (x) { /* hâlâ açık olan dosya kalır */ } }
      let f = path.join(dir, safe + '.pdf');
      try { fs.writeFileSync(f, data); } catch (x) { f = path.join(dir, safe + ' ' + Date.now().toString(36) + '.pdf'); fs.writeFileSync(f, data); }
      const err = await shell.openPath(f); if (err) throw new Error(err);
      return { ok: true };
    } catch (x) { log('yazdır: ' + (x && x.message || x)); return { ok: false }; }
  });
  // Yedek: dosya yerini her zaman kullanıcı seçer; sayfa dosya yolu göndermez.
  let secilen = '';
  const yedekle = (f) => async (e, a) => { if (!trusted(e)) return { ok: false, message: 'İzin verilmedi.' }; try { return await f(a); } catch (x) { log('yedek: ' + (x && x.message || x)); return { ok: false, message: x && x.code === 'yedek' ? x.message : 'Yedek işlemi tamamlanamadı.' }; } };
  const ZIP = [{ name: 'Seminer Asistanı yedeği', extensions: ['zip'] }];
  const yedekYeri = () => { const k = core.yedek.klasor(); try { if (k && fs.statSync(k).isDirectory()) return k; } catch (x) { /* USB takılı değil */ } try { return app.getPath('documents'); } catch (x) { return ''; } };
  ipcMain.handle('seminer:yedek-al', yedekle(async (tercih) => {
    const d = new Date(), g = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const r = await dialog.showSaveDialog(win, { title: 'Yedeği kaydet', defaultPath: path.join(yedekYeri(), 'Seminer Asistani yedek ' + g + '.zip'), filters: ZIP });
    if (!r || r.canceled || !r.filePath) return { ok: false, cancelled: true };
    return { ok: true, ...core.yedek.al(/\.zip$/i.test(r.filePath) ? r.filePath : r.filePath + '.zip', tercih) };
  }));
  ipcMain.handle('seminer:yedek-sec', yedekle(async () => {
    secilen = ''; const r = await dialog.showOpenDialog(win, { title: 'Yedek dosyasını seç', defaultPath: yedekYeri(), filters: ZIP, properties: ['openFile'] });
    if (!r || r.canceled || !r.filePaths || !r.filePaths[0]) return { ok: false, cancelled: true };
    const o = core.yedek.oku(r.filePaths[0]); secilen = r.filePaths[0]; return { ok: true, ad: o.ad, at: o.at, surum: o.surum, say: o.say };
  }));
  ipcMain.handle('seminer:yedek-yukle', yedekle(async () => { if (!secilen) return { ok: false, message: 'Önce yedek dosyasını seçin.' }; const o = core.yedek.yukle(secilen); secilen = ''; look(); await icon(); return { ok: true, tercih: o.tercih }; }));
  ipcMain.handle('seminer:yedek-gerial', yedekle(async () => { core.yedek.geriAl(); look(); await icon(); return { ok: true }; }));
  ipcMain.handle('seminer:open-external', (e, url) => {
    if (!trusted(e) || !guard.isSafeExternal(url)) return false;
    shell.openExternal(String(url)); return true;
  });
  core.onDbChange((coll) => { try { if (win && !win.isDestroyed()) win.webContents.send('seminer:db', coll); } catch (e) { /* pencere kapanırken */ } });

  // F11: seminer sürüyorsa salon modu, değilse yalnızca tam ekran. (Sayfadaki tam ekran isteği kullanıcı hareketi ister; ikinci değişken bunu sağlar.)
  const full = async () => {
    if (!win || win.isDestroyed()) return;
    let done = false;
    try { const v = await win.webContents.executeJavaScript("(function(){var s=window.__hx&&window.__hx.salon;if(!s)return 'yok';var was=s.on(),r=s.toggle();return was||r?'oldu':'yok'})()", true); done = v === 'oldu'; } catch (e) { log('salon modu: ' + (e && e.message || e)); }
    if (!done) win.setFullScreen(!win.isFullScreen());
  };
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(app, platform === 'darwin', full)));

  // Pencere çerçevesi (başlık çubuğu) ve açılış zemini seçilen görünüme uyar.
  const look = () => {
    const l = core.settings.get().look;
    try { if (nativeTheme) nativeTheme.themeSource = l.mode; } catch (e) { /* sistem görünümü kalır */ }
    const bg = THEME.tokens(l, l.mode === 'dark' || (l.mode === 'system' && !!(nativeTheme && nativeTheme.shouldUseDarkColors))).bg;
    try { if (win && !win.isDestroyed() && win.setBackgroundColor) win.setBackgroundColor(bg); } catch (e) { /* yalnızca görünüm */ }
    return bg;
  };
  // Kurum logosu seçildiyse pencere, görev çubuğu ve kısayollar (masaüstü, Başlat menüsü) da onu kullanır.
  // Kurulum programı kısayolu yenilerse açılışta yeniden uygulanır; yalnızca bu programa ait kısayollara dokunulur.
  const execPath = opts.execPath || process.execPath, base = (p) => String(p || '').split(/[\\/]/).pop().toLowerCase();
  const icon = async () => {
    const ico = core.settings.get().look.icon ? core.logo.icon() : '', st = { found: 0, set: 0, own: !!ico };
    if (platform === 'win32') {
      const dirs = [];
      for (const f of [() => app.getPath('desktop'), () => path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs'), () => process.env.PUBLIC && path.join(process.env.PUBLIC, 'Desktop')]) { try { const d = f(); if (d) dirs.push(d); } catch (e) { /* klasör yok */ } }
      for (const d of dirs) {
        const p = path.join(d, TITLE + '.lnk');
        try {
          if (!fs.existsSync(p)) continue;
          const s = shell.readShortcutLink(p);
          if (base(s.target) !== base(execPath)) continue;
          st.found++;
          const ours = /^kurum-simge-[0-9a-f]{8}\.ico$/.test(base(s.icon));
          if (ico ? s.icon === ico : !ours) { st.set++; continue; }
          if (shell.writeShortcutLink(p, 'update', { ...s, icon: ico || s.target, iconIndex: 0 })) st.set++; else log('kısayol simgesi değiştirilemedi: ' + d);
        } catch (e) { log('kısayol simgesi: ' + (e && e.message || e)); }
      }
      try { if (win && !win.isDestroyed()) win.setIcon(ico || await app.getFileIcon(execPath, { size: 'large' })); } catch (e) { log('pencere simgesi: ' + (e && e.message || e)); }
    } else if (platform === 'darwin' && ico && app.dock) { try { app.dock.setIcon(core.logo.file); } catch (e) { /* Dock simgesi değişmez */ } }
    core.runtime.icon = st;
  };
  win = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 620, show: false, title: TITLE, backgroundColor: look(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true, sandbox: true, nodeIntegration: false, webSecurity: true,
      allowRunningInsecureContent: false, spellcheck: false, devTools: !app.isPackaged,
      autoplayPolicy: 'no-user-gesture-required',
    },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  if (core.logo.icon()) await icon();
  win.webContents.on('render-process-gone', (_e, d) => log('sayfa işlemi durdu: ' + (d && d.reason)));
  await win.loadURL(origin + '/');
  return { core, origin, window: () => win, close: () => stat && stat.close(), dataDir, log };
}

module.exports = { run, menuTemplate, PREFERRED_PORT };
