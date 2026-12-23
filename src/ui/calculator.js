// Hagyományos számológép: kifejezés, előzmény, memória; a szögek fokban (mint a vezérlőn).
// A kiértékelő saját (nincs eval), a felülettől független.

const FN = { sin: x => Math.sin(x * Math.PI / 180), cos: x => Math.cos(x * Math.PI / 180), tan: x => (Math.abs(Math.cos(x * Math.PI / 180)) < 1e-12 ? NaN : Math.tan(x * Math.PI / 180)), asin: x => Math.asin(x) * 180 / Math.PI, acos: x => Math.acos(x) * 180 / Math.PI, atan: x => Math.atan(x) * 180 / Math.PI, '√': Math.sqrt };

/** Kifejezés értéke. Műveletek: + − × ÷ ^ (zárójel), √ sin cos tan asin acos atan, π, Ans. Hibánál kivételt dob. */
export function calcEval(src, ans = 0) {
  const s = String(src).replace(/\s/g, '').replace(/,/g, '.').replace(/[×*]/g, '*').replace(/[÷:]/g, '/').replace(/[−–]/g, '-').replace(/sqrt/gi, '√');
  const tok = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|asin|acos|atan|sin|cos|tan|Ans|pi|π|[√()+\-*/^²%]/gi) || [];
  if (tok.join('').length !== s.length) throw new Error('Ismeretlen jel');
  let i = 0;
  const peek = () => tok[i];
  const isStart = t => t !== undefined && (/^[\d.]/.test(t) || t === '(' || t === '√' || /^[a-zπ]/i.test(t));
  const sum = () => {
    let v = term();
    while (peek() === '+' || peek() === '-') {
      const op = tok[i++], n = i, r = term();
      // 200 + 10% = 220 (mint egy asztali számológépen)
      const x = tok[i - 1] === '%' && i - n === 2 ? v * r : r;
      v = op === '+' ? v + x : v - x;
    }
    return v;
  };
  const term = () => { let v = pow(); for (;;) { const t = peek(); if (t === '*') { i++; v *= pow(); } else if (t === '/') { i++; const d = pow(); if (d === 0) throw new Error('Nullával nem lehet osztani'); v /= d; } else if (isStart(t)) v *= pow(); else return v; } };
  const pow = () => { if (peek() === '-') { i++; return -pow(); } if (peek() === '+') { i++; return pow(); } const v = post(); if (peek() === '^') { i++; return v ** pow(); } return v; };
  const post = () => { let v = atom(); for (;;) { if (peek() === '²') { i++; v *= v; } else if (peek() === '%') { i++; v /= 100; } else return v; } };
  const atom = () => {
    const t = tok[i++];
    if (t === undefined) throw new Error('Hiányos');
    if (/^[\d.]/.test(t)) return parseFloat(t);
    if (t === '(') { const v = sum(); if (peek() === ')') i++; else if (peek() !== undefined) throw new Error('Hibás zárójel'); return v; }
    const k = t.toLowerCase();
    if (k === 'π' || k === 'pi') return Math.PI;
    if (k === 'ans') return ans;
    if (FN[k]) { const v = FN[k](post()); if (!Number.isFinite(v)) throw new Error('Nem számolható'); return v; }
    throw new Error('Hibás kifejezés');
  };
  if (!tok.length) return 0;
  const v = sum();
  if (i < tok.length) throw new Error('Hibás kifejezés');
  if (!Number.isFinite(v)) throw new Error('Nem számolható');
  return v;
}
export const calcFmt = v => { const r = Math.abs(v) < 1e-10 ? 0 : +v.toPrecision(12); return Math.abs(r) >= 1e12 || (r !== 0 && Math.abs(r) < 1e-6) ? r.toExponential(6) : String(+r.toFixed(8)); };

const KEYS = [
  ['MC', 'mc', 'f'], ['MR', 'mr', 'f'], ['M+', 'mp', 'f'], ['M−', 'mm', 'f'], ['⌫', 'del', 'f'],
  ['sin', 'sin(', 'f'], ['cos', 'cos(', 'f'], ['tan', 'tan(', 'f'], ['√', '√(', 'f'], ['x²', '²', 'f'],
  ['7'], ['8'], ['9'], ['÷', '÷', 'o'], ['(', '(', 'f'],
  ['4'], ['5'], ['6'], ['×', '×', 'o'], [')', ')', 'f'],
  ['1'], ['2'], ['3'], ['−', '−', 'o'], ['%', '%', 'f'],
  ['0'], ['.'], ['Ans', 'Ans', 'f'], ['+', '+', 'o'], ['=', 'eq', 'eq'],
];
const LABEL = { mc: 'Memória törlése', mr: 'Memória beírása', mp: 'Memóriához adás', mm: 'Memóriából levonás', del: 'Törlés', eq: 'Egyenlő' };

/** A számológép felépítése a megadott elembe. insert(szöveg): beszúrás a programba */
export function mountCalculator(root, app, insert) {
  const st = app.settings.calc || (app.settings.calc = { mem: 0, ans: 0, hist: [] });
  root.innerHTML = `<div class="calc">
    <div class="calc-hist" aria-label="Előzmények"></div>
    <input class="calc-in" aria-label="Kifejezés" autocomplete="off" spellcheck="false" ${app.shell.touch ? 'inputmode="none"' : ''}>
    <div class="calc-out" aria-live="polite"></div>
    <div class="calc-keys">${KEYS.map(([l, v, c]) => `<button type="button" class="${c || ''}" data-v="${v || l}" ${LABEL[v] ? `aria-label="${LABEL[v]}" title="${LABEL[v]}"` : ''}>${l}</button>`).join('')}</div>
    <div class="calc-foot"><button type="button" data-v="clr">Törlés</button><button type="button" data-v="ins">Eredmény beszúrása a programba</button></div></div>`;
  const inp = root.querySelector('.calc-in'), out = root.querySelector('.calc-out'), hist = root.querySelector('.calc-hist');
  let fresh = false;
  const val = () => (inp.value.trim() ? calcEval(inp.value, st.ans) : st.ans);
  const show = () => {
    let r = '', bad = false;
    try { r = inp.value.trim() ? '= ' + calcFmt(val()) : ''; } catch (e) { bad = true; r = e.message; }
    out.textContent = r; out.classList.toggle('bad', bad);
    root.querySelector('[data-v=mr]').classList.toggle('on', !!st.mem);
  };
  const drawHist = () => { hist.innerHTML = ''; for (const h of st.hist.slice(-12)) { const b = document.createElement('button'); b.type = 'button'; b.textContent = `${h.e} = ${h.r}`; b.onclick = () => { inp.value = h.e; fresh = false; show(); inp.focus(); }; hist.append(b); } hist.scrollTop = 1e6; };
  const put = t => {
    // eredmény után: szám új számolást kezd, műveleti jel az eredménnyel folytat
    if (fresh) { inp.value = /^[+−×÷²%^]/.test(t) ? inp.value : ''; inp.selectionStart = inp.value.length; fresh = false; }
    const a = inp.selectionStart ?? inp.value.length, b = inp.selectionEnd ?? a;
    inp.value = inp.value.slice(0, a) + t + inp.value.slice(b); inp.focus(); inp.setSelectionRange(a + t.length, a + t.length); show();
  };
  const eq = () => {
    if (!inp.value.trim()) return;
    try { const v = val(), r = calcFmt(v); st.hist.push({ e: inp.value, r }); st.hist = st.hist.slice(-40); st.ans = v; inp.value = r.replace('-', '−'); fresh = true; drawHist(); out.textContent = ''; out.classList.remove('bad'); app.saveSettings(); }
    catch (e) { out.textContent = e.message; out.classList.add('bad'); }
  };
  const act = v => {
    try {
      if (v === 'eq') return eq();
      if (v === 'clr') { inp.value = ''; fresh = false; show(); return inp.focus(); }
      if (v === 'del') { fresh = false; const a = inp.selectionStart, b = inp.selectionEnd; const m = /(asin\(|acos\(|atan\(|sin\(|cos\(|tan\(|√\(|Ans|.)$/.exec(inp.value.slice(0, a)); const n = a === b ? (m ? m[0].length : 0) : 0; inp.value = inp.value.slice(0, a - n) + inp.value.slice(b); inp.focus(); inp.setSelectionRange(a - n, a - n); return show(); }
      if (v === 'mc') st.mem = 0; else if (v === 'mp') st.mem += val(); else if (v === 'mm') st.mem -= val();
      else if (v === 'mr') return put(calcFmt(st.mem));
      else if (v === 'ins') return insert(calcFmt(val()));
      else return put(v);
      show(); app.saveSettings();
    } catch (e) { out.textContent = e.message; out.classList.add('bad'); }
  };
  root.querySelectorAll('[data-v]').forEach(b => { b.onpointerdown = e => e.preventDefault(); b.onclick = () => act(b.dataset.v); });
  inp.addEventListener('input', () => { fresh = false; show(); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === '=') { e.preventDefault(); eq(); }
    else if (e.key === '*') { e.preventDefault(); put('×'); } else if (e.key === '/') { e.preventDefault(); put('÷'); } else if (e.key === '-') { e.preventDefault(); put('−'); } else if (e.key === '+') { e.preventDefault(); put('+'); } else if (e.key === ',') { e.preventDefault(); put('.'); }
    else if (/^\d$/.test(e.key) && fresh) { e.preventDefault(); put(e.key); }
  });
  drawHist(); show();
  return inp;
}
