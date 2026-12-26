// Szerszámpálya-szerkesztő a rajzon: kijelölés kattintással vagy kerettel (balról jobbra: ami teljesen benne van, jobbról balra: amit érint),
// húzás, számmal megadott eltolás, forgatás, méretezés, törlés, letörés, lekerekítés. A program sorait a cnc/pathedit.js írja át.
// A vászon eseményeit a vászon előtt kapja el, így a nézetek nagyítása, forgatása változatlan (görgő, jobb és középső gomb, két ujj).
import { model, plan, editPath, editable } from '../cnc/pathedit.js';

const num = s => { const v = parseFloat(String(s).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(v) ? v : 0; }, sh = v => String(+(Math.round(v * 1000) / 1000).toFixed(3));
const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy); };
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) <= 0 && o(c, d, a) * o(c, d, b) <= 0; };

export class PathEdit {
  constructor(app) {
    this.app = app; this.multi = false; this.coarse = matchMedia('(pointer: coarse)').matches; this.clear(false); this.rapids = false;
    for (const v of app.allViews()) {
      const w = v.cv.parentElement, on = (t, f) => w.addEventListener(t, e => { if (e.target === v.cv && this.on) f(v, e); }, true);
      on('pointerdown', (q, e) => this.down(q, e)); on('pointermove', (q, e) => this.move(q, e)); on('pointerup', (q, e) => this.up(q, e)); on('pointercancel', (q, e) => this.up(q, e, true));
    }
    window.addEventListener('keydown', e => this.on && this.key(e), true);
  }
  get on() { return this.app.mode === 'edit'; }
  get mill() { return this.app.isMill(); }
  say(t) { this.app.status(t); }
  modeChanged() {
    this.clear(false); this.drag = null; this.multi = false; if (this.on) { if (this.app.playing && this.app.togglePlay) this.app.togglePlay(); if (this.app.settings.view.hidePath) this.app.settings.view.hidePath = false; this.app.cof.cancelPick(); }
    this.bar();
  }
  // ----- a pálya modellje -----
  side(v) { return v === this.app.mview ? 'L' : null; }
  res(side, v) { const tl = this.app.timeline; if (v === this.app.mview) return v.res; return tl && tl.ch[side] && tl.ch[side].res; }
  M(res) { if (!res) return null; if (!this._m || this._m.res !== res) this._m = { res, m: model(res, this.mill), res2: this._m && this._m.res !== res ? this._m : null }; return this._m.m; }
  sidesOf(v) { return v === this.app.mview ? ['L'] : v.sides; }
  pts(v, side, q) { const s = q.e.segs[0]; if (!s) return []; return v === this.app.mview ? v.pts(s).map(p => v.proj(p)) : v.segScreenPts(side, s); }
  scr(v, side, p, q) {   // a modell pontja a képernyőn; q: melyik mondat koordináta-rendszerében
    if (v !== this.app.mview) return v.P(side, p.x, p.z); let s = q.e.segs[0] || null; const Q = this.cur.Q; for (let i = q.i; !s && i < Q.length; i++) s = Q[i].e.segs[0]; return v.proj(v.toFrame({ ...(s ? s.to : q.e.m1), x: p.x, y: p.y, z: p.z }, q.e.wcs, s && s.sub));
  }
  // a kijelölés sorokra szól, így a többször lefutó sor minden futása együtt mozog
  idx(set) { const M = this.cur; return !M || !set.size ? [] : M.Q.filter(q => set.has(q.line) && q.rw && q.own).map(q => q.i); }
  get cur() { return this.v ? this.M(this.res(this.s, this.v)) : null; }
  docOf(side) { return this.app.docs[side].editor.view.state.doc; }
  fresh() { if (this.v && this.doc && this.doc !== this.docOf(this.s)) this.clear(); }   // közben a szövegbe írtak: a sorok elcsúszhattak
  clear(bar = true) { this.v = null; this.s = null; this.sel = new Set(); this.nodes = new Set(); this.form = null; this.val = {}; this.typed = false; this.doc = null; this.pv = null; if (bar) { this.bar(); this.render(); } }
  render() { this.app.allViews().forEach(v => v.w && v.render()); }
  take(v, side) { if (this.v !== v || this.s !== side) { this.clear(false); this.v = v; this.s = side; } this.doc = this.docOf(side); }
  changed() { this.form = null; this.val = {}; this.typed = false; this.pv = null; const one = this.sel.size === 1 ? [...this.sel][0] : this.nodes.size === 1 && !this.sel.size ? [...this.nodes][0] : null; if (this.s) { this.app.docs[this.s].editor.setPickLine(one, one != null); this.app.lastEdSide = this.s; } this.bar(); this.render(); }

  // ----- találat -----
  hit(v, x, y, tol) {
    let best = null, node = null;
    for (const s of this.sidesOf(v)) {
      const M = this.M2(v, s); if (!M) continue;
      for (const q of M.Q) {
        if (!q.real || q.type === 'ref') continue; const P = this.pts(v, s, q); if (!P.length) continue;
        let d = Infinity; for (let i = 1; i < P.length; i++) d = Math.min(d, segD([x, y], P[i - 1], P[i])); if (d < tol) { const w = d + (q.type === 'rapid' ? 3 : 0) + (q.rw ? 0 : 3) - (this.sel.has(q.line) && this.s === s ? 1.5 : 0); if (!best || w < best.w) best = { w, s, q }; }
        if (q.rw && !q.full) { const e = P[P.length - 1], dn = Math.hypot(e[0] - x, e[1] - y), w = dn + (this.corner(M, q.i) ? 0 : 2); if (dn < tol * .8 && (!node || w < node.w)) node = { w, s, q, at: e }; }
      }
    }
    return { best, node };
  }
  M2(v, s) { const r = this.res(s, v); if (!r) return null; if (this.v === v && this.s === s) return this.M(r); this._o = this._o || new Map(); let m = this._o.get(s); if (!m || m.res !== r) this._o.set(s, m = { res: r, m: model(r, this.mill) }); return m.m; }
  corner(M, i) { const q = M.Q[i]; if (!q || !q.rw || q.type !== 'feed') return false; let k = i + 1; while (k < M.Q.length && !M.Q[k].real) k++; const n = M.Q[k]; if (!n || !n.rw || n.type !== 'feed') return false; const a = M.ax.map(c => q.p1[c] - q.p0[c]), b = M.ax.map(c => n.p1[c] - n.p0[c]), la = Math.hypot(...a), lb = Math.hypot(...b); return la > 0 && lb > 0 && a.reduce((s, c, j) => s + c * b[j], 0) / la / lb < .99999; }
  corners() {   // a kijelölt sarokpontok, vagy a kijelölt egymás utáni egyenesek közti sarkok
    const M = this.cur; if (!M) return []; if (this.nodes.size) return this.idx(this.nodes).filter(i => this.corner(M, i));
    const S = this.idx(this.sel), set = new Set(S); return S.filter(i => { if (!this.corner(M, i)) return false; let k = i + 1; while (!M.Q[k].real) k++; return set.has(k); });
  }
  // képernyő -> modell: a nézetből legjobban látszó két tengely; J: a tengelyek egységnyi mozdulása képpontban
  jac(v, side, q) { const M = this.cur, p = q.p1, o = this.scr(v, side, p, q), J = {}; for (const a of M.ax) { const s = this.scr(v, side, { ...p, [a]: p[a] + 1 }, q); J[a] = [s[0] - o[0], s[1] - o[1]]; } let best = null; for (let i = 0; i < M.ax.length; i++) for (let j = i + 1; j < M.ax.length; j++) { const a = M.ax[i], b = M.ax[j], D = J[a][0] * J[b][1] - J[a][1] * J[b][0]; if (!best || Math.abs(D) > Math.abs(best.D) * 1.05) best = { a, b, D }; } return { ...best, J, o }; }
  inv(j, dx, dy) { const A = j.J[j.a], B = j.J[j.b]; return { [j.a]: (dx * B[1] - dy * B[0]) / j.D, [j.b]: (A[0] * dy - A[1] * dx) / j.D }; }
  mul(a) { return a === 'x' && !this.mill ? 2 : a === 'x' && this.app.isMT() ? (this.idx(this.sel.size ? this.sel : this.nodes).map(i => this.cur.Q[i].mul.x)[0] || 1) : 1; }

  // ----- egér, ujj -----
  xy(v, e) { const r = v.cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  down(v, e) {
    this.fresh(); const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur();
    if (e.pointerType !== 'touch' && e.button !== 0) return;
    const [x, y] = this.xy(v, e), g = this.drag;
    if (g && g.touch && e.pointerType === 'touch') {   // második ujj: nagyítás / forgatás, a megkezdett mozdulat elmarad
      if (!this.typed) { this.val = {}; this.pv = null; } return this.handOver(v, g);
    }
    if (v.pointers.size) return;
    e.stopPropagation(); e.preventDefault(); v.cv.setPointerCapture(e.pointerId);
    const touch = e.pointerType === 'touch', h = this.hit(v, x, y, touch ? 20 : 8); this.drag = { v, id: e.pointerId, x0: x, y0: y, x, y, h, add: e.ctrlKey || e.metaKey || e.shiftKey || (touch && this.multi), touch, kind: null };
  }
  // innentől a nézet kezeli ezt az ujjat
  handOver(v, g) { this.drag = null; v.pointers.set(g.id, { x: g.x, y: g.y, sx: g.x0, sy: g.y0, moved: true, type: 'touch', btn: 0 }); this.render(); }
  move(v, e) {
    const g = this.drag; if (!g || g.id !== e.pointerId) return; e.stopPropagation(); [g.x, g.y] = this.xy(v, e);
    if (!g.kind) {
      if (Math.hypot(g.x - g.x0, g.y - g.y0) < (g.touch ? 10 : 5)) return; const { best, node } = g.h, H = node && !(best && this.sel.has(best.q.line) && this.sel.size > 1 && this.s === best.s) ? node : best;
      if (g.touch && !(H && this.v === v && this.s === H.s && (this.sel.has(H.q.line) || this.nodes.has(H.q.line)))) return this.handOver(v, g);   // ujjal húzva a rajz mozog; csak a már kijelölt elem húzható
      if (H && H.q.rw && !g.add) {
        const isN = H === node, set = isN ? this.nodes : this.sel; if (this.v !== v || this.s !== H.s || !set.has(H.q.line)) { this.take(v, H.s); this.sel = new Set(isN ? [] : [H.q.line]); this.nodes = new Set(isN ? [H.q.line] : []); this.changed(); }
        else if (this.form) { this.form = null; this.val = {}; this.bar(); }
        const q = H.q, M = this.cur; let base = isN ? q.p1 : q.p0; if (!isN && q.p0) { const A = this.scr(v, this.s, q.p0, q), B = this.scr(v, this.s, q.p1, q); if (Math.hypot(B[0] - g.x0, B[1] - g.y0) < Math.hypot(A[0] - g.x0, A[1] - g.y0)) base = q.p1; }
        g.kind = 'move'; g.j = this.jac(v, this.s, q); g.q = q; g.base = base; g.at = this.scr(v, this.s, base, q); this.typed = false;
        const mv = new Set(isN ? this.idx(this.nodes) : this.idx(this.sel)); g.snap = M.Q.filter(o => o.real && o.type !== 'ref' && !mv.has(o.i)).slice(0, 6000).map(o => ({ p: o.p1, s: this.scr(v, this.s, o.p1, o) }));
      } else if (H && !H.q.rw && !g.add) { this.say(`Ez a rész nem húzható: ${H.q.why}. A kódban tudod módosítani.`); this.drag = null; return; }
      else g.kind = 'box';
    }
    if (g.kind === 'move' && !this.typed) {
      const dx = g.x - g.x0, dy = g.y - g.y0, j = g.j; let d = this.inv(j, dx, dy), hot = null;
      const t = [g.at[0] + dx, g.at[1] + dy]; for (const s of g.snap) { const D = Math.hypot(s.s[0] - t[0], s.s[1] - t[1]); if (D < 9 && (!hot || D < hot.D)) hot = { D, ...s }; }
      if (hot && !e.shiftKey) { d = { [j.a]: hot.p[j.a] - g.base[j.a], [j.b]: hot.p[j.b] - g.base[j.b] }; g.hot = hot.s; }
      else {
        g.hot = null; if (e.shiftKey) { const A = Math.hypot(...j.J[j.a]) * Math.abs(d[j.a]), B = Math.hypot(...j.J[j.b]) * Math.abs(d[j.b]); d[A > B ? j.b : j.a] = 0; }
        for (const a of [j.a, j.b]) { const m = this.mul(a), mm = 1.4 / Math.max(.001, Math.hypot(...j.J[a])) * m, st = [.01, .05, .1, .5, 1, 5, 10].find(s => s >= mm) || 10; d[a] = Math.round(d[a] * m / st) * st / m; }
      }
      this.val = {}; for (const a in d) this.val[a] = sh(d[a] * this.mul(a)); this.fill(); this.preview();
    }
    this.render();
  }
  up(v, e, cancel) {
    const g = this.drag; if (!g || g.id !== e.pointerId) return; e.stopPropagation(); this.drag = null; if (cancel) { this.val = {}; this.pv = null; this.fill(); return this.render(); }
    if (g.kind === 'move') { if (!this.typed) this.apply(); return; }
    if (g.kind === 'box') return this.boxSel(g);
    const { best, node } = g.h, H = node || best;
    if (!H) { if (!g.add) { this.clear(); } return; }
    if (!H.q.rw) { this.say(`${H.q.line + 1}. sor: ${H.q.why || 'nem szerkeszthető'}, a kódban tudod módosítani.`); return; }
    if (this.v !== v || this.s !== H.s) this.take(v, H.s); this.doc = this.docOf(this.s); const isN = H === node, set = isN ? this.nodes : this.sel, l = H.q.line, had = set.has(l);
    if (!g.add) { this.sel = new Set(); this.nodes = new Set(); } else (isN ? this.sel : this.nodes).clear();
    const S = isN ? this.nodes : this.sel; if (g.add && had) S.delete(l); else S.add(l); if (!this.sel.size && !this.nodes.size) this.clear(); else this.changed();
  }
  boxSel(g) {
    const v = g.v, win = g.x > g.x0, X0 = Math.min(g.x, g.x0), X1 = Math.max(g.x, g.x0), Y0 = Math.min(g.y, g.y0), Y1 = Math.max(g.y, g.y0), inb = p => p[0] >= X0 && p[0] <= X1 && p[1] >= Y0 && p[1] <= Y1, C = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]], by = {}; let skip = 0;
    for (const s of this.sidesOf(v)) { const M = this.M2(v, s); if (!M) continue; for (const q of M.Q) {
      if (!q.real || q.type === 'ref' || (q.type === 'rapid' && !this.rapids)) continue; const P = this.pts(v, s, q); if (!P.length || P.every(p => Math.hypot(p[0] - P[0][0], p[1] - P[0][1]) < 1.5)) continue;   // felülről nézve a Z irányú fogás csak egy pont
      const ok = win ? P.every(inb) : P.some(inb) || P.some((p, i) => i && C.some((c, k) => cross(P[i - 1], p, c, C[(k + 1) % 4]))); if (!ok) continue; if (!editable(q)) { skip++; continue; } (by[s] = by[s] || new Set()).add(q.line);
    } }
    const s = g.add && this.s && by[this.s] ? this.s : Object.keys(by).sort((a, b) => by[b].size - by[a].size)[0];
    if (!s) { if (!g.add) this.clear(); if (skip) this.say('A keretben csak ciklus vagy más, nem szerkeszthető mozgás van.'); return this.render(); }
    const old = g.add && this.v === v && this.s === s ? this.sel : new Set(); this.take(v, s); this.nodes = new Set(); this.sel = new Set([...old, ...by[s]]); this.changed(); if (skip) this.say(`${skip} mozgás kimaradt, mert ciklusból vagy külön alprogramból jön.`);
  }

  // ----- billentyűk -----
  key(e) {
    const t = e.target, inBar = this.el && this.el.contains(t), text = !inBar && t.closest && t.closest('input, textarea, select, [contenteditable=true], dialog, [role=menu]'); if (text || document.querySelector('dialog[open]')) return;
    const k = e.key, l = k.toLowerCase(), done = () => { e.preventDefault(); e.stopPropagation(); }, has = this.sel.size || this.nodes.size;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (inBar && t.tagName === 'INPUT' && l !== 'z') return; if (l === 'z') { done(); this.undo(e.shiftKey); } else if (l === 'y') { done(); this.undo(true); } return; }
    if (k === 'Escape') { done(); if (this.drag || this.form || this.pv) { this.drag = null; this.form = null; this.val = {}; this.typed = false; this.pv = null; if (inBar) t.blur(); this.bar(); this.render(); } else if (has) this.clear(); else this.app.setMode('info'); return; }
    if (!has) return; if (k === 'Enter' && (inBar ? t.tagName === 'INPUT' : this.pv)) { done(); this.apply(); return; }
    if (!inBar && (k === 'Delete' || k === 'Backspace')) { done(); this.del(); return; }
    if (/^[xyz]$/.test(l) && !e.altKey && this.el) { const i = this.el.querySelector(`[data-k=${l}]`); if (i) { done(); if (!this.typed) { this.val = {}; this.typed = true; if (this.drag) this.drag.hot = null; this.fill(); this.preview(); } i.focus(); i.select(); } }
  }
  undo(redo) { const s = this.s || this.app.focusSide(), E = this.app.docs[s].editor; this.clear(); redo ? E.redo() : E.undo(); clearTimeout(this.app.recalcTimers[s]); this.app.recalc(s, false); }

  // ----- műveletek -----
  op() {
    const f = this.form, V = this.val, M = this.cur; if (!M) return null; const S = this.idx(this.sel), n = k => num(V[k]);
    if (f === 'rotate' || f === 'scale') { const c = {}; for (const a of M.ax) c[a] = V['c' + a] !== undefined ? n('c' + a) / this.mul(a) + this.off(a) : this.mid[a]; if (f === 'scale') return { kind: 'scale', sel: S, c, f: n('f') || 1 }; const j = this.jac(this.v, this.s, M.Q[S[0]]); return { kind: 'rotate', sel: S, c, u: j.a, v: j.b, a: n('a') * Math.PI / 180 * (j.D > 0 ? -1 : 1) }; }
    if (f === 'fillet' || f === 'chamfer') return { kind: f, corners: this.corners(), r: n('r') };
    const d = {}; for (const a of M.ax) d[a] = n(a) / this.mul(a); return this.nodes.size ? { kind: 'node', nodes: this.idx(this.nodes), d } : { kind: 'move', sel: S, d };
  }
  off(a) { const q = this.cur.Q[this.idx(this.sel)[0]]; return q ? q.off[a] : 0; }
  preview() { const o = this.op(); this.pv = null; if (!o) return; if ((o.kind === 'move' || o.kind === 'node') && !Object.values(o.d).some(x => Math.abs(x) > 1e-9)) return this.warn(''); if (o.kind === 'rotate' && !o.a || o.kind === 'scale' && o.f === 1 || /fillet|chamfer/.test(o.kind) && !o.r) return this.warn(''); const P = plan(this.cur, o); if (P.error) return this.warn(P.error); this.warn(''); this.pv = P; }
  warn(t) { const w = this.el && this.el.querySelector('.pe-warn'); if (w) w.textContent = t || ''; }
  del() { this.run({ kind: 'delete', sel: this.idx(this.sel) }, !this.sel.size && 'Törléshez vonalat jelölj ki, ne pontot.'); }
  apply() { this.run(this.op()); }
  async run(op, stop) {
    this.fresh(); if (stop) return this.say(stop); if (!op || !this.v) return; const app = this.app, s = this.s, v = this.v, d = app.docs[s], text = d.editor.getText(), res = this.res(s, v), lower = this.mill && res === d.res2;
    const r = editPath(text, res, this.mill, op, t => { const q = app.runText(s, t); return lower ? q.res2 : q.res; });
    if (r.error) { if (r.error !== 'Nincs változás.') { this.warn(r.error); this.say(r.error); } if (!this.typed && !this.form) this.val = {}; this.pv = null; this.fill(); this.render(); return; }
    const E = d.editor.view; let a = 0, b = 0; const n = r.text; while (a < text.length && text[a] === n[a]) a++; while (b < text.length - a && b < n.length - a && text[text.length - 1 - b] === n[n.length - 1 - b]) b++;
    const map = set => new Set([...set].map(l => r.map[l]).filter(l => l != null)), sel = op.kind === 'delete' || op.corners ? new Set() : map(this.sel), nodes = op.corners ? new Set() : map(this.nodes);
    E.dispatch({ changes: { from: a, to: text.length - b, insert: n.slice(a, n.length - b) }, userEvent: 'input.path' }); this.pv = null;
    clearTimeout(app.recalcTimers[s]); await app.recalc(s, false); if (!this.on) return;
    this.clear(false); if (sel.size || nodes.size) { this.v = v; this.s = s; this.sel = sel; this.nodes = nodes; this.doc = this.docOf(s); } this.changed();
    this.say({ delete: 'Törölve.', fillet: 'Lekerekítve.', chamfer: 'Letörve.', rotate: 'Elforgatva.', scale: 'Átméretezve.' }[op.kind] || 'Áthelyezve.');
  }

  // ----- kezelősáv -----
  bar() {
    let el = this.el; if (!this.on) { if (el) { el.remove(); this.el = null; this.fitBar(); } return; }
    const host = document.getElementById('simArea');
    if (!el) { el = this.el = document.createElement('div'); el.className = 'pe-bar'; el.addEventListener('input', e => { const k = e.target.dataset.k; if (k) { this.val[k] = e.target.value; this.typed = true; this.preview(); this.render(); } }); el.addEventListener('change', e => { if (e.target.dataset.o === 'rapids') this.rapids = e.target.checked; }); el.addEventListener('click', e => { const b = e.target.closest('button'); if (b) this.act(b.dataset.a); }); }
    if (el.previousElementSibling !== host) host.after(el);
    const M = this.cur, n = this.sel.size, p = this.nodes.size, f = this.form, B = (a, t, c = '') => `<button type="button" data-a="${a}" class="${c}">${t}</button>`, I = (k, t, u = '') => `<label>${t}<input data-k="${k}" type="text" inputmode="decimal" autocomplete="off" size="6">${u}</label>`, dia = !this.mill, ax = M ? M.ax : [];
    let h;
    const MU = this.coarse ? B('multi', 'Több', this.multi ? 'pri' : '') : '';
    if (!n && !p) h = this.coarse ? `<span class="pe-t">${this.multi ? 'Koppints sorban a vonalakra' : 'Koppints egy vonalra vagy sarokra'}</span>${MU}` : `<span class="pe-t">Kattints vonalra, sarokra, vagy húzz keretet (jobbra: ami benne van, balra: amit érint)</span><label class="pe-ck"><input type="checkbox" data-o="rapids" ${this.rapids ? 'checked' : ''}> gyorsjárat is</label>`;
    else if (f === 'rotate' || f === 'scale') h = `${f === 'rotate' ? I('a', 'Szög', '°') : I('f', 'Szorzó')}<span class="pe-t">Középpont</span>${ax.map(a => I('c' + a, a.toUpperCase())).join('')}${B('ok', f === 'rotate' ? 'Forgatás' : 'Méretezés', 'pri')}${B('back', 'Mégse')}`;
    else if (f) h = `${I('r', f === 'fillet' ? 'Rádiusz' : 'Letörés', ' mm')}${B('ok', f === 'fillet' ? 'Lekerekítés' : 'Letörés', 'pri')}${B('back', 'Mégse')}`;
    else { const c = this.corners().length; h = `<span class="pe-t">${p ? (p > 1 ? `${p} pont` : `Pont, ${[...this.nodes][0] + 1}. sor vége`) : n > 1 ? `${n} sor` : `${[...this.sel][0] + 1}. sor`}</span>${ax.map(a => I(a, a.toUpperCase() + (a === 'x' && dia ? ' (Ø)' : ''))).join('')}${B('ok', 'Eltolás', 'pri')}${c ? B('fillet', 'Lekerekítés') + B('chamfer', 'Letörés') : ''}${n ? B('rotate', 'Forgatás') + B('scale', 'Méretezés') + B('del', 'Törlés') : ''}`; }
    el.innerHTML = `<div class="pe-r">${h}${(n || p) && !f ? MU : ''}<span class="pe-gap"></span>${B('undo', 'Visszavonás')}${B('end', 'Kész')}</div><div class="pe-warn" role="status"></div>`; this.fill(); this.fitBar();
  }
  // a sáv a rajz alatt foglal helyet, nem takarja a pályát
  fitBar() { const h = this.el ? this.el.offsetHeight : 0; if (h === this.barH) return; this.barH = h; (this.app.visibleViews ? this.app.visibleViews() : this.app.allViews()).forEach(v => v.resize()); }
  fill() { if (this.el) this.el.querySelectorAll('input[data-k]').forEach(i => { const v = this.val[i.dataset.k] ?? ''; if (i !== document.activeElement || i.value !== v) i.value = v; }); }
  act(a) {
    if (a === 'multi') { this.multi = !this.multi; return this.bar(); }
    if (a === 'ok') return this.apply(); if (a === 'del') return this.del(); if (a === 'undo') return this.undo(); if (a === 'end') return this.app.setMode('info');
    if (a === 'back') { this.form = null; this.val = {}; this.typed = false; this.pv = null; this.bar(); return this.render(); }
    this.form = a; this.val = {}; this.typed = true; this.pv = null;
    if (a === 'rotate' || a === 'scale') { const M = this.cur, S = this.idx(this.sel), P = S.flatMap(i => [M.Q[i].p0, M.Q[i].p1]).filter(Boolean); this.mid = {}; for (const x of M.ax) { const L = P.map(p => p[x]); this.mid[x] = (Math.min(...L) + Math.max(...L)) / 2; this.val['c' + x] = sh((this.mid[x] - this.off(x)) * this.mul(x)); } }
    this.bar(); this.render(); const i = this.el.querySelector('input[data-k]'); if (i) i.focus();
  }

  // ----- rajz a nézet fölé -----
  draw(v) {
    if (!this.on) return; this.fresh(); const c = v.ctx, C = this.app.theme.colors, g = this.drag, dpr = v.dpr || 1; c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = c.lineCap = 'round'; c.setLineDash([]);
    const path = P => { P.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); }, box = (p, r, f) => { c.fillStyle = f; c.strokeStyle = '#000'; c.lineWidth = 1; c.beginPath(); c.rect(p[0] - r, p[1] - r, 2 * r, 2 * r); c.fill(); c.stroke(); };
    if (this.v === v && this.cur) {
      const M = this.cur, S = this.idx(this.sel), N = this.idx(this.nodes); c.strokeStyle = C.measure; c.globalAlpha = this.pv ? .35 : .85; c.lineWidth = 4; c.beginPath(); for (const i of S) if (M.Q[i].real) path(this.pts(v, this.s, M.Q[i])); c.stroke(); c.globalAlpha = 1;
      if (this.pv) { c.strokeStyle = '#fff'; c.lineWidth = 4; for (let k = 0; k < 2; k++) { c.beginPath(); for (const q of this.pv.changed) path(this.shape(v, q)); c.stroke(); c.strokeStyle = '#0a84ff'; c.lineWidth = 2; } }
      else if (S.length < 400) for (const i of S) if (M.Q[i].real) { const P = this.pts(v, this.s, M.Q[i]); box(P[P.length - 1], 3.5, '#0a84ff'); if (S.length < 60) box(P[0], 3.5, '#0a84ff'); }
      for (const i of N) box(this.scr(v, this.s, M.Q[i].p1, M.Q[i]), 5, '#ff3b30');
      if (g && g.hot) { c.strokeStyle = '#30d158'; c.lineWidth = 2; c.beginPath(); c.arc(g.hot[0], g.hot[1], 8, 0, 7); c.stroke(); }
    }
    if (g && g.kind === 'box' && g.v === v) { const win = g.x > g.x0; c.fillStyle = c.strokeStyle = win ? '#0a84ff' : '#30d158'; c.lineWidth = 1.2; c.globalAlpha = .16; c.fillRect(g.x0, g.y0, g.x - g.x0, g.y - g.y0); c.globalAlpha = 1; if (!win) c.setLineDash([6, 4]); c.strokeRect(g.x0, g.y0, g.x - g.x0, g.y - g.y0); }
    c.restore();
  }
  shape(v, q) {
    const base = this.cur.Q[q.i], at = p => this.scr(v, this.s, p, base); if (!q.arc) return [at(q.start), at(q.end)]; const A = q.arc, n = Math.max(6, Math.ceil(Math.abs(A.sweep) / .12)), a0 = Math.atan2(q.start[A.v] - A.cv, q.start[A.u] - A.cu), P = [];
    for (let i = 0; i <= n; i++) { const t = i / n, p = { ...q.start }; for (const k of this.cur.ax) p[k] += (q.end[k] - q.start[k]) * t; p[A.u] = A.cu + A.rad * Math.cos(a0 + A.sweep * t); p[A.v] = A.cv + A.rad * Math.sin(a0 + A.sweep * t); P.push(at(p)); } return P;
  }
}
