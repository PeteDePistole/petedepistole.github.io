// Kaiku – Litterointi (selaimen puheentunnistus) ja tekoäly (Anthropic API)
'use strict';

/* =========================================================
   Litterointi (selaimen puheentunnistus äänittäessä) ja tekoäly (oma Anthropic API -avain)
   ========================================================= */
const SpeechR = window.SpeechRecognition || window.webkitSpeechRecognition;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } },
  set(k, v) { try { if (v == null || v === '') localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { } },
};
// Oletuksena päällä. Huom: iOS soittaa puheentunnistuksen käynnistyessä ja pysähtyessä järjestelmän äänimerkin, jota sivu ei voi estää.
const txPref = () => LS.get('kaiku.tx3', '1') === '1';
let TXR = null;
function recNow() { return REC.dead ? (performance.now() - REC.t0) / 1000 : (REC.len || 0) / SR; }
function txStart() {
  if (!SpeechR || !txPref()) return;
  txStop(true);
  let r; try { r = new SpeechR(); } catch (e) { return; }
  const st = { r, id: null, entry: S.entry, pend: [], done: new Set(), segA: null, interim: '', lastB: 0, stopped: false, warned: false };
  r.lang = 'fi-FI'; r.continuous = true; r.interimResults = true; r.maxAlternatives = 1;
  const now = () => (st.id && REC.id === st.id ? recNow() : 0);
  r.onstart = () => { st.done = new Set(); };
  r.onresult = ev => {
    const t = now();
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const res = ev.results[i], txt = ((res[0] && res[0].transcript) || '').replace(/\s+/g, ' ').trim();
      if (!res.isFinal) { if (txt) { if (st.segA == null) st.segA = Math.max(st.lastB, t - 0.9); st.interim = txt; } continue; }
      if (st.done.has(i)) continue; st.done.add(i);
      if (!txt) continue;
      const words = txt.split(' ').length;
      const a = Math.max(0, st.segA != null ? st.segA : Math.max(st.lastB, t - words * 0.38 - 0.4));
      const p = { a, b: Math.max(a + 0.2, t), text: cap(txt) };
      st.segA = null; st.interim = ''; st.lastB = p.b;
      txAdd(st, p);
    }
    txDirty();
  };
  r.onerror = e => {
    if (['not-allowed', 'service-not-allowed', 'audio-capture', 'language-not-supported'].includes(e.error)) {
      st.stopped = true;
      if (!st.warned) { st.warned = true; toast('Puheentunnistus ei ole käytettävissä – äänitys jatkuu ilman tekstiä'); }
    }
  };
  r.onend = () => {
    if (!st.stopped && S.recording && TXR === st) setTimeout(() => { if (!st.stopped && S.recording && TXR === st) { try { r.start(); } catch (e) { } } }, 120);
    else { st.interim = ''; txDirty(); }
  };
  try { r.start(); } catch (e) { return; }
  TXR = st;
}
function txBind(id) {
  if (!TXR) return; TXR.id = id; TXR.entry = S.entry;
  const P = TXR.pend; TXR.pend = []; P.forEach(p => txAdd(TXR, p));
}
function txAdd(st, p) {
  if (!st.id) { st.pend.push(p); return; }
  const e = st.entry; e.trans = e.trans || {}; (e.trans[st.id] = e.trans[st.id] || []).push(p);
  if (e === S.entry) { e.updated = Date.now(); if (S.dbOk) { clearTimeout(saveT); saveT = setTimeout(saveNow, 800); } }
  else if (S.dbOk) saveEntry(e).catch(() => { });
}
function txStop(abort) {
  const st = TXR; if (!st) return; st.stopped = true;
  try { abort ? st.r.abort() : st.r.stop(); } catch (e) { }
  if (abort) { st.interim = ''; return; }
  setTimeout(() => { try { st.r.abort(); } catch (e) { } st.interim = ''; txDirty(); }, 2500);
}
function secText(sec) {
  const out = [], tr = (S.entry && S.entry.trans) || {}; let t = 0;
  for (const c of sec.clips) {
    const P = tr[c.src];
    if (P) for (const p of P) { const m = (p.a + p.b) / 2; if (m >= c.in && m < c.out + 0.5) out.push({ a: t + Math.max(0, p.a - c.in), b: t + Math.max(0, Math.min(c.out, p.b) - c.in), p }); }
    t += c.out - c.in;
  }
  return out;
}
function fullText() {
  return S.entry.sections.map(s => { const t = secText(s).map(x => x.p.text).join(' '); return t ? s.name + '\n' + t : ''; }).filter(Boolean).join('\n\n');
}
function removePhrase(p) {
  const tr = S.entry.trans || {};
  for (const k of Object.keys(tr)) { const i = tr[k].indexOf(p); if (i >= 0) tr[k].splice(i, 1); }
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast('Kopioitu leikepöydälle'); }
  catch (e) {
    const a = el('textarea'); a.value = t; a.style.position = 'fixed'; a.style.opacity = '0'; document.body.appendChild(a); a.select();
    try { document.execCommand('copy'); toast('Kopioitu leikepöydälle'); } catch (er) { toast('Kopiointi ei onnistunut'); }
    a.remove();
  }
}

const TXS = { open: false, tab: 'text', edit: false, busy: null, live: '', err: '', models: null, mLoading: false, ctl: null, lastNow: null };
let txQ = false, txRefs = [];
function txDirty() { if (!TXS.open || TXS.tab !== 'text' || TXS.edit || txQ) return; txQ = true; requestAnimationFrame(() => { txQ = false; renderTx(); }); }
function toggleTx(v) {
  TXS.open = v == null ? !TXS.open : !!v; if (!TXS.open) TXS.edit = false;
  $('#txp').classList.toggle('open', TXS.open); const bt = $('#bTx'); if (bt) bt.classList.toggle('on', TXS.open);
  TXS.lastNow = null; renderTx();
}
const AIH = k => ({ 'x-api-key': k, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true', 'content-type': 'application/json' });
async function aiErr(r) { try { const j = await r.json(); return (j.error && j.error.message) || ('HTTP ' + r.status); } catch (e) { return 'HTTP ' + r.status; } }
async function aiModels() {
  const k = LS.get('kaiku.key', ''); if (!k || TXS.mLoading) return;
  TXS.mLoading = true;
  try {
    const r = await fetch('https://api.anthropic.com/v1/models?limit=100', { headers: AIH(k) });
    if (!r.ok) throw new Error(await aiErr(r));
    const j = await r.json();
    TXS.models = (j.data || []).map(m => ({ id: m.id, name: m.display_name || m.id }));
    if (!TXS.models.some(m => m.id === LS.get('kaiku.model', ''))) { const pick = TXS.models.find(m => /sonnet/i.test(m.id)) || TXS.models[0]; if (pick) LS.set('kaiku.model', pick.id); }
    TXS.err = '';
  } catch (e) { TXS.models = []; TXS.err = 'Avainta ei voitu tarkistaa: ' + (e.message || e); }
  TXS.mLoading = false; renderTx();
}
const PROMPTS = {
  comment: { title: 'Kommentti', sys: 'Olet lämmin, tarkkanäköinen ja rehellinen kuuntelija. Saat äänipäiväkirjan litteroinnin. Teksti on konetunnistettua puhetta, joten siinä voi olla väärin tunnistettuja sanoja eikä välimerkkejä – tulkitse tarkoitus. Kirjoita suomeksi 120–220 sanan kommentti suoraan puhujalle sinä-muodossa: mitä sisällöstä nousee esiin, mikä vaikutti tärkeältä ja mitä huomasit rivien välistä. Lopeta yhteen tai kahteen pohdittavaan kysymykseen. Älä toista tekstiä sellaisenaan. Älä käytä otsikoita tai markdown-muotoilua.' },
  summary: { title: 'Koonti', sys: 'Teet tiiviin koonnin äänipäiväkirjan litteroinnista. Teksti on konetunnistettua puhetta, joten siinä voi olla väärin tunnistettuja sanoja eikä välimerkkejä – tulkitse tarkoitus. Kirjoita suomeksi pelkkänä tekstinä ilman markdownia (ei #- tai **-merkkejä). Aloita 1–2 lauseen yhteenvedolla. Sitten jokaisesta osiosta sen nimi omalle rivilleen ja sen alle tärkeimmät asiat riveillä, jotka alkavat "- ". Lopuksi rivi "Muistettavaa:" ja sen alle tehtävät, päätökset tai sovitut asiat samalla tavalla – jätä tämä kohta pois, jos niitä ei ole.' },
};
async function aiRun(kind) {
  if (TXS.busy) return;
  const key = LS.get('kaiku.key', ''), text = fullText(); if (!key || !text) return;
  if (!LS.get('kaiku.model', '')) await aiModels();
  const model = LS.get('kaiku.model', ''); if (!model) { renderTx(); return; }
  const P = PROMPTS[kind], e = S.entry, ctl = new AbortController();
  TXS.busy = kind; TXS.live = ''; TXS.err = ''; TXS.ctl = ctl; renderTx();
  let out = '';
  try {
    const head = (e.title ? 'Nauhoituksen nimi: ' + e.title + '\n' : '') + 'Päivä: ' + fiLong.format(new Date(e.created)) + '\n\nLitterointi osioittain:\n\n';
    const r = await fetch('https://api.anthropic.com/v1/messages', { method: 'POST', headers: AIH(key), signal: ctl.signal,
      body: JSON.stringify({ model, max_tokens: 1600, stream: true, system: P.sys, messages: [{ role: 'user', content: head + text }] }) });
    if (!r.ok) throw new Error(await aiErr(r));
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = '';
    for (;;) {
      const { done, value } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!line.startsWith('data:')) continue;
        let j; try { j = JSON.parse(line.slice(5)); } catch (er) { continue; }
        if (j.type === 'content_block_delta' && j.delta && j.delta.type === 'text_delta') { out += j.delta.text; TXS.live = out; const o = $('#aiOut_' + kind); if (o) o.textContent = out; }
        else if (j.type === 'error') throw new Error((j.error && j.error.message) || 'virhe');
      }
    }
    if (out.trim()) { e.ai = e.ai || {}; e.ai[kind] = { text: out.trim(), at: Date.now() }; if (e === S.entry) scheduleSave(); else if (S.dbOk) saveEntry(e).catch(() => { }); }
  } catch (er) { if (er && er.name !== 'AbortError') TXS.err = 'Tekoäly ei vastannut: ' + (er.message || er); }
  TXS.busy = null; TXS.ctl = null; TXS.live = ''; renderTx();
}
function txSeek(t) {
  S.pos = clamp(t, 0, epDur()); follow(true);
  if (Player.playing) Player.start(Math.round(S.pos * SR));
  renderClock(); renderTools(); drawAll(); TXS.lastNow = null; txTick();
}
function txTick() {
  if (!TXS.open || TXS.tab !== 'text' || TXS.edit) return;
  const body = $('#txBody'); if (!body) return;
  const t = S.pos; let hit = null;
  for (const s of body.querySelectorAll('.ph[data-a]')) if (t >= +s.dataset.a && t < +s.dataset.b + 0.15) { hit = s; break; }
  if (hit === TXS.lastNow) return;
  if (TXS.lastNow && TXS.lastNow.isConnected) TXS.lastNow.classList.remove('now');
  TXS.lastNow = hit;
  if (hit) { hit.classList.add('now'); if (Player.playing && hit.scrollIntoView) hit.scrollIntoView({ block: 'nearest' }); }
}
function renderTx() {
  const p = $('#txp'); if (!p || !TXS.open || !S.entry) return;
  const ae = document.activeElement;
  if (ae && p.contains(ae) && (ae.classList.contains('ph') || ae.id === 'aiKey' || ae.tagName === 'SELECT')) return;
  const ob = $('#txBody'), st = ob ? ob.scrollTop : 0, atEnd = ob ? ob.scrollHeight - ob.scrollTop - ob.clientHeight < 30 : false;
  const tabs = `<div class="seg" id="txTabs" role="group"><button data-v="text" class="${TXS.tab === 'text' ? 'on' : ''}">Litterointi</button><button data-v="ai" class="${TXS.tab === 'ai' ? 'on' : ''}">Tekoäly</button></div>`;
  let body = '', ft = '';
  const hasText = !!fullText();
  if (TXS.tab === 'text') {
    txRefs = [];
    for (const s of S.entry.sections) {
      const L = secText(s), off = secOffset(s.id), live = S.recording && REC.secId === s.id && TXR && TXR.interim;
      if (!L.length && !live) continue;
      body += `<div class="tx-sec" style="--hue:${HUES[s.hue]}"><h4><i></i><span>${esc(s.name)}</span></h4><p>` +
        L.map(x => { txRefs.push(x.p); return `<span class="ph" data-k="${txRefs.length - 1}" data-a="${(off + x.a).toFixed(2)}" data-b="${(off + x.b).toFixed(2)}"${TXS.edit ? ' contenteditable="true" spellcheck="true"' : ''}>${esc(x.p.text)}</span>`; }).join(' ') +
        (live ? ` <span class="ph live">${esc(TXR.interim)}</span>` : '') + '</p></div>';
    }
    if (!body) body = `<div class="note">${SpeechR
      ? 'Tekstiä ei vielä ole. Kun äänität, puhe litteroituu tähän automaattisesti suomeksi. Tuotuja ja ennen tätä toimintoa äänitettyjä pätkiä ei litteroida.'
      : 'Tämä selain ei tue puheentunnistusta. Kokeile Safaria tai Chromea.'}</div>`;
    ft = `<button class="switch${txPref() ? ' on' : ''}" id="txAuto"${SpeechR ? '' : ' disabled'}><i class="tr"></i><div><b>Litteroi äänittäessä</b><span>Suomi · selaimen puheentunnistus · iPhonessa ja iPadissa kuuluu äänimerkki, kun äänitys alkaa ja loppuu</span></div></button>
      <div class="acts"><button class="btn ghost" id="txEdit"${hasText && !S.recording ? '' : ' disabled'}>${TXS.edit ? icon('check', 18) + '<span>Valmis</span>' : icon('pen', 18) + '<span>Korjaa tekstiä</span>'}</button><button class="btn" id="txCopy"${hasText ? '' : ' disabled'}>${icon('copy', 18)}<span>Kopioi</span></button><button class="btn" id="txSave"${hasText ? '' : ' disabled'}>${icon('share', 18)}<span>.txt</span></button></div>`;
  } else {
    const key = LS.get('kaiku.key', '');
    if (!key) {
      body = `<div class="note">Tekoäly lukee litteroidun tekstin ja kirjoittaa siitä kommentin tai koonnin. Siihen tarvitaan oma Anthropic API -avain (console.anthropic.com › API Keys).<br><br>Avain tallentuu vain tälle laitteelle. Teksti lähetetään Anthropicille vain silloin, kun painat tekoälynappia.</div>
        <input class="field" id="aiKey" type="password" placeholder="sk-ant-…" autocomplete="off" spellcheck="false">
        <div class="acts"><button class="btn primary" id="aiKeySave">Tallenna avain</button></div>`;
    } else {
      if (TXS.models === null && !TXS.mLoading) setTimeout(aiModels, 0);
      const dis = TXS.busy || !hasText;
      body = `<div class="acts" style="justify-content:flex-start"><button class="btn primary" id="aiComment"${dis ? ' disabled' : ''}>${icon('spark', 18)}<span>Kommentoi sisältöä</span></button><button class="btn" id="aiSum"${dis ? ' disabled' : ''}>${icon('text', 18)}<span>Tee koonti</span></button>${TXS.busy ? '<button class="btn ghost" id="aiStop">Keskeytä</button>' : ''}</div>`;
      if (!hasText) body += '<div class="note">Litteroitua tekstiä ei vielä ole. Äänitä puhetta, niin tekoäly voi kommentoida sitä.</div>';
      if (TXS.err) body += `<div class="ai-err">${esc(TXS.err)}</div>`;
      const ai = S.entry.ai || {};
      for (const k of ['summary', 'comment']) {
        const r = ai[k], live = TXS.busy === k; if (!r && !live) continue;
        body += `<div class="ai-card"><div class="ai-h"><b>${PROMPTS[k].title}</b><span>${live ? 'Kirjoitetaan…' : 'klo ' + esc(fiTime.format(new Date(r.at))) + ' · ' + esc(fiDay.format(new Date(r.at)))}</span>${live ? '' : `<button class="icon-btn" data-copy="${k}" aria-label="Kopioi">${icon('copy', 18)}</button>`}</div><div class="ai-out" id="aiOut_${k}"></div></div>`;
      }
      const M = Array.isArray(TXS.models) ? TXS.models : [], cm = LS.get('kaiku.model', '');
      ft = `<details class="ai-set"><summary>Asetukset · ${esc((M.find(m => m.id === cm) || {}).name || cm || 'malli')}</summary>
        <div class="flabel">Malli</div><select class="sel" id="aiModel">${M.length ? M.map(m => `<option value="${esc(m.id)}"${m.id === cm ? ' selected' : ''}>${esc(m.name)}</option>`).join('') : `<option>${TXS.mLoading ? 'Haetaan…' : esc(cm || 'Ei malleja')}</option>`}</select>
        <div class="acts"><button class="btn ghost" id="aiKeyDel">Poista avain tältä laitteelta</button></div></details>`;
    }
  }
  p.innerHTML = `<div class="hd"><h2>Teksti</h2><button class="icon-btn" id="txClose" aria-label="Sulje">${icon('x', 20)}</button></div>${tabs}<div class="body" id="txBody">${body}</div>${ft ? `<div class="ft">${ft}</div>` : ''}`;
  const nb = $('#txBody');
  if (TXS.tab === 'text' && S.recording && (atEnd || !ob)) nb.scrollTop = nb.scrollHeight; else nb.scrollTop = st;
  TXS.lastNow = null;
  $('#txClose').onclick = () => toggleTx(false);
  p.querySelectorAll('#txTabs button').forEach(b => b.onclick = () => { TXS.tab = b.dataset.v; TXS.edit = false; renderTx(); });
  if (TXS.tab === 'text') {
    nb.querySelectorAll('.ph[data-k]').forEach(s => {
      if (TXS.edit) {
        s.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); s.blur(); } };
        s.onblur = () => {
          const x = txRefs[+s.dataset.k], v = s.textContent.replace(/\s+/g, ' ').trim(); if (!x || v === x.text) return;
          if (v) x.text = v; else { removePhrase(x); s.remove(); }
          scheduleSave();
        };
      } else s.onclick = () => txSeek(+s.dataset.a);
    });
    const au = $('#txAuto'); if (au) au.onclick = () => { LS.set('kaiku.tx3', txPref() ? '0' : '1'); renderTx(); };
    const ed = $('#txEdit'); if (ed) ed.onclick = () => { if (TXS.edit && document.activeElement) document.activeElement.blur(); TXS.edit = !TXS.edit; renderTx(); };
    const cp = $('#txCopy'); if (cp) cp.onclick = () => copyText(fullText());
    const sv = $('#txSave'); if (sv) sv.onclick = async () => {
      const e = S.entry, ai = e.ai || {};
      let t = (e.title || 'Kaiku') + '\n' + cap(fiLong.format(new Date(e.created))) + '\n\n' + fullText() + '\n';
      if (ai.summary) t += '\n\nKoonti\n\n' + ai.summary.text + '\n';
      try { await deliver(new Blob([t], { type: 'text/plain;charset=utf-8' }), fileName('txt')); } catch (er) { if (!(er && er.code === 'declined')) toast('Tallennus ei onnistunut'); }
    };
    txTick();
  } else {
    const ks = $('#aiKeySave');
    if (ks) { const inp = $('#aiKey'); const save = () => { const v = inp.value.trim(); if (!v) return; LS.set('kaiku.key', v); TXS.models = null; TXS.err = ''; inp.blur(); renderTx(); }; ks.onclick = save; inp.onkeydown = e => { if (e.key === 'Enter') save(); }; }
    const c1 = $('#aiComment'); if (c1) c1.onclick = () => aiRun('comment');
    const c2 = $('#aiSum'); if (c2) c2.onclick = () => aiRun('summary');
    const stp = $('#aiStop'); if (stp) stp.onclick = () => { if (TXS.ctl) TXS.ctl.abort(); };
    const ai = S.entry.ai || {};
    for (const k of ['summary', 'comment']) { const o = $('#aiOut_' + k); if (o) o.textContent = TXS.busy === k ? (TXS.live || '') : (ai[k] ? ai[k].text : ''); }
    p.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => { const r = ai[b.dataset.copy]; if (r) copyText(r.text); });
    const ms = $('#aiModel'); if (ms) ms.onchange = () => { LS.set('kaiku.model', ms.value); ms.blur(); renderTx(); };
    const kd = $('#aiKeyDel'); if (kd) kd.onclick = () => { LS.set('kaiku.key', ''); LS.set('kaiku.model', ''); TXS.models = null; TXS.err = ''; renderTx(); };
  }
}
