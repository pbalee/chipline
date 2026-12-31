// Számbillentyűzet érintőképernyőre: számmezőknél a telefon billentyűzete helyett ez a három sor jön fel, így a mező és a környéke látszik.
const NUM = 'input[type=number], input[inputmode=decimal], input[inputmode=numeric]';
const KEYS = ['(', ')', '+', 'sub', '*', '/', '7', '8', '9', '-', 'del', 'prev', '4', '5', '6', '.', 'clr', 'next', '1', '2', '3', '0', 'os', 'ok'];
const LAND = ['1', '2', '3', '4', '5', '-', '+', 'sub', '(', 'del', 'clr', 'prev', '6', '7', '8', '9', '0', '.', '*', '/', ')', 'os', 'ok', 'next'], OP = { '+': '+', sub: '-', '*': '*', '/': '/' };
const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const FACE = { del: [ico('<path d="M9 5h11v14H9l-6-7zM12 9l5 6M17 9l-5 6"/>'), 'Törlés'], clr: ['C', 'Mező ürítése'], prev: [ico('<path d="M5 15l7-7 7 7"/>'), 'Előző mező'], next: [ico('<path d="M5 9l7 7 7-7"/>'), 'Következő mező'], os: ['Telefoné', 'A telefon billentyűzete'], ok: ['Kész', 'Kész'], '-': ['±', 'Előjel'], '+': ['+', 'Összeadás'], sub: ['−', 'Kivonás'], '*': ['×', 'Szorzás'], '/': ['÷', 'Osztás'], '(': ['(', 'Zárójel nyitása'], ')': [')', 'Zárójel zárása'], '.': [',', 'Tizedesvessző'] };

export class NumPad {
  constructor() {
    const R = this.root = document.createElement('div'); R.id = 'numpad'; R.className = 'hidden'; R.setAttribute('aria-label', 'Számbillentyűzet'); document.body.append(R);
    this.prep(document.body);
    // a később megjelenő mezőknél is még a fókusz előtt le kell tiltani a telefon billentyűzetét
    new MutationObserver(L => { for (const m of L) for (const n of m.addedNodes) if (n.nodeType === 1) this.prep(n); }).observe(document.body, { childList: true, subtree: true });
    document.addEventListener('focusin', e => { const i = e.target; clearTimeout(this.hideT); if (i.matches && i.matches(NUM)) this.prep(i); if (i.matches && i.matches('input[data-np]') && !i.disabled && !i.readOnly) { if (i.inputMode === 'none') this.show(i); } else if (this.inp) this.hideT = setTimeout(() => this.hide(), 260); })   // késve: a billentyűzet eltűnésétől elugrana a gomb a koppintás alól;
    document.addEventListener('focusout', e => { if (e.target !== this.inp) return; this.commit(); clearTimeout(this.hideT); this.hideT = setTimeout(() => { if (document.activeElement !== this.inp) this.hide(); }, 140); }, true);
    R.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation(); const b = e.target.closest('button'); if (!b) return; const k = b.dataset.k; this.stop();
      if (/^(ok|os|next|prev)$/.test(k)) return;   // ezek felengedésre: közben átrendeződhet a képernyő
      this.press(k); if (navigator.vibrate) try { navigator.vibrate(6); } catch { /* */ } if (k === 'del') this.t = setTimeout(() => { this.iv = setInterval(() => this.press('del'), 60); }, 380);
    });
    for (const n of ['pointerup', 'pointercancel', 'pointerleave']) R.addEventListener(n, () => this.stop());
    R.addEventListener('mousedown', e => e.preventDefault());
    R.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); const b = e.target.closest('button'); if (b && (e.detail === 0 || /^(ok|os|next|prev)$/.test(b.dataset.k))) this.press(b.dataset.k); });
  }
  stop() { clearTimeout(this.t); clearInterval(this.iv); }
  prep(root) { for (const i of [...(root.matches(NUM) ? [root] : []), ...root.querySelectorAll(NUM)]) { if (i.dataset.np) continue; i.dataset.np = i.type === 'number' ? 'decimal' : i.inputMode; if (i.type === 'number') i.type = 'text'; i.inputMode = 'none'; } }
  get open() { return !!this.inp; }
  show(i) {
    const R = this.root; this.inp = i; this.dirty = false;
    const host = i.closest('dialog') || document.body; if (R.parentNode !== host) host.append(R);   // párbeszédablaknál csak az ablakon belül kattintható
    const land = innerWidth > innerHeight; R.classList.toggle('wide', land);
    R.innerHTML = (land ? LAND : KEYS).map(k => `<button type="button" tabindex="-1" data-k="${k}" class="${/^\d$/.test(k) ? 'num' : k === 'ok' ? 'pri' : OP[k] || k === '(' || k === ')' ? 'op' : ''}" aria-label="${(FACE[k] || [])[1] || k}">${(FACE[k] || [k])[0]}</button>`).join('');
    R.classList.remove('hidden'); document.documentElement.style.setProperty('--np', R.offsetHeight + 'px'); document.body.classList.add('np-open');
    setTimeout(() => { if (this.inp !== i || document.activeElement !== i) return; try { i.select(); } catch { /* */ } i.scrollIntoView({ block: 'nearest' }); }, 60);
  }
  hide() { if (!this.inp) return; this.stop(); this.inp = null; this.root.classList.add('hidden'); if (this.root.parentNode !== document.body) document.body.append(this.root); document.body.classList.remove('np-open'); }
  // a gombokkal írt érték után a böngésző nem küld „change” eseményt, ezért itt
  commit() { const i = this.inp; if (!i || !this.dirty) return; this.dirty = false; i.dispatchEvent(new Event('change', { bubbles: true })); }
  // a szomszéd mező: táblázatban ugyanabban az oszlopban lép
  go(d) {
    const i = this.inp, host = i.closest('dialog, .eval-panel, .side-panel, #dock, .lt, form') || document.body, col = ['col', 'f'].find(k => i.dataset[k] && i.dataset.i != null && i.closest('table')), all = () => [...host.querySelectorAll(col ? `table input[data-${col}="${i.dataset[col]}"]` : 'input[data-np]')].filter(x => !x.disabled && x.getClientRects().length);
    const at = all().indexOf(i); this.commit(); setTimeout(() => { const n = all()[at + d]; if (n) { n.focus({ preventScroll: true }); n.scrollIntoView({ block: 'nearest' }); } else i.blur(); }, 0);
  }
  press(k) {
    const i = this.inp; if (!i) return;
    if (k === 'ok') { this.commit(); i.blur(); return this.hide(); }
    if (k === 'next' || k === 'prev') return this.go(k === 'next' ? 1 : -1);
    if (k === 'os') { this.commit(); this.hide(); i.blur(); i.inputMode = i.dataset.np === 'none' ? 'text' : i.dataset.np; i.addEventListener('blur', () => { i.inputMode = 'none'; }, { once: true }); setTimeout(() => i.focus(), 40); return; }
    const v = i.value; let a = i.selectionStart ?? v.length, b = i.selectionEnd ?? v.length;
    if (k === 'clr') i.value = '';
    else if (k === 'del') { if (a === b) a = Math.max(0, a - 1); i.setRangeText('', a, b, 'end'); }
    else if (k === '-' && (a !== b || /^-?[\d.,]*$/.test(v))) { if (b - a === v.length && v) { i.value = '-'; } else i.value = v[0] === '-' ? v.slice(1) : '-' + v; i.setSelectionRange(i.value.length, i.value.length); }
    else if (OP[k] && v && a === 0 && b === v.length) { i.value = v + OP[k]; i.setSelectionRange(i.value.length, i.value.length); }   // a kijelölt értékkel számol tovább
    else i.setRangeText(OP[k] || k, a, b, 'end');
    this.dirty = true; i.dispatchEvent(new Event('input', { bubbles: true }));
  }
}
