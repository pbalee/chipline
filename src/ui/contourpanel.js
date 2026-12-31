// Kontúr eltolás – lebegő ablak: tartomány kijelölése a szimuláción vagy a szerkesztőben, eltolás, előnézet, alkalmazás.
import { offsetContour } from '../cnc/contouroff.js';
import { copyContour, safeValue } from '../cnc/contourcopy.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const SIDE_HU = { L: 'Bal', R: 'Jobb' };

export class ContourPanel {
  constructor(app) {
    this.app = app;
    this.st = null;   // { side, a, b (a kontúr első és utolsó sora), picking, val:{X,Y,Z} }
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
    if (!this.st || this.st.mill !== this.mill) this.st = { side, a: null, b: null, picking: null, val: { X: '', Y: '', Z: '' }, mill: this.mill };
    this.st.n ||= 1;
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

  get picking() { return this.open_ && this.st ? this.st.picking : null; }
  cancelPick() { if (!this.picking) return false; this.st.picking = null; this.render(); this.app.renderViews(); return true; }
  // a célkereszt felirata: melyik sor lenne a kontúr eleje / vége
  pickInfo(hit) {
    const end = this.picking === 'to', t = `Kontúr ${end ? 'vége' : 'eleje'}`;
    if (!hit) return { ok: false, lines: [`${t}: kattints a pályára`] };
    const e = this.app.timeline.ch[hit.side].res.trace[hit.idx];
    if (e.prog !== 0) return { ok: false, lines: [t, 'alprogramból jön, itt nem választható'] };
    const d = this.app.docs[hit.side].editor.view.state.doc, txt = e.line < d.lines ? d.line(e.line + 1).text.trim() : '';
    return { ok: true, end, lines: [`${t}: ${e.line + 1}. sor`, txt.length > 44 ? txt.slice(0, 43) + '…' : txt] };
  }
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
  // esztergán az X eltolás átmérőben (Ø) vagy sugárban (R) is beírható; a program értékei átmérők, ezért a sugár duplán számít
  get xRad() { return !this.mill && !!this.app.settings.view.cofXr; }
  xNote() { const d = this.delta().X; return this.xRad && d ? `A programban átmérőben: X${d > 0 ? '+' : ''}${d}` : ''; }
  delta() {
    const d = {};
    for (const a of this.axes) { const v = parseFloat(String(this.st.val[a] ?? '').replace(/[−–]/g, '-').replace(/\s+/g, '').replace(',', '.')); if (v) d[a] = a === 'X' && this.xRad ? Math.round(v * 2e6) / 1e6 : v; }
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
  // másolás: a kontúr kezdő- és végpontja, az első mozgás és az előtolás a lefutott pályából
  copyInfo() {
    const st = this.st, res = this.app.docs[st.side].res, r = this.range(); if (!r || !res) return null;
    const tr = res.trace, i0 = tr.findIndex(e => e.prog === 0 && e.line >= r.a && e.line <= r.b && e.segs.length); if (i0 < 0) return {};
    let i1 = i0; for (let i = i0; i < tr.length; i++) { const e = tr[i]; if (e.prog === 0 && e.line >= r.a && e.line <= r.b) { if (e.segs.length) i1 = i; } else if (e.prog === 0 && e.segs.length) break; }
    const P = (e, end) => {
      if (!this.mill) { const p = end ? e.pos1 : e.pos0; return p && { X: 2 * p.r, Z: p.z }; }
      const p = end ? e.m1 : e.m0; if (!p) return null; const w = this.app.millWork(p, e.wcs, e), xs = this.app.isMT() ? e.xs || res.xScale || 0.5 : 1; return { X: w.x / xs, Y: w.y, Z: w.z };
    };
    const e0 = tr[i0], pts = tr.slice(i0, i1 + 1).filter(e => e.segs.length).flatMap((e, i) => (i ? [P(e, true)] : e.motion === 0 ? [P(e, true)] : [P(e, false), P(e, true)])).filter(Boolean);
    let p = i0 - 1; while (p >= 0 && !tr[p].segs.length) p--;
    let q = i1 + 1; while (q < tr.length && !tr[q].segs.length) q++;
    // furat vagy külső: a kontúr utáni (vagy előtti) gyorsjárat merre viszi a szerszámot X-ben
    let inner = false;
    if (!this.mill) for (const [e, k] of [[tr[q], 1], [tr[p], -1]]) { if (!e || e.motion !== 0) continue; const dx = (P(e, true).X - P(e, false).X) * k; if (Math.abs(dx) > 0.01) { inner = dx < 0; break; } }
    const kind = e => e && e.segs.length ? e.segs[0].type : null;
    return { start: P(e0, false), first: P(e0, true), end: P(tr[i1], true), motion: e0.motion, F: e0.F || 0, rapidIn: kind(tr[p]) === 'rapid' || kind(tr[p]) === 'ref' || kind(tr[p]) == null, next: kind(tr[q]), pts, inner };
  }
  copyOpts() {
    const st = this.st, r = this.range(), c = this.copyInfo(); if (!r || !c) return null;
    const d = this.delta(), exit = this.mill ? 'Z' : st.exit || 'X', own = parseFloat(String(st.safe ?? '').replace(',', '.'));
    const auto = c.pts && c.pts.length ? safeValue(c.pts.map(p => p[exit]), d[exit], st.n, exit, exit === 'X' && !this.mill && c.inner, this.mill) : 0;
    return { ...c, a: r.a, b: r.b, d, n: st.n, before: !!st.before, mill: this.mill, exit, auto, safe: isFinite(own) ? own : auto };
  }
  compute() {
    const r = this.range(); if (!r) return null;
    if (this.st.copy) {
      const o = this.copyOpts(), text = this.app.docs[this.st.side].editor.getText(), q = o ? copyContour(text, o) : null; if (!q) return null;
      if (q.error) return { warnings: Object.keys(this.delta()).length ? [q.error] : [], changes: [] };
      return { ...q, copy: true, changes: [...(q.fix ? [{ line: q.fix.line, old: text.split(/\r?\n/)[q.fix.line], new: q.fix.new }] : []), ...q.lines.map(t => ({ line: null, old: '', new: t }))] };
    }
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
    return { idxs, d: this.delta(), n: st.copy ? st.n : 1 };
  }
  apply() {
    const out = this.compute(); if (!out || !out.changes.length) return;
    const ed = this.app.docs[this.st.side].editor, v = ed.view, doc = v.state.doc;
    if (out.copy) {
      const cs = []; if (out.fix) { const l = doc.line(out.fix.line + 1); cs.push({ from: l.from, to: l.to, insert: out.fix.new }); }
      const T = out.lines.join('\n');
      cs.push(out.insertAt < doc.lines ? { from: doc.line(out.insertAt + 1).from, insert: T + '\n' } : { from: doc.length, insert: '\n' + T });
      v.dispatch({ changes: cs, userEvent: 'input.contour' });
      this.app.status(`${this.st.n} másolat beillesztve, ${out.lines.length} új sor (Ctrl+Z visszavonja).`);
      if (this.st.before) { this.st.a += out.lines.length; this.st.b += out.lines.length; }
      for (const a of this.axes) this.st.val[a] = '';
      if (document.activeElement) document.activeElement.blur();
      return this.render();
    }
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
      (ch.length ? `<div class="cof-list${out.copy ? ' add' : ''}">${ch.slice(0, 80).map(c => `<div><span class="ln">${c.line == null ? '+' : c.line + 1}</span><span class="o">${esc(c.old.trim())}</span><span class="n">${esc(c.new.trim())}</span></div>`).join('')}${ch.length > 80 ? `<div>… és még ${ch.length - 80} sor</div>` : ''}</div>` : '<p class="note">Add meg az eltolást – itt látod, melyik sor hogyan változik.</p>');
    $('#cofApply').disabled = !ch.length; $('#cofApply').textContent = this.st.copy ? 'Másolatok beillesztése' : 'Alkalmaz a programon';
    const od = $('#cofOrder');
    if (od) {   // a megmunkálás sorrendje az eltolásokkal
      const d = this.delta(), n = this.st.n, one = k => this.axes.filter(a => d[a]).map(a => a + (d[a] > 0 ? '+' : '') + Math.round(d[a] * k * 1000) / 1000).join(' ');
      const ks = Array.from({ length: n }, (_, i) => (this.st.before ? n - i : i + 1)), cut = ks.length > 5 ? [...ks.slice(0, 3).map(one), '…', one(ks[n - 1])] : ks.map(one);
      od.textContent = !Object.keys(d).length ? (this.st.before ? 'Simítóból nagyolás: a legjobban eltolt fogással kezd, a végén jön az eredeti.' : '') : `Sorrend${this.xRad && d.X ? ' (átmérőben)' : ''}: ` + (this.st.before ? [...cut, 'eredeti'] : ['eredeti', ...cut]).join(' → ');
    }
    const xn = $('#cofXn'); if (xn) { xn.textContent = this.xNote(); xn.hidden = !xn.textContent; }
    const sf = $('#cofBody [data-safe]'), co = sf && this.copyOpts(); if (co) sf.placeholder = String(co.auto);
  }
  render() {
    const st = this.st, B = $('#cofBody'); if (!st || !B) return;
    const app = this.app, dual = !this.mill && app.activeSides().length > 1;
    $('#cofSide').textContent = this.mill || app.isSingle() ? '' : `· ${SIDE_HU[st.side]}`;
    if ($('#cofBody').contains(document.activeElement) && document.activeElement.tagName === 'INPUT') { this.preview(); return; }
    const shown = v => (v == null ? '' : st.byN ? this.nOf(v) ?? '' : v + 1);
    const lnRow = (k, name, pk) => `<div class="cof-row"><span class="cof-l">${name}</span><span class="cof-num"><button type="button" data-step="${k}" data-v="-1" aria-label="${name}: előző sor">−</button><input type="text" inputmode="numeric" data-line="${k}" value="${shown(st[k])}" placeholder="${st.byN ? 'N szám' : 'sor'}" aria-label="${name}: ${st.byN ? 'N szám' : 'sorszám'}"><button type="button" data-step="${k}" data-v="1" aria-label="${name}: következő sor">+</button></span>${pickBtn(pk, 'A rajzról')}</div><div class="cof-info" data-info="${k}">${this.lineInfo(k)}</div>`;
    const pickBtn = (k, lbl) => `<button type="button" data-pick="${k}" class="${st.picking === k ? 'on' : ''}">${st.picking === k ? '… érintsd meg a pályát' : lbl}</button>`;
    const axRow = a => `<div class="cof-ax"><span class="cof-l">${a}${!this.mill && a === 'X' ? ` <small>(${this.xRad ? 'sugár' : 'átmérő'})</small>` : ''}</span>
      <input type="text" inputmode="decimal" data-val="${a}" value="${esc(st.val[a])}" placeholder="0" aria-label="Eltolás ${a} irányban, előjellel"> <small>mm</small>
      <button type="button" data-sgn="${a}" aria-label="${a} előjelének váltása" title="Előjel váltása">±</button>${!this.mill && a === 'X' ? `<button type="button" data-xr="" class="${this.xRad ? '' : 'on'}" aria-pressed="${!this.xRad}" aria-label="X átmérőben" title="Átmérőben adom meg">Ø</button><button type="button" data-xr="1" class="${this.xRad ? 'on' : ''}" aria-pressed="${this.xRad}" aria-label="X sugárban" title="Sugárban adom meg">R</button>` : ''}</div>${!this.mill && a === 'X' ? '<div class="cof-info" id="cofXn"></div>' : ''}`;
    B.innerHTML = `<p class="note">Írd be a kontúr első és utolsó sorát, vagy jelöld ki a rajzon. A rajzon narancs a kijelölés, szaggatott az új helyzet.</p>
      ${dual ? `<div class="cof-row"><span class="cof-l">Program</span><select id="cofSideSel"><option value="L"${st.side === 'L' ? ' selected' : ''}>Bal revolver</option><option value="R"${st.side === 'R' ? ' selected' : ''}>Jobb revolver</option></select></div>` : ''}
      <div class="cof-row"><span class="cof-l">Számozás</span><button type="button" data-byn="" class="${st.byN ? '' : 'on'}">Sorszám</button><button type="button" data-byn="1" class="${st.byN ? 'on' : ''}">N szám</button></div>
      ${lnRow('a', 'Eleje', 'from')}${lnRow('b', 'Vége', 'to')}
      <div class="cof-row"><span class="cof-l"></span><button type="button" id="cofEd">A szerkesztő kijelölt soraiból</button></div>
      <hr>${this.axes.map(axRow).join('')}
      <button type="button" class="cof-copy" id="cofCopy" role="checkbox" aria-checked="${!!st.copy}"><i></i><span><b>Másolás</b>, az eredeti is megmarad</span></button>
      ${st.copy ? `<div class="cof-row"><span class="cof-l">Darab</span><span class="cof-num"><button type="button" data-n="-1" aria-label="Kevesebb másolat">−</button><input type="text" inputmode="numeric" data-cnt value="${st.n}" aria-label="Másolatok száma"><button type="button" data-n="1" aria-label="Több másolat">+</button></span><small>mindegyik ennyivel arrébb az előzőnél</small></div>
      <div class="cof-row"><span class="cof-l">Helye</span><button type="button" data-bef="" class="${st.before ? '' : 'on'}">Az eredeti után</button><button type="button" data-bef="1" class="${st.before ? 'on' : ''}">Elé (nagyolás)</button></div>
      <div class="cof-info" id="cofOrder"></div>
      <div class="cof-row"><span class="cof-l">Kiállás</span>${this.mill ? '<b>Z</b>' : `<button type="button" data-exit="X" class="${st.exit === 'Z' ? '' : 'on'}">X</button><button type="button" data-exit="Z" class="${st.exit === 'Z' ? 'on' : ''}">Z</button>`}<input type="text" inputmode="text" data-num="1" data-safe value="${esc(st.safe ?? '')}" aria-label="Kiállás helye"><small>${this.mill ? 'ide emelkedik' : 'ide áll ki'} a másolatok között</small></div>` : ''}<hr>
      <div id="cofPrev"></div>
      <div class="cof-row cof-foot"><span class="ph-flex"></span><button type="button" id="cofApply" class="primary" disabled>Alkalmaz a programon</button></div>`;
    this.preview();
    B.querySelectorAll('[data-line]').forEach(i => {
      const k = i.dataset.line;
      i.onfocus = () => i.select();
      i.oninput = () => { const t = i.value.trim(), v = t ? this.lineOf(t, k) : null; st[k] = v; st.picking = null; B.querySelector(`[data-info="${k}"]`).innerHTML = this.lineInfo(k, !!t && v == null); clearTimeout(this._t); this._t = setTimeout(() => { this.preview(); app.renderViews(); }, 250); };
      i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); const n = k === 'a' ? B.querySelector('[data-line=b]') : null; if (n) n.focus(); else i.blur(); } };
    });
    // a teljes sor koppintható; a mousedown tiltása miatt a telefon billentyűzete nem csukódik be koppintás közben
    const hold = b => { b.onmousedown = e => e.preventDefault(); };
    hold($('#cofCopy'));
    $('#cofCopy').onclick = () => { st.copy = !st.copy; if (B.contains(document.activeElement)) document.activeElement.blur(); this.render(); app.renderViews(); if (st.copy) $('#cofCopy').scrollIntoView({ block: 'nearest' }); };
    const setN = v => { st.n = Math.max(1, Math.min(50, v || 1)); };
    B.querySelectorAll('[data-n]').forEach(b => b.onclick = () => { setN(st.n + +b.dataset.n); this.render(); app.renderViews(); });
    B.querySelectorAll('[data-bef]').forEach(b => b.onclick = () => { st.before = !!b.dataset.bef; this.render(); });
    B.querySelectorAll('[data-exit]').forEach(b => b.onclick = () => { st.exit = b.dataset.exit; st.safe = ''; this.render(); });
    const cn = B.querySelector('[data-cnt]'), sf = B.querySelector('[data-safe]'), later = () => { clearTimeout(this._t); this._t = setTimeout(() => { this.preview(); app.renderViews(); }, 250); };
    if (cn) { cn.onfocus = () => cn.select(); cn.oninput = () => { setN(parseInt(cn.value, 10)); later(); }; }
    if (sf) sf.oninput = () => { st.safe = sf.value; later(); };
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
    B.querySelectorAll('[data-xr]').forEach(b => { hold(b); b.onclick = () => { app.settings.view.cofXr = !!b.dataset.xr; app.saveSettings(); if (B.contains(document.activeElement)) document.activeElement.blur(); this.render(); app.renderViews(); }; });
    B.querySelectorAll('[data-sgn]').forEach(b => {
      hold(b);
      b.onclick = () => { const a = b.dataset.sgn, i = B.querySelector(`[data-val="${a}"]`), t = i.value.trim(); i.value = st.val[a] = /^[-−–]/.test(t) ? t.slice(1) : '-' + t.replace(/^\+/, ''); this.preview(); app.renderViews(); };
    });
    B.querySelectorAll('[data-val]').forEach(i => i.oninput = () => {
      st.val[i.dataset.val] = i.value;
      clearTimeout(this._t); this._t = setTimeout(() => { this.preview(); app.renderViews(); }, 250);
    });
    const ss = $('#cofSideSel'); if (ss) ss.onchange = () => { st.side = ss.value; st.a = st.b = null; this.render(); app.renderViews(); };
    $('#cofEd').onclick = () => this.fromEditor();
    $('#cofApply').onclick = () => this.apply();
  }
}
