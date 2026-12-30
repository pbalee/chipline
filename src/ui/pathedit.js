// Szerszámpálya-szerkesztő a rajzon: kijelölés kattintással vagy kerettel (balról jobbra: ami teljesen benne van, jobbról balra: amit érint),
// húzás, számmal megadott eltolás, forgatás, méretezés, törlés, letörés, lekerekítés, offset (párhuzamos kontúr). A program sorait a cnc/pathedit.js írja át.
// A vászon eseményeit a vászon előtt kapja el, így a nézetek nagyítása, forgatása változatlan (görgő, jobb és középső gomb, két ujj).
import { model, plan, editPath, editable, contourAt, rangeOf, outSide } from '../cnc/pathedit.js';

const num = s => { const v = parseFloat(String(s).replace(',', '.').replace(/\s/g, '')); return Number.isFinite(v) ? v : 0; }, sh = v => String(+(Math.round(v * 1000) / 1000).toFixed(3));
const segD = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, u = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0; return Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy); };
const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) <= 0 && o(c, d, a) * o(c, d, b) <= 0; };

export class PathEdit {
  constructor(app) {
    this.app = app; this.picking = true; this.auto = false; this.coarse = matchMedia('(pointer: coarse)').matches; this.clear(false); this.rapids = false; this.ofs = { keep: false, n: 1, before: true, d: '' };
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
    this.clear(false); this.drag = null; if (this.on) { if (this.app.playing && this.app.togglePlay) this.app.togglePlay(); if (this.app.settings.view.hidePath) this.app.settings.view.hidePath = false; this.app.cof.cancelPick(); }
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
  clear(bar = true) { this.v = null; this.s = null; this.sel = new Set(); this.nodes = new Set(); this.form = null; this.val = {}; this.typed = false; this.doc = null; this.pv = null; this.pvs = null; this.pick = null; this.picking = true; this.auto = false; if (bar) { this.bar(); this.render(); } }
  get has() { return this.sel.size + this.nodes.size > 0; }
  // Kijelölés kapcsoló: bekapcsolva a kattintás hozzávesz vagy elvesz, kikapcsolva a kijelölés rögzítve van. auto: művelet közben a program rögzíti, utána visszaengedi
  setPick(on, auto = false) { if (this.picking === on) return; this.picking = on; this.auto = auto && !on; this.showPick(); }
  showPick() { for (const b of [document.getElementById('btnPick'), this.el && this.el.querySelector('[data-a=select]')]) if (b) { b.classList.toggle(b.id ? 'on' : 'pri', this.picking); b.setAttribute('aria-pressed', String(this.picking)); } }
  togglePick() { const on = !this.picking; if (on && this.form) this.act('back'); this.setPick(on); this.bar(); this.say(on ? 'Kijelölés bekapcsolva: koppintásra hozzávesz vagy elvesz.' : this.has ? 'A kijelölés rögzítve.' : 'Kijelölés kikapcsolva.'); }
  render() { this.app.allViews().forEach(v => v.w && v.render()); }
  take(v, side) { if (this.v !== v || this.s !== side) { this.clear(false); this.v = v; this.s = side; } this.doc = this.docOf(side); }
  changed() { if (this.auto) this.setPick(true); this.form = null; this.pvs = null; this.pick = null; this.val = {}; this.typed = false; this.pv = null; const one = this.sel.size === 1 ? [...this.sel][0] : this.nodes.size === 1 && !this.sel.size ? [...this.nodes][0] : null; if (this.s) { this.app.docs[this.s].editor.setPickLine(one, one != null); this.app.lastEdSide = this.s; } this.bar(); this.render(); }

  // ----- találat -----
  hit(v, x, y, tol, touch) {
    let best = null, node = null; const own = this.has && this.v === v, nt = touch ? 14 : tol * .8;   // ujjal a vonal a fontosabb, a sarok csak közelről
    for (const s of this.sidesOf(v)) {
      if (own && s !== this.s) continue;
      const M = this.M2(v, s); if (!M) continue;
      for (const q of M.Q) {
        if (!q.real || q.type === 'ref') continue; const P = this.pts(v, s, q); if (!P.length) continue;
        let d = Infinity; for (let i = 1; i < P.length; i++) d = Math.min(d, segD([x, y], P[i - 1], P[i])); if (d < tol) { const w = d + (q.type === 'rapid' ? 3 : 0) + (q.rw ? 0 : 3) - (this.sel.has(q.line) && this.s === s ? 1.5 : 0); if (!best || w < best.w) best = { w, s, q }; }
        if (q.rw && !q.full) { const e = P[P.length - 1], dn = Math.hypot(e[0] - x, e[1] - y), w = dn + (this.corner(M, q.i) ? 0 : 2); if (dn < (own && this.nodes.size ? tol : nt) && (!node || w < node.w)) node = { w, s, q, at: e }; }
      }
    }
    if (own) { if (this.sel.size) node = null; else if (this.nodes.size && !(best && !node)) best = null; }   // ha már van kijelölés, ugyanabból a fajtából bővül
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
    const touch = e.pointerType === 'touch', h = this.hit(v, x, y, touch ? 30 : 8, touch); this.drag = { v, id: e.pointerId, x0: x, y0: y, x, y, h, add: e.ctrlKey || e.metaKey || e.shiftKey, touch, type: e.pointerType, kind: null };
  }
  // innentől a nézet kezeli ezt az ujjat
  handOver(v, g) { this.drag = null; v.pointers.set(g.id, { x: g.x, y: g.y, sx: g.x0, sy: g.y0, moved: true, type: g.type, btn: 0 }); this.render(); }
  move(v, e) {
    const g = this.drag; if (!g || g.id !== e.pointerId) return; e.stopPropagation(); [g.x, g.y] = this.xy(v, e);
    if (!g.kind) {
      if (Math.hypot(g.x - g.x0, g.y - g.y0) < (g.touch ? 10 : 5)) return; if (this.form === 'offset' || this.pick) { if (g.touch) return this.handOver(v, g); g.kind = 'none'; return; }
      const { best, node } = g.h, H = node && !(best && this.sel.has(best.q.line) && this.sel.size > 1 && this.s === best.s) ? node : best;
      const mine = H && this.v === v && this.s === H.s && (H === node ? this.nodes : this.sel).has(H.q.line); if (g.touch ? this.picking || !mine : !this.picking && !mine) return this.handOver(v, g);   // ujjal (és rögzített kijelölésnél) húzva a rajz mozog; csak a rögzített kijelölés húzható
      if (this.has && !mine) g.add = true;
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
    const g = this.drag; if (!g || g.id !== e.pointerId) return; e.stopPropagation(); this.drag = null; if (g.touch) this._up = performance.now(); if (cancel) { this.val = {}; this.pv = null; this.fill(); return this.render(); }
    if (g.kind === 'move') { if (!this.typed) this.apply(); return; }
    if (g.kind === 'none') return; if (g.kind === 'box') return this.boxSel(g);
    const { best, node } = g.h; if (this.form === 'offset') return this.pickSide(v, g);
    const t = performance.now(), L = best && best.q.rw && best.q.type !== 'rapid' ? best : null, twice = L && this._tap && this._tap.l === L.q.line && this._tap.v === v && t - this._tap.t < 450; this._tap = L ? { l: L.q.line, v, t } : null;
    const pk = !!this.pick; if (twice && (this.picking || pk)) { const old = !pk && this.v === v && this.s === L.s ? [...this.sel] : []; this.take(v, L.s); return this.setSel(contourAt(this.cur, L.q.i), pk, old); }
    if (this.pick) return this.pickEl(v, L);
    if (!this.picking) return this.say(this.coarse ? 'A kijelölés rögzítve.' : 'A kijelölés rögzítve van. Módosítani a Kijelölés gombbal vagy a K billentyűvel tudod.');
    if (this.has && this.v !== v) return this.say('A kijelölés a másik rajzon van. Előbb szüntesd meg.');
    const H = node || best;
    if (!H) return;   // a mellényomás nem veszi el az eddigi kijelölést
    if (this.nodes.size && H !== node) return this.say('Most pontok vannak kijelölve. Vonalhoz előbb szüntesd meg a kijelölést.');
    if (!H.q.rw) { this.say(`${H.q.line + 1}. sor: ${H.q.why || 'nem szerkeszthető'}, a kódban tudod módosítani.`); return; }
    if (this.v !== v || this.s !== H.s) this.take(v, H.s); this.doc = this.docOf(this.s); const isN = H === node, set = isN ? this.nodes : this.sel, l = H.q.line, had = set.has(l);
    const S = isN ? this.nodes : this.sel; if (had) S.delete(l); else S.add(l); if (!this.sel.size && !this.nodes.size) this.clear(); else this.changed();
  }
  // ----- offset -----
  setSel(I, form, old = []) { const M = this.cur; if (!I.length) return; this.nodes = new Set(); this.sel = new Set([...old, ...I.map(i => M.Q[i].line)]); this.changed(); if (form) this.act('offset'); else this.say(`${this.sel.size} sor kijelölve, az egész összefüggő kontúr.`); }
  pickEl(v, L) {   // a szakasz első, majd utolsó eleme
    if (!L) return this.say('Előtolásos vonalra vagy ívre kattints.'); const p = this.pick;
    if (p.i == null || this.v !== v || this.s !== L.s) { this.take(v, L.s); this.sel = new Set([L.q.line]); this.nodes = new Set(); this.pick = { i: L.q.i }; this.bar(); return this.render(); }
    this.setSel(rangeOf(this.cur, p.i, L.q.i), true);
  }
  pickSide(v, g) {   // a rajzon arra kattintva, amerre menjen
    if (!this.pvs || v !== this.v) return this.say('Írd be a távolságot, aztán kattints arra az oldalra, amerre menjen.'); let b = null;
    for (const s of [1, -1]) { const P = this.pvs[s]; if (!P || P.error) continue; for (const q of P.changed) { const L = this.shape(v, q); for (let i = 1; i < L.length; i++) { const d = segD([g.x, g.y], L[i - 1], L[i]); if (!b || d < b.d) b = { d, s }; } } }
    if (b && b.d < 60) this.offset(b.s); else this.say('Kattints közelebb ahhoz a vonalhoz, amelyik kell.');
  }
  oop(s, d = num(this.val.d)) { const o = this.ofs; return { kind: 'offset', sel: this.idx(this.sel), d: Math.abs(d) * s, keep: o.keep, n: o.n, before: o.before }; }
  offset(s) { if (!(Math.abs(num(this.val.d)) > 0)) return this.warn('Írd be a távolságot.'); this.ofs.d = this.val.d; this.run(this.oop(s)); }
  names() { const S = this.side0 || { side: 0 }, o = S.side || -1, [out, inn] = S.closed ? ['Nagyobb', 'Kisebb'] : this.mill ? ['Jobb oldal', 'Bal oldal'] : ['Anyagtól el', 'Anyag felé']; return { [o]: out, [-o]: inn, o }; }
  boxSel(g) {
    const v = g.v, win = g.x > g.x0, X0 = Math.min(g.x, g.x0), X1 = Math.max(g.x, g.x0), Y0 = Math.min(g.y, g.y0), Y1 = Math.max(g.y, g.y0), inb = p => p[0] >= X0 && p[0] <= X1 && p[1] >= Y0 && p[1] <= Y1, C = [[X0, Y0], [X1, Y0], [X1, Y1], [X0, Y1]], by = {}; let skip = 0;
    for (const s of this.sidesOf(v)) { const M = this.M2(v, s); if (!M) continue; for (const q of M.Q) {
      if (!q.real || q.type === 'ref' || (q.type === 'rapid' && !this.rapids)) continue; const P = this.pts(v, s, q); if (!P.length || P.every(p => Math.hypot(p[0] - P[0][0], p[1] - P[0][1]) < 1.5)) continue;   // felülről nézve a Z irányú fogás csak egy pont
      const ok = win ? P.every(inb) : P.some(inb) || P.some((p, i) => i && C.some((c, k) => cross(P[i - 1], p, c, C[(k + 1) % 4]))); if (!ok) continue; if (!editable(q)) { skip++; continue; } (by[s] = by[s] || new Set()).add(q.line);
    } }
    const s = this.has && this.v === v ? by[this.s] ? this.s : null : Object.keys(by).sort((a, b) => by[b].size - by[a].size)[0];
    if (!s) { if (skip) this.say('A keretben csak ciklus vagy más, nem szerkeszthető mozgás van.'); return this.render(); }
    const old = this.v === v && this.s === s ? this.sel : new Set(); this.take(v, s); this.nodes = new Set(); this.sel = new Set([...old, ...by[s]]); this.changed(); if (skip) this.say(`${skip} mozgás kimaradt, mert ciklusból vagy külön alprogramból jön.`);
  }

  // ----- billentyűk -----
  key(e) {
    const t = e.target, inBar = this.el && this.el.contains(t), text = !inBar && t.closest && t.closest('input, textarea, select, [contenteditable=true], dialog, [role=menu]'); if (text || document.querySelector('dialog[open]')) return;
    const k = e.key, l = k.toLowerCase(), done = () => { e.preventDefault(); e.stopPropagation(); }, has = this.sel.size || this.nodes.size;
    if ((e.ctrlKey || e.metaKey) && !e.altKey) { if (inBar && t.tagName === 'INPUT' && l !== 'z') return; if (l === 'z') { done(); this.undo(e.shiftKey); } else if (l === 'y') { done(); this.undo(true); } return; }
    if (k === 'Escape') { done(); if (this.drag || this.form || this.pv || this.pick) { this.drag = null; this.form = null; this.pvs = null; this.pick = null; this.val = {}; this.typed = false; this.pv = null; if (this.auto) this.setPick(true); if (inBar) t.blur(); this.bar(); this.render(); } else if (has) this.clear(); else this.app.setMode('info'); return; }
    if (!inBar && l === 'k' && !e.altKey) { done(); return this.togglePick(); }
    if (!has && !inBar && l === 'o' && !e.altKey) { done(); return this.act('offset'); }
    if (!has) return; if (this.form === 'offset' && k === 'Enter') { done(); const N = this.names(); return this.offset(/^\s*[-−]/.test(String(this.val.d)) ? -N.o : N.o); }   // az előjel adja az irányt
    if (!inBar && l === 'o' && !e.altKey) { done(); return this.act('offset'); } if (k === 'Enter' && (inBar ? t.tagName === 'INPUT' : this.pv)) { done(); this.apply(); return; }
    if (this.form === 'offset') return; if (!inBar && (k === 'Delete' || k === 'Backspace')) { done(); this.del(); return; }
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
  preview() {
    if (this.form === 'offset') {
      this.pv = null; this.pvs = null; const d = Math.abs(num(this.val.d)); let msg = this.side0 && this.side0.cc ? 'G41 / G42 van a kontúron: a vezérlő is eltol, a kettő összeadódik.' : ''; if (d) { this.pvs = {}; const N = this.names(); for (const s of [1, -1]) { const P = this.pvs[s] = plan(this.cur, this.oop(s)); if (P.error) msg = `${N[s]}: ${P.error}`; } if (this.pvs[1].error && this.pvs[1].error === this.pvs[-1].error) msg = this.pvs[1].error; }
      this.el.querySelectorAll('[data-a^=side]').forEach(b => { const P = this.pvs && this.pvs[+b.dataset.a.slice(4)]; b.disabled = !P || !!P.error; }); return this.warn(msg);
    }
    const o = this.op(); this.pv = null; if (!o) return; if ((o.kind === 'move' || o.kind === 'node') && !Object.values(o.d).some(x => Math.abs(x) > 1e-9)) return this.warn(''); if (o.kind === 'rotate' && !o.a || o.kind === 'scale' && o.f === 1 || /fillet|chamfer/.test(o.kind) && !o.r) return this.warn(''); const P = plan(this.cur, o); if (P.error) return this.warn(P.error); this.warn(''); this.pv = P; }
  warn(t) { const w = this.el && this.el.querySelector('.pe-warn'); if (w) w.textContent = t || ''; }
  del() { this.run({ kind: 'delete', sel: this.idx(this.sel) }, !this.sel.size && 'Törléshez vonalat jelölj ki, ne pontot.'); }
  apply() { if (this.form !== 'offset') this.run(this.op()); }
  async run(op, stop) {
    this.fresh(); if (stop) return this.say(stop); if (!op || !this.v) return; const app = this.app, s = this.s, v = this.v, d = app.docs[s], text = d.editor.getText(), res = this.res(s, v), lower = this.mill && res === d.res2;
    const r = editPath(text, res, this.mill, op, t => { const q = app.runText(s, t); return lower ? q.res2 : q.res; });
    if (r.error) { if (r.error !== 'Nincs változás.') { this.warn(r.error); this.say(r.error); } if (!this.typed && !this.form) this.val = {}; this.pv = null; this.fill(); this.render(); return; }
    const E = d.editor.view; let a = 0, b = 0; const n = r.text; while (a < text.length && text[a] === n[a]) a++; while (b < text.length - a && b < n.length - a && text[text.length - 1 - b] === n[n.length - 1 - b]) b++;
    const gone = op.kind === 'offset' ? r.map.filter(l => l == null).length : 0, map = set => new Set([...set].map(l => r.map[l]).filter(l => l != null)), sel = op.kind === 'delete' || op.corners ? new Set() : map(this.sel), nodes = op.corners ? new Set() : map(this.nodes);
    E.dispatch({ changes: { from: a, to: text.length - b, insert: n.slice(a, n.length - b) }, userEvent: 'input.path' }); this.pv = null;
    clearTimeout(app.recalcTimers[s]); await app.recalc(s, false); if (!this.on) return;
    const lock = !this.picking && !this.auto; this.clear(false); if (sel.size || nodes.size) { this.picking = !lock; this.v = v; this.s = s; this.sel = sel; this.nodes = nodes; this.doc = this.docOf(s); } this.changed();
    if (op.kind === 'offset') return this.say(`${op.keep ? `${op.n > 1 ? op.n + ' offsetelt fogás' : 'Az offsetelt kontúr'} bekerült ${op.before ? 'az eredeti elé' : 'az eredeti után'}.` : 'Offset kész.'}${gone ? ` ${gone} rövid elem kimaradt, mert már nem fért el.` : ''} Ctrl+Z visszavonja.`);
    this.say({ delete: 'Törölve.', fillet: 'Lekerekítve.', chamfer: 'Letörve.', rotate: 'Elforgatva.', scale: 'Átméretezve.' }[op.kind] || 'Áthelyezve.');
  }

  // ----- kezelősáv -----
  bar() {
    const O = this.on && (this.form === 'offset' || !!this.pick), BC = document.body.classList, was = BC.contains('pe-on'), A = this.app; BC.toggle('pe-ofs', O); BC.toggle('pe-on', !!this.on);
    if (was !== !!this.on) { if (A.shell) { if (A.shell.phone) A.shell.layout(); } else if (innerWidth <= 700) A.applyLayout(); }   // álló telefonon szerkesztés közben a rajzé az egész hely
    let el = this.el; if (!this.on) { if (el) { el.remove(); this.el = null; this.fitBar(); } return; }
    const host = document.getElementById('simArea');
    if (!el) { el = this.el = document.createElement('div'); el.className = 'pe-bar'; el.addEventListener('input', e => { const k = e.target.dataset.k; if (k === 'n') { this.val.n = e.target.value; this.ofs.n = Math.max(1, Math.min(50, Math.round(num(this.val.n)) || 1)); this.preview(); this.render(); } else if (k) { this.val[k] = e.target.value; this.typed = true; if (this.picking) this.setPick(false, true); this.preview(); this.render(); } }); el.addEventListener('change', e => { const o = e.target.dataset.o; if (o === 'rapids') this.rapids = e.target.checked; if (o === 'keep') { this.ofs.keep = e.target.checked; this.bar(); this.preview(); this.render(); } if (o === 'before') { this.ofs.before = e.target.value === '1'; this.preview(); this.render(); } }); el.addEventListener('click', e => { const b = e.target.closest('button'); if (b && !(performance.now() - (this._up || -999) < 350)) this.act(b.dataset.a); });   // koppintás után az átrendezett sávra ne essen utókattintás
      }
    if (el.previousElementSibling !== host) host.after(el);
    const M = this.cur, n = this.sel.size, p = this.nodes.size, f = this.form, B = (a, t, c = '') => `<button type="button" data-a="${a}" class="${c}">${t}</button>`, I = (k, t, u = '') => `<label>${t}<input data-k="${k}" type="text" inputmode="decimal" autocomplete="off" size="6">${u}</label>`, dia = !this.mill, ax = M ? M.ax : [];
    let h;
    const top = this.tools(), MU = top ? '' : B('select', 'Kijelölés', this.picking ? 'pri' : ''), OF = top ? '' : B('offset', 'Offset');
    if (this.pick) h = `<span class="pe-t">${this.pick.i == null ? `${this.coarse ? 'Koppints' : 'Kattints'} a kontúr <b>első</b> elemére. Dupla ${this.coarse ? 'koppintás' : 'kattintás'}: az egész kontúr.` : 'Most az <b>utolsó</b> elemére. Ugyanarra: csak ez az egy.'}</span>${B('back', 'Mégse')}`;
    else if (f === 'offset') { const N = this.names(), o = this.ofs, all = this.more(), O = (v, t, on) => `<option value="${v}" ${on ? 'selected' : ''}>${t}</option>`; h = `${I('d', this.coarse ? '' : 'Offset', ' mm')}${[-N.o, N.o].map(s => `<button type="button" data-a="side${s}" class="pri pe-pm pe-s${s === N.o ? 'o' : 'i'}" title="${N[s]}" aria-label="${N[s]}">${s === N.o ? '+' : '−'}</button>`).join('')}<label class="pe-ck" title="Az eredeti kontúr is megmarad, az új külön fogás lesz"><input type="checkbox" data-o="keep" ${o.keep ? 'checked' : ''}> Másolat</label>${o.keep ? `${I('n', '', ' db')}<select data-o="before" aria-label="Hova kerüljön">${O(1, 'elé', o.before)}${O(0, 'után', !o.before)}</select>` : ''}${all ? B('all', 'Egész kontúr') : ''}${B('back', 'Mégse')}${dia && !this.coarse ? '<span class="pe-t">átmérőben a duplája</span>' : ''}`; }
    else if (!n && !p) h = this.coarse ? `${MU}<span class="pe-t">${this.picking ? 'Koppints sorban a vonalakra, vagy sarkokra' : 'Kapcsold be a kijelölést'}</span>${OF}` : `${MU}<span class="pe-t">Kattints vonalra, sarokra, vagy húzz keretet (jobbra: ami benne van, balra: amit érint)</span><label class="pe-ck"><input type="checkbox" data-o="rapids" ${this.rapids ? 'checked' : ''}> gyorsjárat is</label>${OF}`;
    else if (f === 'rotate' || f === 'scale') h = `${f === 'rotate' ? I('a', 'Szög', '°') : I('f', 'Szorzó')}<span class="pe-t">Középpont</span>${ax.map(a => I('c' + a, a.toUpperCase())).join('')}${B('ok', f === 'rotate' ? 'Forgatás' : 'Méretezés', 'pri')}${B('back', 'Mégse')}`;
    else if (f) h = `${I('r', f === 'fillet' ? 'Rádiusz' : 'Letörés', ' mm')}${B('ok', f === 'fillet' ? 'Lekerekítés' : 'Letörés', 'pri')}${B('back', 'Mégse')}`;
    else { const c = this.corners().length; h = `${MU}<button type="button" data-a="none" title="A kijelölés megszüntetése (Esc)" aria-label="A kijelölés megszüntetése">${p ? (p > 1 ? `${p} pont` : `${[...this.nodes][0] + 1}. sor vége`) : n > 1 ? `${n} sor` : `${[...this.sel][0] + 1}. sor`} ✕</button>${ax.map(a => I(a, a.toUpperCase() + (a === 'x' && dia ? ' (Ø)' : ''))).join('')}${B('ok', 'Eltolás', 'pri')}${top ? '' : c ? B('fillet', 'Lekerekítés') + B('chamfer', 'Letörés') : ''}${n && !top ? OF + B('rotate', 'Forgatás') + B('scale', 'Méretezés') + B('del', 'Törlés') : ''}`; }
    el.innerHTML = `<div class="pe-r">${h}${this.coarse && f === 'offset' ? '' : `<span class="pe-gap"></span>${top ? '' : B('undo', 'Visszavonás')}${B('end', 'Kész')}`}</div><div class="pe-warn" role="status"></div>`; this.showPick(); this.fill(); this.fitBar();
  }
  // fix ikonsor a rajz fölött (ha a felületen van helye): mindig ugyanott vannak, és csak az nyomható, aminek van értelme
  tools() {
    const T = document.getElementById('peTools'); if (!T) return false; const n = this.sel.size, p = this.nodes.size, c = (n || p) && this.cur ? this.corners().length : 0, f = this.pick ? 'offset' : this.form || (n || p ? 'move' : '');
    if (!T.firstChild) { T.innerHTML = [['move', 'move', 'Eltolás'], ['offset', 'ofs', 'Offset: nagyobb vagy kisebb kontúr (O)'], ['rotate', 'turn', 'Forgatás'], ['scale', 'scl', 'Méretezés'], ['fillet', 'fil', 'Lekerekítés'], ['chamfer', 'cha', 'Letörés'], ['del', 'bin', 'Törlés (Delete)']].map(([a, i, t]) => `<button type="button" class="btn" data-a="${a}" title="${t}" aria-label="${t}"><svg class="ic"><use href="#i-pe-${i}"/></svg></button>`).join(''); T.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const a = b.dataset.a; if (this.pick && a !== 'offset') this.pick = null; if (a === 'move') { if (this.form) this.act('back'); const i = this.el && this.el.querySelector('input[data-k]'); if (i && !this.coarse) i.focus(); return; } if (this.form === a || a === 'offset' && this.pick) return this.act('back'); this.act(a); }); }
    T.querySelectorAll('button').forEach(b => { const a = b.dataset.a; b.disabled = !(a === 'offset' || a === 'move' ? a === 'offset' || n || p : a === 'fillet' || a === 'chamfer' ? c : n); b.classList.toggle('on', a === f); b.setAttribute('aria-pressed', String(a === f)); }); return true;
  }
  more() { const M = this.cur, I = this.idx(this.sel); return M && I.length && contourAt(M, I[0]).some(i => !this.sel.has(M.Q[i].line)); }
  // a sáv a rajz alatt foglal helyet, nem takarja a pályát
  fitBar() { const h = (this.el ? this.el.offsetHeight : 0) + (document.body.classList.contains('pe-ofs') ? .5 : 0); if (h === this.barH) return; this.barH = h; (this.app.visibleViews ? this.app.visibleViews() : this.app.allViews()).forEach(v => v.resize()); }
  fill() { if (this.el) this.el.querySelectorAll('input[data-k]').forEach(i => { const v = this.val[i.dataset.k] ?? ''; if (i !== document.activeElement || i.value !== v) i.value = v; }); }
  act(a) {
    if (a === 'select') return this.togglePick(); if (a === 'none') return this.clear();
    if (a === 'ok') return this.apply(); if (a === 'del') return this.del(); if (a === 'undo') return this.undo(); if (a === 'end') return this.app.setMode('info');
    if (/^side/.test(a)) return this.offset(+a.slice(4)); if (a === 'all') return this.setSel(contourAt(this.cur, this.idx(this.sel)[0]), true);
    if (a === 'offset' && !this.sel.size) { this.nodes = new Set(); this.form = null; this.pick = { i: null }; this.bar(); return this.render(); }
    if (a === 'offset') { this.setPick(false, true); this.pick = null; this.pv = null; this.pvs = null; this.side0 = outSide(this.cur, new Set(this.idx(this.sel))); this.form = 'offset'; this.typed = true; this.val = { d: this.ofs.d, n: String(this.ofs.n) }; this.bar(); this.preview(); this.render(); const i = this.el.querySelector('[data-k=d]'); if (i && !this.coarse) { i.focus(); i.select(); } return; }
    if (a === 'back') { if (this.pick) return this.clear(); if (this.auto) this.setPick(true); this.pvs = null; this.form = null; this.val = {}; this.typed = false; this.pv = null; this.bar(); return this.render(); }
    this.setPick(false, true); this.form = a; this.val = {}; this.typed = true; this.pv = null;
    if (a === 'rotate' || a === 'scale') { const M = this.cur, S = this.idx(this.sel), P = S.flatMap(i => [M.Q[i].p0, M.Q[i].p1]).filter(Boolean); this.mid = {}; for (const x of M.ax) { const L = P.map(p => p[x]); this.mid[x] = (Math.min(...L) + Math.max(...L)) / 2; this.val['c' + x] = sh((this.mid[x] - this.off(x)) * this.mul(x)); } }
    this.bar(); this.render(); const i = this.el.querySelector('input[data-k]'); if (i) i.focus();
  }

  // ----- rajz a nézet fölé -----
  draw(v) {
    if (!this.on) return; this.fresh(); const c = v.ctx, C = this.app.theme.colors, g = this.drag, dpr = v.dpr || 1; c.save(); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.lineJoin = c.lineCap = 'round'; c.setLineDash([]);
    const path = P => { P.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]))); }, box = (p, r, f) => { c.fillStyle = f; c.strokeStyle = '#000'; c.lineWidth = 1; c.beginPath(); c.rect(p[0] - r, p[1] - r, 2 * r, 2 * r); c.fill(); c.stroke(); };
    if (this.v === v && this.cur) {
      const M = this.cur, S = this.idx(this.sel), N = this.idx(this.nodes); c.strokeStyle = C.measure; c.globalAlpha = this.pv || this.pvs ? .35 : .85; c.lineWidth = 4; c.beginPath(); for (const i of S) if (M.Q[i].real) path(this.pts(v, this.s, M.Q[i])); c.stroke(); c.globalAlpha = 1;
      if (this.pvs) this.drawSides(v, c, path); else if (this.pv) { c.strokeStyle = '#fff'; c.lineWidth = 4; for (let k = 0; k < 2; k++) { c.beginPath(); for (const q of this.pv.changed) path(this.shape(v, q)); c.stroke(); c.strokeStyle = '#0a84ff'; c.lineWidth = 2; } }
      else if (S.length < 400) for (const i of S) if (M.Q[i].real) { const P = this.pts(v, this.s, M.Q[i]); box(P[P.length - 1], 3.5, '#0a84ff'); if (S.length < 60) box(P[0], 3.5, '#0a84ff'); }
      for (const i of N) box(this.scr(v, this.s, M.Q[i].p1, M.Q[i]), 5, '#ff3b30');
      if (g && g.hot) { c.strokeStyle = '#30d158'; c.lineWidth = 2; c.beginPath(); c.arc(g.hot[0], g.hot[1], 8, 0, 7); c.stroke(); }
    }
    if (g && g.kind === 'box' && g.v === v) { const win = g.x > g.x0; c.fillStyle = c.strokeStyle = win ? '#0a84ff' : '#30d158'; c.lineWidth = 1.2; c.globalAlpha = .16; c.fillRect(g.x0, g.y0, g.x - g.x0, g.y - g.y0); c.globalAlpha = 1; if (!win) c.setLineDash([6, 4]); c.strokeRect(g.x0, g.y0, g.x - g.x0, g.y - g.y0); }
    c.restore();
  }
  // offset: mindkét irány, színnel és felirattal
  drawSides(v, c, path) {
    const N = this.names(), lab = [];
    for (const s of [N.o, -N.o]) {
      const P = this.pvs[s]; if (!P || P.error) continue; const col = s === N.o ? '#30a14e' : '#0a84ff', L = P.changed.filter(q => q.type !== 'rapid').map(q => this.shape(v, q)); if (!L.length) continue;
      c.lineWidth = 4.5; c.strokeStyle = '#fff'; c.beginPath(); L.forEach(path); c.stroke(); c.lineWidth = 2.5; c.strokeStyle = col; c.stroke();
      const g = L.reduce((m, q) => { const a = q[0], b = q[q.length - 1], l = Math.hypot(a[0] - b[0], a[1] - b[1]); return l > m.l ? { l, p: q.length > 2 ? q[q.length >> 1] : [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } : m; }, { l: -1 }); lab.push({ t: `${s === N.o ? '+' : '−'}${sh(Math.abs(num(this.val.d)))}`, col, p: g.p });
    }
    c.font = '700 14px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; if (lab.length < 2) lab.push(null); const [a, b] = lab; if (a && b) { const d = [a.p[0] - b.p[0], a.p[1] - b.p[1]], l = Math.hypot(...d) || 1; for (const [q, k] of [[a, 1], [b, -1]]) q.p = [q.p[0] + d[0] / l * 22 * k, q.p[1] + d[1] / l * 16 * k]; }
    for (const q of lab) if (q) { const w = c.measureText(q.t).width + 14, x = Math.max(w / 2 + 4, Math.min(v.cv.clientWidth - w / 2 - 4, q.p[0])), y = Math.max(document.getElementById('peTools') ? this.coarse ? 92 : 56 : 14, Math.min(v.cv.clientHeight - 14, q.p[1])); c.fillStyle = q.col; c.beginPath(); c.roundRect ? c.roundRect(x - w / 2, y - 10, w, 20, 4) : c.rect(x - w / 2, y - 10, w, 20); c.fill(); c.fillStyle = '#fff'; c.fillText(q.t, x, y + .5); }
  }
  shape(v, q) {
    const base = this.cur.Q[q.i], at = p => this.scr(v, this.s, p, base); if (!q.arc) return [at(q.start), at(q.end)]; const A = q.arc, n = Math.max(6, Math.ceil(Math.abs(A.sweep) / .12)), a0 = Math.atan2(q.start[A.v] - A.cv, q.start[A.u] - A.cu), P = [];
    for (let i = 0; i <= n; i++) { const t = i / n, p = { ...q.start }; for (const k of this.cur.ax) p[k] += (q.end[k] - q.start[k]) * t; p[A.u] = A.cu + A.rad * Math.cos(a0 + A.sweep * t); p[A.v] = A.cv + A.rad * Math.sin(a0 + A.sweep * t); P.push(at(p)); } return P;
  }
}
