'use strict';
// Giriş noktası: tüm iş electron/app.js içindedir (sahte Electron ile test edilebilmesi için).
const electron = require('electron');
require('./app').run(electron).catch((e) => {
  try { electron.dialog.showErrorBox('Seminer Asistanı başlatılamadı', String((e && e.message) || e).slice(0, 400)); } catch (x) { console.error(e); }
  electron.app.exit(1);
});
