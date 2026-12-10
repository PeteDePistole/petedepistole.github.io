// Kaiku – Sovelluksen tila (S)
'use strict';

/* =========================================================
   Tila
   ========================================================= */
const S = {
  dbOk: false, entries: [], entry: null, secId: null,
  pos: 0,                       // toistokohta koko nauhoituksessa (s)
  sel: null,                    // {a,b} valinta osion sisällä (s)
  view: { t0: 0, span: 10, fit: true },
  ver: 1,                       // kasvaa jokaisesta muutoksesta (välimuistit)
  sil: null,                    // taukojen poiston asetukset, kun paneeli auki
  recording: false, busy: false,
  hist: { past: [], future: [] },
  frozen: null, saveState: 'saved', savedAt: null,
};
