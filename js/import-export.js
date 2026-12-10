// Kaiku – Tuonti ja vienti tiedostoksi (WAV / M4A)
'use strict';

/* =========================================================
   Tuonti
   ========================================================= */
async function importVoice(file) {
  if (!file) return;
  S.busy = true; showLoading('Tuodaan äänitettä…');
  try {
    const buf = await decode(await file.arrayBuffer());
    const n = buf.length, ch = buf.numberOfChannels, mono = new Float32Array(n);
    for (let c = 0; c < ch; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i] / ch; }
    const data = mono, id = uid();
    makeSource(id, data);
    try { await storePCM(id, data, { name: file.name }); } catch (e) { setSave('err'); }
    // Tuotu äänite tulee aina omaksi osiokseen valitun osion perään (tyhjä osio käytetään sellaisenaan).
    const sec = cur(), name = file.name.replace(/\.[^.]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 60);
    let target;
    edit(() => {
      if (!sec.clips.length) { target = sec; if (name) sec.name = name; }
      else { target = newSection(); if (name) target.name = name; insertAfter(sec, target); }
      target.clips.push({ src: id, in: 0, out: data.length / SR });
      S.secId = target.id;
    });
    S.sel = null; S.pos = secOffset(target.id); fitView(); renderAll();
    toast('Tuotu omaksi osioksi · ' + fmt(data.length / SR), { label: 'Kumoa', fn: undo });
  } catch (e) {
    console.warn(e);
    dialog({ title: 'Tiedostoa ei voitu avata', body: 'Kokeile M4A-, MP3- tai WAV-tiedostoa. Sanelimen äänitteet saat Jaa › Tallenna tiedostoihin.' });
  } finally { S.busy = false; showLoading(false); }
}
async function importMusic(file) {
  if (!file) return;
  showLoading('Avataan kappaletta…');
  try {
    const ab = await file.arrayBuffer();
    const buf = await decode(ab.slice(0)); const id = uid();
    MUS.set(id, toStereo(buf));
    if (S.dbOk) { try { await DB.put('sources', { id, kind: 'file', blob: new Blob([ab], { type: file.type || 'audio/mpeg' }), name: file.name, done: true }); } catch (e) { setSave('err'); } }
    edit(() => { S.entry.music = { src: id, name: file.name.replace(/\.[^.]+$/, ''), vol: 0.55, duck: true, loop: true }; });
    toast('Taustamusiikki lisätty');
  } catch (e) {
    console.warn(e);
    dialog({ title: 'Kappaletta ei voitu avata', body: 'Kokeile M4A-, MP3- tai WAV-tiedostoa. Suojattuja Apple Music -kappaleita ei voi käyttää.' });
  } finally { showLoading(false); }
}

/* =========================================================
   Vienti tiedostoksi
   ========================================================= */
let DL = null;
let AAC_BR = 0;
async function aacSupported(ch) {
  AAC_BR = 0;
  try {
    if (typeof AudioEncoder === 'undefined' || typeof AudioData === 'undefined') return false;
    for (const br of (ch === 2 ? [256000, 192000, 160000] : [192000, 160000, 128000])) {
      const r = await AudioEncoder.isConfigSupported({ codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: ch, bitrate: br });
      if (r && r.supported) { AAC_BR = br; return true; }
    }
    return false;
  } catch (e) { return false; }
}
function loadScript(src) {
  return new Promise((res, rej) => {
    if (window.Mp4Muxer) return res();
    const s = document.createElement('script'); s.src = src; s.onload = () => res(); s.onerror = () => rej(new Error('Muunnoskirjasto ei latautunut'));
    document.head.appendChild(s);
  });
}
function wavHeader(frames, ch) {
  const b = new ArrayBuffer(44), v = new DataView(b), bytes = frames * ch * 3;
  const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  w(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true); v.setUint32(24, SR, true);
  v.setUint32(28, SR * ch * 3, true); v.setUint16(32, ch * 3, true); v.setUint16(34, 24, true);
  w(36, 'data'); v.setUint32(40, bytes, true);
  return b;
}
async function renderExport(format, onProg, abort) {
  const T = timeline(), total = T.total, music = hasMusic(), ch = music ? 2 : 1, g = voiceGain(), B = SR;
  const L = new Float32Array(B), R = music ? new Float32Array(B) : null;
  if (format === 'm4a') {
    await loadScript(MUXER_URL);
    const target = new Mp4Muxer.ArrayBufferTarget();
    const mux = new Mp4Muxer.Muxer({ target, audio: { codec: 'aac', numberOfChannels: ch, sampleRate: SR }, fastStart: 'in-memory' });
    let err = null;
    const enc = new AudioEncoder({ output: (c, m) => mux.addAudioChunk(c, m), error: e => { err = e; } });
    enc.configure({ codec: 'mp4a.40.2', sampleRate: SR, numberOfChannels: ch, bitrate: AAC_BR || (ch === 2 ? 256000 : 192000) });
    let k = 0;
    for (let s = 0; s < total; s += B, k++) {
      if (err) throw err; if (abort.v) throw new Error('abort');
      const n = Math.min(B, total - s); mixBlock(T, s, n, L, R, g);
      const d = new Float32Array(n * ch); d.set(L.subarray(0, n)); if (R) d.set(R.subarray(0, n), n);
      const ad = new AudioData({ format: 'f32-planar', sampleRate: SR, numberOfFrames: n, numberOfChannels: ch, timestamp: Math.round(s / SR * 1e6), data: d });
      enc.encode(ad); ad.close();
      onProg(s / total);
      if (k % 4 === 0 || enc.encodeQueueSize > 8) await sleep(0);
    }
    await enc.flush(); if (err) throw err;
    mux.finalize(); try { enc.close(); } catch (e) { }
    return new Blob([target.buffer], { type: 'audio/mp4' });
  }
  const parts = [wavHeader(total, ch)]; let k = 0;
  for (let s = 0; s < total; s += B, k++) {
    if (abort.v) throw new Error('abort');
    const n = Math.min(B, total - s); mixBlock(T, s, n, L, R, g);
    const o = new Uint8Array(n * ch * 3); let w = 0;
    for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
      const v = c ? R[i] : L[i];
      let q = Math.round(v * 8388607); q = q > 8388607 ? 8388607 : q < -8388608 ? -8388608 : q;
      o[w++] = q & 255; o[w++] = (q >> 8) & 255; o[w++] = (q >> 16) & 255;
    }
    parts.push(o.buffer); onProg(s / total);
    if (k % 6 === 0) await sleep(0);
  }
  return new Blob(parts, { type: 'audio/wav' });
}
let CRC_T = null;
function crc32(u8) {
  if (!CRC_T) { CRC_T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC_T[n] = c >>> 0; } }
  let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC_T[(c ^ u8[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}
async function zipOne(name, blob) {
  const data = new Uint8Array(await blob.arrayBuffer()), crc = crc32(data), nm = new TextEncoder().encode(name);
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const lh = new DataView(new ArrayBuffer(30));
  lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
  lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true);
  lh.setUint16(26, nm.length, true); lh.setUint16(28, 0, true);
  const cd = new DataView(new ArrayBuffer(46));
  cd.setUint32(0, 0x02014b50, true); cd.setUint16(4, 20, true); cd.setUint16(6, 20, true); cd.setUint16(8, 0x0800, true); cd.setUint16(10, 0, true);
  cd.setUint16(12, time, true); cd.setUint16(14, date, true); cd.setUint32(16, crc, true); cd.setUint32(20, data.length, true); cd.setUint32(24, data.length, true);
  cd.setUint16(28, nm.length, true); cd.setUint32(42, 0, true);
  const ed = new DataView(new ArrayBuffer(22)), cdOff = 30 + nm.length + data.length;
  ed.setUint32(0, 0x06054b50, true); ed.setUint16(8, 1, true); ed.setUint16(10, 1, true); ed.setUint32(12, 46 + nm.length, true); ed.setUint32(16, cdOff, true);
  return new Blob([lh.buffer, nm, data, cd.buffer, nm, ed.buffer], { type: 'application/zip' });
}
async function prepareForSave(blob, name) {
  if (!DL) return { data: blob, name };
  if (/\.wav$/.test(name)) return { data: await zipOne(name, blob), name: name.replace(/\.wav$/, '.zip') };
  return { data: blob, name: name.replace(/\.m4a$/, '.mp4') };
}
async function deliver(blob, name) {
  if (DL) return DL.save({ filename: name, data: blob });
  const file = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.share) {
    let ok = false; try { ok = navigator.canShare({ files: [file] }); } catch (e) { }
    if (ok) {
      try { await navigator.share({ files: [file], title: name }); return { status: 'saved' }; }
      catch (e) { if (e && e.name === 'AbortError') throw { code: 'declined' }; }
    }
  }
  const url = URL.createObjectURL(blob), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 120000);
  return { status: 'saved' };
}
function fileName(ext) {
  const e = S.entry; const t = (e.title || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim();
  return 'Kaiku ' + isoDay(e.created) + (t ? ' – ' + t : '') + '.' + ext;
}
