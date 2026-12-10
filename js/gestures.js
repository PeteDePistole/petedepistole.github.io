// Kaiku – Eleet: napautus, valinta, nipistys ja yleisnäkymän selaus
'use strict';

/* =========================================================
   Eleet
   ========================================================= */
function setupGestures() {
  const w = $('#wave'), G = { ptrs: new Map(), mode: null };
  const rect = () => w.getBoundingClientRect();
  const tAt = x => { const r = rect(), iw = r.width - 2 * PAD; return S.view.t0 + (x - PAD) / iw * S.view.span; };
  const xOf = t => { const r = rect(), iw = r.width - 2 * PAD; return PAD + (t - S.view.t0) / S.view.span * iw; };
  w.addEventListener('pointerdown', e => {
    if (S.recording || !S.entry) return;
    const D = secDur(cur()); if (D <= 0) return;
    try { w.setPointerCapture(e.pointerId); } catch (err) { }
    G.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (G.ptrs.size === 2) {
      const [p1, p2] = [...G.ptrs.values()], r = rect();
      G.mode = 'pinch'; S.sel = G.selBefore;
      G.d0 = Math.max(20, Math.abs(p1.x - p2.x)); G.cx0 = (p1.x + p2.x) / 2 - r.left; G.tc = tAt(G.cx0); G.span0 = S.view.span;
      drawWave(); return;
    }
    if (G.ptrs.size > 2) return;
    const x = e.clientX - rect().left; G.x0 = x; G.t0 = clamp(tAt(x), 0, D); G.selBefore = S.sel; G.mode = 'pending';
    if (S.sel) { if (Math.abs(x - xOf(S.sel.a)) < 24) G.mode = 'ea'; else if (Math.abs(x - xOf(S.sel.b)) < 24) G.mode = 'eb'; }
  });
  w.addEventListener('pointermove', e => {
    if (!G.ptrs.has(e.pointerId)) return;
    G.ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const D = secDur(cur()), r = rect();
    if (G.mode === 'pinch' && G.ptrs.size >= 2) {
      const [p1, p2] = [...G.ptrs.values()], d = Math.max(20, Math.abs(p1.x - p2.x)), cx = (p1.x + p2.x) / 2 - r.left, iw = r.width - 2 * PAD;
      const span = clamp(G.span0 * G.d0 / d, 0.4, Math.max(D, 1));
      S.view = { t0: G.tc - (cx - PAD) / iw * span, span, fit: false }; clampView(); drawAll(); renderZoom(); return;
    }
    const x = e.clientX - r.left, t = clamp(tAt(x), 0, D);
    if (G.mode === 'pending' && Math.abs(x - G.x0) > 7) G.mode = 'sel';
    if (G.mode === 'sel') { S.sel = { a: Math.min(G.t0, t), b: Math.max(G.t0, t) }; if (S.sil) S.sil = null; drawWave(); }
    else if (G.mode === 'ea' || G.mode === 'eb') {
      const o = G.mode === 'ea' ? S.sel.b : S.sel.a;
      S.sel = { a: Math.min(o, t), b: Math.max(o, t) }; if (t > o && G.mode === 'ea') G.mode = 'eb'; else if (t < o && G.mode === 'eb') G.mode = 'ea';
      drawWave();
    }
  });
  const end = e => {
    if (!G.ptrs.has(e.pointerId)) return;
    G.ptrs.delete(e.pointerId);
    if (G.mode === 'pinch') { if (!G.ptrs.size) G.mode = null; return; }
    const D = secDur(cur());
    if (G.mode === 'pending') {
      const t = G.t0;
      if (!(S.sel && t >= S.sel.a && t <= S.sel.b)) S.sel = null;
      S.pos = secOffset(cur().id) + t;
      if (Player.playing) Player.start(Math.round(S.pos * SR));
      renderTools(); renderClock(); drawAll();
    } else if (G.mode === 'sel' || G.mode === 'ea' || G.mode === 'eb') {
      if (S.sel && S.sel.b - S.sel.a < 0.08) S.sel = null;
      if (S.sel) { S.sel.a = clamp(S.sel.a, 0, D); S.sel.b = clamp(S.sel.b, 0, D); }
      renderTools(); drawWave();
    }
    G.mode = null;
  };
  w.addEventListener('pointerup', end); w.addEventListener('pointercancel', end);
  w.addEventListener('wheel', e => {
    if (!S.entry || secDur(cur()) <= 0) return; e.preventDefault();
    if (e.ctrlKey || e.metaKey) { const r = rect(); zoomAt(Math.exp(e.deltaY * 0.01), tAt(e.clientX - r.left)); }
    else { const iw = rect().width - 2 * PAD; S.view.t0 += (e.deltaX || e.deltaY) / iw * S.view.span; S.view.fit = false; clampView(); drawAll(); renderZoom(); }
  }, { passive: false });

  const ov = $('#ov'); let ovDown = false, wasPlaying = false;
  const ovSeek = e => {
    const T = epDur(); if (T <= 0) return; const r = ov.getBoundingClientRect();
    S.pos = clamp((e.clientX - r.left - (PAD + 1)) / (r.width - 2 * (PAD + 1)), 0, 1) * T; follow(true);
    renderClock(); renderTools(); drawAll();
  };
  ov.addEventListener('pointerdown', e => { if (S.recording) return; ovDown = true; try { ov.setPointerCapture(e.pointerId); } catch (er) { } wasPlaying = Player.playing; if (wasPlaying) Player.stop(true); ovSeek(e); });
  ov.addEventListener('pointermove', e => { if (ovDown) ovSeek(e); });
  const ovEnd = () => { if (!ovDown) return; ovDown = false; if (wasPlaying) Player.start(Math.round(S.pos * SR)); };
  ov.addEventListener('pointerup', ovEnd); ov.addEventListener('pointercancel', ovEnd);
}
