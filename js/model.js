// Kaiku – Malli: nauhoitukset, osiot, leikkeet, kumoaminen ja tallennus
'use strict';

/* =========================================================
   Malli: nauhoitukset, osiot, leikkeet
   ========================================================= */
function newEntry() {
  const now = Date.now();
  return { id: uid(), title: '', created: now, updated: now, normalize: true, sections: [{ id: uid(), name: 'Osio 1', hue: 0, clips: [] }], music: null };
}
function cur() { const e = S.entry; return e.sections.find(s => s.id === S.secId) || e.sections[0]; }
function secDur(sec) { let d = 0; for (const c of sec.clips) d += c.out - c.in; return d; }
function secOffset(id) { let t = 0; for (const s of S.entry.sections) { if (s.id === id) return t; t += secDur(s); } return t; }
function epDur() { return S.entry ? S.entry.sections.reduce((a, s) => a + secDur(s), 0) : 0; }
function nextName() {
  let n = 0; for (const s of S.entry.sections) { const m = /^Osio (\d+)$/.exec(s.name); if (m) n = Math.max(n, +m[1]); }
  return 'Osio ' + Math.max(n + 1, S.entry.sections.length + 1);
}
function newSection(hue) { return { id: uid(), name: nextName(), hue: hue != null ? hue : (cur().hue + 1) % HUES.length, clips: [] }; }
function cutRange(sec, a, b) {
  if (b <= a) return;
  const out = []; let t = 0;
  for (const c of sec.clips) {
    const d = c.out - c.in, cs = t, ce = t + d;
    if (ce <= a || cs >= b) out.push(c);
    else {
      if (a > cs) out.push({ src: c.src, in: c.in, out: c.in + (a - cs) });
      if (b < ce) out.push({ src: c.src, in: c.in + (b - cs), out: c.out });
    }
    t = ce;
  }
  sec.clips = out.filter(c => c.out - c.in > 1e-4);
}
function mergeClips() {
  for (const s of S.entry.sections) {
    const o = [];
    for (const c of s.clips) { const p = o[o.length - 1]; if (p && p.src === c.src && Math.abs(p.out - c.in) < 1e-6) p.out = c.out; else o.push({ src: c.src, in: c.in, out: c.out }); }
    s.clips = o;
  }
}
function insertAfter(ref, ...secs) { const L = S.entry.sections; L.splice(L.indexOf(ref) + 1, 0, ...secs); }

/* ---- kumoaminen ---- */
function snap() { const e = S.entry; return JSON.stringify({ sections: e.sections, music: e.music }); }
function edit(fn) {
  const before = snap(); fn();
  if (snap() === before) return false;
  S.hist.past.push(before); if (S.hist.past.length > 80) S.hist.past.shift();
  S.hist.future = [];
  changed(); return true;
}
function restore(js) {
  const o = JSON.parse(js);
  S.entry.sections = o.sections; S.entry.music = o.music;
  if (!S.entry.sections.find(s => s.id === S.secId)) S.secId = S.entry.sections[0].id;
  S.sel = null;
  if (o.music && !MUS.has(o.music.src)) loadMusic(o.music.src).then(() => { S.ver++; draw(); });
  changed();
}
function undo() { if (!S.hist.past.length || S.recording) return; S.hist.future.push(snap()); restore(S.hist.past.pop()); toast('Kumottu'); }
function redo() { if (!S.hist.future.length || S.recording) return; S.hist.past.push(snap()); restore(S.hist.future.pop()); toast('Tehty uudelleen'); }
function changed() {
  S.ver++; mergeClips();
  S.pos = clamp(S.pos, 0, epDur());
  if (S.view.fit) fitView(); else clampView();
  scheduleSave();
  if (Player.playing) Player.start(Math.round(S.pos * SR));
  renderAll();
}

/* ---- tallennus ---- */
let saveT = null;
function setSave(st) {
  S.saveState = st; if (st === 'saved') S.savedAt = Date.now();
  const c = $('#saveChip'); if (!c) return;
  const txt = {
    saved: 'Tallennettu',
    saving: 'Tallennetaan…', memory: 'Esikatselu: muutokset eivät säily', err: 'Tallennus epäonnistui – vie tiedostoksi', rec: 'Äänitetään – tallentuu jatkuvasti',
  }[st];
  c.className = 'chip ' + ({ saved: '', saving: 'st-busy', memory: 'st-warn', err: 'st-err', rec: 'st-rec' }[st]);
  c.querySelector('span').textContent = txt;
}
function scheduleSave() {
  if (!S.entry) return;
  S.entry.updated = Date.now();
  if (!S.dbOk) { setSave('memory'); return; }
  setSave('saving'); clearTimeout(saveT); saveT = setTimeout(saveNow, 350);
}
async function saveEntry(e) {
  e.dur = e.sections.reduce((a, s) => a + secDur(s), 0);
  e.bars = e.sections.map(s => ({ h: s.hue, d: secDur(s) }));
  if (S.dbOk) await DB.put('entries', clone(e));
}
async function saveNow() {
  try { await saveEntry(S.entry); setSave(S.recording ? 'rec' : 'saved'); } catch (e) { console.warn(e); setSave('err'); }
}
