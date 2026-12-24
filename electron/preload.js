'use strict';
// Sayfaya yalnızca bu işlevler verilir; Node, dosya sistemi ya da anahtarlar sayfaya hiç ulaşmaz.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('host', {
  rpc: (name, args) => ipcRenderer.invoke('seminer:rpc', String(name), Array.isArray(args) ? args : []),
  onDbChange: (cb) => {
    const h = (_e, coll) => { try { cb(String(coll)); } catch (e) { /* sayfa tarafı hatası burada kalır */ } };
    ipcRenderer.on('seminer:db', h);
    return () => ipcRenderer.removeListener('seminer:db', h);
  },
  savePdf: (name) => ipcRenderer.invoke('seminer:pdf', String(name)),  // yazdırma görünümünü PDF yapar; yeri kullanıcı seçer
  printPdf: (name) => ipcRenderer.invoke('seminer:yazdir', String(name)),  // yazdırma görünümünü bilgisayarın PDF görüntüleyicisinde açar
  backup: (prefs) => ipcRenderer.invoke('seminer:yedek-al', prefs && typeof prefs === 'object' ? prefs : {}),  // yedeğin yerini kullanıcı seçer
  restorePick: () => ipcRenderer.invoke('seminer:yedek-sec'),
  restoreApply: () => ipcRenderer.invoke('seminer:yedek-yukle'),
  restoreUndo: () => ipcRenderer.invoke('seminer:yedek-gerial'),
  openExternal: (url) => ipcRenderer.invoke('seminer:open-external', String(url)),
});
