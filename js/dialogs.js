// Kaiku – Valintaikkunat, valikot ja ilmoitukset
'use strict';

/* ---- valintaikkunat, valikot, ilmoitukset ---- */
function dialog({ title, body, actions }) {
  return new Promise(res => {
    const sc = el('div', 'scrim'), d = el('div', 'dialog'); d.setAttribute('role', 'alertdialog');
    d.innerHTML = '<h3></h3><p></p><div class="acts"></div>';
    d.querySelector('h3').textContent = title; d.querySelector('p').textContent = body;
    const acts = d.querySelector('.acts');
    (actions || [{ label: 'Selvä', kind: 'primary', v: true }]).forEach(a => {
      const b = el('button', 'btn ' + (a.kind || '')); b.textContent = a.label;
      b.onclick = () => { sc.remove(); if (a.fn) a.fn(); res(a.v); };
      acts.appendChild(b);
    });
    sc.onclick = e => { if (e.target === sc) { sc.remove(); res(null); } };
    sc.appendChild(d); document.body.appendChild(sc);
    setTimeout(() => acts.lastChild && acts.lastChild.focus(), 30);
  });
}
function micDialog(err) {
  let body;
  const framed = isFramed(), secure = window.isSecureContext !== false && location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
  if (framed) body = 'Kaiku on avattu toisen sivun sisällä, eikä se saa käyttää mikrofonia. Avaa Kaiun oma osoite suoraan Safarissa.';
  else if (!secure) body = 'Selain antaa mikrofonin vain https://-alkuisille osoitteille. Jos avasit tiedoston suoraan Tiedostot-sovelluksesta tai http-osoitteesta, laita se https-palvelimelle (esim. GitHub Pages) ja avaa sieltä.';
  else if (denied) body = 'Safari on estänyt mikrofonin tältä sivulta. Napauta osoiterivin aA-kuvaketta › Sivuston asetukset › Mikrofoni › Salli. Tarkista myös Asetukset › Apit › Safari › Mikrofoni. Yritä sitten uudelleen.';
  else body = 'Mikrofonia ei löytynyt tai se on toisen sovelluksen käytössä. Sulje muut äänittävät sovellukset (esim. puhelu tai Saneli) ja yritä uudelleen.';
  body += '\n\nTekninen tieto: ' + (err && err.name ? err.name : 'ei virhettä') + ' · https ' + (secure ? 'kyllä' : 'ei') + ' · kehys ' + (framed ? 'kyllä' : 'ei') + ' · ' + location.host;
  dialog({ title: 'Mikrofoni ei ole käytettävissä', body, actions: [{ label: 'Tuo äänite', v: 'imp', fn: () => $('#fVoice').click() }, { label: 'Selvä', kind: 'primary', v: true }] });
}
let menuEl = null;
function closeMenu() { if (menuEl) { menuEl.remove(); menuEl = null; document.removeEventListener('pointerdown', menuAway, true); } }
function menuAway(e) { if (menuEl && !menuEl.contains(e.target)) closeMenu(); }
function menu(anchor, items) {
  closeMenu(); menuEl = el('div', 'menu'); menuEl.setAttribute('role', 'menu');
  items.forEach(it => {
    const b = el('button', it.danger ? 'danger' : ''); b.setAttribute('role', 'menuitem');
    b.innerHTML = icon(it.icon, 18) + '<span></span>'; b.querySelector('span').textContent = it.label; b.disabled = !!it.disabled;
    b.onclick = () => { closeMenu(); it.fn(); }; menuEl.appendChild(b);
  });
  document.body.appendChild(menuEl);
  const r = anchor.getBoundingClientRect();
  let x = r.left, y = r.bottom + 6;
  if (x + menuEl.offsetWidth > innerWidth - 10) x = innerWidth - menuEl.offsetWidth - 10;
  if (y + menuEl.offsetHeight > innerHeight - 10) y = r.top - menuEl.offsetHeight - 6;
  menuEl.style.left = Math.max(10, x) + 'px'; menuEl.style.top = Math.max(10, y) + 'px';
  setTimeout(() => document.addEventListener('pointerdown', menuAway, true), 0);
}
let toastT = null;
function toast(msg, act) {
  const old = $('.toast'); if (old) old.remove();
  const t = el('div', 'toast' + (act ? '' : ' plain')); t.setAttribute('role', 'status');
  const s = el('span'); s.textContent = msg; t.appendChild(s);
  if (act) { const b = el('button'); b.textContent = act.label; b.onclick = () => { t.remove(); act.fn(); }; t.appendChild(b); }
  const wr = $('#wave').getBoundingClientRect();
  if (wr.width && !libEl) { t.style.left = (wr.left + wr.width / 2) + 'px'; t.style.bottom = (innerHeight - wr.bottom + 14) + 'px'; t.style.maxWidth = (wr.width - 28) + 'px'; }
  document.body.appendChild(t);
  clearTimeout(toastT); toastT = setTimeout(() => t.remove(), act ? 5200 : 2800);
}
function closeRailNarrow() { $('#app').classList.remove('rail-open'); }
