// Opcionális nyersdarab (eszterga): látható anyagleválasztás és gyorsjárat (G0) a még meglévő anyagba → figyelmeztetés.
// A nyersdarab egy forgástest a munkadarab-koordinátában: külső Ø d, belső Ø di (furat, 0 = tömör),
// a homlok Z-je z, és innen l hosszan a −Z felé tart.
// Anyagleválasztás: ha a szerszámtáblában meg van adva a lapka (opts.shape), annak a körvonala választ le anyagot
// minden előtolásos pontban. Ha nincs, a program nem ismeri a szerszám alakját, ezért minden előtolásos pontban megnézi,
// a mozgásra merőleges két irány közül merre van kevesebb anyag (ott a szabad oldal, ahonnan a szerszám jön),
// és arrafelé egy korlátozott szélességű sávot (alapból 10 mm) leválaszt. Ha mindkét oldalon tömör anyag van
// (fúrás, beszúrás), csak a csúcs helyét veszi el. A pályák egymás mellett így lefedik a leforgácsolt részt.
import { pointOn } from './comp.js';
export function stockOf(m) {
  const s = m && m.stock;
  if (!s || !s.on) return null;
  const d = +s.d, l = +s.l, di = +s.di || 0, z = +s.z || 0;
  if (!(d > 0 && l > 0) || di >= d) return null;
  return { R: d / 2, Ri: Math.max(0, di / 2), z1: z, z0: z - l };
}

// ha a gépnél nincs bekapcsolva: a program fejlécében lévő megjegyzésből, pl. (NYERS D60 X 105) vagy (NYERS D304 X 62 FURAT D100 Z62)
export function stockFromText(text) {
  for (const l of String(text || '').split('\n').slice(0, 30)) {
    const m = /\(\s*NYERS\s*[DØ]\s*([\d.]+)\s*X\s*([\d.]+)([^)]*)\)/i.exec(l); if (!m) continue;
    const di = /FURAT\s*[DØ]\s*([\d.]+)/i.exec(m[3]), z = /(?:^|\s)Z\s*(\d[\d.]*)\s*$/i.exec(m[3]);
    return stockOf({ stock: { on: true, d: +m[1], l: +m[2], di: di ? +di[1] : 0, z: z ? +z[1] : 0 } });
  }
  return null;
}

const isRapid = t => t === 'rapid';

export function checkRapids(trace, st, opts = {}) {
  return checkRapidsMulti([{ side: null, trace }], st, opts);
}
export function checkRapidsMulti(chs, st, opts = {}) {
  const sim = simulateStock(chs, st, opts);
  return sim ? sim.hits : [];
}

// Az anyagleválasztás végigszámolása. Több revolver ugyanazon a darabon: az események az idővonal
// kezdőideje (t0) szerint összefésülve. Visszaad: rács (cellánként a leválasztás ideje, Infinity = megmaradt)
// és a gyorsjáratos ütközések.
export function simulateStock(chs, st, opts = {}) {
  if (!st || !chs.length) return null;
  const span = Math.max(st.R - st.Ri, st.z1 - st.z0);
  let h = opts.cell || Math.max(0.05, span / (opts.div || 600));
  let nr = Math.max(1, Math.ceil((st.R - st.Ri) / h)), nz = Math.max(1, Math.ceil((st.z1 - st.z0) / h));
  while (nr * nz > (opts.max || 600000)) { h *= 1.25; nr = Math.max(1, Math.ceil((st.R - st.Ri) / h)); nz = Math.max(1, Math.ceil((st.z1 - st.z0) / h)); }
  const hr = (st.R - st.Ri) / nr, hz = (st.z1 - st.z0) / nz;
  const T = new Float32Array(nr * nz).fill(Infinity);   // a cella leválasztásának ideje
  // alakos nyersdarab: ami a metszeten kívül van, az sosem volt anyag
  if (st.loops) for (let j = 0; j < nz; j++) {
    const z = st.z0 + (j + 0.5) * hz, xs = [];
    for (const P of st.loops) for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; if ((a[1] <= z) !== (b[1] <= z)) xs.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); }
    xs.sort((a, b) => a - b); let k = 0;
    for (let i = 0; i < nr; i++) { const r = st.Ri + (i + 0.5) * hr; while (k < xs.length && xs[k] <= r) k++; if (!(k & 1)) T[j * nr + i] = -Infinity; }
  }
  const ci = r => Math.floor((r - st.Ri) / hr), cj = z => Math.floor((z - st.z0) / hz);
  const tol = opts.tol ?? 0.05;
  let now = 0;

  const reach = opts.reach ?? 10, probeLen = opts.probe ?? reach, step = Math.min(hr, hz) * 0.5;
  const cellOf = (r, z) => { r = Math.abs(r); const i = ci(r), j = cj(z); return (i < 0 || i >= nr || j < 0 || j >= nz) ? -1 : j * nr + i; };
  const isMat = (r, z) => { const q = cellOf(r, z); return q >= 0 && T[q] === Infinity; };
  const cut = (r, z) => { const q = cellOf(r, z); if (q >= 0 && T[q] === Infinity) T[q] = now; };
  // anyag a (r,z) pontból az (nr_, nz_) irányban, probeLen hosszon (0..1 arány)
  const probe = (r, z, ur, uz) => { let n = 0, m = 0; for (let t = step; t <= probeLen; t += step) { m++; if (isMat(r + ur * t, z + uz * t)) n++; } return m ? n / m : 0; };
  const sweep = (r, z, ur, uz, len) => { for (let t = 0; t <= len; t += step) cut(r + ur * t, z + uz * t); };
  // dr, dz: a mozgás iránya (egységvektor) a pontban
  const remove = (r, z, dr, dz) => {
    if (r < 0) { r = -r; dr = -dr; }                // a tengelyen túl: tükörkép
    cut(r, z);
    const n1r = -dz, n1z = dr;                       // a két normális: (n1r, n1z) és az ellentettje
    const a = probe(r, z, n1r, n1z), b = probe(r, z, -n1r, -n1z);
    if (a === 0 && b === 0) return;                  // levegőben
    if (a > 0.97 && b > 0.97) { sweep(r, z, n1r, n1z, step * 2); sweep(r, z, -n1r, -n1z, step * 2); return; } // tömörben: csak a csúcs
    if (a < b) sweep(r, z, n1r, n1z, reach); else sweep(r, z, -n1r, -n1z, reach);
  };
  // a megadott lapka lenyomata a csúcshoz képest: a teljes felület (mozgás elején) és a körvonala (mozgás közben elég)
  const stamps = new Map();
  const stampOf = poly => {
    if (stamps.has(poly)) return stamps.get(poly);
    const n = poly.length, cr = poly.reduce((a, p) => a + p[0], 0) / n, cz = poly.reduce((a, p) => a + p[1], 0) / n, q = poly.map(p => [p[0] + (cr - p[0]) * 1e-4, p[1] + (cz - p[1]) * 1e-4]);
    const edge = [], full = [], d = Math.min(hr, hz) * 0.5;
    for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n], m = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / d)); for (let k = 0; k < m; k++) edge.push([a[0] + (b[0] - a[0]) * k / m, a[1] + (b[1] - a[1]) * k / m]); }
    const r0 = Math.min(...q.map(p => p[0])), r1 = Math.max(...q.map(p => p[0])), z0 = Math.min(...q.map(p => p[1])), z1 = Math.max(...q.map(p => p[1]));
    for (let z = z0; z <= z1; z += hz) {
      const xs = []; for (let i = 0; i < n; i++) { const a = q[i], b = q[(i + 1) % n]; if ((a[1] <= z) !== (b[1] <= z)) xs.push(a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); }
      xs.sort((a, b) => a - b); for (let i = 0; i + 1 < xs.length; i += 2) for (let r = Math.max(r0, xs[i]); r <= Math.min(r1, xs[i + 1]); r += hr) full.push([r, z]);
    }
    const s = { edge, full: full.concat(edge) }; stamps.set(poly, s); return s;
  };
  const stamp = (pts, r, z) => { for (const p of pts) cut(r + p[0], z + p[1]); };
  const inside = (r, z) => {
    r = Math.abs(r);
    if (r <= st.Ri + tol || r >= st.R - tol || z <= st.z0 + tol || z >= st.z1 - tol) return false;
    // csak ha a pont legalább „deep” mélyen (alapból 1 mm) az anyagban van – a felület menti mozgás nem hiba
    const dp = opts.deep ?? 1;
    return isMat(r, z) && isMat(r + dp, z) && isMat(r - dp, z) && isMat(r, z + dp) && isMat(r, z - dp);
  };
  // gyorsjárat ismert lapkával: a lapka valódi körvonala ér-e legalább „deep” mélyen az anyagba. Az elméleti csúcs (kör és lekerekített lapkánál) a lapkán kívül van, az nem számít
  const cores = new Map(), coreOf = poly => {
    if (cores.has(poly)) return cores.get(poly); const n = poly.length, sg = Math.sign(poly.reduce((a, p, i) => { const q = poly[(i + 1) % n]; return a + p[0] * q[1] - q[0] * p[1]; }, 0)) || 1, B = [0, 1].map(k => Math.max(...poly.map(p => p[k])) - Math.min(...poly.map(p => p[k]))), dp = Math.min(opts.deep ?? 1, Math.min(...B) * 0.3), o = [];
    poly.forEach((a, i) => { const b = poly[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 1e-9) return; const m = Math.max(1, Math.ceil(l / 1)), u = -(b[1] - a[1]) / l * sg * dp, v = (b[0] - a[0]) / l * sg * dp; for (let k = 0; k < m; k++) { const t = (k + .5) / m; o.push([a[0] + (b[0] - a[0]) * t + u, a[1] + (b[1] - a[1]) * t + v]); } });
    const inP = q => { let c = false; for (let i = 0, j = n - 1; i < n; j = i++) if ((poly[i][1] > q[1]) !== (poly[j][1] > q[1]) && q[0] < (poly[j][0] - poly[i][0]) * (q[1] - poly[i][1]) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; }, r = o.filter(inP); cores.set(poly, r); return r;
  };
  const along = (sg, t0, f) => {
    const L = sg.len || Math.hypot(sg.to.r - sg.from.r, sg.to.z - sg.from.z);
    const n = Math.max(1, Math.ceil(L / (Math.min(hr, hz) * 0.5)));
    let dr = 0, dz = 0;
    if (sg.type !== 'arc' && L > 1e-12) { dr = (sg.to.r - sg.from.r) / L; dz = (sg.to.z - sg.from.z) / L; }
    for (let k = 0; k <= n; k++) {
      const u = k / n;
      let p;
      if (sg.type === 'arc') {
        const a = sg.a0 + sg.sweep * u, sgn = sg.sweep >= 0 ? 1 : -1;
        p = { r: sg.c.r + sg.rad * Math.cos(a), z: sg.c.z + sg.rad * Math.sin(a) }; dr = -Math.sin(a) * sgn; dz = Math.cos(a) * sgn;
      } else p = { r: sg.from.r + (sg.to.r - sg.from.r) * u, z: sg.from.z + (sg.to.z - sg.from.z) * u };
      now = t0 + (sg.dur || 0) * u;
      if (f(p, dr, dz) === false) return;
    }
  };

  const hits = [];
  const evs = [];
  for (const c of chs) { let acc = 0; (c.trace || []).forEach((e, idx) => { const t = c.t0 ? c.t0[idx] : acc; acc += e.dur || 0; evs.push({ e, idx, side: c.side, t }); }); }
  if (chs.length > 1) evs.sort((a, b) => a.t - b.t);
  for (const { e, idx, side, t } of evs) {
    // szerszámcsere / várakozás a mozgás előtt (mint a timeline.js-ben)
    let ts = t + Math.max(0, (e.dur || 0) - (e.segs || []).reduce((a, sg) => a + (sg.dur || 0), 0));
    (e.segs || []).forEach((sg, si) => {
      const t0 = ts; ts += sg.dur || 0;
      if (sg.type === 'ref') return;
      if (isRapid(sg.type)) {
        let hit = null; const pf = opts.shape && opts.shape(side, e), o = pf && pf.form ? pf.reduce((m, q) => (q[0] * pf.axis[0] + q[1] * pf.axis[1] < m[0] * pf.axis[0] + m[1] * pf.axis[1] ? q : m)) : [0, 0];   // rajzolt lapkánál a legkiállóbb pontja számít, a bemérési pont mellette is lehet
        const core = pf && !pf.form ? coreOf(pf) : null;
        along(sg, t0, p => { if (core ? core.some(q => isMat(p.r + q[0], p.z + q[1])) : inside(p.r + o[0], p.z + o[1])) { hit = p; return false; } });
        if (hit) hits.push({ side, idx, seg: si, line: e.prog === 0 ? e.line : (e.callLine ?? e.line), at: hit, e });
      } else {
        const poly = opts.shape ? opts.shape(side, e) : null;
        if (poly && sg.co) {                               // G41/G42: a lapka az eltolt pályán jár
          const s = stampOf(poly), L = (pointOn(sg.co, 0), sg.co.cum[sg.co.length - 1]), n = Math.max(1, Math.ceil(L / (Math.min(hr, hz) * 0.5)));
          for (let k = 0; k <= n; k++) { const p = pointOn(sg.co, k / n); now = t0 + (sg.dur || 0) * k / n; stamp(k ? s.edge : s.full, p[0], p[1]); }
        } else if (poly) { const s = stampOf(poly); let first = true; along(sg, t0, p => { stamp(first ? s.full : s.edge, p.r, p.z); first = false; }); }
        else along(sg, t0, (p, dr, dz) => { remove(p.r, p.z, dr, dz); });
      }
    });
  }
  return { st, nr, nz, hr, hz, T, hits };
}

export function rapidWarnings(hits) {
  const seen = new Set(), out = [];
  for (const h of hits) {
    if (seen.has(h.line)) continue; seen.add(h.line);
    out.push({ line: h.line, kind: 'error', msg: `Gyorsjárat (G0) a nyersdarabba: X${(2 * Math.abs(h.at.r)).toFixed(2)} Z${h.at.z.toFixed(2)} körül` });
  }
  return out;
}
