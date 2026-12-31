// Képlet kiértékelése a számológépnek és a számmezőknek; a szögek fokban. Saját értelmező, nincs eval.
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
