// Kész darab (modell) esztergán: betöltés STEP fájlból, a kontúrja a tervezőasztalra, és a megmunkált darab összehasonlítása vele.
import { importStep, importMill, isStep } from './stepimport.js';
import { openDesk } from './desk.js';
import { cleanModel, modelBox, modelPaths, compare } from '../cnc/model.js';
import { meshOf, meshRef } from '../cnc/feat3d.js';
import { putMesh, getMesh } from './meshstore.js';
import { openMillModel } from './millmodel.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), fmt = (v, n = 2) => String(+v.toFixed(n)).replace('.', ',');
export const CMP = ['Jó', 'Anyag maradt rajta', 'Belemarás', 'A nyersdarab kisebb', 'Több mint 1 mm anyag'], CMPCOL = ['#35c46a', '#4d9fff', '#ff4d4d', '#c79bff', '#93a1b3'], ORDER = [0, 1, 2, 3, 4];

export const modelMixin = {
  modelOf(side = this.activeSides()[0]) { if (this.isMT()) return null; const mill = this.isMill(); for (const s of [side, ...this.activeSides()]) { const m = this.docs[s] && this.docs[s].model; if (m && !!m.mill === mill) return m; } return null; },
  keepModel(d, m) { d.model = m || null; const k = this.blankKey(d.ref), S = this.settings; if (!k) return; const o = { ...(S.models || {}) }; delete o[k]; if (m) o[k] = meshRef(m); const K = Object.keys(o); while (K.length > 20) delete o[K.shift()]; S.models = o; },
  // a háló nélkül visszatöltött marós modellhez a háló az adattárból
  async wakeModel(d) { const m = d.model; if (!m || !m.mill || m.S) return; const q = cleanModel(await getMesh(m.id)); if (d.model !== m) return; d.model = q && q.S ? q : null; if (!d.model) this.status(`A kész darab modellje (${m.name || 'modell'}) nincs meg ezen a gépen, nyisd meg újra a STEP fájlt.`); if (this.isMill()) { this.shell.layout(); this.renderViews(); } },
  modelFor(ref) { const M = this.settings.models || {}; return cleanModel(M[this.blankKey(ref)] || (ref && ref.tree && M[ref.path])); },
  setModel(side, m) {
    for (const s of this.activeSides()) this.keepModel(this.docs[s], s === side ? m : null); if (m) { this.settings.view.hideModel = false; this.settings.view.xray = true; } else this.setCompare(false);   // betöltéskor látszódjon a nyersdarabon át is
    this.saveSettings(); this.saveSessionSoon(); this._cmp = null; this.visibleViews().forEach(v => { if (!this.timeline) v.fit(); }); this.shell.layout(); this.renderViews(); this.cmpCard();
  },
  // STEP behúzva vagy megnyitva: kész darab vagy előgyártmány
  async stepFor(side, file) {
    const v = await new Promise(r => this.dialog({ title: file.name, body: '<p>Mi ez a test?</p><p class="hint"><b>Kész darab:</b> amilyenné a programnak meg kell munkálnia. A kontúrjából program készülhet, és a megmunkált darab összehasonlítható vele.</p><p class="hint"><b>Előgyártmány:</b> amiből a megmunkálás indul, ebből vesz le anyagot a szimuláció.</p>', buttons: [['Mégse', null], ['Előgyártmány', 'blank'], ['Kész darab', 'model', true]], onClose: r }));
    return v === 'model' || v === 'blank' ? v : null;
  },
  async loadModel(side, file) {
    const data = { name: file.name, bytes: file instanceof Blob ? new Uint8Array(await file.arrayBuffer()) : file.bytes }; if (this.isMT()) return this.status('A kész darab modellje esztergamarón még nem használható.');
    if (this.isMill()) { let r; try { r = await importMill(this, data); } catch (e) { await this.alert('A modell nem nyitható meg', esc(e.message)); return; } if (!r) return; const m = cleanModel(r.model); if (!m || !meshOf(m)) return void this.alert('A modell nem nyitható meg', 'Ez a test túl nagy vagy hibás.'); if (!(await putMesh(m))) this.status('A modell csak addig marad meg, amíg a program nyitva van. A projektfájlba így is bekerül.'); this.setModel('L', m); this.visibleViews().forEach(v => v.fit()); return openMillModel(this); }
    let r; try { r = await importStep(this, data, { model: true }); } catch (e) { this.status(e.message); await this.alert('A modell nem nyitható meg', esc(e.message)); return; }
    if (!r || !r.model) return; this.setModel(this.activeSides().includes(side) ? side : this.activeSides()[0], r.model); this.visibleViews().forEach(v => v.fit()); this.status(`Kész darab betöltve: ${r.model.name}.`); openModel(this, side);
  },
  pickModel(side) { const i = document.createElement('input'); i.type = 'file'; if (!matchMedia('(pointer: coarse)').matches) i.accept = '.stp,.step,.p21'; i.onchange = () => { const f = i.files[0]; if (!f) return; if (!isStep(f.name)) return this.status('STEP fájl kell (.stp vagy .step).'); this.loadModel(side, f); }; i.click(); },
  // a modell kontúrja a tervezőasztalra
  modelToDesk() { const m = this.modelOf(); if (m) openDesk(this, null, 'zx', { add: modelPaths(m), name: m.name }); },
  // rúd a modell köré: +2 mm átmérőben, 1 mm a homlokon; a hátsó végén a befogáshoz 10 mm
  rodForModel(side) { const b = modelBox(this.modelOf()), d = Math.ceil(2 * b.R + 2), z = Math.ceil(b.z1 * 10) / 10 + 1; this.setBlank(side, { kind: 'rod', d, l: Math.ceil(z - b.z0 + 10), di: 0, z }); this.status(`Nyersdarab: Ø${d} rúd a modell köré.`); },
  boxForModel() { const [a, b] = this.modelOf().box, f = Math.floor, c = Math.ceil, z = c(b[2] + 1); this.setBlank('L', { kind: 'box', x0: f(a[0] - 2), x1: c(b[0] + 2), y0: f(a[1] - 2), y1: c(b[1] + 2), z, h: +(z - a[2]).toFixed(3) }); this.status('Nyersdarab: tégla a modell köré.'); },
  // ---- összehasonlítás ----
  setCompare(on) { this.cmpOn = !!on; this._cmp = null; if (on) this.settings.view.hideModel = false; this.cmpCard(); this.renderViews(); },
  startCompare(side) {
    if (this.isMill()) return this.modelOf() ? openMillModel(this, 'cmp') : openModel(this);
    const m = this.modelOf(side); if (!m) return openModel(this, side); if (!this.timeline) return this.status('Nyiss meg hozzá egy programot.'); if (!this.stockSim) return openModel(this, side);
    this.pause(); this.toEnd(); this.setCompare(true); this.cmpNow(); this.cmpCard(); this.visibleViews().forEach(v => v.fit());
  },
  // a mostani pillanat eltérései; lejátszás közben ritkábban számol
  cmpNow() {
    if (!this.cmpOn || this.isMill()) return null; const m = this.modelOf(), sim = this.stockSim; if (!m || !sim) return null; const T = this.time >= this.timeline.total - 1e-6 ? this.timeline.total + 1 : this.time, tol = this.settings.cmpTol > 0 ? this.settings.cmpTol : .05, c = this._cmp;
    if (c && c.m === m && c.sim === sim && c.tol === tol && (c.T === T || (this.playing && performance.now() - c.at < 220))) return c.r;
    const st = sim.st, raw = st.loops || [[[st.Ri, st.z0], [st.R, st.z0], [st.R, st.z1], [st.Ri, st.z1]]], t0 = performance.now(), r = compare(m, sim.surface.outline(T), raw, tol); const f = this.insertOf(); sim.bare ??= this.activeSides().some(s => this.timeline.ch[s] && this.timeline.ch[s].res.trace.some(e => e.segs && e.segs.some(g => g.type !== 'rapid' && g.type !== 'ref') && !f(s, e))); this._cmp = { m, sim, T, tol, r, at: performance.now(), ms: performance.now() - t0 }; for (const v of this.visibleViews()) v.cmpAt = null; queueMicrotask(() => this.cmpCard()); return r;
  },
  cmpCard() {
    let b = document.querySelector('#cmpCard'); const r = this.cmpOn && !this.isMill() ? this._cmp && this._cmp.r : null; if (!this.cmpOn || this.isMill() || !this.modelOf()) { if (b) b.remove(); return; }
    if (!b) { b = document.createElement('section'); b.id = 'cmpCard'; b.setAttribute('aria-label', 'Összehasonlítás a modellel'); b.innerHTML = '<header><b>Összehasonlítás a modellel</b><button type="button" data-x aria-label="Összehasonlítás vége">×</button></header><div class="cc-l"></div><label>Tűrés <input type="text" inputmode="decimal"> mm</label><p class="cc-n"></p>'; document.querySelector('#simArea').append(b); b.querySelector('[data-x]').onclick = () => this.setCompare(false);
      const i = b.querySelector('input'); i.value = fmt(this.settings.cmpTol || .05, 3); i.onchange = () => { const v = parseFloat(i.value.replace(',', '.')); if (v > 0 && v < 100) { this.settings.cmpTol = v; this.saveSettings(); } i.value = fmt(this.settings.cmpTol || .05, 3); this.renderViews(); }; b.addEventListener('click', e => { const g = e.target.closest('[data-g]'); if (g) this.showWorst(+g.dataset.g); if (e.target.closest('[data-end]')) this.toEnd(); }); }
    b.classList.toggle('mini', document.querySelector('#simArea').clientWidth < 620); const l = b.querySelector('.cc-l'), n = b.querySelector('.cc-n'); if (!this.stockSim) { l.innerHTML = ''; n.textContent = 'Az összehasonlításhoz nyersdarab és program kell.'; return; } if (!r) return;
    const h = ORDER.map(k => { const t = CMP[k], w = r.worst[k]; if (k && !w) return ''; return `<div class="cc-r" title="${t}"><i style="background:${CMPCOL[k]}"></i><span>${t}</span><b>${r.pct[k] > 0 && r.pct[k] < 1 ? '<1' : Math.round(r.pct[k])}%</b>${k && w ? `<button type="button" data-g="${k}" title="Odaugrás a legnagyobb eltérésre">${w[2] > 0 ? '+' : '−'}${fmt(Math.abs(w[2]))} mm</button>` : '<span></span>'}</div>`; }).join(''); if (l._h !== h) { l._h = h; l.innerHTML = h; }
    const q = this.time < this.timeline.total - 1e-6 ? '<button type="button" data-end>Ugrás a program végére</button>' : this.stockSim.bare ? 'Van szerszám, aminek nincs lapkája a Szerszámtáblában: ott az eredmény csak közelítő.' : this.modelOf().round ? '' : 'Nem teljesen forgástest: a kiválasztott szögben vett metszethez hasonlít.'; if (n._h !== q) { n._h = q; n.innerHTML = q; }
  },
  showWorst(k) { const c = this._cmp, w = c && c.r.worst[k], v = this.visibleViews()[0]; if (!w || !v) return; v.lookAt(w[0], w[1]); v.cmpAt = w; this.renderViews(); },
};

export function openModel(app, side = app.activeSides()[0]) {
  if (app.isMT()) return app.status('A kész darab modellje esztergamarón még nem használható.'); if (app.isMill()) return app.modelOf() ? openMillModel(app) : app.pickModel('L'); const m = app.modelOf(side); if (!m) return app.pickModel(side);
  const b = modelBox(m), prog = !!app.timeline, blank = !!app.stock();
  const dlg = app.dialog({ title: 'Kész darab', buttons: [['Bezárás', 'cancel', true]], body: `<div class="mdl"><p><b>${esc(m.name || 'modell')}</b><br><span class="hint">Ø${fmt(2 * b.R)} × ${fmt(b.z1 - b.z0)} mm, Z${fmt(b.z0)} és Z${fmt(b.z1)} között. ${m.round ? 'Forgástest.' : `Nem teljesen forgástest, a ${fmt(m.ang, 1)}° szögben vett metszete számít.`}</span></p>
    <button type="button" data-a="desk"><b>Kontúr a tervezőasztalra</b><small>Kattints a vonalaira, és mehet rá a nagyolás vagy a simítás.</small></button>
    ${blank ? '' : '<button type="button" data-a="rod"><b>Nyersdarab a modell köré</b><small>Rúd, 2 mm ráhagyással az átmérőn és 1 mm-rel a homlokon. Később átírható.</small></button><button type="button" data-a="blank"><b>Nyersdarab megadása</b><small>Rúd, cső, rajzolt alak vagy STEP előgyártmány.</small></button>'}
    <button type="button" data-a="cmp" ${prog && blank ? '' : 'disabled'}><b>Összehasonlítás a megmunkált darabbal</b><small>${!blank ? 'Ehhez előbb nyersdarab kell.' : !prog ? 'Ehhez nyiss meg egy programot.' : 'Színnel mutatja, hol jó, hol maradt anyag és hol mart bele a program.'}</small></button>
    <label class="row sw">Látszódjon a rajzon<input type="checkbox" data-a="show" ${app.settings.view.hideModel ? '' : 'checked'}></label>
    <div class="mdl-f"><button type="button" data-a="new">Másik modell…</button><button type="button" data-a="del" class="danger">Modell törlése</button></div></div>` });
  dlg.addEventListener('click', async e => { const a = e.target.closest('button[data-a]'); if (!a) return; const k = a.dataset.a; if (k === 'rod') { app.rodForModel(side); dlg.close('cancel'); return void openModel(app, side); } dlg.close('cancel'); if (k === 'desk') app.modelToDesk(); else if (k === 'blank') app.editBlank(side); else if (k === 'cmp') app.startCompare(side); else if (k === 'new') app.pickModel(side); else if (k === 'del') { app.setModel(side, null); app.status('A modell törölve.'); } });
  dlg.querySelector('[data-a=show]').onchange = e => { app.settings.view.hideModel = !e.target.checked; app.saveSettings(); app.shell.layout(); app.renderViews(); };
}
