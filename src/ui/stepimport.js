// STEP fájl nyersdarabnak: beolvasás háttérszálon, forgástengely és metszet kiválasztása, a kontúr a rajzolóba kerül.
import { appText, appBin } from './appfile.js';
import { solids, bounds, axes, section, orient, fullest, cavities, nearZ } from '../cnc/step3d.js';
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

// box: téglatestként is átvehető (maró); eredmény: { b } rajzolt alak, { box: [x, y, z] } befoglaló méret, vagy null
export async function importStep(app, { name, bytes }, { up = false, box = false } = {}) {
  if (bytes.length > MAX) throw new Error('Ez a STEP fájl túl nagy (120 MB fölött van).');
  if (!/ISO-10303-21/.test(new TextDecoder('latin1').decode(bytes.subarray(0, 4096)))) throw new Error('Ez nem STEP fájl. STP vagy STEP kiterjesztésű, szöveges STEP kell.');
  const abort = { on: false, stop() {} }, base = String(name || '').replace(/\.[^.]*$/, ''); let result = null, live = true, done;
  const finished = new Promise(r => { done = r; });
  const dlg = app.dialog({
    title: 'Nyersdarab STEP fájlból', buttons: [['Mégse', 'cancel'], ['Átvétel', 'ok', true]],
    body: `<div class="stp"><div class="stp-cv"><canvas></canvas><p class="stp-wait" role="status">A fájl beolvasása… Összetett darabnál ez fél percig is eltarthat.</p></div>
      <div class="stp-r"><p class="stp-tip" hidden></p>${box ? '<label class="row">Alak<select data-s="as"><option value="cut">Forgástest a metszetből</option><option value="box">Tégla a befoglaló méretből</option></select></label>' : ''}
        <label class="row"><span class="stp-ax">Forgástengely</span><select data-s="ax"></select></label>
        <div class="stp-ang"><label class="row">Metszet szöge °<input type="text" inputmode="decimal" data-s="ang"></label><input type="range" min="0" max="360" step="1" data-s="rng" aria-label="Metszet szöge"></div>
        <label class="row sw">Megfordítás<input type="checkbox" data-s="flip"></label><label class="row stp-z">Z nullpont<select data-s="face"><option value="face">Homlok</option><option value="pick">Kijelölt pont</option><option value="file">A fájl nullpontja</option></select></label><label class="row sw stp-cav">Belső üregek kihagyása<input type="checkbox" data-s="cav"></label>
        <div class="stp-b"></div><p class="hint stp-i"></p><p class="be-err" role="alert"></p></div></div>`,
    onClose: v => { live = false; abort.on = true; abort.stop(); ro.disconnect(); done(v === 'ok' ? result : null); },
  });
  dlg.classList.add('wide', 'stpdlg'); const $ = q => dlg.querySelector(q), cv = $('canvas'), okB = $('.dlg-foot button.primary'), s = k => $(`[data-s=${k}]`); okB.disabled = true; $('.stp-r').inert = true;
  let all = null, use = [], A = null, ax = null, ang = 0, loops = [], cavs = 0, W = 0, H = 0, V = null, zp = null, hov = null;   // zp: a kijelölt pont Z-je a megfordítás előtt
  const parts = () => all.filter((_, i) => use[i]), isBox = () => box && s('as').value === 'box';
  const draw = () => {
    if (!W || !H) return; const c = app.theme.colors, x = cv.getContext('2d'), dpr = devicePixelRatio || 1; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.fillStyle = c.simBg1; x.fillRect(0, 0, W, H); if (!loops.length) return;
    const P = loops.flat(), R = Math.max(...P.map(p => p[0])), z0 = Math.min(...P.map(p => p[1])), z1 = Math.max(...P.map(p => p[1])), a = up ? 2 * R : z1 - z0, b = up ? z1 - z0 : 2 * R, k = Math.min((W - 50) / a, (H - 50) / b), zc = (z0 + z1) / 2, at = (r, z) => (up ? [W / 2 + r * k, H / 2 - (z - zc) * k] : [W / 2 + (z - zc) * k, H / 2 - r * k]);
    V = { k, zc }; for (const m of isBox() ? [] : [-1, 1]) { x.beginPath(); for (const L of loops) { L.forEach((p, i) => { const q = at(m * p[0], p[1]); if (i) x.lineTo(...q); else x.moveTo(...q); }); x.closePath(); } x.globalAlpha = m < 0 ? .22 : .5; x.fillStyle = c.simStock; x.fill('evenodd'); x.globalAlpha = m < 0 ? .35 : 1; x.lineWidth = m < 0 ? 1 : 2; x.strokeStyle = c.simRaw || '#c08a5a'; x.stroke(); }
    if (isBox()) { const p = at(-R, z1), q = at(R, z0); x.globalAlpha = .5; x.fillStyle = c.simStock; x.fillRect(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1])); }
    x.globalAlpha = .8; x.lineWidth = 1; x.strokeStyle = c.axis; if (!isBox()) { x.setLineDash([12, 4, 2, 4]); x.beginPath(); x.moveTo(...at(0, z0 - 12 / k)); x.lineTo(...at(0, z1 + 12 / k)); x.stroke(); x.setLineDash([]); }
    if (z0 <= 1e-6 && z1 >= -1e-6 && !isBox()) { const o = at(0, 0); x.globalAlpha = 1; x.strokeStyle = c.zero; x.beginPath(); x.arc(o[0], o[1], 6, 0, 7); x.moveTo(o[0] - 10, o[1]); x.lineTo(o[0] + 10, o[1]); x.moveTo(o[0], o[1] - 10); x.lineTo(o[0], o[1] + 10); x.stroke(); } x.globalAlpha = 1;
    if (hov && !isBox()) { const e = Math.max(R * .12, 14 / k); x.strokeStyle = x.fillStyle = c.measure; x.lineWidth = 1.5; x.setLineDash([5, 4]); x.beginPath(); x.moveTo(...at(-R - e, hov.z)); x.lineTo(...at(R + e, hov.z)); x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(...at(hov.r, hov.z), 5, 0, 7); x.fill(); }
  };
  // kattintás a rajzon: az a felület vagy sarok lesz a Z0
  const spot = e => { if (!V || isBox() || !loops.length || $('.stp-r').inert) return null; const q = cv.getBoundingClientRect(), a = (e.clientX - q.left) * W / q.width - W / 2, b = H / 2 - (e.clientY - q.top) * H / q.height, r = (up ? a : b) / V.k, n = nearZ(loops, Math.abs(r), V.zc + (up ? b : a) / V.k, (e.pointerType === 'touch' ? 40 : 24) / V.k); return n && { r: r < 0 ? -n.r : n.r, z: n.z, d: n.d }; };
  cv.onpointermove = e => { if (e.pointerType === 'touch') return; hov = spot(e); cv.style.cursor = hov ? 'pointer' : 'default'; draw(); }; cv.onpointerleave = () => { hov = null; draw(); };
  cv.onclick = e => { const n = spot(e); if (!n) return; zp = (s('flip').checked ? -1 : 1) * (n.z + base0); s('face').value = 'pick'; hov = null; cut(); };
  let base0 = 0;   // ennyivel van eltolva a kirajzolt kontúr a fájl nullpontjához képest
  const cut = () => {
    const S = parts(), err = $('.be-err'), info = $('.stp-i'); err.textContent = ''; result = null; okB.disabled = true; dlg.classList.toggle('isbox', isBox()); $('.stp-tip').hidden = isBox(); $('.stp-tip').textContent = s('face').value === 'pick' && zp !== null ? 'A Z0 a kijelölt ponton van, megfordítva is ott marad. Máshova is kattinthatsz.' : 'Kattints arra a felületre vagy sarokra, ahol a Z0 legyen.'; $('.stp-ax').textContent = isBox() ? 'Felfelé néző irány' : 'Forgástengely';
    if (!S.length) { loops = []; err.textContent = 'Válassz ki legalább egy testet.'; info.textContent = ''; return draw(); }
    if (isBox()) {
      const B = bounds(S), d = B.hi.map((v, i) => rnd(v - B.lo[i])), k = ax.k || (ax === A.X ? 'X' : ax === A.Y ? 'Y' : 'Z'), o = { X: [1, 2, 0], Y: [2, 0, 1], Z: [0, 1, 2] }[k].map(i => d[i]); result = { box: o, name: base }; loops = [[[o[0] / 2, -o[2], 1], [o[0] / 2, 0, 1], [0, 0, 1], [0, -o[2], 1]]];
      info.textContent = `Befoglaló méret: X ${fmt(o[0])} × Y ${fmt(o[1])} × Z ${fmt(o[2])} mm. A furatok és zsebek nem kerülnek bele.`; okB.disabled = false; return draw();
    }
    const c = section(S, ax, ax.s > .995 ? 0 : ang * Math.PI / 180), cav = cavities(c.loops); cavs = cav.length; $('.stp-cav').hidden = !cavs; const fl = s('flip').checked, fm = s('face').value; let L = orient(c.loops, fl, fm === 'face' ? true : fm === 'pick' && zp !== null ? zp : fm === 'pick'); { const q = orient(c.loops, fl, false).flat(); base0 = L.length ? q[0][1] - L.flat()[0][1] : 0; } if (cavs && s('cav').checked) { const D = cavities(L); L = L.filter(l => !D.includes(l)); }
    const b = L.length ? blankFromOutline(L, base) : null; loops = b ? blankLoops(b) : [];
    if (!b || !b.loops.length) err.textContent = c.open ? 'A test felülete nem zárt, ebből nem lehet darabot csinálni. Tömör testként (solid) mentsd ki a tervezőprogramból.' : 'Ezen a tengelyen a sík nem metszi a testet. Válassz másik tengelyt.';
    else { const e = blankError(b); if (e) err.textContent = e + (S.length > 1 ? ' Lehet, hogy két test átfedi egymást: hagyj csak egyet bekapcsolva.' : ''); else { result = { b }; okB.disabled = false; } }
    const P = loops.flat(); info.textContent = P.length ? `Ø${fmt(2 * Math.max(...P.map(p => p[0])))} × ${fmt(Math.max(...P.map(p => p[1])) - Math.min(...P.map(p => p[1])))} mm, ${b.loops.reduce((n, l) => n + l.length, 0)} pont. ` + (ax.s > .995 ? 'Forgástest.' : 'Nem teljesen forgástest: a kiválasztott szögben vett metszet lesz körbeforgatva.') : ''; draw();
  };
  // tengely választása után: a legteltebb metszet szöge, üregek
  const turn = () => { const k = s('ax').value; ax = k === 'auto' ? A.auto : A[k]; const r = ax.s > .995; $('.stp-ang').hidden = r; zp = null; if (s('face').value === 'pick') s('face').value = 'face'; ang = r ? 0 : Math.round(fullest(parts(), ax) * 10) / 10; s('ang').value = fmt(ang); s('rng').value = ang; s('cav').checked = !r; cut(); };
  const find = () => { const S = parts(); if (!S.length) return cut(); A = axes(S); const o = A.auto; s('ax').innerHTML = (o && !o.k ? '<option value="auto">Felismert, ferde</option>' : '') + ['X', 'Y', 'Z'].map(k => `<option value="${k}">${k}${o && o.k === k ? ' (felismert)' : ''}</option>`).join(''); s('ax').value = o ? o.k || 'auto' : 'Z'; turn(); };
  s('ax').onchange = turn; for (const k of ['flip', 'face', 'cav']) s(k).onchange = cut; if (box) s('as').onchange = cut;
  s('rng').oninput = () => { ang = +s('rng').value; s('ang').value = fmt(ang); cut(); }; s('ang').onchange = () => { const v = parseFloat(s('ang').value.replace(',', '.')); if (Number.isNaN(v)) return void (s('ang').value = fmt(ang)); ang = ((v % 360) + 360) % 360; s('rng').value = ang; cut(); };
  const ro = new ResizeObserver(() => { const q = cv.parentElement, d = devicePixelRatio || 1; W = q.clientWidth; H = q.clientHeight; cv.width = W * d; cv.height = H * d; draw(); }); ro.observe(cv.parentElement);
  (async () => {
    try {
      const m = await read(bytes, abort); if (!live) return; all = solids(m); if (!all.length) throw new Error('üres'); use = all.map(() => true);
      if (all.length > 1) { $('.stp-b').innerHTML = `<h4>Testek</h4>${all.slice(0, 60).map((b, i) => `<label class="row sw">${esc(b.name)} <small>${b.hi.map((v, a) => fmt(v - b.lo[a])).join(' × ')}</small><input type="checkbox" data-b="${i}" checked></label>`).join('')}`; dlg.querySelectorAll('[data-b]').forEach(i => { i.onchange = () => { use[+i.dataset.b] = i.checked; find(); }; }); }
      find(); if (box && !(A.auto && A.auto.s > .6)) { s('as').value = 'box'; cut(); } $('.stp-wait').hidden = true; $('.stp-r').inert = false;
    } catch (e) { if (!live) return; console.warn('STEP', e); $('.stp-wait').hidden = true; $('.be-err').textContent = e.message === 'üres' ? 'Nincs benne térbeli test, csak vonalak vagy felületek.' : 'Ezt a STEP fájlt nem tudom beolvasni, sérült vagy hiányos lehet.'; }
  })();
  return finished;
}
