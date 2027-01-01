// Maró szerszámpálya: 3D ortografikus nézet (felül / elöl / oldal / 3D), forgatás, zoom, mérés
import { meshOf, edgesOf } from '../cnc/feat3d.js';
import { deskLines } from './desk.js';
import { turnBtn, noWheelClick, wheelDouble, rayPart, pivotDot } from './mouse.js';
import { ctx2d } from './ctx2d.js';
import { InfoBoxes, bubble } from './infobox.js';
import { Crosshair, kindOf } from './crosshair.js';
import { stateAt } from '../cnc/timeline.js';
import { partOf, compMillPos } from '../cnc/comp.js';
import { drawGrid, gridStep, gridLabel } from './grid.js';
import { millSegPoint } from '../cnc/mill.js';
import { toolShape } from '../cnc/lathetool.js';
import { turnToolNum } from './lathetools.js';
import { toolProfile, toolBase, convexRuns, parseSingle, singleBody, sideDir, primsAt, toWorld, inBase } from '../cnc/millstock.js';
import { latheDef, millDef, isDrawn, planLoops } from '../cnc/blank.js';
import { ringSegs, thinTo } from './revolve.js';
import { solidImage, solidLite } from './solid.js';
const hexRgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); return m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) : [130, 150, 165]; };

const PRESETS = {
  top: { yaw: 0, pitch: 0, name: 'Felülnézet (XY)' },
  bottom: { yaw: 0, pitch: -180, name: 'Alulnézet' },
  front: { yaw: 0, pitch: -90, name: 'Elölnézet (XZ)' },
  back: { yaw: 180, pitch: -90, name: 'Hátulnézet' },
  side: { yaw: -90, pitch: -90, name: 'Jobb oldalnézet (YZ)' },
  left: { yaw: 90, pitch: -90, name: 'Bal oldalnézet' },
  iso: { yaw: -35, pitch: -62, name: '3D – jobbról elölről' },
  isoFL: { yaw: 35, pitch: -62, name: '3D – balról elölről' },
  isoBR: { yaw: -145, pitch: -62, name: '3D – jobbról hátulról' },
  isoBL: { yaw: 145, pitch: -62, name: '3D – balról hátulról' },
  lathe: { yaw: 180, pitch: -90, roll: -90, name: 'Esztergarajz (Z vízszintes, X felfelé)' },
  // a kocka alsó sarkai
  isoDR: { yaw: -35, pitch: -118, name: '3D – alulról, jobbról elölről' }, isoDL: { yaw: 35, pitch: -118, name: '3D – alulról, balról elölről' },
  isoDBR: { yaw: -145, pitch: -118, name: '3D – alulról, jobbról hátulról' }, isoDBL: { yaw: 145, pitch: -118, name: '3D – alulról, balról hátulról' },
  // vízszintes esztergamarón külön irány (h), máshol az elöl- és a felülnézet
  vert: { yaw: 0, pitch: -90, h: { yaw: 180, pitch: -90, roll: -90 }, name: 'Függőleges eszterga (Z felfelé, X jobbra)' },
  plan: { yaw: 0, pitch: 0, h: { yaw: -90, pitch: -90, roll: -90 }, name: 'Maró felülnézet (X jobbra, Y felfelé)' },
};
const D2R = Math.PI / 180;
// esztergamarón a nézetek neve (Z vízszintes)
const MT_NAMES = { top: 'Felülről (Z–Y)', bottom: 'Alulról', front: 'Esztergarajz (Z–X, elölről)', back: 'Hátulról', side: 'Homlok felől (X–Y)', left: 'Tokmány felől', iso: '3D – homlok felől', isoFL: '3D – tokmány felől', isoBR: '3D – homlok felől, hátulról', isoBL: '3D – tokmány felől, hátulról', lathe: 'Esztergarajz (Z vízszintes, X felfelé)' };
// gombfeliratok (vízszintes esztergamaró / egyéb)
export const VIEW_LABELS = {
  mt: { top: 'Felül', bottom: 'Alul', front: 'Elöl', back: 'Hátul', side: 'Homlok', left: 'Tokmány', iso: '↗', isoFL: '↖', isoBR: '↘', isoBL: '↙', lathe: 'Eszterga' },
  std: { top: 'Felül', bottom: 'Alul', front: 'Elöl', back: 'Hátul', side: 'Jobb', left: 'Bal', iso: '↗', isoFL: '↖', isoBR: '↘', isoBL: '↙', lathe: 'Eszterga' },
};
export { MT_NAMES };
const f3 = v => (Math.abs(v) < 5e-4 ? 0 : v).toFixed(3);

export class MillView {
  constructor(canvas, app) {
    this.cv = canvas; this.ctx = ctx2d(canvas); this.app = app;
    canvas.addEventListener('contextrestored', () => this.render());   // a telefon elvette, majd visszaadta a rajzfelületet
    this.yaw = PRESETS.iso.yaw; this.pitch = PRESETS.iso.pitch; this.preset = 'iso'; this.roll = 0;
    this.k = 1; this.ox = 0; this.oy = 0; this.userMoved = false; this.fitted = false;
    this.pointers = new Map(); this.measure = []; this.pick = null; this.lastTap = 0; this.orbit = false;
    this.needs = false;
    this.info = new InfoBoxes(this); this.bind(); this.cross = new Crosshair(this);
    new ResizeObserver(() => this.resize()).observe(canvas.parentElement);
  }
  get res() { if (this._res) return this._res; const tl = this.app.timeline; return tl && tl.ch.L ? tl.ch.L.res : null; }
  get frame() { return this.app.settings.view.millFrame || 'part'; }
  pts(s) { return this.frame === 'mach' ? s.pm : this.frame === 'prog' ? s.pw : s.pp; }
  toFrame(m, wcs, sub) {
    const r = this.res; if (!r) return [0, 0, 0];
    return this.frame === 'mach' ? [m.x, m.y, m.z] : this.frame === 'prog' ? r.toProg(m, wcs) : r.toPart(m, wcs, sub);
  }
  // esztergamarón a Z vízszintes (jobbra), az X felfelé: a nézet tengelyei (Z, -Y, X)
  get mt() { const r = this.res; return !!(r && r.kinType === 'millturn') || this.app.machine().kinType === 'millturn'; }
  // vízszintes esztergamarón a Z jobbra mutat; függőlegesen (Z felfelé) marad a megszokott maró nézet
  get mtH() { const m = this.app.machine(); return m.kinType === 'millturn' && !(m.mt && m.mt.orient === 'v'); }
  vmap(p) { return this.mtH ? [p[2], -p[1], p[0]] : p; }
  vunmap(q) { return this.mtH ? [q[2], -q[1], q[0]] : q; }
  setPreset(p) {
    let q = PRESETS[p]; if (!q) return; if (q.h && this.mtH) q = q.h;
    this.preset = p; this.yaw = q.yaw; this.pitch = q.pitch; this.roll = q.roll || 0;
    // vízszintes esztergamarón a Z már vízszintes: az esztergarajz az elölnézet
    if (p === 'lathe' && this.mtH) { this.yaw = 0; this.pitch = -90; this.roll = 0; }
    this.fit();
  }
  // a nézet elforgatása a képernyő síkjában (90°-onként)
  rollBy(d) { this.roll = (((this.roll || 0) + d) % 360 + 360) % 360; if (this.roll > 180) this.roll -= 360; this.fit();
  }
  // a világ X, Y, Z irányának vetülete [jobbra, lefelé, a néző felé] a nézet tengelyeiben – a nézetkockához
  axes() { const v = q => { const r = this.rot(this.vunmap(q)); return [r[0], -r[1], r[2]]; }; return { x: v([1, 0, 0]), y: v([0, 1, 0]), z: v([0, 0, 1]) }; }
  resize() {
    const p = this.cv.parentElement; if (!p || !p.clientWidth) return;
    const dpr = window.devicePixelRatio || 1;
    const w = p.clientWidth, h = p.clientHeight;
    const pw = this.w || w, ph = this.h || h;
    this.w = w; this.h = h; this.dpr = dpr;
    this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
    this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px';
    if (!this.fitted || !this.userMoved) this.fit(); else { this.ox += (w - pw) / 2; this.oy += (h - ph) / 2; this.render(); }
  }
  // forgatás: Rx(pitch)·Rz(yaw)
  rot(p0) {
    const p = this.vmap(p0);
    const cy = Math.cos(this.yaw * D2R), sy = Math.sin(this.yaw * D2R), cp = Math.cos(this.pitch * D2R), sp = Math.sin(this.pitch * D2R);
    const x1 = p[0] * cy - p[1] * sy, y1 = p[0] * sy + p[1] * cy, z1 = p[2];
    const X = x1, Y = y1 * cp - z1 * sp, Z = y1 * sp + z1 * cp;
    if (!this.roll) return [X, Y, Z];
    const cr = Math.cos(this.roll * D2R), sr = Math.sin(this.roll * D2R);
    return [X * cr - Y * sr, X * sr + Y * cr, Z];
  }
  proj(p) { const r = this.rot(p); return [this.ox + r[0] * this.k, this.oy - r[1] * this.k, r[2]]; }
  // képernyőpont -> világ (a nézet síkjában, a nullponton át)
  unproj(px, py, Z = 0) {
    let X = (px - this.ox) / this.k, Y = (this.oy - py) / this.k;
    if (this.roll) { const cr = Math.cos(-this.roll * D2R), sr = Math.sin(-this.roll * D2R); [X, Y] = [X * cr - Y * sr, X * sr + Y * cr]; }
    const cy = Math.cos(this.yaw * D2R), sy = Math.sin(this.yaw * D2R), cp = Math.cos(this.pitch * D2R), sp = Math.sin(this.pitch * D2R);
    const y1 = Y * cp + Z * sp, z1 = -Y * sp + Z * cp;
    return this.vunmap([X * cy + y1 * sy, -X * sy + y1 * cy, z1]);
  }
  fit() {
    if (!this.w) return;
    const r = this.res;
    const b = r && r.bounds[this.frame === 'mach' ? 'mach' : this.frame === 'prog' ? 'prog' : 'part'];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    const corners = b ? [[b.x0, b.y0, b.z0], [b.x1, b.y0, b.z0], [b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x0, b.y0, b.z1], [b.x1, b.y0, b.z1], [b.x0, b.y1, b.z1], [b.x1, b.y1, b.z1]] : [[-100, -100, -50], [100, 100, 50]];
    if (this.frame !== 'mach') corners.push([0, 0, 0]);
    const ms = !this.mt && this.app.millSolid(), sb = ms && (ms.base.wbox || ms.base.box); if (sb && r && this.frame !== 'part') {   // a dőlő darab minden helyzetben férjen a képbe
      const seen = new Set(); for (const e of r.trace) for (const s of e.segs) { if (s.type !== 'feed' && s.type !== 'arc') continue; const k = [s.from.a, this.frame === 'prog' ? e.wcs : ''].join(); if (seen.has(k) || seen.size > 11) continue; seen.add(k); const F = this.partToFrame(r, s.from, e.wcs); for (let i = 0; i < 8; i++) corners.push(F([sb[i & 1], sb[2 + (i >> 1 & 1)], sb[4 + (i >> 2)]])); }
    } else if (sb) { if (!b) corners.length = 0; for (let i = 0; i < 8; i++) corners.push([sb[i & 1], sb[2 + (i >> 1 & 1)], sb[4 + (i >> 2)]]); }
    { const m = !this.mt && this.frame !== 'mach' && this.app.modelOf && !this.app.settings.view.hideModel && this.app.modelOf(); if (m && m.mill) { if (!b && !sb) corners.length = 0; for (let i = 0; i < 8; i++) corners.push([m.box[i & 1][0], m.box[i >> 1 & 1][1], m.box[i >> 2][2]]); } }
    for (const c of corners) { const q = this.rot(c); x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const bw = Math.max(x1 - x0, 10), bh = Math.max(y1 - y0, 10), pad = 0.1, rp = (this.app.shell && this.app.shell.cubeWidth()) || 8, top = document.body.matches('.pe-on.phone') ? 84 : 50;
    const W = Math.max(20, this.w - rp), H = Math.max(20, this.h - top - 30);
    this.k = Math.min(W / (bw * (1 + 2 * pad)), H / (bh * (1 + 2 * pad)));
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    this.ox = W / 2 - cx * this.k; this.oy = top + H / 2 + cy * this.k;
    this.fitted = !!b; this.userMoved = false;
    this.render();
  }
  // a kurzor alatti pont, ami körül a nézet forog: a darab felülete, ha nincs ott darab, a pálya közepének mélységében
  pivotAt(px, py) {
    let Z = null;
    const q = this.sol; if (q) { const { M, b0, b, cut } = q, v = [(px - this.ox) / this.k - b0[0], (this.oy - py) / this.k - b0[1], -b0[2]], T = w => [0, 1, 2].map(i => M[0][i] * w[0] + M[1][i] * w[1] + M[2][i] * w[2]); Z = rayPart(b.type === 'box' ? { box: b.box } : b.type === 'ext' ? { poly: b.poly, box: b.box } : b, T(v), T([0, 0, 1]), cut.length ? p => !cut.every(([n, c]) => n[0] * p[0] + n[1] * p[1] + n[2] * p[2] > c + 1e-6) : null); }
    if (Z == null) { const r = this.res, b = r && r.bounds[this.frame === 'mach' ? 'mach' : this.frame === 'prog' ? 'prog' : 'part']; Z = b && b.x0 <= b.x1 ? this.rot([(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2])[2] : 0; }
    return { x: px, y: py, w: this.unproj(px, py, Z) };
  }
  orbitBy(dx, dy, piv) {
    this.yaw += dx * 0.4; this.pitch = Math.max(-180, Math.min(0, this.pitch + dy * 0.4)); this.preset = 'free';
    const q = this.proj(piv.w); this.ox += piv.x - q[0]; this.oy += piv.y - q[1]; pivotDot(this.cv, piv.x, piv.y);
  }
  zoomAt(px, py, f) {
    const nk = Math.min(Math.max(this.k * f, 0.005), 800); f = nk / this.k;
    this.ox = px - (px - this.ox) * f; this.oy = py - (py - this.oy) * f; this.k = nk; this.userMoved = true; this.render();
  }

  bind() {
    const cv = this.cv;
    cv.addEventListener('contextmenu', e => e.preventDefault()); noWheelClick(cv); wheelDouble(this);
    cv.addEventListener('wheel', e => { e.preventDefault(); const r = cv.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, Math.pow(1.0015, -e.deltaY)); }, { passive: false });
    cv.addEventListener('pointerdown', e => {
      cv.setPointerCapture(e.pointerId); const r = cv.getBoundingClientRect();
      this.pointers.set(e.pointerId, { x: e.clientX - r.left, y: e.clientY - r.top, sx: e.clientX - r.left, sy: e.clientY - r.top, moved: false, type: e.pointerType, btn: e.button, shift: e.shiftKey });
      if (this.pointers.size === 2) { this.pinch = this.pinch0 = this.pinchInfo(); this.gest = null; }
      clearTimeout(this.holdT);
      if (e.pointerType === 'touch' && this.pointers.size === 1) {
        const p = this.pointers.get(e.pointerId);
        this.holdT = setTimeout(() => { if (!p.moved && this.pointers.size === 1 && this.pointers.has(e.pointerId)) { p.held = true; this.app.shell.simMenu(this, p.x, p.y, 22); } }, 520);
      }
    });
    cv.addEventListener('pointermove', e => {
      const p = this.pointers.get(e.pointerId); const r = cv.getBoundingClientRect();
      const x = e.clientX - r.left, y = e.clientY - r.top;
      if (!p) { const w = this.unproj(x, y); this.app.setMillCursor(w, this.preset !== 'iso'); return; }
      if (this.pointers.size === 1) {
        if (!p.moved && Math.hypot(x - p.sx, y - p.sy) > 6) p.moved = true;
        if (p.moved) {
          const orbit = (this.orbit && p.btn === 0 && !p.shift) || p.btn === turnBtn(this.app) || (p.btn === 0 && p.shift && !this.orbit);
          if (orbit) {
            this.orbitBy(x - p.x, y - p.y, p.piv ??= this.pivotAt(p.sx, p.sy)); this.app.updateMillPresetUi && this.app.updateMillPresetUi();
          } else { this.ox += x - p.x; this.oy += y - p.y; }
          this.userMoved = true; this.render();
        }
        p.x = x; p.y = y;
      } else if (this.pointers.size === 2) {
        p.x = x; p.y = y; p.moved = true;
        const n = this.pinchInfo(), o = this.pinch;
        if (o && o.d > 0) {
          const s = this.pinch0, dd = Math.abs(n.d - s.d), dm = Math.hypot(n.mx - s.mx, n.my - s.my);
          if (!this.gest && Math.max(dd, dm) > 14) this.gest = dd > dm ? 'zoom' : 'orbit';
          if (this.gest === 'zoom') { this.ox += n.mx - o.mx; this.oy += n.my - o.my; this.zoomAt(n.mx, n.my, n.d / o.d); }
          else if (this.gest === 'orbit') { this.orbitBy(n.mx - o.mx, n.my - o.my, s.piv ??= this.pivotAt(s.mx, s.my)); this.userMoved = true; this.app.updateMillPresetUi(); this.render(); }
        }
        this.pinch = n; for (const q of this.pointers.values()) q.moved = true;
      }
    });
    const up = e => {
      const p = this.pointers.get(e.pointerId); if (!p) return;
      pivotDot(cv); clearTimeout(this.holdT); this.pointers.delete(e.pointerId); if (this.pointers.size < 2) this.pinch = null;
      if (p.held) return;
      if (p.btn === 2 && !p.moved) { this.app.shell.simMenu(this, p.x, p.y, 12); return; }
      if (!p.moved && this.pointers.size === 0 && p.btn === 0) {
        const now = performance.now();
        if (this.app.mode === 'info' && !this.app.cof.picking && now - this.lastTap < 300 && Math.hypot(p.x - this.lastTapX, p.y - this.lastTapY) < 20) { this.lastTap = 0; const hit = this.app.mode === 'info' && this.nearest(p.x, p.y, p.type === 'touch' ? 22 : 12); if (hit) this.app.jumpToTrace('L', hit.i); else this.fit(); return; }
        this.lastTap = now; this.lastTapX = p.x; this.lastTapY = p.y;
        this.tap(p.x, p.y, p.type === 'touch' ? 22 : 12, e.shiftKey);
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', e => { pivotDot(cv); this.pointers.delete(e.pointerId); this.pinch = null; });
  }
  pinchInfo() { const [a, b] = [...this.pointers.values()]; return { d: Math.hypot(a.x - b.x, a.y - b.y), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 }; }

  // ----- találat, befogás -----
  *segsAll() { const r = this.res; if (!r || this.app.settings.view.hidePath) return; for (let i = 0; i < r.trace.length; i++) { const e = r.trace[i]; for (const s of e.segs) yield { i, e, s }; } }
  nearest(px, py, tol) {
    let best = null;
    for (const { i, e, s } of this.segsAll()) {
      const P = this.pts(s).map(q => this.proj(q));
      for (let k = 0; k < P.length - 1; k++) {
        const [x1, y1] = P[k], [x2, y2] = P[k + 1]; const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy;
        let u = L2 > 0 ? ((px - x1) * dx + (py - y1) * dy) / L2 : 0; u = Math.max(0, Math.min(1, u));
        const d = Math.hypot(px - (x1 + u * dx), py - (y1 + u * dy));
        if (d <= tol && (!best || d < best.d)) {
          const A = this.pts(s)[k], B = this.pts(s)[k + 1];
          best = { d, i, e, s, w: [A[0] + (B[0] - A[0]) * u, A[1] + (B[1] - A[1]) * u, A[2] + (B[2] - A[2]) * u], mi: k, mu: u };
        }
      }
    }
    return best;
  }
  snap(px, py, tol, free) {
    if (free) return { w: this.unproj(px, py), label: this.preset === 'iso' || this.preset === 'free' ? 'szabad (nézet síkja)' : 'szabad' };   // Shift: nem ugrik pontra
    if (this.frame !== 'mach') { const o = this.proj([0, 0, 0]); if (Math.hypot(px - o[0], py - o[1]) <= tol * 1.8) return { w: [0, 0, 0], label: 'nullpont' }; }
    let best = null;
    for (const { s } of this.segsAll()) {
      const P = this.pts(s);
      for (const q of [P[0], P[P.length - 1]]) { const o = this.proj(q); const d = Math.hypot(px - o[0], py - o[1]); if (d <= tol && (!best || d < best.d)) best = { d, w: q, label: 'végpont' }; }
    }
    if (best) return best;
    for (const { e, s } of this.segsAll()) {
      if (!s.arc || s.polar || !'xyz'.includes(s.arc.u) || !'xyz'.includes(s.arc.v)) continue;
      const q = this.toFrame({ ...s.from, [s.arc.u]: s.arc.cu, [s.arc.v]: s.arc.cv }, s.wcs, s.sub), o = this.proj(q), d = Math.hypot(px - o[0], py - o[1]);
      if (d <= tol * 0.7 && (!best || d < best.d)) best = { d, w: q, label: `ívközép (R${+s.arc.rad.toFixed(3)})` };
    }
    if (best) return best;
    const on = this.nearest(px, py, tol * 0.7);
    if (on) return { w: on.w, label: 'pályán' };
    return { w: this.unproj(px, py), label: this.preset === 'iso' || this.preset === 'free' ? 'szabad (nézet síkja)' : 'szabad' };
  }
  tap(px, py, tol, free) {
    const mode = this.app.mode;
    if (mode === 'measure') {
      const s = this.snap(px, py, tol, free);
      if (this.measure.length >= 2) this.measure = [];
      this.measure.push(s); this.app.reportMillMeasure(this.measure, 'measure');
    } else if (mode === 'zero') {
      this.measure = [this.snap(px, py, tol, free)]; this.app.reportMillMeasure(this.measure, 'zero');
    } else {
      const h = this.nearest(px, py, tol);
      if (h) { this.pick = { i: h.i, w: h.w, m: millSegPoint(h.s, (h.mi + h.mu) / (this.pts(h.s).length - 1)) }; this.app.onPathPick('L', h.i, this.pick.m); }
      else { this.pick = null; this.app.onPathPick(null); }
    }
    this.render();
  }
  hitEntry(px, py, tol) { const h = this.nearest(px, py, tol); return h && { side: 'L', idx: h.i, pts: h.e.segs.map(s => this.pts(s).map(q => this.proj(q))) }; }
  hoverInfo(px, py, free) {
    const s = this.snap(px, py, 12, free), one = this.app.mode === 'measure' && this.measure.length === 1 ? this.measure[0] : null;
    const lines = [`X${s.w[0].toFixed(3)}  Y${s.w[1].toFixed(3)}  Z${s.w[2].toFixed(3)}`, s.label]; if (one) lines.push(`Távolság: ${Math.hypot(...s.w.map((q, i) => q - one.w[i])).toFixed(3)}`);
    return { at: this.proj(s.w).slice(0, 2), kind: kindOf(s.label), lines, from: one && this.proj(one.w).slice(0, 2) };
  }
  clearOverlays() { this.measure = []; this.pick = null; this.render(); if (this.cross) this.cross.update(); }

  // ----- rajz -----
  render() { if (this.needs) return; this.needs = true; requestAnimationFrame(() => { this.needs = false; this.info.list = []; this.draw(); if (this.app.pe) this.app.pe.draw(this); this.info.flush(this.app.theme.colors); if (this.cross && this.cross.p) this.cross.update(); }); }
  draw() {
    if (!this.w || !this.app.isMill()) return;
    const ctx = this.ctx, C = this.app.theme.colors, dpr = this.dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, this.h); g.addColorStop(0, C.simBg1); g.addColorStop(1, C.simBg2);
    ctx.fillStyle = g; ctx.fillRect(0, 0, this.w, this.h);
    const r = this.res; const tl = this.app.timeline; const T = this.app.time; const view = this.app.settings.view;
    const bare = this.app.settings.view.hideStock; if (bare) this.sol = null;
    const under = !bare && !this.mt && !view.xray && !(this.app.mcut && this.app.mcut.on); if (under) this.drawModel(ctx, C, r);   // tömör darabnál a modell élei mögé kerülnek
    if (!bare && this.mt && this.frame === 'part') this.drawStock(C);
    if (!bare && !this.mt && !this.drawSolid(C, r, tl, T)) this.drawMillStock(C, r);
    // segédrács (bekapcsolható): a munkadarab-nullpont XY síkjában (esztergamarón a ZX síkban), a pálya körül
    if (view.grid) {
      let o = [0, 0, 0];
      if (this.frame === 'mach' && r) { const z = r.zero && (r.zero.G54 || Object.values(r.zero)[0]); if (z && z.off) o = [z.off.x || 0, z.off.y || 0, z.off.z || 0]; }
      const b = r && r.bounds[this.frame === 'mach' ? 'mach' : this.frame === 'prog' ? 'prog' : 'part'];
      const mt = this.mt && this.frame === 'part';
      // a sík két iránya: marón X–Y, esztergamarón (munkadarab) Z–X
      const ia = mt ? 2 : 0, ib = mt ? 0 : 1;
      const lo = b ? [b.x0, b.y0, b.z0] : [-100, -100, -100], hi = b ? [b.x1, b.y1, b.z1] : [100, 100, 100];
      const sz = Math.max(hi[ia] - lo[ia], hi[ib] - lo[ib], 20), pad = sz * 0.6;
      const range = { u0: Math.min(lo[ia] - o[ia], 0) - pad, u1: Math.max(hi[ia] - o[ia], 0) + pad, v0: Math.min(lo[ib] - o[ib], 0) - pad, v1: Math.max(hi[ib] - o[ib], 0) + pad };   // a nullponthoz képest
      const step = gridStep(view.gridStep, this.k);
      const P3 = (u, v) => { const p = o.slice(); p[ia] += u; p[ib] += v; return this.proj(p); };
      if (drawGrid(ctx, { w: this.w, h: this.h, toScreen: P3, range, step, color: C.simText })) gridLabel(ctx, this.h, step, C.simText);
    }
    // tengelykereszt a nullpontban
    if (view.hideZero && this.app.mode !== 'zero') { /* elrejtve */ }
    else if (this.frame !== 'mach') this.drawTriad([0, 0, 0], C, (r && r.partZero) || 'G54');
    else if (r) for (const [k, z] of Object.entries(r.zero || {})) this.drawTriad([z.off.x, z.off.y, z.off.z], C, k);
    if (!this.mt && !under) this.drawModel(ctx, C, r); this.drawDesk(ctx, C, r);
    if (!r) {
      ctx.fillStyle = C.simText; ctx.globalAlpha = .6; ctx.font = '14px sans-serif'; ctx.fillText('Nyiss meg egy programot, vagy húzd ide a fájlt.', 10, this.h - (view.grid ? 46 : 20)); ctx.globalAlpha = 1;
      return;
    }
    // csatornánként (esztergamarón: felső fej + alsó revolver)
    for (const side of tl.sides) {
    const ch = tl.ch[side]; this._res = ch.res; const st = stateAt(ch, T); const cur = st ? st.idx : -1;
    const tr = ch.res.trace; const lowerCh = side === 'R';
    if (lowerCh) { ctx.save(); ctx.globalAlpha = .85; }
    const strokeSeg = (s, u0, u1) => {
      const P = this.pts(s); const n = P.length - 1;
      const a = u0 * n, b = u1 * n;
      const at = t => { const i = Math.min(n - 1, Math.floor(t)); const f = t - i; const A = P[i], B = P[Math.min(n, i + 1)]; return [A[0] + (B[0] - A[0]) * f, A[1] + (B[1] - A[1]) * f, A[2] + (B[2] - A[2]) * f]; };
      let q = this.proj(u0 === 0 ? P[0] : at(a)); ctx.moveTo(q[0], q[1]);
      for (let i = Math.floor(a) + 1; i < b; i++) { q = this.proj(P[i]); ctx.lineTo(q[0], q[1]); }
      q = this.proj(u1 === 1 ? P[n] : at(b)); ctx.lineTo(q[0], q[1]);
    };
    const hide = !!view.hidePath, end = hide && T >= tl.total - 1e-6;
    if (!hide) {
    const styles = { rapid: { c: C.rapid, w: 1, d: [6, 4] }, feed: { c: C.feed, w: 1.5, d: [] }, arc: { c: C.arc, w: 1.5, d: [] }, ref: { c: C.ref, w: 1, d: [2, 3] } };
    for (const ty of ['ref', 'rapid', 'feed', 'arc']) {
      if (view.showFuture) {
        ctx.save(); ctx.globalAlpha = .45; ctx.beginPath(); ctx.strokeStyle = C.future; ctx.lineWidth = 1; ctx.setLineDash(styles[ty].d);
        for (let i = Math.max(cur, 0); i < tr.length; i++) tr[i].segs.forEach((s, k) => {
          if (s.type !== ty) return;
          if (i === cur && st) { if (k < st.segIdx) return; if (k === st.segIdx) { if (st.segU < 1) strokeSeg(s, st.segU, 1); return; } }
          strokeSeg(s, 0, 1);
        });
        ctx.stroke(); ctx.restore();
      }
      ctx.beginPath(); ctx.strokeStyle = styles[ty].c; ctx.lineWidth = styles[ty].w; ctx.setLineDash(styles[ty].d);
      for (let i = 0; i <= cur && i < tr.length; i++) tr[i].segs.forEach((s, k) => {
        if (s.type !== ty) return;
        if (i === cur && st) { if (k > st.segIdx) return; if (k === st.segIdx) { if (st.segU > 0) strokeSeg(s, 0, st.segU); return; } }
        strokeSeg(s, 0, 1);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);
    // G41/G42: a szerszámközép tényleges útja
    if (view.showComp !== false) {
      const key = this.frame === 'mach' ? 'pm' : this.frame === 'prog' ? 'pw' : 'pp';
      const line = q => q.forEach((p, i) => { const a = this.proj(p); if (i) ctx.lineTo(a[0], a[1]); else ctx.moveTo(a[0], a[1]); });
      ctx.save(); ctx.strokeStyle = C.comp || '#e64bff'; ctx.lineWidth = 1.6; const ga = ctx.globalAlpha;
      for (const done of view.showFuture ? [false, true] : [true]) {
        ctx.globalAlpha = ga * (done ? 1 : .45); ctx.beginPath();
        for (let i = 0; i < tr.length; i++) tr[i].segs.forEach((s, k) => {
          const q = s.cf && s.cf[key]; if (!q) return; const d = !st || i > cur || (i === cur && k > st.segIdx) ? 0 : i === cur && k === st.segIdx ? st.segU : 1;
          if (done ? d > 0 : d < 1) line(done ? partOf(q, 0, d) : partOf(q, d, 1));
        });
        ctx.stroke();
      }
      ctx.restore();
    }
    }
    // kijelölt sor
    const sel = !hide && side === 'L' ? this.app.selection.L : null;
    if (sel) {
      ctx.save(); ctx.strokeStyle = C.measure; ctx.lineWidth = 3.5; ctx.globalAlpha = .85; ctx.beginPath();
      for (const i of sel.idxs) for (const s of tr[i].segs) strokeSeg(s, 0, 1);
      ctx.stroke(); ctx.restore();
      const e = tr[sel.idxs[0]];
      if (e && e.m1) { const q = this.proj(this.toFrame(e.m1, e.wcs, e.sub)); this.dot(q[0], q[1], C.measure); this.box(this.app.millTechLines(e, e.m1), q[0], q[1], C, true); }
    }
    { // kontúr eltolás: kijelölt tartomány és az eltolt helyzet
      const h = !hide && side === 'L' && this.app.cof && this.app.cof.highlight('L');
      if (h) {
        ctx.save(); ctx.strokeStyle = '#ff9800'; ctx.lineWidth = 4; ctx.globalAlpha = .9; ctx.beginPath();
        for (const i of h.idxs) for (const s of tr[i].segs) strokeSeg(s, 0, 1);
        ctx.stroke();
        const dx = h.d.X || 0, dy = h.d.Y || 0, dz = h.d.Z || 0;
        if ((dx || dy || dz) && !this.app.isMT()) {
          ctx.strokeStyle = '#ffd54f'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.beginPath();
          for (let c = 1; c <= (h.n || 1); c++) for (const i of h.idxs) for (const s of tr[i].segs) {
            const P = this.pts(s); P.forEach((p, k) => { const q = this.proj([p[0] + dx * c, p[1] + dy * c, p[2] + dz * c]); if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); });
          }
          ctx.stroke();
        }
        ctx.restore();
      }
    }
    if (this.pick && !hide && side === 'L') {
      const e = tr[this.pick.i];
      ctx.save(); ctx.strokeStyle = C.measure; ctx.lineWidth = 3; ctx.beginPath(); for (const s of e.segs) strokeSeg(s, 0, 1); ctx.stroke(); ctx.restore();
      const q = this.proj(this.pick.w); this.dot(q[0], q[1], C.measure); this.box(this.app.millTechLines(e, this.pick.m), q[0], q[1], C, true);
    }
    // szerszám (a szerszámtábla szerinti átmérővel, hosszal és csúcs alakkal)
    if (st && st.pos && !end) {   // elrejtett pályánál a program végén a szerszám sincs a darab előtt
      const e = st.e, m0 = st.pos, m = compMillPos(e.segs[st.segIdx], st.segU, m0) || m0;   // G41/G42: a szerszám az eltolt pályán
      const tip = this.proj(this.toFrame(m, e.wcs, e.sub));
      let ti = this.app.toolInfo(e); if (ti && !st.segIdx && ti.dz0 !== undefined && ti.dz0 !== ti.dz) ti = { ...ti, dz: ti.dz0 + (ti.dz - ti.dz0) * (st.segU ?? 1) };
      const sg0 = e.segs[st.segIdx], turn = this.mt && !(sg0 ? sg0.mm : e.millMode), all = turn && this.app.latheTools(), def = all && all[side] && all[side][turnToolNum(this.app, e.tool)], shp = def && toolShape(def);
      if (turn && (shp || !(ti && ti.dia > 0))) this.drawTurnTool(m, e, shp, C);   // esztergálásnál a lapka és a szár, vagy egyszerű jelölő
      else if (ti && ti.dia > 0) this.drawToolBody(m, e.wcs, ti, C, e.sub, e.run === false ? e.segs[st.segIdx] || {} : null);
      else {
        const ax = ch.res.toolAxis ? ch.res.toolAxis(m) : { d: [0, 0, 1] };
        const up = this.proj(this.toFrame({ ...m, x: m.x + 40 * ax.d[0], y: m.y + 40 * ax.d[1], z: m.z + 40 * ax.d[2] }, e.wcs, e.sub));
        const L = Math.hypot(up[0] - tip[0], up[1] - tip[1]) || 1;
        const ux = (up[0] - tip[0]) / L, uy = (up[1] - tip[1]) / L, len = 34, nx = -uy * 6, ny = ux * 6;
        ctx.save(); ctx.strokeStyle = C.tool; ctx.fillStyle = C.tool; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(tip[0] + nx, tip[1] + ny); ctx.lineTo(tip[0] + nx + ux * len, tip[1] + ny + uy * len); ctx.lineTo(tip[0] - nx + ux * len, tip[1] - ny + uy * len); ctx.lineTo(tip[0] - nx, tip[1] - ny); ctx.closePath();
        ctx.globalAlpha = .35; ctx.fill(); ctx.globalAlpha = 1; ctx.stroke(); ctx.restore();
      }
      ctx.save(); ctx.fillStyle = C.tool; ctx.beginPath(); ctx.arc(tip[0], tip[1], 2.5, 0, 7); ctx.fill(); ctx.restore();
      if (view.showLabels) this.box(this.app.millTechLines(e, m0, st), tip[0], tip[1], C, false);
    }
    if (lowerCh) ctx.restore();
    }
    this._res = null;
    this.drawMeasure(C);
    // fejléc
    ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = C.simText; ctx.globalAlpha = .8;
    const fr = { part: this.mt ? 'munkadarab (C visszaforgatva)' : 'munkadarab (A/C visszaforgatva)', mach: 'gép koordináta', prog: 'program koordináta' }[this.frame];
    const pn = (this.mtH ? MT_NAMES[this.preset] : null) || (PRESETS[this.preset] || { name: 'Szabad forgatás' }).name;
    const base = this.preset === 'lathe' ? (this.mtH ? 0 : -90) : ((PRESETS[this.preset] || {}).roll || 0);
    let dr = (((this.roll || 0) - base) % 360 + 540) % 360 - 180;
    ctx.fillText(`${pn}${dr ? ` · elforgatva ${dr > 0 ? '⟲' : '⟳'}${Math.abs(dr)}°` : ''} · ${fr}${this.mt ? ' · X sugárban' : ''}`, 10, this.h - 10); ctx.globalAlpha = 1;
    // riasztás
    if (r.alarm) {
      const t = `RIASZTÁS #3000=${r.alarm.code}${r.alarm.msg ? ' – ' + r.alarm.msg : ''}${r.alarm.prog ? ' (O' + String(r.alarm.prog).padStart(4, '0') + ')' : ''}`;
      ctx.font = 'bold 13px sans-serif'; const w = Math.min(this.w - 16, ctx.measureText(t).width + 20);
      const x = (this.w - w) / 2, y = this.h - 40;
      ctx.fillStyle = 'rgba(200,0,0,.88)'; ctx.fillRect(x, y, w, 28); ctx.fillStyle = '#fff'; ctx.fillText(t, x + 10, y + 19, w - 20);
    }
  }
  // Esztergakés az XZ síkban, a szerszámtábla szerinti alakkal; ha nincs megadva, háromszög, csúcsa a programozott pontban
  drawTurnTool(m, e, shp, C) {
    const ctx = this.ctx, at = (dr, dz) => this.proj(this.toFrame({ ...m, x: m.x + dr, z: m.z + dz }, e.wcs, e.sub));
    const path = q => { ctx.beginPath(); q.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); };
    ctx.save(); ctx.lineWidth = 1; ctx.lineJoin = 'round';
    if (shp) {
      if (shp.shank) { path(shp.shank.map(p => at(...p))); ctx.fillStyle = C.simHolder || C.axis; ctx.globalAlpha = .85; ctx.fill(); ctx.globalAlpha = 1; }
      path(shp.insert.map(p => at(...p))); ctx.fillStyle = C.tool; ctx.fill(); ctx.strokeStyle = C.simBg1; ctx.stroke();
    } else {
      const o = at(0, 0), u = at(40, 0), l = Math.hypot(u[0] - o[0], u[1] - o[1]), a = l > 4 ? [(u[0] - o[0]) / l, (u[1] - o[1]) / l] : [0, -1], pt = (h, w) => [o[0] + a[0] * h - a[1] * w, o[1] + a[1] * h + a[0] * w];
      path([o, pt(16, 7), pt(16, -7)]); ctx.fillStyle = C.tool; ctx.fill();
      path([pt(16, 7), pt(40, 7), pt(40, -7), pt(16, -7)]); ctx.fillStyle = C.simHolder || C.axis; ctx.fill();
    }
    ctx.restore();
  }
  // A szerszám test: forgástest a gép Z tengelye mentén, a csúcstól felfelé.
  // A vetülete a magasság-gyűrűk konvex burka (minden alak domború).
  drawToolBody(m, wcs, ti, C, sub, still) {
    const ctx = this.ctx; const R = ti.dia / 2; const prof = toolProfile(ti), z0 = toolBase(ti), dz = (ti.dz || 0) + z0, L = Math.max(ti.len - z0, prof[prof.length - 1][0] + 1);           // [[h, r], …] a csúcstól
    const rings = prof.concat([[L, prof[prof.length - 1][1]]]);
    const N = 40; const ringPts = [];
    const ax = this.res && this.res.toolAxis ? this.res.toolAxis(m) : { d: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0] };
    // egyélű szerszám álló főorsóval: a fej és a nyak csak az él oldalán van
    const one = still && ti.shape === 'form' && parseSingle(ti.param), body = one && singleBody(prof, one), sv1 = one && sideDir(this.res, still, one, m); if (one) { const i = rings.findIndex(q => q[0] >= body.hs - 1e-9 && q[0] > 0); if (i >= 0 && body.hs < Infinity) rings.splice(i + 1, 0, [body.hs + 1e-6, rings[i][1]]); }
    if (dz) m = { ...m, x: m.x + dz * ax.d[0], y: m.y + dz * ax.d[1], z: m.z + dz * ax.d[2] };
    const at = (r, a, h) => { const cu = r * Math.cos(a), sv = r * Math.sin(a); return { ...m, x: m.x + cu * ax.u[0] + sv * ax.v[0] + h * ax.d[0], y: m.y + cu * ax.u[1] + sv * ax.v[1] + h * ax.d[1], z: m.z + cu * ax.u[2] + sv * ax.v[2] + h * ax.d[2] }; };
    for (const [h, r0] of rings) {
      const b = one ? body.at(r0, h) : null, r = b ? b.r : r0;
      const ring = [];
      for (let k = 0; k < N; k++) {
        const a = k / N * Math.PI * 2;
        const p = this.proj(this.toFrame(b && b.c ? (q => ({ ...q, x: q.x + b.c * sv1[0], y: q.y + b.c * sv1[1], z: q.z + b.c * sv1[2] }))(at(r, a, h)) : at(r, a, h), wcs, sub));
        ring.push(p);
      }
      ringPts.push(ring);
    }
    const runs = one ? null : convexRuns(rings), hulls = one ? ringPts.slice(1).map((q, i) => convexHull(ringPts[i].concat(q))) : runs.map(([a, b]) => convexHull(ringPts.slice(a, b + 1).flat()));   // lépcsős vagy alámetszett szerszám domború részenként
    ctx.save();
    ctx.fillStyle = C.tool; ctx.strokeStyle = C.tool; ctx.lineWidth = 1.5;
    ctx.globalAlpha = .22; ctx.beginPath(); for (const hull of hulls) { hull.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); } ctx.fill();
    ctx.globalAlpha = .95; ctx.stroke();
    // gyűrűk: a teljes átmérő kezdete és a szár teteje
    ctx.globalAlpha = .55; ctx.lineWidth = 1;
    const full = prof.findIndex(([, r]) => r >= R - 1e-9);
    for (const ri of new Set([full >= 0 ? full : 0, rings.length - 1, ...(runs || []).slice(1).map(q => q[0])])) { const ring = ringPts[ri]; ctx.beginPath(); ring.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); }
    // tengely
    const a0 = this.proj(this.toFrame(m, wcs, sub)), a1 = this.proj(this.toFrame(at(0, 0, L * 1.08), wcs, sub));
    ctx.setLineDash([6, 3, 1, 3]); ctx.beginPath(); ctx.moveTo(a0[0], a0[1]); ctx.lineTo(a1[0], a1[1]); ctx.stroke();
    ctx.restore();
  }
  // nyersdarab (esztergamaró): henger a Z tengely mentén, a G54 homloktól a tokmány felé
  drawStock(C) {
    const q = latheDef(this.app.blankDef().b); if (!q) return; const D = q.d, L = q.l;
    if (!(D > 0 && L > 0)) return;
    const ctx = this.ctx, R = D / 2, N = 48;
    const ring = z => { const P = []; for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2; P.push(this.proj([R * Math.cos(a), R * Math.sin(a), z])); } return P; };
    const z1 = q.z;
    const A = ring(z1), B = ring(z1 - L);
    ctx.save(); ctx.strokeStyle = C.simText; ctx.fillStyle = C.simText; ctx.lineWidth = 1;
    const hull = convexHull(A.concat(B));
    ctx.globalAlpha = .07; ctx.beginPath(); hull.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = .35; ctx.setLineDash([4, 4]);
    for (const P of [A, B]) { ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); }
    ctx.beginPath(); hull.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke();
    // furat
    const Di = q.di;
    if (Di > 0 && Di < D) {
      const ringI = z => { const P = []; for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2; P.push(this.proj([Di / 2 * Math.cos(a), Di / 2 * Math.sin(a), z])); } return P; };
      ctx.globalAlpha = .5; for (const P of [ringI(z1), ringI(z1 - L)]) { ctx.beginPath(); P.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); }
      ctx.globalAlpha = .35;
    }
    // forgástengely
    ctx.setLineDash([12, 4, 2, 4]); const c0 = this.proj([0, 0, z1 + Math.max(10, L * 0.15)]), c1 = this.proj([0, 0, z1 - L * 1.1]);
    ctx.beginPath(); ctx.moveTo(c0[0], c0[1]); ctx.lineTo(c1[0], c1[1]); ctx.stroke();
    ctx.restore();
  }
  // munkadarab-pont → a gépi (vagy program-) nézet pontja az adott döntésnél
  partToFrame(r, m, wcs) {
    const at = (x, y, z) => r.toPart({ ...m, x, y, z }), o = at(0, 0, 0), ax = [at(1, 0, 0), at(0, 1, 0), at(0, 0, 1)].map(q => q.map((v, i) => v - o[i])), f = this.frame === 'prog' ? r.offOf(wcs) : { x: 0, y: 0, z: 0 };
    return p => { const d = p.map((v, i) => v - o[i]); return ax.map((a, i) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2] - f['xyz'[i]]); };
  }
  // a darab testként, az adott pillanatig levett anyaggal; gépi nézetben az asztallal együtt dől. Mozgatás közben gyorsabb, megállva finomabb kép
  drawSolid(C, r, tl, T) {
    this.sol = null;   // amit a forgáspont keresése lát
    const sim = this.app.millSolid(); if (!sim) return false; const off = this.app.settings.view.solid === false; if (off && !isDrawn(this.app.blankDef().b)) return false;
    const st = r && tl.ch.L ? stateAt(tl.ch.L, T) : null, m = st && st.pos, b = sim.base; let F = p => p;
    if (this.frame !== 'part' && r) {
if (!m) return false; F = this.partToFrame(r, m, st.e.wcs);
    }
    const V = p => this.rot(F(toWorld(b, p))), b0 = V([0, 0, 0]), c = [V([1, 0, 0]), V([0, 1, 0]), V([0, 0, 1])].map(q => q.map((v, i) => v - b0[i])), M = [0, 1, 2].map(i => [c[0][i], c[1][i], c[2][i]]), B = b.box;
    const depth = Math.max(...[0, 1, 2, 3, 4, 5, 6, 7].map(i => V([B[i & 1], B[2 + (i >> 1 & 1)], B[4 + (i >> 2)]])[2])) + 10;
    if (off) return this.drawRings(b, V, C);
    if (b.type === 'rev' && (!b.segs || !b.lite && solidLite())) b.segs = ringSegs(thinTo(b.loops, .005, (b.lite = solidLite()) ? 60 : 200).map(P => P.map(p => [p[0], p[1], p[2] ? 0 : 1])));
    if (b.type === 'ext' && !b.segs) { const K = 1e4; b.segs = ringSegs(thinTo(b.poly.map(P => P.map(p => [p[0] + K, p[1], 1])), .005, 200)); for (let i = 0; i < b.segs.length; i += 9) { b.segs[i] -= K; b.segs[i + 2] -= K; } }
    const xray = !!this.app.settings.view.xray, edges = !!this.app.settings.view.edges, cut = this.app.mcut ? this.app.mcut.planes(b) : [], P = (this.sol = { b, M, b0, cut }) && primsAt(sim, T), key = [M.flat().map(v => v.toFixed(5)), this.k, this.ox, this.oy, this.w, this.h, P.list.length, T, cut.flat(2), xray, edges].join();
    const det = this.app.settings.sim.detail ?? 1, lim = [0.5, 1, 1][det], calm = this.solidKey === key, fast = this.solidFast ??= Math.min(1, this.dpr) * lim, best = Math.min(2.4, this.dpr * (det ? 2 : 1), 3400 / Math.max(this.w, this.h)), scale = calm ? Math.max(fast, Math.min(best, (this.solidAt || fast) * Math.sqrt(1000 / Math.max(1, this.solidMs || 1)))) : fast;
    this.solidKey = key; clearTimeout(this.solidT); if (!calm) this.solidT = setTimeout(() => this.render(), 160);
    const t0 = performance.now(), im = solidImage(b, b.segs, P.list, { xray, edges, M, b: b0, k: this.k, ox: this.ox, oy: this.oy, w: this.w, h: this.h, scale, depth, cut, sync: !calm, colM: hexRgb(C.simStock), colR: hexRgb(C.simRaw || '#c08a5a'), colN: hexRgb(this.app.freshOn(b.loops) ? C.simNew : C.simStock) }); this.solidSoft = !im; if (!im) return b.type === 'rev' && this.drawSoft(b, V, M, sim, T, C);
    this.ctx.imageSmoothingEnabled = true; this.ctx.imageSmoothingQuality = 'high'; this.ctx.drawImage(im, 0, 0, im.width, im.height, 0, 0, this.w, this.h);
    if (!calm) { const ms = this.solidMs = performance.now() - t0; this.solidAt = scale; if (ms > 45) this.solidFast = Math.max(0.25, fast * Math.max(0.6, Math.sqrt(30 / ms))); else if (ms < 14 && fast < Math.min(1.5, this.dpr) * lim) this.solidFast = Math.min(Math.min(1.5, this.dpr) * lim, fast * 1.15); }
    return true;
  }
  // a forgástest körvonala: a sarkok körei és két alkotó (ha a testként rajzolás ki van kapcsolva)
  drawRings(b, V, C) {
    if (b.type === 'ext') return false;
    const ctx = this.ctx, at = (r, z, a) => { const q = V([b.c[0] + r * Math.cos(a), b.c[1] + r * Math.sin(a), z]); return [this.ox + q[0] * this.k, this.oy - q[1] * this.k]; }, line = L => { ctx.beginPath(); L.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.stroke(); };
    ctx.save(); ctx.strokeStyle = C.simText; ctx.lineWidth = 1; ctx.globalAlpha = .4; ctx.setLineDash([4, 4]);
    for (const P of thinTo(b.loops, .05, 40)) { for (const p of P) if (p[0] > 1e-3) line(Array.from({ length: 49 }, (_, k) => at(p[0], p[1], k / 24 * Math.PI))); for (let k = 0; k < 4; k++) line([...P, P[0]].map(p => at(p[0], p[1], k * Math.PI / 2))); }
    ctx.restore(); return true;
  }
  // a kész darab élei a rajzon
  drawModel(ctx, C, r) {
    const A = this.app, m = A.modelOf && !A.settings.view.hideModel && A.modelOf(), M = m && meshOf(m); if (!M) return; const E = edgesOf(M); if (E.length > 40000) return; let o = [0, 0, 0]; if (this.frame === 'mach' && r) { const z = Object.values(r.zero || {}).find(z => z.off); if (z) o = [z.off.x, z.off.y, z.off.z]; }
    const P = p => this.proj([p[0] + o[0], p[1] + o[1], p[2] + o[2]]); ctx.save(); ctx.beginPath(); for (const e of E) { const a = P(e.a), b = P(e.b); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.strokeStyle = C.simModel || '#7fb7ff'; ctx.lineWidth = 1; ctx.globalAlpha = .7; ctx.stroke(); ctx.restore();
  }
  // a tervezőasztal rajza a darab felső síkján
  drawDesk(ctx, C, r) {
    const D = this.app.settings.desk; if (!this.app.settings.view.desk || !D || !D.list || !D.list.length) return; if (!this._dk || this._dk.of !== D.list) this._dk = { of: D.list, L: deskLines(D.list) }; let o = [0, 0, 0]; if (this.frame === 'mach' && r) { const z = Object.values(r.zero || {}).find(z => z.off); if (z) o = [z.off.x, z.off.y, z.off.z]; }
    ctx.save(); ctx.lineJoin = 'round'; ctx.beginPath(); for (const L of this._dk.L) L.forEach((p, i) => { const q = this.proj([p[0] + o[0], p[1] + o[1], o[2]]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); for (const [c, w, a] of [['#14181c', 4, .6], ['#ffe08a', 1.6, 1]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.globalAlpha = a; ctx.stroke(); } ctx.restore();
  }
  // ugyanez testként, grafikus egység (WebGL) nélkül: kevés lapból, a furatok helye sötét körrel
  drawSoft(b, V, M, sim, T, C) {
    const ctx = this.ctx, N = 48, Q = [], cm = hexRgb(C.simStock), cr = hexRgb(C.simRaw || '#c08a5a'), scr = p => { const q = V(p); return [this.ox + q[0] * this.k, this.oy - q[1] * this.k, q[2]]; };
    for (const P of thinTo(b.loops, .05, 60)) {
      const n = P.length; if (n < 3) continue; let ar = 0; for (let i = 0; i < n; i++) { const a = P[i], q = P[(i + 1) % n]; ar += a[0] * q[1] - q[0] * a[1]; } const sg = ar > 0 ? 1 : -1;
      for (let i = 0; i < n; i++) {
        const a = P[i], q = P[(i + 1) % n], l = Math.hypot(q[0] - a[0], q[1] - a[1]); if (l < 1e-6 || a[0] < 1e-6 && q[0] < 1e-6) continue; const nr = (q[1] - a[1]) / l * sg, nz = -(q[0] - a[0]) / l * sg, col = a[2] ? cm : cr;
        for (let k = 0; k < N; k++) {
          const t = (k + .5) / N * 2 * Math.PI, f = [nr * Math.cos(t), nr * Math.sin(t), nz], m = M.map(w => w[0] * f[0] + w[1] * f[1] + w[2] * f[2]); if (m[2] <= 0) continue;
          const p = [[a, k], [q, k], [q, k + 1], [a, k + 1]].map(([u, j]) => scr([b.c[0] + u[0] * Math.cos(j / N * 2 * Math.PI), b.c[1] + u[0] * Math.sin(j / N * 2 * Math.PI), u[1]])), s = Math.min(1.15, .32 + .16 * m[1] + .78 * Math.max(0, -.34 * m[0] + .73 * m[1] + .59 * m[2]) + .2 * Math.max(0, .86 * m[0] + .5 * m[2]));
          Q.push({ p, z: p.reduce((x, w) => x + w[2], 0) / 4, c: `rgb(${col.map(v => Math.min(255, Math.round(v * s))).join()})` });
        }
      }
    }
    for (const it of sim.items) if (it.hole && it.t1 <= T) {   // a furat pereme ott, ahol a tengelye kilép az anyagból
      const { p, d, r } = it.hole, L = Math.hypot(b.box[1] - b.box[0], b.box[3] - b.box[2], b.box[5] - b.box[4]); let h = -1; for (let j = 0; j <= 400; j++) if (inBase(b, p.map((v, i) => v + d[i] * L * j / 400))) h = L * (j + .5) / 400; if (h < 0) continue;
      const w = Math.abs(d[2]) < .9 ? [0, 0, 1] : [1, 0, 0], x = (a, q) => [a[1] * q[2] - a[2] * q[1], a[2] * q[0] - a[0] * q[2], a[0] * q[1] - a[1] * q[0]], u0 = x(d, w), ul = Math.hypot(...u0), u = u0.map(v => v / ul), v = x(d, u); if (M[2][0] * d[0] + M[2][1] * d[1] + M[2][2] * d[2] <= 0) continue;
      const R = Array.from({ length: 24 }, (_, k) => scr(p.map((c, i) => c + d[i] * h + r * (u[i] * Math.cos(k / 12 * Math.PI) + v[i] * Math.sin(k / 12 * Math.PI))))); Q.push({ p: R, z: R[0][2] + L * .02 + r, c: `rgb(${cm.map(c => Math.round(c * .3)).join()})` });
    }
    Q.sort((x, y) => x.z - y.z); ctx.save(); ctx.lineWidth = .7; ctx.lineJoin = 'round'; for (const q of Q) { ctx.fillStyle = ctx.strokeStyle = q.c; ctx.beginPath(); q.p.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); ctx.closePath(); ctx.fill(); ctx.stroke(); } ctx.restore(); return true;
  }
  drawRodX(C, s, P) {
    if (!(s.d > 0 && s.x1 > s.x0)) return; const ctx = this.ctx, ring = (x, R) => Array.from({ length: 49 }, (_, k) => P(x, s.cy + R * Math.cos(k / 24 * Math.PI), s.cz + R * Math.sin(k / 24 * Math.PI))), path = L => { ctx.beginPath(); L.forEach((p, i) => (i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]))); };
    const E = [ring(s.x0, s.d / 2), ring(s.x1, s.d / 2)], hull = convexHull(E.flat()); ctx.save(); ctx.strokeStyle = ctx.fillStyle = C.simText; ctx.lineWidth = 1;
    ctx.globalAlpha = .08; path(hull); ctx.closePath(); ctx.fill(); ctx.globalAlpha = .4; ctx.setLineDash([4, 4]); path(hull); ctx.closePath(); ctx.stroke(); for (const L of E) { path(L); ctx.stroke(); }
    if (s.hd > 0) for (const x of [s.x0, s.x1]) { path(ring(x, s.hd / 2)); ctx.stroke(); }
    const e = (s.x1 - s.x0) * .1; ctx.setLineDash([12, 4, 2, 4]); path([P(s.x0 - e, s.cy, s.cz), P(s.x1 + e, s.cy, s.cz)]); ctx.stroke(); ctx.restore();
  }
  // maró nyersdarab: téglatest vagy függőleges henger, furattal (G54-hez képest; gépi nézetben a G54 eltolásával)
  drawMillStock(C, r) {
    const s = millDef(this.app.blankDef().b, this.app.kinRel()); if (!s) return;
    const H = +s.h, zt = +s.z || 0; if (!(H > 0)) return;
    let off = [0, 0, 0];
    if (this.frame === 'mach') { const z = r && r.zero && (r.zero.G54 || Object.values(r.zero)[0]); if (z && z.off) off = [z.off.x || 0, z.off.y || 0, z.off.z || 0]; }
    const P = (x, y, z) => this.proj([x + off[0], y + off[1], z + off[2]]);
    const N = 48; let outer, cx, cy;
    if (s.shape === 'xrod') return this.drawRodX(C, s, P);
    if (s.shape === 'plan') { const ctx = this.ctx; ctx.save(); ctx.strokeStyle = C.simText; ctx.lineWidth = 1; ctx.globalAlpha = .5; ctx.setLineDash([4, 4]); ctx.beginPath(); for (const L of planLoops(s)) { for (const z of [zt, zt - H]) { L.forEach((p, i) => { const q = P(p[0], p[1], z); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); } for (let i = 0; i < L.length; i += Math.max(1, Math.ceil(L.length / 24))) { const a = P(L[i][0], L[i][1], zt), c = P(L[i][0], L[i][1], zt - H); ctx.moveTo(a[0], a[1]); ctx.lineTo(c[0], c[1]); } } ctx.stroke(); ctx.restore(); return; }
    if (s.shape === 'box') {
      const x0 = Math.min(+s.x0, +s.x1), x1 = Math.max(+s.x0, +s.x1), y0 = Math.min(+s.y0, +s.y1), y1 = Math.max(+s.y0, +s.y1);
      if (!(x1 > x0 && y1 > y0)) return;
      outer = [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]; cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    } else {
      const R = +s.d / 2; if (!(R > 0)) return; cx = +s.cx || 0; cy = +s.cy || 0;
      outer = []; for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2; outer.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); }
    }
    const top = outer.map(([x, y]) => P(x, y, zt)), bot = outer.map(([x, y]) => P(x, y, zt - H));
    const ctx = this.ctx; ctx.save(); ctx.strokeStyle = C.simText; ctx.fillStyle = C.simText; ctx.lineWidth = 1;
    const hull = convexHull(top.concat(bot));
    ctx.globalAlpha = .08; ctx.beginPath(); hull.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = .4; ctx.setLineDash([4, 4]);
    for (const L of [top, bot]) { ctx.beginPath(); L.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.stroke(); }
    if (s.shape === 'box') for (let k = 0; k < 4; k++) { ctx.beginPath(); ctx.moveTo(top[k][0], top[k][1]); ctx.lineTo(bot[k][0], bot[k][1]); ctx.stroke(); }
    else { ctx.beginPath(); hull.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])); ctx.closePath(); ctx.stroke(); }
    // furat
    const hd = +s.hd;
    if (hd > 0) {
      const hx = s.hx != null ? +s.hx : cx, hy = s.hy != null ? +s.hy : cy, R = hd / 2;
      ctx.globalAlpha = .55; ctx.setLineDash([2, 3]);
      for (const z of [zt, zt - H]) { ctx.beginPath(); for (let k = 0; k <= N; k++) { const a = k / N * Math.PI * 2, q = P(hx + R * Math.cos(a), hy + R * Math.sin(a), z); if (k) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); } ctx.stroke(); }
    }
    ctx.restore();
  }
  drawTriad(o, C, label) {
    const ctx = this.ctx; const p0 = this.proj(o); const L = 40 / this.k;
    const ax = [[[o[0] + L, o[1], o[2]], '#ff5252', 'X'], [[o[0], o[1] + L, o[2]], '#69f0ae', 'Y'], [[o[0], o[1], o[2] + L], '#40c4ff', 'Z']];
    ctx.save(); ctx.lineWidth = 1.5; ctx.font = '10px sans-serif';
    for (const [p, c, n] of ax) { const q = this.proj(p); ctx.strokeStyle = c; ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.lineTo(q[0], q[1]); ctx.stroke(); ctx.fillText(n, q[0] + 2, q[1] - 2); }
    // nullpont jel
    const R = 9; ctx.strokeStyle = C.measure; ctx.globalAlpha = .35; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(p0[0], p0[1], R + 4, 0, 7); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.strokeStyle = C.zero; ctx.fillStyle = C.zero; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p0[0], p0[1], R, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.arc(p0[0], p0[1], R, -Math.PI / 2, 0); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(p0[0], p0[1]); ctx.arc(p0[0], p0[1], R, Math.PI / 2, Math.PI); ctx.closePath(); ctx.fill();
    ctx.font = 'bold 11px sans-serif'; ctx.fillText(label + '  X0 Y0 Z0', p0[0] + 14, p0[1] + 18);
    ctx.restore();
  }
  dot(x, y, c) { const ctx = this.ctx; ctx.save(); ctx.fillStyle = c; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); ctx.stroke(); ctx.restore(); }
  boxArea() { return { top: this.w < 520 ? 42 : 52, padBelow: 160, round: true, right: () => true, y: (k, h) => this.h - h - (this.w < 700 ? 44 : 10) }; }
  box(lines, x, y, C, alt, near) {
    if (!near && this.info.fixed) return this.info.add(lines, 'M', alt);
    const ctx = this.ctx; ctx.save();
    const small = this.w < 520; ctx.font = (small ? '10px ' : '11px ') + this.app.theme.font;
    const lh = small ? 12 : 14, padX = small ? 4 : 6;
    const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + padX * 2, h = lines.length * lh + 8;
    let bx = x + 18, by = alt ? y + 14 : y - h - 18;
    bx = Math.max(4, Math.min(this.w - w - 46, bx)); by = Math.max(52, Math.min(this.h - h - 4, by));
    bubble(ctx, this.app.theme, bx, by, w, h, { alt, tip: [x, y], line: alt ? 0 : h });
    ctx.globalAlpha = 1; ctx.fillStyle = C.boxText; lines.forEach((l, i) => ctx.fillText(l, bx + padX, by + 4 + lh * (i + .8)));
    ctx.restore();
  }
  drawMeasure(C) {
    if (!this.measure.length) return;
    const ctx = this.ctx; const P = this.measure.map(m => this.proj(m.w));
    ctx.save(); ctx.strokeStyle = C.measure; ctx.lineWidth = 1.5;
    if (this.app.mode === 'zero' && this.frame !== 'mach') { const o = this.proj([0, 0, 0]); ctx.setLineDash([5, 3]); ctx.beginPath(); ctx.moveTo(o[0], o[1]); ctx.lineTo(P[0][0], P[0][1]); ctx.stroke(); ctx.setLineDash([]); }
    if (P.length === 2) { ctx.beginPath(); ctx.moveTo(P[0][0], P[0][1]); ctx.lineTo(P[1][0], P[1][1]); ctx.stroke(); }
    ctx.restore();
    for (const q of P) this.dot(q[0], q[1], C.measure);
    const last = P[P.length - 1];
    this.box(this.app.millMeasureLines(this.measure, this.app.mode), last[0], last[1], C, true, true);
  }
}

// csúcs és teljes átmérő közti magasság (fúró / letörő / gömb / sarokrádiusz)
export { toolProfile };
export function tipLength(ti) { const pr = toolProfile(ti), R = Math.max(...pr.map(q => q[1])); return pr.find(q => q[1] >= R - 1e-9)[0]; }

function convexHull(P) {
  const pts = P.map(p => [p[0], p[1]]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (pts.length < 3) return pts;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = []; for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  const up = []; for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  up.pop(); lo.pop(); return lo.concat(up);
}
export { PRESETS as MILL_PRESETS, f3 };
