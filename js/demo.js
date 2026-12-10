// Kaiku – Esimerkkiaineisto (syntetisoitu puhe ja taustamusiikki)
'use strict';

/* =========================================================
   Esimerkkiaineisto (syntetisoitu, jotta muokkausta voi kokeilla heti)
   ========================================================= */
function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
function synthVoice(sr) {
  const R = rng(11), total = Math.round(sr * 70), out = new Float32Array(total);
  const V = [[730, 1090], [530, 1840], [300, 2250], [570, 840], [320, 870], [660, 1700], [460, 1500], [300, 1950]];
  const res = (f, bw) => { const r = Math.exp(-Math.PI * bw / sr), w = 2 * Math.PI * f / sr; return [2 * r * Math.cos(w), -r * r, 1 - r]; };
  function syl(p, n, v, f0, amp, cons) {
    const A = res(v[0], 80), B = res(v[1], 110), C = res(2650, 180);
    let a1 = 0, a2 = 0, b1 = 0, b2 = 0, c1 = 0, c2 = 0, ph = 0;
    const att = Math.round(sr * 0.03), rel = Math.round(sr * 0.06), cn = Math.round(sr * 0.04);
    for (let k = 0; k < n && p + k < total; k++) {
      ph += f0 * (1 + 0.03 * Math.sin(k * 2 * Math.PI * 5.5 / sr)) / sr; if (ph >= 1) ph -= 1;
      const x = 2 * ph - 1;
      const ya = A[2] * x + A[0] * a1 + A[1] * a2; a2 = a1; a1 = ya;
      const yb = B[2] * x + B[0] * b1 + B[1] * b2; b2 = b1; b1 = yb;
      const yc = C[2] * x + C[0] * c1 + C[1] * c2; c2 = c1; c1 = yc;
      let e = k < att ? k / att : (n - k < rel ? (n - k) / rel : 1); e = e * e * (3 - 2 * e);
      let s = (ya + 0.55 * yb + 0.2 * yc) * e * amp;
      if (cons && k < cn) s += (R() * 2 - 1) * 0.25 * (1 - k / cn);
      out[p + k] += s;
    }
  }
  function phrase(start, dur) {
    const n = Math.max(4, Math.round(dur * 4.4)); let p = start;
    const f0a = 122 + R() * 28, f0b = 92 + R() * 12;
    for (let i = 0; i < n; i++) {
      const sd = Math.round(sr * (0.11 + R() * 0.13));
      syl(p, sd, V[Math.floor(R() * V.length)], f0a + (f0b - f0a) * (i / (n - 1)) + (R() - 0.5) * 14, 0.55 + R() * 0.45, R() < 0.5);
      p += sd + Math.round(sr * R() * 0.035);
      if (p >= total) break;
    }
    return p;
  }
  const gaps = []; const longAt = new Set([1, 3, 6, 8, 11, 13]);
  let t = Math.round(sr * 1.4), pi = 0;
  while (t < total - sr * 3.5) {
    const end = phrase(t, 1.6 + R() * 2.4);
    const long = longAt.has(pi);
    const gap = long ? 2.3 + R() * 2.4 : 0.3 + R() * 0.4;
    gaps.push({ a: end / sr, b: end / sr + gap, long });
    t = Math.round(end + gap * sr); pi++;
  }
  let pk = 0; for (let i = 0; i < total; i++) { const a = Math.abs(out[i]); if (a > pk) pk = a; }
  const g = 0.42 / (pk || 1);
  for (let i = 0; i < total; i++) out[i] = out[i] * g + (R() * 2 - 1) * 0.0011;
  return { data: f32ToI16(out), gaps, dur: total / sr };
}
function synthMusic(sr) {
  const len = Math.round(sr * 16), L = new Float32Array(len), Rr = new Float32Array(len), slot = len / 4;
  const chords = [[50, 62, 66, 69, 73, 76], [47, 59, 62, 66, 69, 74], [43, 55, 59, 62, 66, 71], [45, 57, 61, 64, 69, 71]];
  chords.forEach((notes, ci) => {
    const c0 = (ci + 0.5) * slot;
    notes.forEach((m, ni) => {
      const f = 440 * Math.pow(2, (m - 69) / 12);
      const pan = ni === 0 ? 0 : (ni % 2 ? -0.45 : 0.45), gl = Math.sqrt(0.5 * (1 - pan)), gr = Math.sqrt(0.5 * (1 + pan));
      const amp = ni === 0 ? 0.16 : 0.065, w1 = 2 * Math.PI * f / sr, w2 = 2 * Math.PI * f * 1.003 / sr;
      for (let k = -slot; k < slot; k++) {
        const idx = ((Math.round(c0 + k) % len) + len) % len;
        const win = 0.5 + 0.5 * Math.cos(Math.PI * k / slot);
        const s = (Math.sin(w1 * k) + 0.6 * Math.sin(w2 * k) + 0.12 * Math.sin(2 * w1 * k)) * win * amp;
        L[idx] += s * gl; Rr[idx] += s * gr;
      }
    });
  });
  let pk = 0; for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs(L[i]), Math.abs(Rr[i]));
  const g = 0.55 / (pk || 1); for (let i = 0; i < len; i++) { L[i] *= g; Rr[i] *= g; }
  return { L, R: Rr, len };
}
async function makeDemo() {
  const v = synthVoice(SR); const id = uid();
  makeSource(id, v.data);
  if (S.dbOk) { try { await storePCM(id, v.data, { name: 'Esimerkki' }); } catch (e) { } }
  const longs = v.gaps.filter(g => g.long);
  const pick = target => longs.reduce((b, g) => Math.abs((g.a + g.b) / 2 - target) < Math.abs((b.a + b.b) / 2 - target) ? g : b, longs[0]);
  const s1 = pick(v.dur * 0.3), s2 = pick(v.dur * 0.68);
  const c1 = (s1.a + s1.b) / 2, c2 = (s2.a + s2.b) / 2;
  const now = Date.now();
  return {
    id: uid(), title: 'Esimerkki: aamun ajatukset', created: now - 3600e3, updated: now, normalize: true, demo: true,
    sections: [
      { id: uid(), name: 'Alkusanat', hue: 0, clips: [{ src: id, in: 0, out: c1 }] },
      { id: uid(), name: 'Päivän tapahtumat', hue: 1, clips: [{ src: id, in: c1, out: c2 }] },
      { id: uid(), name: 'Ajatuksia huomiseen', hue: 2, clips: [{ src: id, in: c2, out: v.dur }] },
    ],
    music: { src: 'synth:pad', name: 'Esimerkki: rauhallinen pohja', vol: 0.55, duck: true, loop: true },
  };
}
