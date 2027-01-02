// Gyors önellenőrzés: node test/run.mjs
import { readFileSync } from 'fs';
import assert from 'assert/strict';
import { interpret } from '../src/cnc/interp.js';
import { buildTimeline, stateAt, nextBoundary } from '../src/cnc/timeline.js';

const ref = { x: 450, z: 150 };
const L = interpret(readFileSync('samples/pelda/bal.nc', 'utf8'), { ref });
const R = interpret(readFileSync('samples/pelda/jobb.nc', 'utf8'), { ref });

// szinkronkódok
assert.deepEqual(L.syncLines.map(s => s.code), [501, 502, 510]);
assert.deepEqual(R.syncLines.map(s => s.code), [501, 502, 510]);
assert.equal(L.warnings.length, 0); assert.equal(R.warnings.length, 0);
// hiányzó alprogram figyelmeztetés
const W = interpret('O1\nG0X100Z10\nM98P4\nM30\n', { ref });
assert.ok(W.warnings.some(w => /O0004/.test(w.msg)));
// a bal program homlok-nagyolása X306-on indul
const first = L.trace.find(e => e.segs.some(s => s.type === 'feed'));
assert.equal(+(first.pos0.r * 2).toFixed(3), 306);

const tl = buildTimeline({ L, R });
assert.equal(tl.syncs.length, 3);
assert.equal(tl.warnings.length, 0);
// M510-nél a két oldal ugyanakkor halad tovább
const s510 = tl.syncs.find(s => s.code === 510);
assert.equal(tl.ch.L.t1[s510.idxL], tl.ch.R.t1[s510.idxR]);
// a végén mindkettő a referenciaponton
const endL = stateAt(tl.ch.L, tl.total), endR = stateAt(tl.ch.R, tl.total);
assert.equal(endL.pos.r * 2, 450); assert.equal(endR.pos.z, 150);
assert.ok(nextBoundary(tl, 0) > 0);

// ív: G3 X300 Z56 R4 (jobb, N230) – sarok lekerekítés, a középpont a darab belsejében
const arc = R.trace.find(e => e.n === 230).segs[0];
assert.equal(arc.type, 'arc');
assert.ok(Math.abs(arc.c.r - 146) < 1e-6 && Math.abs(arc.c.z - 56) < 1e-6);

// makrók
const M = interpret('O1\n#1=0\nG0X100Z10\nWHILE[#1LT3]DO1\nG1Z[-#1*10]F0.2S100\n#1=#1+1\nEND1\nIF[#1EQ3]GOTO100\nG0X999\nN100G0X200\nM30\n', { ref: { x: 300, z: 100 } });
const zs = M.trace.filter(e => e.segs.length).map(e => [+(e.pos1.r * 2).toFixed(3), +e.pos1.z.toFixed(3)]);
assert.deepEqual(zs, [[100, 10], [100, 0], [100, -10], [100, -20], [200, -20]]);

// egyoldalas futás: szinkronok átugorva
const single = buildTimeline({ L });
assert.ok(L.trace.filter(e => e.sync != null).every(e => e.syncSkipped));
assert.equal(single.total.toFixed(3), L.totalTime.toFixed(3));

console.log(`OK – bal ${L.totalTime.toFixed(1)} s, jobb ${R.totalTime.toFixed(1)} s, közös ${tl.total.toFixed(1)} s`);

// alprogram ugyanabban a fájlban + hívó sor, M0, G10, kezdőérték
const SUBT = 'O1\nG0X100Z10\nM98P5\nM01\nG10L2P1X0Z200.5\nG1X[#100]F0.1S500\nM30\nO5\nG1Z0F0.2S500\nM99\n';
const S1 = interpret(SUBT, { ref: { x: 300, z: 100 }, vars: { 100: 42 } });
const subE = S1.trace.find(e => e.subProg === 5 && e.segs.length);
assert.equal(subE.callLine, 2);
assert.ok(S1.trace.some(e => e.stop === 1));
assert.equal(S1.zero[54].Z.v, 200.5);
assert.equal(+(S1.trace.filter(e => e.segs.length).pop().pos1.r * 2).toFixed(3), 42);
// külső alprogram feloldással
const S2 = interpret('O1\nG0X100Z10\nM98P0004\nM30\n', { ref: { x: 300, z: 100 }, resolveSub: n => n === 4 ? 'O0004\nG1Z-5F0.2S300\nM99\n' : null });
assert.ok(S2.trace.some(e => e.subProg === 4 && e.segs.length));
assert.equal(S2.warnings.length, 0);
console.log('OK – alprogram, M0/M1, G10, makró kezdőérték');

// maró értelmező: osztókör C forgatással, teljes kör, G10, alprogram, #3000 riasztás, szerszámtábla
import { interpretMill } from '../src/cnc/mill.js';
const MP = `O0100
G10G90L2P1X-300Y-300Z-400A0C90
T5M6
G54G90G43G95G0X-100Y0Z20H5S1000M3
#1=0
WHILE[#1LT4]DO1
G1Z-5F0.2
G91G3X0Y0I10J0F0.1
G90G0Z20
#1=#1+1
G91G0C90
G90
END1
M98P200
M30
O0200
#2=#[60000+#3020]
IF[#2LT100]GOTO900
G0Z50
M99
N900
#3000=55(ROVID SZERSZAM)
M99
`;
const M1 = interpretMill(MP, { control: 'mazak', tools: [{ t: 5, len: 150, dia: 10 }] });
assert.equal(M1.alarm, null);
assert.equal(M1.zero.G54.off.z, -400);
// a 4 furat a munkadarab nézetben 90°-onként körben (sugár 100)
const holes = M1.trace.filter(e => e.segs.some(s => s.type === 'feed' && s.from.z > s.to.z)).map(e => e.segs[0].pp[1]);
assert.equal(holes.length, 4);
holes.forEach(h => assert.ok(Math.abs(Math.hypot(h[0], h[1]) - 100) < 1e-6));
const angs = holes.map(h => Math.round(Math.atan2(h[1], h[0]) * 180 / Math.PI));
assert.equal(new Set(angs).size, 4);
assert.ok(M1.trace.some(e => e.segs.some(s => s.type === 'arc' && s.full)));
const M2 = interpretMill(MP, { control: 'mazak', tools: [{ t: 5, len: 50, dia: 10 }] });
assert.equal(M2.alarm.code, 55);
console.log('OK – maró: osztókör, teljes kör, G10, szerszámtábla, #3000 riasztás');

// ---------- esztergamaró (B/C tengelyes, vízszintes) ----------
const MTP = readFileSync(new URL('../samples/pelda/esztergamaro.nc', import.meta.url), 'latin1');
const MT1 = interpretMill(MTP, { kinType: 'millturn', control: 'mazak', ref1: { x: 500, y: 0, z: 400, a: 0, b: 0, c: 0 } });
assert.equal(MT1.warnings.length, 0, JSON.stringify(MT1.warnings));
assert.equal(MT1.kinType, 'millturn');
// esztergálás: X átmérőben -> belül sugár; G96 220 m/p Ø80-on ≈ 875 1/p, F0.12 mm/ford
const turn = MT1.trace.find(e => e.line === MTP.split('\n').findIndex((l, i) => i > 20 && l.trim() === 'G1Z-40.'));
{ const q = turn.segs[0].pp.at(-1); assert.ok(Math.abs(q[0] - 40) < 1e-9 && Math.abs(q[2] + 40) < 1e-9); }
assert.ok(Math.abs(turn.dur - 13 / (0.12 * 220000 / (Math.PI * 80)) * 60) < 0.05);
// polárinterpoláció: szabályos hatlap (csúcsok 20 mm sugáron)
const hexPts = MT1.trace.filter(e => e.segs.some(s => s.polar && s.type === 'feed' && Math.abs(s.to.z - s.from.z) < 1e-9)).map(e => e.segs[0].pp.at(-1));
assert.equal(hexPts.length, 7);   // rááll + 6 oldal
hexPts.forEach(q => assert.ok(Math.abs(Math.hypot(q[0], q[1]) - 20) < 1e-3));
// a polár egyenes a munkadarab nézetben valóban egyenes (középpontja a húr közepén)
const ps = MT1.trace.find(e => e.segs.some(s => s.polar && s.type === 'feed' && Math.abs(s.to.z - s.from.z) < 1e-9)).segs[0].pp;
const midP = ps[Math.floor(ps.length / 2)], A0 = ps[0], A1 = ps.at(-1);
assert.ok(Math.abs((A1[0] - A0[0]) * (midP[1] - A0[1]) - (A1[1] - A0[1]) * (midP[0] - A0[0])) < 1e-6);
// radiális furatok C0/90/180/270 -> 4 irány, Ø60-ig (sugár 30)
const dr = MT1.trace.filter(e => e.tool === 'T3' && e.motion === 1 && e.F === 150).map(e => e.segs[0].pp.at(-1));
assert.equal(dr.length, 4);
assert.equal(new Set(dr.map(q => Math.round(Math.atan2(q[1], q[0]) * 180 / Math.PI))).size, 4);
dr.forEach(q => assert.ok(Math.abs(Math.hypot(q[0], q[1]) - 30) < 1e-6));
// szerszámtengely: B0 = Z irányú (a főorsó felé), B90 = X irányú (függőleges), B180 = az ellenorsó felé
assert.deepEqual(MT1.toolAxis({ b: 0 }).d.map(v => Math.round(v)), [0, 0, 1]);
assert.deepEqual(MT1.toolAxis({ b: 90 }).d.map(v => Math.round(v)), [1, 0, 0]);
assert.deepEqual(MT1.toolAxis({ b: 180 }).d.map(v => Math.round(v)), [0, 0, -1]);
// ellenorsó: G55 tükrözve, a darab hosszával eltolva
const SUBP = `%\nO1\nG55G18G90\nM202\nG96S100M3\nG99\nG0X50.Z2.\nG1Z-10.F0.2\nM30\n%\n`;
const MT2 = interpretMill(SUBP, { kinType: 'millturn', mt: { subWcs: ['G55'], subLen: 60 } });
const sp = MT2.trace.find(e => e.motion === 1).segs[0].pp.at(-1);
assert.ok(Math.abs(sp[2] - (-50)) < 1e-9 && Math.abs(sp[0] - 25) < 1e-9);
console.log('OK – esztergamaró: G96, polárinterpoláció, C osztás, B tengely, ellenorsó');

// ---------- esztergamaró: két csatorna, G10.9, G68, G271 (kitalált rövid program) ----------
{
  const P2 = `<O0001.T>(TESZT)
G109 L1
T001.01 T002 M6
M901
M202
G10.9 X1.
G92 S2000 R1
G96 G95 S150 R1 M204
G54 G18 G90
G0 X50. Z1.
G271 U2. R1.
G271 P10 Q20 U0.4 W0.1 F0.3
N10 G0 X20.
G1 Z0.
X30. Z-5.
Z-40.
N20 X50.
M950
T002.01 T001 M6
M200
G10.9 X0.
G97 G94 S2000 M3
G0 B90.
G68 X0 Y0 Z0 I0 J1 K0 R90.
G17
G0 X20. Y-30. Z25. F300
G1 Z15.
Y30.
G69
M30
G109 L2
T002000
M950
G0 X100. Z5.
M30
`;
  const lines = P2.split('\n'); const i2 = lines.findIndex(l => /^G109 L2/.test(l));
  const up = interpretMill(lines.map((l, i) => (i < i2 ? l : '')).join('\n'), { kinType: 'millturn' });
  const lo = interpretMill(lines.map((l, i) => (i >= i2 ? l : '')).join('\n'), { kinType: 'millturn', lower: true });
  assert.equal(up.warnings.length, 0, JSON.stringify(up.warnings));
  const cyc = up.trace.find(e => e.line === 11);
  // nagyolás: Ø50-ről 2 mm-es fogásokkal a Ø30.4 (ráhagyás) kontúrig: 4 fogás (Ø46, 42, 38, 34), utána kontúr
  const passes = cyc.segs.filter(s => s.type === 'feed' && Math.abs(s.from.x - s.to.x) < 1e-9 && s.to.z < s.from.z - 1);
  assert.ok(passes.length >= 4, 'fogások: ' + passes.length);
  assert.ok(cyc.segs.every(s => s.pp.every(q => q[0] >= 10 - 1e-6)));
  // a P..Q mondatok a ciklus után nem futnak le külön
  assert.ok(!up.trace.some(e => e.line === 13 && e.segs.length));
  // G68 R90 az Y körül: a program Z15 a palást 15 mm sugarán, X20 -> Z-20
  const flat = up.trace.find(e => e.line === 26).segs[0].pp.at(-1);
  assert.ok(Math.abs(flat[0] - 15) < 1e-6 && Math.abs(flat[2] + 20) < 1e-6, flat.join());
  // szinkron a két csatorna között
  const tl = buildTimeline({ L: up, R: lo });
  assert.equal(tl.syncs.length, 1);
  assert.equal(tl.warnings.length, 0);
  // alsó revolver a tengely alatt
  assert.ok(lo.trace.find(e => e.line === i2 + 3).segs[0].pp.at(-1)[0] < 0);
  console.log('OK – esztergamaró: G109 L1/L2 szinkron, G10.9, G271 nagyolás, G68 forgatás');
}

// ---------- esztergamaró: G272 homlok nagyolás, leszúrásból a darab hossza ----------
{
  const P3 = `G109 L1
M901
M202
G10.9 X1.
G92 S1000 R1
G96 G95 S150 R1 M204
G54 G18 G90
G0 X46. Z5.
G272 W1. R1.
G272 P20 Q30 U0. W0. F0.2
N20 G0 Z0.
N30 G1 X-1.6
G0 X46. Z-60.
G1 X0. F0.1
G0 X46.
M902
M302
G55 G18 G90
G0 X46. Z1.
G1 X0. Z0. F0.1
M30
`;
  const r = interpretMill(P3, { kinType: 'millturn' });
  assert.equal(r.warnings.length, 0, JSON.stringify(r.warnings));
  const cyc = r.trace.find(e => e.line === 9);
  // Z5-ről 1 mm-es fogásokkal: Z4, 3, 2, 1 szinten homlokfogás (X irányban), majd a kontúr Z0-n
  const faces = cyc.segs.filter(s => s.type === 'feed' && Math.abs(s.from.z - s.to.z) < 1e-9 && s.to.x < s.from.x - 5);
  assert.ok(faces.length >= 4, 'homlokfogások: ' + faces.length);
  assert.ok(cyc.segs.every(s => s.pp.every(q => q[2] >= -1e-6)));
  // a leszúrás Z-60-on: a darab hossza 60, az ellenorsós homlok Z0 a darab másik végén (-60)
  assert.equal(r.partLen, 60);
  const back = r.trace.find(e => e.line === 19).segs[0].pp.at(-1);
  assert.ok(Math.abs(back[2] + 60) < 1e-6, back.join());
  console.log('OK – esztergamaró: G272 homlok nagyolás, darabhossz a leszúrásból');
}

// ---------- G71: a gyorsjárat soha nem megy az anyagba ----------
{
  const P = `G109 L1\nM202\nG10.9 X1.\nG96 G95 S200 R1 M204\nG54 G18 G90\nG0 X510. Z1.\nG271 U5. R1.\nG271 P20 Q30 U1.5 W0. F0.2\nN20 G0 X457.\nN30 G1 Z-48.4\nG0 X520.\nM30\n`;
  const e = interpretMill(P, { kinType: 'millturn' }).trace.find(q => q.line === 7);
  for (const s of e.segs) { const a = s.pp[0], b = s.pp.at(-1); if (s.type === 'rapid' && b[0] < a[0] - 1e-6) assert.ok(Math.abs(a[2] - 1) < 1e-6, 'gyorsjárat az anyagba: ' + a.join() + ' -> ' + b.join()); }
  console.log('OK – G71 nagyolás: visszahúzás, vissza a kezdő Z-be, gyorsjárat csak anyagon kívül');
}

// ---------- verziószámok egyezése (package.json, package-lock.json, program) ----------
{
  const pj = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const pl = JSON.parse(readFileSync(new URL('../package-lock.json', import.meta.url), 'utf8'));
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  const av = (/const VERSION = '([^']+)'/.exec(app) || [])[1];
  assert.equal(pl.version, pj.version, 'package-lock.json verziója eltér');
  assert.equal(pl.packages[''].version, pj.version, 'package-lock.json (packages) verziója eltér');
  assert.equal(av, pj.version, 'a program VERSION értéke eltér');
  const cargo = readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8');
  assert.equal((/^version = "([^"]+)"/m.exec(cargo) || [])[1], pj.version, 'src-tauri/Cargo.toml verziója eltér');
  console.log('OK – verziószámok egyeznek: ' + pj.version);
}

// ---------- Android versionCode: a verzió részei legfeljebb 99-ek lehetnek (ütközésmentes képlet) ----------
{
  const pj = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const p = pj.version.split('.').map(x => parseInt(x, 10));
  assert.ok(p.length >= 3 && p[1] <= 99 && p[2] <= 99, 'a verzió részei legfeljebb 99-ek lehetnek (Android versionCode)');
  console.log('OK – Android versionCode: ' + (p[0] * 10000 + p[1] * 100 + p[2]));
}

// ---------- forgácsolási számoló ----------
{
  const { CutCalc } = await import('../src/ui/calc.js');
  const c = new CutCalc({ mode: 'mill', v: { D: 10, n: 1, Vc: 100, z: 4, fz: 0.05, f: 1, vf: 1 }, t: { D: 3, Vc: 2, z: 1, fz: 4 } });
  c.solve('fz');
  assert.ok(Math.abs(c.v.n - 3183.1) < 0.1, 'n = 1000·Vc/(π·D)');
  assert.ok(Math.abs(c.v.f - 0.2) < 1e-9 && Math.abs(c.v.vf - 636.6) < 0.1, 'f = z·fz, vf = n·f');
  c.set('n', 2000);                         // fordulatot írok → a vágósebesség változik (D maradt)
  assert.ok(Math.abs(c.v.Vc - 62.83) < 0.01 && c.v.D === 10, 'n → Vc');
  c.set('vf', 800);                         // percenkénti előtolás → fogankénti változik, fogszám marad
  assert.ok(c.v.z === 4 && Math.abs(c.v.fz - 0.1) < 1e-9, 'vf → fz');
  c.set('Vc', 200);                         // vágósebesség → fordulat, az átmérő marad
  assert.ok(c.v.D === 10 && Math.abs(c.v.n - 6366.2) < 0.1, 'Vc → n');
  assert.ok(Math.abs(c.v.vf - c.v.n * c.v.f) < 1e-6, 'vf = n·f a fordulatváltás után is');
  c.set('n', 1000); c.set('Vc', 150); c.set('n', 3000);   // n és Vc váltogatva: az átmérő soha nem változik
  assert.ok(c.v.D === 10 && Math.abs(c.v.Vc - Math.PI * 10 * 3000 / 1000) < 1e-6, 'D marad, Vc számolódik');
  c.set('fz', 0.08);                        // marás: fogankéntiből fordulatonkénti és percenkénti
  assert.ok(Math.abs(c.v.f - 0.32) < 1e-9 && Math.abs(c.v.vf - 960) < 1e-6, 'fz → f, vf');
  c.set('D', 12);                           // átmérő átírva → fordulat számolódik (a vágósebesség régebbi kézi adat? – a Vc marad, ha frissebb)
  assert.ok(c.v.D === 12, 'D beírható');
  const t = new CutCalc({ mode: 'lathe', v: { D: 50, n: 1, Vc: 180, z: 1, fz: 0.2, f: 0.2, vf: 1 }, t: { D: 2, Vc: 3, f: 4 } });
  t.solve('f');
  assert.ok(Math.abs(t.v.n - 1145.9) < 0.1 && Math.abs(t.v.vf - 229.2) < 0.1, 'esztergálás: n, vf');
  t.setMode('mill'); assert.equal(t.v.z, 4, 'marásra váltva a marós fogszám'); t.set('z', 3); t.setMode('lathe'); t.setMode('mill'); assert.equal(t.v.z, 3, 'a marós fogszám megmarad');
  console.log('OK – forgácsolási számoló');
}

// ---------- előjeles zárójeles kifejezés (Z-[…]) és névvel hívott alprogram (M98<NEV>) ----------
{
  const { parseLine } = await import('../src/cnc/parse.js');
  const { evalExpr } = await import('../src/cnc/expr.js');
  const vars = { get: n => ({ 110: 12.5, 3: 4 }[n] ?? null) };
  const z = parseLine('G1Z-[[#110]+2]F500 (PROBA)');
  assert.ok(!z.error, z.error);
  assert.ok(Math.abs(evalExpr(z.words.find(w => w.a === 'Z').e, vars) + 14.5) < 1e-9, 'Z-[[#110]+2] = -14.5');
  const j = parseLine('G3J-[10-#3]F800');
  assert.ok(Math.abs(evalExpr(j.words.find(w => w.a === 'J').e, vars) + 6) < 1e-9, 'J-[10-#3] = -6');
  const c = parseLine('M98<O77> (ALPROGRAM)');
  assert.equal(c.callName, 'O77');
  const { interpretMill } = await import('../src/cnc/mill.js');
  const r = interpretMill('<O01>\nG0X0Y0Z10\nM98<SUB1>\nM30\n%\n<SUB1>\nG1Z-[2+3]F100\nM99', { control: 'mazak' });
  assert.ok(r.trace.some(e => e.prog === 'SUB1'), 'a <SUB1> alprogram lefutott');
  assert.ok(r.trace.some(e => e.m1 && Math.abs(e.m1.z + 5) < 1e-9), 'Z-[2+3] = -5 az alprogramban');
  console.log('OK – Z-[…] kifejezés, M98<NÉV> alprogramhívás');
}

// ---- opcionális nyersdarab: gyorsjárat az anyagba ----
{
  const { stockOf, checkRapids, rapidWarnings } = await import('../src/cnc/stock.js');
  assert.equal(stockOf({ stock: { on: false, d: 60, l: 100 } }), null, 'kikapcsolva nincs nyersdarab');
  assert.equal(stockOf({}), null);
  const st = stockOf({ stock: { on: true, d: 60, l: 100, z: 0 } });
  const tengely = readFileSync(new URL('../samples/pelda/tengely.nc', import.meta.url), 'utf8');
  const ok = interpret(tengely, {});
  assert.deepEqual(rapidWarnings(checkRapids(ok.trace, st)), [], 'a minta tengelyprogram nem fut gyorsjárattal az anyagba');
  // a beszúró gyorsjárata a megmunkált Ø40-es vállon kívül maradjon, de a nyers Ø60-on belül van → nem szabad riasztania
  const bad = interpret('G0X100.Z5.\nG0X40.Z-20.\nG1X30.F0.1\nM30', {});
  const w = rapidWarnings(checkRapids(bad.trace, st));
  assert.equal(w.length, 1, 'G0 X40 Z-20 a tömör Ø60-as anyagba megy');
  assert.equal(w[0].line, 1);
  const bore = stockOf({ stock: { on: true, d: 300, di: 100, l: 60, z: 60 } });
  const b = interpret('G0X104.Z64.\nG1Z1.F0.3\nX100.\nG0Z64.\nG0X102.Z30.\nG0X120.Z30.\nM30', {});
  const wb = rapidWarnings(checkRapids(b.trace, bore));
  assert.deepEqual(wb.map(x => x.line), [5], 'a kifúrt Ø104-ben szabad a gyorsjárat, a Ø120 már az anyagban van');
  console.log('OK – opcionális nyersdarab, gyorsjárat az anyagba');
}

// ---- esztergaciklusok (G70–G76, G90/G92/G94) ----
{
  const r = interpret(readFileSync(new URL('./ciklusok.nc', import.meta.url), 'utf8'), {});
  assert.deepEqual(r.warnings, [], 'a ciklusos példaprogram figyelmeztetés nélkül fut');
  const by = (l) => r.trace.find(e => e.line === l - 1 && e.segs.length);
  const g71 = by(7), g70 = by(19), g75 = by(25), g76 = by(30), g74 = by(35);
  assert.ok(g71.segs.length > 20, 'G71: több fogás');
  const feeds = g71.segs.filter(s => s.type === 'feed');
  assert.ok(feeds.filter(s => s.to.z < -3 && s.to.z > -29).every(s => s.to.r >= 15.2 - 1e-6), 'G71: a Ø30-as szakaszon a ráhagyás (U0.4 → 0.2 sugárban) megmarad');
  assert.ok(feeds.some(s => Math.abs(s.to.r - 15.2) < 1e-6), 'G71: az utolsó fogás a ráhagyásos kontúron');
  assert.ok(Math.abs(g71.segs.at(-1).to.r - 32) < 1e-9 && Math.abs(g71.segs.at(-1).to.z - 2) < 1e-9, 'G71 a kezdőpontba tér vissza');
  assert.ok(g70.segs.some(s => Math.abs(s.to.r - 15) < 1e-9 && Math.abs(s.to.z + 30) < 1e-9), 'G70: a Ø30 / Z-30 kontúrpont');
  assert.ok(Math.min(...g75.segs.map(s => s.to.r)) === 17, 'G75: X34-ig szúr');
  assert.ok(Math.min(...g74.segs.map(s => s.to.z)) === -20, 'G74: Z-20-ig fúr');
  const g76deep = Math.min(...g76.segs.map(s => s.to.r));
  assert.ok(Math.abs(g76deep - 14.08) < 1e-9, 'G76: a menet töve X28.16');
  assert.equal(g76.segs.length % 4, 0, 'G76: fogásonként 4 mozgás');
  assert.ok(r.trace.filter(e => e.note && e.note.startsWith('G90')).length === 3, 'G90 modális: 3 fogás');
  console.log('OK – esztergaciklusok (G70–G76, G90/G94)');
}

// ---- N újraszámozás, határérték-figyelmeztetések ----
{
  const { renumber } = await import('../src/cnc/renumber.js');
  const t = '%\nO7(PROBA)\nG0X10.Z5.\nG71U2.R0.5\nN5G71P100Q200U0.4F0.2 (P1 Q2)\nN100G0X5.\nG1Z-5.\nN200X10.\nIF[#1EQ1]GOTO200\nG70P100Q200\nM30\n%';
  const a = renumber(t, { mode: 'all' });
  assert.ok(a.text.includes('N30G71P40Q60U0.4F0.2 (P1 Q2)'), 'G71 P/Q átírva, a megjegyzés nem');
  assert.ok(a.text.includes('GOTO60') && a.text.includes('G70P40Q60'), 'GOTO és G70 átírva');
  assert.ok(a.text.startsWith('%\nO7(PROBA)\nN10'), 'a fejléc nem kap számot');
  const r = renumber(t, { mode: 'remove' });
  assert.ok(!r.text.includes('N5') && r.text.includes('N100G0') && r.text.includes('N200X10.'), 'törlésnél a hivatkozott N-ek maradnak');
  const w = interpret('G0G99X50Z5\nG96S200M3\nG1X0F0.2\nG1Z-5F20\nG98G1X40F0.1\nM30', {}).warnings.map(x => x.msg).join('|');
  assert.ok(/G96 fordulatkorlát/.test(w) && /F20 mm\/fordulat/.test(w) && /F0\.1 mm\/perc/.test(w), 'G96 korlát, gyanús F');
  assert.deepEqual(interpret('G0G99X50Z5\nG50S2000\nG96S200M3\nG1X0F0.2\nM30', {}).warnings, [], 'G50 S-sel nincs G96-figyelmeztetés');
  console.log('OK – N újraszámozás, határérték-figyelmeztetések');
}

// ---- üzemmód felismerése (rossz üzemmódban megnyitott program) ----
{
  const { guessProgMode } = await import('../src/cnc/guessmode.js');
  assert.equal(guessProgMode('O1(MARO)\nG17G90G54\nT1M6\nG43H1Z50.\nG0X10.Y20.\nM30').mode, 'mill');
  assert.equal(guessProgMode(readFileSync(new URL('../samples/pelda/tengely.nc', import.meta.url), 'utf8')).mode, 'lathe');
  {   // a marós példaprogram: marósnak látszik, figyelmeztetés nélkül lefut, és a várt alak marad
    const txt = readFileSync(new URL('../samples/pelda/maro.nc', import.meta.url), 'utf8'); assert.equal(guessProgMode(txt).mode, 'mill');
    const { guessMillTool } = await import('../src/cnc/toolnames.js'), { millBase, millRemoval, solidAt } = await import('../src/cnc/millstock.js');
    const TL = [...txt.matchAll(/^\(T0(\d) ([^)]*)\)/gm)].map(q => ({ t: +q[1], name: q[2], len: 60, tipDia: 0, dz: 0, ...guessMillTool(q[2]) })); assert.deepEqual(TL.map(q => [q.dia, q.shape]), [[20, 'flat'], [10, 'flat'], [8.5, 'drill'], [16, 'chamfer']]);
    for (const control of ['fanuc', 'mazak']) { const r = interpretMill(txt, { control, tools: TL }); assert.deepEqual(r.warnings, [], control);
      let u = 0; const st = r.trace.map(e => { const q = u; u += e.dur || 0; return q; }), k = millRemoval(r, st, millBase(null, { shape: 'box', x0: -50, x1: 50, y0: -35, y1: 35, z: 0, h: 20 }), e => TL.find(q => 'T' + q.t === e.tool));
      assert.equal(k.hits.length, 0, 'gyorsjárat nem ér a darabba'); for (const [q, s] of [[[0, 0, -7.9], 0], [[0, 0, -8.2], 1], [[24, 0, -4], 0], [[49, 0, -3], 0], [[49, 0, -6], 1], [[30, 0, -1], 1], [[38, 23, -19], 0], [[38, 23 + 4.6, -.2], 0], [[38, 23 + 4.6, -2], 1]]) assert.equal(!!solidAt(k, q), !!s, `${control} ${q}`); }
  }
  assert.equal(guessProgMode('G0X10.Z5.\nG1Z-5.F0.2\nM30'), null, 'kétes esetben nem kérdez');
  console.log('OK – üzemmód felismerése');
}

// ---- Sinumerik nyelv és marós fúróciklusok ----
{
  const { isSinumerik, translateSinumerik } = await import('../src/cnc/sinumerik.js');
  const { interpretMill } = await import('../src/cnc/mill.js');
  const sin = 'G17 G90 G54\nT1 M6\nS2000 M3\nG0 X0 Y0 Z50\nTRANS X100 Y10\nR1=0 ; szamlalo\nWHILE R1<3\nG0 X=R1*10 Y0 Z5\nG1 Z-2 F200\nG0 Z5\nR1=R1+1\nENDWHILE\nTRANS\nIF R1==3 GOTOF VEGE\nG0 X999\nVEGE:\nG0 X0 Y-40 Z10\nMCALL CYCLE83(10,0,2,-30,,-5,,,,,,1)\nX10 Y-40\nX20\nMCALL\nG2 X40 Y-40 CR=10 F300\nM30';
  assert.ok(isSinumerik(sin) && !isSinumerik('G0X10Z5\nG1Z-5F0.2\nM30'), 'Sinumerik felismerése');
  assert.equal(translateSinumerik(sin).text.split('\n').length, sin.split('\n').length, 'a sorok száma nem változik');
  const r = interpretMill(sin, {});
  assert.deepEqual(r.warnings, [], 'a Sinumerik példa figyelmeztetés nélkül fut');
  const feeds = r.trace.filter(e => e.line === 8).flatMap(e => e.segs);
  assert.deepEqual(feeds.map(s => s.to.x), [100, 110, 120], 'WHILE + TRANS: X=R1*10 a 100-zal eltolva');
  assert.ok(!r.trace.some(e => e.line === 14 && e.segs.length), 'IF … GOTOF átugorja a sort');
  const d1 = r.trace.find(e => e.line === 18).segs;
  assert.ok(d1.length > 10 && Math.min(...d1.map(s => s.to.z)) === -30, 'MCALL CYCLE83: csipegetve Z-30-ig');
  assert.ok(!r.trace.some(e => e.line === 17 && e.segs.length), 'MCALL sor maga nem fúr');
  // Fanuc fúróciklus marón
  const f = interpretMill('G17G90G54\nT1M6\nS1000M3\nG0X0Y0Z50\nG99G81X10Y10Z-20R2F100\nX20\nG98G83X30Z-25R2Q5\nG80\nM30', {});
  assert.deepEqual(f.warnings, [], 'G81 / G83 figyelmeztetés nélkül');
  const g81 = f.trace.find(e => e.line === 4).segs;
  assert.deepEqual(g81.map(s => s.type + s.to.z), ['rapid50', 'rapid2', 'feed-20', 'rapid2'], 'G81 G99: vissza az R síkra');
  const g83 = f.trace.find(e => e.line === 6).segs;
  assert.equal(g83.at(-1).to.z, 50, 'G98: vissza a kezdő magasságra');
  console.log('OK – Sinumerik nyelv, marós fúróciklusok');
}

// ---- fényképes beolvasás: G-kód javítása ----
{
  const { fixGcodeLine } = await import('../src/cnc/ocrfix.js');
  const cases = [['12 GO G54 TRANS X1OO Y12,5', 'G0 G54 TRANS X100 Y12.5'], ['2 01000(PROBA)', 'O1000(PROBA)'], ['N40 52000 M3', 'N40 S2000 M3'],
    ['G2 Y12.5 X-37.5 16.25', 'G2 Y12.5 X-37.5 I6.25'], ['GO G28 WO UO', 'G0 G28 W0 U0'], ['M6 T1', 'M6 T1'], ['R1=R1+1 ; szamlalo', 'R1=R1+1 ; szamlalo'],
    ['G54 TRAHS X0 Y0', 'G54 TRANS X0 Y0'], ['N30 G0 X0 Y0 250.', 'N30 G0 X0 Y0 Z50.'], ['IF[#1EQ1]GOTO 200', 'IF[#1EQ1]GOTO 200']];
  for (const [a, b] of cases) assert.equal(fixGcodeLine(a), b, a);
  const { fixGcodeLines } = await import('../src/cnc/ocrfix.js');
  // Sinumerik-program: DEF-nevek elírása, $ → S, Gl → G1, a betűjét vesztett szám nem sorszám
  const page = fixGcodeLines(['DEF REAL DEP_Z=0,RAD_P', 'G54 GO X0 YO', '$2200 M3', 'DEP_Z=DEP_2Z+2', 'Gl Z=-DEP_2 F80', 'RAD _P=RAD_P+5', 'WHILE DEP_Z<6']);
  assert.deepEqual(page, ['DEF REAL DEP_Z=0,RAD_P', 'G54 G0 X0 Y0', 'S2200 M3', 'DEP_Z=DEP_Z+2', 'G1 Z=-DEP_Z F80', 'RAD_P=RAD_P+5', 'WHILE DEP_Z<6']);
  // a szerkesztő képernyőképéről: sorban következő sorszámok levágása, a közbeeső „2200 M3” marad
  assert.deepEqual(fixGcodeLines(['6 G54 G0 X0 Y0', '2200 M3', '8 G0 Z50 M8', '9 G0 Z5']), ['G54 G0 X0 Y0', '2200 M3', 'G0 Z50 M8', 'G0 Z5']);
  // szóközök nélküli (neurális) olvasat szétbontása, két felismerő összefésülése
  const { respaceGcode } = await import('../src/cnc/ocrfix.js');
  for (const [a, b] of [['GOZ5OM8', 'G0 Z50 M8'], ['G17G40G90G94G71', 'G17 G40 G90 G94 G71'], ['G2Y12.5X-37.516.25', 'G2 Y12.5 X-37.5 I6.25'], ['GIZ-5F500', 'G1 Z-5 F500'], ['G0 G54TRABS X0 Y0', 'G0 G54 TRABS X0 Y0'], ['G1220 F1200', 'G1 Z20 F1200']])
    assert.equal(fixGcodeLine(respaceGcode(a), { stripLineNo: false }), b, a);
  // a gép képernyőjéről: két hasáb, fejléc, riasztás, sorvégi „;”, tört mondat, makrótévesztések (kitalált program)
  const { cleanOcr, overlap, gcodeScore } = await import('../src/cnc/ocrmerge.js'), { fixMacro } = await import('../src/cnc/ocrfix.js'), { PaddleOcr } = await import('../src/cnc/paddle.js');
  assert.ok(gcodeScore('WHILE DEP_Z<6') > gcodeScore('WHILE DEP Z6'));
  const ln = (x, y, t, alt = null, conf = 95) => ({ text: t, alt, conf, box: { x0: x, y0: y, x1: x + t.length * 10, y1: y + 18 } });
  const L1 = [ln(0, 0, '//CNC_MEM/USER/'), ln(0, 20, 'O0777 (BG-EDIT)'), ln(0, 50, 'O0777 (PROBA) ;'), ln(0, 75, ';'), ln(0, 100, '(T2 FURO) ;'), ln(0, 125, '1F(#801 GE 900] G0T0 20 ;'), ln(0, 150, 'IF[#802 GE 52000] GOTO 30'), ln(12, 175, '(SIMITO KES) ;'), ln(0, 320, 'PS0001 PROTECT')];
  const L2 = [ln(500, 50, 'N20 G0 X12.5 Z2. ;'), ln(500, 75, '(T4 T0OL 16,5×30) ;'), ln(500, 100, 'G1 Z-8.5 F.12 ;', 'G1 Z-3.5 F.12', 60), ln(500, 125, 'WHILE[#1 LT 6] D01 ;'), ln(500, 320, 'A>_')], L3 = [ln(900, 20, 'FOLDER'), ln(900, 90, 'CHECK'), ln(900, 160, 'RESTAR')];
  const R = cleanOcr([L1, L2, L3], 400, { respace: respaceGcode }); assert.deepEqual(R.map(l => l.t), ['O0777 (PROBA)', '(T2 FURO)', 'IF[#801 GE 900] GOTO 20', 'IF[#802 GE 52000] GOTO 30 (SIMITO KES)', 'N20 G0 X12.5 Z2.', '(T4 TOOL 16,5x30)', 'G1 Z-8.5 F.12', 'WHILE[#1 LT 6] DO1']);
  assert.equal(R[6].alt, 'G1 Z-3.5 F.12'); assert.ok(R[6].conf < 75 && R[3].conf < 75);
  assert.deepEqual(cleanOcr([[ln(0, 0, 'G0 X10.'), ln(0, 25, 'G1 Z-5.')], [ln(400, 0, '(HOMLOK)'), ln(400, 25, '(ATMERO)')]], 100, {}).map(l => l.t), ['G0 X10. (HOMLOK)', 'G1 Z-5. (ATMERO)']);   // sorvégi megjegyzések: nem külön hasáb
  assert.equal(overlap(['G0 X1.', 'G1 Z-5. F.2', 'X20.', 'Z-30.'], ['G1 Z-5. F.2', 'X20.', 'Z-30.', 'M30']), 3); assert.equal(overlap(['G0 X1.', 'M30'], ['O2', 'G0 X1.']), 0); assert.equal(fixMacro('G2 X10. I0. J5.'), 'G2 X10. I0. J5.');
  { const B = []; for (let i = 0; i < 12; i++) { B.push({ x0: 10, x1: 300 + i * 12, y0: i * 30, y1: i * 30 + 20 }, { x0: 505, x1: 800, y0: i * 30, y1: i * 30 + 20 }); } assert.equal(PaddleOcr.columns(B, 1000).length, 2); assert.equal(PaddleOcr.columns(B.filter(b => b.x0 < 100), 1000).length, 1); assert.equal(PaddleOcr.columns(B, 1000, 1).length, 1); }
  console.log('OK – fényképes beolvasás javítása');
}

// ---- kontúr eltolás ----
{
  const { offsetContour } = await import('../src/cnc/contouroff.js');
  const { interpret } = await import('../src/cnc/interp.js');
  const p = 'O0001\nG0 X50. Z2.\nG1 Z0 F0.2\nX20.\nZ-10.\nG2 X30. Z-15. R5.\nG1 X40\nW-10.\nZ-40.\nG0 X100. Z50.\nM30';
  const r = offsetContour(p, { from: 3, to: 7, d: { X: 0.5, Z: 0.1 } });
  const L = r.text.split('\n');
  assert.deepEqual(L.slice(3, 10), ['X20.5 Z0.1', 'Z-9.9', 'G2 X30.5 Z-14.9 R5.', 'G1 X40.5', 'W-10.', 'Z-40. X40', 'G0 X100. Z50.'], 'eszterga eltolás');
  assert.equal(r.warnings.length, 0);
  // az eltolt és az eredeti pálya: a tartomány végpontjai pontosan d-vel mozdulnak
  const a = interpret(p), b = interpret(r.text);
  const end = (res, line) => res.trace.filter(e => e.line === line).at(-1);
  for (const ln of [3, 4, 5, 6, 7]) {
    const ea = end(a, ln), eb = end(b, ln);
    assert.ok(Math.abs(eb.pos1.r - ea.pos1.r - 0.25) < 1e-6 && Math.abs(eb.pos1.z - ea.pos1.z - 0.1) < 1e-6, "végpont " + ln);
  }
  assert.ok(Math.abs(end(b, 8).pos1.r - end(a, 8).pos1.r) < 1e-6, "a tartomány után visszaáll");
  const m = offsetContour('G90 G0 X0 Y0 Z5.\nG1 Z-2. F100\nX50.\nY30.\nX0\nY0\nG0 Z50.', { from: 2, to: 4, d: { Y: -1 }, mill: true });
  assert.deepEqual(m.text.split('\n').slice(2), ['X50. Y-1.', 'Y29.', 'X0', 'Y0', 'G0 Z50.'], 'maró eltolás');
  const ar = offsetContour(p, { from: 5, to: 6, d: { X: 1 } });
  assert.ok(ar.warnings.some(w => /ív/.test(w)), 'ívvel kezdődő tartomány figyelmeztet');
  console.log('OK – kontúr eltolás');
}

// ---------- LemonNC: számológép ----------
{
  const { calcEval, calcFmt } = await import('../src/ui/calculator.js');
  const T = [['2+3×4', 14], ['200+10%', 220], ['200−10%', 180], ['200×10%', 20], ['sin(30)', 0.5], ['√(16)+2²', 8], ['−3²', -9], ['(2+3)(4)', 20], ['3,5÷2', 1.75], ['2^3^2', 512], ['asin(0.5)', 30], ['tan45', 1], ['Ans+1', 6]];
  for (const [e, w] of T) assert.ok(Math.abs(calcEval(e, 5) - w) < 1e-9, `${e} = ${w}`);
  for (const e of ['1÷0', '2+', 'abc', '√(−1)', 'tan(90)', '(2))']) assert.throws(() => calcEval(e), undefined, e);
  assert.equal(calcFmt(0.1 + 0.2), '0.3');
  console.log('OK – számológép');
}
// ---------- felülnézetben rajzolt nyersdarab ----------
{
  const { planLoops, planIn, planOut, parseBlank, blankText, blankError, offsetBlank } = await import('../src/cnc/blank.js'), { millBase, inBase, millRemoval } = await import('../src/cnc/millstock.js'), { millDef } = await import('../src/cnc/blank.js'), { rayPart } = await import('../src/ui/mouse.js'), { blankLabel } = await import('../src/cnc/blanktext.js');
  const L = (a, r) => a.map(([x, y]) => ({ x, y, ...(r ? { r } : {}) })), b = { kind: 'plan', name: 'p', off: 0, z: 2, h: 20, loops: [L([[-40, -30], [40, -30], [40, 30], [-40, 30]], 10), L([[-5, -5], [5, -5], [5, 5], [-5, 5]])] }, B = millBase(null, millDef(b));
  assert.deepEqual(B.box, [-40, 40, -30, 30, -18, 2]); assert.ok(inBase(B, [20, 0, 0]) && !inBase(B, [0, 0, 0]) && !inBase(B, [39.5, 29.5, 0]) && inBase(B, [39.5, 0, 0]) && !inBase(B, [39.5, 0, 0], 1) && !inBase(B, [20, 0, 3]), 'lyuk, lekerekített sarok, magasság');
  assert.deepEqual(parseBlank(blankText(b)), b); assert.deepEqual(planOut(planIn(b), 2, 20), b); assert.throws(() => parseBlank('{"format":"chipline-alak","v":3,"loops":[]}'));
  const o = planOut(offsetBlank(planIn(b), 2, 0).b, 2, 20).loops[0]; assert.deepEqual([o[0].x, o[0].y, o[0].r], [-42, -32, 12], 'offset mínusz X-ben is');
  assert.match(blankError(planIn({ ...b, loops: [L([[-10, 0], [10, 0], [-10, 10], [10, 10]])] })), /X\S+ Y\S+ körül/); assert.equal(blankLabel(b), 'rajzolt alakú lap, befoglaló mérete 80 × 60 × 20 mm');
  const P = { poly: planLoops(b), box: B.box }; assert.equal(rayPart(P, [20, 0, 50], [0, 0, 1]), -48); assert.equal(rayPart(P, [0, 0, 50], [0, 0, 1]), null); assert.equal(Math.round(rayPart(P, [0, 0, 0], [1, 0, 0])), 40);
  console.log('OK felülnézetben rajzolt nyersdarab');
}
// ---------- gravírozás ----------
{
  const E = await import('../src/cnc/engrave.js'), T = await import('../src/cnc/imgtrace.js'), { interpretMill } = await import('../src/cnc/mill.js'), o = { ...E.DEF, d: .3, q: .2 };
  const L = [E.circle(10, 0, 5), { k: 'path', c: false, p: [[0, 0], [10, 20]] }, { k: 'path', c: false, p: [[10, 30], [10, 20]] }], G = E.engraveCode(L, o); assert.equal(G.paths, 2, 'az egymáshoz érő vonalak összefűzve'); assert.ok(G.lines.includes('G3X15.Y0.I5.J0.F400.') || G.lines.includes('G3X5.Y0.I-5.J0.F400.'), G.lines.join()); assert.equal(G.lines.filter(l => /^G1Z-\.3F/.test(l)).length, 2);
  // a program visszaolvasva ugyanazt a rajzot adja
  const res = interpretMill(G.lines.join('\n') + '\nM30', { control: 'fanuc', tools: [] }), cut = res.trace.flatMap(e => e.segs).filter(s => (s.type === 'feed' || s.type === 'arc') && s.to.z < 0), ln = cut.filter(s => s.type === 'arc'); assert.equal(ln.length, 4); assert.ok(ln.every(s => Math.abs(s.arc.cu - 10) < 1e-6 && Math.abs(s.arc.cv) < 1e-6)); assert.ok(!res.warnings || !res.warnings.length, JSON.stringify(res.warnings));
  const t = { k: 'text', s: 'Árvíztűrő\n12', x: 0, y: 0, h: 6, a: 0 }; assert.equal(E.badChars('Árvíztűrő tükörfúrógép 0123456789 ()-+/.,:!?'), ''); assert.equal(E.badChars('a@'), '@'); assert.ok(E.textPaths(t).length > 15); assert.deepEqual(E.move(t, E.about(0, 0, 2, 90)).a, 90); assert.ok(Array.isArray(E.move(t, [-1, 0, 0, 1, 0, 0])));
  const dxf = b => ['0', 'SECTION', '2', 'HEADER', '9', '$INSUNITS', '70', '1', '0', 'ENDSEC', '0', 'SECTION', '2', 'ENTITIES', ...b.trim().split(/\s+/), '0', 'ENDSEC', '0', 'EOF'].join('\n');
  const q = E.parseDxf(dxf('0 LINE 10 0 20 0 11 1 21 0 0 ARC 10 1 20 1 40 1 50 270 51 0 0 LWPOLYLINE 70 1 10 5 20 5 42 1 10 7 20 5 42 1 0 HATCH 8 0')); assert.equal(q.unit, 25.4); assert.equal(q.list.length, 2, 'vonal és érintő ív egy vonal'); assert.deepEqual(q.skip, { HATCH: 1 }); assert.deepEqual(E.bounds(q.list).map(v => +v.toFixed(3)), [0, 177.8, 0, 152.4]);
  assert.throws(() => E.parseDxf('valami\nmás')); assert.throws(() => E.decodeDxf(new TextEncoder().encode('AC1027abc').buffer), /DWG/); assert.deepEqual(E.findBlock('O1\n' + G.lines.join('\n') + '\nM30'), [1, G.lines.length]); assert.equal(E.findBlock('O1\nM30'), null);
  assert.equal(E.cleanEngrave({ list: [{ k: 'path', p: [[0, 'x'], [1, 1]] }, { k: 'path', p: [[0, 0], [1, 1]] }], o: { w: 'G54;M30', d: 'x' } }).o.w, 'G54'); assert.ok(E.check([], o));
  // kétszínű kép: gyűrű és egy lap
  const w = 240, h = 160, d = new Uint8ClampedArray(w * h * 4), f = (x, y) => { const r = Math.hypot(x - 70, y - 80); return (r < 50 && r > 25) || (x > 150 && x < 220 && y > 30 && y < 120); }; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let c = 0; for (let i = 0; i < 16; i++) c += f(x + (i % 4 + .5) / 4, y + ((i >> 2) + .5) / 4) ? 0 : 1; const k = (y * w + x) * 4; d[k] = d[k + 1] = d[k + 2] = 20 + c / 16 * 220; d[k + 3] = 255; }
  const g = T.grayOf(d, w, h), R = T.trace(g, w, h, { th: T.threshold(g), neg: false, mode: 'edge', tol: .6, min: 5 }); assert.deepEqual(R.map(s => s.p.length).sort(), [2, 2, 4], JSON.stringify(R)); const c = R.filter(s => s.p.length === 2).map(s => Math.round((s.p[0][0] - s.p[1][0]) / 2)).sort(); assert.deepEqual(c, [25, 50]);
  const M = T.trace(g, w, h, { th: 128, neg: false, mode: 'mid', tol: 1, min: 20 }).filter(s => s.c); assert.equal(M.length, 1, 'a gyűrű közepe egy zárt vonal');
  {   // többsoros szöveg, igazítás, betűtípus körvonala
    const t = { k: 'text', s: 'AB\nI', x: 10, y: 5, h: 6, a: 0 }, w = b => b[1] - b[0], B0 = E.bounds([t]), R = E.bounds([{ ...t, al: 'r' }]), C0 = E.bounds([{ ...t, al: 'c' }]); assert.ok(Math.abs(B0[0] - 10) < 1e-6 && Math.abs(R[1] - 10) < 1e-6 && Math.abs((C0[0] + C0[1]) / 2 - 10) < .01 && Math.abs(w(B0) - w(R)) < 1e-6); assert.ok(Math.abs(B0[2] - (5 - 1.6 * 6)) < 1e-6, 'második sor');
    const X = E.textBox({ ...t, a: 90 }); assert.ok(X[1][1] > X[0][1] && Math.abs(X[0][0] - X[1][0]) < 1e-9); E.setFontLine((s, q) => ({ w: s.length, P: [{ c: true, p: [[0, 0], [s.length, 0], [s.length, 1]] }] })); const F1 = E.bounds([{ ...t, f: 'Próba', ls: 2 }]); assert.deepEqual(F1.map(v => +v.toFixed(6)), [10, 22, -7, 11]); E.setFontLine(null);
    {   // tördelés, doboz, kitöltés
      E.setFontLine((s, q) => ({ w: s.length, P: [{ c: true, p: [[0, 0], [s.length, 0], [s.length, 1], [0, 1]] }] })); const q = { k: 'text', s: 'egy kettő három', x: 0, y: 0, h: 2, a: 0, f: 'P', w: 18.2 }; assert.deepEqual(E.wrap(q), ['egy kettő', 'három']); assert.deepEqual(E.wrap({ ...q, w: 6 }), ['egy', 'ket', 'tő', 'hár', 'om']); assert.equal(E.textBox({ ...q, bh: 3 }).full, true); assert.ok(!E.textBox({ ...q, bh: 7 }).full);
      const A = E.textBox(q)[3], M = E.reshape(q, { h: 3, al: 'c' }), Bq = E.textBox(M)[3]; assert.ok(Math.abs(A[0] - Bq[0]) < 1e-9 && Math.abs(A[1] - Bq[1]) < 1e-9, 'a bal felső sarok a helyén'); const ft = E.fitText({ ...q, bh: 20 }); assert.ok(!E.textBox(ft).full && ft.h > q.h);
      const H = E.textPaths({ ...q, s: 'ab', w: undefined, m: 'fill', fp: .5 }); assert.equal(H.length, 2, 'körvonal és egy összefűzött kitöltés'); assert.equal(H[1].p.length, 8); assert.ok(H[1].p.every(p => p[0] >= -1e-9 && p[0] <= 4 + 1e-9 && p[1] > 0 && p[1] < 2)); assert.ok(Math.abs(E.move(q, E.about(0, 0, 2)).w - 36.4) < 1e-9); E.setFontLine(null);
    }
    const c = E.cleanEngrave({ list: [{ ...t, f: 'A"b\\', b: true, al: 'x', ls: -1, sp: .1 }] }).list[0]; assert.deepEqual(c, { ...t, f: 'Ab', b: 1, sp: .1 });
  }
  {   // görbe a pontokon át, szabadkézi, szöveg köríven és görbén
    const q = [[0, 0], [10, 8], [22, -4], [30, 3]], g = E.rebuild({ k: 'path', c: false, q, p: q }), P = [g.p[0], ...E.segsOf(g).flatMap(([a, b]) => E.flat(a, b, .005))]; for (const z of q) assert.ok(Math.min(...P.map(p => Math.hypot(p[0] - z[0], p[1] - z[1]))) < .15, 'átmegy a ponton'); assert.ok(g.p.length < 60 && g.p.some(p => p[2]), 'ívekből áll');
    const kor = Array.from({ length: 200 }, (_, i) => [20 * Math.cos(i / 200 * 2 * Math.PI) + (i % 2 ? .02 : -.02), 20 * Math.sin(i / 200 * 2 * Math.PI)]), f = E.smoothPoints(kor, .15, true); assert.ok(f.length > 8 && f.length < 60);
    const t = { k: 'text', s: 'OHO', x: 0, y: 0, h: 5, a: 0, al: 'c', cv: E.circle(0, 0, 20), rv: 1 }, R = l => l.flatMap(z => z.p.map(p => Math.hypot(p[0], p[1]))), A = E.textPaths(t), b = E.bounds([t]); assert.ok(Math.min(...R(A)) > 19.6 && Math.max(...R(A)) < 25.6, 'a körön kívül'); assert.ok(b[2] > 0 && Math.abs(b[0] + b[1]) < .2, 'felül, középen');
    const D = E.textPaths({ ...t, rv: undefined }); assert.ok(Math.max(...R(D)) < 20.3 && E.bounds([{ ...t, rv: undefined }])[3] < 0, 'alul, belül'); const Bd = E.textPaths({ ...t, bend: 1, cg: 1 }); assert.ok(Math.min(...R(Bd)) > 19.95 && Bd.length === A.length + 1); assert.ok(E.textBox({ ...t, s: 'O'.repeat(60) }).full);
    const M = E.move(t, E.about(0, 0, 2)), c = E.cleanEngrave({ list: [t, g] }).list; assert.ok(Math.abs(E.bounds([M])[3] - 2 * b[3]) < .1); assert.deepEqual([c[0].rv, c[0].cv.c, c[1].q.length], [1, true, 4]); assert.ok(!E.offCurve(t).cv); assert.equal(E.onCurve({ ...t, cv: undefined }, { c: false, p: [[10, 0], [0, 0]] }).rv, 1, 'balról jobbra olvasható');
  }
  console.log('OK gravírozás: pálya, betűk, DXF, vonal a képből');
  {   // tervezőasztal: síkgeometria
    const G = await import('../src/cnc/geom2d.js'), L = (a, b) => ({ k: 'path', c: false, p: [a, b] }), R = (x, y, w, h) => ({ k: 'path', c: true, p: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }), f = v => JSON.parse(JSON.stringify(v, (k, x) => (typeof x === 'number' ? +x.toFixed(3) + 0 : x))), P = s => f(s).p, near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6, `${m || ''} ${a} ${b}`), h = (i, seg, at) => ({ i, seg, at });
    const l = [L([-10, 0], [10, 0]), L([-3, -5], [-3, 5]), L([4, -5], [4, 5]), G.circle(0, 0, 8)]; assert.deepEqual(G.trim(l, 0, 0, .5).map(P), [[[-10, 0], [-3, 0]], [[4, 0], [10, 0]]]); assert.deepEqual(G.trim(l, 0, 0, .97).map(P), [[[-10, 0], [8, 0]]]); near(G.length(G.trim([L([-3, -9], [-3, 9]), G.circle(0, 0, 8)], 1, 0, .5)[0]), 16 * Math.acos(3 / 8), 'levágott kör'); assert.deepEqual(G.trim([L([0, 0], [1, 0])], 0, 0, .5), []);
    assert.deepEqual(P(G.extend([L([0, 0], [2, 0]), l[2]], 0, 1)), [[0, 0], [4, 0]]); assert.deepEqual(P(G.extend([L([0, 0], [-2, 0]), G.circle(5, 0, 2)], 0, 0)), [[3, 0], [-2, 0]]); near(G.length(G.extend([G.arcFrom([0, 0], [5, 0], Math.PI / 4), L([-1, 0], [-1, 9])], 0, 1)), 5 * Math.acos(-.2), 'ív tovább'); assert.equal(G.extend([L([0, 0], [2, 0])], 0, 1), null);
    const q = G.corner(R(0, 0, 20, 10), 2, 'fil', 3); near(G.area(q), 200 - 9 * (1 - Math.PI / 4), 'lekerekítés'); assert.equal(G.corner(R(0, 0, 20, 10), 2, 'fil', 11), null, 'nem fér be'); near(G.area(G.corner(R(0, 0, 20, 10), 0, 'cha', 2)), 198); assert.deepEqual(P(G.cornerTwo([L([0, 0], [10, 0]), L([15, 5], [15, 20])], h(0, 0, [5, 0]), h(1, 0, [15, 12]), 'fil', 2).set[0][1]), [[0, 0], [13, 0, .414], [15, 2], [15, 20]]); assert.deepEqual(P(G.meetTwo([L([0, 0], [10, 0]), L([5, -5], [5, 20])], h(0, 0, [2, 0]), h(1, 0, [5, 12])).set[0][1]), [[0, 0], [5, 0], [5, 20]]);
    const z = G.filletOf([[-20, 12], [20, 12]], G.segsOf(G.circle(0, 0, 8))[0], 3, [15, 12], [7, 3.5]); near(z.c[1], 9); near(Math.hypot(...z.c), 11, 'érintő lekerekítés körhöz');
    near(G.area(G.offset(R(0, 0, 20, 10), 2)), 96); near(G.area(G.offset(G.circle(0, 0, 5), -1)), 36 * Math.PI); assert.deepEqual([G.sideOf(R(0, 0, 20, 10), [5, 5]), G.sideOf(R(0, 0, 20, 10), [5, -5])], [1, -1]); near(G.length(G.arc3([5, 0], [0, 5], [0, -5])), 7.5 * Math.PI); near(G.length(G.polygon([0, 0], [10, 0], 6)), 60); near(G.area(G.slot([0, 0], [10, 0], 4)), 40 + 4 * Math.PI); assert.deepEqual(f(G.angle([[0, 0], [10, 0]], [[0, 0], [-5, 5]])), { h: 45, o: 135, at: [0, 0] });
    near(G.length(G.split(G.circle(0, 0, 5), 0, .5)[0]), 10 * Math.PI); assert.equal(G.explode(q).length, 5); assert.deepEqual(f(G.xform({ k: 'xl', x: 1, y: 0, a: 90 }, G.mirrorM([0, 0], [1, 1]))), { k: 'xl', x: 0, y: 1, a: 0 }); assert.deepEqual(f(G.reverse(q).p.length), 5); near(G.area(G.reverse(q)), G.area(q));
    const s = (L_, a, b, o, fr) => { const r = G.snaps(L_, a, b, o, fr); return r && [r.t, ...f(r.at)]; }; assert.deepEqual(s(l, [4.1, .1], 1), ['cross', 4, 0]); assert.deepEqual(s([G.circle(0, 0, 5)], [2.6, 4.2], .5, {}, [10, 0]), ['tan', 2.5, 4.33]); assert.deepEqual(s([R(0, 0, 20, 10)], [10.2, .1], 1), ['mid', 10, 0]); assert.deepEqual(s([R(0, 0, 20, 10)], [10.2, .1], 1, { mid: false, near: false }), null);
    assert.deepEqual(E.parseDxf(['0', 'SECTION', '2', 'ENTITIES', '0', 'POINT', '8', '0', '10', '5', '20', '6', '0', 'ENDSEC', '0', 'EOF'].join('\n')).pts, [[5, 6]]);
  }
  console.log('OK tervezőasztal: levágás, lekerekítés, eltolás, ugrás, mérés');
  {   // méretek: a szám átírására a rajz igazodik
    const G = await import('../src/cnc/geom2d.js'), M = await import('../src/cnc/dims.js'), IO = await import('../src/cnc/drawio.js'), { cleanDesk } = await import('../src/ui/desk.js'), P = s => JSON.parse(JSON.stringify(s.p, (k, x) => (typeof x === 'number' ? +x.toFixed(3) + 0 : x))), lin = (d, a, b, o = {}) => ({ k: 'l', d, a, b, m: [0, 10], ...o }), box = (x, y, w, h) => ({ k: 'path', c: true, p: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
    let r = box(0, 0, 80, 40); for (const v of [3, 2, 1, 0]) r = G.corner(r, v, 'fil', 5); const l = [r, G.circle(20, 20, 6), G.circle(60, 20, 6)], c = s => G.circleOf(s), go = (L, d, v) => { const q = M.drive(L, d, v); assert.ok(!q.error, q.error); const n = M.follow(L, [d], q.list); assert.ok(Math.abs(M.value(n[0]) - v) < 1e-6, 'a méret az új értéket mutatja'); return q.list; };
    let q = go(l, lin('x', [0, 40], [80, 40]), 100); assert.deepEqual(P(q[0]), [[0, 5, .414], [5, 0], [95, 0, .414], [100, 5], [100, 35, .414], [95, 40], [5, 40, .414], [0, 35]]); assert.equal(c(q[2]).x, 60, 'a furat a helyén marad'); assert.equal(c(go(l, lin('x', [20, 20], [60, 20]), 50)[2]).x, 70); assert.equal(c(go(l, lin('d', [20, 20], [60, 20], { f: 1 }), 30)[1]).x, 30, 'fordítva'); assert.equal(c(go(l, lin('x', [20, 20], [0, 0]), 25)[1]).x, 25, 'a nullpont nem mozdul');
    assert.equal(c(go(l, { k: 'r', d: 'dia', c: [20, 20], r: 6, m: [3, 3] }, 20)[1]).r, 10); const A = G.arcOf(...G.segsOf(r)[0]); q = go(l, { k: 'r', d: 'r', c: [A.x, A.y], r: A.r, sp: [A.a, A.w], m: [3, 3] }, 8); assert.deepEqual(P(q[0]).slice(0, 3), [[0, 8, .414], [8, 0], [75, 0, .414]]); assert.ok(M.drive(l, { k: 'r', d: 'r', c: [A.x, A.y], r: A.r, sp: [A.a, A.w], m: [3, 3] }, 60).error);
    q = go([{ k: 'path', c: false, p: [[0, 0], [20, 0], [20, 10], [30, 10]] }], { k: 'a', s: [[0, 0], [20, 0]], u: [[20, 0], [20, 10]], m: [-5, 5] }, 120); assert.deepEqual(P(q[0]), [[0, 0], [20, 0], [25, 8.66], [33.66, 3.66]]); const e = G.corner({ k: 'path', c: false, p: [[0, 0], [20, 0], [20, 10]] }, 1, 'fil', 3), E_ = G.segsOf(e).map(g => g.map(p => p.slice(0, 2))); q = go([e], { k: 'a', s: E_[0], u: E_[2], m: [-5, 5] }, 60); assert.deepEqual(P(q[0]).at(-1), [15, 8.66]); q = go([box(0, 0, 30, 20), { k: 'path', c: false, p: [[5, 0], [15, 5]] }], { k: 'a', s: [[5, 0], [15, 5]], u: [[0, 0], [30, 0]], m: [9, 2] }, 45); assert.deepEqual(P(q[0]), [[0, 0], [30, 0], [30, 20], [0, 20]], 'a szabad vonal fordul');
    const d = [lin('x', [0, 40], [80, 40], { n: '±0,1' }), lin('x', [20, 20], [60, 20])]; assert.equal(M.textOf(d[0]), '80 ±0,1'); assert.equal(M.follow(l, d, l.slice(0, 2)).length, 1, 'a törölt furat mérete is eltűnik'); assert.deepEqual(M.follow(l, d, l.map(s => G.xform(s, [1, 0, 0, 1, 5, 0])))[1].b, [65, 20]);
    const t = IO.drawText(l, d, 'Próba ő'), b = IO.parseDraw(t, cleanDesk); assert.ok(IO.isDraw(t)); assert.deepEqual([b.list.length, b.dims, b.name], [3, d, 'Próba ő']); const x = IO.dxfOf(l, d, 3), y = E.parseDxf(x); assert.deepEqual([y.list.length, y.noUnit], [3, false], 'a méretvonalak nem a darab részei'); const o = { paper: 'A4', land: true, title: 'Őz', guide: false }; o.k = IO.fitScale(l, d, o); assert.equal(o.k, 2); const p = IO.pdfOf(l, d, o); assert.ok(!/[^\x00-\x7f]/.test(t + x + p)); assert.equal(+/startxref\n(\d+)/.exec(p)[1], p.indexOf('xref\n0 '));
  }
  console.log('OK tervezőasztal: méretek, rajzfájl, DXF, PDF');
  {   // megmunkálás a rajzból: a szerszám közepe mindenhol sugárnyira van a kontúrtól
    const G = await import('../src/cnc/geom2d.js'), C = await import('../src/cnc/machining.js'), IO = await import('../src/cnc/drawio.js'), { interpretMill, millSegPoint } = await import('../src/cnc/mill.js'), T = { t: 1, dia: 10, shape: 'flat', len: 60 }, op = (s, i = 1) => ({ ...s, op: [i] }); let r = { k: 'path', c: true, p: [[0, 0], [80, 0], [80, 40], [0, 40]] }; for (const v of [3, 2, 1, 0]) r = G.corner(r, v, 'fil', 8);
    const X = [r, G.reverse(r), { k: 'path', c: true, p: [[0, 0], [60, 0], [60, 20], [25, 20], [25, 50], [0, 50]] }, G.circle(10, 10, 14), G.slot([0, 0], [40, 10], 24), { k: 'path', c: false, p: [[0, 0], [30, 0, .3], [50, 20], [80, 20]] }]; for (const s of X) for (const side of s.c ? ['out', 'in'] : ['out', 'flip']) for (const comp of [false, true]) for (const conv of [false, true]) {
      const q = C.codeOf([op(s)], { ...C.MILL, id: 1, side, comp, conv, q: 3, al: .1 }, T); assert.ok(!q.error, q.error); const res = interpretMill('O1\n' + q.lines.join('\n') + '\nM30', { tools: [T] }); let m = Infinity; for (const e of res.trace) for (const g of e.segs || []) if (g.type !== 'rapid') for (let u = 0; u <= 1; u += .125) { const p = millSegPoint(g, u); if (p.z < 0) m = Math.min(m, ...G.segsOf(s).map(z => G.nearest(z, [p.x, p.y]).d)); } assert.ok(Math.abs(m - (comp ? .1 : 5.1)) < .002, `${side} ${comp} ${conv}: ${m}`);
      const A = q.tracks[0]; assert.equal(G.sideOf(s, A.a.c) * (s.c ? Math.sign(G.sideOf(s, s === X[1] ? [40, 20] : [10, 10])) : 1), s.c ? (side === 'in' ? 1 : -1) : side === 'flip' ? -1 : 1, 'a jó oldalon'); }
    assert.ok(C.codeOf([op(G.circle(0, 0, 4))], { ...C.MILL, id: 1, side: 'in' }, T).error, 'nem fér el'); const H = [[0, 0], [20, 0], [40, 0], [0, 20], [20, 20], [40, 20]].map(([x, y]) => op(G.circle(x, y, 3))), q = C.codeOf([...H, op({ k: 'pt', x: 20, y: 20 }), { k: 'pt', x: 99, y: 0 }], { ...C.DRILL, id: 1, cyc: 'G83', d: 12, tip: true }, { t: 1, dia: 6, shape: 'drill', param: '118' }); assert.equal(q.n, 6); assert.ok(q.lines.includes('G99G83Z-13.803R2.Q3.F150.')); assert.ok(C.codeOf(H, { ...C.DRILL, id: 1, cyc: 'G84', s: 500, p: 1.25 }, T).lines.some(l => l.endsWith('F625.')));
    const O = [{ ...C.DRILL, id: 3, h: 5 }], b = IO.parseDraw(IO.drawText([op(H[0], 3)], [], 'a', O), (await import('../src/ui/desk.js')).cleanDesk); assert.deepEqual([b.ops, b.list[0].op], [O, [3]]); assert.equal(C.cleanOps([{ id: 1, k: 'mill', w: 'G54;M30', side: 'x' }])[0].w, 'G54'); assert.ok(E.findBlock('O1\n' + q.lines.join('\n') + '\nM30', C.nameOf({ id: 1, k: 'drill' })));
    const p = IO.pdfOf([r], [], { paper: 'A4', land: true, k: 1, img: { w: 2, h: 1, hex: 'ffd8', pos: 'foot' } }); assert.ok(p.includes('/I 6 0 R') && +/startxref\n(\d+)/.exec(p)[1] === p.indexOf('xref\n0 '));
  }
  console.log('OK tervezőasztal: fúrás és kontúrmarás a rajzból');
  {   // simítás a Z–X rajzból: a csúcssugár közepe mindenhol sugárnyira van a kontúrtól
    const G = await import('../src/cnc/geom2d.js'), C = await import('../src/cnc/machining.js'), M = await import('../src/cnc/dims.js'), { interpret, segPoint } = await import('../src/cnc/interp.js'), { compLathe } = await import('../src/cnc/comp.js'), { noseOf, toolShape } = await import('../src/cnc/lathetool.js'), P = (p, c = false) => ({ k: 'path', c, p, op: [1] });
    const run = (s, o, def) => { const T = { ...noseOf(def), poly: toolShape(def).insert }, q = C.codeOf([s], { ...C.TURN, id: 1, ...o }, T); if (q.error) return q; const r = interpret('O1\n' + q.lines.join('\n') + '\nM30', { ref: { x: 200, z: 100 } }); compLathe(r.trace, () => T); let m = Infinity; const K = G.segsOf(q.turn.K0); for (const e of r.trace) for (const g of e.segs) if (g.type === 'feed' || g.type === 'arc') for (const [x, z] of g.co || Array.from({ length: 9 }, (_, i) => { const p = segPoint(g, i / 8); return [p.r, p.z]; })) m = Math.min(m, ...K.map(k => G.nearest(k, [z + T.c[1], x + T.c[0]]).d)); assert.ok(Math.abs(m - T.re - (o.al || 0)) < .002, `${JSON.stringify(o)}: ${m}`); return q; };
    const kd = { shape: 'D55', re: .4, pose: 'ko' }, bd = { ...kd, pose: 'bo' }; let t = P([[0, 0], [0, 12], [-20, 12], [-20, 20], [-50, 20], [-50, 30], [-70, 30], [-70, 0]], true); t = { ...G.corner(G.corner(t, 2, 'fil', 2), 1, 'cha', 1.5), op: [1] }; const ring = P([[0, 15], [0, 30], [-40, 30], [-40, 10], [-25, 10], [-25, 15]], true), full = P([[0, -12], [0, 12], [-20, 12], [-20, 20], [-50, 20], [-50, -20], [-20, -20], [-20, -12]], true), wave = P([[0, 10], [-15, 18, -.3], [-30, 18], [-45, 25]]);
    for (const comp of [true, false]) { for (const s of [t, ring, full, wave]) run(s, { comp }, kd); run(ring, { comp, inner: true }, bd); run(wave, { comp, al: .3 }, kd); run(wave, { comp, rev: true }, { ...kd, pose: 'kt' }); run(t, { comp, a: [-20, 14], b: [-50, 25] }, kd); run(P([[0, 20], [-10, 20], [-10, 15], [-30, 15], [-30, 20], [-50, 20]]), { comp, a: [-10, 15], b: [-30, 20] }, kd); }
    const q = run(full, {}, kd); assert.deepEqual(q.lines.filter(l => /^G1/.test(l)), ['G1G42X0.Z0.F0.12', 'G1X24.', 'G1Z-20.', 'G1X40.', 'G1Z-50.', 'G1G40X44.']); assert.ok(run(ring, { inner: true }, bd).lines.some(l => l.startsWith('G1G41'))); assert.ok(run(P([[-5, 20], [-15, 10], [-35, 10], [-50, 22]]), {}, kd).hit, 'a lapka oldala belemetsz'); assert.ok(run(P([[0, 10], [-10, 10, -.414], [-10.3, 10.3], [-10.3, 20]]), {}, { ...kd, re: 1.2 }).error, 'kis belső ív');
    const d = { k: 'l', d: 'y', a: [-5, 12], b: [-5, 0], m: [10, 0], o: 1 }, s = [P([[0, 0], [0, 12], [-20, 12], [-20, 20]])]; assert.equal(M.textOf(d), 'Ø24'); assert.deepEqual(M.drive(s, d, 26).list[0].p.map(p => p[1]), [0, 13, 13, 20]); assert.deepEqual(M.cleanDims([d]), [d]);
  }
  console.log('OK tervezőasztal: simítás az esztergált darab rajzából');
  {   // nagyolás G71 / G72 és simítás G70: a fogások a ráhagyáson kívül, a simítás sugárnyira a kontúrtól
    const G = await import('../src/cnc/geom2d.js'), C = await import('../src/cnc/machining.js'), { rawOf } = await import('../src/cnc/turning.js'), { interpret, segPoint } = await import('../src/cnc/interp.js'), { compLathe } = await import('../src/cnc/comp.js'), { noseOf, toolShape } = await import('../src/cnc/lathetool.js'), { findBlock } = await import('../src/cnc/engrave.js'), P = (p, c = false) => ({ k: 'path', c, p, op: [1] }), mk = d => ({ ...noseOf(d), poly: toolShape(d).insert });
    const run = (s, o, def) => { const T = mk(def), q = C.codeOf([s], { ...C.ROUGH, id: 1, ...o }, T); if (q.error) return q; const text = 'O1\n' + q.lines.join('\n') + '\nM30', L = text.split('\n'), r = interpret(text, { ref: { x: 200, z: 100 } }); compLathe(r.trace, () => T); const K = G.segsOf(q.turn.K); let fin = Infinity, rgh = Infinity; for (const e of r.trace) for (const g of e.segs) { const last = /G70P/.test(L[e.line]); if (last && g.type === 'rapid') continue; for (const [x, z] of (last && g.co) || Array.from({ length: 9 }, (_, i) => { const p = segPoint(g, i / 8); return [p.r, p.z]; })) { const d = Math.min(...K.map(k => G.nearest(k, last ? [z + T.c[1], x + T.c[0]] : [z, x]).d)); if (last) fin = Math.min(fin, d); else rgh = Math.min(rgh, d); } } assert.ok(Math.abs(fin - T.re) < .002, `G70 ${JSON.stringify(o)}: ${fin}`); assert.ok(rgh > .05, `${q.turn.raw} ${JSON.stringify(o)}: ${rgh}`); return q; };
    const kd = { shape: 'D55', re: .4, pose: 'ko' }, bd = { ...kd, pose: 'bo' }; let t = P([[0, 0], [0, 12], [-20, 12], [-20, 20], [-50, 20], [-50, 30], [-70, 30], [-70, 0]], true); t = { ...G.corner(G.corner(t, 2, 'fil', 2), 1, 'cha', 1.5), op: [1] }; const ring = P([[0, 15], [0, 30], [-40, 30], [-40, 10], [-25, 10], [-25, 15]], true), val = P([[-5, 20], [-20, 14], [-35, 14], [-50, 22]]);
    for (const comp of [true, false]) for (const cyc of ['G71', 'G72']) { run(t, { comp, cyc }, kd); run(t, { comp, cyc, raw: 66, rz: 1.5, d: 1.2 }, kd); run(ring, { comp, cyc }, kd); run(ring, { comp, cyc, inner: true, raw: 18 }, bd); }
    const q = run(t, {}, kd); assert.ok(q.lines.includes('G71P901Q902U.5W.1F0.25') && q.lines.includes('N901G0G42X0.') && q.lines.includes('N902G1G40X62.') && q.lines.includes('G70P901Q902')); assert.ok(run(t, { cyc: 'G72' }, kd).lines.includes('N901G0G41Z-70.')); assert.ok(run(ring, { inner: true }, bd).lines.includes('G71P901Q902U-.5W.1F0.25')); assert.equal(rawOf([t], C.ROUGH), 60);
    const z = run(val, {}, { ...kd, shape: 'V35' }); assert.ok(z.turn.pocket && /^N901G0G42X40\.Z/.test(z.lines.find(l => l.startsWith('N901'))), 'zsebnél mindkét tengely'); assert.ok(run(val, { cyc: 'G72' }, kd).error, 'visszafordul'); assert.ok(run(t, { raw: 40 }, kd).error, 'kis nyers'); assert.ok(run(P([[0, 10], [-20, 10], [-15, 20], [-30, 20]]), {}, kd).error, 'aláfordul');
    const two = C.codeOf([{ ...t, op: [2] }], { ...C.ROUGH, id: 2, ft: 3, n: 911 }, { ...mk({ ...kd, shape: 'C80', re: .8 }), fin: mk(kd) }); assert.ok(two.lines.includes('T0303') && two.lines.includes('G70P911Q912')); assert.ok(findBlock(two.lines.join('\n'), 'RAJZ 2 NAGYOLAS')); assert.equal(C.cleanOps([{ id: 1, k: 'rough', cyc: 'G99', fin: 'x' }])[0].cyc, 'G71'); assert.ok(C.codeOf([t], { ...C.ROUGH, id: 1, fin: false }, mk(kd)).lines.every(l => !/G70|G4[12]/.test(l)));
  }
  console.log('OK tervezőasztal: nagyolás és simítás ciklussal');
  {   // egymást tartó méretek, lakat, egybeesés
    const S = await import('../src/cnc/constrain.js'), M = await import('../src/cnc/dims.js'), G = await import('../src/cnc/geom2d.js'), box = (x, y, w, h) => ({ k: 'path', c: true, p: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] }), L = (a, b) => ({ k: 'path', c: false, p: [a, b] }), lin = (d, a, b, o = {}) => ({ k: 'l', d, a, b, m: [0, 9], ...o }), X = q => +G.circleOf(q).x.toFixed(6), P = s => JSON.parse(JSON.stringify(s.p, (k, x) => (typeof x === 'number' ? +x.toFixed(4) + 0 : x)));
    const go = (l, D, n, v) => { const q = M.drive(l, D[n], v), z = S.solve({ base: l, start: q.error ? l : q.list, dims: D, want: new Map([[n, v]]), ang: M.signs, pin: [[n, 0]], turn: D[n].k === 'a' }); if (!z.error) M.follow(l, D, z.list).forEach((d, i) => { if (S.holds(d)) assert.ok(Math.abs(M.value(d) - (i === n ? v : M.value(D[i]))) < 1e-5, `${i}. méret: ${M.value(d)}`); }); return z; };
    let r = box(10, 10, 80, 40); for (const v of [3, 2, 1, 0]) r = G.corner(r, v, 'fil', 5); const a = G.circle(30, 30, 6), b = G.circle(70, 30, 6), l = [r, a, b], D = [lin('x', [10, 50], [90, 50]), lin('x', [70, 30], [90, 30]), lin('x', [30, 30], [70, 30])]; let q = go(l, D, 0, 100); assert.deepEqual([X(q.list[1]), X(q.list[2])], [50, 90]); assert.equal(q.list[0].p[1][0], 15, 'a bal oldal áll'); assert.equal(X(go(l, D.slice(0, 1), 0, 100).list[2]), 70, 'méret nélkül nem mozdul');
    const T = lin('x', [10, 30], [30, 30]); q = go(l, [...D, T], 0, 100); assert.ok(q.error && /20/.test(S.why(q, [...D, T]))); assert.ok(!go(l, [...D, { ...T, i: 1 }], 0, 100).error); assert.equal(M.textOf({ ...T, i: 1 }), '(20)'); q = go([r, { ...a, fx: 1 }, b], D, 2, 50); assert.deepEqual([X(q.list[1]), X(q.list[2]), +q.list[0].p[0][0].toFixed(6)], [30, 80, 20]); assert.ok(go([r, { ...a, fx: 1 }, { ...b, fx: 1 }], D, 2, 50).error, 'lakat');
    const V = [L([0, 0], [30, 0]), L([0, 0], [20, 20])], E2 = [{ k: 'a', s: [[0, 0], [30, 0]], u: [[0, 0], [20, 20]], m: [9, 4] }, lin('d', [0, 0], [20, 20])]; q = go(V, E2, 0, 60); assert.deepEqual(P(q.list[1])[1], [14.1421, 24.4949]); q = go([G.circle(0, 0, 10), L([-30, 10], [0, 10])], [{ k: 'r', d: 'dia', c: [0, 0], r: 10, m: [3, 3] }], 0, 30); assert.deepEqual(P(q.list[1]), [[-30, 15], [0, 15]], 'az érintő marad');
    q = S.solve({ base: l, start: l.map((s, i) => (i === 2 ? G.xform(s, [1, 0, 0, 1, 7, 5]) : s)), dims: D.slice(0, 1).concat(lin('x', [70, 30], [90, 30])), ang: M.signs, drag: true, grab: new Set([2]) }); const c = G.circleOf(q.list[2]), w = q.list[0].p.map(p => p[0]); assert.ok(Math.abs(Math.max(...w) - c.x - 20) < 1e-5 && c.y > 33, 'húzáskor is tartja'); assert.deepEqual(S.touching([L([0, 0], [5, 5]), L([5, 5], [9, 0])]), [[0, 1, 1, 0]]);
    const t = { k: 'text', s: 'AB', x: 5, y: 2, h: 6, a: 30 }, m = G.xform(t, [-1, 0, 0, 1, 0, 0]), z = G.xform(m, [-1, 0, 0, 1, 0, 0]); assert.equal(m.mi, 1); assert.ok(!z.mi && Math.abs(z.x - 5) + Math.abs(z.a - 30) < 1e-9); const A = E.bounds([t]), B = E.bounds([m]); assert.ok(Math.abs(A[0] + B[1]) + Math.abs(A[1] + B[0]) + Math.abs(A[2] - B[2]) < 1e-6, 'tükrözött szöveg');
  }
  console.log('OK tervezőasztal: egymást tartó méretek, lakat, tükrözött szöveg');
  // domborzat: a gömbvégű maró sehol sem mehet a kívánt felület alá, a magasságmező ugyanazt az anyagot hagyja, mint a külön nyomok
  const Rl = await import('../src/cnc/relief.js'), MS = await import('../src/cnc/millstock.js'), { buildTimeline } = await import('../src/cnc/timeline.js'), n = 80, hg = new Float32Array(n * n), want = (x, y) => 2 * (1 - Math.exp(-(x * x + y * y) / 18)); for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x + .5) / 4 - 10, v = 10 - (y + .5) / 4; hg[y * n + x] = 1 - want(u, v) / 2; }
  const ball = { t: 5, dia: 3, len: 40, shape: 'ball' }, prof = Rl.profOf(ball), map = Rl.depthMap({ g: hg, w: n, h: n }, [.25, 0, 0, -.25, -10, 10], { mode: 'relief', depth: 2, pitch: .3 }), RP = Rl.reliefPaths(map, { mode: 'relief', depth: 2, pitch: .3, q: 1, tol: .01 }, prof); assert.ok(RP.length >= 1); assert.ok(RP.flat().every(p => p[2] <= .001 && p[2] >= -2.001));
  const G2 = E.engraveCode([], { ...o, t: 5 }, E.NAME, RP), rs = interpretMill(G2.lines.join('\n') + '\nM30', { control: 'fanuc', tools: [] }), tl = buildTimeline({ L: rs }), base = MS.millBase(null, { shape: 'box', x0: -15, x1: 15, y0: -15, y1: 15, z: 0, h: 10 }), sim = MS.millRemoval(rs, tl.ch.L.t0, base, () => ball); assert.ok(sim.field && !sim.items.length && !sim.hits.length, 'magasságmező');
  const F = sim.field.at(1e9), top = (x, y) => F.H[Math.floor((y - F.y0) / F.c) * F.nx + Math.floor((x - F.x0) / F.c)]; let worst = 0, high = 0; for (let x = -7; x <= 7; x += .5) for (let y = -7; y <= 7; y += .5) { const e = top(x, y) + want(x, y); worst = Math.min(worst, e); high = Math.max(high, e); } assert.ok(worst > -.06 && high < .12, `${worst} ${high}`);
  assert.ok(MS.solidAt(sim, [0, 0, -.2]) && !MS.solidAt(sim, [7, 0, -1]) && MS.solidAt(sim, [7, 0, -1], 0)); sim.field.at(1e9); const keep = F.H.slice(); sim.field.at(tl.total / 2); sim.field.at(1e9); assert.ok(keep.every((v, i) => Math.abs(v - F.H[i]) < 1e-6), 'vissza- és előretekerve ugyanaz');
  const stl = new ArrayBuffer(84 + 100), dv = new DataView(stl); dv.setUint32(80, 2, true); [[0, 0, 0, 10, 0, 0, 10, 10, 5], [0, 0, 0, 10, 10, 5, 0, 10, 5]].forEach((t, i) => t.forEach((v, j) => dv.setFloat32(84 + i * 50 + 12 + j * 4, v, true))); const sm = Rl.stlMap(Rl.parseStl(stl), 100); assert.deepEqual([sm.w, sm.h, sm.dz], [100, 100, 5]); assert.ok(sm.g[5 * 100 + 50] > .9 && sm.g[95 * 100 + 50] < .1); assert.throws(() => Rl.parseStl(new TextEncoder().encode('valami').buffer), /STL/);
  const tone = Rl.reliefPaths(map, { mode: 'tone', depth: 2, pitch: 1, tol: .01 }, Rl.profOf({ dia: 6, shape: 'chamfer', param: '60', tipDia: .1 })); assert.ok(tone.length > 10 && tone.every(q => q.every(p => p[2] >= -2.001 && p[2] <= .16)));
  console.log('OK domborzat, árnyalat, magasságmező');
}
// ---------- képlet a számmezőkben ----------
{
  const { isFormula, formulaValue } = await import('../src/ui/mathfield.js');
  for (const [s, v] of [['5-2', '3'], ['8*2,2', '17.6'], ['(120-35)/2', '42.5'], ['-7,5+4', '-3.5'], ['10/3', '3.3333'], ['8x2', '16'], ['0,3-0,1*3', '0'], ['5--2', '7']]) { assert.ok(isFormula(s), s); assert.equal(formulaValue(s), v, s); }
  for (const s of ['', '5', '-5', '−5', '5,2', '-', '.5', '1e-5', '#100', 'G54', '10x0 10x20 J', 'abc']) assert.ok(!isFormula(s), s);
  for (const s of ['5-', '5/0', '(2))']) { assert.ok(isFormula(s), s); assert.equal(formulaValue(s), null, s); } assert.equal(formulaValue('7/2', true), '4');
  console.log('OK képlet a számmezőkben');
}
// ---------- LemonNC: nyersdarab a megjegyzésből, régi beállítások átvétele, szinkron-jelölések ----------
{
  const { stockFromText } = await import('../src/cnc/stock.js');
  assert.deepEqual(stockFromText('%\nO1(X)\n(NYERS D60 X 105, G54 Z0 A HOMLOKON)'), { R: 30, Ri: 0, z1: 0, z0: -105 });
  assert.deepEqual(stockFromText('(NYERS D304 X 62 FURAT D100 Z62)'), { R: 152, Ri: 50, z1: 62, z0: 0 });
  assert.equal(stockFromText('(TARCSA D300 X 60)'), null);
  const { oldSettings } = await import('../src/platform/common.js');
  const o = oldSettings({ theme: 'npp', sim: { speed: 5 }, machine: 'a', machines: [{ id: 'a' }] });
  assert.ok(o.machines.length === 1 && o.machine === 'a' && !o.theme && !o.sim);
  // ha előbb csak az egyik oldal volt nyitva, az „átugorva” jelölés ne maradjon meg
  const rd = f => interpret(readFileSync(`samples/pelda/${f}.nc`, 'utf8'), { ref });
  const a = rd('bal'), b = rd('jobb'); buildTimeline({ L: a }); const tl = buildTimeline({ L: a, R: b });
  assert.ok(tl.dual && a.trace.every(e => !e.syncSkipped) && tl.syncs.length === 3);
  // a két példaprogram gyorsjárata nem megy az anyagba
  const { simulateStock } = await import('../src/cnc/stock.js');
  const st = stockFromText(readFileSync('samples/pelda/bal.nc', 'utf8'));
  assert.equal(simulateStock([{ side: 'L', trace: a.trace, t0: tl.ch.L.t0 }, { side: 'R', trace: b.trace, t0: tl.ch.R.t0 }], st).hits.length, 0);
  console.log('OK – nyersdarab a megjegyzésből, beállítások átvétele, szinkron-jelölések');
}
// ---------- LemonNC: riasztás (#3000) és megállás-próba, kitalált programokkal ----------
{
  const { checkStops, scanStops, pickVar, describeStop } = await import('../src/cnc/stopcheck.js');
  const sub = (cnt, lim, extra = '') => `O900\n#${cnt}=#${cnt}+1\nIF[#${cnt}EQ${lim}]GOTO10\n${extra}M99\nN10\nM5\n#${cnt}=0\n#3000=1(CSERE)\nM99`;
  const main = (sync, x) => `O1\nIF[#120EQ1]THEN#530=901\nIF[#120EQ2]THEN#530=902\nM98P900\n${sync}\nT0101\nG0X${x}Z2.\nG97S500M3\nG1Z-50.F0.2\nM530\nM99`;
  const ch = (l, r, sl, sr) => ({ L: { text: main(l, 100), subs: new Map([[900, sl]]), opts: { ref: { x: 300, z: 200 }, vars: {} } }, R: { text: main(r, 80), subs: new Map([[900, sr]]), opts: { ref: { x: 300, z: 200 }, vars: {} } } });
  // a számláló után nincs szinkron: a másik oldal tovább forgácsol
  let r = checkStops(ch('', '', sub(510, 5), sub(511, 8)));
  assert.equal(r.level, 'bad'); assert.deepEqual(r.cases.map(c => c.kind), ['cutting', 'cutting', 'both']); assert.equal(r.cases[0].side, 'R'); assert.equal(r.cases[0].ts[0].start, 4);
  assert.ok(describeStop(r.cases[0].tl).some(q => q.bad && q.s === 'R'));
  // szinkron a számláló után: a másik ott vár
  r = checkStops(ch('M520', 'M520', sub(510, 5), sub(511, 8)));
  assert.equal(r.level, 'ok'); assert.deepEqual(r.cases.map(c => c.kind), ['waits', 'waits', 'both']);
  // a kiálló oldal a riasztás előtt más szinkronkódra vár
  r = checkStops(ch('M520', 'M520', sub(510, 5).replace('M5\n', 'M540\n'), sub(511, 8)));
  assert.equal(r.cases[0].kind, 'locked'); assert.equal(r.cases[0].pass.side, 'R'); assert.equal(r.cases[1].kind, 'waits');
  // vizsgálja, de nem növeli: beragad; és növeli, de nem vizsgálja
  const s1 = 'O900\nIF[#120EQ1]GOTO1\nIF[#120EQ2]GOTO2\nN1\n#510=#510+1\nIF[#510GE5]GOTO10\nIF[#511EQ7]GOTO20\nM99\nN2\n#511=#511+1\nM99\nN10\n#510=0\n#3000=1(A)\nN20\n#3000=1(B)';
  const one = { L: { text: main('', 90), subs: new Map([[900, s1]]), opts: { ref: { x: 300, z: 200 }, vars: {} } } };
  assert.deepEqual(pickVar([scanStops(one.L.text, one.L.subs)]), { n: 120, values: [1, 2] });
  const a = checkStops(one, { n: 120, v: 1 }), b = checkStops(one, { n: 120, v: 2 });
  assert.deepEqual(a.cases.map(c => [c.ts[0].n, c.stuck]), [[510, false], [511, true]]); assert.deepEqual(a.notes, [{ side: 'L', n: 511, kind: 'uncounted' }]);
  assert.equal(b.cases.length, 0); assert.deepEqual(b.notes, [{ side: 'L', n: 511, kind: 'unchecked' }]);
  // a riasztás megállítja a szimulációt, a szimuláció vége a riasztás
  const x = interpret('O1\nG0X50.Z5.\n#3000=7(HIBA)\nG1Z-10.F0.2\nM30', { ref: { x: 300, z: 200 } });
  assert.equal(x.alarm.code, 7); assert.ok(x.warnings.some(w => /HIBA/.test(w.msg)) && x.trace.every(e => e.motion !== 1 || !e.segs.length));
  assert.ok(buildTimeline({ L: x }).stop.alarms.L);
  console.log('OK – riasztás és megállás-próba');
}
// ---------- kontúr másolása ----------
{
  const { copyContour, safeValue } = await import('../src/cnc/contourcopy.js');
  const p = 'O0001\nT0101\nG97S500M3\nG0X50.Z2.\nN10G1Z0F0.2\nN20X20.\nZ-10.F0.1M508\nG2X30.Z-15.R5.\nN30G1X40.\nG0X100.\nZ50.\nM30';
  const o = { a: 4, b: 8, d: { X: 2, Z: 0.5 }, n: 2, start: { X: 50, Z: 2 }, first: { X: 50, Z: 0 }, end: { X: 40, Z: -15 }, motion: 1, F: 0.2, rapidIn: true, exit: 'X', safe: 56, next: 'rapid' };
  const put = (r, src = p) => { const L = src.split('\n'); if (r.fix) L[r.fix.line] = r.fix.new; L.splice(r.insertAt, 0, ...r.lines); return L.join('\n'); };
  const feeds = t => { const r = interpret(t, { ref: { x: 300, z: 200 } }); assert.equal(r.warnings.filter(w => w.kind === 'error').length, 0); return r.trace.filter(e => e.segs.length && e.motion > 0).map(e => [2 * e.pos0.r, e.pos0.z, 2 * e.pos1.r, e.pos1.z, e.motion, e.F]); };
  const base = feeds(p), mv = k => base.map(q => [q[0] + 2 * k, q[1] + 0.5 * k, q[2] + 2 * k, q[3] + 0.5 * k, q[4], q[5]]);
  const near = (x, y) => { assert.equal(x.length, y.length); x.forEach((q, i) => q.forEach((v, j) => assert.ok(Math.abs(v - y[i][j]) < 1e-6, `${i}/${j}: ${v} ≠ ${y[i][j]}`))); };
  // az eredeti után: eredeti, 1., 2. másolat; elé: 2., 1., eredeti – pályák és előtolások pontosan
  let r = copyContour(p, o); assert.ok(!r.error); near(feeds(put(r)), [...base, ...mv(1), ...mv(2)]);
  assert.ok(r.lines.every(l => !/N\d|M508/.test(l)) && r.warnings.some(w => /M508/.test(w)));
  r = copyContour(p, { ...o, before: true }); near(feeds(put(r)), [...mv(2), ...mv(1), ...base]); assert.equal(put(r).split('\n').filter(l => /^N20/.test(l)).length, 1);
  // gyorsjárattal kezdődő tartomány, modális első mondat, változós koordináta
  const g = 'O1\nG97S500M3\nG0X60.Z5.\nX50.Z2.\nG1Z0F0.2\nX[#1+20]\nG0X60.\nM30';
  r = copyContour(g, { ...o, a: 3, b: 6, n: 1, start: { X: 60, Z: 5 }, first: { X: 50, Z: 2 }, end: { X: 60, Z: 0 }, motion: 0, F: 0.2 });
  assert.ok(r.lines.includes('G0X52.Z2.5') && r.lines.includes('X[#1+20+2]') && r.lines.includes('G1Z0.5F0.2'), r.lines.join('|'));
  for (const [i, bad] of [[5, 'T0202'], [5, 'M98P100'], [5, '#1=5'], [5, 'IF[#1EQ1]GOTO5'], [5, 'G28U0W0']]) { const L = p.split('\n'); L[i] = bad; assert.ok(copyContour(L.join('\n'), o).error, bad); }
  assert.ok(copyContour(p, { ...o, d: {} }).error);
  // marás: Z-be kiállás, az eredeti G1-es ráállás megmarad
  const m = copyContour('G90G0X0Y0Z5.\nG1Z-2.F100\nX50.\nY30.\nG0Z5.\nM30', { a: 2, b: 3, d: { Y: 40 }, n: 1, mill: true, start: { X: 0, Y: 0, Z: -2 }, first: { X: 50, Y: 0, Z: -2 }, end: { X: 50, Y: 30, Z: -2 }, motion: 1, F: 100, rapidIn: false, safe: 5, next: 'rapid' });
  assert.deepEqual(m.lines.slice(1), ['G0Z5.', 'X0.Y40.', 'G1Z-2.F100.', 'G1X50.F100.', 'Y70.']);
  assert.equal(safeValue([40, 50], 2, 2, 'X', false, false), 56); assert.equal(safeValue([40, 50], -2, 2, 'X', true, false), 34);
  console.log('OK – kontúr másolása');
}
// ---------- esztergaszerszám alakja ----------
{
  const { toolShape, suggestTool, toolNum, SHAPES, POSES } = await import('../src/cnc/lathetool.js');
  assert.deepEqual(['T0505', 'T0500', 'T101', 'T5', null].map(toolNum), [5, 5, 1, 5, null]);
  // az elméleti csúcs: a lekerekítés X és Z irányú érintője a programozott ponton megy át
  for (const shape of ['C80', 'D55', 'V35', 'T60', 'S90', 'R', 'G']) for (const pose of ['ko', 'kt', 'bo', 'bt']) {
    const P = POSES[pose], q = toolShape({ shape, pose, re: 2, size: 16, k: shape === 'S90' ? 90 : undefined }).insert, a = Math.min(...q.map(p => p[0] * P.sr)), b = Math.min(...q.map(p => p[1] * P.sz));
    assert.ok(Math.abs(a) < 0.05 && Math.abs(b) < 0.05, `${shape} ${pose} ${a} ${b}`);
  }
  for (const pose of ['kn', 'bn']) for (const shape of ['V35', 'R', 'G']) { const q = toolShape({ shape, pose, re: 1 }).insert.map(p => p[0] * POSES[pose].sr); assert.ok(Math.abs(Math.min(...q)) < 0.02); }
  {   // középen álló kés: a bemérési pont választható, alapból a csúcssugár közepe
    const { noseOf } = await import('../src/cnc/lathetool.js');
    for (const [zp, z] of [[undefined, 0], ['a', 3], ['b', -3], ['c', 0]]) for (const [pose, r] of [['kn', 3], ['bn', -3]]) {
      const def = { shape: 'V35', re: 3, pose, zp }, n = noseOf(def), q = toolShape(def).insert; assert.deepEqual(n.c, [r, z]);
      const near = q.filter(p => Math.hypot(p[0] - n.c[0], p[1] - n.c[1]) < 3.001); assert.ok(near.length > 20 && Math.min(...q.map(p => Math.hypot(p[0] - n.c[0], p[1] - n.c[1]))) > 2.99, 'az orr köre'); assert.ok(Math.abs(Math.min(...q.map(p => p[0] * Math.sign(r)))) < 0.02);
    }
    assert.deepEqual(noseOf({ shape: 'V35', re: 3, pose: 'hn' }).c, [0, 3]); assert.deepEqual(noseOf({ shape: 'V35', re: 3, pose: 'ko' }).c, [3, 3]); assert.deepEqual(noseOf({ shape: 'R', size: 6, pose: 'kn' }).c, [3, 0]);
  }
  const r6 = toolShape({ shape: 'R', size: '12', pose: 'ko' }).insert; assert.ok(Math.abs(Math.max(...r6.map(p => p[0])) - 12) < 0.1);
  for (const shape of Object.keys(SHAPES)) for (const pose of Object.keys(POSES)) assert.ok([...toolShape({ shape, pose, pts: [[0, 0], [0, 5, 1], [9, 5]] }).insert, ...toolShape({ shape, pose, pts: [[0, 0], [0, 5, 1], [9, 5]] }).shank].flat().every(isFinite));
  assert.equal(toolShape({}), null); assert.equal(toolShape({ shape: 'C80', shank: 'n' }).shank, null);
  assert.deepEqual(suggestTool('35 ROMBUSZ R0.8'), { shape: 'V35', re: 0.8 }); assert.deepEqual(suggestTool('KOR LAPKA R6'), { shape: 'R', size: 12 }); assert.deepEqual(suggestTool('BESZÚRÓ 4MM'), { shape: 'G', size: 4 });
  assert.deepEqual(suggestTool('CSIGAFURO D20'), { shape: 'F', size: 20 }); assert.equal(suggestTool('NAGYOLO KES R0.8'), null); assert.equal(suggestTool('FURATKES 55 FOKOS R0.4').pose, 'bo');
  console.log('OK – esztergaszerszám alakja');
}
// ---------- anyagleválasztás a megadott lapkával, döntött beszúró ----------
{
  const { simulateStock, stockFromText } = await import('../src/cnc/stock.js');
  const { toolShape, suggestTool } = await import('../src/cnc/lathetool.js');
  const st = stockFromText('(NYERS D50 X 60)');
  const run = (body, def) => { const r = interpret('O1\nT0101\nG97S500M3\n' + body + '\nM30', { ref: { x: 200, z: 100 } }), poly = def && toolShape(def).insert; const m = simulateStock([{ side: 'L', trace: r.trace }], st, { shape: () => poly }); return (x, z) => m.T[Math.floor((z - st.z0) / m.hz) * m.nr + Math.floor((x / 2 - st.Ri) / m.hr)] === Infinity; };
  // vállra esztergálás: 80°-os lapka szinte merőleges vállat hagy, a kör a sugarát
  const cut = 'G0X40.Z2.\nG1Z-30.F0.2\nG0X60.\nZ5.';
  let mat = run(cut, { shape: 'C80', re: 0 }); assert.ok(!mat(41, -29) && !mat(48, -29) && mat(48, -31) && mat(39, -10));
  mat = run(cut, { shape: 'R', size: 8 }); assert.ok(mat(40.6, -29.6) && !mat(47.6, -29) && !mat(42, -20) && mat(39.5, -20));
  mat = run(cut, { shape: 'V35', re: 0.4, k: 120 }); assert.ok(!mat(41, -29) && mat(48, -29));   // hátradöntött él ferde vállat hagy
  // megadás nélkül a régi becslés marad
  assert.ok(!run(cut, null)(41, -20));
  // 45°-ban döntött, 8 mm széles teli rádiuszos beszúró: az X és Z irányú érintő a programozott pontban, a sugár középpontja (4, 4)
  const q = toolShape({ shape: 'G', size: 8, re: 4, k: 45, pose: 'ko' }).insert, min = i => Math.min(...q.map(p => p[i]));
  assert.ok(Math.abs(min(0)) < 0.02 && Math.abs(min(1)) < 0.02); const near = q.filter(p => p[0] + p[1] < 8); assert.ok(near.every(p => Math.abs(Math.hypot(p[0] - 4, p[1] - 4) - 4) < 0.05));
  mat = run('G0X60.Z-10.\nG1X40.Z-20.F0.1\nX60.Z-10.', { shape: 'G', size: 8, re: 4, k: 45, pose: 'ko' });
  assert.ok(!mat(48, -16) && !mat(43, -15.5) && mat(40.8, -19.6) && mat(38, -16) && mat(48, -25) && mat(48, -3));
  assert.deepEqual(suggestTool('RADIUSZ BESZURO 8MM 45 FOK'), { shape: 'G', size: 8, re: 4, k: 45 });
  console.log('OK – anyagleválasztás a megadott lapkával');
}
// ---------- G71/G72 II. típus: több zseb, gyorsjárat csak a kontúr és a megmaradt anyag fölött ----------
{
  const { roughCycle, contourOf } = await import('../src/cnc/lathecycles.js');
  const body = zs => `G0X68.Z2.\nG71U2.R0.5\nG71P10Q20U0.3W0.F0.25\nN10G0X50.${zs}\nG1Z-13.8\nX64.Z-19.\nG3X64.Z-22.5R2.\nG1X52.Z-26.\nZ-29.4\nX64.Z-32.9\nG3X64.Z-36.4R2.\nG1X50.Z-40.\nN20G1Z-60.\nG0X68.\nM30`;
  const r = interpret('O1\nT0101\nG97S500M3\n' + body('Z2.'), { ref: { x: 200, z: 100 } }), e = r.trace.find(q => q.segs.length > 20);
  assert.equal(r.warnings.length, 0, JSON.stringify(r.warnings));
  assert.ok(interpret('O1\nT0101\nG97S500M3\n' + body(''), { ref: { x: 200, z: 100 } }).warnings.some(w => /zseb/.test(w.msg || w.text || JSON.stringify(w))));
  // anyagmagasság z szerint: az előtolás leviszi, a gyorsjárat nem mehet alá
  const run = (mv, from, sg, h0, B, H) => {
    const n = 1400, z = k => 2 - k * 0.05, m = new Float64Array(n).fill(h0); let a = from, bad = 0;
    for (const s of mv) { const b1 = B(a), b2 = B(s), c = Math.max(1, Math.ceil(Math.abs(b2 - b1) / 0.02));
      for (let i = 0; i <= c; i++) { const b = b1 + (b2 - b1) * i / c, h = (H(a) + (H(s) - H(a)) * i / c) * sg, k = Math.round((2 - b) / 0.05); if (b > 0 || k < 0 || k >= n) continue; if (s.t === 'rapid') { if (h < m[k] - 0.12) bad++; } else m[k] = Math.min(m[k], h); }
      a = s; }
    return { bad, m, at: b => m[Math.round((2 - b) / 0.05)] };
  };
  const mv = e.segs.map(s => ({ t: s.type === 'rapid' ? 'rapid' : 'feed', r: s.to.r, z: s.to.z })), q = run(mv, { r: 34, z: 2 }, 1, 34, p => p.z, p => p.r);
  assert.equal(q.bad, 0, 'gyorsjárat az anyagban: ' + q.bad); assert.ok(Math.abs(q.at(-27.5) - 26.15) < 0.05 && Math.abs(q.at(-50) - 25.15) < 0.05);
  // az első zseb teljesen kész, mielőtt a második elkezdődik
  const f = mv.slice(0, -20).map((s, i) => ({ ...s, i })).filter(s => s.t === 'feed'), i1 = f.filter(s => s.z > -15).at(-1).i;
  const first2 = f.find(s => s.z < -24).i, passes = f.filter(s => s.z > -20.8 && s.z < -13 && s.i < first2).map(s => s.r); assert.ok(Math.min(...passes) < 26.5 && first2 > 0 && i1 > first2);
  // furat (belső zseb) és G72
  const mir = [{ r: 16, z: 2 }, { r: 25, z: 2 }, { r: 25, z: -10 }, { r: 18, z: -14 }, { r: 18, z: -16 }, { r: 24, z: -20 }, { r: 24, z: -30 }];
  const inn = run(roughCycle(mir, mir[0], { d: 1.5, e: 0.5 }), mir[0], -1, -16, p => p.z, p => p.r); assert.equal(inn.bad, 0); assert.ok(Math.abs(inn.at(-25) + 24) < 0.05);
  const fc = [{ r: 42, z: 2 }, { r: 42, z: -10 }, { r: 32, z: -10 }, { r: 30, z: -4 }, { r: 26, z: -4 }, { r: 22, z: -9 }, { r: 10, z: -9 }], w = roughCycle(fc, fc[0], { face: true, d: 2, e: 0.5 });
  const g = run(w, fc[0], 1, 2, p => p.r - 40, p => p.z); assert.equal(g.bad, 0);
  console.log('OK – G71/G72 több zsebbel: zsebenként, gyorsjárat csak az anyag fölött');
}
// ---------- G41 / G42 sugárkorrekció: eltolt pálya marón és esztergán ----------
{
  const { compensate, compMill, compLathe } = await import('../src/cnc/comp.js');
  const { noseOf, toolShape } = await import('../src/cnc/lathetool.js');
  const { simulateStock, stockFromText } = await import('../src/cnc/stock.js');
  const near = (a, b, t = 1e-3) => assert.ok(a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < t), JSON.stringify(a) + ' ≠ ' + JSON.stringify(b));
  // 40 × 30-as sziget G41-gyel, óramutató járása szerint, Ø10-es maróval: a szerszámközép 5 mm-rel kívül jár
  const mk = (b, r = 5) => { const res = interpretMill('O1\nT1M6\nG54G90G17G0X-20.Y-20.\nZ5.\nG1Z-2.F500\n' + b + '\nM30', {}); return { res, w: compMill(res, () => r) }; };
  let { res, w } = mk('G41D1X0.\nY30.\nX40.\nY0.\nX-10.\nG40X-20.Y-20.'); assert.equal(w.length, 0);
  let co = res.trace.flatMap(e => e.segs).filter(s => s.co).map(s => s.co);
  assert.equal(co.length, 6); near(co[0].at(-1).slice(0, 2), [-5, -20]); near(co[1].at(-1).slice(0, 2), [-5, 35]); near(co[2].at(-1).slice(0, 2), [45, 35]); near(co[3].at(-1).slice(0, 2), [45, -5]); near(co[4].at(-1).slice(0, 2), [-10, -5]); near(co[5].at(-1), [-20, -20, -2]);
  // zseb belül: belső sarkok és ív; R3-as belső ívbe az Ø10 nem fér be, az Ø6 igen
  const zseb = 'G41D1G1X20.Y0.\nY10.\nG3X10.Y20.R10.\nG1X-20.\nY-5.\nG40X0.Y0.'; co = null;
  ({ res, w } = mk(zseb)); assert.equal(w.length, 0); const arc = res.trace.flatMap(e => e.segs).find(s => s.type === 'arc'); assert.ok(arc.co.every(p => Math.abs(Math.hypot(p[0] - 10, p[1] - 10) - 5) < 0.02));
  assert.ok(/R5/.test(mk(zseb.replace('Y10.\nG3X10.Y20.R10.', 'Y17.\nG3X17.Y20.R3.')).w[0].msg)); assert.equal(mk(zseb.replace('Y10.\nG3X10.Y20.R10.', 'Y17.\nG3X17.Y20.R3.'), 3).w.length, 0); assert.equal(mk(zseb.replace('Y10.\nG3X10.Y20.R10.', 'Y17.\nG3X17.Y20.R3.'), 2.9).w.length, 0);
  assert.equal(compMill(res, () => null)[0].kind, 'warn');
  // hegyes külső sarok: két pont, közben végig legalább R távolságra a saroktól
  const it = compensate([{ pts: [[-5, 0], [0, 0]], cc: 41, r: 2 }, { pts: [[0, 0], [10, 0]], cc: 41, r: 2 }, { pts: [[10, 0], [0, -3]], cc: 41, r: 2 }, { pts: [[0, -3], [0, -20]], cc: 40, r: 0 }]);
  near(it[1].out.at(-1), [12, 2]); assert.ok(it[2].out.slice(0, -1).every(p => Math.hypot(p[0] - 10, p[1]) > 2 - 1e-6));
  // eszterga: 45°-os letörés R0.8-cal. Korrekcióval a lapka sugara pont a kontúrt érinti, nélküle anyag marad
  const def = { shape: 'C80', re: 0.8, pose: 'ko' }, prog = g => `(NYERS D50 X 40)\nT0101\nG97S500M3\nG0X20.Z5.\nG${g}G1X30.Z2.F0.2\nZ0.\nX40.Z-5.\nZ-20.\nG40X55.\nM30`;
  const lathe = g => { const r = interpret(prog(g), { ref: { x: 200, z: 100 } }), ww = compLathe(r.trace, () => noseOf(def)); return { r, ww }; };
  const c = lathe(42); assert.equal(c.ww.length, 0); const cone = c.r.trace.find(e => e.line === 6).segs[0].co, n = noseOf(def).c;
  for (const p of cone) assert.ok(Math.abs(Math.abs((p[0] + n[0] - 15) + (p[1] + n[1])) / Math.SQRT2 - 0.8) < 1e-6);    // a sugár középpontja 0.8-ra a letörés egyenesétől
  const st = stockFromText('(NYERS D50 X 40)'), left = g => { const m = simulateStock([{ side: 'L', trace: lathe(g).r.trace }], st, { shape: () => toolShape(def).insert }); return (x, z) => m.T[Math.floor((z - st.z0) / m.hz) * m.nr + Math.floor((x / 2 - st.Ri) / m.hr)] === Infinity; };
  assert.ok(left(40)(35.5, -2.5) && !left(42)(35.5, -2.5) && left(42)(34.5, -2.5) && left(42)(39.6, -12) && !left(42)(40.5, -12));
  assert.equal(compLathe(lathe(42).r.trace, () => null)[0].kind, 'warn');
  // G70: a kontúrban lévő G42 érvényes, a nagyolásban nincs korrekció
  const g7 = interpret('T0101\nG97S500M3\nG0X50.Z2.\nG71U2.R0.5\nG71P10Q20U0.4W0.F0.2\nN10G0G42X30.\nG1Z0.\nX40.Z-5.\nN20Z-20.\nG70P10Q20\nM30', { ref: { x: 200, z: 100 } }); compLathe(g7.trace, () => noseOf(def));
  assert.ok(!g7.trace.find(e => e.line === 4).segs.some(s => s.co) && g7.trace.find(e => e.line === 9).segs.filter(s => s.co).length >= 4);
  console.log('OK – G41/G42: eltolt pálya marón és esztergán, belső sarok figyelése, anyagleválasztás');
}
// ---------- G41/G42: a D szám szerinti korrekció ----------
{
  const { compMill } = await import('../src/cnc/comp.js'), { fixGcodeLine } = await import('../src/cnc/ocrfix.js');
  const dn = b => { const r = interpretMill('O1\n' + b + '\nM30', {}), out = []; compMill(r, e => { out.push(e.dn); return 3; }); return [...new Set(out)]; };
  const c = 'G90G17G0X0Y0\nG1G41X10.Y0.F100', e = '\nY20.\nG40X0.';
  assert.deepEqual(dn('T1M6\n' + c + 'D7' + e), [7]); assert.deepEqual(dn('T1M6\n' + c + e), [null]); assert.deepEqual(dn('T1M6D3\n' + c + e), [3]); assert.deepEqual(dn('T1M6\n' + c + 'D0' + e), [0]);
  assert.deepEqual(dn('T1M6\n' + c + 'D7' + e + '\nT2M6\n' + c + e), [7, null]);   // szerszámcsere után új D kell, különben a szerszám saját sora
  const r = interpretMill('O1\nT1M6\n' + c + 'D7' + e + '\nM30', {}); assert.ok(/D7/.test(compMill(r, () => null)[0].msg));
  assert.equal(fixGcodeLine('G0G91G2820.0').replace(/ /g, ''), 'G0G91G28Z0.0');
  console.log('OK – G41/G42: a sugár a D szám szerint');
}
// ---------- kész kontúr a lapka szerint ----------
{
  const { finishContour } = await import('../src/cnc/finish.js');
  const { toolShape } = await import('../src/cnc/lathetool.js');
  const fin = (body, def, second) => { const r = interpret('O1\nT0101\nG97S500M3\n' + body + '\nM30', { ref: { x: 200, z: 100 } }), p = toolShape(def).insert, p2 = second && toolShape(second).insert; return finishContour([{ side: 'L', trace: r.trace }], (s, e) => (/02/.test(e.tool) ? p2 : p)); };
  const pts = c => c.L.flatMap(l => l.flatMap((p, i) => (i ? Array.from({ length: 21 }, (_, k) => [l[i - 1][0] + (p[0] - l[i - 1][0]) * k / 20, l[i - 1][1] + (p[1] - l[i - 1][1]) * k / 20]) : []))), nearLine = (c, f, t = 0.02) => { const q = pts(c).filter(p => f(p) != null); assert.ok(q.length > 1); q.forEach(p => assert.ok(Math.abs(f(p)) < t, JSON.stringify(p) + ' ' + f(p))); };
  // 45°-os kúp korrekció nélkül, R0.8: a felület R·(2−√2)/√2-vel… az elméleti vonal fölött marad
  const cone = 'G0X20.Z2.\nG1Z0.F0.2\nX40.Z-10.\nZ-20.\nX50.', D = 0.8 * (2 - Math.SQRT2) / Math.SQRT2;
  let c = fin(cone, { shape: 'D55', re: 0.8, pose: 'ko' });
  nearLine(c, ([r, z]) => (z < -2 && z > -8 ? (r + z - 10) / Math.SQRT2 - D : null)); nearLine(c, ([r, z]) => (z < -12 && z > -18 ? r - 20 : null));
  assert.ok(pts(c).some(([r, z]) => Math.abs(z + 20) < 0.02 && r > 21));      // a váll
  // belső sarok: a lapka sugara marad benne
  nearLine(c, ([r, z]) => (z < -19.25 && z > -19.95 && r < 20.75 && r > 20.05 ? Math.hypot(r - 20.8, z + 19.2) - 0.8 : null));
  // teljes sugarú beszúró, X irányú pengével, a kontúr mentén: a legmélyebb pont a programozott átmérő
  c = fin('G0X60.Z2.\nG1X40.F0.2\nZ-10.\nX50.Z-20.\nZ-30.', { shape: 'G', size: 8, re: 4, pose: 'kn' }); nearLine(c, ([r, z]) => (z < -1 && z > -8 ? r - 20 : null)); assert.ok(pts(c).every(([r]) => r > 19.99));
  // két fogás: mindkettő a saját kontúrját mutatja; a nagyoló ciklus nem, a G70 igen
  c = fin('G0X50.Z2.\nX46.\nG1Z-20.F0.2\nX52.\nG0Z2.\nX40.\nG1Z-20.2\nX52.', { shape: 'C80', re: 0.4 }); for (const R of [23, 20]) assert.ok(pts(c).some(([r, z]) => Math.abs(r - R) < 0.02 && z < -5 && z > -15));
  const cyc = 'G0X50.Z2.\nG71U2.R0.5\nG71P10Q20U0.4W0.F0.2\nN10G0X30.\nG1Z-15.\nN20X50.\n'; assert.equal(fin(cyc, { shape: 'C80', re: 0.4 }).L.length, 0); assert.ok(fin(cyc + 'G70P10Q20', { shape: 'C80', re: 0.4 }).L.length > 0);
  // elméleti csúcsra mért teljes sugarú beszúró, ami a saját hossza irányában is halad: a felület mindig a penge orránál van, sosem a hátuljánál
  for (const pose of ['ko', 'kt', 'kn']) for (const k of [0, 45]) {
    if (k && pose !== 'ko') continue; const def = { shape: 'G', size: 8, re: 4, k, pose }, nc = [4, pose === 'ko' ? 4 : 0]; if (pose === 'kt') continue;
    c = fin('G0X110.Z2.\nX100.\nG1Z-5.F0.2\nG2X104.Z-7.R2.\nG3X120.Z-15.R8.\nG1Z-17.\nG3X100.Z-32.R16.\nX92.Z-34.R20.\nG2X88.Z-36.R3.\nG1X80.Z-60.', def); assert.equal(c.L.length, 1, 'folytonos: ' + c.L.length);
    const path = []; for (let z = -5; z >= -60; z -= 0.05) path.push(z);
    const r = interpret('T0101\nG97S500M3\nG0X110.Z2.\nX100.\nG1Z-5.F0.2\nG2X104.Z-7.R2.\nG3X120.Z-15.R8.\nG1Z-17.\nG3X100.Z-32.R16.\nX92.Z-34.R20.\nG2X88.Z-36.R3.\nG1X80.Z-60.\nM30', { ref: { x: 200, z: 100 } }), Q = r.trace.flatMap(e => e.segs.filter(s => s.type !== 'rapid').flatMap(s => Array.from({ length: 200 }, (_, i) => { const u = i / 199; if (s.type !== 'arc') return [s.from.r + (s.to.r - s.from.r) * u, s.from.z + (s.to.z - s.from.z) * u]; const a = s.a0 + s.sweep * u; return [s.c.r + s.rad * Math.cos(a), s.c.z + s.rad * Math.sin(a)]; })));
    for (const [pr, pz] of pts(c)) { const m = Math.min(...Q.map(([r, z]) => Math.hypot(r + nc[0] - pr, z + nc[1] - pz))); assert.ok(m > 3.97 && m < 4.08, `${pose} ${k}: ${pr} ${pz} ${m}`); }
  }
  // magában álló beszúrás: mindkét fal és a fenék
  c = fin('G0X50.Z-10.\nG1X40.F0.1\nG0X50.', { shape: 'G', size: 3, re: 0, pose: 'kn' }); assert.ok(pts(c).some(([, z]) => Math.abs(z + 8.5) < 0.02) && pts(c).some(([, z]) => Math.abs(z + 11.5) < 0.02) && pts(c).some(([r, z]) => Math.abs(r - 20) < 0.02 && Math.abs(z + 10) < 0.5));
  const m = interpret('T0202\nG97S500M3\nG0X50.Z2.\nG1Z-5.F0.1\nM30', { ref: { x: 200, z: 100 } }); assert.deepEqual(finishContour([{ side: 'L', trace: m.trace }], () => null).missing, ['T0202']);
  console.log('OK – kész kontúr a lapka szerint');
}

// esztergamarón a G71 zsebes kontúrnál ugyanaz, mint esztergán: gyorsjárat nem megy át a kontúron
{
  const P = 'G18 G21 G90 G95\nG54 T0404\nG50 S1200\nG96 S150 M3\nG0 X92. Z3.\nG71 U1.5 R0.5\nG71 P100 Q200 U0.4 W0.1 F0.2\nN100 G0 X60. Z3.\nG1 Z-10.\nX80. Z-20.\nZ-28.\nX62. Z-36.\nZ-44.\nX80. Z-52.\nZ-60.\nX66. Z-68.\nN200 G1 Z-80.\nG0 X100.\nM30';
  const h = z => { const K = [[30, 3], [30, -10], [40, -20], [40, -28], [31, -36], [31, -44], [40, -52], [40, -60], [33, -68], [33, -80]]; for (let i = 1; i < K.length; i++) if (z <= K[i - 1][1] && z >= K[i][1]) { const [a, b] = [K[i - 1], K[i]]; return a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]); } return -Infinity; };
  const mv = interpretMill(P, { kinType: 'millturn' }).trace.filter(e => /nagyol/.test(e.note || '')).flatMap(e => e.segs), la = interpret(P, { ref: { x: 200, z: 200 } }).trace.filter(e => /nagyol/.test(e.note || '')).flatMap(e => e.segs);
  assert.ok(mv.length > 20);
  for (const [S, at] of [[mv, (s, t) => [s.pw[0][0] + (s.pw.at(-1)[0] - s.pw[0][0]) * t, s.pw[0][2] + (s.pw.at(-1)[2] - s.pw[0][2]) * t]], [la, (s, t) => [s.from.r + (s.to.r - s.from.r) * t, s.from.z + (s.to.z - s.from.z) * t]]])
    for (const s of S) if (s.type === 'rapid') for (let t = 0; t <= 1; t += 0.02) { const [r, z] = at(s, t); if (r < 45.9 && z < 2.9) assert.ok(r > h(z) - 1e-6, `gyorsjárat a kontúrban: ${r} ${z}`); }
  console.log('OK esztergamaró G71 zsebekkel');
}

// a megmaradt anyag körvonala: a rács lépcsői helyett a lapka pontos felülete, mindig csak a már elkészült
{
  const { simulateStock, stockFromText } = await import('../src/cnc/stock.js'), { buildSurface } = await import('../src/cnc/surface.js'), { toolShape } = await import('../src/cnc/lathetool.js'), { ringSegs } = await import('../src/ui/revolve.js');
  const st = stockFromText('(NYERS D60 X 50)'), r = interpret('T0101\nG97S800M3\nG0X64.Z2.\nX50.\nG1Z-30.F0.2\nX62.\nG0Z2.\nX40.\nG1Z-10.\nX48.Z-20.\nZ-30.\nX62.\nM30', { ref: { x: 200, z: 100 } });
  for (const def of [{ shape: 'D55', re: 0.4 }, null]) {
    const shape = () => (def ? toolShape(def).insert : null), chs = [{ side: 'L', trace: r.trace }], sim = simulateStock(chs, st, { shape }), sf = buildSurface(sim, chs, shape), full = r.trace.reduce((a, e) => a + (e.dur || 0), 0);
    assert.deepEqual(sf.outline(-1).map(o => o.length), [4]);
    const at = (T, z) => { let m = 0; for (const o of sf.outline(T)) o.forEach((a, i) => { const b = o[(i + 1) % o.length]; if ((a[1] - z) * (b[1] - z) < 0) m = Math.max(m, a[0] + (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1])); }); return m; };
    const t2 = r.trace.findIndex(e => e.line === 6), mid = r.trace.slice(0, t2 + 1).reduce((a, e) => a + (e.dur || 0), 0);
    for (const z of [-3, -12, -17, -25]) assert.ok(Math.abs(at(mid, z) - 25) < 0.01, `első fogás ${z}: ${at(mid, z)}`);
    for (const [z, R] of [[-3, 20], [-7, 20], [-25, 24]]) assert.ok(Math.abs(at(full + 1, z) - R) < 0.01, `kész ${z}: ${at(full + 1, z)}`);
    const s1 = at(full + 1, -13), s2 = at(full + 1, -17); assert.ok(Math.abs((s2 - s1) / 4 - 0.4) < 0.005, `kúp ${s1} ${s2}`);
    { const F = sf.outline(full + 1).flat(); assert.ok(F.some(p => p[3] && !p[2]) && F.some(p => p[2] && !p[3])); assert.ok(!sf.outline(-1).flat().some(p => p[3])); }   // a most megmunkált felület külön jelölve
    const S = ringSegs(sf.outline(full + 1)); assert.ok(S.length > 40 && S.every(Number.isFinite));
  }
  console.log('OK a darab sima körvonala');
}

// alakos nyersdarab
{
  const { parseBlank, blankText, blankStock, blankLoops, blankError, flipBlank, blankFromOutline, ringBlank } = await import('../src/cnc/blank.js'), { simulateStock } = await import('../src/cnc/stock.js'), { buildSurface } = await import('../src/cnc/surface.js');
  const A = P => P.reduce((s, a, i) => { const b = P[(i + 1) % P.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) / 2, near = (a, b, e = 1e-6, m = '') => assert.ok(Math.abs(a - b) < e, `${m} ${a} ≠ ${b}`);
  // kitalált tárcsa: agy, vékony gerinc, perem
  const W = { name: 'próba', off: 0, dz: 0, loops: [[{ d: 60, z: -40 }, { d: 60, z: 0, r: 2 }, { d: 100, z: 0, r: 5 }, { d: 100, z: -14, r: 4 }, { d: 200, z: -14, r: 4 }, { d: 200, z: 5, c: 2 }, { d: 230, z: 5, q: 1 }, { d: 230, z: -40 }, { d: 200, z: -40 }, { d: 200, z: -24 }, { d: 100, z: -24 }, { d: 100, z: -40 }]] };
  assert.equal(blankError(W), null); const w2 = parseBlank(blankText(W)); assert.deepEqual(w2.loops, W.loops); assert.ok(blankText(W).split('\n').length > 14);
  assert.throws(() => parseBlank('G0 X1')); assert.throws(() => parseBlank('{"format":"mas"}'));
  near(A(blankLoops(W)[0]), 20 * 40 + 50 * 10 + 15 * 45 - (4 + 25) * (1 - Math.PI / 4) + 2 * 16 * (1 - Math.PI / 4) - 2, 0.2, 'terület');
  assert.ok(A(blankLoops({ ...W, loops: [[...W.loops[0]].reverse()] })[0]) > 0);
  const sq = ringBlank(100, 60, -20, 0); near(A(blankLoops({ ...sq, off: 1 })[0]), 22 * 22); near(A(blankLoops({ ...sq, off: -1 })[0]), 18 * 18); near(blankStock({ ...sq, dz: 3 }).z1, 3);
  near(blankStock({ ...ringBlank(50, 0, -20, 0), off: 1 }).Ri, 0); assert.ok(/keresztezi/.test(blankError({ ...sq, loops: [[{ d: 10, z: 0 }, { d: 50, z: 10 }, { d: 50, z: 0 }, { d: 10, z: 10 }]] })));
  // megfordítás: kétszer vissza az eredeti, a megmunkált oldal jelzője is
  const M = { ...sq, loops: [sq.loops[0].map((p, i) => (i === 1 ? { ...p, m: 1 } : p))] }, F = flipBlank(M, 0), side = b => blankLoops(b)[0].map((a, i, P) => [a, P[(i + 1) % P.length]]).filter(q => q[0][2]).map(q => q.flatMap(p => p.slice(0, 2)));
  near(blankStock(F).z1, 0); near(blankStock(F).z0, -20); assert.equal(side(M).length, 1); assert.equal(side(F).length, 1); near(side(F)[0][0], 50); near(side(F)[0][2], 50); near(blankStock(flipBlank(W, 7)).z1, 7);
  // megmunkálás: ahol a kés jár, megmunkált, máshol nyers marad; a perem belső üregében nincs anyag
  const st = blankStock(W), nc = up => interpret(`T0101\nG97S300M3\nG0X240.Z8.\nX226.\nG1Z-50.F0.2\nX240.\n${up}\nG1X50.\nG0Z20.\nM30`, { ref: { x: 400, z: 100 } }), r = nc('G0Z8.\nX104.\nZ-1.'), chs = [{ side: 'L', trace: r.trace }], shape = () => null, sim = simulateStock(chs, st, { shape }), sf = buildSurface(sim, chs, shape), full = 1e9;
  const o0 = sf.outline(-1); assert.equal(o0.length, 1); near(A(o0[0]), A(st.loops[0]), 0.6, 'kiinduló'); assert.ok(o0[0].every(p => p[2] === 1));
  const o1 = sf.outline(full); const segs = o1.flatMap(o => o.map((a, i) => [a, o[(i + 1) % o.length]]));
  assert.ok(segs.some(([a, b]) => !a[2] && Math.abs(a[0] - 113) < 0.01 && Math.abs(b[0] - 113) < 0.01 && Math.abs(a[1] - b[1]) > 40)); assert.ok(segs.some(([a, b]) => !a[2] && Math.abs(a[1] + 1) < 0.01 && Math.abs(b[1] + 1) < 0.01));
  assert.ok(segs.some(([a, b]) => a[2] && Math.abs(a[1] + 24) < 0.01 && Math.abs(b[1] + 24) < 0.01 && Math.abs(a[0] - b[0]) > 45)); assert.equal(sim.hits.length, 0);
  assert.equal(simulateStock([{ side: 'L', trace: nc('G0Z-1.\nX104.').trace }], st, { shape }).hits.length, 1);   // a peremen át: ütközés
  // a megmaradt darab elmentve, visszatöltve, megfordítva ugyanaz az alak
  const K = blankFromOutline(o1, 'K'), K2 = parseBlank(blankText(K)); near(A(blankLoops(K2)[0]), A(o1[0]), 0.3, 'mentett'); near(A(blankLoops(flipBlank(K2))[0]), A(o1[0]), 0.3, 'fordított'); assert.ok(K2.loops[0].some(p => p.m) && K2.loops[0].some(p => !p.m)); assert.ok(K2.loops[0].length < 22, 'pontok: ' + K2.loops[0].length); assert.equal(K2.loops[0].filter(p => p.r === 4).length, 2);
  for (const o of o1) for (const [x, y] of o) assert.ok(blankLoops(K2).some(P => P.some((a, i) => { const b = P[(i + 1) % P.length], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))); return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < 0.05; })), `eltérés ${x} ${y}`);
  console.log('OK alakos nyersdarab');
}

// marós anyagleválasztás: fúrás döntött asztallal, letörés és furatmarás körinterpolációval
{
  const { millBase, millRemoval, solidAt, toolProfile, guessMillTool, parseProfile, primsAt } = await import('../src/cnc/millstock.js'), { blankStock, ringBlank, millDef } = await import('../src/cnc/blank.js');
  assert.deepEqual(guessMillTool('FÚRÓ D8,5'), { dia: 8.5, shape: 'drill', param: 118 }); assert.equal(guessMillTool('MENETFURO M8X1.25').dia, 8); assert.deepEqual(guessMillTool('LETORO D16 90'), { dia: 16, shape: 'chamfer', param: 90 }); assert.equal(guessMillTool('PROGRAM VEGE'), null);
  assert.deepEqual(parseProfile('4x0 4x2 10,5x5'), [[0, 2], [2, 2], [5, 5.25]]); assert.equal(parseProfile('4x5 6x1'), null); assert.equal(toolProfile({ dia: 10, shape: 'form', param: '2x0 10x4' }).length, 2);
  const base = millBase(blankStock(ringBlank(200, 40, -30, 0)), null), T = { 1: { dia: 10, len: 60, shape: 'drill', param: 118 }, 2: { dia: 16, len: 40, shape: 'chamfer', param: 90 }, 3: { dia: 12, len: 50, shape: 'flat' }, 4: { dia: 20, len: 40, shape: 'form', param: '10x0 10x2 20x2 20x10' } };
  const run = (nc, b = base) => { const r = interpretMill('G90G54\n' + nc + '\nM30', { control: 'fanuc' }); let t = 0; const st = r.trace.map(e => { const q = t; t += e.dur || 0; return q; }); return millRemoval(r, st, b, e => T[+e.tool.slice(1)]); };
  // alaphelyzet: szakaszos fúrás egy nyom, kúpos fenékkel
  let s = run('T1M6\nM3S1000\nG0X60.Y0Z5.\nG98G83Z-20.R2.Q5.F100\nG80\nG0Z50.');
  assert.equal(primsAt(s, Infinity).list.length, 2); assert.equal(s.hits.length, 0); assert.equal(s.missing.length, 0);
  assert.ok(!solidAt(s, [60, 0, -10]) && !solidAt(s, [64.9, 0, -16.5]) && solidAt(s, [65.1, 0, -10]) && solidAt(s, [64.9, 0, -18]) && solidAt(s, [60, 0, -20.1]) && !solidAt(s, [60, 0, -19.9]));
  assert.ok(solidAt(s, [60, 0, -10], 0));
  // döntött asztal: a furat a munkadarabban ferde, az iránya az asztal döntésével egyezik
  s = run('T1M6\nM3S1000\nG0A30.C0\nG0X0Y0Z60.\nG1Z-60.F100\nG0Z100.'); const h = s.items.find(i => i.hole).hole; assert.ok(Math.abs(h.d[2] - Math.cos(Math.PI / 6)) < 1e-6 && Math.abs(Math.abs(h.d[1]) - 0.5) < 1e-6 && Math.abs(h.d[0]) < 1e-9);
  // letörés körinterpolációval, fokos maróval egy meglévő furat szélén: pontos kúp
  s = run('T3M6\nM3S1000\nG0X60.Y0Z5.\nG1Z-31.F100\nX64.\nG3I-4.\nG1X60.\nG0Z50.\nT2M6\nM3S1000\nG0X60.Y0Z5.\nG1Z-5.F100\nX67.\nG3I-7.\nG1X60.\nG0Z50.'); assert.equal(s.hits.length, 0);
  for (const g of [0, 1, 2, 3, 4, 5]) { const at = (r, z) => [60 + r * Math.cos(g + 0.3), r * Math.sin(g + 0.3), z]; assert.ok(!solidAt(s, at(9.9, -20)) && solidAt(s, at(10.1, -20)), 'furat ' + g); assert.ok(!solidAt(s, at(11.9, -0.05)) && solidAt(s, at(12.1, -0.05)) && !solidAt(s, at(10.9, -1.05)) && solidAt(s, at(11.1, -1.05)), 'letörés ' + g); }
  assert.ok(!solidAt(s, [60, 0, -20])); assert.ok(primsAt(s, Infinity).list.length < 8, 'nyomok: ' + primsAt(s, Infinity).list.length);
  // nagy kör: vak horonynál a közép megmarad, átmenőnél kiesik; két félkör is teljes kör
  s = run('T3M6\nM3S1000\nG0X80.Y0Z5.\nG1Z-10.F100\nG3X40.I-20.\nX80.I20.\nG0Z50.'); assert.ok(solidAt(s, [60, 0, -5]) && !solidAt(s, [80, 0, -5]) && !solidAt(s, [60, 20, -5]) && solidAt(s, [60, 13.9, -5]) && !solidAt(s, [60, 14.1, -5]));
  s = run('T3M6\nM3S1000\nG0X80.Y0Z5.\nG1Z-31.F100\nG3I-20.\nG0Z50.'); assert.ok(!solidAt(s, [60, 0, -5]) && solidAt(s, [60, 26.1, -5]));
  // alakos maró, egyenes horony, hiányzó szerszám, gyorsjárat az anyagba, téglatest
  s = run('T4M6\nM3S1000\nG0X120.Y60.Z5.\nG0Z-4.\nG1X-120.F200\nG0Z50.'); assert.ok(!solidAt(s, [0, 60, -3]) && !solidAt(s, [0, 64, -3.9]) && solidAt(s, [0, 66, -3.9]) && !solidAt(s, [0, 69, -1.9]));
  {   // osztófej: X irányban fekvő rúd, A tengellyel forgatva, G56-ban, kitöltött nullponttal
    const rod = millBase(null, millDef({ kind: 'xrod', d: 60, di: 20, x0: 0, x1: 100 })), T2 = { 1: { dia: 8, len: 60, shape: 'flat' } }, V = { 5261: 100, 5262: 20, 5263: -300, 5264: 15 };
    const go = nc => { const q = interpretMill('G90G56\n' + nc + '\nM30', { control: 'fanuc', vars: V }); let u = 0; const st = q.trace.map(e => { const k = u; u += e.dur || 0; return k; }); return millRemoval(q, st, rod, () => T2[1]); };
    let k = go('T1M6\nM3S1000\nG0X30.Y0Z50.A0\nG1Z20.F100\nG0Z50.\nX60.A90.\nG1Z20.F100\nG0Z50.');
    assert.equal(k.hits.length, 0); assert.ok(!solidAt(k, [30, 0, 25]) && solidAt(k, [30, 0, -25]) && solidAt(k, [60, 0, 25]) && (solidAt(k, [60, 25, 0]) !== solidAt(k, [60, -25, 0])) && !solidAt(k, [50, 0, 0]) && !solidAt(k, [50, 0, 31]) && !solidAt(k, [101, 0, 25]));
    k = go('T1M6\nM3S1000\nG0X50.Y0Z50.A0\nG1Z25.F100\nA360.F2000\nG0Z50.'); for (let g = 0; g < 48; g++) { const at = (x, R) => [x, R * Math.cos(g / 24 * Math.PI), R * Math.sin(g / 24 * Math.PI)]; assert.ok(!solidAt(k, at(50, 28)) && !solidAt(k, at(53.7, 28)) && solidAt(k, at(54.3, 28)) && solidAt(k, at(50, 24)), 'palást ' + g); }
    {   // a forgástengely a nullpont fölött
      const kin = { pivotY: 0, pivotZ: 175, aSign: 1, cSign: 1 }, R2 = millBase(null, millDef({ kind: 'xrod', d: 60, x0: 0, x1: 100 }, kin)), q = interpretMill('G90G56\nT1M6\nM3S1000\nG0X30.Y0Z230.A0\nG1Z195.F100\nG0Z230.\nX60.A180.\nG1Z195.\nG0Z230.\nM30', { control: 'fanuc', vars: V, kin }); let u = 0;
      const k2 = millRemoval(q, q.trace.map(e => { const z = u; u += e.dur || 0; return z; }), R2, () => T2[1]); assert.equal(k2.hits.length, 0); assert.ok(!solidAt(k2, [30, 0, 200]) && solidAt(k2, [30, 0, 150]) && !solidAt(k2, [60, 0, 150]) && solidAt(k2, [60, 0, 200]) && !solidAt(k2, [30, 0, 100]));
    }
    assert.equal(go('T1M6\nM3S1000\nG0X30.Y0A0\nZ50.\nX60.').hits.length, 0); assert.ok(go('T1M6\nM3S1000\nG0X30.Y0A0\nZ10.').hits.length > 0);
    assert.ok(go('T1M6\nM3S1000\nG0X30.Y0Z50.A0\nZ10.\nZ50.').hits.length > 0); assert.equal(guessMillTool('FURO D=1.8').dia, 1.8);
  }
  assert.deepEqual(run('T9M6\nM3S1000\nG0X60.Y0Z5.\nG1Z-5.F100').missing.map(m => m.tool), ['T9']); assert.equal(run('T1M6\nM3S1000\nG0X60.Y0Z5.\nZ-10.\nZ5.').hits.length > 0, true);
  const bx = millBase(null, { shape: 'box', x0: 0, x1: 100, y0: 0, y1: 60, z: 0, h: 20 }); s = run('T3M6\nM3S1000\nG0X-10.Y30.Z5.\nZ-5.\nG1X110.F200\nG0Z50.', bx); assert.ok(!solidAt(s, [50, 30, -2]) && !solidAt(s, [50, 35.9, -4.9]) && solidAt(s, [50, 36.1, -2]) && solidAt(s, [50, 30, -5.1])); assert.equal(s.hits.length, 0);
  {   // sok ezer nyom (gravírozás): a program vége is levesz anyagot, és a fokos maró menete pontos V árok
    let nc = 'T6M6\nM3S9000\nG0X2.Y5.Z5.\nG1Z-0.4F200\n'; for (let i = 1; i <= 2400; i++) nc += `X${(2 + i * 0.04).toFixed(3)}Y${i & 1 ? 5.02 : 5}\n`; nc += 'G0Z50.';
    T[6] = { dia: 1, len: 50, shape: 'chamfer', param: 90 }; const q = run(nc, bx);
    assert.ok(primsAt(q, Infinity).cut === 0 && !solidAt(q, [97.5, 5, -0.2]) && !solidAt(q, [50, 5.15, -0.2]) && solidAt(q, [50, 5.3, -0.2]) && solidAt(q, [50, 5, -0.45]), 'gravírozás vége');
    const { latheDef, millDef } = await import('../src/cnc/blank.js'); assert.equal(latheDef({ kind: 'tube', d: 80, di: 20, l: 50, z: 1 }).di, 20); assert.equal(latheDef({ kind: 'box' }), null); assert.equal(millDef({ kind: 'rod', d: 80, l: 50 }).shape, 'cyl'); assert.equal(millDef({ kind: 'none' }), null);
  }
  console.log('OK marós anyagleválasztás');
}

{   // szerszámozás: programonként és gépenként külön
  const { toolingMixin, toolingSources } = await import('../src/ui/tooling.js');
  const doc = n => ({ id: n, name: n, loaded: true, ref: { type: 'path', path: '/' + n }, tooling: null }), a = doc('a'), b = doc('b'), M = [{ id: 'g1', name: 'g1', latheTools: { L: { 5: { shape: 'C80' } } } }, { id: 'g2', name: 'g2' }];
  const A = { ...toolingMixin, settings: { machines: M }, cur: 0, tabs: { L: [a, b], R: [] }, docs: { L: a, R: null }, machine() { return M[this.cur]; }, modeOf: () => 'lathe', isMill: () => false, saveSettings() {}, saveSessionSoon() {} };
  A.latheEdit('L')[5].shape = 'V35'; assert.equal(A.latheTools().L[5].shape, 'V35'); assert.equal(M[0].latheTools.L[5].shape, 'C80');
  A.docs.L = b; assert.equal(A.latheTools().L[5].shape, 'C80'); assert.ok(toolingSources(A, 'L').some(q => q.n === 'a (g1)'));
  A.docs.L = a; A.cur = 1; assert.deepEqual(A.latheTools().L, {}); A.latheEdit('L')[5] = { shape: 'T60' }; A.cur = 0; assert.equal(A.latheTools().L[5].shape, 'V35');
  const q = A.toolingFor({ path: '/a' }); assert.equal(q.g1.lt[5].shape, 'V35'); assert.equal(q.g2.lt[5].shape, 'T60'); assert.equal(A.toolingFor({ path: '/b' }), null);
  A.putTooling('L', null); assert.equal(A.latheTools().L[5].shape, 'C80');
  console.log('OK szerszámozás programonként');
}

{   // beállítólap skicce: méretek, ugrás, idegen adat
  const { cleanSheet, sketchModel, sketchSvg, layout, snap, arcAt, mainDims, autoText } = await import('../src/ui/sketch.js'), { simulateStock, stockOf } = await import('../src/cnc/stock.js'), { buildSurface } = await import('../src/cnc/surface.js');
  const res = interpret('G0 X62. Z2.\nX40.\nG1 Z-30. F0.2\nG2 X50. Z-35. R5.\nG1 X62.\nG0 Z50.\nM30', { control: 'fanuc' }), tl = buildTimeline({ L: res }), chs = [{ side: 'L', trace: res.trace, t0: tl.ch.L.t0 }], st = stockOf({ stock: { on: true, d: 60, l: 80, di: 0, z: 0 } }), ins = () => [[0, 0], [30, .5], [30, 20]], sim = simulateStock(chs, st, { shape: ins }); sim.surface = buildSurface(sim, chs, ins);
  const doc = {}, app = { isMill: () => false, timeline: tl, homeView: () => 'h', activeSides: () => ['L'], stock: () => st, stockSim: sim, docs: { L: doc }, insertOf: () => () => null }, m = sketchModel(app), o = cleanSheet(), L = layout(m, o), D = mainDims(m, L, []);
  assert.deepEqual(D.map(autoText), ['Ø60', '80']); assert.ok(D.every(q => q.raw)); assert.equal(autoText({ t: 'd', a: snap(m, 20.3, -15, 1).p }), 'Ø40'); assert.equal(autoText({ t: 'x', a: snap(m, -20, -15, 1).p, b: snap(m, -30, -15, 1).p }), '10');
  const a = arcAt(m, 21.5, -33.5, 2); assert.ok(a && Math.abs(a.r - 5) < .1, JSON.stringify(a)); assert.equal(arcAt(m, 20, -10, 1), null);
  o.items = [...D, { t: 'd', a: [20, -15], at: 9999, txt: '40 <h6>' }]; const svg = sketchSvg(app, o); assert.ok(svg.includes('40 &lt;h6&gt;') && !/NaN|undefined|9999/.test(svg.replace(/-?999\b|2999/g, '')));
  const bad = cleanSheet({ items: [{ t: 'd', a: ['x"', 1], at: 2 }, { t: 'q', a: [1, 1], at: 2 }, null, { t: 'z', a: [1, 1], at: 1 }, { t: 'n', a: [1, 1], at: [2, 2], txt: 'jó', on: 1 }], size: 'q', note: 5 }); assert.deepEqual(bad.items, [{ t: 'n', a: [1, 1], at: [2, 2], txt: 'jó' }]); assert.equal(bad.size, 'n');
  { const { blankLabel, materialRow } = await import('../src/cnc/blanktext.js'); const M = (b, t) => { const r = materialRow({ blankDef: () => ({ b }) }, t); return r && r.join(': '); };
    assert.equal(M({ kind: 'rod', d: 60, l: 100 }, ' Alumínium '), 'Alapanyag: Alumínium, rúd, Ø60 × 100 mm'); assert.equal(M({ kind: 'box', x0: -50, x1: 50, y0: 0, y1: 60, h: 30 }, '42CrMo4'), 'Alapanyag: 42CrMo4, hasáb, 100 × 60 × 30 mm');
    assert.equal(M({ kind: 'tube', d: 60, di: 20.5, l: 100 }, ''), 'Nyersdarab: cső, Ø60 / Ø20.5 × 100 mm'); assert.equal(M({ kind: 'none' }, ''), null); assert.equal(M(null, 'C45'), 'Alapanyag: C45');
    assert.equal(M({ off: 0, dz: 0, loops: [[{ d: 0, z: 0 }, { d: 80, z: 0 }, { d: 80, z: -40 }, { d: 0, z: -40 }]] }, 'C45'), 'Alapanyag: C45, alakos előgyártmány, legnagyobb mérete Ø80 × 40 mm'); assert.equal(blankLabel({ kind: 'cyl', d: 80, h: 30, hd: 10 }), 'henger, Ø80 × 30 mm, furat Ø10');
    assert.equal(cleanSheet({ mat: 5 }).mat, ''); assert.equal(cleanSheet({ mat: 'C45' }).mat, 'C45'); }
  {   // marós rajz: nézetek, metszetek, idegen adat
    const { rows, viewName, letters, secPos } = await import('../src/ui/millsketch.js');
    assert.deepEqual(rows({ v: 'top' }), [[1, 0, 0], [0, 1, 0], [0, 0, 1]]); assert.deepEqual(rows({ s: 'y', p: 3 }), [[1, 0, 0], [0, 0, 1], [0, -1, 0]]); assert.deepEqual(rows({ s: 'x', p: 3 }), [[0, 1, 0], [0, 0, 1], [1, 0, 0]]); assert.deepEqual(rows({ s: 'y', f: 1 })[2], [0, 1, 0]); assert.ok(Math.abs(rows({ s: 'a', p: 30 })[0][1] - .5) < 1e-9);
    const s = cleanSheet({ mill: [{ v: 'top', items: [{ t: 'c', a: [1, 2], r: 4.25, n: 4, at: [9, 9] }, { t: 'c', a: [1, 2], r: -1, at: [9, 9] }, { t: 'z', a: [0, 1], b: [0, 9], at: 3, m: 1, o: 1 }] }, { v: 'rossz' }, { s: 'y', p: 'x' }, null] });
    assert.equal(s.mill.length, 2); assert.deepEqual(s.mill[0].items.map(autoText), ['4 × Ø8.5', 'Ø8']); assert.equal(s.mill[1].p, null); assert.equal(viewName(s.mill[1], letters(s.mill)[1]), 'A–A metszet'); assert.equal(cleanSheet({}).mill, undefined);
    assert.equal(autoText({ t: 'x', m: 1, a: [-5, 0], b: [5, 0] }), '10', 'marón a szimmetrikus méret nem átmérő'); assert.equal(secPos({ s: 'y', p: 99 }, { box: [-10, 10, -20, 20, 0, 5] }), 20);
  }
  console.log('OK beállítólap skicce');
}
{   // a pálya szerkesztése a rajzon: a kód pontosan a kívánt pályát adja
  const { editPath, model, editable } = await import('../src/cnc/pathedit.js'), { interpretMill } = await import('../src/cnc/mill.js');
  const lat = t => interpret(t, {}), mil = t => interpretMill(t, { ref1: { x: 0, y: 0, z: 300, a: 0, c: 0 }, kin: {}, tools: [], mt: {}, rapid: 20000, rapidRot: 5000, toolChange: 1 });
  const A = 'O1\nT0101\nG96 S200 M4\nG0 X62. Z2.\nX40.\nG1 Z-30. F0.2\nG2 X50. Z-35. R5.\nG1 X60. F0.3\nZ-50.\nU4. W-2.\nX70.\nG0 X100. Z50.\nM30';
  const B = 'O2\nT1 M6\nG90 G54 G17\nG0 X0 Y0 S2000 M3\nG43 H1 Z50.\nZ2.\nG1 Z-5. F200\nX50.\nY30.\nG3 X40. Y40. I-10. J0.\nG1 X0\nY0\nG0 Z50.\nM30';
  const at = (t, run, mill, ls) => model(run(t), mill).Q.filter(q => ls.includes(q.line + 1) && editable(q)).map(q => q.i), go = (t, run, mill, ls, op) => { const i = at(t, run, mill, ls), r = editPath(t, run(t), mill, { ...op, sel: i, nodes: i, corners: i }, run); return r.error || r.text.split('\n').filter(l => !t.split('\n').includes(l)); };
  assert.deepEqual(go(A, lat, false, [6], { kind: 'move', d: { x: 1 } }), ['X42.']);
  assert.deepEqual(go(A, lat, false, [6, 7, 8], { kind: 'move', d: { x: 1, z: -1 } }), ['G0 X62. Z1.', 'X42.', 'G1 Z-31. F0.2', 'G2 X52. Z-36. R5.', 'G1 X62. F0.3', 'X60. Z-50.']);
  assert.deepEqual(go(A, lat, false, [8], { kind: 'node', d: { x: 1 } }), ['G1 X62. F0.3', 'X60. Z-50.']);
  assert.deepEqual(go(A, lat, false, [8], { kind: 'fillet', r: 3 }), ['G1 X54. F0.3', 'G3 X60. Z-38. R3.', 'G1 Z-50.']);
  assert.deepEqual(go(A, lat, false, [6, 7], { kind: 'delete' }), ['G1 X60. Z-35. F0.3']); assert.match(go(A, lat, false, [6], { kind: 'delete' }), /íve nem éri át/); assert.match(go(A, lat, false, [8], { kind: 'fillet', r: 30 }), /Nem fér el/);
  assert.deepEqual(go(B, mil, true, [8, 9, 10, 11, 12], { kind: 'move', d: { x: 3, y: 4 } }), ['G0 X3. Y4. S2000 M3', 'X53.', 'Y34.', 'G3 X43. Y44. I-10. J0.', 'G1 X3.', 'Y4.']);
  assert.deepEqual(go(B, mil, true, [8, 9, 10, 11, 12], { kind: 'move', d: { z: -2 } }), ['G1 Z-7. F200']); assert.deepEqual(go(B, mil, true, [8], { kind: 'chamfer', r: 5 }), ['X45.', 'G1 X50. Y5.']);
  const C = 'O3\n#1=0\nG0 X50. Z2.\nWHILE[#1LT3]DO1\nG1 X[40-#1] F0.2\nZ-20.\nX52.\nG0 Z2.\n#1=#1+1\nEND1\nM30'; assert.deepEqual(go(C, lat, false, [6], { kind: 'move', d: { x: 1 } }), ['G1 X[40-#1+2] F0.2']); assert.match(go(C, lat, false, [6], { kind: 'chamfer', r: 1 }), /többször is lefut/);
  console.log('OK pálya szerkesztése');
}
{   // kontúr offsetje: átírás, másolat, eltűnő elemek
  const { editPath, model, editable, contourAt, outSide } = await import('../src/cnc/pathedit.js'), { interpretMill } = await import('../src/cnc/mill.js'), { offsetEls, maxOffset } = await import('../src/cnc/offset.js');
  const lat = t => interpret(t, {}), mil = t => interpretMill(t, { ref1: { x: 0, y: 0, z: 300, a: 0, c: 0 }, kin: {}, tools: [], mt: {}, rapid: 20000, rapidRot: 5000, toolChange: 1 });
  const go = (t, mill, ls, op) => { const run = mill ? mil : lat, M = model(run(t), mill); let i = M.Q.filter(q => ls.includes(q.line + 1) && editable(q)).map(q => q.i); if (ls.length === 1 && !op.one) i = contourAt(M, i[0]); const r = editPath(t, run(t), mill, { kind: 'offset', sel: i, ...op }, run); return r.error || r.text.split('\n').filter(l => !t.split('\n').includes(l)); };
  const S = 'O2\nT1 M6\nG90 G54 G17\nG0 X50. Y0 S2000 M3\nG43 H1 Z50.\nZ2.\nG1 Z-5. F200\nX95. F500\nG3 X100. Y5. R5.\nG1 Y50.\nX0\nY0\nX50.\nG0 Z50.\nM30';
  assert.deepEqual(go(S, true, [8], { d: 2 }), ['G0 X50. Y2. S2000 M3', 'G3 X98. Y5. R3.', 'G1 Y48.', 'X2.', 'Y2.']); assert.deepEqual(go(S, true, [8], { d: -3 }), ['G0 X50. Y-3. S2000 M3', 'G3 X103. Y5. R8.', 'G1 Y53.', 'X-3.', 'Y-3.']);
  assert.deepEqual(go(S, true, [8], { d: 8 }), ['G0 X50. Y8. S2000 M3', 'X92. F500', 'G1 Y42.', 'X8.', 'Y8.']); assert.match(go(S, true, [8], { d: 30 }), /legfeljebb 24\.99 mm/);
  assert.equal(go(S, true, [8], { d: 2, keep: true, n: 3, before: true }).filter(l => /OFFSET/.test(l)).join(), '(OFFSET 6.),(OFFSET 4.),(OFFSET 2.)'); assert.ok(Array.isArray(go(S, true, [8], { d: -2, keep: true, n: 1, before: false })));
  const I = 'O3\nG90G54G17\nG0X-20.Y-20.\nZ5.\nG1Z-3.F100.\nG1X-5.Y0F300.\nG3X0Y5.R5.\nG1Y40.\nG2X10.Y50.I10.J0.\nG1X60.\nY0\nX5.\nG2X0Y5.I0J5.\nG3X-5.Y10.R5.\nG1X-20.\nG0Z5.\nM30';
  assert.deepEqual(go(I, true, [8], { d: 2 }), ['G0X-22.Y-20.', 'G1X-7.Y0F300.', 'G3X-2.Y5.R5.', 'G2X10.Y52.I12.J0.', 'G1X62.', 'Y-2.', 'G2X-2.Y5.I0J7.', 'G3X-7.Y10.R5.', 'G1X-22.']);
  const A = 'O1\nT0101\nG96 S200 M4\nG0 X62. Z2.\nX40.\nG1 Z-30. F0.2\nG2 X50. Z-35. R5.\nG1 X60. F0.3\nZ-50.\nX70.\nG0 X100. Z50.\nM30', B = 'O5\nT0303\nG0X20.Z5.\nX36.\nG1Z-10.F0.15\nX30.Z-13.\nZ-40.\nU-1.\nG0Z5.\nX200.Z100.\nM30';
  assert.deepEqual(go(A, false, [6], { d: -1 }), ['X38.', 'G2 X50. Z-36. R6.', 'G1 X58. F0.3', 'Z-51.']); assert.deepEqual(go(A, false, [9], { d: -1, one: 1 }), ['G1 X58. F0.3']); assert.deepEqual(go(B, false, [5], { d: -1 }), ['X34.', 'G1Z-9.5858F0.15', 'X28.Z-12.5858']);
  assert.equal(go(A, false, [6], { d: 1, keep: true, n: 2, before: true }).length > 10, true); const sd = (t, m, l) => { const M = model((m ? mil : lat)(t), m); return outSide(M, new Set(contourAt(M, M.Q.find(q => q.line === l - 1 && q.real).i))).side; }; assert.equal(sd(A, false, 6), 1); assert.equal(sd(B, false, 5), -1); assert.equal(sd(S, true, 8), -1);
  const G = S.replace('X95. F500', 'G41 D1 X95. F500'); assert.match(go(G, true, [8], { d: 2, keep: true, n: 1, before: true }), /G41/);
  const poly = P => P.map((p, i) => ({ a: p, b: P[(i + 1) % P.length] })), U = poly([[0, 0], [30, 0], [30, 30], [20, 30], [20, 10], [10, 10], [10, 30], [0, 30]]); assert.deepEqual(offsetEls(U, -6).gone, [2, 3, 4, 5]); assert.ok(maxOffset(U, 9) > 4.9 && maxOffset(U, 9) < 5.01); assert.equal(offsetEls(poly([[0, 0], [50, 0], [0, 5]]), -1).caps.length, 1);
  console.log('OK kontúr offsetje');
}
{   // nyersdarab offsetje
  const { offsetBlank, emptyBlank } = await import('../src/cnc/blank.js'), b = { ...emptyBlank(), loops: [[{ d: 0, z: 0 }, { d: 40, z: 0, c: 2 }, { d: 40, z: -20, r: 3 }, { d: 60, z: -20, r: 3 }, { d: 60, z: -50 }, { d: 0, z: -50 }]] };
  assert.deepEqual(offsetBlank(b, 1).b.loops[0], [{ d: 0, z: 1 }, { d: 42, z: 1, c: 2.586 }, { d: 42, z: -19, r: 2 }, { d: 62, z: -19, r: 4 }, { d: 62, z: -51 }, { d: 0, z: -51 }]); assert.deepEqual(offsetBlank(b, 2, 0, 1, 2).b.loops[0].map(p => p.d), [0, 44, 44, 60, 60, 0]); assert.ok(offsetBlank(b, -15).error);
  { const { shiftBlank, blankLoops, parseBlank, blankText, flipBlank } = await import('../src/cnc/blank.js'), q = { ...b, dz: 256.5 }, s = shiftBlank(q), near = (A, B) => assert.ok(A.flat(2).length === B.flat(2).length && A.flat(2).every((v, i) => Math.abs(v - B.flat(2)[i]) < 1e-6)); assert.equal(s.dz, 0); near(blankLoops(s), blankLoops(q)); near(blankLoops(shiftBlank(s, -256.5)), blankLoops(b)); assert.equal(s.loops[0][0].z, 256.5);   // az eltolás a pontokkal megy
    const F = shiftBlank(flipBlank(parseBlank(blankText(q)), 0), 100); assert.equal(Math.max(...F.loops.flat().map(p => p.z)), 100); assert.equal(Math.max(...blankLoops(F).flat().map(p => p[1])), 100); }
  { const { pointGap, setPointGap } = await import('../src/cnc/blank.js'), q = { off: 0, dz: 0, loops: [[{ d: 20, z: 1 }, { d: 44, z: 1 }, { d: 44, z: -32, r: 4 }, { d: 66, z: -32 }, { d: 66, z: -55 }, { d: 20, z: -55 }]] }, Zs = n => n.loops[0].map(p => p.z).join(), Ds = n => n.loops[0].map(p => p.d).join();
    assert.deepEqual(pointGap(q, [0, 2], [0, 4]), { z: 23, r: 11 }); assert.equal(Zs(setPointGap(q, [0, 2], [0, 1], { z: 35 })), '3,3,-32,-32,-55,-55'); assert.equal(Zs(setPointGap(q, [0, 1], [0, 2], { z: 30 })), '1,1,-29,-29,-55,-55');
    assert.equal(Ds(setPointGap(q, [0, 0], [0, 1], { r: 10 })), '20,40,40,66,66,20'); assert.equal(Ds(setPointGap(q, [0, 1], [0, 0], { r: 15 })), '14,44,44,66,66,14'); assert.equal(setPointGap(q, [0, 1], [0, 0], { r: 30 }), null); assert.equal(setPointGap(q, [0, 1], [0, 0], { z: -1 }), null); assert.equal(Zs(setPointGap(q, [0, 0], [0, 1], { z: 2 })), '1,-1,-32,-32,-55,-55'); assert.equal(Zs(q), '1,1,-32,-32,-55,-55'); }
  console.log('OK nyersdarab offsetje');
}
{   // alakos maró: T-horony, visszahúzva sorjázás, hosszkorrekció (H) különbsége
  const { millBase, millRemoval, solidAt, undercut, toolProfile } = await import('../src/cnc/millstock.js'), base = millBase(null, { shape: 'box', x0: -40, x1: 40, y0: -40, y1: 40, z: 0, h: 20 });
  const sim = (p, T) => { const r = interpretMill(p, { kin: {} }); let c = 0; const st = r.trace.map(e => { const v = c; c += e.dur || 0; return v; }); return millRemoval(r, st, base, e => T[e.tool](e)); }, at = (s, x, y, z) => solidAt(s, [x, y, z]);
  const tee = () => ({ dia: 20, len: 40, shape: 'form', param: '20x0 20x4 8x4 8x20' }); assert.ok(undercut(toolProfile(tee())) && !undercut(toolProfile({ dia: 8, shape: 'form', param: '4x0 4x2 10x5' })));
  const t = sim('T1M6\nG90G54G0X-60.Y0\nZ-10.\nG1X60.F200\nG0Z50.\nM30', { T1: tee });   // T-horony: alul 20, felül 8 széles
  assert.ok(!at(t, 0, 9.5, -8) && !at(t, 0, -9.5, -9.5) && !at(t, 0, 3.5, -3) && at(t, 0, 5, -3) && at(t, 0, 9.5, -5.5) && at(t, 0, 0, -10.5) && at(t, 0, 10.5, -8), 'T-horony');
  const back = e => ({ dia: 16, len: 60, shape: 'form', param: '10x0 16x3 6x3 6x30' }), dr = () => ({ dia: 10, len: 60, shape: 'flat' }), P = h => `T1M6\nG90G54G0X0Y0\nG43Z5.H1\nG1Z-25.F200\nG0Z50.\nT2M6\nG0X0Y0\nG43Z5.H2\nG0Z-28.\nG1Z-22.F50${h}\nG0Z50.\nM30`;
  const b = sim(P(''), { T1: dr, T2: back }); assert.ok(at(b, 7.5, 0, -18.5) && !at(b, 7.5, 0, -19.5) && !at(b, 5.5, 0, -19.9) && at(b, 6, 0, -10), 'visszahúzva sorjázás'); assert.equal(b.hits.length, 0);
  const g = sim(P('H52'), { T1: dr, T2: e => ({ ...back(), dz: e.Hl === 52 ? 3 : 0 }) }); assert.ok(!at(g, 7.5, 0, -16.5) && at(g, 7.5, 0, -15.5), 'H különbség');
  const c = sim('T1M6\nG90G54G0X0Y0\nZ5.\nG1Z-5.F100\nG0Z50.\nM30', { T1: () => ({ dia: 10, len: 30, shape: 'form', param: '4x0 4x2 10x5' }) }); assert.ok(!at(c, 1.9, 0, -4) && at(c, 2.2, 0, -4) && !at(c, 3.8, 0, -1) && at(c, 4.8, 0, -1), 'fúrás alakossal');
  {   // egyélű (J) szerszám: állva, oldalra tolva be a furatba, középre ki, forogva visszafelé süllyeszt (kitalált méretek)
    const { parseProfile, parseSingle, singleText, singleBody, sideDirs } = await import('../src/cnc/millstock.js');
    assert.deepEqual(parseSingle('24x0 24x5 J13.5@180'), { d: 13.5, dir: 180 }); assert.deepEqual(parseSingle('24x0 24x5 J'), { d: 0, dir: null }); assert.equal(parseSingle('24x0 24x5'), null); assert.equal(singleText({ d: 13.5, dir: 180 }), ' J13.5@180');
    const prof = '24x0 24x5 10x5 10x40 30x40 30x60', B = singleBody(toolProfile({ dia: 30, shape: 'form', param: prof }), { d: 0 }); assert.equal(B.hs, 40); assert.deepEqual(B.at(15, 50), { c: 0, r: 15 }); assert.deepEqual(B.at(12, 2), { c: 6, r: 6 }); assert.deepEqual(B.at(5, 20), { c: 2.5, r: 2.5 });
    const J = x => () => ({ dia: 24, len: 60, shape: 'form', param: '24x0 24x5 10x5 10x60' + x }), dr = () => ({ dia: 14, len: 60, shape: 'flat' });
    const nc = (m3, x = -6) => `T1M6\nM3S500\nG90G54G0X0Y0\nG43Z5.H1\nG1Z-25.F200\nG0Z50.\nT2M6\nM19\nG0X${x}.Y0\nG43Z5.H2\nG1Z-28.F500\nX0\n${m3}\nG1Z-20.F50\nZ-28.\nM5\nM19\nG0X${x}.\nZ50.\nM30`;
    const a = sim(nc('M3S800'), { T1: dr, T2: J(' J') }); assert.equal(a.hits.length, 0); assert.deepEqual(a.idle, []); assert.ok(at(a, 9, 0, -14.5) && !at(a, 9, 0, -15.5) && !at(a, -9, 0, -17) && at(a, 9, 0, -5) && at(a, -9, 0, -5) && !at(a, 6, 0, -5), 'J szerszám');
    const q = sim(nc('M3S800'), { T1: dr, T2: J('') }); assert.ok(!at(q, -9, 0, -5), 'forgástestként átvágná');
    const off = sim(nc('M8'), { T1: dr, T2: J(' J') }); assert.deepEqual(off.idle, ['T2']); assert.ok(at(off, 9, 0, -17));
    assert.ok(sim(nc('M3S800', 6), { T1: dr, T2: J(' J@0') }).hits.some(h => h.still), 'rossz oldalra tolva beleér'); assert.equal(sim(nc('M3S800', 6), { T1: dr, T2: J(' J') }).hits.length, 0);
    const r = interpretMill(nc('M3S800'), { kin: {} }), D = sideDirs(r); assert.ok(r.trace.filter(e => e.tool === 'T2' && !e.run).every(e => e.segs.every(s => D.get(s)[0] > .99))); 
    {   // két élű szerszám: H1 a csúcs, H11 a 20-szal följebb lévő váll; a H-váltás utáni mozgás a valódi helyről indul
      const st = { dia: 20, len: 60, shape: 'form', param: '10x0 10x20 20x20 20x40' }, dz = h => (h === 11 ? -20 : 0), z = sim('T1M6\nM3S500\nG90G54G43G0X0Y0Z5.H1\nG1Z-10.F200\nG1Z-3.H11\nG0Z50.H1\nM30', { T1: e => ({ ...st, dz: dz(e.Hl), dz0: dz(e.Hp ?? e.Hl) }) });
      assert.ok(!at(z, 9, 0, -2.5) && at(z, 9, 0, -3.5) && !at(z, 4, 0, -15), 'H váltás menet közben');
    }
    { const { convexRuns } = await import('../src/cnc/millstock.js'), R = t => convexRuns(parseProfile(t)); assert.deepEqual(R('0x-5 8x-2.6 8x10 14x10 16x11 16x40'), [[0, 2], [2, 5]], 'lépcsős fúró: hegy és váll külön'); assert.equal(R('0x0 10x3 10x40').length, 1); assert.equal(R('24x0 24x5 10x5 10x36 20x36 20x50').length, 3); }
    // a horog felső élénél bemérve: a csúcs a bemérési pont alatt van; az álló főorsó kódja gépenként más, az M13 nem indítja el
    assert.deepEqual(parseProfile('20x-5 24x-4,5 24x0'), [[-5, 10], [-4.5, 12], [0, 12]]); const low = () => ({ dia: 24, len: 60, shape: 'form', param: '24x-5 24x0 10x0 10x55 J' });
    const n2 = m => nc('M3S800').replace(/Z-28\./g, 'Z-23.').replace('Z-20.F50', 'Z-15.F50').replace(/M5\nM19|M19/g, m + '\nM13'), l = sim(n2('M150S0'), { T1: dr, T2: low }); assert.equal(l.hits.length, 0); assert.ok(at(l, 9, 0, -14.5) && !at(l, 9, 0, -15.5) && at(l, -9, 0, -5) && at(l, 9, 0, -5), 'felül bemérve');
    { const q = interpretMill(n2('M77'), { kin: {}, stopM: '77' }); assert.ok(q.trace.filter(e => e.tool === 'T2' && e.segs.some(s => Math.abs(s.to.x - s.from.x) > 1)).every(e => !e.run)); } console.log('OK egyélű szerszám');
  }
  console.log('OK alakos maró');
}
{   // alakos maró profiljának rajzolása: a pontok sorrendje
  { const { startProfile, profileText, profileOk: ok } = await import('../src/ui/toolprofile.js'); assert.equal(profileText(startProfile({ dia: 10, shape: 'drill', param: '' })), '0x0 10x3.004 10x13.004'); assert.equal(profileText(startProfile({ dia: '8', shape: 'flat' })), '8x0 8x8');
    assert.equal(profileText(startProfile({ dia: 16, shape: 'chamfer', param: 90, tipDia: 4 })), '4x0 16x6 16x22'); for (const shape of ['ball', 'corner', 'drill', 'chamfer']) assert.ok(ok(startProfile({ dia: 12, shape, param: shape === 'corner' ? 2 : '' })), shape); assert.equal(startProfile({ dia: '' }), null); }
  const { addPoint, profileOk } = await import('../src/ui/toolprofile.js'); let P = []; for (const n of [[30, 4], [30, 7], [12, 7], [12, 40], [30, 3], [20, -2]]) P = addPoint(P, n).P;
  assert.deepEqual(P, [[20, -2], [30, 3], [30, 4], [30, 7], [12, 7], [12, 40]]); { const { sortPoint } = await import('../src/ui/toolprofile.js'); assert.deepEqual(sortPoint([[24, 0], [24, -5], [10, 0], [10, 30]], 1), { P: [[24, -5], [24, 0], [10, 0], [10, 30]], i: 0 }); assert.equal(sortPoint([[24, 0], [10, 0], [10, 3]], 1).i, 1); } assert.ok(profileOk(P) && !profileOk([[10, 0]]) && !profileOk([[10, 0], [8, 5], [8, 4]]) && !profileOk([[0, 0], [0, 5]]));
  { const { gap, setGap } = await import('../src/ui/toolprofile.js'), T = [[30, 0], [30, 7], [12, 7], [12, 30]]; assert.deepEqual(gap(T, 1, 2), { h: 0, w: 9 }); assert.deepEqual(gap(T, 0, 3, true), { h: 30, w: 21 });
    assert.deepEqual(setGap(T, 0, 1, { h: 5 }), [[30, 0], [30, 5], [12, 5], [12, 28]]); assert.deepEqual(setGap(T, 3, 1, { h: 20 }), [[30, 0], [30, 7], [12, 7], [12, 27]]);
    assert.deepEqual(setGap(T, 1, 2, { w: 10 }), [[30, 0], [30, 7], [10, 7], [10, 30]]); assert.deepEqual(setGap(T, 2, 1, { w: 10 }), [[32, 0], [32, 7], [12, 7], [12, 30]]); assert.deepEqual(setGap(T, 0, 3, { w: 20, opp: true }), [[30, 0], [30, 7], [10, 7], [10, 30]]); assert.equal(setGap(T, 1, 2, { w: 16 }), null); }
  const { blankError } = await import('../src/cnc/blank.js'), sq = (a, b, c, e) => [{ d: a, z: c }, { d: b, z: c }, { d: b, z: e }, { d: a, z: e }]; assert.equal(blankError({ loops: [sq(0, 60, -40, 0), sq(20, 50, 10, 30)] }), null); assert.match(blankError({ loops: [sq(0, 60, -40, 0), sq(20, 80, -20, -10)] }), /Két test/);
  console.log('OK rajzolható profil, több test');
}
{   // mart darab metszete: a síkok helye, iránya, ugrás a furatokra
  const { cutPlanes, cutPos, cutRange, nextHole } = await import('../src/ui/millcut.js'), { millBase } = await import('../src/cnc/millstock.js'), box = millBase(null, { shape: 'box', x0: 0, x1: 120, y0: 0, y1: 80, z: 0, h: 20 }), R = L => L.map(([n, c]) => [...n.map(v => Math.round(v * 1e6) / 1e6 + 0), Math.round(c * 1e6) / 1e6 + 0]);
  assert.deepEqual(R(cutPlanes({ k: 'xz' }, box)), [[0, -1, 0, -40]]); assert.deepEqual(R(cutPlanes({ k: 'xz', pos: 10, flip: true }, box)), [[0, 1, 0, 10]]); assert.deepEqual(R(cutPlanes({ k: 'yz', pos: 30 }, box)), [[1, 0, 0, 30]]); assert.deepEqual(R(cutPlanes({ k: 'xy' }, box)), [[0, 0, 1, -10]]); assert.deepEqual(R(cutPlanes({ k: 'q' }, box)), [[0, -1, 0, -40], [1, 0, 0, 60]]); assert.deepEqual(cutPlanes(null, box), []);
  assert.deepEqual(cutRange({ k: 'xz' }, box).map(Math.round), [0, 80]); const h = (x, y) => ({ t1: 0, hole: { p: [x, y, -5], d: [0, 0, 1], r: 4 } }), S = { base: box, items: [h(12, 68), h(108, 12), h(12, 12)] };
  assert.deepEqual(nextHole({ k: 'xz' }, S), { pos: 68 }); assert.deepEqual(nextHole({ k: 'xz', pos: 68 }, S), { pos: 12 }); assert.deepEqual(nextHole({ k: 'yz' }, S), { pos: 108 }); assert.equal(nextHole({ k: 'xy' }, S), null);
  const rev = { base: { type: 'rev', c: [0, 0], loops: [], box: [-50, 50, -50, 50, -20, 0] }, items: [h(30, 0), h(0, 30), h(-30, 0)] }; assert.deepEqual(nextHole({ k: 'xz' }, rev), { ang: 90, pos: null }); assert.deepEqual(nextHole({ k: 'yz' }, rev), { ang: 90, pos: null }); assert.deepEqual(nextHole({ k: 'xz', ang: 180 }, rev), { ang: 0, pos: null }); assert.ok(Math.abs(cutPos({ k: 'xz', ang: 37 }, rev.base)) < 1e-9);
  console.log('OK metszet marón');
}
{   // döntött asztal: a forgáspont a furatokból és a darab alakjából (kitalált karima, A forgáspont 150 mm-rel a Z0 alatt, fordított irány)
  const { findPivot, pivotHits, tilted } = await import('../src/cnc/findpivot.js'), { millBase } = await import('../src/cnc/millstock.js'), G = [-300, -200, -400], h = -150, R = Math.PI / 180;
  const base = millBase({ R: 110, z0: -60, z1: 0, loops: [[[30, 0, 0], [60, 0, 0], [110, -28.868, 0], [110, -60, 0], [30, -60, 0]]] });
  const zero = (y, z, a) => { const t = -a * R, dz = z - h; return [G[1] + y * Math.cos(t) - dz * Math.sin(t), G[2] + h + y * Math.sin(t) + dz * Math.cos(t)].map(v => v.toFixed(3)); };   // darabon (0, y, z) → gépi hely A döntésnél
  const [y5, z5] = zero(85, -14.434, -30), [y6, z6] = zero(110, -45, -90), P = `G90G10L2P1X${G[0]}.Y${G[1]}.Z${G[2]}.\nG10L2P2X${G[0]}.Y${y5}Z${z5}\nG10L2P3X${G[0]}.Y${y6}Z${z6}\nT1M6\nG90G55G0X0Y0A-30.C0\nG43Z5.H1\nG1Z-20.F200\nG0Z100.\nG56X0Y0A-90.\nZ5.\nG1Z-15.\nG0Z100.\nM30\n`;
  const run = kin => interpretMill(P, { kin, tools: [{ t: 1, dia: 8, len: 80 }] }), r = run({}), F = findPivot(r, base, {}); assert.ok(tilted(r)); assert.ok(pivotHits(r, base).ok < 2); assert.equal(F.n, 2); assert.equal(F.fits[0].aSign, -1); assert.ok(Math.abs(F.fits[0].z - h) < 0.5, 'forgáspont ' + F.fits[0].z);
  const q = run({ aSign: -1, pivotAbs: true, pivotY: G[1], pivotZ: G[2] + h }), s = q.trace.flatMap(e => e.segs).filter(x => x.type === 'feed'); assert.equal(pivotHits(q, base).ok, 2); assert.ok(Math.abs(q.pivotRel.pivotZ - h) < 1e-6);
  const p = q.toPart({ x: G[0], y: +y5, z: +z5, a: -30, c: 0 }); assert.ok(Math.hypot(p[0], p[1] - 85, p[2] + 14.434) < 0.01); assert.equal(s.length, 2); assert.equal(tilted(interpretMill('G90G54G0X0Y0\nG1Z-5.F100\nM30', { kin: {} })), false);
  console.log('OK döntött asztal forgáspontja');
}
{   // projektfájl: ékezetek, hibás és idegen tartalom
  const { isProject, projectText, parseProject, scrub } = await import('../src/ui/project.js');
  const P = { format: 'cnc-projekt', v: 1, name: 'Őrült', machine: { type: 'lathe', name: 'G' }, programs: [{ side: 'L', name: 'a', text: 'O1(ŐŰ)', subs: [{ n: '2000', name: 'b', text: 'M99' }, { n: '<x>', text: 'M99' }] }] }, t = projectText(P);
  assert.ok(isProject(t) && !isProject('O1\nG0X1.') && /^[\x00-\x7e]*$/.test(t)); const q = parseProject(t); assert.equal(q.name, 'Őrült'); assert.equal(q.programs[0].text, 'O1(ŐŰ)'); assert.equal(q.programs[0].subs.length, 1);
  assert.throws(() => parseProject(t.slice(0, 80))); assert.throws(() => parseProject(t.replace('"v": 1', '"v": 2')), /újabb/); assert.throws(() => parseProject('{"format":"cnc-projekt","machine":{"type":"x"},"programs":[]}'));
  const z = scrub(JSON.parse('{"a":"<img onerror=1>","__proto__":{"b":1},"c":[1,null,"\\"x"]}')); assert.deepEqual(z, { a: 'img onerror=1', c: [1, null, 'x'] });
  { const { projName } = await import('../src/ui/project.js'); assert.equal(projName('Eszterga 1', 'O1000.nc'), 'Eszterga 1 O1000'); assert.equal(projName('', 'O1'), 'O1'); assert.equal(projName('G1', 'g1 O5'), 'g1 O5'); }
  console.log('OK projektfájl');
}

{   // nyersdarab STEP fájlból: eltolt, X irányú tengely felismerése, metszet, sarokrádiusz (a www-be csomagolt, módosított motorral)
  const { readFileSync, writeFileSync, mkdtempSync } = await import('node:fs'), { createRequire } = await import('node:module'), { tmpdir } = await import('node:os'), W = f => new URL('../www/' + f, import.meta.url), tmp = mkdtempSync(tmpdir() + '/occt-') + '/o.cjs';
  writeFileSync(tmp, readFileSync(W('step-occt.js'))); const occt = await createRequire(import.meta.url)(tmp)({ wasmBinary: readFileSync(W('step-occt.wasm')), print() {}, printErr() {} }), r = occt.ReadStepFile(new Uint8Array(readFileSync(new URL('minta.step', import.meta.url))), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: .02, angularDeflection: .12 });
  const { solids, axes, section, orient, fullest, cavities, nearZ } = await import('../src/cnc/step3d.js'), { blankFromOutline, blankError } = await import('../src/cnc/blank.js'), S = solids(r.meshes), A = axes(S); assert.equal(A.auto.k, 'X'); assert.ok(A.auto.s > .999 && Math.abs(A.auto.p[1] - 30) < 1e-3 && Math.abs(A.auto.p[2] + 7) < 1e-3);
  const b = blankFromOutline(orient(section(S, A.auto, .7).loops, false)), T = q => `${q.d}/${q.z}${q.r ? 'R' + q.r : ''}${q.m ? 'm' : ''}`, w = b.loops[0].map(T); assert.equal(blankError(b), null); assert.equal(b.loops.length, 1); assert.deepEqual([...w].sort(), ['80/-40R4', '50/-25', '50/0', '30/0', '30/-48', '0/-48', '0/-60', '80/-60'].sort());
  assert.ok(orient(section(S, A.auto).loops, true).flat().every(p => p[1] <= 1e-9)); assert.equal(Math.round(fullest(S, A.auto)) >= 0, true); assert.equal(cavities([[[0, 0], [10, 0], [10, 10], [0, 10]], [[3, 3], [5, 3], [5, 5], [3, 5]]]).length, 1);
  { const c = section(S, A.auto).loops, z = Math.max(...c.flat().map(p => p[1])) - 12, rng = f => { const q = orient(c, f, z).flat().map(p => Math.round(p[1] * 1e3) / 1e3); return [Math.min(...q), Math.max(...q)]; }; assert.deepEqual(rng(false), [-48, 12]); assert.deepEqual(rng(true), [-12, 48]); const n = nearZ(orient(c, false), 34, -59, 3); assert.ok(n && Math.abs(n.z + 60) < 1e-3); }
  {   // kész darab: beforgatás kattintással, metszet, ívek, összehasonlítás (kitalált próbadarab)
    const Q = await import('../src/cnc/step3d.js'), MD = await import('../src/cnc/model.js'), read = f => solids(occt.ReadStepFile(new Uint8Array(readFileSync(new URL(f, import.meta.url))), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: .02, angularDeflection: .12 }).meshes), T = read('modell.step'), B = axes(T), n = T.reduce((a, s) => a + s.n, 0), F = [...Array(n)].map((_, i) => i), deg = a => Math.round(a * 180 / Math.PI);
    assert.equal(B.auto.k, 'Y'); const main = F.filter(f => Q.sameAxis(Q.faceAxis(T, B.mem, f), B.auto)); assert.ok(main.length >= 9);
    for (const flip of [false, true]) { const K = Q.frame(B.auto, { flip }), A3 = F.map(f => Q.faceAngle(T, B.mem, f, K)), rad = F.find(f => A3[f] && A3[f].kind === 'radial'), ax_ = F.filter(f => A3[f] && A3[f].kind === 'axial'), fl = F.filter(f => A3[f] && A3[f].kind === 'flat'); assert.equal(Math.abs(deg(A3[rad].a)), 90); assert.ok(ax_.length >= 2 && fl.length >= 1);
      for (const f of [rad, ax_[0]]) { const pose = { flip, c: A3[f].a }, K2 = Q.frame(B.auto, pose); assert.ok(Math.abs(Q.faceAngle(T, B.mem, f, K2).a) < 1e-4); const L = orient(section(T, B.auto, Q.toSection(0, pose), true).loops, flip, false); assert.ok(L.length > 1, 'a C0 sík átmegy a furaton'); assert.ok(Math.abs(Q.fromSection(Q.toSection(33, pose), pose) - 33) < 1e-6); } const e = K.dir(K.X), z = K.dir(K.Z); assert.ok(Math.abs(e[0] - 1) < 1e-9 && Math.abs(z[2] - 1) < 1e-9); const cr = [K.X[1] * K.Y[2] - K.X[2] * K.Y[1], K.X[2] * K.Y[0] - K.X[0] * K.Y[2], K.X[0] * K.Y[1] - K.X[1] * K.Y[0]]; assert.ok(cr.every((v, i) => Math.abs(v - K.Z[i]) < 1e-9), 'jobbsodrású'); }
    const m = MD.makeModel(orient(section(S, A.auto, 0, true).loops, false), { round: true }), p = MD.modelPaths(m); assert.equal(p.length, 1); const arc = p[0].p.filter(q => q[2]); assert.equal(arc.length, 1); assert.ok(Math.abs(Math.abs(arc[0][2]) - Math.tan(Math.PI / 16)) < 1e-4 && p[0].p.length === 9, 'R4 ív');
    const same = MD.compare(m, m.loops, m.loops), off = d => m.loops.map(L => L.map(q => [q[0] > 20 ? q[0] + d : q[0], q[1]])); assert.ok(same.pct[0] > 99.9); const more = MD.compare(m, off(.3), null), less = MD.compare(m, off(-.2), m.loops); assert.ok(Math.abs(more.worst[1][2] - .3) < 1e-6 && !more.worst[2]); assert.ok(Math.abs(less.worst[2][2] + .2) < 1e-6 && !less.worst[1]); assert.ok(MD.compare(m, off(-.2), off(-.2)).worst[3]); assert.ok(MD.compare(m, off(3), null).worst[4]); assert.equal(MD.cleanModel({ loops: [[[1, 2], ['x', 3]]] }), null);
  }
  {   // lekerekítés mellett egyenes: a kettő nem olvadhat össze nagy sugarú ívvé (bármelyik irányban, finom és durva osztásnál)
    const { modelPaths, cleanModel } = await import('../src/cnc/model.js'), { tidy } = await import('../src/cnc/step3d.js');
    for (const n of [6, 8, 11, 14, 20]) for (const z0 of [-5, -9, -16, -40]) for (const r of [.5, 1, 2.5, 4]) for (const rev of [0, 1]) {
      const W = i => Math.PI / 2 * i / n, L = [[0, 0]]; for (let i = 0; i <= n; i++) L.push([22 - r + r * Math.sin(W(i)), -r + r * Math.cos(W(i))]); L.push([22, z0], [30, z0], [30, z0 - 12]); for (let i = 0; i <= n; i++) L.push([30 - r + r * Math.cos(W(i)), z0 - 12 - r * Math.sin(W(i))]); L.push([0, z0 - 12 - r]); if (rev) L.reverse();
      const p = modelPaths(cleanModel({ loops: [L] }))[0].p; assert.equal(p.length, 8, `${n} ${z0} ${r}`); assert.ok(p.filter(q => q[2]).length === 2 && p.every(q => !q[2] || Math.abs(Math.abs(q[2]) - Math.SQRT2 + 1) < 1e-6));
    }
    assert.ok(tidy([[26.9989, 0, 1], [13, 0, 1], [12, -1, 1], [12, -20, 1], [31, -20, 1], [31, -4, 1], [27.2326, -.0068, 1], [27, 0, 1]]).some(p => Math.abs(p[0] - 27) < .002 && p[1] === 0), 'a homlok sarka megmarad');
  }
  console.log('OK kész darab: beforgatás, kontúr, összehasonlítás');
  {   // a nyersdarab rajzolójában a modell sarkai: érintő ívnél az éles sarok a sugarával
    const { modelPaths, modelCorners, cleanModel } = await import('../src/cnc/model.js'), L = [[0, 0]], W = i => Math.PI / 2 * i / 20; for (let i = 0; i <= 20; i++) L.push([16 + 4 * Math.sin(W(i)), -4 + 4 * Math.cos(W(i))]); for (let i = 0; i <= 20; i++) L.push([23 - 3 * Math.cos(W(i)), -22 - 3 * Math.sin(W(i))]); L.push([30, -25], [30, -38], [28, -40], [0, -40]);
    assert.deepEqual(modelPaths(cleanModel({ loops: [L] })).flatMap(modelCorners).map(q => `${q.d}/${q.z}${q.r ? ' R' + q.r : ''}`).sort(), ['40/0 R4', '40/-25 R3', '0/0', '60/-25', '60/-38', '56/-40', '0/-40'].sort());
  }
  {   // kész darab marón: furatok és falak felismerése, tárolás, program belőle, összehasonlítás (kitalált próbadarab)
    const Q = await import('../src/cnc/step3d.js'), F = await import('../src/cnc/feat3d.js'), C = await import('../src/cnc/machining.js'), MS = await import('../src/cnc/millstock.js'), { interpretMill } = await import('../src/cnc/mill.js'), G = await import('../src/cnc/geom2d.js');
    const S0 = solids(occt.ReadStepFile(new Uint8Array(readFileSync(new URL('lap.step', import.meta.url))), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: .02, angularDeflection: .12 }).meshes), B = Q.bounds(S0), ax = { d: [0, 1, 0], p: B.lo.map((v, i) => (v + B.hi[i]) / 2) }, K0 = Q.frame(ax, { flip: true }), w = K0.dir([1, 0, 0]), top = Math.max(...S0[0].P.map(p => K0.to(p)[2])), raw = F.packMesh(S0, Q.frame(ax, { flip: true, z: top, c: Math.atan2(w[1], w[0]) }), 'lap'), m = F.cleanMesh(JSON.parse(JSON.stringify(raw))), M = F.meshOf(m); assert.deepEqual(m.box, [[-50, -35, -20], [50, 35, 0]]); assert.deepEqual(F.meshRef(m).S, undefined); assert.equal(F.cleanMesh({ ...m, id: '<x>' }), null); assert.equal(F.meshOf(F.cleanMesh({ ...m, S: [{ n: 1, p: 'AAAA', i: 'AAAAAAAAAAAAAAAA', f: 'AAAA' }] })), null);
    const H = F.allHoles(M).map(h => `${h.x}/${h.y} D${h.dia} ${h.top}..${h.bot}${h.through ? ' at' : ''}${h.tip ? ' kup' : ''}${h.step ? ' lepcso' : ''}`).sort(); assert.deepEqual(H, ['-40/-25 D8 0..-20 at', '-40/25 D8 0..-20 at', '25/-12 D14 0..-5 lepcso', '25/-12 D8 -5..-20 at', '25/10 D10 0..-10 kup', '40/-25 D8 0..-20 at', '40/25 D8 0..-20 at'].sort());
    const n = M.S[0].n, W = new Map(); for (let f = 0; f < n; f++) { const g = Q.faceOf(M.S, f), v = g.T[0].v, q = F.pickAt(M, f, [0, 1, 2].map(k => (g.s.P[v[0]][k] + g.s.P[v[1]][k] + g.s.P[v[2]][k]) / 3)); assert.ok(q.k, 'lap ' + f); if (q.k === 'wall') W.set(F.keyOf(q), q); } assert.equal(W.size, 2); const out = [...W.values()].find(q => q.side === 'out'), pk = [...W.values()].find(q => q.side === 'in'); assert.deepEqual([out.top, out.bot, pk.top, pk.bot], [0, -20, 0, -8]); assert.ok(out.s.p.length === 8 && pk.s.p.length === 8 && out.s.p.filter(p => p[2]).every(p => Math.abs(Math.abs(p[2]) - Math.SQRT2 + 1) < 1e-6));
    const L = [...F.allHoles(M).filter(h => h.through && h.top === 0).map(h => ({ ...G.circle(h.x, h.y, h.dia / 2), op: [1] })), { ...out.s, op: [2] }, { ...pk.s, op: [3] }], T = { 1: { dia: 8, len: 60, shape: 'drill' }, 2: { dia: 10, len: 60, shape: 'flat' } }, prog = al => [C.codeOf(L, { ...C.DRILL, id: 1, t: 1, top: 1, d: 22, tip: true }, T[1]), C.codeOf(L, { ...C.MILL, id: 2, t: 2, top: 1, d: 21, q: 5, side: 'out', al }, T[2]), C.codeOf(L, { ...C.MILL, id: 3, t: 2, top: 1, d: 9, q: 5, side: 'in' }, T[2])].map(q => { assert.ok(!q.error, q.error); return q.lines.join('\n'); }).join('\n') + '\nM30';
    // kis furat kimarása: a ráállási ív sem léphet ki a falon (a nagyobb sugarú ív csak érinti a pályát, nem metszi)
    for (const [D, dia] of [[14, 9], [14, 10], [20, 12], [30, 10]]) { const q = C.track({ ...G.circle(0, 0, D / 2) }, { ...C.MILL, side: 'in' }, dia / 2); assert.ok(q.a && q.b, 'van ráállás'); for (const z of [q.a.p, q.b.p]) assert.ok(Math.hypot(...z) + dia / 2 < D / 2 + .01, `Ø${D} / Ø${dia}`); }
    const go = async al => { const r = interpretMill(prog(al), { kin: {} }); let c = 0; const st = r.trace.map(e => { const v = c; c += e.dur || 0; return v; }), sim = MS.millRemoval(r, st, MS.millBase(null, { shape: 'box', x0: -52, x1: 52, y0: -37, y1: 37, z: 1, h: 21 }), e => T[+e.tool.slice(1)]); assert.equal(sim.hits.length, 0); const at = MS.probe(sim); for (let i = 0; i < 400; i++) { const p = [Math.sin(i * 7.1) * 53, Math.cos(i * 3.7) * 38, -21 + (i * .617 % 1) * 23]; assert.equal(at(p), MS.solidAt(sim, p)); } return F.compareMill(M, sim, c + 1, .1); };
    const a = await go(0), b = await go(-.3), c = await go(.3); assert.ok(!a.worst[2], 'nincs belemarás: ' + (a.worst[2] && a.worst[2].d)); assert.ok(a.pct[0] > 55 && a.worst[4]); assert.ok(b.worst[2] && Math.abs(b.worst[2].d + .3) < .06, 'belemarás 0,3: ' + b.worst[2].d); assert.ok(c.pct[1] > a.pct[1] + 15 && !c.worst[2], 'ráhagyás');
  }
  console.log('OK kész darab marón: furatok, kontúrok, összehasonlítás');
  console.log('OK nyersdarab STEP fájlból');
}

{   // nyitott fájlok figyelése: az ujjlenyomatnál a sorvégek fajtája nem számít, egy számjegy igen
  const { print } = await import('../src/ui/diskwatch.js'); assert.equal(print('G0 X1.\r\nM30\r\n'), print('G0 X1.\nM30\n')); assert.notEqual(print('G1 Z-20.\n'), print('G1 Z-35.\n')); assert.notEqual(print(''), print('\n'));
  console.log('OK nyitott fájlok figyelése');
}

{   // egy fájlba kimentett programok szétválogatása
  const { splitPrograms: sp } = await import('../src/cnc/splitprog.js');
  const r = sp('%\nO0001(FO)\nG65P9010(O0009 NEM FEJ)\nM98 P2\nIF[#1EQ1]GOTO5\nM30\nO0002\nM99\n\n<ABC-1>(NEV)\nM30\n:7\nM99\nO0002(MASIK)\nM99\n%\n');
  assert.deepEqual(r.programs.map(p => p.name), ['O0001', 'O0002', 'ABC-1', 'O7', 'O0002_2']); assert.equal(r.programs[1].text, '%\nO0002\nM99\n%\n'); assert.equal(r.programs[0].title, 'FO'); assert.equal(r.cut, false); assert.equal(r.stray, 0);
  assert.equal(sp('%\n\r\rO1\n\r\rM30\n\r\r%').programs[0].text, '%\r\nO1\r\nM30\r\n%\r\n'); assert.equal(sp('%\r\nO1\r\nG0X1').cut, true); assert.equal(sp('%O0003\nM30\n%').programs[0].text, '%\nO0003\nM30\n%\n');
  assert.equal(sp('G0X1\nM30').programs.length, 0); const o = sp(r.programs[0].text); assert.equal(o.programs[0].text, r.programs[0].text);
  console.log('OK programok szétválogatása');
}

{   // minden leírásban és csomagban ugyanaz a verzió
  const { readFileSync } = await import('node:fs'), R = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), V = JSON.parse(R('package.json')).version, bad = [];
  const has = (f, re) => { const m = re.exec(R(f)); if (!m || m[1] !== V) bad.push(`${f}: ${m ? m[1] : 'nincs'}`); };
  has('src/app.js', /VERSION = '([\d.]+)'/); has('src-tauri/Cargo.toml', /^version = "([\d.]+)"/m); has('README.md', /[Vv]erzió: (?:<b>|\*\*)([\d.]+)/); has('HOGYAN-MUKODIK.md', /\*\*([\d.]+)\*\*-/); has('VALTOZASOK.md', /^- \*\*([\d.]+)\*\*/m); has('THIRD-PARTY-WINDOWS.md', / (\d+\.\d+\.\d+), Windows \(Tauri\)/);
  if (R('package-lock.json').includes('"version"')) has('package-lock.json', /"version": "([\d.]+)"/);
  assert.deepEqual(bad, [], 'eltérő verziószám'); console.log('OK verziószámok');
}

{   // szerszámok a program megjegyzéseiből
  const { toolNotes, guessMillTool } = await import('../src/cnc/toolnames.js'), { suggestTool } = await import('../src/cnc/lathetool.js');
  const n = toolNotes(['(T10 LAPKAS FURO D25,5)\nIF[#1GE2]GOTO3(T10 LAPKA)\nT1T2M6(MARO D20)\n(FURO D8)\nM6\nN5T3M6\n(FURAS)\nT4M6'], 'mill');
  assert.deepEqual([...n], [[1, 'MARO D20'], [10, 'LAPKAS FURO D25,5'], [2, 'FURO D8']]);
  assert.deepEqual([...toolNotes(['(R5 NAGYOLO)\nN120T0505\nT0101(CNMG 120408)\nT400'], 'lathe')], [[1, 'CNMG 120408'], [5, 'R5 NAGYOLO']]);
  assert.deepEqual(['MARO D20', 'FURO 8.5', '20-AS MARO', 'FURO D25,5', '6 MM GOMBMARO', 'M10 MENETFURO'].map(s => guessMillTool(s).dia), [20, 8.5, 20, 25.5, 6, 10]);
  for (const s of ['FURO 12/7,5 R2', 'LETORO 90 FOK', 'MARO 63X5', 'NAGYOLAS', 'MARO 4 ELU']) assert.equal(guessMillTool(s), null, s);
  assert.deepEqual(['CNMG 120408', 'VBMT160404', 'RCMT 1204M0', '35 ROMBUSZ R0.4', 'BESZURO 4MM', 'KORLAPKA'].map(s => suggestTool(s).shape), ['C80', 'V35', 'R', 'V35', 'G', 'R']);
  assert.equal(suggestTool('CNMG 120408').re, 0.8); for (const s of ['SIMITO LAPKA', 'KESTARTO', 'TELI', 'VAGO']) assert.equal(suggestTool(s), null, s);
  console.log('OK szerszámnevek a megjegyzésből');
}

{   // név átírása a programban, külön korrekció, rajzolt lapka
  const { renameTool, toolNotes, ncNote } = await import('../src/cnc/toolnames.js'), L = await import('../src/cnc/lathetool.js');
  assert.equal(ncNote('Kész furatkés (Ø12) ő;'), 'KESZ FURATKES D12 O');
  const P = '%\nO1\n(T4 BESZURO 3MM)\nT0404(BESZURO 3MM)\nG0X50.\nT0400\nT0405 (JOBB SAROK)\nT0202;\n(SIMITO)\nT0101\nM30';
  const ren = (k, n, m = 'lathe', q = P) => (renameTool(q, m, k, n) || {}).text;
  assert.equal(ren(4, 'beszúró 4mm'), P.replace('(T4 BESZURO 3MM)', '(T4 BESZURO 4MM)').replace('T0404(BESZURO 3MM)', 'T0404(BESZURO 4MM)'));
  assert.equal(ren(405, 'JOBB'), P.replace('JOBB SAROK', 'JOBB')); assert.equal(ren(2, 'KES'), P.replace('T0202;', 'T0202(KES);')); assert.equal(ren(1, 'KES'), P.replace('SIMITO', 'KES')); assert.equal(ren(7, 'KES'), undefined); assert.equal(ren(4, '  '), undefined);
  assert.equal(ren(3, 'MARO D8', 'mill', 'T3M6(MARO D10)\nT1\nT3M6(SIMITAS)\nT3M6(MARO D10)'), 'T3M6(MARO D8)\nT1\nT3M6(SIMITAS)\nT3M6(MARO D8)');
  assert.deepEqual([...toolNotes(['T0100\nT0105(KES)'], 'lathe')], [[105, 'KES'], [1, 'KES']]); assert.deepEqual([...toolNotes(['T0101(KES ( R0.8))'], 'lathe')], [[1, 'KES ( R0.8)']]);
  assert.deepEqual(['T0101', 'T0100', 'T1', 'T0405', 'T405', 'T1214', 'T0000'].map(L.toolKey), [1, 1, 1, 405, 405, 1214, 0]);
  const M = { 4: { shape: 'G' }, 405: { shape: 'R' }, 12: { shape: 'F' } }; assert.deepEqual(['T0404', 'T0405', 'T0406', 'T1214', 'T0101'].map(t => (L.defOf(M, t) || {}).shape), ['G', 'R', 'G', 'F', undefined]);
  // 10 széles, 6 magas, középen homorú alakos lapka: beszúrás után a homorú rész megmarad a darabon
  const pts = [[0, 0], [0, 3], [2, 5], [0, 7], [0, 10], [12, 10], [12, 0]], t = L.toolShape({ shape: 'P', pts }); assert.ok(t.insert.form && t.shank); assert.equal(L.polyError(pts), null); assert.ok(L.polyError([[0, 0], [5, 5], [5, 0], [0, 5]]));
  const near = (a, b, e = .02) => assert.ok(Math.abs(a - b) < e, `${a} ${b}`), sq = L.roundPoly([[0, 0, 2], [0, 10, 0], [10, 10, 0], [10, 0, 0]]); near(Math.abs(L.polyArea(sq)), 100 - 4 * (1 - Math.PI / 4));
  const { simulateStock } = await import('../src/cnc/stock.js'), { buildSurface } = await import('../src/cnc/surface.js'), sg = { type: 'feed', from: { r: 32, z: -20 }, to: { r: 25, z: -20 }, len: 7, dur: 1 }, ch = [{ side: 'L', t0: [0], trace: [{ tool: 'T0101', segs: [sg], dur: 1, prog: 0, line: 0 }] }];
  const sim = simulateStock(ch, { R: 30, Ri: 0, z0: -40, z1: 0 }, { shape: () => t.insert, cell: .1 }), mat = (r, z) => sim.T[Math.floor((z + 40) / sim.hz) * sim.nr + Math.floor(r / sim.hr)] === Infinity;
  assert.deepEqual([mat(26, -18.5), mat(24.5, -18.5), mat(26.5, -15), mat(27.4, -15), mat(29, -21)], [false, true, true, false, true]);
  const F = finishContourPts(await import('../src/cnc/finish.js')); function finishContourPts(m) { return m.finishContour(ch, () => t.insert).L.flat(); } assert.ok(F.some(p => Math.abs(p[0] - 27) < .02 && Math.abs(p[1] + 15) < .02), 'homorú csúcs'); assert.ok(F.every(p => p[0] < 37.1));
  console.log('OK név átírása, külön korrekció, rajzolt lapka');
}

{   // a projekt megőrzi, honnan való a program, de a felhasználó saját mappája nélkül
  const { parseProject, projectText, shortDir } = await import('../src/ui/project.js');
  assert.equal(shortDir('/home/valaki/Munka/G1/2025/BAL'), '…/Munka/G1/2025/BAL'); assert.equal(shortDir('G1/BAL'), 'G1/BAL'); assert.equal(shortDir('C:\\A\\B'), 'C:/A/B'); assert.equal(shortDir(''), '');
  const P = { format: 'cnc-projekt', v: 1, name: 'x', machine: { type: 'lathe', name: 'g' }, programs: [{ side: 'L', name: 'O1', text: 'M30', from: '…/G1/<b>BAL' }, { side: 'R', name: 'O1', text: 'M30' }] };
  assert.deepEqual(parseProject(projectText(P)).programs.map(q => q.from), ['…/G1/bBAL', '']);
  console.log('OK program eredete a projektben');
}

{   // az új színvilágok olvashatósága
  const { THEMES } = await import('../src/ui/themes.js'), lum = h => { const v = [1, 3, 5].map(i => { const c = parseInt(h.slice(i, i + 2), 16) / 255; return c <= .03928 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; }); return .2126 * v[0] + .7152 * v[1] + .0722 * v[2]; }, cr = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
  for (const k of ['citrom', 'ejfel', 'azur']) { const c = THEMES[k].colors; for (const [a, b] of [['uiText', 'uiRaise'], ['uiMuted', 'uiPanel'], ['uiAccent', 'uiPanel'], ['gutterText', 'codeBg'], ['msync', 'msyncBg'], ...['g0', 'g1', 'g23', 't', 'var', 'kw', 'cmt', 'm'].map(q => [q, 'codeBg']), ...['rapid', 'feed', 'arc', 'tool'].flatMap(q => [[q, 'simBg1'], [q, 'simBg2']])]) assert.ok(cr(c[a], c[b]) >= 4.5, `${k} ${a}/${b} ${cr(c[a], c[b]).toFixed(2)}`); }
  for (const k of ['winxp', 'winxpezust', 'winklasszik', 'winklasszikdark']) { const x = THEMES[k].colors; assert.equal(THEMES[k].ui, 'xp'); assert.equal(x.simBg1, x.simBg2); for (const q of ['rapid', 'feed', 'arc']) assert.ok(cr(x[q], x.simBg1) >= 3, `${k} ${q}`); for (const q of ['uiText', 'uiMuted']) assert.ok(cr(x[q], x.uiPanel) >= 4.5, `${k} ${q}`); }
  { const { STYLES, themeFor, styleUpgrade, defaultSettings } = await import('../src/ui/themes.js'); for (const s of STYLES) assert.ok(THEMES[s[2]] && THEMES[s[3]], s[0]); assert.equal(themeFor('xp', true), 'winklasszikdark'); const up = s => { const o = styleUpgrade({ ...defaultSettings(), ...s }, s); return [o.theme, o.uiStyle, o.sys].join(); }; assert.equal(up({}), 'citrom,chipline,false'); assert.equal(up({ theme: 'winklasszik', uiStyle: 'xp', sys: true }), 'citrom,chipline,false'); assert.equal(up({ theme: 'acel', uiStyle: 'chipline', sys: false, look: 2 }), 'citrom,chipline,false', 'régi alapszín'); assert.equal(up({ theme: 'acel', uiStyle: 'chipline', sys: false, look: 2, colors: { tool: '#ff0000' } }), 'acel,chipline,false', 'átszínezett marad'); assert.equal(up({ theme: 'acel', uiStyle: 'chipline', sys: false, look: 3 }), 'acel,chipline,false', 'utólag választott Acél marad'); assert.equal(up({ theme: 'azur', uiStyle: 'chipline', sys: false, look: 2 }), 'azur,chipline,false'); assert.equal(up({ theme: 'winklasszik', uiStyle: 'xp', sys: true, look: 1 }), 'winklasszik,xp,true'); assert.equal(up({ theme: 'gnomesotet', uiStyle: 'gnome', sys: true }), 'gnomesotet,gnome,true'); assert.equal(up({ theme: 'winxp', uiStyle: 'kde' }), 'winxp,kde,false'); }
  { const { resolveTheme } = await import('../src/ui/themes.js'); assert.equal(resolveTheme({ theme: 'winxp' }).balloon, true); assert.equal(resolveTheme({ theme: 'acel' }).balloon, false); }
  console.log('OK új színvilágok');
}
// ---------- forgatás a kurzor alatti pont körül, más programmal mentett projektfájl ----------
{
  const { rayPart } = await import('../src/ui/mouse.js'), { fixUtf8 } = await import('../src/ui/project.js'), cyl = { loops: [[[10, 0], [30, 0], [30, -40], [10, -40]]] };
  assert.equal(rayPart(cyl, [20, 0, 0], [0, 0, 1]), 0); assert.ok(Math.abs(rayPart(cyl, [0, 0, -20], [0, 1, 0]) - 30) < 1e-9); assert.equal(rayPart(cyl, [0, 0, 0], [0, 0, 1]), null, 'a furaton átlát');
  assert.equal(rayPart({ box: [-5, 5, -5, 5, -8, 0] }, [1, 1, 3], [0, 0, 1]), -3); assert.equal(rayPart({ box: [-5, 5, -5, 5, -8, 0] }, [9, 1, 3], [0, 0, 1]), null);
  for (const s of ['Maró', '…/ősz', 'Ø50', 'abc', 'Å']) { assert.equal(fixUtf8(Buffer.from(s, 'utf8').toString('latin1')), s); assert.equal(fixUtf8(s), s); }
  console.log('OK forgáspont, projektfájl ékezetei');
}
{
  const { smooth } = await import('../src/ui/solid.js'), { ringSegs } = await import('../src/ui/revolve.js'), arc = Array.from({ length: 11 }, (_, i) => [28 + 2 * Math.cos(i * Math.PI / 20), -2 + 2 * Math.sin(i * Math.PI / 20)]);
  assert.equal(new Set(smooth(ringSegs([[[10, 0], [30, 0], [30, -40], [10, -40]]]))).size, 4); assert.equal(new Set(smooth(ringSegs([[[10, 0], [10, -40], [30, -40], ...arc]]))).size, 3, 'a lekerekítés nem él');
  console.log('OK élek: sima részek');
}
{
  const { mainVar } = await import('../src/ui/project.js');
  assert.equal(mainVar('M98P#120', 15), 120); assert.equal(mainVar('G65 P[#101] A1.', 15), 101); assert.equal(mainVar('IF[#120EQ15.]GOTO5', 15), 120); assert.equal(mainVar('IF[#120EQ150]GOTO5\nM98P0015', 15), 0); assert.equal(mainVar('(M98P#5)\nM98P15', 15), 0);
  const { progId, parseProject, projectText } = await import('../src/ui/project.js');
  assert.equal(progId('%\nO0021(X)\nM30', 'valami'), 21); assert.equal(progId('G0X0', 'O0012.nc'), 12); assert.equal(progId('<PROBA>\nG0', 'x'), 'PROBA');
  const prod = { cur: '15', set: { 15: { name: 'O0015', blank: null, tooling: null }, 21: { name: 'O0021', blank: { kind: 'box', x1: 80 }, tooling: { k: 'mill', tools: [{ t: 10, len: 150 }] } } } }, P = parseProject(projectText({ format: 'cnc-projekt', v: 1, name: 'p', machine: { type: 'mill' }, programs: [{ side: 'L', name: 'O1', text: 'M98P#120', prod }] }));
  assert.deepEqual(P.programs[0].prod, prod); assert.equal(parseProject(projectText({ format: 'cnc-projekt', v: 1, machine: { type: 'mill' }, programs: [{ side: 'L', text: 'M30' }] })).programs[0].prod, null);
  console.log('OK főprogram: melyik makró hív, termékek a projektfájlban');
}
{   // gyorsjárat az anyagba a lapka alakjával: a körlapka elméleti csúcsa a lapkán kívül van
  const { simulateStock } = await import('../src/cnc/stock.js'), { toolShape } = await import('../src/cnc/lathetool.js'), { interpret } = await import('../src/cnc/interp.js');
  const st = { R: 60, Ri: 20, z0: -60, z1: 0 }, ins = toolShape({ shape: 'R', size: 12, pose: 'bo' }).insert, run = (nc, shape) => simulateStock([{ side: 'L', trace: interpret('T0101\nG97S500M3\n' + nc + '\nM30', { ref: { x: 300, z: 100 } }).trace }], st, { shape });
  // zsebben, a fal mellett 1 mm-t emelve: a csúcs az érintetlen sarokban jár, a lapka nem
  const P = 'G0X70.Z5.\nG1Z-10.F0.2\nX90.\nG0Z-9.\nX70.\nZ5.'; assert.equal(run(P, () => ins).hits.length, 0, 'téves jelzés');
  assert.equal(run('G0X90.Z5.\nZ-10.', () => ins).hits.length, 1); assert.equal(run('G0X70.Z5.\nG1Z-10.F0.2\nG0X100.', () => ins).hits.length, 1);
  const g = toolShape({ shape: 'G', size: 3, re: .2, pose: 'ko' }).insert; assert.equal(run('G0X130.Z-20.\nX110.', () => g).hits.length, 1); assert.equal(run('G0X130.Z-20.\nX120.\nZ-40.', () => g).hits.length, 0);
  console.log('OK gyorsjárat a lapka alakjával');
}
{   // forgáspont a kész darab furataiból: kitalált furatok, A 180 mm-rel a Z0 alatt, az Y 0,4-del elállítva
  const { findPivotModel } = await import('../src/cnc/findpivot.js'), { interpretMill } = await import('../src/cnc/mill.js'), G = [-300, -200, -400], pv = [0.4, -180], R = Math.PI / 180;
  const zero = (y, z, a) => { const t = -a * R, dy = y - pv[0], dz = z - pv[1]; return [G[1] + pv[0] + dy * Math.cos(t) - dz * Math.sin(t), G[2] + pv[1] + dy * Math.sin(t) + dz * Math.cos(t)].map(v => v.toFixed(4)); };
  const H = [[85, -14, -30, 12], [110, -45, -90, 4]], Z = H.map(h => zero(...h)), P = [], T = [];   // y, z, A döntés, sugár
  H.forEach(([y, z, a, r], f) => { const d = [0, Math.sin(-a * R), Math.cos(a * R)], e = [0, d[2], -d[1]], N = 48, b = P.length; for (let k = 0; k < N; k++) { const g = 2 * Math.PI * k / N; for (const h of [0, -20]) P.push([r * Math.cos(g), y + d[1] * h + e[1] * r * Math.sin(g), z + d[2] * h + e[2] * r * Math.sin(g)]); } for (let k = 0; k < N; k++) { const g = 2 * Math.PI * (k + .5) / N, n = [-Math.cos(g), -e[1] * Math.sin(g), -e[2] * Math.sin(g)], q = (k + 1) % N; for (const v of [[2 * k, 2 * k + 1, 2 * q], [2 * q, 2 * k + 1, 2 * q + 1]]) T.push({ v: v.map(i => b + i), n, a: r, f }); } });
  const nc = `G90G10L2P1X${G[0]}.Y${G[1]}.Z${G[2]}.\nG10L2P2X${G[0]}.Y${Z[0][0]}Z${Z[0][1]}\nG10L2P3X${G[0]}.Y${Z[1][0]}Z${Z[1][1]}\nT1M6\nG90G55G0X0Y0A-30.C0\nG43Z5.H1\nG1Z-20.F200\nG0Z100.\nT2M6\nG56X0Y0A-90.\nG43Z5.H2\nG1Z-15.\nG0Z100.\nM30\n`, M = { S: [{ P, T, n: 2 }] };
  const r = interpretMill(nc, { kin: {}, tools: [] }), F = findPivotModel(r, null, M, e => ({ dia: e.tool === 'T1' ? 24 : 8, shape: 'flat' })); assert.equal(F.fits.length, 1); assert.equal(F.fits[0].aSign, -1); assert.ok(Math.abs(F.fits[0].y - .4) < .02 && Math.abs(F.fits[0].z + 180) < .05, JSON.stringify(F.fits));
  assert.equal(findPivotModel(r, null, M, () => ({ dia: 30, shape: 'flat' })).fits.length, 0);
  console.log('OK forgáspont a kész darab furataiból');
}
