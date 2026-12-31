// A nyersdarab szövege a beállítólapra: fajta és méret (rúd, cső, hasáb, henger, alakos előgyártmány)
import { blankLoops, planLoops } from './blank.js';
const v = x => { const n = parseFloat(String(x ?? '').replace(',', '.')); return Number.isFinite(n) ? n : 0; }, f = x => String(+x.toFixed(2)), O = x => 'Ø' + f(x);

// az éppen érvényes nyersdarab: { kind, … } vagy rajzolt alak (kind nélkül), vagy null
export function currentBlank(app) {
  if (app.blankDef) { const b = app.blankDef().b; return b && b.kind !== 'none' ? b : null; }
  const m = app.machine(), s = m.mstock || {}, t = m.mt || {}, st = app.stock();
  if (app.isMT()) return v(t.stockD) > 0 && v(t.stockL) > 0 ? { kind: 'rod', d: t.stockD, l: t.stockL, di: t.stockDi } : null;
  if (app.isMill()) return s.shape && s.shape !== 'none' ? { ...s, kind: s.shape } : null;
  return st ? { kind: 'rod', d: st.R * 2, di: st.Ri * 2, l: st.z1 - st.z0 } : null;
}
export function blankLabel(b) {
  if (!b) return '';
  if (!b.kind) {
    const P = blankLoops(b).flat(); if (!P.length) return 'alakos előgyártmány';
    const z = P.map(p => p[1]); return `alakos előgyártmány, legnagyobb mérete ${O(2 * Math.max(...P.map(p => Math.abs(p[0]))))} × ${f(Math.max(...z) - Math.min(...z))} mm`;
  }
  if (b.kind === 'plan') { const P = planLoops(b).flat(), w = i => f(Math.max(...P.map(p => p[i])) - Math.min(...P.map(p => p[i]))); return P.length ? `rajzolt alakú lap, befoglaló mérete ${w(0)} × ${w(1)} × ${f(v(b.h))} mm` : ''; }
  const d = v(b.d);
  if (b.kind === 'box') { const x = Math.abs(v(b.x1) - v(b.x0)), y = Math.abs(v(b.y1) - v(b.y0)), h = v(b.h); return x && y && h ? `hasáb, ${f(x)} × ${f(y)} × ${f(h)} mm${v(b.hd) > 0 ? `, furat ${O(v(b.hd))}` : ''}` : ''; }
  const l = b.kind === 'xrod' ? Math.abs(v(b.x1) - v(b.x0)) : b.kind === 'cyl' ? v(b.h) : v(b.l), di = b.kind === 'cyl' ? v(b.hd) : v(b.di);
  if (!(d > 0 && l > 0)) return '';
  return b.kind === 'cyl' ? `henger, ${O(d)} × ${f(l)} mm${di > 0 ? `, furat ${O(di)}` : ''}` : di > 0 ? `cső, ${O(d)} / ${O(di)} × ${f(l)} mm` : `rúd, ${O(d)} × ${f(l)} mm`;
}
// a lapra kerülő sor: [felirat, szöveg] vagy null
export function materialRow(app, mat) { const t = String(mat || '').trim(), b = blankLabel(currentBlank(app)); return t || b ? [t ? 'Alapanyag' : 'Nyersdarab', [t, b].filter(Boolean).join(', ')] : null; }
