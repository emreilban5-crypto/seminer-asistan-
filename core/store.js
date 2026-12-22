'use strict';
// Yerel kayıt: her belge <dizin>/<koleksiyon>/<kimlik>.json dosyasıdır. Claude’daki "db" yeteneğinin
// uygulamanın kullandığı alt kümesini (get, set, update, list, değişiklik bildirimi) karşılar.
const fs = require('fs');
const path = require('path');

const COLL = /^[A-Za-z0-9_-]{1,40}$/;
const ID = /^[A-Za-z0-9_\-.~@+:]{1,200}$/;
const fail = (code, message) => Object.assign(new Error(message), { code });

function safeName(id) { return id.replace(/[^A-Za-z0-9_\-.~@+]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0')); }
function unsafeName(n) { return n.replace(/%([0-9A-F]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))); }

function parsePath(p) {
  const a = String(p).split('/');
  if (a.length !== 2 || !COLL.test(a[0]) || !ID.test(a[1]) || a[1] === '.' || a[1] === '..') throw fail('invalid_argument', 'Geçersiz kayıt yolu: ' + String(p).slice(0, 60));
  return { coll: a[0], id: a[1] };
}

function createStore({ dir }) {
  fs.mkdirSync(dir, { recursive: true });
  const listeners = new Set();
  const file = (coll, id) => path.join(dir, coll, safeName(id) + '.json');

  function notify(coll) { for (const f of listeners) { try { f(coll); } catch (e) { /* dinleyici hatası kaydı bozmaz */ } } }

  function read(coll, id) {
    try { return { exists: true, data: JSON.parse(fs.readFileSync(file(coll, id), 'utf8')) }; } catch (e) {
      if (e.code === 'ENOENT') return { exists: false };
      throw fail('data_loss', 'Kayıt okunamadı: ' + coll + '/' + id);
    }
  }

  function write(coll, id, data) {
    if (data === null || typeof data !== 'object' || Array.isArray(data)) throw fail('invalid_argument', 'Belge bir nesne olmalı.');
    const f = file(coll, id);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    const tmp = f + '.' + process.pid + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(data));
    fs.renameSync(tmp, f);
  }

  return {
    get(p) { const { coll, id } = parsePath(p); return read(coll, id); },
    set(p, data) { const { coll, id } = parsePath(p); write(coll, id, data); notify(coll); return true; },
    update(p, patch) {
      const { coll, id } = parsePath(p);
      const cur = read(coll, id);
      if (!cur.exists) throw fail('invalid_argument', 'Belge yok; güncellenemez.');
      write(coll, id, Object.assign({}, cur.data, patch));
      notify(coll); return true;
    },
    list(coll) {
      if (!COLL.test(coll)) throw fail('invalid_argument', 'Geçersiz koleksiyon.');
      const d = path.join(dir, coll);
      let names = [];
      try { names = fs.readdirSync(d); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      const out = [];
      for (const n of names) {
        if (!n.endsWith('.json')) continue;
        const id = unsafeName(n.slice(0, -5));
        const r = read(coll, id);
        if (r.exists) out.push({ id, data: r.data });
      }
      return out.sort((a, b) => (a.id < b.id ? -1 : 1));
    },
    // Yalnızca kullanıcının listeden sildiği kayıtlar için.
    del(p) { const { coll, id } = parsePath(p); try { fs.unlinkSync(file(coll, id)); } catch (e) { if (e.code !== 'ENOENT') throw e; } notify(coll); return true; },
    // Yalnızca kimlikler (belgeler okunmaz)
    ids(coll) {
      if (!COLL.test(coll)) throw fail('invalid_argument', 'Geçersiz koleksiyon.');
      let l = []; try { l = fs.readdirSync(path.join(dir, coll)); } catch (e) { if (e.code !== 'ENOENT') throw e; }
      return l.filter((n) => n.endsWith('.json')).map((n) => unsafeName(n.slice(0, -5))).sort();
    },
    touch(coll) { notify(coll); },
    onChange(f) { listeners.add(f); return () => listeners.delete(f); },
  };
}

module.exports = { createStore };
