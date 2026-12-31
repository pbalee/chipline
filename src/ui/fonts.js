// Telepített betűtípusok a gravírozáshoz: a neveik listája, és egy szövegsor körvonala.
// A sort a rendszer rajzolja ki nagyban, a körvonalát a képből vonallá alakító számítás adja, ezért bármilyen telepített betű jó, betűolvasó könyvtár nélkül.
import { contours, centerlines, fit } from '../cnc/imgtrace.js';
import { setFontLine, setLineWidth, clearText } from '../cnc/engrave.js';
const COMMON = ['Arial', 'Arial Black', 'Bahnschrift', 'Calibri', 'Cambria', 'Cantarell', 'Comic Sans MS', 'Consolas', 'Courier New', 'DejaVu Sans', 'DejaVu Sans Mono', 'DejaVu Serif', 'Droid Sans', 'Fira Code', 'Fira Sans', 'Franklin Gothic Medium', 'Georgia', 'Helvetica', 'Impact', 'JetBrains Mono', 'Liberation Mono', 'Liberation Sans', 'Liberation Serif', 'Noto Sans', 'Noto Serif', 'Open Sans', 'Oxanium', 'Palatino Linotype', 'Roboto', 'Roboto Condensed', 'Segoe Print', 'Segoe Script', 'Segoe UI', 'Tahoma', 'Times New Roman', 'Trebuchet MS', 'Ubuntu', 'Verdana'], GENERIC = { 'sans-serif': 'Talpatlan (rendszer)', serif: 'Talpas (rendszer)', monospace: 'Írógép (rendszer)', cursive: 'Kézírás (rendszer)' };
// a programhoz csomagolt betűk (SIL Open Font License)
const OWN = { Caveat: 'Kézírás: Caveat', 'Dancing Script': 'Kézírás: Dancing Script', 'Great Vibes': 'Díszes kézírás: Great Vibes' }, ready = new Set();
export const isScript = f => !!OWN[f];
export const needFonts = L => [...new Set(L.map(t => t.f).filter(f => OWN[f] && !ready.has(f)))];
export async function loadFonts(L) { for (const f of L) { try { for (const w of ['', 'bold ']) await document.fonts.load(`${w}72px "${f}"`, 'aáőűŐŰ'); } catch { /* */ } ready.add(f); } cache.clear(); clearText(); }
let list = null, full = false; const files = new Set(); let cv = null; const ctx = () => (cv ||= document.createElement('canvas')).getContext('2d', { willReadFrequently: true });
const css = f => (GENERIC[f] ? f : `"${f}"`), known = new Map();
export const fontLabel = f => (f ? OWN[f] || GENERIC[f] || f : 'Egyvonalas (beépített)');
// megvan-e a betűtípus a gépen: más szélességű-e, mint a két tartalék
export function hasFont(f) { if (!f || OWN[f] || GENERIC[f] || files.has(f)) return true; if (known.has(f)) return known.get(f); const x = ctx(), t = 'mmmMWQgűőil@1lI', w = s => { x.font = `72px ${s}`; return x.measureText(t).width; }, ok = ['monospace', 'serif', 'sans-serif'].some(g => Math.abs(w(`"${f}", ${g}`) - w(g)) > .01) || !!(list && list.includes(f)); known.set(f, ok); return ok; }
// a nevek; a böngésző egyszer engedélyt kérhet hozzá, ezért kattintásra hívódik
export async function fontNames() {
  if (!list || !full) { const S = new Set(); try { if (window.cncNative && window.cncNative.listFonts) for (const n of await window.cncNative.listFonts()) S.add(n); } catch { /* */ } try { if (window.queryLocalFonts) for (const f of await window.queryLocalFonts()) S.add(f.family); } catch { /* nem engedélyezte vagy nem támogatott */ } full = S.size > 0; if (!full) for (const n of COMMON) if (hasFont(n)) S.add(n); list = [...S].filter(n => !/^\./.test(n)).sort((a, b) => a.localeCompare(b, 'hu')); known.clear(); }
  return { names: ['', ...Object.keys(OWN), ...files, ...Object.keys(GENERIC), ...list.filter(n => !OWN[n])], full };
}
export async function addFontFile(file) { const n = file.name.replace(/\.[^.]*$/, '').replace(/["\\]/g, '').slice(0, 80) || 'Betű'; let f; try { f = await new FontFace(n, await file.arrayBuffer()).load(); } catch { throw new Error('Ezt a betűfájlt nem tudom megnyitni. TTF, OTF vagy WOFF kell.'); } document.fonts.add(f); files.add(n); known.delete(n); cache.clear(); clearText(); return n; }

const cache = new Map();
// egy sor körvonala egységnyi nagybetű-magassággal, alapvonaltól felfelé
export function fontLine(line, t) {
  const mid = t.m === 'mid', cap = mid ? 240 : Math.max(160, Math.min(700, Math.round(t.h / .02 / 40) * 40)), key = [mid ? 1 : 0, t.f, t.b ? 1 : 0, t.i ? 1 : 0, t.sp || 0, cap, line].join('|'); if (cache.has(key)) return cache.get(key); const x = ctx(), face = (px, sp) => { x.font = `${t.i ? 'italic ' : ''}${t.b ? 'bold ' : ''}${px}px ${css(t.f)}, sans-serif`; x.letterSpacing = `${sp}px`; x.fontKerning = 'normal'; x.textBaseline = 'alphabetic'; x.textAlign = 'left'; };
  face(200, 0); const H = x.measureText('H').actualBoundingBoxAscent || 145; let c = cap; face(200 * c / H, (t.sp || 0) * c); let m = x.measureText(line); if (m.width > 14000) { c = Math.max(40, c * 14000 / m.width); face(200 * c / H, (t.sp || 0) * c); m = x.measureText(line); }
  let r = { P: [], w: Math.max(0, m.width / c - (t.sp || 0)) }; if (line.trim()) {
    const l = Math.ceil(Math.max(0, m.actualBoundingBoxLeft)) + 4, a = Math.ceil(m.actualBoundingBoxAscent) + 4, w = Math.ceil(l + Math.max(m.width, m.actualBoundingBoxRight)) + 6, h = Math.ceil(a + Math.max(0, m.actualBoundingBoxDescent)) + 5; cv.width = w; cv.height = h; face(200 * c / H, (t.sp || 0) * c); x.fillStyle = '#000'; x.fillText(line, l, a); const d = x.getImageData(0, 0, w, h).data, g = new Float32Array(w * h); for (let i = 0; i < g.length; i++) g[i] = 255 - d[i * 4 + 3];
    r = { ...r, P: (mid ? centerlines(g, w, h, 127.5, false, true) : contours(g, w, h, 127.5)).filter(s => s.p.length > (mid ? 2 : 5)).map(s => fit(s, mid ? .7 : .45)).map(s => ({ c: s.c, p: s.p.map(p => [(p[0] - l) / c, (a - p[1]) / c, ...(p[2] ? [-p[2]] : [])]) })) }; cv.width = cv.height = 1;
  }
  if (cache.size > 300) cache.delete(cache.keys().next().value); cache.set(key, r); return r;
}
// egy sor szélessége egységnyi nagybetűvel, rajzolás nélkül (tördeléshez)
const widths = new Map(); export function lineWidth(line, t) { const k = [t.f, t.b ? 1 : 0, t.i ? 1 : 0, t.sp || 0, ready.has(t.f), line].join('|'); if (widths.has(k)) return widths.get(k); const x = ctx(); x.font = `${t.i ? 'italic ' : ''}${t.b ? 'bold ' : ''}200px ${css(t.f)}, sans-serif`; x.fontKerning = 'normal'; x.letterSpacing = '0px'; const H = x.measureText('H').actualBoundingBoxAscent || 145; x.letterSpacing = `${(t.sp || 0) * H}px`; const v = Math.max(0, x.measureText(line).width / H - (t.sp || 0)); if (widths.size > 3000) widths.clear(); widths.set(k, v); return v; }
setFontLine(fontLine); setLineWidth(lineWidth);
