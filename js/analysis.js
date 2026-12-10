// Kaiku – Aikajana, aaltomuodon huiput, tilastot, taukojen tunnistus ja väistö
'use strict';

/* =========================================================
   Aikajana, aaltomuoto, taukojen tunnistus
   ========================================================= */
const memoMap = new Map();
function memo(key, f) {
  const k = S.ver + '|' + key;
  if (memoMap.has(k)) return memoMap.get(k);
  if (memoMap.size > 60) memoMap.clear();
  const v = f(); memoMap.set(k, v); return v;
}
function timeline() {
  return memo('tl', () => {
    const segs = []; let g = 0; const secs = [];
    for (const sec of S.entry.sections) {
      const start = g;
      for (const c of sec.clips) {
        const s = SRC.get(c.src); if (!s || !s.data) continue;
        const a = Math.round(c.in * SR), b = Math.min(Math.round(c.out * SR), s.len);
        if (b <= a) continue;
        const prev = segs[segs.length - 1];
        const cont = prev && prev.src === s && prev.a + prev.len === a;
        if (prev && !cont) prev.fo = true;
        segs.push({ src: s, a, len: b - a, g, fi: !cont, fo: false });
        g += b - a;
      }
      secs.push({ id: sec.id, start, end: g });
    }
    if (segs.length) segs[segs.length - 1].fo = true;
    return { segs, secs, total: g };
  });
}
function secPeaks(sec, t0, dt, n) {
  const out = new Float32Array(n), C = sec.clips;
  let ci = 0, cs = 0;
  for (let k = 0; k < n; k++) {
    const a = t0 + k * dt, b = a + dt; let m = 0;
    while (ci < C.length && cs + (C[ci].out - C[ci].in) <= a) { cs += C[ci].out - C[ci].in; ci++; }
    let j = ci, js = cs;
    while (j < C.length && js < b) {
      const c = C[j], d = c.out - c.in, s = SRC.get(c.src);
      if (s && s.peaks) {
        const x0 = Math.max(a, js) - js + c.in, x1 = Math.min(b, js + d) - js + c.in;
        let i0 = Math.floor(x0 * SR / BUCKET), i1 = Math.ceil(x1 * SR / BUCKET); if (i1 <= i0) i1 = i0 + 1;
        const P = s.peaks, lim = Math.min(i1, s.nb);
        for (let i = i0; i < lim; i++) if (P[i] > m) m = P[i];
      }
      js += d; j++;
    }
    out[k] = m;
  }
  return out;
}
function secFrames(sec) {
  return memo('fr' + sec.id, () => {
    const D = secDur(sec), n = Math.max(0, Math.floor(D * SR / BUCKET));
    const rms = new Float32Array(n), pk = new Float32Array(n), C = sec.clips, dt = BUCKET / SR;
    let ci = 0, cs = 0;
    for (let k = 0; k < n; k++) {
      const t = (k + 0.5) * dt;
      while (ci < C.length && cs + (C[ci].out - C[ci].in) <= t) { cs += C[ci].out - C[ci].in; ci++; }
      if (ci >= C.length) break;
      const c = C[ci], s = SRC.get(c.src); if (!s || !s.rms) continue;
      const i = Math.floor((c.in + t - cs) * SR / BUCKET);
      if (i < s.nb) { rms[k] = s.rms[i]; pk[k] = s.peaks[i]; }
    }
    return { rms, pk };
  });
}
function stats() {
  return memo('stats', () => {
    const fr = S.entry.sections.map(secFrames); let n = 0; fr.forEach(f => n += f.rms.length);
    if (n < 40) return { thr: -50, gain: 1, disp: 1 };
    const step = Math.max(1, Math.floor(n / 150000)), dbs = [], pks = [];
    for (const f of fr) for (let i = 0; i < f.rms.length; i += step) { dbs.push(lin2db(f.rms[i])); pks.push(f.pk[i]); }
    const sd = Float32Array.from(dbs).sort(), q = p => sd[Math.min(sd.length - 1, Math.floor(p * sd.length))];
    const noise = q(0.1), speech = q(0.95);
    const thr = noise + clamp((speech - noise) * 0.38, 6, 24);
    const act = dbs.filter(v => v > thr).sort((a, b) => a - b);
    const med = act.length ? act[act.length >> 1] : speech;
    const ps = Float32Array.from(pks).sort();
    const p999 = ps[Math.min(ps.length - 1, Math.floor(ps.length * 0.999))] || 1;
    const p995 = ps[Math.min(ps.length - 1, Math.floor(ps.length * 0.995))] || 1;
    const gain = clamp(Math.min(db2lin(-19 - med), 0.97 / Math.max(p999, 1e-4)), 0.25, 12);
    const disp = clamp(0.92 / Math.max(p995, 1e-3), 0.6, 24);
    return { thr, gain, disp };
  });
}
function detectSilence(sec, o) {
  return memo('sil' + sec.id + '|' + o.min + '|' + o.keep + '|' + o.sens, () => {
    const { rms } = secFrames(sec), thr = db2lin(stats().thr + o.sens), dt = BUCKET / SR;
    const minF = Math.ceil(o.min / dt), D = secDur(sec), n = rms.length, out = [];
    const half = Math.max(o.keep / 2, 0.06), edge = 0.12;
    let k = 0;
    while (k < n) {
      if (rms[k] < thr) {
        let j = k; while (j < n && rms[j] < thr) j++;
        if (j - k >= minF) {
          const ra = k === 0 ? 0 : k * dt + half;
          const rb = j >= n ? D : j * dt - (k === 0 ? edge : half);
          const ra2 = (k === 0 || j < n) ? ra : k * dt + edge;
          if (rb - ra2 > 0.05) out.push([ra2, rb]);
        }
        k = j;
      } else k++;
    }
    return out;
  });
}
function duckEnv() {
  return memo('duck', () => {
    const parts = S.entry.sections.map(s => secFrames(s).rms);
    let n = 0; parts.forEach(p => n += p.length);
    const env = new Float32Array(n + 2).fill(1);
    const m = S.entry.music; if (!m || !m.duck || !n) return env;
    const thr = db2lin(stats().thr), fps = SR / BUCKET, hold = Math.round(0.35 * fps), depth = 0.36;
    const tgt = new Float32Array(n); let f = 0, last = -1e9;
    for (const p of parts) for (let i = 0; i < p.length; i++, f++) { if (p[i] > thr) last = f; tgt[f] = (f - last) <= hold ? depth : 1; }
    const dn = 1 - Math.exp(-1 / (0.08 * fps)), up = 1 - Math.exp(-1 / (0.9 * fps)), pre = 1 - Math.exp(-1 / (0.3 * fps));
    const fw = new Float32Array(n); let e = 1;
    for (let i = 0; i < n; i++) { const t = tgt[i]; e += (t < e ? dn : up) * (t - e); fw[i] = e; }
    let b = 1;
    for (let i = n - 1; i >= 0; i--) { const t = tgt[i]; b += (t < b ? dn : pre) * (t - b); env[i] = Math.min(fw[i], b); }
    return env;
  });
}
