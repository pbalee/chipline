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

  // line: a kódban megérintett sor. Elsőre a kontúr eleje, utána (ha lejjebb van) a vége
  open(at, line) {
    const app = this.app;
    const side = this.mill ? 'L' : at || (app.focusSide ? app.focusSide() : app.activeSides()[0]);
    if (!this.st || this.st.mill !== this.mill) this.st = { side, a: null, b: null, picking: null, dir: { X: 1, Y: 1, Z: 1 }, val: { X: '', Y: '', Z: '' }, mill: this.mill };
    if (!app.activeSides().includes(this.st.side)) this.st.side = app.activeSides()[0];
    $('#cofPanel').classList.remove('hidden');
    // ha a szerkesztőben több sor ki van jelölve, azt veszi át
    const sel = app.docs[this.st.side].editor.selLines();
    if (sel && sel[1] > sel[0] && line == null && (at || this.st.a == null)) { this.st.a = sel[0]; this.st.b = sel[1]; }
    if (line != null) {
      const st = this.st, end = st.side === side && st.a != null && st.b == null && line > st.a;
      if (end) st.b = line; else { st.side = side; st.a = line; st.b = null; }
      app.status(end ? `Kontúr vége: ${line + 1}. sor` : `Kontúr eleje: ${line + 1}. sor. A végét írd be, vagy koppints az utolsó sorára, és megint Eltolás.`);
    }
    this.render(); app.renderViews();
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
    if (document.activeElement && document.activeElement.tagName === 'INPUT') document.activeElement.blur();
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
  // beírt sorszám vagy N szám -> sorindex; ismétlődő N-nél az elejéhez az első, a végéhez az utolsó
  lineOf(txt, k) {
    const m = /^\s*(N?)\s*(\d+)\s*$/i.exec(txt); if (!m) return null;
    const doc = this.app.docs[this.st.side].editor.view.state.doc, v = +m[2];
    if (!m[1] && !this.st.byN) return v >= 1 && v <= doc.lines ? v - 1 : null;
    let hit = null;
    for (let i = 1; i <= doc.lines; i++) { const q = /^\s*\/?\s*N\s*0*(\d+)/i.exec(doc.line(i).text); if (q && +q[1] === v) { hit = i - 1; if (k === 'a') break; } }
    return hit;
  }
  nOf(line) { const q = /^\s*\/?\s*N\s*0*(\d+)/i.exec(this.lineText(line)); return q ? q[1] : null; }
  lineText(line) { const d = this.app.docs[this.st.side].editor.view.state.doc; return line != null && line < d.lines ? d.line(line + 1).text.trim() : ''; }
  // a mező alatti sor: mi van abban a sorban, vagy miért nem jó a szám
  lineInfo(k, bad) {
    const v = this.st[k], res = this.app.docs[this.st.side].res;
    if (bad) return `<span class="cof-warn">Nincs ilyen ${this.st.byN ? 'N szám' : 'sor'} a programban.</span>`;
    if (v == null) return '';
    const mv = !res || res.trace.some(e => e.prog === 0 && e.line === v && e.segs.length);
    return `<code>${esc(this.lineText(v)) || '(üres sor)'}</code>${this.st.byN ? ` <small>${v + 1}. sor</small>` : ''}${mv ? '' : ' <span class="cof-warn">Ebben a sorban nincs mozgás.</span>'}`;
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
    if (document.activeElement) document.activeElement.blur();
    this.render();
  }
  // csak az előnézet és a gomb: gépelés közben a mező (és a telefon billentyűzete) a helyén marad
  preview() {
    const out = this.compute(), ch = out ? out.changes : [], P = $('#cofPrev'); if (!P) return;
    P.innerHTML = !out ? '' : (out.warnings.length ? `<div class="cof-warn">${out.warnings.map(w => '⚠ ' + esc(w)).join('<br>')}</div>` : '') +
      (ch.length ? `<div class="cof-list">${ch.slice(0, 80).map(c => `<div><span class="ln">${c.line + 1}</span><span class="o">${esc(c.old.trim())}</span><span class="n">${esc(c.new.trim())}</span></div>`).join('')}${ch.length > 80 ? `<div>… és még ${ch.length - 80} sor</div>` : ''}</div>` : '<p class="note">Add meg az eltolást – itt látod, melyik sor hogyan változik.</p>');
    $('#cofApply').disabled = !ch.length;
  }
  render() {
    const st = this.st, B = $('#cofBody'); if (!st || !B) return;
    const app = this.app, dual = !this.mill && app.activeSides().length > 1;
    $('#cofSide').textContent = this.mill || app.isSingle() ? '' : `· ${SIDE_HU[st.side]}`;
    if ($('#cofBody').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { this.preview(); return; }
    const shown = v => (v == null ? '' : st.byN ? this.nOf(v) ?? '' : v + 1);
    const lnRow = (k, name, pk) => `<div class="cof-row"><span class="cof-l">${name}</span><span class="cof-num"><button type="button" data-step="${k}" data-v="-1" aria-label="${name}: előző sor">−</button><input type="text" inputmode="numeric" data-line="${k}" value="${shown(st[k])}" placeholder="${st.byN ? 'N szám' : 'sor'}" aria-label="${name}: ${st.byN ? 'N szám' : 'sorszám'}"><button type="button" data-step="${k}" data-v="1" aria-label="${name}: következő sor">+</button></span>${pickBtn(pk, 'A rajzról')}</div><div class="cof-info" data-info="${k}">${this.lineInfo(k)}</div>`;
    const pickBtn = (k, lbl) => `<button type="button" data-pick="${k}" class="${st.picking === k ? 'on' : ''}">${st.picking === k ? '… érintsd meg a pályát' : lbl}</button>`;
    const axRow = a => `<div class="cof-ax"><span class="cof-l">${a}${!this.mill && a === 'X' ? ' <small>(átmérő)</small>' : ''}</span>
      <button type="button" data-dir="${a}" data-v="-1" class="${st.dir[a] < 0 ? 'on' : ''}">${a}−</button>
      <button type="button" data-dir="${a}" data-v="1" class="${st.dir[a] > 0 ? 'on' : ''}">${a}+</button>
      <input type="text" inputmode="decimal" data-val="${a}" value="${esc(st.val[a])}" placeholder="0"> <small>mm</small></div>`;
    B.innerHTML = `<p class="note">Írd be a kontúr első és utolsó sorának számát, vagy jelöld ki a rajzon, és add meg az eltolást irány szerint. A kijelölt elemek egészükben eltolódnak, az előttük és utánuk lévő mozgás igazodik; a szimuláción narancs a kijelölés, szaggatott az eltolt helyzet.</p>
      ${dual ? `<div class="cof-row"><span class="cof-l">Program</span><select id="cofSideSel"><option value="L"${st.side === 'L' ? ' selected' : ''}>Bal revolver</option><option value="R"${st.side === 'R' ? ' selected' : ''}>Jobb revolver</option></select></div>` : ''}
      <div class="cof-row"><span class="cof-l">Számozás</span><button type="button" data-byn="" class="${st.byN ? '' : 'on'}">Sorszám</button><button type="button" data-byn="1" class="${st.byN ? 'on' : ''}">N szám</button></div>
      ${lnRow('a', 'Eleje', 'from')}${lnRow('b', 'Vége', 'to')}
      <div class="cof-row"><span class="cof-l"></span><button type="button" id="cofEd">A szerkesztő kijelölt soraiból</button></div>
      <hr>${this.axes.map(axRow).join('')}<hr>
      <div id="cofPrev"></div>
      <div class="cof-row cof-foot"><span class="ph-flex"></span><button type="button" id="cofApply" class="primary" disabled>Alkalmaz a programon</button></div>`;
    this.preview();
    B.querySelectorAll('[data-line]').forEach(i => {
      const k = i.dataset.line;
      i.onfocus = () => i.select();
      i.oninput = () => { const t = i.value.trim(), v = t ? this.lineOf(t, k) : null; st[k] = v; st.picking = null; B.querySelector(`[data-info="${k}"]`).innerHTML = this.lineInfo(k, !!t && v == null); clearTimeout(this._t); this._t = setTimeout(() => { this.preview(); app.renderViews(); }, 250); };
      i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const n = k === 'a' ? B.querySelector('[data-line=b]') : null; if (n) n.focus(); else i.blur(); } };
    });
    B.querySelectorAll('[data-step]').forEach(b => b.onclick = () => {
      const k = b.dataset.step, dir = +b.dataset.v, d = app.docs[st.side].editor.view.state.doc; let v = st[k] == null ? (st.a ?? st.b ?? -1) : st[k];
      do v += dir; while (st.byN && v >= 0 && v < d.lines && this.nOf(v) == null);   // N számozásnál a következő N-es sorra
      if (v < 0 || v >= d.lines) return;
      st[k] = v; this.render(); app.renderViews();
    });
    B.querySelectorAll('[data-byn]').forEach(b => b.onclick = () => { st.byN = !!b.dataset.byn; this.render(); });
    B.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => {
      st.picking = st.picking === b.dataset.pick ? null : b.dataset.pick;
      if (st.picking && app.mode !== 'info') app.setMode('info');
      if (st.picking) app.status('Érintsd meg a szimuláción a kontúr ' + (st.picking === 'from' ? 'első' : 'utolsó') + ' elemét.');
      this.render();
    });
    B.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { st.dir[b.dataset.dir] = +b.dataset.v; this.render(); app.renderViews(); });
    B.querySelectorAll('[data-val]').forEach(i => i.oninput = () => {
      st.val[i.dataset.val] = i.value;
      clearTimeout(this._t); this._t = setTimeout(() => { this.preview(); app.renderViews(); }, 250);
    });
    const ss = $('#cofSideSel'); if (ss) ss.onchange = () => { st.side = ss.value; st.a = st.b = null; this.render(); app.renderViews(); };
    $('#cofEd').onclick = () => this.fromEditor();
    $('#cofApply').onclick = () => this.apply();
  }
}
