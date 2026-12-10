// Kaiku – Tallennus laitteelle (IndexedDB)
'use strict';

/* =========================================================
   Tallennus laitteelle (IndexedDB)
   ========================================================= */
const DB = { h: null };
DB.open = () => new Promise(res => {
  let done = false; const fin = v => { if (!done) { done = true; res(v); } };
  try {
    if (!window.indexedDB) return fin(false);
    const r = indexedDB.open('kaiku', 1);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains('entries')) d.createObjectStore('entries', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('sources')) d.createObjectStore('sources', { keyPath: 'id' });
      if (!d.objectStoreNames.contains('chunks')) d.createObjectStore('chunks', { keyPath: ['src', 'idx'] });
    };
    r.onsuccess = () => { DB.h = r.result; fin(true); };
    r.onerror = () => fin(false);
    r.onblocked = () => fin(false);
    setTimeout(() => fin(false), 6000);
  } catch (e) { fin(false); }
});
DB.run = (store, mode, fn) => new Promise((res, rej) => {
  if (!DB.h) return res(undefined);
  try {
    const t = DB.h.transaction(store, mode);
    const q = fn(t.objectStore(store));
    t.oncomplete = () => res(q ? q.result : undefined);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error || new Error('abort'));
  } catch (e) { rej(e); }
});
DB.put = (s, v) => DB.run(s, 'readwrite', o => o.put(v));
DB.get = (s, k) => DB.run(s, 'readonly', o => o.get(k));
DB.all = s => DB.run(s, 'readonly', o => o.getAll());
DB.del = (s, k) => DB.run(s, 'readwrite', o => o.delete(k));
DB.chunks = src => DB.run('chunks', 'readonly', o => o.getAll(IDBKeyRange.bound([src, 0], [src, 1e9])));
DB.delChunks = src => DB.run('chunks', 'readwrite', o => o.delete(IDBKeyRange.bound([src, 0], [src, 1e9])));
