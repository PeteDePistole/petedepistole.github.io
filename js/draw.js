// Kaiku – Piirtäminen: aaltomuoto, musiikkiraita ja yleisnäkymä
'use strict';

/* =========================================================
   Piirtäminen
   ========================================================= */
const COL = { ink: '#f3eee6', ink3: '#716c7e', rec: '#ff5d50', acc: '#f0d29a', music: '#8fcfb6' };
let hatch = null;
function hatchPattern(g) {
  if (hatch) return hatch;
  const c = document.createElement('canvas'), s = Math.round(9 * DPR); c.width = c.height = s;
  const x = c.getContext('2d'); x.strokeStyle = 'rgba(255,93,80,.34)'; x.lineWidth = 1.2 * DPR;
  x.beginPath(); x.moveTo(-1, s + 1); x.lineTo(s + 1, -1); x.stroke();
  hatch = g.createPattern(c, 'repeat'); return hatch;
}
function rr(g, x, y, w, h, r) {
  r = Math.min(r, w / 2, h / 2);
  g.beginPath(); g.moveTo(x + r, y); g.lineTo(x + w - r, y); g.quadraticCurveTo(x + w, y, x + w, y + r); g.lineTo(x + w, y + h - r);
  g.quadraticCurveTo(x + w, y + h, x + w - r, y + h); g.lineTo(x + r, y + h); g.quadraticCurveTo(x, y + h, x, y + h - r); g.lineTo(x, y + r); g.quadraticCurveTo(x, y, x + r, y); g.closePath();
}
function sizeCanvas(c) {
  const r = c.parentElement.getBoundingClientRect(), w = Math.round(r.width * DPR), h = Math.round(r.height * DPR);
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; return true; }
  return false;
}
function drawAll() { drawWave(); drawOverview(); }
function draw() { drawAll(); }
const WC = { key: '', p: null };
function niceStep(pxPerSec) {
  const c = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600];
  for (const s of c) if (s * pxPerSec >= 70 * DPR) return s; return 7200;
}
const MPK = new Map();
function musPeaks(id) {
  const M = MUS.get(id); if (!M) return null;
  let o = MPK.get(id); if (o && o.M === M) return o;
  const nb = Math.ceil(M.len / BUCKET), P = new Float32Array(nb); let mx = 0;
  for (let b = 0; b < nb; b++) {
    let m = 0; const e = Math.min(M.len, (b + 1) * BUCKET);
    for (let i = b * BUCKET; i < e; i++) { const l = M.L[i], r = M.R[i]; const a = Math.max(l < 0 ? -l : l, r < 0 ? -r : r); if (a > m) m = a; }
    P[b] = m; if (m > mx) mx = m;
  }
  o = { M, P, nb, mx: mx || 1 }; MPK.set(id, o); return o;
}
function musRange(o, loop, g0, dt, n) {
  const out = new Float32Array(n); if (!o || !o.nb) return out;
  const span = Math.max(1, Math.round(dt * SR / BUCKET));
  for (let k = 0; k < n; k++) {
    const i0 = Math.floor((g0 + k * dt) * SR / BUCKET); let m = 0; if (i0 < 0) continue;
    for (let j = 0; j < span; j++) { let i = i0 + j; if (loop) i %= o.nb; else if (i >= o.nb) break; if (o.P[i] > m) m = o.P[i]; }
    out[k] = m / o.mx;
  }
  return out;
}
function drawWave() {
  if (!S.entry) return;
  const c = $('#wC'), g = c.getContext('2d'), W = c.width, H = c.height; if (!W || !H) return;
  g.clearRect(0, 0, W, H);
  const sec = cur(), D = secDur(sec), hue = HUES[sec.hue], v = S.view, pad = Math.round(PAD * DPR), iw = W - 2 * pad;
  $('#empty').hidden = !(D <= 0.001 && !S.recording);
  const X = t => pad + (t - v.t0) / v.span * iw;
  const RX = t => Math.round(X(t));
  // Kun taustamusiikki on mukana, puheen aaltomuoto vie ylemmät 2/3 ja musiikki näkyy sen alla.
  const mus = hasMusic(), top = Math.round(24 * DPR), bot = Math.round(H - 12 * DPR);
  const mGap = mus ? Math.round(18 * DPR) : 0, vBot = mus ? Math.round(top + (bot - top - mGap) * 2 / 3) : bot, mTop = vBot + mGap;
  const mid = Math.round((top + vBot) / 2), half = (vBot - top) / 2;
  if (D <= 0 && !S.recording) return;
  // aikaviivain (kokonaisiin pikseleihin, ettei teksti värise vierittäessä)
  g.font = `${10.5 * DPR}px -apple-system,system-ui,sans-serif`; g.textBaseline = 'middle';
  const stp = niceStep(iw / v.span);
  for (let t = Math.ceil(v.t0 / stp) * stp; t <= v.t0 + v.span + 1e-6; t += stp) {
    const x = RX(t), lbl = fmt(t, stp < 1);
    g.fillStyle = 'rgba(232,225,255,.12)'; g.fillRect(x, Math.round(6 * DPR), Math.max(1, Math.round(DPR)), Math.round(6 * DPR));
    if (x + 4 * DPR + g.measureText(lbl).width < W - 6 * DPR) { g.fillStyle = COL.ink3; g.fillText(lbl, x + Math.round(4 * DPR), Math.round(9 * DPR)); }
  }
  g.fillStyle = 'rgba(232,225,255,.06)'; g.fillRect(pad, mid, iw, Math.max(1, Math.round(DPR)));
  // Palkit lasketaan kiinteästä aikaruudukosta (palkki k = aika k·dt). Vieritettäessä palkit eivät
  // vaihda korkeutta vaan liukuvat kokonaisina; koko ruudukko pyöristetään kerran kokonaisiin pikseleihin.
  const step = Math.max(3, Math.round(4 * DPR)), bw = Math.max(2, Math.round(2.4 * DPR));
  const dt = v.span * step / iw, k0 = Math.floor(v.t0 / dt + 1e-9), n = Math.ceil(iw / step) + 2;
  const key = [S.ver, sec.id, k0, dt.toPrecision(12), n].join('|');
  if (WC.key !== key) { WC.key = key; WC.p = secPeaks(sec, k0 * dt, dt, n); }
  const P = WC.p, gain = (S.recording ? (S.frozen || { disp: 1 }) : stats()).disp;
  const local = S.pos - secOffset(sec.id), sel = S.sel, sil = S.sil ? detectSilence(sec, S.sil) : null;
  const yT = top - Math.round(6 * DPR), yH = bot - top + Math.round(12 * DPR);
  if (sel) { g.fillStyle = hexA(COL.acc, 0.09); g.fillRect(RX(sel.a), yT, RX(sel.b) - RX(sel.a), yH); }
  if (sil) for (const [a, b] of sil) {
    const x0 = RX(a), x1 = RX(b); if (x1 < 0 || x0 > W) continue;
    g.fillStyle = 'rgba(255,93,80,.07)'; g.fillRect(x0, yT, x1 - x0, yH);
    g.fillStyle = hatchPattern(g); g.fillRect(x0, yT, x1 - x0, yH);
  }
  const dim = hexA(hue, 0.36), selC = COL.acc, silC = 'rgba(255,93,80,.55)';
  const recFrom = S.recording && REC.secId === sec.id ? REC.startLocal : Infinity;
  const ox = Math.round(pad + (k0 * dt - v.t0) / dt * step) + ((step - bw) >> 1);
  g.save(); g.beginPath(); g.rect(pad - bw, 0, iw + 2 * bw, H); g.clip();
  let si = 0;
  for (let k = 0; k < n; k++) {
    const t = (k0 + k + 0.5) * dt; if (t > D) break;
    const x = ox + k * step; if (x > W - pad + bw) break;
    const a = Math.min(1, P[k] * gain), h = Math.max(1, Math.round(Math.max(1.1 * DPR, Math.pow(a, 0.62) * half * 0.94)));
    let col;
    if (t >= recFrom) col = COL.rec;
    else {
      let inSil = false;
      if (sil) { while (si < sil.length && sil[si][1] < t) si++; inSil = si < sil.length && t >= sil[si][0] && t <= sil[si][1]; }
      if (inSil) col = silC; else if (sel && t >= sel.a && t <= sel.b) col = selC; else col = t <= local ? hue : dim;
    }
    g.fillStyle = col; rr(g, x, mid - h, bw, 2 * h, bw / 2); g.fill();
  }
  // taustamusiikin raita: sama aikaruudukko, näyttää voimakkuuden ja väistön puheen alla
  if (mus) {
    const m = S.entry.music, env = S.recording ? null : duckEnv(), EN = env ? env.length : 0, T = epDur(), off = secOffset(sec.id);
    const mMid = Math.round((mTop + bot) / 2), mHalf = (bot - mTop) / 2, vol = Math.max(0.15, m.vol), mDim = hexA(COL.music, 0.32);
    const mkey = key + '|' + m.src + '|' + (m.loop ? 1 : 0);
    if (WC.mkey !== mkey) { WC.mkey = mkey; WC.mp = musRange(musPeaks(m.src), m.loop, off + k0 * dt, dt, n); }
    const MPa = WC.mp;
    g.fillStyle = 'rgba(143,207,182,.1)'; g.fillRect(pad, mMid, iw, Math.max(1, Math.round(DPR)));
    for (let k = 0; k < n; k++) {
      const t = (k0 + k + 0.5) * dt; if (t > D) break;
      const x = ox + k * step; if (x > W - pad + bw) break;
      const gt = off + t, f = Math.floor(gt * SR / BUCKET);
      let e = env && f < EN ? env[f] : 1; if (gt < 2) e *= gt / 2; if (T - gt < 3) e *= Math.max(0, (T - gt) / 3);
      const a = Math.min(1, MPa[k] * e * vol), h = Math.max(1, Math.round(Math.max(1.1 * DPR, Math.pow(a, 0.62) * mHalf * 0.94)));
      g.fillStyle = t <= local ? COL.music : mDim; rr(g, x, mMid - h, bw, 2 * h, bw / 2); g.fill();
    }
  }
  g.restore();
  if (mus) {
    g.font = `${10.5 * DPR}px -apple-system,system-ui,sans-serif`; g.textBaseline = 'middle';
    g.fillStyle = hexA(COL.music, 0.75); g.fillText('♪ Taustamusiikki', pad + Math.round(4 * DPR), Math.round(vBot + mGap / 2));
  }
  // leikkauskohdat
  let tt = 0; g.fillStyle = 'rgba(232,225,255,.28)';
  for (let i = 0; i < sec.clips.length - 1; i++) {
    const c1 = sec.clips[i], c2 = sec.clips[i + 1]; tt += c1.out - c1.in;
    if (c1.src === c2.src && Math.abs(c1.out - c2.in) < 1e-6) continue;
    const x = RX(tt); if (x < pad - 2 || x > W - pad + 2) continue;
    g.beginPath(); g.moveTo(x, bot + 3 * DPR); g.lineTo(x + 3.5 * DPR, bot + 8 * DPR); g.lineTo(x - 3.5 * DPR, bot + 8 * DPR); g.closePath(); g.fill();
  }
  // valinnan reunat
  const lw = Math.max(1, Math.round(1.5 * DPR));
  if (sel) for (const t of [sel.a, sel.b]) {
    const x = RX(t); g.fillStyle = selC; g.fillRect(x - (lw >> 1), yT, lw, yH);
    rr(g, x - Math.round(5 * DPR), mid - Math.round(17 * DPR), Math.round(10 * DPR), Math.round(34 * DPR), 5 * DPR); g.fill();
    g.fillStyle = 'rgba(29,23,14,.55)';
    g.fillRect(x - Math.round(1.75 * DPR), mid - Math.round(7 * DPR), Math.max(1, Math.round(DPR)), Math.round(14 * DPR)); g.fillRect(x + Math.round(0.75 * DPR), mid - Math.round(7 * DPR), Math.max(1, Math.round(DPR)), Math.round(14 * DPR));
  }
  // toistokohta
  const ph = S.recording ? D : local;
  if (ph >= -1e-6 && ph <= D + 1e-6) {
    const x = RX(ph); if (x >= pad - 2 && x <= W - pad + 2) {
      g.fillStyle = S.recording ? COL.rec : COL.ink;
      g.fillRect(x - (lw >> 1), top - Math.round(8 * DPR), lw, bot - top + Math.round(14 * DPR));
      g.beginPath(); g.arc(x, top - 8 * DPR, 4.5 * DPR, 0, Math.PI * 2); g.fill();
    }
  }
}
function drawOverview() {
  if (!S.entry) return;
  const c = $('#ovC'), g = c.getContext('2d'), W = c.width, H = c.height; if (!W || !H) return;
  g.clearRect(0, 0, W, H);
  const T = epDur(), pad = (PAD + 1) * DPR, iw = W - 2 * pad, laneT = 2 * DPR, laneH = H - 4 * DPR;
  if (T <= 0) {
    g.strokeStyle = 'rgba(232,225,255,.12)'; g.setLineDash([4 * DPR, 4 * DPR]); g.lineWidth = DPR;
    rr(g, 0.5 * DPR, laneT + 0.5, W - DPR, laneH - 1, 10 * DPR); g.stroke(); g.setLineDash([]);
    g.fillStyle = COL.ink3; g.font = `${11.5 * DPR}px -apple-system,system-ui,sans-serif`; g.textBaseline = 'middle';
    g.fillText('Koko nauhoitus näkyy tässä, kun aloitat', pad + 14 * DPR, laneT + laneH / 2); return;
  }
  const disp = (S.recording ? (S.frozen || { disp: 1 }) : stats()).disp, gap = 3 * DPR;
  let t = 0;
  for (const sec of S.entry.sections) {
    const d = secDur(sec), x0 = pad + t / T * iw, x1 = pad + (t + d) / T * iw, w = Math.max(2 * DPR, x1 - x0 - gap), on = sec.id === S.secId, hue = HUES[sec.hue];
    t += d; if (d <= 0) continue;
    // ensimmäinen ja viimeinen laatikko ulottuvat aaltomuodon reunoihin asti (sisältö ja toistoviiva pysyvät samassa linjassa)
    const bx = x0 <= pad + 0.5 ? 0.5 * DPR : x0, bw = (t >= T - 1e-6 ? W - 0.5 * DPR : x0 + w) - bx;
    g.fillStyle = hexA(hue, on ? 0.16 : 0.08); rr(g, bx, laneT, bw, laneH, 9 * DPR); g.fill();
    if (on) { g.strokeStyle = hexA(hue, 0.7); g.lineWidth = 1.2 * DPR; rr(g, bx + 0.6 * DPR, laneT + 0.6 * DPR, bw - 1.2 * DPR, laneH - 1.2 * DPR, 9 * DPR); g.stroke(); }
    const nb = Math.max(1, Math.floor((w - 8 * DPR) / (2 * DPR)));
    if (nb > 1) {
      let dtq = d / nb, nq = nb;
      if (S.recording) { dtq = Math.pow(2, Math.ceil(Math.log2(dtq) * 4) / 4); nq = Math.max(1, Math.min(nb, Math.ceil(d / dtq))); }
      const pk = S.recording ? secPeaks(sec, 0, dtq, nq) : memo('ov' + sec.id + '|' + nb, () => secPeaks(sec, 0, d / nb, nb));
      const pxs = (w - 8 * DPR) * dtq / d, bw2 = Math.max(1, Math.round(1.2 * DPR));
      g.fillStyle = hexA(hue, on ? 0.85 : 0.55);
      const my = Math.round(laneT + laneH / 2);
      for (let k = 0; k < nq; k++) { const h = Math.max(1, Math.round(Math.max(0.6 * DPR, Math.pow(Math.min(1, pk[k] * disp), 0.7) * laneH * 0.36))); g.fillRect(Math.round(x0 + 4 * DPR + k * pxs), my - h, bw2, 2 * h); }
    }
    if (S.sil && (S.sil.scope === 'all' || on)) {
      g.fillStyle = 'rgba(255,93,80,.5)';
      for (const [a, b] of detectSilence(sec, S.sil)) { const xa = x0 + a / d * (x1 - x0), xb = x0 + b / d * (x1 - x0); g.fillRect(xa, laneT + laneH - 4 * DPR, Math.max(DPR, xb - xa), 3 * DPR); }
    }
    if (on && !S.view.fit) {
      const xa = x0 + S.view.t0 / d * (x1 - x0), xb = x0 + (S.view.t0 + S.view.span) / d * (x1 - x0);
      g.strokeStyle = hexA(COL.acc, 0.9); g.lineWidth = 1.5 * DPR; rr(g, xa, laneT - 0.5 * DPR, Math.max(4 * DPR, xb - xa), laneH + DPR, 6 * DPR); g.stroke();
    }
  }
  // toistokohta
  const x = pad + clamp(S.pos / T, 0, 1) * iw;
  g.fillStyle = S.recording ? COL.rec : COL.ink; g.fillRect(x - 0.75 * DPR, 0, 1.5 * DPR, H);
}
