// Célkereszt méréshez és a kontúr kijelöléséhez (egér, toll): a kéz kurzor helyett vékony, teljes szélességű szálkereszt, külön rétegen,
// hogy mozgatáskor ne kelljen az egész pályát újrarajzolni. Kattintás előtt mutatja, melyik pontra ugrik.
import { ctx2d } from './ctx2d.js';
import { bubble } from './infobox.js';
export class Crosshair {
  constructor(view) {
    this.v = view; this.p = null; this.free = false;
    const cv = view.cv, ov = this.ov = document.createElement('canvas'); ov.className = 'xhair hidden'; cv.after(ov);
    const move = e => { if (e.pointerType === 'touch') { this.p = null; } else { const r = cv.getBoundingClientRect(); this.p = [e.clientX - r.left, e.clientY - r.top]; this.free = e.shiftKey; } this.update(); };
    cv.addEventListener('pointermove', move); cv.addEventListener('pointerdown', move);
    cv.addEventListener('pointerleave', () => { this.p = null; this.update(); });
    const key = e => { if (e.key === 'Shift' && this.p) { this.free = e.type === 'keydown'; this.update(); } };
    window.addEventListener('keydown', key); window.addEventListener('keyup', key);
  }
  // point: pont mérése; seg: a kontúr első / utolsó eleme; hover: sima nézet, csak az egér alatti elem emelkedik ki
  get kind() { const a = this.v.app; return a.mode === 'measure' || a.mode === 'zero' ? 'point' : a.cof && a.cof.picking ? 'seg' : 'hover'; }
  update() {
    const k = this.kind, cl = this.v.cv.classList; cl.toggle('measuring', k !== 'hover'); if (k !== 'hover') cl.remove('onpath');
    const show = !!this.p && !(k === 'hover' && (this.v.app.playing || this.v.pointers.size || (this.v.app.pe && this.v.app.pe.drag))); this.ov.classList.toggle('hidden', !show); if (!show) cl.remove('onpath');
    if (!show || this.req) return;
    this.req = requestAnimationFrame(() => { this.req = 0; if (this.p) this.draw(); });
  }
  draw() {
    const v = this.v, ov = this.ov, dpr = v.dpr || 1, W = v.w, H = v.h, C = v.app.theme.colors, [x, y] = this.p;
    if (ov.width !== Math.round(W * dpr) || ov.height !== Math.round(H * dpr)) { ov.width = Math.round(W * dpr); ov.height = Math.round(H * dpr); ov.style.width = W + 'px'; ov.style.height = H + 'px'; }
    const c = ctx2d(ov); c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, W, H);
    const kind = this.kind, s = kind === 'point' ? v.hoverInfo(x, y, this.free) : { lines: [] };
    if (kind !== 'point') {
      const h = v.hitEntry(x, y, 12), q = kind === 'seg' ? v.app.cof.pickInfo(h) : { ok: true };
      if (kind === 'hover') v.cv.classList.toggle('onpath', !!h);
      if (h && q.ok) {
        c.strokeStyle = C.measure; c.lineWidth = kind === 'seg' ? 5 : 4; c.globalAlpha = kind === 'seg' ? 0.8 : 0.45; c.lineJoin = c.lineCap = 'round'; c.beginPath();
        for (const P of h.pts) P.forEach((a, i) => (i ? c.lineTo(a[0], a[1]) : c.moveTo(a[0], a[1]))); c.stroke(); c.globalAlpha = 1; c.lineCap = 'butt';
        if (kind === 'seg') { const last = h.pts[h.pts.length - 1]; s.kind = 'end'; s.at = q.end ? last[last.length - 1] : h.pts[0][0]; }
      }
      if (kind === 'hover') return;
      s.lines = q.lines;
    }
    // fél képpontra igazított, egy képpont vastag szálak; középen rés, hogy a pont ne legyen takarva
    const X = Math.floor(x) + 0.5, Y = Math.floor(y) + 0.5, G = 9;
    c.strokeStyle = C.simText || '#fff'; c.lineWidth = 1; c.globalAlpha = 0.7;
    c.beginPath(); c.moveTo(0, Y); c.lineTo(X - G, Y); c.moveTo(X + G, Y); c.lineTo(W, Y); c.moveTo(X, 0); c.lineTo(X, Y - G); c.moveTo(X, Y + G); c.lineTo(X, H); c.stroke();
    c.globalAlpha = 1; c.fillStyle = C.simText || '#fff'; c.fillRect(X - 0.5, Y - 0.5, 1, 1);
    // a pont, amit a kattintás kijelöl: négyzet = végpont, kör = nullpont vagy ívközép, rombusz = a pályán
    if (s.kind) {
      const [a, b] = s.at; c.strokeStyle = C.measure; c.lineWidth = 2; c.beginPath();
      if (s.kind === 'end') c.rect(a - 6, b - 6, 12, 12); else if (s.kind === 'on') { c.moveTo(a, b - 7); c.lineTo(a + 7, b); c.lineTo(a, b + 7); c.lineTo(a - 7, b); c.closePath(); } else c.arc(a, b, 7, 0, 7);
      c.stroke();
    }
    // első pont után: élő vonal a leendő második pontig
    if (s.from) { c.strokeStyle = C.measure; c.lineWidth = 1; c.setLineDash([5, 4]); c.beginPath(); c.moveTo(...s.from); c.lineTo(...s.at); c.stroke(); c.setLineDash([]); }
    c.font = '11px ' + v.app.theme.font; const w = Math.max(...s.lines.map(l => c.measureText(l).width)) + 12, h = s.lines.length * 14 + 6;
    const bx = x + 16 + w > W - 4 ? x - 16 - w : x + 16, by = y - 16 - h < 56 ? y + 16 : y - 16 - h;
    if (v.app.theme.balloon) bubble(c, v.app.theme, bx, by, w, h); else { c.globalAlpha = 0.92; c.fillStyle = C.boxBg; c.fillRect(bx, by, w, h); } c.globalAlpha = 1; c.fillStyle = C.boxText; s.lines.forEach((l, i) => c.fillText(l, bx + 6, by + 14 + i * 14));
  }
}
export const kindOf = label => (/^végpont/.test(label) ? 'end' : /^(nullpont|ívközép)/.test(label) ? 'mid' : /^pályán/.test(label) ? 'on' : null);
