// Kaiku – Kohinanpoisto (spektrinen portitus)
'use strict';

/* ---- kohinanpoisto (spektrinen portitus, kohinan sävy opitaan hiljaisista kohdista) ---- */
const FFTC = new Map();
function fftPlan(N) {
  if (FFTC.has(N)) return FFTC.get(N);
  const lg = Math.log2(N), rev = new Uint32Array(N);
  for (let i = 0; i < N; i++) { let r = 0, x = i; for (let b = 0; b < lg; b++) { r = (r << 1) | (x & 1); x >>= 1; } rev[i] = r; }
  const cs = new Float64Array(N / 2), sn = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) { cs[i] = Math.cos(2 * Math.PI * i / N); sn[i] = -Math.sin(2 * Math.PI * i / N); }
  const p = { N, rev, cs, sn }; FFTC.set(N, p); return p;
}
function fftRun(p, re, im, inv) {
  const N = p.N, rev = p.rev;
  for (let i = 0; i < N; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let size = 2; size <= N; size <<= 1) {
    const h = size >> 1, st = N / size;
    for (let i = 0; i < N; i += size) for (let j = 0, k = 0; j < h; j++, k += st) {
      const wr = p.cs[k], wi = inv ? -p.sn[k] : p.sn[k], a = i + j, b = a + h;
      const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
      re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
    }
  }
  if (inv) for (let i = 0; i < N; i++) { re[i] /= N; im[i] /= N; }
}
const NR_PRESET = { light: { alpha: 1.3, floor: 0.3 }, mid: { alpha: 2.2, floor: 0.14 }, strong: { alpha: 3.6, floor: 0.06 } };
async function denoise(d, sc, a0, a1, o, prog) {
  const N = 2048, H = 512, p = fftPlan(N), B = N / 2 + 1, len = a1 - a0;
  const win = new Float64Array(N); for (let i = 0; i < N; i++) win[i] = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N);
  const s0 = a0 - (N - H), nF = Math.ceil((a1 - s0) / H);
  const get = i => (i >= 0 && i < d.length ? d[i] * sc : 0);
  const re = new Float64Array(N), im = new Float64Array(N), en = new Float64Array(nF);
  for (let f = 0; f < nF; f++) { const s = s0 + f * H; let e = 0; for (let i = 0; i < N; i += 4) { const v = get(s + i); e += v * v; } en[f] = e; }
  const idx = []; for (let f = 0; f < nF; f++) if (en[f] > 1e-14) idx.push(f);
  idx.sort((x, y) => en[x] - en[y]);
  let q = idx.slice(0, Math.max(1, Math.floor(idx.length * 0.12)));
  if (q.length > 400) { const st = q.length / 400; q = Array.from({ length: 400 }, (_, i) => q[Math.floor(i * st)]); }
  const noise = new Float64Array(B);
  for (const f of q) {
    const s = s0 + f * H; for (let i = 0; i < N; i++) { re[i] = get(s + i) * win[i]; im[i] = 0; }
    fftRun(p, re, im, false); for (let k = 0; k < B; k++) noise[k] += re[k] * re[k] + im[k] * im[k];
  }
  for (let k = 0; k < B; k++) noise[k] /= Math.max(1, q.length);
  const out = new Float32Array(len), g = new Float64Array(B), gs = new Float64Array(B).fill(1), alpha = o.alpha, fl = o.floor;
  for (let f = 0; f < nF; f++) {
    const s = s0 + f * H;
    for (let i = 0; i < N; i++) { re[i] = get(s + i) * win[i]; im[i] = 0; }
    fftRun(p, re, im, false);
    for (let k = 0; k < B; k++) { const pw = re[k] * re[k] + im[k] * im[k] + 1e-20; g[k] = Math.sqrt(Math.max(0, 1 - alpha * noise[k] / pw)); }
    for (let k = 0; k < B; k++) {
      const v = (g[Math.max(0, k - 1)] + 2 * g[k] + g[Math.min(B - 1, k + 1)]) / 4;
      const sm = v > gs[k] ? v : gs[k] * 0.55 + v * 0.45;
      gs[k] = sm; const G = Math.max(fl, sm);
      re[k] *= G; im[k] *= G; if (k > 0 && k < N / 2) { re[N - k] = re[k]; im[N - k] = -im[k]; }
    }
    fftRun(p, re, im, true);
    for (let i = 0; i < N; i++) { const j = s + i - a0; if (j >= 0 && j < len) out[j] += re[i] * win[i] / 1.5; }
    if (f % 300 === 299) { if (prog) prog(f / nF); await sleep(0); }
  }
  return out;
}
function openNoise() { if (secDur(cur()) <= 0) return; S.sel = null; S.sil = null; S.nr = S.nr || { scope: 'sec', str: 'mid' }; renderTools(); drawAll(); }
function closeNoise() { if (!S.nr) return; S.nr = null; renderTools(); }
function renderNoise(t) {
  const o = S.nr;
  const seg = (id, vals, v) => `<div class="seg" id="${id}" role="group">${vals.map(([x, l]) => `<button data-v="${x}" class="${x === v ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  t.innerHTML = `<div class="panel">
    <div class="row"><span class="ptitle">Poista kohina</span>${seg('nScope', [['sec', 'Tämä osio'], ['all', 'Koko nauhoitus']], o.scope)}<span class="spacer"></span>
      <span class="sum">Poistaa tasaisen suhinan ja huminan. Kohinan sävy opitaan hiljaisista kohdista.</span></div>
    <div class="row"><span class="grp"><span class="lbl">Voimakkuus</span>${seg('nStr', [['light', 'Kevyt'], ['mid', 'Normaali'], ['strong', 'Vahva']], o.str)}</span>
      <span class="spacer"></span><button class="btn ghost" id="nClose">Sulje</button><button class="btn primary" id="nApply">${icon('denoise', 19)}<span>Poista kohina</span></button></div></div>`;
  t.querySelectorAll('#nScope button').forEach(b => b.onclick = () => { o.scope = b.dataset.v; renderTools(); });
  t.querySelectorAll('#nStr button').forEach(b => b.onclick = () => { o.str = b.dataset.v; renderTools(); });
  $('#nClose').onclick = closeNoise; $('#nApply').onclick = applyNoise;
}
async function applyNoise() {
  const o = S.nr; if (!o || S.busy || S.recording) return;
  const secs = o.scope === 'all' ? S.entry.sections : [cur()];
  const R = new Map();
  for (const s of secs) for (const c of s.clips) { const r = R.get(c.src) || { lo: Infinity, hi: 0 }; r.lo = Math.min(r.lo, c.in); r.hi = Math.max(r.hi, c.out); R.set(c.src, r); }
  let total = 0; R.forEach(r => total += r.hi - r.lo); if (total <= 0) return;
  Player.stop(); S.busy = true; showLoading('Poistetaan kohinaa… 0 %');
  const map = new Map(); let done = 0;
  try {
    for (const [id, r] of R) {
      const s = SRC.get(id); if (!s || !s.data) continue;
      const a0 = Math.max(0, Math.floor(r.lo * SR)), a1 = Math.min(s.len, Math.ceil(r.hi * SR)); if (a1 - a0 < SR * 0.1) continue;
      const out = await denoise(s.data, s.sc, a0, a1, NR_PRESET[o.str], f => showLoading('Poistetaan kohinaa… ' + Math.round((done + f * (r.hi - r.lo)) / total * 100) + ' %'));
      done += r.hi - r.lo;
      const nid = uid(); makeSource(nid, out);
      try { await storePCM(nid, out, { name: 'Kohina poistettu' }); } catch (e) { setSave('err'); }
      const off = a0 / SR; map.set(id, { nid, off, len: out.length / SR });
      const tr = S.entry.trans; if (tr && tr[id]) tr[nid] = tr[id].map(p => ({ a: p.a - off, b: p.b - off, text: p.text }));
    }
    edit(() => { for (const s of secs) s.clips = s.clips.map(c => { const m = map.get(c.src); return m ? { src: m.nid, in: clamp(c.in - m.off, 0, m.len), out: clamp(c.out - m.off, 0, m.len) } : c; }); });
    S.nr = null;
    toast('Kohina poistettu', { label: 'Kumoa', fn: undo });
  } catch (e) {
    console.warn(e); dialog({ title: 'Kohinanpoisto ei onnistunut', body: String(e && e.message || e) });
  } finally { S.busy = false; showLoading(false); renderAll(); }
}
