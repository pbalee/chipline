// Kontúr eltolás – lebegő ablak: tartomány kijelölése a szimuláción vagy a szerkesztőben, eltolás, előnézet, alkalmazás.
import { offsetContour } from '../cnc/contouroff.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SIDE_HU = { L: 'Bal', R: 'Jobb' };

export class ContourPanel {
  constructor(app) {
    this.app = app;
    this.st = null;   // { side, a, b (a kontúr első és utolsó sora), picking, dir:{X,Y,Z}, val:{X,Y,Z} }
    const P = $('#cofPanel'), head = P.querySelector('.mp-head');
    $('#cofClose').onclick = () => this.close();
    head.style.cursor = 'move'; head.style.touchAction = 'none';
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      const r = P.getBoundingClientRect(); const ox = e.clientX - r.left, oy = e.clientY - r.top;
      head.setPointerCapture(e.pointerId);
      const mv = ev => { P.style.left = Math.max(0, Math.min(window.innerWidth - 80, ev.clientX - ox)) + 'px'; P.style.top = Math.max(0, Math.min(window.innerHeight - 40, ev.clientY - oy)) + 'px'; };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
    });
  }
  get mill() { return this.app.isMill(); }
  get axes() { return this.mill ? ['X', 'Y', 'Z'] : ['X', 'Z']; }
  get open_() { return !$('#cofPanel').classList.contains('hidden'); }

  open() {
    const app = this.app;
    const side = this.mill ? 'L' : (app.focusSide ? app.focusSide() : app.activeSides()[0]);
    if (!this.st || this.st.mill !== this.mill) this.st = { side, a: null, b: null, picking: null, dir: { X: 1, Y: 1, Z: 1 }, val: { X: '', Y: '', Z: '' }, mill: this.mill };
    if (!app.activeSides().includes(this.st.side)) this.st.side = app.activeSides()[0];
    $('#cofPanel').classList.remove('hidden');
    // ha a szerkesztőben több sor ki van jelölve, azt veszi át
    const sel = app.docs[this.st.side].editor.selLines();
    if (sel && sel[1] > sel[0] && this.st.a == null) { this.st.a = sel[0]; this.st.b = sel[1]; }
    this.render();
  }
  close() { $('#cofPanel').classList.add('hidden'); if (this.st) this.st.picking = null; this.app.renderViews(); }

  // a szimuláción érintett pont: kezdő- vagy végpont
  onPick(side, idx) {
    const st = this.st; if (!st || !st.picking || !this.open_) return false;
    const tr = this.app.timeline && this.app.timeline.ch[side] && this.app.timeline.ch[side].res.trace;
    const e = tr && tr[idx]; if (!e) return false;
    if (e.prog !== 0) { this.app.status('Ez a pálya alprogramból (vagy ciklusból) jön – jelöld ki a sorokat a szerkesztőben.'); return true; }
    if (st.side !== side) { st.side = side; st.a = st.b = null; }
    st[st.picking === 'from' ? 'a' : 'b'] = e.line;
    const was = st.picking;
    st.picking = was === 'from' && st.b == null ? 'to' : null;
    this.app.status(`Kontúr ${was === 'from' ? 'eleje' : 'vége'}: ${e.line + 1}. sor` + (st.picking ? ' – most érintsd meg a kontúr utolsó elemét.' : ''));
    this.render(); this.app.renderViews();
    return true;
  }
  fromEditor() {
    const st = this.st, sel = this.app.docs[st.side].editor.selLines();
    if (!sel) return;
    st.a = sel[0]; st.b = sel[1]; this.render(); this.app.renderViews();
  }
  delta() {
    const d = {};
    for (const a of this.axes) { const v = parseFloat(String(this.st.val[a]).replace(',', '.')); if (v) d[a] = Math.abs(v) * this.st.dir[a]; }
    return d;
  }
  // a kontúr első eleme kezdőpontjának is mozdulnia kell: a tartomány az előző mozgó mondattól indul
  range() {
    const st = this.st; if (st.a == null || st.b == null) return null;
    let a = Math.min(st.a, st.b), b = Math.max(st.a, st.b);
    const res = this.app.docs[st.side].res;
    let from = a, note = null;
    if (res) {
      const tr = res.trace;
      const i0 = tr.findIndex(e => e.prog === 0 && e.line === a && e.segs.length);
      if (i0 > 0) {
        let j = i0 - 1; while (j >= 0 && !tr[j].segs.length) j--;
        if (j >= 0 && tr[j].prog === 0 && tr[j].line < a) from = tr[j].line;
        else if (j >= 0) note = 'A kontúr előtti mozgás alprogramban van – a kontúr első elemének kezdőpontja nem mozdul.';
      }
    }
    return { from, to: b, a, b, note };
  }
  compute() {
    const r = this.range(); if (!r) return null;
    const text = this.app.docs[this.st.side].editor.getText();
    const out = offsetContour(text, { from: r.from, to: r.to, d: this.delta(), mill: this.mill });
    if (r.note) out.warnings.unshift(r.note);
    return out;
  }
  // a szimulációs nézetek ezt rajzolják: a kijelölt tartomány és az eltolt előnézet
  highlight(side) {
    const st = this.st; if (!st || !this.open_ || st.side !== side) return null;
    const r = this.range(); if (!r) return null;
    const res = this.app.docs[side].res; if (!res) return null;
    const idxs = []; res.trace.forEach((e, i) => { if (e.prog === 0 && e.line >= r.a && e.line <= r.b && e.segs.length) idxs.push(i); });
    return { idxs, d: this.delta() };
  }
  apply() {
    const out = this.compute(); if (!out || !out.changes.length) return;
    const ed = this.app.docs[this.st.side].editor, v = ed.view, doc = v.state.doc;
    const changes = out.changes.map(c => { const l = doc.line(c.line + 1); return { from: l.from, to: l.to, insert: c.new }; });
    v.dispatch({ changes, userEvent: 'input.contour' });
    this.app.status(`Kontúr eltolva: ${out.changes.length} sor módosult (Ctrl+Z visszavonja).`);
    for (const a of this.axes) this.st.val[a] = '';
    this.render();
  }
  render() {
    const st = this.st, B = $('#cofBody'); if (!st || !B) return;
    const app = this.app, dual = !this.mill && app.activeSides().length > 1;
    $('#cofSide').textContent = this.mill || app.isSingle() ? '' : `· ${SIDE_HU[st.side]}`;
    const ln = v => v == null ? '<i>nincs kijelölve</i>' : `<b>${v + 1}. sor</b>`;
    const pickBtn = (k, lbl) => `<button type="button" data-pick="${k}" class="${st.picking === k ? 'on' : ''}">${st.picking === k ? '… érintsd meg a pályát' : lbl}</button>`;
    const axRow = a => `<div class="cof-ax"><span class="cof-l">${a}${!this.mill && a === 'X' ? ' <small>(átmérő)</small>' : ''}</span>
      <button type="button" data-dir="${a}" data-v="-1" class="${st.dir[a] < 0 ? 'on' : ''}">${a}−</button>
      <button type="button" data-dir="${a}" data-v="1" class="${st.dir[a] > 0 ? 'on' : ''}">${a}+</button>
      <input type="text" inputmode="decimal" data-val="${a}" value="${esc(st.val[a])}" placeholder="0"> <small>mm</small></div>`;
    const out = this.compute();
    let prev = '';
    if (out) {
      const ch = out.changes;
      prev = (out.warnings.length ? `<div class="cof-warn">${out.warnings.map(w => '⚠ ' + esc(w)).join('<br>')}</div>` : '') +
        (ch.length ? `<div class="cof-list">${ch.slice(0, 80).map(c => `<div><span class="ln">${c.line + 1}</span><span class="o">${esc(c.old.trim())}</span><span class="n">${esc(c.new.trim())}</span></div>`).join('')}${ch.length > 80 ? `<div>… és még ${ch.length - 80} sor</div>` : ''}</div>` : '<p class="note">Add meg az eltolást – itt látod, melyik sor hogyan változik.</p>');
    }
    B.innerHTML = `<p class="note">Jelöld ki a kontúr első és utolsó elemét a szimuláción (vagy a sorokat a szerkesztőben), add meg az eltolást irány szerint. A kijelölt elemek egészükben eltolódnak, az előttük és utánuk lévő mozgás igazodik; a szimuláción narancs a kijelölés, szaggatott az eltolt helyzet.</p>
      ${dual ? `<div class="cof-row"><span class="cof-l">Program</span><select id="cofSideSel"><option value="L"${st.side === 'L' ? ' selected' : ''}>Bal revolver</option><option value="R"${st.side === 'R' ? ' selected' : ''}>Jobb revolver</option></select></div>` : ''}
      <div class="cof-row"><span class="cof-l">Eleje</span>${ln(st.a)} ${pickBtn('from', 'Kijelölés a szimuláción')}</div>
      <div class="cof-row"><span class="cof-l">Vége</span>${ln(st.b)} ${pickBtn('to', 'Kijelölés a szimuláción')}</div>
      <div class="cof-row"><span class="cof-l"></span><button type="button" id="cofEd">A szerkesztő kijelölt soraiból</button></div>
      <hr>${this.axes.map(axRow).join('')}<hr>
      ${prev}
      <div class="cof-row cof-foot"><span class="ph-flex"></span><button type="button" id="cofApply" class="primary" ${out && out.changes.length ? '' : 'disabled'}>Alkalmaz a programon</button></div>`;
    B.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      st.picking = st.picking === b.dataset.pick ? null : b.dataset.pick;
      if (st.picking && app.mode !== 'info') app.setMode('info');
      if (st.picking) app.status('Érintsd meg a szimuláción a kontúr ' + (st.picking === 'from' ? 'első' : 'utolsó') + ' elemét.');
      this.render();
    });
    B.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { st.dir[b.dataset.dir] = +b.dataset.v; this.render(); app.renderViews(); });
    B.querySelectorAll('[data-val]').forEach(i => i.oninput = () => {
      st.val[i.dataset.val] = i.value;
      clearTimeout(this._t); this._t = setTimeout(() => { const f = document.activeElement === i ? i.dataset.val : null; this.render(); app.renderViews(); if (f) { const n = B.querySelector(`[data-val="${f}"]`); n.focus(); n.setSelectionRange(n.value.length, n.value.length); } }, 250);
    });
    const ss = $('#cofSideSel'); if (ss) ss.onchange = () => { st.side = ss.value; st.a = st.b = null; this.render(); app.renderViews(); };
    $('#cofEd').onclick = () => this.fromEditor();
    $('#cofApply').onclick = () => this.apply();
  }
}
