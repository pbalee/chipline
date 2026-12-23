// Fanuc Custom Macro B kifejezés-kiértékelő
// Kifejezések: #változók, [ ], + - * / MOD, EQ NE GT LT GE LE, AND OR XOR,
// SIN COS TAN ASIN ACOS ATAN SQRT ABS ROUND FIX FUP LN EXP, ATAN[a]/[b]

const FUNCS = new Set(['SIN', 'COS', 'TAN', 'ASIN', 'ACOS', 'ATAN', 'SQRT', 'ABS', 'ROUND', 'FIX', 'FUP', 'LN', 'EXP', 'BIN', 'BCD']);
const RAD = Math.PI / 180;

export class ExprError extends Error {}

// Tokenizál egy szóközmentes, nagybetűs kifejezés-szöveget
export function tokenize(src) {
  const t = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t') { i++; continue; }
    if ('[]+-*/=,'.includes(c)) { t.push({ k: 'op', v: c }); i++; continue; }
    if (c === '#') { t.push({ k: 'hash' }); i++; continue; }
    if (/[0-9.]/.test(c)) {
      let j = i;
      while (j < src.length && /[0-9.]/.test(src[j])) j++;
      t.push({ k: 'num', v: parseFloat(src.slice(i, j)) });
      i = j; continue;
    }
    if (/[A-Z]/.test(c)) {
      let j = i;
      while (j < src.length && /[A-Z]/.test(src[j])) j++;
      t.push({ k: 'id', v: src.slice(i, j) });
      i = j; continue;
    }
    throw new ExprError('Ismeretlen karakter: ' + c);
  }
  return t;
}

// Parser: tokenekből AST
export class ExprParser {
  constructor(tokens) { this.t = tokens; this.p = 0; }
  peek() { return this.t[this.p]; }
  next() { return this.t[this.p++]; }
  isOp(v) { const x = this.peek(); return x && x.k === 'op' && x.v === v; }
  isId(v) { const x = this.peek(); return x && x.k === 'id' && x.v === v; }
  expect(v) {
    if (!this.isOp(v)) throw new ExprError('Várt: ' + v);
    this.p++;
  }
  parse() { return this.orExpr(); }
  orExpr() {
    let a = this.andExpr();
    while (this.isId('OR') || this.isId('XOR')) {
      const op = this.next().v; const b = this.andExpr();
      a = { op, a, b };
    }
    return a;
  }
  andExpr() {
    let a = this.cmpExpr();
    while (this.isId('AND')) { this.next(); a = { op: 'AND', a, b: this.cmpExpr() }; }
    return a;
  }
  cmpExpr() {
    let a = this.addExpr();
    const x = this.peek();
    if (x && x.k === 'id' && ['EQ', 'NE', 'GT', 'LT', 'GE', 'LE'].includes(x.v)) {
      this.next(); a = { op: x.v, a, b: this.addExpr() };
    }
    return a;
  }
  addExpr() {
    let a = this.mulExpr();
    while (this.isOp('+') || this.isOp('-')) { const op = this.next().v; a = { op, a, b: this.mulExpr() }; }
    return a;
  }
  mulExpr() {
    let a = this.unary();
    while (this.isOp('*') || this.isOp('/') || this.isId('MOD') || this.isId('AND_')) {
      const op = this.next().v; a = { op, a, b: this.unary() };
    }
    return a;
  }
  unary() {
    if (this.isOp('-')) { this.next(); return { op: 'neg', a: this.unary() }; }
    if (this.isOp('+')) { this.next(); return this.unary(); }
    return this.primary();
  }
  primary() {
    const x = this.peek();
    if (!x) throw new ExprError('Hiányos kifejezés');
    if (x.k === 'num') { this.next(); return { num: x.v }; }
    if (x.k === 'hash') { this.next(); return { v: this.primary() }; }
    if (x.k === 'op' && x.v === '[') {
      this.next(); const e = this.orExpr(); this.expect(']'); return e;
    }
    if (x.k === 'id' && FUNCS.has(x.v)) {
      this.next(); this.expect('['); const e = this.orExpr();
      if (x.v === 'ATAN' && this.isOp(',')) { this.next(); const e2 = this.orExpr(); this.expect(']'); return { fn: 'ATAN2', a: e, b: e2 }; }
      this.expect(']');
      // ATAN[a]/[b]
      if (x.v === 'ATAN' && this.isOp('/') && this.t[this.p + 1] && this.t[this.p + 1].k === 'op' && this.t[this.p + 1].v === '[') {
        this.next(); this.next(); const e2 = this.orExpr(); this.expect(']');
        return { fn: 'ATAN2', a: e, b: e2 };
      }
      return { fn: x.v, a: e };
    }
    throw new ExprError('Váratlan elem: ' + (x.v ?? x.k));
  }
}

export function parseExpr(src) {
  const p = new ExprParser(tokenize(src));
  const e = p.parse();
  if (p.p !== p.t.length) throw new ExprError('Fölösleges elemek a kifejezés végén');
  return e;
}

// Kiértékelés. vars: { get(n), set(n,v) }; null = üres (#0)
export function evalExpr(e, vars) {
  if (e.num !== undefined) return e.num;
  if (e.v) {
    const n = evalExpr(e.v, vars);
    return vars.get(Math.round(n ?? 0));
  }
  if (e.fn) {
    const a = num(evalExpr(e.a, vars));
    switch (e.fn) {
      case 'SIN': return Math.sin(a * RAD);
      case 'COS': return Math.cos(a * RAD);
      case 'TAN': return Math.tan(a * RAD);
      case 'ASIN': return Math.asin(a) / RAD;
      case 'ACOS': return Math.acos(a) / RAD;
      case 'ATAN': return Math.atan(a) / RAD;
      case 'ATAN2': { let d = Math.atan2(a, num(evalExpr(e.b, vars))) / RAD; if (d < 0) d += 360; return d; }
      case 'SQRT': return Math.sqrt(a);
      case 'ABS': return Math.abs(a);
      case 'ROUND': return Math.sign(a) * Math.round(Math.abs(a));
      case 'FIX': return Math.trunc(a) === a ? a : (a >= 0 ? Math.floor(a) : Math.ceil(a));
      case 'FUP': return a >= 0 ? Math.ceil(a) : Math.floor(a);
      case 'LN': return Math.log(a);
      case 'EXP': return Math.exp(a);
      default: return a;
    }
  }
  if (e.op === 'neg') return -num(evalExpr(e.a, vars));
  const A = evalExpr(e.a, vars), B = evalExpr(e.b, vars);
  switch (e.op) {
    case '+': return num(A) + num(B);
    case '-': return num(A) - num(B);
    case '*': return num(A) * num(B);
    case '/': if (num(B) === 0) throw new ExprError('Nullával osztás'); return num(A) / num(B);
    case 'MOD': return num(A) % num(B);
    case 'EQ': return eqv(A, B) ? 1 : 0;
    case 'NE': return eqv(A, B) ? 0 : 1;
    case 'GT': return num(A) > num(B) ? 1 : 0;
    case 'LT': return num(A) < num(B) ? 1 : 0;
    case 'GE': return num(A) >= num(B) ? 1 : 0;
    case 'LE': return num(A) <= num(B) ? 1 : 0;
    case 'AND': return (num(A) && num(B)) ? 1 : 0;
    case 'OR': return (num(A) || num(B)) ? 1 : 0;
    case 'XOR': return (!!num(A) !== !!num(B)) ? 1 : 0;
  }
  throw new ExprError('Ismeretlen művelet: ' + e.op);
}

function num(x) { return x == null ? 0 : x; }
function eqv(a, b) {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  return Math.abs(a - b) < 1e-9;
}

// Kifejezés visszaírása szöveggé (a kiértékelő ablakhoz)
export function exprToString(e) {
  if (!e) return '';
  if (e.num !== undefined) return e.raw ?? String(e.num);
  if (e.v) return e.v.num !== undefined ? '#' + e.v.num : '#[' + exprToString(e.v) + ']';
  if (e.fn === 'ATAN2') return 'ATAN[' + exprToString(e.a) + ']/[' + exprToString(e.b) + ']';
  if (e.fn) return e.fn + '[' + exprToString(e.a) + ']';
  if (e.op === 'neg') return '-' + wrap(e.a);
  const sp = /^[A-Z]+$/.test(e.op) ? ' ' + e.op + ' ' : e.op;
  return wrap(e.a) + sp + wrap(e.b);
}
function wrap(e) { return e && e.op && e.op !== 'neg' ? '[' + exprToString(e) + ']' : exprToString(e); }
// Részkifejezések (belülről kifelé), amelyekben változó vagy függvény van
export function subExprs(e, out = []) {
  if (!e || e.num !== undefined) return out;
  if (e.v) { if (e.v.num === undefined) { subExprs(e.v, out); out.push({ e: e.v, label: '#[…] index' }); } return out; }
  if (e.a) subExprs(e.a, out);
  if (e.b) subExprs(e.b, out);
  out.push({ e });
  return out;
}
