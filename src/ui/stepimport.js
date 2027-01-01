// STEP fájl beforgatása: beolvasás háttérszálon, majd kattintással a forgástengely, a Z0 homlok és a C nulla, végül a metszet. Nyersdarabhoz és kész darabhoz (modell) is ez az ablak van.
import { appText, appBin } from './appfile.js';
import { solids, bounds, axes, section, orient, fullest, amount, cavities, nearZ, faceAxis, sameAxis, frame, faceZ, faceAngle, toSection, fromSection } from '../cnc/step3d.js';
import { makeModel } from '../cnc/model.js';
import { MeshView } from './meshview.js';
import { blankFromOutline, blankError, blankLoops, rnd } from '../cnc/blank.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const isStep = n => /\.(stp|step|p21)$/i.test(n || '');
const MAX = 120e6, fmt = v => String(rnd(v)).replace('.', ',');

function read(bytes, abort) {
  return new Promise((res, rej) => {
    (async () => {
      const [glue, work, wasm] = await Promise.all([appText('step-occt.js'), appText('step-worker.js'), appBin('step-occt.wasm')]); if (abort.on) return;
      const url = URL.createObjectURL(new Blob([glue, '\n;self.occtimportjs = occtimportjs;\n', work], { type: 'text/javascript' })), w = new Worker(url), end = () => { w.terminate(); URL.revokeObjectURL(url); };
      abort.stop = end; w.onmessage = e => { end(); if (e.data.err) rej(new Error(e.data.err)); else res(e.data.meshes); }; w.onerror = e => { end(); rej(new Error(e.message || 'hiba')); };
      const big = bytes.length > 12e6; w.postMessage({ bytes, wasm, opt: { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: big ? .05 : .02, angularDeflection: big ? .25 : .12 } }, [wasm.buffer]);
    })().catch(rej);
  });
}

// box: téglatestként is átvehető (maró); model: kész darab lesz belőle. Eredmény: { b } rajzolt alak, { box: [x, y, z] } befoglaló méret, { model }, vagy null
export async function importStep(app, { name, bytes }, { up = false, box = false, model = false } = {}) {
  if (bytes.length > MAX) throw new Error('Ez a STEP fájl túl nagy (120 MB fölött van).');
  if (!/ISO-10303-21/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 4096)))) throw new Error('Ez nem STEP fájl. STP vagy STEP kiterjesztésű, szöveges STEP kell.');
  const abort = { on: false, stop() {} }, base = String(name || '').replace(/\.[^.]*$/, ''), touch = matchMedia('(pointer: coarse)').matches; let result = null, live = true, done;
  const finished = new Promise(r => { done = r; }), STEP = ['Forgástengely', 'Homlok, Z0', 'C nulla', 'Metszet'];
  const dlg = app.dialog({
    title: model ? 'Kész darab beforgatása' : 'Nyersdarab STEP fájlból', buttons: [['Mégse', 'cancel'], ['Átvétel', 'ok', true]],
    body: `<div class="stp"><div class="stp-cv"><canvas class="stp-3d"></canvas><canvas class="stp-2d" hidden></canvas><p class="stp-wait" role="status">A fájl beolvasása… Összetett darabnál ez fél percig is eltarthat.</p></div>
      <div class="stp-r"><div class="stp-st" role="group" aria-label="Lépések">${STEP.map((n, i) => `<button type="button" data-st="${i}"><i>${i + 1}</i>${n}</button>`).join('')}</div><p class="stp-tip" aria-live="polite"></p>${box ? '<label class="row">Alak<select data-s="as"><option value="cut">Forgástest a metszetből</option><option value="box">Tégla a befoglaló méretből</option></select></label>' : ''}
        <div data-p="0"><label class="row"><span class="stp-ax">Forgástengely</span><select data-s="ax"></select></label><button type="button" data-a="flip" class="stp-flip">Átfordítás</button></div>
        <div data-p="1"><label class="row stp-z">Z nullpont<select data-s="face"><option value="face">Az első homlok</option><option value="pick">Kijelölt felület</option><option value="file">A fájl nullpontja</option></select></label></div>
        <div data-p="2"><label class="row">Elforgatás °<input type="text" inputmode="decimal" data-s="c" value="0"></label><div class="stp-c"><button type="button" data-c="-90">−90°</button><button type="button" data-c="90">+90°</button><button type="button" data-c="0">Alaphelyzet</button></div></div>
        <div data-p="3"><div class="stp-ang"><label class="row">Metszet szöge °<input type="text" inputmode="decimal" data-s="ang"></label><input type="range" min="0" max="360" step="1" data-s="rng" aria-label="Metszet szöge"></div><label class="row sw stp-cav">Belső üregek kihagyása<input type="checkbox" data-s="cav"></label></div>
        <div class="stp-nx"><button type="button" data-a="back">Vissza</button><button type="button" data-a="next">Tovább</button></div>
        <div class="stp-b"></div><p class="hint stp-i"></p><p class="be-err" role="alert"></p></div></div>`,
    onClose: v => { live = false; abort.on = true; abort.stop(); ro.disconnect(); mv.free(); done(v === 'ok' ? result : null); },
  });
  dlg.classList.add('wide', 'stpdlg'); const $ = q => dlg.querySelector(q), cv = $('.stp-2d'), okB = $('.dlg-foot button.primary'), s = k => $(`[data-s=${k}]`); okB.disabled = true; $('.stp-r').inert = true;
  let all = null, use = [], A = null, ax = null, loops = [], cavs = 0, W = 0, H = 0, V = null, hov = null, step = 0, note = '';
  let flip = false, zp = null, c = 0, rad = 0, sure = false, cf = -1;   // zp: a kijelölt felület Z-je a megfordítás előtt; rad: a metszet szöge a section() szerint; sure: a tengelyre már kattintott; cf: a C nullához kattintott lap
  const parts = () => all.filter((_, i) => use[i]), isBox = () => box && s('as').value === 'box', round = () => ax && ax.s > .995, mark = (...L) => { mv.mark = new Map(L.filter(q => q[0] >= 0)); mv.draw(); };
  // ---- térbeli nézet ----
  const mv = new MeshView($('.stp-3d'), { up, colors: () => app.theme.colors, active: () => step < 3 && !$('.stp-r').inert, next: () => go(step + 1), pick: h => h && pick(h),
    draw: (x, v) => {
      const k = app.theme.colors, B = v.box, R = Math.max(...B[1].slice(0, 2), -B[0][0], -B[0][1]), z0 = B[0][2], z1 = B[1][2], e = Math.max((z1 - z0) * .12, R * .25, 24 / v.k), mid = isBox() ? [(B[0][0] + B[1][0]) / 2, (B[0][1] + B[1][1]) / 2] : [0, 0], P = p => v.at([p[0] + mid[0], p[1] + mid[1], p[2]]), line = (p, q) => { x.beginPath(); x.moveTo(...P(p).slice(0, 2)); x.lineTo(...P(q).slice(0, 2)); x.stroke(); }, tag = (t, p, col) => { const q = P(p); x.font = '600 13px sans-serif'; const w = x.measureText(t).width, a = Math.max(4, Math.min(v.w - w - 12, q[0] + 8)), b = Math.max(18, Math.min(v.h - 8, q[1] - 8)); x.globalAlpha = .8; x.fillStyle = k.simBg1; x.fillRect(a - 4, b - 14, w + 8, 19); x.globalAlpha = 1; x.fillStyle = col; x.fillText(t, a, b); };
      x.lineWidth = 1.5; x.strokeStyle = k.axis; x.setLineDash([12, 4, 2, 4]); line([0, 0, z0 - e], [0, 0, z1 + e]); x.setLineDash([]);
      { const a = P([0, 0, z1 + e]), b = P([0, 0, z1]), l = Math.hypot(a[0] - b[0], a[1] - b[1]); if (l > 4) { const u = (a[0] - b[0]) / l, w = (a[1] - b[1]) / l; x.fillStyle = k.axis; x.beginPath(); x.moveTo(a[0] + u * 8, a[1] + w * 8); x.lineTo(a[0] - w * 5, a[1] + u * 5); x.lineTo(a[0] + w * 5, a[1] - u * 5); x.fill(); } }
      tag(step === 0 && !isBox() && v.w > 560 ? 'Z+, erről jön a szerszám' : 'Z+', [0, 0, z1 + e], k.axis); if (isBox()) return;
      if (step >= 1) { x.strokeStyle = k.zero; x.lineWidth = 2; x.beginPath(); for (let i = 0; i <= 72; i++) { const a = i * Math.PI / 36, q = P([R * 1.18 * Math.cos(a), R * 1.18 * Math.sin(a), 0]); if (i) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); } x.stroke(); tag('Z0', [0, R * 1.18, 0], k.zero); }
      if (step === 2) { x.strokeStyle = k.measure; x.lineWidth = 2; line([0, 0, 0], [R * 1.45, 0, 0]); line([R, 0, 0], [R, 0, Math.max(z0, -R * 2)]); tag('C0, X+', [R * 1.45, 0, 0], k.measure); }
    } });
  const zNow = () => (s('face').value === 'face' ? null : s('face').value === 'pick' && zp !== null ? (flip ? -zp : zp) : 0);   // a beforgatott, még el nem tolt Z
  const pose = () => { const o = { flip, c, z: zNow() }; if (o.z === null) { const Z = ax.d.map(v => (flip ? -v : v)); let m = -Infinity; for (const b of parts()) for (const p of b.P) m = Math.max(m, p[0] * Z[0] + p[1] * Z[1] + p[2] * Z[2]); o.z = m; } return o; };
  const pick = h => {
    const S = parts(), F = frame(ax, pose()); note = '';
    if (step === 0) { const a = faceAxis(S, A.mem, h.f); if (!a) note = 'Ennek a lapnak nincs forgástengelye. Hengeres vagy kúpos felületre kattints.'; else if (sameAxis(a, ax)) { if (sure) { turnOver(); note = 'Átfordítva. Ha mégsem ez az oldal kell, kattints rá újra.'; } else note = 'Ez már a Z tengelyen van. Ha újra rákattintasz, átfordul a darab.'; } else { setAx(a); note = 'A Z tengelyre került. Ha újra rákattintasz, átfordul a darab.'; } sure = sure || !!a; if (a) mark([h.f, 255]); }
    else if (step === 1) { zp = (flip ? -1 : 1) * faceZ(S, h.f, h.p, F); s('face').value = 'pick'; note = 'A Z0 ide került. Máshova is kattinthatsz.'; mark([h.f, 255]); }
    else { const g = faceAngle(S, A.mem, h.f, F); if (!g) note = 'Ennek nincs iránya a tengely körül. Furatra, zsebre vagy lapolásra kattints.'; else if (h.f === cf) { c += Math.PI / 2; note = 'Továbbfordítva 90 fokkal.'; } else { c += g.a; cf = h.f; note = `${{ flat: 'A lapolás', axial: 'A furat', radial: 'A furat', other: 'A felület' }[g.kind]} a C0 irányba került. Ha újra rákattintasz, 90 fokkal továbbfordul.`; } if (g) mark([h.f, 255]); }
    cut();
  };
  const turnOver = () => { flip = !flip; c = -c; }, deg = v => Math.round(((v * 180 / Math.PI) % 360 + 360) % 360 * 1000) / 1000 % 360;   // az átfordítás az X tengely körül: a C0 iránya megmarad
  const go = n => { if (isBox()) n = 0; n = Math.max(0, Math.min(3, n)); if (n === 2 && round()) n = n > step ? 3 : 1; step = n; note = ''; cf = -1; mark(); cut(); };
  // ---- a metszet rajza ----
  const draw = () => {
    if (!W || !H || cv.hidden) return; const c = app.theme.colors, x = cv.getContext('2d'), dpr = devicePixelRatio || 1; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = c.simBg1; x.fillRect(0, 0, W, H); if (!loops.length) return;
    const P = loops.flat(), R = Math.max(...P.map(p => p[0])), z0 = Math.min(...P.map(p => p[1])), z1 = Math.max(...P.map(p => p[1])), a = up ? 2 * R : z1 - z0, b = up ? z1 - z0 : 2 * R, k = Math.min((W - 50) / a, (H - 50) / b), zc = (z0 + z1) / 2, at = (r, z) => (up ? [W / 2 + r * k, H / 2 - (z - zc) * k] : [W / 2 + (z - zc) * k, H / 2 - r * k]);
    V = { k, zc }; for (const m of [-1, 1]) { x.beginPath(); for (const L of loops) { L.forEach((p, i) => { const q = at(m * p[0], p[1]); if (i) x.lineTo(...q); else x.moveTo(...q); }); x.closePath(); } x.globalAlpha = m < 0 ? .22 : .5; x.fillStyle = c.simStock; x.fill('evenodd'); x.globalAlpha = m < 0 ? .35 : 1; x.lineWidth = m < 0 ? 1 : 2; x.strokeStyle = c.simRaw || '#c08a5a'; x.stroke(); }
    x.globalAlpha = .8; x.lineWidth = 1; x.strokeStyle = c.axis; x.setLineDash([12, 4, 2, 4]); x.beginPath(); x.moveTo(...at(0, z0 - 12 / k)); x.lineTo(...at(0, z1 + 12 / k)); x.stroke(); x.setLineDash([]);
    if (z0 <= 1e-6 && z1 >= -1e-6) { const o = at(0, 0); x.globalAlpha = 1; x.strokeStyle = c.zero; x.beginPath(); x.arc(o[0], o[1], 6, 0, 7); x.moveTo(o[0] - 10, o[1]); x.lineTo(o[0] + 10, o[1]); x.moveTo(o[0], o[1] - 10); x.lineTo(o[0], o[1] + 10); x.stroke(); } x.globalAlpha = 1;
    if (hov) { const e = Math.max(R * .12, 14 / k); x.strokeStyle = x.fillStyle = c.measure; x.lineWidth = 1.5; x.setLineDash([5, 4]); x.beginPath(); x.moveTo(...at(-R - e, hov.z)); x.lineTo(...at(R + e, hov.z)); x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(...at(hov.r, hov.z), 5, 0, 7); x.fill(); }
  };
  // kattintás a metszeten: az a felület vagy sarok lesz a Z0
  const spot = e => { if (!V || !loops.length || $('.stp-r').inert) return null; const q = cv.getBoundingClientRect(), a = (e.clientX - q.left) * W / q.width - W / 2, b = H / 2 - (e.clientY - q.top) * H / q.height, r = (up ? a : b) / V.k, n = nearZ(loops, Math.abs(r), V.zc + (up ? b : a) / V.k, (e.pointerType === 'touch' ? 40 : 24) / V.k); return n && { r: r < 0 ? -n.r : n.r, z: n.z, d: n.d }; };
  cv.onpointermove = e => { if (e.pointerType === 'touch') return; hov = spot(e); cv.style.cursor = hov ? 'pointer' : 'default'; draw(); }; cv.onpointerleave = () => { hov = null; draw(); }; cv.oncontextmenu = e => e.preventDefault();
  cv.onclick = e => { const n = spot(e); if (!n) return; zp = (flip ? -1 : 1) * (n.z + pose().z); s('face').value = 'pick'; hov = null; cut(); };
  const TIP = [
    () => (isBox() ? 'Válaszd ki, melyik irány nézzen felfelé.' : `${ax.s > .2 ? 'A forgástengelyt felismertem. Ha másik kell, kattints' : 'Kattints'} egy hengeres felületre: a tengelye a Z tengelyre kerül. Ha ugyanarra a hengerre újra rákattintasz, a darab átfordul.`),
    () => 'Kattints arra a homlokra, ahol a Z0 legyen. Alapból az első homlok az.', () => 'Kattints egy furatra, zsebre vagy lapolásra: az kerül a C0 irányba. Újabb kattintás 90 fokkal továbbfordítja.',
    () => (round() ? 'Forgástest: ez a fél metszete. Itt is áttehető a Z0, kattints egy felületre vagy sarokra.' : 'Nem teljesen forgástest: esztergán a kiválasztott szögben vett metszete számít.')];
  const cut = () => {
    const S = parts(), err = $('.be-err'), info = $('.stp-i'), bx = isBox(); err.textContent = ''; result = null; okB.disabled = true; dlg.classList.toggle('isbox', bx); if (bx) step = 0; $('.stp-ax').textContent = bx ? 'Felfelé néző irány' : 'Forgástengely';
    $('.stp-3d').hidden = step === 3; cv.hidden = step !== 3; dlg.querySelectorAll('[data-p]').forEach(p => { p.hidden = +p.dataset.p !== step; }); dlg.querySelectorAll('[data-st]').forEach((b, i) => { b.setAttribute('aria-current', i === step ? 'step' : 'false'); b.hidden = bx || (i === 2 && round()); b.firstChild.textContent = i === 3 && round() ? 3 : i + 1; }); $('.stp-nx').hidden = bx; $('[data-a=back]').disabled = step === 0; $('[data-a=next]').hidden = step === 3; $('.stp-flip').hidden = bx;
    if (!S.length) { loops = []; err.textContent = 'Válassz ki legalább egy testet.'; info.textContent = ''; return draw(); }
    $('.stp-tip').textContent = note || TIP[step]() + (!bx && step < 3 ? touch ? ' Ha jó, jöhet a Tovább.' : ' Ha jó, jobb klikk vagy Tovább.' : ''); const p = pose(); mv.frame(frame(ax, bx ? {} : p)); s('c').value = fmt(deg(c)); { const d = Math.round(fromSection(rad, p) * 10) / 10 % 360; s('ang').value = fmt(d); s('rng').value = d; }
    if (bx) {
      const B = bounds(S), d = B.hi.map((v, i) => rnd(v - B.lo[i])), k = ax.k || (ax === A.X ? 'X' : ax === A.Y ? 'Y' : 'Z'), o = { X: [1, 2, 0], Y: [2, 0, 1], Z: [0, 1, 2] }[k].map(i => d[i]); result = { box: o, name: base };
      info.textContent = `Befoglaló méret: X ${fmt(o[0])} × Y ${fmt(o[1])} × Z ${fmt(o[2])} mm. A furatok és zsebek nem kerülnek bele.`; okB.disabled = false; return;
    }
    const q = section(S, ax, round() ? 0 : rad, model), cav = cavities(q.loops); cavs = cav.length; $('.stp-cav').hidden = !cavs; let L = orient(q.loops, flip, flip ? -p.z : p.z); if (cavs && s('cav').checked) { const D = cavities(L); L = L.filter(l => !D.includes(l)); }
    const open = q.open ? 'A test felülete nem zárt, ebből nem lehet darabot csinálni. Tömör testként (solid) mentsd ki a tervezőprogramból.' : 'Ezen a tengelyen a sík nem metszi a testet. Válassz másik tengelyt.'; let n = 0;
    if (model) { const m = L.length ? makeModel(L, { name: base, round: round(), ang: fromSection(rad, p) }) : null; loops = m ? m.loops : []; if (m) { result = { model: m }; okB.disabled = false; } else err.textContent = open; }
    else {
      const b = L.length ? blankFromOutline(L, base) : null; loops = b ? blankLoops(b) : [];
      if (!b || !b.loops.length) err.textContent = open; else { const e = blankError(b); n = b.loops.reduce((n, l) => n + l.length, 0); if (e) err.textContent = e + (S.length > 1 ? ' Lehet, hogy két test átfedi egymást: hagyj csak egyet bekapcsolva.' : ''); else { result = { b }; okB.disabled = false; } }
    }
    const P = loops.flat(); info.textContent = P.length ? `Ø${fmt(2 * Math.max(...P.map(p => p[0])))} × ${fmt(Math.max(...P.map(p => p[1])) - Math.min(...P.map(p => p[1])))} mm${n ? `, ${n} pont` : ''}. ${round() ? 'Forgástest.' : 'Nem teljesen forgástest.'}` : ''; draw();
  };
  // a legteltebb metszet szöge; ha egy kerek szög ugyanannyi anyagot ad, akkor az
  const best = () => { const S = parts(), a = fullest(S, ax) * Math.PI / 180, w = q => amount(section(S, ax, q).loops), m = w(a); for (const d of [0, 90, 180, 270, 45, 135, 225, 315]) if (w(d * Math.PI / 180) >= m * .9995) return d * Math.PI / 180; return a; };
  // új tengely: a legteltebb metszet szöge, üregek
  const setAx = a => { ax = a; zp = null; if (s('face').value === 'pick') s('face').value = 'face'; c = 0; cf = -1; flip = false; rad = round() ? 0 : best(); s('cav').checked = !round() && !model; mv.fitted = false; const k = ax === A.auto ? ax.k || 'auto' : ['X', 'Y', 'Z'].find(q => ax === A[q] || (ax.k === q && sameAxis(ax, A[q]))) || 'own'; let o = s('ax').querySelector('[value=own]'); if (k === 'own' && !o) { o = document.createElement('option'); o.value = 'own'; o.textContent = 'Kijelölt felületé'; s('ax').append(o); } s('ax').value = k; };
  const find = () => { const S = parts(); if (!S.length) return cut(); A = axes(S); const o = A.auto; mv.load(S); s('ax').innerHTML = (o && !o.k ? '<option value="auto">Felismert, ferde</option>' : '') + ['X', 'Y', 'Z'].map(k => `<option value="${k}">${k}${o && o.k === k ? ' (felismert)' : ''}</option>`).join(''); step = 0; sure = false; note = ''; setAx(o || A.Z); cut(); };
  s('ax').onchange = () => { const k = s('ax').value; if (k === 'own') return; setAx(k === 'auto' ? A.auto : A.auto && A.auto.k === k ? A.auto : A[k]); sure = false; note = ''; mark(); cut(); }; s('face').onchange = () => { note = ''; mark(); cut(); }; s('cav').onchange = cut; if (box) s('as').onchange = () => { mv.fitted = false; cut(); };
  $('[data-a=flip]').onclick = () => { turnOver(); note = ''; cut(); }; $('[data-a=next]').onclick = () => go(step + 1); $('[data-a=back]').onclick = () => go(step - 1); dlg.querySelectorAll('[data-st]').forEach(b => { b.onclick = () => go(+b.dataset.st); });
  const numOf = i => { const v = parseFloat(i.value.replace(',', '.')); return Number.isNaN(v) ? null : v; }; s('c').onchange = () => { const v = numOf(s('c')); if (v !== null) c = v * Math.PI / 180; note = ''; cut(); }; dlg.querySelectorAll('[data-c]').forEach(b => { b.onclick = () => { const v = +b.dataset.c; c = v ? c + v * Math.PI / 180 : 0; note = ''; if (!v) { cf = -1; mark(); } cut(); }; });
  s('rng').oninput = () => { rad = toSection(+s('rng').value, { flip, c }); cut(); }; s('ang').onchange = () => { const v = numOf(s('ang')); if (v !== null) rad = toSection(v, { flip, c }); cut(); };
  const ro = new ResizeObserver(() => { const q = $('.stp-cv'), d = devicePixelRatio || 1; W = q.clientWidth; H = q.clientHeight; if (!W || !H) return; cv.width = W * d; cv.height = H * d; mv.resize(W, H, d); draw(); }); ro.observe($('.stp-cv'));
  (async () => {
    try {
      const m = await read(bytes, abort); if (!live) return; all = solids(m); if (!all.length) throw new Error('üres'); use = all.map(() => true);
      if (all.length > 1) { $('.stp-b').innerHTML = `<h4>Testek</h4>${all.slice(0, 60).map((b, i) => `<label class="row sw">${esc(b.name)} <small>${b.hi.map((v, a) => fmt(v - b.lo[a])).join(' × ')}</small><input type="checkbox" data-b="${i}" checked></label>`).join('')}`; dlg.querySelectorAll('[data-b]').forEach(i => { i.onchange = () => { use[+i.dataset.b] = i.checked; find(); }; }); }
      $('.stp-r').inert = false; find(); if (box && !(A.auto && A.auto.s > .6)) { s('as').value = 'box'; cut(); } $('.stp-wait').hidden = true; if (!mv.ok) { step = 3; cut(); err3(); }
    } catch (e) { if (!live) return; console.warn('STEP', e); $('.stp-wait').hidden = true; $('.stp-r').inert = true; $('.be-err').textContent = e.message === 'üres' ? 'Nincs benne térbeli test, csak vonalak vagy felületek.' : 'Ezt a STEP fájlt nem tudom beolvasni, sérült vagy hiányos lehet.'; }
  })();
  const err3 = () => { $('.stp-i').textContent += ' Ezen a gépen a térbeli nézet nem érhető el, a tengelyt és az irányt a listákból állíthatod.'; };
  return finished;
}
