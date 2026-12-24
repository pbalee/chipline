// Halvány segédrács a szimulációs nézetekhez: a képernyő közepén a legerősebb, a szélek felé elhalványul.
// toScreen(u, v) -> [x, y] a rács síkjának pontjait vetíti; range: { u0, u1, v0, v1 } mm-ben; pxPerMm a lépték.
const AUTO = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];

export function gridStep(setting, pxPerMm) {
  if (setting === 'auto' || !(+setting > 0)) return AUTO.find(s => s * pxPerMm >= 32) || 1000;
  let s = +setting;
  while (s * pxPerMm < 5 && s < 1e4) s *= 10;   // túl sűrű lenne: tízszeres
  return s;
}

export function drawGrid(ctx, { w, h, toScreen, range, step, color }) {
  const { u0, u1, v0, v1 } = range;
  const nU = Math.floor(u1 / step) - Math.ceil(u0 / step), nV = Math.floor(v1 / step) - Math.ceil(v0 / step);
  if (!(nU >= 0 && nV >= 0) || nU + nV > 1200) return false;
  // elhalványulás a szélek felé: sugárirányú átmenet mint vonalszín
  const R = Math.hypot(w, h) / 2;
  const mk = (a) => { const g = ctx.createRadialGradient(w / 2, h / 2, R * 0.15, w / 2, h / 2, R); g.addColorStop(0, rgba(color, a)); g.addColorStop(0.7, rgba(color, a * 0.45)); g.addColorStop(1, rgba(color, 0)); return g; };
  ctx.save(); ctx.lineWidth = 1; ctx.setLineDash([]);
  for (const major of [false, true]) {
    ctx.strokeStyle = mk(major ? 0.28 : 0.12); ctx.beginPath();
    for (let i = Math.ceil(u0 / step); i <= Math.floor(u1 / step); i++) {
      if ((i % 5 === 0) !== major) continue;
      const [x0, y0] = toScreen(i * step, v0), [x1, y1] = toScreen(i * step, v1); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    }
    for (let j = Math.ceil(v0 / step); j <= Math.floor(v1 / step); j++) {
      if ((j % 5 === 0) !== major) continue;
      const [x0, y0] = toScreen(u0, j * step), [x1, y1] = toScreen(u1, j * step); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
    }
    ctx.stroke();
  }
  ctx.restore();
  return true;
}
// a rács lépésének felirata a bal alsó sarokban
export function gridLabel(ctx, h, step, color, x = 8) {
  ctx.save(); ctx.font = '11px sans-serif'; ctx.fillStyle = rgba(color, 0.6);
  ctx.fillText(`rács: ${fmtStep(step)} mm (vastag: ${fmtStep(step * 5)} mm)`, x, h - 27);   // a legalsó sor a nézet / revolver feliratáé
  ctx.restore();
}
const fmtStep = s => String(Math.round(s * 1000) / 1000).replace('.', ',');
function rgba(c, a) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  if (!m) return `rgba(255,255,255,${a})`;
  const n = parseInt(m[1], 16); return `rgba(${n >> 16 & 255},${n >> 8 & 255},${n & 255},${a})`;
}
