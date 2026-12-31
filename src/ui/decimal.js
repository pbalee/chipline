// Számmezők: a tizedesvessző és a tizedespont is jó. A vessző beíráskor ponttá válik, a programszöveget nem érinti.
// A böngésző saját számmezője gépenként mást fogad el, ezért minden számmező szövegmező lesz.
const NUM = 'input[type=number], input[inputmode=decimal], input[inputmode=numeric], input[data-num]';
import { mathFields } from './mathfield.js';
export const fixDecimal = s => String(s).replace(/,/g, '.');
const prep = root => {
  for (const i of [...(root.matches(NUM) ? [root] : []), ...root.querySelectorAll(NUM)]) {
    if (i.dataset.num) continue; i.dataset.num = '1'; if (i.getAttribute('inputmode') === 'numeric') i.dataset.int = '1'; if (i.type !== 'number') continue;
    const int = i.step === '1'; i.type = 'text'; i.dataset.spin = '1'; i.inputMode = int ? 'numeric' : 'decimal'; i.autocomplete = 'off';
  }
};
export function commaDecimals() {
  prep(document.body);
  new MutationObserver(L => { for (const m of L) for (const n of m.addedNodes) if (n.nodeType === 1) prep(n); }).observe(document.body, { childList: true, subtree: true });
  // minden más figyelő előtt: azok már pontot látnak
  addEventListener('input', e => {
    const i = e.target; if (!(i instanceof HTMLInputElement) || !i.dataset.num || !i.value.includes(',')) return;
    const a = i.selectionStart, b = i.selectionEnd; i.value = fixDecimal(i.value); try { i.setSelectionRange(a, b); } catch { /* */ }
  }, true);
  mathFields();
  // a nyilak továbbra is léptetnek
  addEventListener('keydown', e => {
    const i = e.target; if (!(i instanceof HTMLInputElement) || !i.dataset.spin || e.defaultPrevented || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    const v = i.value.trim() === '' ? 0 : +i.value; if (!Number.isFinite(v)) return; e.preventDefault();
    let n = +(v + (e.key === 'ArrowUp' ? 1 : -1)).toFixed(6); if (i.min !== '') n = Math.max(n, +i.min); if (i.max !== '') n = Math.min(n, +i.max);
    i.value = String(n); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true }));
  });
}
