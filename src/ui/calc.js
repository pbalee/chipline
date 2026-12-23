// Forgácsolási számoló: vágósebesség ↔ fordulat ↔ átmérő, előtolás fogankénti / fordulatonkénti / percenkénti.
// „Mindent mindenből”: bármelyik mezőt átírva a többi újraszámolódik. Az összefüggések:
//   Vc = π·D·n / 1000      (m/perc, mm, 1/perc)
//   f  = z · fz            (mm/ford, fog, mm/fog)
//   vf = n · f             (mm/perc)
// Hogy melyik érték számolódjon ki, azt a beírás sorrendje dönti el: mindig a legrégebben
// (vagy egyáltalán nem) kézzel beírt mennyiség változik – a frissen beírtak maradnak.

const FIELDS = [
  { k: 'D', label: 'Átmérő', unit: 'mm', dec: 3, hint: 'D – a munkadarab (esztergán) vagy a szerszám (marón) átmérője' },
  { k: 'n', label: 'Fordulat', unit: '1/perc', dec: 0, hint: 'n – orsófordulat (S kód G97-ben)' },
  { k: 'Vc', label: 'Vágósebesség', unit: 'm/perc', dec: 1, hint: 'Vc – kerületi sebesség (S kód G96-ban)' },
  { k: 'z', label: 'Fogszám', unit: 'db', dec: 0, hint: 'z – a maró fogainak (élei) száma; esztergán 1' },
  { k: 'fz', label: 'Előtolás / fog', unit: 'mm/fog', dec: 4, hint: 'fz – fogankénti előtolás' },
  { k: 'f', label: 'Előtolás / fordulat', unit: 'mm/ford', dec: 4, hint: 'f – fordulatonkénti előtolás (F kód G95 / G99 esetén)' },
  { k: 'vf', label: 'Előtolás / perc', unit: 'mm/perc', dec: 1, hint: 'vf – percenkénti előtolás (F kód G94 / G98 esetén)' },
];
const REL = [
  { vars: ['D', 'n', 'Vc'], solve: { D: v => v.Vc * 1000 / (Math.PI * v.n), n: v => v.Vc * 1000 / (Math.PI * v.D), Vc: v => Math.PI * v.D * v.n / 1000 } },
  { vars: ['z', 'fz', 'f'], solve: { z: v => v.f / v.fz, fz: v => v.f / v.z, f: v => v.z * v.fz } },
  { vars: ['n', 'f', 'vf'], solve: { n: v => v.vf / v.f, f: v => v.vf / v.n, vf: v => v.n * v.f } },
];
const DEF = { mode: 'mill', v: { D: 10, n: 3183, Vc: 100, z: 4, fz: 0.05, f: 0.2, vf: 636.6 }, t: { D: 3, Vc: 2, z: 1, fz: 4 } };

const num = (s) => { const x = parseFloat(String(s).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(x) ? x : NaN; };
const fmt = (x, dec) => {
  if (!Number.isFinite(x)) return '';
  const d = Math.abs(x) >= 1000 ? Math.min(dec, 1) : dec;
  return String(+x.toFixed(d)).replace('.', ',');
};

/** a számoló állapota és logikája – a felülettől független, tesztelhető */
export class CutCalc {
  constructor(state) {
    const s = state && state.v ? state : DEF;
    this.mode = s.mode === 'lathe' ? 'lathe' : 'mill';
    this.v = { ...DEF.v, ...s.v };
    this.t = { ...(s.t || {}) };            // kézi beírás „ideje” (nagyobb = frissebb); 0 / hiányzó = számolt
    this.clock = Math.max(0, ...Object.values(this.t)) + 1;
    this.millZ = s.millZ || (this.mode === 'mill' ? this.v.z : 4) || 4;
    if (this.mode === 'lathe') this.v.z = 1;
  }
  state() { return { mode: this.mode, v: { ...this.v }, t: { ...this.t }, millZ: this.millZ }; }
  set(k, x) {
    if (!(x > 0)) return false;
    this.v[k] = x; this.t[k] = this.clock++;
    this.solve(k);
    return true;
  }
  // esztergán a fogszám 1; marásra visszaváltva a korábbi marós fogszám jön vissza
  setMode(m) {
    if (m === this.mode) return;
    if (m === 'lathe') { this.millZ = this.v.z; this.v.z = 1; }
    else this.v.z = this.millZ || 4;
    this.mode = m; this.t.z = this.clock++; this.solve('z');
  }
  // Melyik 4 érték maradjon (a rendszer szabadságfoka 7 − 3 = 4)? A fogszám mindig, utána a most
  // beírt, majd a többi kézzel beírt a frissebbtől a régebbi felé – amíg nem ütköznek (egy összefüggés
  // mindhárom tagját nem tarthatjuk meg) –, végül a számoltak közül a szokásos „adottak”.
  solve(edited) {
    const given = Object.keys(this.t).filter(k => (this.t[k] || 0) > 0 && k !== edited && k !== 'z' && k !== 'D').sort((a, b) => this.t[b] - this.t[a]);
    const rest = ['D', 'fz', 'f', 'Vc', 'n', 'vf'].filter(k => k !== edited && !given.includes(k));
    // az átmérő és a fogszám „alapadat”: csak akkor változik, ha magát írod át
    const order = ['z', 'D', edited, ...given, ...rest].filter((k, i, a) => k && a.indexOf(k) === i);
    const keep = [];
    for (const k of order) { if (keep.length >= 4) break; if (CutCalc.consistent([...keep, k])) keep.push(k); }
    // terjesztés: ahol egy összefüggésben két tag ismert, a harmadik kiszámolódik
    const known = new Set(keep);
    for (let pass = 0; pass < 4; pass++) for (const r of REL) {
      const unk = r.vars.filter(k => !known.has(k));
      if (unk.length !== 1) continue;
      const val = r.solve[unk[0]](this.v);
      if (Number.isFinite(val) && val > 0) { this.v[unk[0]] = val; this.t[unk[0]] = 0; known.add(unk[0]); }
    }
  }
  // a megtartott értékek nem határozzák-e túl valamelyik összefüggést
  static consistent(keep) {
    const known = new Set(keep), used = new Set();
    let grew = true;
    while (grew) {
      grew = false;
      for (let i = 0; i < REL.length; i++) {
        if (used.has(i)) continue;
        const unk = REL[i].vars.filter(k => !known.has(k));
        if (unk.length === 1) { known.add(unk[0]); used.add(i); grew = true; }
      }
    }
    return REL.every((r, i) => used.has(i) || r.vars.some(k => !known.has(k)));
  }
}

export function openCutCalc(app) { app.shell.openCalc('cut'); }
export function mountCutCalc(dlg, app) {
  const calc = new CutCalc(app.settings.cutCalc || { ...DEF, mode: app.isMill && app.isMill() ? 'mill' : 'lathe' });
  const rows = FIELDS.map(f => `<label class="cc-row" data-k="${f.k}" title="${f.hint}"><span class="cc-l">${f.label} <b>${f.k === 'Vc' ? 'V<sub>c</sub>' : f.k === 'fz' ? 'f<sub>z</sub>' : f.k === 'vf' ? 'v<sub>f</sub>' : f.k}</b></span>
      <input type="text" inputmode="decimal" autocomplete="off" name="${f.k}"><span class="cc-u">${f.unit}</span></label>`).join('');
  const body = `<div class="cutcalc">
    <div class="cc-mode"><label><input type="radio" name="ccmode" value="lathe"><span>Esztergálás</span></label><label><input type="radio" name="ccmode" value="mill"><span>Marás, fúrás</span></label></div>
    <div class="cc-grid">${rows}</div>
    <div class="cc-out"><div class="cc-code" id="ccCode"></div>
      <div class="cc-btns"><button type="button" class="tb" data-cc="copy" title="A kódok másolása a vágólapra">Másolás</button><button type="button" class="tb" data-cc="insert" title="Beszúrás a szerkesztőbe, a kurzorhoz">Beszúrás a programba</button></div></div>
    <p class="hint">Bármelyik mezőt átírhatod, a többi abból számolódik. A kiemelt mezők a te adataid.</p></div>`;
  dlg.innerHTML = body;
  const save = () => { app.settings.cutCalc = calc.state(); app.saveSettings(); };
  const inp = k => dlg.querySelector(`input[name="${k}"]`);
  const render = (except) => {
    for (const f of FIELDS) {
      const el = inp(f.k);
      if (f.k !== except) el.value = fmt(calc.v[f.k], f.dec);
      el.closest('.cc-row').classList.toggle('given', (calc.t[f.k] || 0) > 0);
    }
    const lathe = calc.mode === 'lathe';
    dlg.querySelectorAll('.cc-row[data-k="z"], .cc-row[data-k="fz"]').forEach(r => r.classList.toggle('hidden', lathe));
    const S = Math.round(calc.v.n), Vc = Math.round(calc.v.Vc), F = lathe ? fmt(calc.v.f, 3).replace(',', '.') : String(Math.round(calc.v.vf));
    const code = lathe ? `G97 S${S} M3  F${F}   ·   vagy állandó vágósebességgel: G96 S${Vc}` : `S${S} M3  F${F}`;
    dlg.querySelector('#ccCode').textContent = code;
    dlg._code = lathe ? `G97 S${S} M3 F${F}` : `S${S} M3 F${F}`;
  };
  dlg.querySelectorAll('input[name="ccmode"]').forEach(r => {
    r.checked = r.value === calc.mode;
    r.onchange = () => { calc.setMode(r.value); render(); save(); };
  });
  for (const f of FIELDS) {
    const el = inp(f.k);
    el.addEventListener('input', () => { if (calc.set(f.k, num(el.value))) render(f.k); });
    el.addEventListener('change', () => { render(); save(); });
    el.addEventListener('focus', () => el.select());
    el.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); render(); } });
  }
  dlg.querySelector('[data-cc="copy"]').onclick = async () => {
    try { await navigator.clipboard.writeText(dlg._code); app.status('Vágólapra másolva: ' + dlg._code); }
    catch { app.status(dlg._code); }
  };
  dlg.querySelector('[data-cc="insert"]').onclick = () => {
    const s = app.lastEdSide || app.activeSides()[0]; const ed = app.editors[s];
    const v = ed.view, sel = v.state.selection.main;
    v.dispatch({ changes: { from: sel.from, to: sel.to, insert: dlg._code }, selection: { anchor: sel.from + dlg._code.length } });
    save(); app.shell.closeCalcOnPhone(); v.focus();
  };
  render();
  return dlg;
}
