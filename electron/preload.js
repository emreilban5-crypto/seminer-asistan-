'use strict';
// Sayfaya yalnızca üç işlev verilir; Node, dosya sistemi ya da anahtarlar sayfaya hiç ulaşmaz.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('host', {
  rpc: (name, args) => ipcRenderer.invoke('seminer:rpc', String(name), Array.isArray(args) ? args : []),
  onDbChange: (cb) => {
    const h = (_e, coll) => { try { cb(String(coll)); } catch (e) { /* sayfa tarafı hatası burada kalır */ } };
    ipcRenderer.on('seminer:db', h);
    return () => ipcRenderer.removeListener('seminer:db', h);
  },
  openExternal: (url) => ipcRenderer.invoke('seminer:open-external', String(url)),
});
