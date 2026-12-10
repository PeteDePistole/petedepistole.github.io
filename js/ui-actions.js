// Kaiku – Käyttöliittymä: taukojen poisto, toisto, seuraaminen
'use strict';

function closeSilence() { if (!S.sil) return; S.sil = null; renderTools(); drawAll(); }
function applySilence() {
  const o = S.sil, secs = o.scope === 'all' ? S.entry.sections : [cur()];
  const plan = secs.map(s => [s, detectSilence(s, o)]); let cnt = 0, tot = 0;
  const local = S.pos - secOffset(cur().id);
  edit(() => { for (const [s, R] of plan) for (let i = R.length - 1; i >= 0; i--) { cutRange(s, R[i][0], R[i][1]); cnt++; tot += R[i][1] - R[i][0]; } });
  S.sil = null; S.view.fit = true; fitView();
  S.pos = clamp(secOffset(cur().id) + Math.min(local, secDur(cur())), 0, epDur());
  renderAll();
  toast(`Poistettu ${plural(cnt, 'tauko', 'taukoa')} · ${fmt(tot, true)} lyhyempi`, { label: 'Kumoa', fn: undo });
}
function togglePlay() {
  if (S.recording || S.busy) return;
  if (Player.playing) { Player.stop(); renderAll(); return; }
  let from = S.pos; if (from >= epDur() - 0.05) from = 0;
  S.pos = from; Player.start(Math.round(from * SR));
}
function skip(d) {
  if (S.recording) return;
  S.pos = clamp(S.pos + d, 0, epDur()); follow(true);
  if (Player.playing) Player.start(Math.round(S.pos * SR));
  renderClock(); drawAll(); renderTools();
}
function follow(force) {
  const T = epDur(); let t = 0, hit = null;
  for (const s of S.entry.sections) { const d = secDur(s); if (S.pos < t + d || s === S.entry.sections[S.entry.sections.length - 1]) { hit = s; break; } t += d; }
  if (!hit) return;
  if (hit.id !== S.secId && secDur(hit) > 0) { S.secId = hit.id; S.sel = null; fitView(); renderRail(); renderSecHead(); renderTools(); renderTransport(); renderZoom(); }
  const local = S.pos - secOffset(S.secId), v = S.view;
  if (v.fit) return;
  if (force) { if (local < v.t0 || local > v.t0 + v.span) { v.t0 = local - v.span * 0.08; clampView(); } }
  else if (local > v.t0 + v.span * 0.4 || local < v.t0) { v.t0 = local - v.span * 0.4; clampView(); }
}
