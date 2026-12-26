// Rajzvászon. Telefonon, táblagépen a processzor rajzol rá, nem a grafikus egység: egyes telefonok megjelenítője nagy rajznál
// a friss kép helyett régit vagy üreset mutatott (villogás, fehér felület). Ekkora vásznon ez is elég gyors.
export const COARSE = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
export const ctx2d = cv => cv.getContext('2d', COARSE ? { willReadFrequently: true } : undefined);
// a szakasz képernyőre eső része, vagy null: nagyításnál a messze kilógó (szaggatott) vonalak ne terheljék a rajzolást
export function onScreen(p, q, w, h, m = 20) {
  let a = 0, b = 1; const dx = q[0] - p[0], dy = q[1] - p[1]; for (const [d, s] of [[-dx, p[0] + m], [dx, w + m - p[0]], [-dy, p[1] + m], [dy, h + m - p[1]]]) { if (Math.abs(d) < 1e-9) { if (s < 0) return null; } else { const t = s / d; if (d < 0) a = Math.max(a, t); else b = Math.min(b, t); } }
  return a < b ? [[p[0] + dx * a, p[1] + dy * a], [p[0] + dx * b, p[1] + dy * b]] : null;
}
