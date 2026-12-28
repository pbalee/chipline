// Mart darab metszete: sík a nevezetes síkok mentén, a Z körül elforgatva és eltolva, vagy kivágott negyed. A sávja a rajz alatt van.
import { toLocal } from '../cnc/millstock.js';
const RAD = Math.PI / 180, rnd = v => Math.round(v * 1000) / 1000, norm = a => ((a % 360) + 360) % 360, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const CUTS = [['xz', 'Elöl (XZ sík)'], ['yz', 'Oldalt (YZ sík)'], ['xy', 'Felül (XY sík)'], ['q', 'Negyed kivágva']];
const boxOf = b => b.wbox || b.box, mid = b => { const B = boxOf(b); return b.type === 'rev' && !b.perm ? [b.c[0], b.c[1], (B[4] + B[5]) / 2] : [(B[0] + B[1]) / 2, (B[2] + B[3]) / 2, (B[4] + B[5]) / 2]; };
// a metszősík iránya: turn = teljes elfordulás a Z körül (0: XZ sík, 90: YZ sík); m = merre nő az Eltolás
const turn = c => (c.k === 'yz' ? 90 : 0) + (+c.ang || 0);
const along = c => { if (c.k === 'xy') return [0, 0, 1]; const a = turn(c) * RAD, s = c.k === 'yz' ? 1 : -1; return [s * Math.sin(a), -s * Math.cos(a), 0]; };
export const cutPos = (c, base) => { if (!Number.isFinite(c.pos)) return dot(along(c), mid(base)); const [a, b] = cutRange(c, base); return Math.max(a, Math.min(b, c.pos)); };
export function cutRange(c, base) { const m = along(c), B = boxOf(base), V = []; for (let i = 0; i < 8; i++) V.push(dot(m, [B[i & 1], B[2 + (i >> 1 & 1)], B[4 + (i >> 2)]])); return [Math.min(...V), Math.max(...V)]; }
// az elvett térrész: minden síknál dot(n, p) > c; a darab számolási rendszerében
export function cutPlanes(c, base) {
  if (!c || !c.k) return []; const a = turn(c) * RAD, L = [];
  if (c.k === 'q') { const o = mid(base), f = c.flip ? -1 : 1; for (const n of [[f * Math.sin(a), -f * Math.cos(a), 0], [f * Math.cos(a), f * Math.sin(a), 0]]) L.push([n, dot(n, o)]); }
  else { const m = along(c), p = cutPos(c, base), s = (c.k === 'xz' ? -1 : 1) * (c.flip ? -1 : 1); L.push([m.map(v => v * s), p * s]); }
  return L.map(([n, k]) => [toLocal(base, n).map(v => v + 0), k]);
}
// a következő furat: forgástestnél a síkot a furat szögébe forgatja, másnál a furat közepére tolja
export function nextHole(c, sim, T = Infinity) {
  const b = sim.base, rev = b.type === 'rev' && !b.perm, o = mid(b), H = sim.items.filter(i => i.hole && i.t1 <= T).map(i => { const p = i.hole.p; return b.perm ? [p[2], p[0], p[1]] : p; }); if (!H.length || c.k === 'xy') return null;
  const uniq = (V, e) => V.sort((x, y) => x - y).filter((v, i, A) => !i || v - A[i - 1] > e);
  if (rev) { const A = uniq(H.filter(p => Math.hypot(p[0] - o[0], p[1] - o[1]) > .5).map(p => rnd(norm(Math.atan2(p[1] - o[1], p[0] - o[0]) / RAD))), .3); if (!A.length) return null; const t = norm(turn(c)), g = A.find(v => v > t + .3) ?? A[0]; let ang = rnd(g - (c.k === 'yz' ? 90 : 0)); if (ang > 180) ang -= 360; if (ang <= -180) ang += 360; return { ang: rnd(ang), pos: null }; }
  if (c.k === 'q') return null; const m = along(c), P = uniq(H.map(p => rnd(dot(m, p))), .05), v = cutPos(c, b); return { pos: P.find(x => x > v + .05) ?? P[0] };
}

export class MillCut {
  constructor(app) { this.app = app; this.el = null; this.h = 0; }
  get c() { return this.app.settings.view.mcut || null; }
  // csak marón, testként látszó darabnál
  get can() { const A = this.app; return A.isMill() && !A.isMT() && !A.settings.view.hideStock && A.settings.view.solid !== false && !!A.millSolid(); }
  get on() { return !!(this.c && this.c.k) && this.can; }
  set(k) { const v = this.app.settings.view; v.mcut = k ? { ...(this.c || {}), k, pos: null, ang: this.c && this.c.k === k ? this.c.ang : 0 } : null; this.show(); this.app.shell.updateCube(); if (k && this.app.mview.solidSoft) this.app.shell.toast('A metszethez a gép grafikus gyorsítása (WebGL) kell, ez itt most nem érhető el.'); }
  items() { const k = this.on ? this.c.k : ''; return [{ n: 'Egész darab', on: !k, run: () => this.set(null) }, ...CUTS.map(([q, n], i) => ({ n: 'Metszet: ' + n[0].toLowerCase() + n.slice(1), sep: i ? 0 : 1, on: k === q, run: () => this.set(q) }))]; }
  planes(base) { return this.on ? cutPlanes(this.c, base) : []; }
  // merőleges ránézés a metszett felületre
  face() {
    const c = this.c, w = this.app.mview; if (!c) return; if (c.k === 'xy') w.setPreset(c.flip ? 'bottom' : 'top'); else { const t = c.k === 'q' ? turn(c) + 45 : turn(c), y = norm(-(t + (c.flip ? 180 : 0)) + 180) - 180; w.setPreset('front'); w.yaw = y; if (c.k === 'q') w.pitch = -62; w.preset = c.k !== 'q' && !y ? 'front' : 'free'; w.fit(); }
    this.app.shell.updateCube();
  }
  show() {
    const A = this.app; if (!this.on || A.mode === 'edit') { if (this.el) { this.el.remove(); this.el = null; } return this.fit(); }
    const host = document.getElementById('simArea'), sim = A.millSolid(), c = this.c; let el = this.el;
    if (!el) {
      el = this.el = document.createElement('div'); el.className = 'pe-bar cut-bar';
      el.addEventListener('input', e => { const f = e.target.dataset.c; if (!f || f === 'k') return; const v = parseFloat(e.target.value.replace(',', '.')); if (!Number.isFinite(v)) return; this.put(f, e.target.type === 'range' && f === 'ang' ? this.snap(v) : v, e.target); });
      el.addEventListener('change', e => { if (e.target.dataset.c === 'k') this.set(e.target.value); else this.fill(); });
      el.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.type === 'text') { e.preventDefault(); e.target.blur(); } });
      el.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; const q = b.dataset.a; if (q === 'end') return this.set(null); if (q === 'face') return this.face(); if (q === 'flip') { this.c.flip = !this.c.flip; return this.draw(); } const n = nextHole(this.c, A.millSolid(), A.time + 1e-6) || nextHole(this.c, A.millSolid()); if (!n) return A.shell.toast('Ebben az irányban nincs furat a programban.'); Object.assign(this.c, n); this.fill(); this.draw(); });
    }
    if (el.previousElementSibling !== host) host.after(el);
    const B = (a, t, tt = '') => `<button type="button" data-a="${a}" title="${tt}">${t}</button>`, F = (f, t, r) => `<label class="cut-f"><span data-t="${f}">${t}</span><input type="range" data-c="${f}" min="${r[0]}" max="${r[1]}" step="${r[2]}" aria-label="${t}"><input type="text" inputmode="decimal" data-c="${f}" autocomplete="off" aria-label="${t}"></label>`, R = cutRange(c, sim.base), d = R[1] - R[0];
    el.innerHTML = `<div class="pe-r"><span class="cut-a"><select data-c="k" aria-label="Metszősík">${CUTS.map(([k, n]) => `<option value="${k}" ${k === c.k ? 'selected' : ''}>${n}</option>`).join('')}</select></span><span class="cut-s">${c.k === 'q' ? '' : F('pos', 'Hely', [rnd(R[0]), rnd(R[1]), d > 400 ? 1 : d > 40 ? .5 : .1])}${c.k === 'xy' ? '' : F('ang', 'Szög °', [-180, 180, 1])}</span><span class="cut-a">${c.k === 'xy' ? '' : B('hole', 'Köv. furat', 'A sík a következő furat közepén megy át')}${B('flip', 'Másik fele', 'A darab másik felét vágja le')}${B('face', 'Szembe', 'Merőleges ránézés a metszetre')}</span><span class="pe-gap"></span>${B('end', A.shell.phone ? '✕' : 'Metszet ki', 'Metszet kikapcsolása: újra az egész darab látszik')}</div>`;
    this.fill(); this.fit(); this.draw();
  }
  snap(v) { const s = Math.round(v / 45) * 45; return Math.abs(v - s) <= 3 ? s : v; }
  put(f, v, from) { this.c[f] = f === 'ang' ? Math.max(-360, Math.min(360, v)) : v; if (f === 'ang' && this.app.millSolid()) this.c.pos = null; this.fill(from); this.draw(); }
  fill(from) {
    const el = this.el, s = this.app.millSolid(), c = this.c; if (!el || !s || !c) return; const p = rnd(cutPos(c, s.base)), R = cutRange(c, s.base), t = el.querySelector('[data-t=pos]'); if (t) t.textContent = c.k === 'xy' ? 'Z' : +c.ang ? 'Eltolás' : c.k === 'yz' ? 'X' : 'Y';
    el.querySelectorAll('input[data-c]').forEach(i => { if (i === from) return; if (i.dataset.c === 'pos' && i.type === 'range') { i.min = rnd(R[0]); i.max = rnd(R[1]); } i.value = i.dataset.c === 'pos' ? p : +c.ang || 0; });
  }
  fit() { const h = this.el ? this.el.offsetHeight : 0; if (h === this.h) return; this.h = h; this.app.visibleViews().forEach(v => v.resize()); }
  draw() { this.app.mview.render(); }
}
