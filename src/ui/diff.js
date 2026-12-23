// Soronkénti összehasonlítás két NC program között (LCS alapú)

export function normalizeLine(s, o) {
  let t = s.replace(/\r/g, '');
  if (o.ignoreComments) t = t.replace(/\([^)]*\)?/g, '').replace(/;.*$/, '');
  if (o.ignoreN) t = t.replace(/^\s*\/?\s*N\d+\s*/i, '');
  if (o.ignoreSpace) t = t.replace(/\s+/g, '').toUpperCase();
  else t = t.replace(/\s+$/, '');
  return t;
}

// Eredmény: sorok listája { type: 'eq'|'chg'|'del'|'ins', a, b } (a/b: 0-tól számolt sorindex vagy null)
export function diffLines(textA, textB, o = {}) {
  const A = textA.split('\n'), B = textB.split('\n');
  if (A.length && A[A.length - 1] === '') A.pop();
  if (B.length && B[B.length - 1] === '') B.pop();
  const na = A.map(l => normalizeLine(l, o)), nb = B.map(l => normalizeLine(l, o));
  // üres sorok kihagyása opcionálisan
  const keepA = [], keepB = [];
  na.forEach((l, i) => { if (!(o.ignoreEmpty && l === '')) keepA.push(i); });
  nb.forEach((l, i) => { if (!(o.ignoreEmpty && l === '')) keepB.push(i); });
  const a = keepA.map(i => na[i]), b = keepB.map(i => nb[i]);
  const n = a.length, m = b.length;
  // közös eleje / vége
  let pre = 0; while (pre < n && pre < m && a[pre] === b[pre]) pre++;
  let suf = 0; while (suf < n - pre && suf < m - pre && a[n - 1 - suf] === b[m - 1 - suf]) suf++;
  const ops = [];
  for (let i = 0; i < pre; i++) ops.push(['eq', i, i]);
  const a0 = pre, a1 = n - suf, b0 = pre, b1 = m - suf;
  const N = a1 - a0, M = b1 - b0;
  if (N * M > 16e6) {
    // nagyon nagy eltérő rész: egyszerű soronkénti párosítás
    for (let k = 0; k < Math.max(N, M); k++) {
      const i = a0 + k, j = b0 + k;
      if (k < N && k < M) ops.push([a[i] === b[j] ? 'eq' : 'chg', i, j]);
      else if (k < N) ops.push(['del', i, null]); else ops.push(['ins', null, j]);
    }
  } else if (N || M) {
    const W = M + 1;
    const L = new Uint32Array((N + 1) * W);
    for (let i = N - 1; i >= 0; i--) for (let j = M - 1; j >= 0; j--) {
      L[i * W + j] = a[a0 + i] === b[b0 + j] ? L[(i + 1) * W + j + 1] + 1 : Math.max(L[(i + 1) * W + j], L[i * W + j + 1]);
    }
    let i = 0, j = 0; const mid = [];
    while (i < N || j < M) {
      if (i < N && j < M && a[a0 + i] === b[b0 + j]) { mid.push(['eq', a0 + i, b0 + j]); i++; j++; }
      else if (j < M && (i >= N || L[i * W + j + 1] >= L[(i + 1) * W + j])) { mid.push(['ins', null, b0 + j]); j++; }
      else { mid.push(['del', a0 + i, null]); i++; }
    }
    // egymás melletti törlés+beszúrás blokkok párosítása módosításként
    for (let k = 0; k < mid.length;) {
      if (mid[k][0] === 'eq') { ops.push(mid[k]); k++; continue; }
      const dels = [], ins = [];
      while (k < mid.length && mid[k][0] !== 'eq') { (mid[k][0] === 'del' ? dels : ins).push(mid[k]); k++; }
      const c = Math.min(dels.length, ins.length);
      for (let q = 0; q < c; q++) ops.push(['chg', dels[q][1], ins[q][2]]);
      for (let q = c; q < dels.length; q++) ops.push(dels[q]);
      for (let q = c; q < ins.length; q++) ops.push(ins[q]);
    }
  }
  for (let k = 0; k < suf; k++) ops.push(['eq', n - suf + k, m - suf + k]);
  // vissza az eredeti sorindexekre
  const rows = ops.map(([type, i, j]) => ({ type, a: i == null ? null : keepA[i], b: j == null ? null : keepB[j] }));
  const stats = { chg: 0, del: 0, ins: 0, eq: 0 };
  rows.forEach(r => stats[r.type]++);
  return { rows, A, B, stats, same: stats.chg + stats.del + stats.ins === 0 };
}

// Soron belüli eltérés: közös eleje/vége, a közepe kiemelve
export function inlineDiff(x, y) {
  let p = 0; while (p < x.length && p < y.length && x[p] === y[p]) p++;
  let s = 0; while (s < x.length - p && s < y.length - p && x[x.length - 1 - s] === y[y.length - 1 - s]) s++;
  return { a: [x.slice(0, p), x.slice(p, x.length - s), x.slice(x.length - s)], b: [y.slice(0, p), y.slice(p, y.length - s), y.slice(y.length - s)] };
}
