// Opcionális nyersdarab (eszterga): látható anyagleválasztás és gyorsjárat (G0) a még meglévő anyagba → figyelmeztetés.
// A nyersdarab egy forgástest a munkadarab-koordinátában: külső Ø d, belső Ø di (furat, 0 = tömör),
// a homlok Z-je z, és innen l hosszan a −Z felé tart.
// Anyagleválasztás: a szerszám alakját a program nem ismeri, ezért minden előtolásos pontban megnézi,
// a mozgásra merőleges két irány közül merre van kevesebb anyag (ott a szabad oldal, ahonnan a szerszám jön),
// és arrafelé egy korlátozott szélességű sávot (alapból 10 mm) leválaszt. Ha mindkét oldalon tömör anyag van
// (fúrás, beszúrás), csak a csúcs helyét veszi el. A pályák egymás mellett így lefedik a leforgácsolt részt.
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
  let h = opts.cell || Math.max(0.05, span / 600);
  let nr = Math.max(1, Math.ceil((st.R - st.Ri) / h)), nz = Math.max(1, Math.ceil((st.z1 - st.z0) / h));
  while (nr * nz > 600000) { h *= 1.25; nr = Math.max(1, Math.ceil((st.R - st.Ri) / h)); nz = Math.max(1, Math.ceil((st.z1 - st.z0) / h)); }
  const hr = (st.R - st.Ri) / nr, hz = (st.z1 - st.z0) / nz;
  const T = new Float32Array(nr * nz).fill(Infinity);   // a cella leválasztásának ideje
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
  const inside = (r, z) => {
    r = Math.abs(r);
    if (r <= st.Ri + tol || r >= st.R - tol || z <= st.z0 + tol || z >= st.z1 - tol) return false;
    // csak ha a pont legalább „deep” mélyen (alapból 1 mm) az anyagban van – a felület menti mozgás nem hiba
    const dp = opts.deep ?? 1;
    return isMat(r, z) && isMat(r + dp, z) && isMat(r - dp, z) && isMat(r, z + dp) && isMat(r, z - dp);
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
        let hit = null;
        along(sg, t0, p => { if (inside(p.r, p.z)) { hit = p; return false; } });
        if (hit) hits.push({ side, idx, seg: si, line: e.prog === 0 ? e.line : (e.callLine ?? e.line), at: hit, e });
      } else along(sg, t0, (p, dr, dz) => { remove(p.r, p.z, dr, dz); });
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
