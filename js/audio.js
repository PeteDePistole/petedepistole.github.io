// Kaiku – Äänikonteksti, äänilähteet ja analyysi
'use strict';

/* =========================================================
   Ääni: konteksti, lähteet, analyysi
   ========================================================= */
let AC = null, SR = 48000;
function ac() {
  if (!AC) {
    const C = window.AudioContext || window.webkitAudioContext;
    try { AC = new C({ latencyHint: 'playback', sampleRate: SR }); }
    catch (e) { try { AC = new C({ latencyHint: 'playback' }); } catch (e2) { AC = new C(); } }
    SR = AC.sampleRate;
  }
  return AC;
}
const SRC = new Map();   // puheäänitteet: id -> {id,len,data:Float32Array|Int16Array,sc,peaks,rms,nb}
const scaleOf = d => d instanceof Float32Array ? 1 : 1 / 32768;
const MUS = new Map();   // taustamusiikit: id -> {L,R,len}

class GrowF {
  constructor(n = 8192) { this.a = new Float32Array(n); this.n = 0; }
  push(v) { if (this.n === this.a.length) { const b = new Float32Array(this.a.length * 2); b.set(this.a); this.a = b; } this.a[this.n++] = v; }
}
function analyze(d) {
  const sc = scaleOf(d), nb = Math.ceil(d.length / BUCKET), P = new Float32Array(nb), R = new Float32Array(nb);
  for (let b = 0; b < nb; b++) {
    let m = 0, s = 0; const st = b * BUCKET, e = Math.min(d.length, st + BUCKET);
    for (let i = st; i < e; i++) { const v = d[i]; const a = v < 0 ? -v : v; if (a > m) m = a; s += v * v; }
    P[b] = m * sc; R[b] = Math.sqrt(s / Math.max(1, e - st)) * sc;
  }
  return { peaks: P, rms: R, nb };
}
function makeSource(id, data) {
  const a = analyze(data);
  const s = { id, len: data.length, data, sc: scaleOf(data), peaks: a.peaks, rms: a.rms, nb: a.nb };
  SRC.set(id, s); return s;
}
function f32ToI16(f) {
  const o = new Int16Array(f.length);
  for (let i = 0; i < f.length; i++) { let v = f[i]; v = v < -1 ? -1 : v > 1 ? 1 : v; o[i] = v < 0 ? v * 32768 : v * 32767; }
  return o;
}
function resample(d, from, to) {
  if (!from || from === to) return d;
  const ratio = from / to, n = Math.floor(d.length / ratio), o = new d.constructor(n);
  for (let i = 0; i < n; i++) { const x = i * ratio, j = Math.floor(x), f = x - j; const a = d[j], b = d[Math.min(j + 1, d.length - 1)]; o[i] = a + (b - a) * f; }
  return o;
}
const CHUNK = () => Math.round(SR * 4);
async function storePCM(id, data, extra) {
  if (!S.dbOk) return;
  await DB.put('sources', Object.assign({ id, kind: 'pcm', fmt: data instanceof Float32Array ? 'f32' : 'i16', sr: SR, length: data.length, done: true }, extra || {}));
  const C = CHUNK();
  for (let i = 0, k = 0; i < data.length; i += C, k++) await DB.put('chunks', { src: id, idx: k, buf: data.slice(i, i + C).buffer });
}
async function loadSource(id) {
  if (SRC.has(id)) return SRC.get(id);
  if (!S.dbOk) return null;
  const meta = await DB.get('sources', id);
  if (!meta) return null;
  const parts = (await DB.chunks(id)) || [];
  parts.sort((a, b) => a.idx - b.idx);
  const T = meta.fmt === 'f32' ? Float32Array : Int16Array;
  let n = 0; parts.forEach(p => n += p.buf.byteLength / T.BYTES_PER_ELEMENT);
  let d = new T(n), o = 0;
  for (const p of parts) { const a = new T(p.buf); d.set(a, o); o += a.length; }
  d = resample(d, meta.sr, SR);
  return makeSource(id, d);
}
function decode(ab) {
  return new Promise((res, rej) => {
    try { const p = ac().decodeAudioData(ab, res, rej); if (p && p.then) p.then(res, rej); } catch (e) { rej(e); }
  });
}
function toStereo(buf) {
  const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L;
  return { L, R, len: buf.length };
}
async function loadMusic(id) {
  if (MUS.has(id)) return MUS.get(id);
  let m = null;
  if (id === 'synth:pad') m = synthMusic(SR);
  else if (S.dbOk) {
    const meta = await DB.get('sources', id);
    if (meta && meta.blob) m = toStereo(await decode(await meta.blob.arrayBuffer()));
    else if (meta && meta.kind === 'music-pcm') {
      const parts = ((await DB.chunks(id)) || []).sort((a, b) => a.idx - b.idx);
      let n = 0; parts.forEach(p => n += p.buf.byteLength / 4);
      const il = new Float32Array(n); let o = 0; for (const p of parts) { const a = new Float32Array(p.buf); il.set(a, o); o += a.length; }
      let L = new Float32Array(n >> 1), R = new Float32Array(n >> 1);
      for (let i = 0; i < L.length; i++) { L[i] = il[2 * i]; R[i] = il[2 * i + 1]; }
      L = resample(L, meta.sr, SR); R = resample(R, meta.sr, SR);
      m = { L, R, len: L.length };
    }
  }
  if (m) MUS.set(id, m);
  return m;
}
