// Kaiku – Vientiikkuna
'use strict';

/* ---- vientiikkuna ---- */
async function openExport() {
  if (S.recording || epDur() <= 0) return;
  Player.stop(); renderTransport();
  const music = hasMusic(), ch = music ? 2 : 1, D = epDur();
  const aac = await aacSupported(ch);
  const st = { fmt: 'wav', abort: { v: false }, blob: null, name: '' };
  const sc = el('div', 'scrim'), sh = el('div', 'sheet'); sh.setAttribute('role', 'dialog'); sc.appendChild(sh); document.body.appendChild(sc);
  const sizeOf = f => f === 'm4a' ? D * (AAC_BR || 160000) / 8 : D * SR * 3 * ch;
  const close = () => { st.abort.v = true; sc.remove(); };
  sc.onclick = e => { if (e.target === sc && !st.running) close(); };
  function view(state, p) {
    if (state === 'choose') {
      sh.innerHTML = `<div><h3>Vie nauhoitus</h3><div class="sub">${fmt(D)} · ${plural(S.entry.sections.length, 'osio', 'osiota')}${music ? ' · taustamusiikki mukana' : ''}</div></div>
      <div class="opt">
        ${aac ? `<button class="choice${st.fmt === 'm4a' ? ' on' : ''}" data-f="m4a"><i class="rd"></i><div><b>M4A · ${Math.round(AAC_BR / 1000)} kbps</b><span>Pieni tiedosto podcastiin ja jakamiseen${DL ? ' (tallentuu .mp4-äänenä)' : ''}</span></div><span class="sz">≈ ${fmtMB(sizeOf('m4a'))}</span></button>` : ''}
        <button class="choice${st.fmt === 'wav' ? ' on' : ''}" data-f="wav"><i class="rd"></i><div><b>WAV · häviötön 24-bit</b><span>Täysi laatu, ${String(SR / 1000).replace('.', ',')} kHz${DL ? ' (pakataan .zip-tiedostoon)' : ''}</span></div><span class="sz">≈ ${fmtMB(sizeOf('wav'))}</span></button>
      </div>
      <button class="switch${S.entry.normalize ? ' on' : ''}" id="xNorm"><i class="tr"></i><div><b>Tasaa äänenvoimakkuus</b><span>Nostaa puheen podcast-tasolle ja estää säröt</span></div></button>
      ${aac ? '' : '<div class="note">Tämä selain ei osaa pakata M4A-muotoon, joten vienti tehdään WAV-muodossa.</div>'}
      <div class="acts"><button class="btn ghost" id="xCancel">Peru</button><button class="btn primary" id="xGo">${icon('share', 18)}<span>Vie</span></button></div>`;
      sh.querySelectorAll('.choice').forEach(b => b.onclick = () => { st.fmt = b.dataset.f; view('choose'); });
      $('#xNorm', sh).onclick = () => { S.entry.normalize = !S.entry.normalize; S.ver++; scheduleSave(); view('choose'); };
      $('#xCancel', sh).onclick = close; $('#xGo', sh).onclick = run;
    } else if (state === 'run') {
      sh.innerHTML = `<div><h3>Kootaan ääntä…</h3><div class="sub" id="xPct">0 %</div></div><div class="prog"><i id="xBar"></i></div><div class="acts"><button class="btn ghost" id="xCancel">Keskeytä</button></div>`;
      $('#xCancel', sh).onclick = close;
    } else if (state === 'done') {
      sh.innerHTML = `<div><h3>Valmis</h3><div class="sub">${esc(st.name)} · ${fmtMB(st.blob.size)}</div></div>
      <div class="note">${DL ? 'Tallenna tiedosto laitteellesi seuraavassa ikkunassa.' : 'Valitse jakovalikosta ”Tallenna tiedostoihin”, AirDrop tai haluamasi sovellus.'}</div>
      <div class="acts"><button class="btn ghost" id="xCancel">Sulje</button><button class="btn primary" id="xSave">${icon('share', 18)}<span>Tallenna tiedosto</span></button></div>`;
      $('#xCancel', sh).onclick = close;
      $('#xSave', sh).onclick = async () => {
        try { await deliver(st.blob, st.name); close(); toast('Tiedosto tallennettu'); }
        catch (e) {
          const code = e && e.code;
          if (code === 'declined') return;
          toast(code === 'too_large' ? 'Tiedosto on liian suuri tähän näkymään – kokeile M4A-muotoa' : 'Tallennus ei onnistunut tässä näkymässä');
        }
      };
    } else if (state === 'err') {
      sh.innerHTML = `<div><h3>Vienti ei onnistunut</h3><div class="sub">${esc(p || '')}</div></div><div class="acts"><button class="btn ghost" id="xCancel">Sulje</button><button class="btn primary" id="xRetry">Kokeile WAV-muotoa</button></div>`;
      $('#xCancel', sh).onclick = close; $('#xRetry', sh).onclick = () => { st.fmt = 'wav'; run(); };
    }
  }
  async function run() {
    st.running = true; st.abort.v = false; view('run');
    const t0 = performance.now();
    try {
      st.blob = await renderExport(st.fmt, p => { const b = $('#xBar', sh); if (b) { b.style.width = (p * 100).toFixed(1) + '%'; $('#xPct', sh).textContent = Math.round(p * 100) + ' %'; } }, st.abort);
      const prep = await prepareForSave(st.blob, fileName(st.fmt));
      st.blob = prep.data; st.name = prep.name;
      if (performance.now() - t0 < 400) await sleep(400 - (performance.now() - t0));
      st.running = false; view('done');
    } catch (e) {
      st.running = false; if (st.abort.v) return;
      console.warn(e); view('err', e && e.message ? e.message : String(e));
    }
  }
  view('choose');
}
