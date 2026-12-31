// Számolás a számmezőkben: 5-2, 8*2,2, (120-35)/2. Enterre, Tabra vagy a mezőt elhagyva az eredmény kerül be.
// Gépelés közben a mező figyelői már az eredményt látják (az előnézet követi), a befejezetlen képletről nem értesülnek.
import { calcEval } from './calceval.js';
const TIMES = /([\d)])\s*x\s*(?=[\d(.])/gi;
export const isFormula = s => { const t = String(s).trim().replace(/,/g, '.'); return t !== '' && !Number.isFinite(+t) && !/^[-+−–]?[\d.]*$/.test(t) && /[-+*/^()√²%:×÷−–]|\dx\d|pi|π|sqrt|sin|cos|tan/i.test(t) && /^(?:[\d.\s+\-*/^()√²%:×÷−–xπ]|pi|sqrt|a?sin|a?cos|a?tan)+$/i.test(t); };
/** A képlet értéke szövegként (4 tizedes, egész mezőben kerekítve), vagy null, ha hibás vagy befejezetlen */
export const formulaValue = (s, int = false) => { try { const v = calcEval(String(s).replace(TIMES, '$1*')); return String(int ? Math.round(v) : +v.toFixed(4) || 0); } catch { return null; } };
export function mathFields() {
  const was = new WeakMap(), tip = document.createElement('div'); tip.id = 'mathtip'; tip.hidden = true; document.body.append(tip);
  const mine = i => i instanceof HTMLInputElement && i.dataset.num && !i.readOnly, fire = (i, t) => i.dispatchEvent(new Event(t, { bubbles: true }));
  const show = i => {
    const v = formulaValue(i.value, i.dataset.int), host = i.closest('dialog') || document.body, z = parseFloat(document.documentElement.style.zoom) || 1; if (tip.parentNode !== host) host.append(tip);
    tip.textContent = v == null ? '= …' : '= ' + v; tip.hidden = false; const r = i.getBoundingClientRect();
    tip.style.left = tip.style.top = '0px'; const o = tip.getBoundingClientRect(), up = r.top - o.height - 3; tip.style.left = Math.max(2, Math.min(r.left, innerWidth - o.width - 4)) / z - o.left / z + 'px'; tip.style.top = (up > 2 ? up : r.bottom + 3) / z - o.top / z + 'px';
  };
  const take = i => { const v = formulaValue(i.value, i.dataset.int); tip.hidden = true; if (v == null) { i.classList.add('math-bad'); setTimeout(() => i.classList.remove('math-bad'), 900); } i.value = v ?? was.get(i) ?? ''; was.set(i, i.value); fire(i, 'input'); fire(i, 'change'); };
  let live = false;
  const pass = i => { const s = i.value, a = i.selectionStart, b = i.selectionEnd, v = formulaValue(s, i.dataset.int); if (v == null) return; live = true; try { i.value = v; fire(i, 'input'); } finally { live = false; } if (i.isConnected) { i.value = s; try { i.setSelectionRange(a, b); } catch { /* */ } } };
  addEventListener('focusin', e => { if (mine(e.target)) was.set(e.target, e.target.value); }, true);
  addEventListener('input', e => { const i = e.target; if (!mine(i)) return; if (live) return; if (isFormula(i.value)) { e.stopImmediatePropagation(); show(i); pass(i); } else tip.hidden = true; }, true);
  addEventListener('change', e => { if (mine(e.target) && isFormula(e.target.value)) { e.stopImmediatePropagation(); take(e.target); } }, true);
  addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === 'Tab') && mine(e.target) && isFormula(e.target.value)) take(e.target); }, true);
  addEventListener('blur', e => { if (mine(e.target)) { if (isFormula(e.target.value) && e.target.isConnected) take(e.target); tip.hidden = true; } }, true);
}
