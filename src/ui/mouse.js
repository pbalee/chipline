// melyik egérgomb forgat a rajzon: alapból a jobb; „cad” módban a lenyomott görgő, és a jobb gomb is mozgat, mint a bal
export const MOUSE = [['', 'Jobb gomb: forgatás'], ['cad', 'Jobb gomb: mozgatás, lenyomott görgő: forgatás']];
export const turnBtn = app => (app.settings.view.mouse === 'cad' ? 1 : 2);
// a lenyomott görgő a böngészőben görgetne vagy beillesztene, ez itt nem kell
export const noWheelClick = cv => { for (const t of ['mousedown', 'auxclick']) cv.addEventListener(t, e => { if (e.button === 1) e.preventDefault(); }); };
// dupla kattintás a forgató gombbal: illesztés, mint az Illesztés gomb. Az első kattintásra nyílt helyi menü bezárul
export const turnDouble = v => {
  const cv = v.cv; let down = null, last = null, eat = 0; const near = (a, e) => a && Math.hypot(a.x - e.clientX, a.y - e.clientY) < 12;
  cv.addEventListener('pointerdown', e => { down = e.pointerType !== 'touch' && e.button === turnBtn(v.app) ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
  cv.addEventListener('pointerup', e => { last = near(down, e) && performance.now() - down.t < 400 ? { ...down, b: e.button, t: performance.now() } : null; });
  addEventListener('pointerdown', e => {
    if (!last || !cv.isConnected || e.button !== turnBtn(v.app) || e.button !== last.b) return; const ok = performance.now() - last.t < 400 && near(last, e); last = null; if (!ok) return;
    e.preventDefault(); e.stopPropagation(); eat = performance.now(); if (v.app.shell && v.app.shell.closePopups) v.app.shell.closePopups(); v.app.visibleViews().forEach(w => w.fit());
  }, true);
  for (const t of ['contextmenu', 'auxclick', 'mousedown']) addEventListener(t, e => { if (performance.now() - eat < 600 && e.button) { e.preventDefault(); e.stopPropagation(); } }, true);
};
// ---- forgatás a kurzor alatti pont körül ----
// a néző felőli első felület a sugáron (o + t·d, t a néző felé nő); a darab: { loops: [[[r, z], …], …], c: tengely } vagy { box }. keep: ami a metszet után megmaradt
export function rayPart(part, o, d, keep) {
  let best = null; const hit = t => { if (Number.isFinite(t) && (best == null || t > best) && (!keep || keep([0, 1, 2].map(i => o[i] + d[i] * t)))) best = t; };
  if (part.box) { let a = -Infinity, b = Infinity; for (let i = 0; i < 3; i++) { const l = part.box[i * 2], h = part.box[i * 2 + 1]; if (Math.abs(d[i]) < 1e-9) { if (o[i] < l || o[i] > h) return null; continue; } const s = (l - o[i]) / d[i], t = (h - o[i]) / d[i]; a = Math.max(a, Math.min(s, t)); b = Math.min(b, Math.max(s, t)); } if (b > a) { hit(a); hit(b); } return best; }
  const [cx, cy] = part.c || [0, 0], x = o[0] - cx, y = o[1] - cy, z = o[2], aa = d[0] * d[0] + d[1] * d[1], ab = x * d[0] + y * d[1], ac = x * x + y * y;
  for (const P of part.loops) for (let i = 0; i < P.length; i++) {
    const [r0, z0] = P[i], [r1, z1] = P[(i + 1) % P.length], dz = z1 - z0;
    if (Math.abs(dz) < 1e-6) { if (Math.abs(d[2]) < 1e-9) continue; const t = (z0 - z) / d[2], r = Math.hypot(x + d[0] * t, y + d[1] * t); if (r >= Math.min(r0, r1) - 1e-6 && r <= Math.max(r0, r1) + 1e-6) hit(t); continue; }
    const k = (r1 - r0) / dz, R = r0 + k * (z - z0), A = aa - k * k * d[2] * d[2], B = ab - k * d[2] * R, C = ac - R * R, D = B * B - A * C, ts = Math.abs(A) < 1e-9 ? [-C / (2 * B)] : D < 0 ? [] : [(-B - Math.sqrt(D)) / A, (-B + Math.sqrt(D)) / A];
    for (const t of ts) { const q = z + d[2] * t; if (q >= Math.min(z0, z1) - 1e-6 && q <= Math.max(z0, z1) + 1e-6 && r0 + k * (q - z0) >= 0) hit(t); }
  }
  return best;
}
// a forgáspont jele a rajzon, amíg a gomb le van nyomva
let dot = null;
export function pivotDot(cv, x, y) {
  if (x == null) { if (dot) dot.remove(); return; } const D = cv.ownerDocument; if (!dot || dot.ownerDocument !== D) { dot = D.createElement('div'); dot.style.cssText = 'position:fixed;width:9px;height:9px;margin:-6px 0 0 -6px;border-radius:50%;border:1.5px solid var(--c-uiAccent);background:rgba(255,255,255,.55);pointer-events:none;z-index:40'; }
  const r = cv.getBoundingClientRect(), z = parseFloat(D.documentElement.style.zoom) || 1; dot.style.left = (r.left + x) / z + 'px'; dot.style.top = (r.top + y) / z + 'px'; if (!dot.isConnected) D.body.append(dot);
}
