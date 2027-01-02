// Nyersdarab alakja: rajzoló és ponttáblázat egy ablakban. Fekvő állásban Z jobbra, a sugár felfelé; állóban (függőleges eszterga) Z felfelé, a sugár jobbra.
import { drawDim } from './toolprofile.js';
import { PLAN0, planIn, planOut, isDrawn, blankLoops, offsetBlank, blankError, blankText, parseBlank, flipBlank, ringBlank, emptyBlank, shiftBlank, pointGap, setPointGap, rnd } from '../cnc/blank.js';
import { BlankImage } from './blankimg.js';
import { isPdf } from './pdfpick.js';
import { isStep, importStep } from './stepimport.js';
import { modelPaths, modelCorners } from '../cnc/model.js';
import { meshOf, edgesOf, slice, shapeOf } from '../cnc/feat3d.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const val = s => { const t = String(s).trim().replace(',', '.'); if (t === '') return 0; return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN; };
const STEPS = [0, 0.1, 0.5, 1, 5, 10];

const KINDS = { none: 'Nincs', rod: 'Rúd', tube: 'Cső', box: 'Tégla', cyl: 'Henger', xrod: 'Fekvő rúd', plan: 'Rajzolt felülnézet', drawn: 'Rajzolt alak' };
const FIELDS = { plan: [['z', 'Felső Z'], ['h', 'Magasság']], xrod: [['d', 'Átmérő'], ['di', 'Furat átmérő', '0 = tömör'], ['x0', 'X-től'], ['x1', 'X-ig'], ['cy', 'Tengely Y'], ['cz', 'Tengely Z']], rod: [['d', 'Átmérő'], ['l', 'Hossz'], ['z', 'Homlok Z']], tube: [['d', 'Külső átmérő'], ['di', 'Furat átmérő'], ['l', 'Hossz'], ['z', 'Homlok Z']], box: [['x0', 'X-től'], ['x1', 'X-ig'], ['y0', 'Y-tól'], ['y1', 'Y-ig'], ['z', 'Felső Z'], ['h', 'Magasság'], ['hd', 'Furat átmérő', '0 = nincs'], ['hx', 'Furat közepe X', 'a darab közepe'], ['hy', 'Furat közepe Y', 'a darab közepe']], cyl: [['d', 'Átmérő'], ['z', 'Felső Z'], ['h', 'Magasság'], ['cx', 'Közepe X'], ['cy', 'Közepe Y'], ['hd', 'Furat átmérő', '0 = nincs'], ['hx', 'Furat közepe X', 'a darab közepe'], ['hy', 'Furat közepe Y', 'a darab közepe']] };
// legkisebb, legnagyobb érték; a gravírozás több százezer pontja Math.max(...) paraméterként nem férne el, és az ablak megállna
const lo = (A, f, v = Infinity) => { for (const p of A) { const q = f(p); if (q < v) v = q; } return v; }, hi = (A, f, v = -Infinity) => { for (const p of A) { const q = f(p); if (q > v) v = q; } return v; };
export function openBlankEditor(app, side, step0 = null) {
  const def = app.blankDef(side), cur0 = def.b, mt = app.isMT(), mill = app.isMill() && !mt, kinds = mill ? ['none', 'box', 'cyl', 'xrod', 'plan', 'drawn'] : mt ? ['none', 'rod', 'tube'] : ['none', 'rod', 'tube', 'drawn'];
  const doc = app.docs[side], start = isDrawn(cur0) ? cur0 : cur0 && cur0.kind === 'plan' && mill ? planIn(cur0) : null, C = () => app.theme.colors;
  const S = { grp: cur0 && cur0.kind === 'plan' ? 'plan' : 'drawn', st: {}, b: shiftBlank(structuredClone(start || emptyBlank())), l: 0, i: -1, draw: !start, step: 1, kind: startKind(cur0, kinds), v: {}, tpl: null, dim: null, m: new Set(), multi: false, box: null, undo: [], redo: [], k: 4, ox: 0, oy: 0, cur: null, up: app.settings.view.blankUp?.[app.machine().id] ?? standing(app) };
  // két rajzolható fajta: 'drawn' a forgástest fél metszete, 'plan' a felülnézet (marón). Ugyanaz a rajzoló: felülnézetben a d az X (kétszer, messze eltolva, lásd blank.js), a z az Y
  S.upL = S.up; const dr = () => S.kind === 'drawn' || S.kind === 'plan', pl_ = () => S.grp === 'plan', isDr = k => k === 'drawn' || k === 'plan', empty = () => (pl_() ? { ...emptyBlank(), plan: 1 } : emptyBlank()), xv = d => (pl_() ? rnd(d / 2 - PLAN0) : d), dv = x => (pl_() ? rnd(2 * (x + PLAN0)) : rnd(x)), nX = () => (pl_() ? 'X' : 'Ø'), nZ = () => (pl_() ? 'Y' : 'Z');
  if (pl_()) { S.up = true; S.v.plan = { z: +cur0.z || 0, h: +cur0.h || 0 }; } else if (S.kind === 'plan') S.kind = 'none';
  const piv = [+(app.kinRel()?.pivotY) || 0, +(app.kinRel()?.pivotZ) || 0];   // a fekvő rúd tengelye alapból a gép A forgáspontja
  const path = pathOf(app), flat = path.flatMap(q => q.p), sides = [...new Set(path.map(q => q.s))];
  const rests = app.restList(doc);
  const dlg = app.dialog({
    title: 'Nyersdarab', buttons: [['Mégse', 'cancel'], ['Kész', 'ok', true]],
    body: `<div class="be"><div class="be-l"><div class="be-kind" role="radiogroup" aria-label="Nyersdarab fajtája">${kinds.map(k => `<button type="button" role="radio" data-k="${k}">${k === 'drawn' && mill ? 'Rajzolt forgástest' : KINDS[k]}</button>`).join('')}</div><div class="be-bar be-draw">
        <button type="button" data-a="draw">Új rajz</button><button type="button" data-a="ring" title="Egy hengerből indul, a pontjai átírhatók">Hengerből</button><button type="button" data-a="pts" aria-pressed="false" title="Minden kattintás új pontot tesz a meglévő kontúrba">Pontok hozzáadása</button><button type="button" data-a="tpl" title="A mostani alak halvány sablon lesz. Rajzold körbe, ami kell belőle; a sablon a végén nem marad meg.">Átrajzolás</button><button type="button" data-a="body" title="Különálló test ugyanebben a nyersdarabban. A meglévő alakon belül rajzolva üreg lesz.">Új test</button>
        <button type="button" data-a="undo" aria-label="Visszavonás" title="Visszavonás (Ctrl+Z)">↶</button><button type="button" data-a="redo" aria-label="Mégis" title="Mégis (Ctrl+Y)">↷</button><button type="button" data-a="fit">Illesztés</button><button type="button" data-a="sel" aria-pressed="false" title="Több pont kijelölése: kattintásra hozzávesz vagy elvesz, egérrel keretet is húzhatsz (K). Enélkül: Ctrl + kattintás, Shift + húzás.">Kijelölés</button><button type="button" data-a="dim" aria-pressed="false" title="Két pont távolságának beírása">Méretezés</button><button type="button" data-a="img" title="Fotó, rajz vagy PDF a háttérbe, amit körberajzolhatsz. Beilleszthető Ctrl+V-vel, vagy ide húzható.">Háttérkép</button><button type="button" data-a="eye" class="hidden"></button>
        <label class="be-grid">Rács <select data-a="step">${STEPS.map(v => `<option value="${v}" ${v === 1 ? 'selected' : ''}>${v ? v + ' mm' : 'szabad'}</option>`).join('')}</select></label><span class="be-pos"></span></div><div class="be-draw be-img" hidden></div>
      <div class="be-cv"><canvas></canvas><p class="be-hint"></p><button type="button" class="be-rot" data-a="rot" aria-label="Elforgatás 90 fokkal" title="Elforgatás 90°-kal (fekvő vagy függőleges eszterga)"><svg class="ic"><use href="#i-rotr"/></svg>90°</button><label class="be-mod" hidden title="A kész darab (modell) látszódjon a rajzon; az új pont ráugrik a sarkaira"><input type="checkbox"> Kész darab</label><p class="be-leg"></p><div class="be-bar be-tool" hidden></div><div class="be-bar be-many" hidden><b></b><label>Ø eltolás<input type="text" inputmode="decimal" enterkeyhint="done" data-n="d" title="Az átmérők változása"></label><label>Z eltolás<input type="text" inputmode="decimal" enterkeyhint="done" data-n="z"></label><label>Sarok<select data-n="t" aria-label="Sarok fajtája"><option value="r">R</option><option value="c">C</option></select><input type="text" inputmode="decimal" enterkeyhint="done" data-n="s" aria-label="Sarok mérete"></label><button type="button" data-a="del">Törlés</button><button type="button" data-a="none" title="A kijelölés megszüntetése (Esc)" aria-label="A kijelölés megszüntetése">✕</button></div></div>
      <div class="be-bar be-draw be-dim" hidden><label>Hossz<input type="text" inputmode="decimal" enterkeyhint="done" data-m="z"></label><label>Sugárban<input type="text" inputmode="decimal" enterkeyhint="done" data-m="r"></label><button type="button" data-a="swap" title="Az A pont mozduljon, ne a B">Másik mozogjon</button></div>
      <div class="be-bar be-draw be-one"><b></b><span class="be-of"><label>Ø<input type="text" inputmode="decimal" enterkeyhint="done" data-f="d"></label><label>Z<input type="text" inputmode="decimal" enterkeyhint="done" data-f="z"></label><select data-f="t" aria-label="Sarok fajtája"><option value="r">R</option><option value="c">C</option></select><input type="text" inputmode="decimal" enterkeyhint="done" data-f="s" placeholder="éles" aria-label="Sarok mérete"></span></div></div>
      <div class="be-r"><div class="be-form"><div class="fields"></div><div class="be-bar fields2"><button type="button" data-a="auto" title="A program előtoló mozgásaiból">Méret a pályából</button><button type="button" data-a="stp" class="be-stp" title="STEP (.stp, .step) test befoglaló méretéből">Méret STEP fájlból</button></div><label class="row be-defl">Ez legyen a gép alapértelmezettje is<input type="checkbox" data-a2="def"></label><p class="hint be-src"></p></div><div class="be-draw"><div class="be-tabs" role="tablist"><button type="button" role="tab" data-p="pts" aria-selected="false">Pontok táblázata</button><button type="button" role="tab" data-p="etc" aria-selected="false">Fájl, eltolás, offset</button></div><div class="be-etc"><div class="be-bar"><button type="button" data-a="open" title="Mentett .alak fájl">Megnyitás</button><button type="button" data-a="stp" title="STEP (.stp, .step) test metszete">STEP fájlból</button><button type="button" data-a="save">Mentés</button><button type="button" data-a="flip" title="A darab átfordítása a második felfogáshoz">Megfordítás</button></div>
        ${rests.length ? `<label class="row">Átvétel előző megmunkálásból<select data-a2="rest"><option value="">Válassz programot</option>${rests.map((q, i) => `<option value="${i}">${esc(q.name)}</option>`).join('')}</select></label>` : ''}
        </div><div class="be-pts"><div class="be-loops"></div><div class="be-tab"></div>
        <div class="be-bar"><button type="button" data-a="add">Új pont</button><button type="button" data-a="del">Pont törlése</button><button type="button" data-a="delb" class="hidden">Test törlése</button><button type="button" data-a="zero" title="Az egész alak eltolása úgy, hogy a kijelölt pont a Z0-ra kerüljön">Pont a Z0-ra</button></div></div>
        <div class="be-etc">        <label class="row">Az egész alak vastagítása (mm)<input type="text" inputmode="decimal" data-g="off"></label>
        <label class="row">Eltolás Z-ben (mm)<input type="text" inputmode="decimal" data-g="dz"></label>
        <div class="be-bar be-ofs"><label>Offset <input type="text" inputmode="decimal" data-o="d" aria-label="Offset (mm)"> mm</label><select data-o="w" aria-label="Mire vonatkozzon"><option value="all">az egész alak</option><option value="sec">a kijelölt ponttól</option></select><label class="be-to hidden"><input type="text" inputmode="numeric" data-o="to" aria-label="Eddig a pontig"> pontig</label><button type="button" class="pe-pm" data-a="ofs-1" title="Kisebb" aria-label="Kisebb">−</button><button type="button" class="pe-pm" data-a="ofs1" title="Nagyobb" aria-label="Nagyobb">+</button></div>
        <p class="hint">Vékonyításhoz írj mínusz számot. A „?” azt jelöli, amit nem tudtál pontosan megmérni.</p></div><p class="be-err" role="alert"></p></div></div></div>`,
    onClose: v => { ro.disconnect(); document.removeEventListener('paste', paste); if (v === 'ok') apply(); },
  });
  dlg.classList.add('wide', 'bedlg');
  const $ = q => dlg.querySelector(q), cv = $('canvas'), ctx = cv.getContext('2d'), tab = $('.be-tab'), okB = [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === 'ok');
  // egyszerű fajták mezői; az üres mező alapértéke 0 (a furat közepénél: a darab közepe)
  const SRC = { prog: '', gep: 'Most a gép alapértelmezett nyersdarabja érvényes. Ha itt mást adsz meg, az csak erre a programra szól.', cmt: 'A program elején lévő megjegyzésből. Ha itt mást adsz meg, az lesz az érvényes.' };
  $('.be-src').textContent = SRC[def.src] || '';
  if (cur0 && cur0.kind && cur0.kind !== 'none' && !dr()) S.v[S.kind] = conv(cur0, S.kind);
  const fieldErr = () => { if (!FIELDS[S.kind]) return 'nincs'; const v = S.v[S.kind] || {}, n = k => +v[k] || 0; if (S.kind === 'plan') return n('h') > 0 ? null : 'Add meg a magasságot.'; if (S.kind === 'rod' || S.kind === 'tube') { if (!(n('d') > 0 && n('l') > 0)) return 'Adj meg átmérőt és hosszt.'; if (S.kind === 'tube' && !(n('di') > 0 && n('di') < n('d'))) return 'A furat átmérője 0 és a külső átmérő közé essen.'; } if (S.kind === 'xrod') return !(n('d') > 0) ? 'Adj meg átmérőt.' : n('x0') === n('x1') ? 'Az X-től és az X-ig nem lehet azonos.' : n('di') < 0 || n('di') >= n('d') ? 'A furat legyen kisebb a külső átmérőnél.' : null; if (S.kind === 'box' && !(n('x1') !== n('x0') && n('y1') !== n('y0') && n('h') > 0)) return 'Adj meg X és Y méretet és magasságot.'; if (S.kind === 'cyl' && !(n('d') > 0 && n('h') > 0)) return 'Adj meg átmérőt és magasságot.'; return null; };
  const auto = () => {
    const A = flat, up = v => rnd(Math.ceil(v - 1e-6)), dn = v => rnd(Math.floor(v + 1e-6)), k = S.kind, v = { ...(S.v[k] || {}) }, R = A.length ? hi(A, p => p[0]) : 30, z0 = A.length ? lo(A, p => p[1]) : -50, top = +v.z || 0;
    if (k === 'plan') { v.z = top; v.h = Math.max(5, up(top - z0)); }
    else if (k === 'rod' || k === 'tube') { v.d = up(2 * R); v.z = top; v.l = Math.max(1, up(top - z0)); if (k === 'tube' && !(v.di > 0 && v.di < v.d)) v.di = dn(v.d / 2); }
    else if (k === 'xrod') { const P = path.flatMap(q => q.xy || []), cy = +(v.cy ?? piv[0]), cz = +(v.cz ?? piv[1]), m = P.length ? hi(P, p => Math.hypot(p[1] - cy, p[2] - cz)) : 25; Object.assign(v, { d: up(2 * m), x0: P.length ? dn(lo(P, p => p[0])) - 5 : 0, x1: P.length ? up(hi(P, p => p[0])) + 5 : 100 }); }
    else { const P = path.flatMap(q => q.xy || []), x0 = P.length ? dn(lo(P, p => p[0])) : 0, x1 = P.length ? up(hi(P, p => p[0])) : 100, y0 = P.length ? dn(lo(P, p => p[1])) : 0, y1 = P.length ? up(hi(P, p => p[1])) : 60; v.z = top; v.h = Math.max(5, up(top - z0) + (k === 'box' ? 5 : 0)); if (k === 'box') Object.assign(v, { x0, x1, y0, y1 }); else { v.cx = rnd((x0 + x1) / 2); v.cy = rnd((y0 + y1) / 2); if (Math.abs(v.cx) < 2 && Math.abs(v.cy) < 2) v.cx = v.cy = 0; v.d = up(2 * hi(P, p => Math.hypot(p[0] - v.cx, p[1] - v.cy), 0)) || 80; } }
    S.v[k] = v;
  };
  const form = () => {
    const F = FIELDS[S.kind], v = S.v[S.kind] || {}; $('.fields').innerHTML = F ? F.map(([k, n, ph]) => `<label class="row">${n}<input type="text" inputmode="decimal" enterkeyhint="next" data-v="${k}" value="${v[k] ?? ''}" placeholder="${S.kind === 'xrod' && k === 'cy' ? piv[0] : S.kind === 'xrod' && k === 'cz' ? piv[1] : ph || '0'}"></label>`).join('') : ''; $('.fields2').classList.toggle('hidden', !F || !flat.length);
    $('.fields').querySelectorAll('input').forEach(i => { i.oninput = () => { const t = i.value.trim(), q = val(t); i.classList.toggle('bad', Number.isNaN(q)); if (Number.isNaN(q)) return; changed = true; const o = S.v[S.kind] ||= {}; if (t === '') delete o[i.dataset.v]; else o[i.dataset.v] = rnd(q); info(); draw(); }; i.onfocus = () => i.select(); });
  };
  // a feliratok a fajta szerint: forgástestnél Ø és Z, felülnézetben X és Y
  const relabel = () => {
    const p = S.kind === 'plan', T = (q, a, b) => { const e = $(q); if (e) { const n = [...e.childNodes].find(x => x.nodeType === 3 && x.data.trim()); if (n) n.data = p ? b : a; } };
    T('.be-many label:nth-of-type(1)', 'Ø eltolás', 'X eltolás'); T('.be-many label:nth-of-type(2)', 'Z eltolás', 'Y eltolás'); T('.be-dim label:nth-of-type(1)', 'Hossz', 'Y irányban'); T('.be-dim label:nth-of-type(2)', 'Sugárban', 'X irányban'); T('.be-one label:nth-of-type(1)', 'Ø', 'X'); T('.be-one label:nth-of-type(2)', 'Z', 'Y'); T('.be-etc label:has([data-g=dz])', 'Eltolás Z-ben (mm)', 'Eltolás Y-ban (mm)'); T('[data-a=flip]', 'Megfordítás', 'Tükrözés'); T('[data-a=zero]', 'Pont a Z0-ra', 'Pont az X0 Y0-ra'); T('[data-a=body]', 'Új test', 'Új kontúr'); T('[data-a=delb]', 'Test törlése', 'Kontúr törlése');
    $('[data-a=flip]').title = p ? 'Az alak tükrözése X irányban' : 'A darab átfordítása a második felfogáshoz'; $('[data-a=zero]').title = p ? 'Az egész alak eltolása úgy, hogy a kijelölt pont a nullpontra kerüljön' : 'Az egész alak eltolása úgy, hogy a kijelölt pont a Z0-ra kerüljön'; $('[data-a=body]').title = p ? 'A meglévő kontúron belül rajzolva lyuk lesz, mellette külön darab.' : 'Különálló test ugyanebben a nyersdarabban. A meglévő alakon belül rajzolva üreg lesz.';
    dlg.querySelectorAll('.be-draw [data-a=ring], .be-draw [data-a=stp], .be-etc label:has([data-a2=rest])').forEach(e => e.classList.toggle('hidden', p));
  };
  const setKind = (k, first) => {
    if (dr() && S.draw && L().length) return $('.be-err').textContent = 'Előbb zárd be a megkezdett rajzot, vagy vond vissza.';
    const was = S.kind, wasV = S.v[was];
    if (isDr(k) && (k === 'plan') !== pl_()) { const { b, l, i, draw, tpl, undo, redo } = S; S.st[S.grp] = { b, l, i, draw, tpl, undo, redo }; S.grp = k; Object.assign(S, S.st[k] || { b: empty(), l: 0, i: -1, draw: true, tpl: null, undo: [], redo: [] }); S.m.clear(); S.add = S.multi = false; S.cur = null; S.up = pl_() ? true : S.upL; }
    if (!first) { changed = true; if (FIELDS[k] && !S.v[k]) { const o = S.v[S.kind]; S.kind = k; if (o && (k === 'rod' || k === 'tube') && o.l) { S.v[k] = { d: o.d, l: o.l, z: o.z, di: o.di }; if (k === 'tube' && !(o.di > 0)) S.v[k].di = rnd(Math.floor(o.d / 2)); } else auto(); } }
    // a megadott rúdból, csőből vagy hengerből induljon a rajz, ne üres lapról
    if (!first && k === 'drawn' && !S.b.loops.some(l => l.length)) { const o = conv2(S.kind, S.v[S.kind]); if (o && !fieldErr()) { S.b = ringBlank(o.d, o.di, rnd(o.z - o.l), o.z, S.b.name); S.l = 0; S.i = -1; S.draw = false; } }
    // téglából vagy hengerből induljon a felülnézet is
    if (!first && k === 'plan' && !S.b.loops.some(l => l.length) && wasV) { const n = q => +wasV[q] || 0, P = was === 'box' && n('x1') !== n('x0') && n('y1') !== n('y0') ? [[n('x0'), n('y0')], [n('x1'), n('y0')], [n('x1'), n('y1')], [n('x0'), n('y1')]] : was === 'cyl' && n('d') > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(q => [n('cx') + q[0] * n('d') / 2, n('cy') + q[1] * n('d') / 2]) : null; if (P) { S.b = { ...empty(), loops: [P.map(q => ({ d: dv(q[0]), z: rnd(q[1]), ...(was === 'cyl' ? { r: rnd(n('d') / 2) } : {}) }))] }; S.l = 0; S.i = -1; S.draw = false; S.v.plan = { z: n('z'), h: n('h') || (S.v.plan || {}).h }; } }
    if (!isDr(k) && pic.on) pic.mode(false); S.dim = null; S.kind = k; dlg.dataset.kind = isDr(k) ? 'drawn' : k; dlg.classList.toggle('plan', k === 'plan'); relabel(); dlg.querySelectorAll('[data-k]').forEach(b => { b.classList.toggle('on', b.dataset.k === k); b.setAttribute('aria-checked', String(b.dataset.k === k)); });
    $('.be-rot').classList.toggle('hidden', top() || pl_() && isDr(k)); $('.be-defl').classList.toggle('hidden', isDr(k)); form(); table(); info(); if (!first) fit();
  };
  // a kész darab (modell) a rajz alatt: esztergán a metszete, marón a test élei; az új pont a sarkaira ugrik
  const mdl = !mt && app.modelOf && app.modelOf(side), mesh = mdl && mdl.mill ? meshOf(mdl) : null, mdOn = () => !!(mdl && (mesh || mdl.loops)) && app.settings.view.blankModel !== false; let mdC = {};
  const mdLines = () => { const k = mesh ? pl_() ? 'p' : 'r' : 'l'; return mdC[k] ||= k === 'r' ? [mdHull()] : mesh ? edgesOf(mesh).map(e => [e.a, e.b].map(q => [q[0] + PLAN0, q[1]])) : mdl.loops.map(P => [...P, P[0]]); };
  // marón forgástesthez: magasságonként a tengelytől legtávolabbi pont, ezt kell a nyersdarabnak körbefognia
  const mdHull = () => {
    const E = edgesOf(mesh), lo = mdl.box[0][2], hi = mdl.box[1][2]; let Z = [...new Set(E.flatMap(e => [rnd(e.a[2]), rnd(e.b[2])]))]; if (Z.length > 80) Z = []; Z = [lo, ...Z.filter(z => z > lo + .05 && z < hi - .05), hi].sort((a, b) => a - b); const P = [[0, lo]], R = z => Math.max(0, ...slice(mesh, z).flat().map(q => Math.hypot(q[0], q[1])));
    for (let i = 0; i + 1 < Z.length; i++) { const a = Z[i], b = Z[i + 1]; if (b - a < .03) continue; const n = Math.min(12, Math.max(1, Math.ceil((b - a) / 2))); for (let j = 0; j <= n; j++) P.push([rnd(R(j === 0 ? a + .01 : j === n ? b - .01 : a + (b - a) * j / n)), rnd(a + (b - a) * j / n)]); } P.push([0, hi]);
    const out = []; for (const p of P) { const n = out.length, a = out[n - 1], b = out[n - 2]; if (a && Math.hypot(a[0] - p[0], a[1] - p[1]) < .03) continue; if (b && Math.abs((a[0] - b[0]) * (p[1] - b[1]) - (a[1] - b[1]) * (p[0] - b[0])) < .03 * Math.hypot(p[0] - b[0], p[1] - b[1])) out.pop(); out.push(p); } return [...out, out[0]];
  };
  const mdPts = () => {
    const k = mesh ? pl_() ? 'P' : 'R' : 'L'; if (mdC[k]) return mdC[k]; let P;
    if (k === 'R') P = mdLines()[0].slice(1).map(p => ({ d: rnd(2 * p[0]), z: rnd(p[1]) }));
    else if (!mesh) P = modelPaths(mdl).flatMap(modelCorners);
    else { const [lo, hi] = mdl.box, h = hi[2] - lo[2]; P = [.02, .25, .5, .75, .98].flatMap(t => slice(mesh, lo[2] + h * t).map(l => shapeOf(l)).filter(s => s && s.k === 'path').flatMap(s => modelCorners({ p: s.p.map(q => [q[1], q[0] + PLAN0, q[2] ? -q[2] : 0]) }))); }
    const H = new Set(); return mdC[k] = P.filter(q => { const t = [q.d, q.z, q.r].join(); return !H.has(t) && H.add(t); });
  };
  const mdDraw = c => { ctx.save(); ctx.lineJoin = 'round'; ctx.strokeStyle = ctx.fillStyle = c.simModel || '#7fb7ff'; ctx.beginPath(); for (const P of mdLines()) P.forEach((p, i) => { const q = px(2 * p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); if (!mesh || !pl_()) { ctx.globalAlpha = .16; ctx.fill('evenodd'); } ctx.globalAlpha = .9; ctx.lineWidth = 1.6; ctx.stroke(); ctx.restore(); };
  const top = () => mill && !dr();   // marós tégla és henger: felülnézet
  // a rajzolandó alak: egyszerű fajtánál a méretekből
  const shape = () => { if (dr()) return S.b; const v = S.v[S.kind]; return (S.kind === 'rod' || S.kind === 'tube') && !fieldErr() ? ringBlank(+v.d, S.kind === 'tube' ? +v.di : 0, (+v.z || 0) - v.l, +v.z || 0) : { loops: [], off: 0, dz: 0 }; };
  const apply = () => {
    if (S.kind === 'plan') { if (changed && S.b.loops.some(l => l.length > 2)) app.setBlank(side, planOut(S.b, S.v.plan.z, S.v.plan.h)); return; }
    if (dr()) { if (changed && S.b.loops.some(l => l.length > 2)) { S.b.loops = S.b.loops.filter(l => l.length > 2); delete S.b.sh; app.setBlank(side, S.b); } return; }
    const b = S.kind === 'none' ? { kind: 'none' } : { ...S.v[S.kind], kind: S.kind }; if ($('[data-a2=def]').checked) { app.setMachineBlank(b); return app.setBlank(side, null); }
    if (!changed) return; app.setBlank(side, null); if (S.kind !== 'none' || app.blankDef(side).b) app.setBlank(side, b);
  };
  // gépen teljes képernyőre is tehető; a legutóbbi állást megjegyzi
  dlg.tabIndex = -1; const off = t => { t.blur(); dlg.focus({ preventScroll: true }); };
  { const h = dlg.querySelector('.dlg-head'), b = document.createElement('button'), v = app.settings.view; b.type = 'button'; b.className = 'be-full'; h.append(b); const set = on => { dlg.classList.toggle('full', on); b.innerHTML = `<svg class="ic"><use href="#i-full"/></svg>${on ? 'Kisebb ablak' : 'Teljes képernyő'}`; b.setAttribute('aria-pressed', String(on)); };
    b.title = 'Az ablak kitölti a képernyőt, és vissza (F)'; b.onclick = () => { v.blankFull = !v.blankFull; refit = true; set(v.blankFull); app.saveSettings(); }; b.addEventListener('pointerdown', e => e.stopPropagation()); set(!!v.blankFull); dlg.addEventListener('keydown', e => { if (/^f$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.matches('input, select') && !matchMedia('(max-width: 760px)').matches) { e.preventDefault(); e.stopPropagation(); b.click(); } }); }
  let changed = false, W = 0, H = 0, refit = false;
  const pic = new BlankImage({ app, doc, dlg, bar: $('.be-img'), S, size: () => [W, H], draw: () => draw(), fit: () => fit(), colors: C, err: t => { $('.be-err').textContent = t; if (t) app.status(t); }, wake: () => { if (!dr()) setKind(mill ? 'plan' : 'drawn'); }, changed: () => { info(); draw(); }, get spot() { return pl_() ? { hint: 'Kattints egy ismert pontra, például egy sarokra vagy furatközépre.', html: '<label>X <input type="text" inputmode="decimal" data-t="a" value="0"></label><label>Y <input type="text" inputmode="decimal" data-t="b" value="0"></label>', at: (a, b) => [b, a + PLAN0] } : undefined; } });
  // kép vágólapról vagy behúzva
  const imgOf = l => [...l || []].find(f => /^image\//.test(f.type) || isPdf(f)), paste = e => { const f = imgOf(e.clipboardData && e.clipboardData.files); if (f && kinds.includes('drawn')) { e.preventDefault(); pic.open(f); } };
  document.addEventListener('paste', paste); dlg.addEventListener('dragover', e => { e.preventDefault(); e.stopPropagation(); }); dlg.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); const m = [...e.dataTransfer.files].find(q => isStep(q.name)), f = imgOf(e.dataTransfer.files); if (m) step3(m); else if (f && kinds.includes('drawn')) pic.open(f); });
  // STEP fájl: a metszet rajzolt alak lesz, marón téglának is jó
  const step3 = async f => {
    if (!kinds.includes('drawn')) return $('.be-src').textContent = 'STEP fájlt ennél a gépnél még nem lehet nyersdarabnak használni.'; let r; $('.be-err').textContent = '';
    try { r = await importStep(app, { name: f.name, bytes: f instanceof Blob ? new Uint8Array(await f.arrayBuffer()) : f.bytes }, { up: S.up || mill, box: mill }); } catch (e) { $('.be-err').textContent = e.message; $('.be-src').textContent = e.message; app.status(e.message); return; } if (!r || !dlg.isConnected) return;
    if (r.box) { S.kind = 'box'; if (!S.v.box) auto(); const v = S.v.box, cx = ((+v.x0 || 0) + (+v.x1 || 0)) / 2, cy = ((+v.y0 || 0) + (+v.y1 || 0)) / 2, [a, b, h] = r.box; Object.assign(v, { x0: rnd(cx - a / 2), x1: rnd(cx + a / 2), y0: rnd(cy - b / 2), y1: rnd(cy + b / 2), h }); setKind('box'); return $('.be-src').textContent = 'A méret a STEP fájlból van, a helye a pálya közepére került. Ha a nullpont máshol van, írd át az X és Y értékeket.'; }
    if (dr() && S.draw && L().length) { S.undo.push(JSON.stringify([S.b, S.l, S.i, S.draw, S.tpl])); S.b.loops = []; } S.draw = false; if (S.kind !== 'drawn') setKind('drawn'); keep(); S.b = r.b; S.l = 0; S.i = -1; S.draw = false; if (pic.on) pic.mode(false); table(); info(); fit(); $('.be-hint').textContent = 'Átvéve a STEP fájlból. A pontok és a sarkok átírhatók, a ráhagyást az „Egész alak vastagítása” mezővel adhatod hozzá.';
  };
  const pickStep = () => { const i = document.createElement('input'); i.type = 'file'; if (!matchMedia('(pointer: coarse)').matches) i.accept = '.stp,.step,.p21'; i.onchange = () => i.files[0] && step3(i.files[0]); i.click(); };   // telefonon szűrő nélkül: a rendszer nem ismeri ezt a fájltípust
  // elvetés előtt kérdez, ha volt változás
  const guard = async e => { if (!changed) return; e.preventDefault(); if (await app.confirm('Nyersdarab', 'Elveted a módosításokat?')) { changed = false; dlg.close('cancel'); } };
  dlg.addEventListener('cancel', guard); [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === 'cancel').addEventListener('click', guard);

  const L = () => S.b.loops[S.l] || (S.b.loops[S.l] = []);
  const keep = () => { S.undo.push(JSON.stringify([S.b, S.l, S.i, S.draw, S.tpl])); if (S.undo.length > 200) S.undo.shift(); S.redo = []; changed = true; };
  // több kijelölt pont: hurok és sorszám egy számban
  const key = (l, i) => l * 1e5 + i, sel = () => [...S.m].map(k => [Math.floor(k / 1e5), k % 1e5]).filter(([l, i]) => S.b.loops[l] && S.b.loops[l][i]), count = () => S.b.loops.map(l => l.length).join();
  const step = (from, to) => { if (!from.length) return; const was = count(); to.push(JSON.stringify([S.b, S.l, S.i, S.draw, S.tpl])); [S.b, S.l, S.i, S.draw, S.tpl] = JSON.parse(from.pop()); if (count() !== was) S.m.clear(); changed = true; all(); };
  const px = (d, z) => (S.up ? [S.ox + d / 2 * S.k, S.oy - z * S.k] : [S.ox + z * S.k, S.oy - d / 2 * S.k]), back = (x, y) => (S.up ? { d: 2 * (x - S.ox) / S.k, z: (S.oy - y) / S.k } : { d: 2 * (S.oy - y) / S.k, z: (x - S.ox) / S.k });
  // felülnézethez: a fekvő rúd téglalapnak látszik
  const plan = () => { const v = S.v[S.kind] || {}; return S.kind === 'xrod' ? { ...v, y0: +(v.cy ?? piv[0]) - v.d / 2, y1: +(v.cy ?? piv[0]) + v.d / 2, hd: 0 } : v; };
  const fit = () => {
    const h = H - ($('.be-mod').hidden ? 0 : 24);   // alul a kapcsoló ne takarja a darabot
    if (top()) {
      const v = plan(), B = S.kind === 'box' || S.kind === 'xrod' ? [[+v.x0 || 0, +v.y0 || 0], [+v.x1 || 0, +v.y1 || 0]] : S.kind === 'none' ? path.flatMap(q => q.xy || []) : [[(+v.cx || 0) - v.d / 2, (+v.cy || 0) - v.d / 2], [(+v.cx || 0) + v.d / 2, (+v.cy || 0) + v.d / 2]], P = [...B.filter(q => q.every(Number.isFinite)), [0, 0], ...(mdOn() ? [mdl.box[0], mdl.box[1]] : [])]; if (P.length < 3) P.push([100, 60]);
      const x0 = lo(P, p => p[0]), x1 = hi(P, p => p[0], x0 + 5), y0 = lo(P, p => p[1]), y1 = hi(P, p => p[1], y0 + 5); S.k = Math.max(0.02, Math.min(200, (W - 90) / (x1 - x0), (h - 80) / (y1 - y0))); S.ox = W / 2 - (x0 + x1) / 2 * S.k; S.oy = h / 2 + (y0 + y1) / 2 * S.k; return draw();
    }
    const sb = shape(), P = [...blankLoops(sb).flat().map(p => [p[0], p[1]]), ...sb.loops.flat().map(p => [p.d / 2, p.z])], im = dr() && (pic.on || P.length < 3) ? pic.bounds() : []; P.push(...im); if (S.tpl && dr()) P.push(...S.tpl.loops.flat().map(p => [p[0], p[1]])); if (mdOn()) for (const l of mdLines()) for (const p of l) P.push(p); if (P.length < 3) for (const p of pl_() ? [...path.flatMap(q => q.xy || []).map(p => [p[0] + PLAN0, p[1]]), [PLAN0, 0]] : flat.map(p => [p[0], p[1]])) P.push(p); if (!P.length) P.push(...(pl_() ? [[PLAN0 - 50, -40], [PLAN0 + 50, 40]] : [[0, -60], [40, 5]]));
    const z0 = lo(P, p => p[1]), z1 = hi(P, p => p[1]), r0 = lo(P, p => p[0]), r1 = hi(P, p => p[0], r0 + 5), low = pl_() ? r0 : im.length ? Math.min(0, r0) : r0 < (r1 - r0) * 1.2 ? 0 : r0;
    const zz = Math.max(5, z1 - z0), rr = r1 - low, zc = (z0 + z1) / 2, rc = (low + r1) / 2; S.k = Math.max(0.05, Math.min(200, S.up ? Math.min((W - 90) / rr, (h - 70) / zz) : Math.min((W - 90) / zz, (h - 70) / rr)));
    if (S.up) { S.ox = W / 2 - rc * S.k; S.oy = h / 2 + zc * S.k; } else { S.ox = W / 2 - zc * S.k; S.oy = h / 2 + rc * S.k; } draw();
  };
  // igazítás: előbb a szomszéd pontok Ø-je és Z-je (vízszintes, függőleges vonal), aztán a rács
  const snap = (x, y, skip = -1) => {
    const q = back(x, y), P = L(), n = P.length, g = v => (S.step ? Math.round(v / S.step) * S.step : v); let d = pl_() ? dv(g(xv(q.d))) : g(Math.max(0, q.d)), z = g(q.z);
    const nb = skip >= 0 ? [P[(skip + n - 1) % n], P[(skip + 1) % n]] : S.draw && n ? [P[n - 1], P[0]] : [];
    for (const p of nb) { if (!p) continue; if (Math.abs(p.d - q.d) / 2 * S.k < 7) d = p.d; if (Math.abs(p.z - q.z) * S.k < 7) z = p.z; }
    if (q.d / 2 * S.k < 8) d = 0;
    if (S.tpl) { let m = 13, t = null; for (const p of S.tpl.pts) { const c = px(p.d, p.z), e = Math.hypot(c[0] - x, c[1] - y); if (e < m) { m = e; t = p; } } if (t) return { d: t.d, z: t.z, ...(t.r ? { r: t.r } : {}), ...(t.c ? { c: t.c } : {}) }; }   // a sablon sarka a rádiuszával, letörésével együtt
    if (mdOn()) { let m = 9, t = null; for (const p of mdPts()) { const c = px(p.d, p.z), e = Math.hypot(c[0] - x, c[1] - y); if (e < m) { m = e; t = p; } } if (t) return { ...t }; }
    return { d: rnd(d), z: rnd(z) };
  };
  const near = (x, y, r) => { let b = null, m = r; S.b.loops.forEach((P, l) => P.forEach((p, i) => { const q = px(p.d, p.z), e = Math.hypot(q[0] - x, q[1] - y) - (l === S.l ? 1 : 0); if (e < m) { m = e; b = { l, i }; } })); return b; };
  const edge = (x, y, r) => { let b = null, m = r; S.b.loops.forEach((P, l) => { if (P.length > 2) P.forEach((p, i) => { const a = px(p.d, p.z), c = px(P[(i + 1) % P.length].d, P[(i + 1) % P.length].z), dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), e = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (e < m) { m = e; b = { l, i }; } }); }); return b; };

  // marós tégla vagy henger felülnézetben, a program pályájával
  function drawTop(c) {
    const at = (x, y) => [S.ox + x * S.k, S.oy - y * S.k], v = plan(), box = S.kind === 'box' || S.kind === 'xrod', n = k => +v[k] || 0, g = [0.1, 0.5, 1, 5, 10, 50, 100, 500].find(q => q * S.k > 9) || 1000, X0 = -S.ox / S.k, X1 = (W - S.ox) / S.k, Y0 = (S.oy - H) / S.k, Y1 = S.oy / S.k, h = q => Math.round(q) + .5;
    ctx.strokeStyle = c.simText; ctx.lineWidth = 1; for (const big of [0, 1]) { const w = big ? g * 5 : g; ctx.globalAlpha = big ? 0.16 : 0.06; ctx.beginPath(); for (let x = Math.ceil(X0 / w) * w; x <= X1; x += w) { const q = h(at(x, 0)[0]); ctx.moveTo(q, 0); ctx.lineTo(q, H); } for (let y = Math.ceil(Y0 / w) * w; y <= Y1; y += w) { const q = h(at(0, y)[1]); ctx.moveTo(0, q); ctx.lineTo(W, q); } ctx.stroke(); }
    ctx.fillStyle = c.simText; ctx.font = '11px sans-serif'; ctx.globalAlpha = .55; let w = g * 5; while (w * S.k < 48) w *= 2; for (let x = Math.ceil(X0 / w) * w; x <= X1; x += w) ctx.fillText('X' + rnd(x), at(x, 0)[0] + 3, H - 6); for (let y = Math.ceil(Y0 / w) * w; y <= Y1; y += w) { const q = at(0, y)[1]; if (q > 40 && q < H - 20) ctx.fillText('Y' + rnd(y), 4, q - 3); }
    if (!fieldErr()) {
      ctx.beginPath(); let mx, my; if (box) { const a = at(Math.min(n('x0'), n('x1')), Math.max(n('y0'), n('y1'))); ctx.rect(a[0], a[1], Math.abs(n('x1') - n('x0')) * S.k, Math.abs(n('y1') - n('y0')) * S.k); mx = (n('x0') + n('x1')) / 2; my = (n('y0') + n('y1')) / 2; } else { mx = n('cx'); my = n('cy'); const a = at(mx, my); ctx.arc(a[0], a[1], n('d') / 2 * S.k, 0, 7); }
      if (n('hd') > 0) { const a = at(v.hx ?? mx, v.hy ?? my), r = n('hd') / 2 * S.k; ctx.moveTo(a[0] + r, a[1]); ctx.arc(a[0], a[1], r, 0, 7); }
      ctx.globalAlpha = .5; ctx.fillStyle = c.simStock; ctx.fill('evenodd'); ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.strokeStyle = c.simRaw || '#c08a5a'; ctx.stroke();
    }
    if (mdOn() && mesh) { ctx.save(); ctx.globalAlpha = .9; ctx.lineWidth = 1.4; ctx.strokeStyle = c.simModel || '#7fb7ff'; ctx.beginPath(); for (const e of edgesOf(mesh)) { const a = at(e.a[0], e.a[1]), b = at(e.b[0], e.b[1]); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); } ctx.stroke(); ctx.restore(); }
    ctx.globalAlpha = .95; ctx.lineWidth = 1.2; ctx.strokeStyle = c.feed; ctx.beginPath(); for (const l of path) if (l.xy) l.xy.forEach((p, i) => { const q = at(p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke();
    const o = at(0, 0); ctx.globalAlpha = 1; ctx.strokeStyle = c.zero; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(o[0], o[1], 6, 0, 7); ctx.moveTo(o[0] - 11, o[1]); ctx.lineTo(o[0] + 11, o[1]); ctx.moveTo(o[0], o[1] - 11); ctx.lineTo(o[0], o[1] + 11); ctx.stroke();
  }
  function draw() {
    const c = C(), dpr = devicePixelRatio || 1; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = c.simBg1; ctx.fillRect(0, 0, W, H); if (pic.p && pic.p.plan === undefined) pic.p.plan = pl_(); else if (pic.p && dr() && pic.p.plan !== pl_()) { const m = pic.p.m; pic.p.m = [...m.slice(0, 5), m[5] + (pl_() ? PLAN0 : -PLAN0)]; pic.p.plan = pl_(); pic.u = []; pic.r = []; }
    if (top()) return drawTop(c);
    const drawn = dr(), D = drawn && S.draw, bg = drawn && pic.shown; if (bg) pic.paint(ctx);
    // rács
    const g = [0.1, 0.5, 1, 5, 10, 50, 100, 500].find(v => v * S.k > 9) || 1000, c1 = back(0, 0), c2 = back(W, H), Z0 = Math.min(c1.z, c2.z), Z1 = Math.max(c1.z, c2.z), R0 = Math.max(0, Math.min(c1.d, c2.d) / 2), R1 = Math.max(c1.d, c2.d) / 2, seg = (d0, z0, d1, z1) => { const a = px(d0, z0), b = px(d1, z1), h = v => Math.round(v) + .5; ctx.moveTo(h(a[0]), h(a[1])); ctx.lineTo(h(b[0]), h(b[1])); };
    ctx.strokeStyle = c.simText; ctx.fillStyle = c.simText; ctx.font = '11px sans-serif'; ctx.lineWidth = 1;
    for (const big of [0, 1]) { const v = big ? g * 5 : g; ctx.globalAlpha = big ? 0.16 : 0.06; ctx.beginPath(); for (let z = Math.ceil(Z0 / v) * v; z <= Z1; z += v) seg(2 * R0, z, 2 * R1, z); for (let r = Math.ceil(R0 / v) * v; r <= R1; r += v) seg(2 * r, Z0, 2 * r, Z1); ctx.stroke(); }
    ctx.globalAlpha = .55; let v = g * 5; while (v * S.k < 48) v *= 2;
    for (let z = Math.ceil(Z0 / v) * v; z <= Z1; z += v) { const q = px(0, z); if (S.up) ctx.fillText(nZ() + rnd(z), 4, q[1] - 3); else ctx.fillText('Z' + rnd(z), q[0] + 3, H - 6); }
    for (let r = Math.ceil(R0 / v) * v; r <= R1; r += v) { const q = px(2 * r, 0); if (S.up) { if (q[0] > 40) ctx.fillText(nX() + xv(2 * r), q[0] + 3, H - 6); } else if (q[1] < H - 20) ctx.fillText('Ø' + rnd(2 * r), 4, q[1] - 3); }
    ctx.globalAlpha = .8; ctx.strokeStyle = c.axis; ctx.setLineDash([12, 4, 2, 4]); ctx.beginPath(); seg(dv(0) * (pl_() ? 1 : 0), Z0, dv(0) * (pl_() ? 1 : 0), Z1); ctx.stroke(); ctx.setLineDash([2, 4]); ctx.beginPath(); seg(2 * R0, 0, 2 * R1, 0); ctx.stroke(); ctx.setLineDash([]);
    if (drawn && S.tpl) {   // a sablon: csak körvonal és a sarkai
      ctx.globalAlpha = .55; ctx.strokeStyle = c.simText; ctx.lineWidth = 1.4; ctx.setLineDash([6, 4]); ctx.beginPath(); for (const P of S.tpl.loops) { P.forEach((p, i) => { const q = px(2 * p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.closePath(); } ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = .1; ctx.fillStyle = c.simStock; ctx.fill('evenodd');
      if (S.tpl.pts.length < 220) { ctx.globalAlpha = .7; ctx.fillStyle = c.simText; for (const p of S.tpl.pts) { const q = px(p.d, p.z); ctx.beginPath(); ctx.arc(q[0], q[1], 2.5, 0, 7); ctx.fill(); } }
    }
    // az alak: kitöltve, lekerekítésekkel; a megmunkált oldalak más színnel
    const pl = blankLoops(shape()), line = P => { P.forEach((p, i) => { const q = px(2 * p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); };
    if (!D || pl.length) { ctx.globalAlpha = bg ? .15 : D && S.b.loops.length < 2 ? .25 : .5; ctx.fillStyle = c.simStock; ctx.beginPath(); for (const P of pl) { line(P); ctx.closePath(); } ctx.fill('evenodd'); }
    ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    if (!D || S.b.loops.length > 1) for (const m of [0, 1]) { ctx.strokeStyle = m ? c.simText : c.simRaw || '#c08a5a'; ctx.beginPath(); for (const P of pl) P.forEach((p, i) => { if ((p[2] ? 1 : 0) !== m) return; const q = P[(i + 1) % P.length], x = px(2 * p[0], p[1]), y = px(2 * q[0], q[1]); ctx.moveTo(x[0], x[1]); ctx.lineTo(y[0], y[1]); }); ctx.stroke(); }
    if (D) { ctx.strokeStyle = c.simRaw || '#c08a5a'; ctx.beginPath(); line(L().map(p => [p.d / 2, p.z])); if (S.cur) { const q = px(S.cur.d, S.cur.z); if (L().length) ctx.lineTo(q[0], q[1]); } ctx.stroke(); }
    if (mdOn()) mdDraw(c);
    // a program pályája az alak fölött, hogy látszódjon, hol jár benne; két revolvernél mindkettő ugyanazon az oldalon, külön színnel
    ctx.globalAlpha = .95; ctx.lineWidth = 1.3; for (const sd of sides) { ctx.strokeStyle = sd === 'R' ? (c.arc !== c.feed ? c.arc : c.sync) : c.feed; ctx.beginPath(); for (const l of path) if (l.s === sd) (pl_() ? l.xy || [] : l.p).forEach((p, i) => { const q = pl_() ? px(dv(p[0]), p[1]) : px(2 * p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke(); }
    ctx.globalAlpha = 1;
    if (!drawn) return; if (pic.on) return pic.overlay(ctx);
    // a megadott pontok
    const few = S.b.loops.reduce((n, l) => n + l.length, 0) < 160;
    S.b.loops.forEach((P, l) => P.forEach((p, i) => {
      const on = l === S.l && i === S.i || S.m.has(key(l, i)); if (!few && !on) return; const q = px(p.d, p.z), s = on ? 6 : 4.5;
      ctx.beginPath(); if (p.q) ctx.arc(q[0], q[1], s, 0, 7); else ctx.rect(q[0] - s, q[1] - s, 2 * s, 2 * s); ctx.fillStyle = on ? c.measure : c.simBg1; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = on ? c.simText : c.measure; if (p.q) ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]);
    }));
    if (S.dim && S.dim.a) { const q = ([l, i]) => { const o = S.b.loops[l][i]; return px(o.d, o.z); }, g = S.dim.b && pointGap(S.b, S.dim.a, S.dim.b); drawDim(ctx, c, W, H, 0, q(S.dim.a), S.dim.b ? q(S.dim.b) : null, g && (S.up ? { h: g.z, w: g.r } : { h: g.r, w: g.z })); return; }
    if (S.box) { const [a, b] = S.box; ctx.globalAlpha = .12; ctx.fillStyle = c.measure; ctx.fillRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.globalAlpha = 1; ctx.strokeStyle = c.measure; ctx.lineWidth = 1; ctx.setLineDash([5, 3]); ctx.strokeRect(a[0], a[1], b[0] - a[0], b[1] - a[1]); ctx.setLineDash([]); }
    const p = L()[S.i], t = S.cur && S.draw ? S.cur : p; if (t) { const q = px(t.d, t.z), s = `${nX()}${xv(t.d)}  ${nZ()}${t.z}`; ctx.font = '12px sans-serif'; const w = ctx.measureText(s).width + 12, x = Math.max(2, Math.min(W - w - 2, q[0] + 12)), y = Math.max(2, q[1] - 30); ctx.fillStyle = c.boxBg; ctx.globalAlpha = .93; ctx.fillRect(x, y, w, 20); ctx.globalAlpha = 1; ctx.fillStyle = c.boxText; ctx.fillText(s, x + 6, y + 14); }
  }
  function table() {
    const n = S.b.loops.length, P = L();
    $('.be-loops').innerHTML = n > 1 ? `<label class="row">Kontúr<select>${S.b.loops.map((l, i) => `<option value="${i}" ${i === S.l ? 'selected' : ''}>${i + 1}. (${l.length} pont)</option>`).join('')}</select></label>` : '';
    const ls = $('.be-loops select'); if (ls) ls.onchange = () => { S.l = +ls.value; S.i = -1; all(); };
    tab.innerHTML = `<table><thead><tr><th>#</th><th>${nX()}</th><th>${nZ()}</th><th colspan="2">Sarok</th><th title="Nem pontosan mért">?</th></tr></thead><tbody>${P.map((p, i) => `<tr data-i="${i}" class="${i === S.i ? 'on' : ''}"><td>${i + 1}</td><td><input type="text" inputmode="decimal" enterkeyhint="next" data-f="d" value="${xv(p.d)}"></td><td><input type="text" inputmode="decimal" enterkeyhint="next" data-f="z" value="${p.z}"></td><td><select data-f="t" aria-label="Sarok fajtája"><option value="r">R</option><option value="c" ${p.c ? 'selected' : ''}>C</option></select></td><td><input type="text" inputmode="decimal" enterkeyhint="next" data-f="s" value="${p.r || p.c || ''}" placeholder="éles"></td><td><input type="checkbox" data-f="q" aria-label="Nem pontosan mért" ${p.q ? 'checked' : ''}></td></tr>`).join('')}</tbody></table>${P.length ? '' : '<p class="hint">Itt jelennek meg a pontok, a méreteket számmal is átírhatod.</p>'}`;
  }
  function info() {
    if (!dr()) { const e = FIELDS[S.kind] ? fieldErr() : null; $('.be-err').textContent = ''; $('.be-src').textContent = e || SRC[changed ? '' : def.src] || (S.kind === 'xrod' ? 'A pályából számolt átmérőben a ráállás is benne lehet: írd át a valódira.' : ''); okB.disabled = !!e; $('.be-hint').textContent = S.kind === 'none' ? 'Nincs nyersdarab: csak a szerszámpálya látszik. Megadni nem kötelező.' : S.kind === 'xrod' ? 'Osztófejhez: a rúd az X tengely mentén fekszik, az A forgatja. Felülnézet.' : top() ? 'Felülnézet, a G54 nullponthoz képest.' : ''; return; }
    const e = !S.draw && S.b.loops.some(l => l.length) ? blankError(S.b) || (S.kind === 'plan' ? fieldErr() : null) : null; $('.be-err').textContent = e || ''; okB.disabled = !!e || S.draw && L().length > 0; if (S.draw) S.add = false; { const b = $('[data-a=pts]'); b.classList.toggle('on', !!S.add); b.setAttribute('aria-pressed', String(!!S.add)); b.disabled = S.draw || !S.b.loops.some(l => l.length > 2); const tp = $('[data-a=tpl]'); tp.classList.toggle('on', !!S.tpl); tp.textContent = S.tpl ? 'Sablon elvetése' : 'Átrajzolás'; tp.disabled = !S.tpl && (S.draw || !S.b.loops.some(l => l.length > 2) || !!blankError(S.b)); $('[data-a=body]').disabled = !S.b.loops.some(l => l.length > 2) || S.draw && S.b.loops.length < 2; $('[data-a=body]').classList.toggle('on', S.draw && S.b.loops.length > 1); $('[data-a=delb]').classList.toggle('hidden', S.b.loops.length < 2 || S.draw); } $('[data-a=draw]').classList.toggle('on', S.draw && !pic.on && S.b.loops.length < 2); dlg.classList.toggle('tracing', !pic.on && (S.draw && (pic.shown || !!S.tpl || S.b.loops.length > 1) || !!S.add));
    $('[data-a=undo]').disabled = !(pic.on ? pic.u : S.undo).length; $('[data-a=redo]').disabled = !(pic.on ? pic.r : S.redo).length; $('.be-pts [data-a=del]').disabled = S.i < 0 && !S.m.size; $('[data-a=zero]').disabled = S.i < 0 || S.draw; $('[data-a=add]').disabled = S.draw || L().length < 2;
    one(); dims(); many();
    for (const k of ['save', 'flip']) $(`[data-a=${k}]`).disabled = S.draw || !!blankError(S.b);
    for (const k of ['off', 'dz']) { const i = $(`[data-g=${k}]`); if (document.activeElement !== i) i.value = S.b[k === 'dz' ? 'sh' : k] || ''; }
    $('.be-hint').classList.toggle('seen', !!S.seen && !pic.on && !S.add && !S.draw && !S.dim && !S.multi); $('.be-hint').textContent = pic.on ? pic.hint() : S.dim ? (!S.dim.a ? 'Méretezés: válaszd ki az első pontot (A).' : !S.dim.b ? 'Most a másodikat (B).' : 'Írd be a távolságot. A B pont mozdul, a vele egy vonalban lévőkkel együtt.') : S.multi ? (matchMedia('(pointer: coarse)').matches ? 'Kijelölés: koppints sorban a pontokra. A kijelölt pontok bármelyiküknél fogva együtt húzhatók.' : 'Kijelölés: kattints a pontokra, vagy húzz keretet. A kijelölt pontok bármelyiküknél fogva együtt húzhatók.') : S.add ? 'Minden kattintás új pontot tesz a legközelebbi vonalba. A meglévő pontok közben is húzhatók.' : S.draw && S.tpl && L().length < 3 ? 'Rajzold körbe, ami kell a sablonból. A sarkaira ráugrik, a rádiuszt is átveszi. Az első pontra kattintva zárul be.' : S.draw && S.b.loops.length > 1 && L().length < 3 ? pl_() ? 'Új kontúr: kattints sorban a sarkaira. A meglévőn belül lyuk lesz, mellette külön darab.' : 'Új test: kattints sorban a fél metszet sarkaira. A meglévő alakon belül üreg lesz belőle.' : S.draw ? (L().length > 2 ? 'Az első pontra kattintva bezárul az alak.' : pl_() ? 'Kattints sorban az alak sarkaira felülnézetben. Az íveket a sarkok R értéke adja, a pontos méret a táblázatban átírható.' : 'Kattints sorban a fél metszet sarkaira. Elég nagyjából, a pontos méretet a táblázatban átírhatod.') : S.b.loops.some(l => l.length) ? matchMedia('(pointer: coarse)').matches ? 'Pont: húzd. Új pont: Pontok hozzáadása, vagy dupla koppintás egy vonalra.' : 'A pontok húzhatók. Új pont: Pontok hozzáadása, vagy dupla kattintás egy vonalra.' : '';
  }
  // a kijelölt pont adatai a rajz alatt (telefonon), a táblázat nélkül is átírhatók
  const one = () => {
    const O = $('.be-one'), p = L()[S.i]; O.classList.toggle('none', !p); O.querySelector('b').textContent = p ? `${S.i + 1}.` : S.draw || !S.b.loops.some(l => l.length) ? '' : 'Koppints egy pontra, itt átírhatod.'; if (!p) return;
    for (const [f, v] of [['d', xv(p.d)], ['z', p.z], ['t', p.c ? 'c' : 'r'], ['s', p.r || p.c || '']]) { const i = O.querySelector(`[data-f=${f}]`); if (document.activeElement !== i) { i.value = v; i.classList.remove('bad'); } }
  };
  // több pont együtt: eltolás számmal, közös sarok, törlés
  const many = () => {
    if (S.draw || S.add || S.dim || pic.on) { S.multi = false; S.m.clear(); S.box = null; } for (const [l, i] of [...S.m].map(k => [Math.floor(k / 1e5), k % 1e5])) if (!S.b.loops[l] || !S.b.loops[l][i]) S.m.delete(key(l, i));
    const n = S.m.size, B = $('.be-many'), b = $('[data-a=sel]'), on = n > 1; B.hidden = !on; dlg.classList.toggle('many', on); B.querySelector('b').textContent = `${n} pont`; b.classList.toggle('on', S.multi); b.setAttribute('aria-pressed', String(S.multi)); b.disabled = S.draw || !S.b.loops.some(l => l.length > 2);
  };
  const toggle = h => { if (!S.m.size && S.i >= 0 && !S.multi) S.m.add(key(S.l, S.i)); const k = key(h.l, h.i); if (S.m.has(k)) S.m.delete(k); else S.m.add(k); const other = h.l !== S.l; if (S.m.has(k)) { S.l = h.l; S.i = h.i; } else { const q = sel().pop(); S.i = q ? q[1] : -1; if (q) S.l = q[0]; } if (other) table(); info(); draw(); row(); };
  // a kijelölt pontok eltolása: dd az átmérőn, dz hosszban
  const shift = (dd, dz) => { const P = sel().map(([l, i]) => S.b.loops[l][i]); dd = Math.max(dd, -lo(P, p => p.d)); for (const p of P) { p.d = rnd(p.d + dd); p.z = rnd(p.z + dz); } };
  // méretezés két pont között
  const dims = () => {
    const ok = q => q && S.b.loops[q[0]] && S.b.loops[q[0]][q[1]]; if (S.draw || S.dim && (S.dim.a && !ok(S.dim.a) || S.dim.b && !ok(S.dim.b))) S.dim = S.dim && !S.draw ? { a: null, b: null } : null;
    const D = $('.be-dim'), b = $('[data-a=dim]'), two = !!(S.dim && S.dim.b), g = two && pointGap(S.b, S.dim.a, S.dim.b); D.hidden = !S.dim; D.inert = !two; dlg.classList.toggle('dimming', !!S.dim); b.classList.toggle('on', !!S.dim); b.setAttribute('aria-pressed', String(!!S.dim)); b.disabled = S.draw || S.b.loops.reduce((n, l) => n + l.length, 0) < 2;
    D.querySelectorAll('input').forEach(i => { if (document.activeElement !== i) { i.value = two ? g[i.dataset.m] : ''; i.classList.remove('bad'); } });
  };
  const pickDim = h => { if (!h) return; const m = S.dim, q = [h.l, h.i]; if (!m.a || m.b) S.dim = { a: q, b: null }; else if (m.a[0] !== q[0] || m.a[1] !== q[1]) m.b = q; info(); draw(); };
  const row = () => { tab.querySelectorAll('tr').forEach(r => r.classList.toggle('on', r.dataset.i === String(S.i) || S.m.has(key(S.l, +r.dataset.i)))); const r = tab.querySelector(`tr[data-i="${S.i}"]`); if (r) r.scrollIntoView({ block: 'nearest' }); };
  const all = () => { table(); info(); draw(); row(); };
  const pick = (l, i) => { S.m.clear(); const other = l !== S.l; S.l = l; S.i = i; if (other) table(); info(); draw(); row(); };
  const close = () => { refit = dlg.classList.contains('tracing') && matchMedia('(max-width: 760px)').matches; keep(); S.draw = false; S.cur = null; S.i = 0; all(); };

  // ---- rajz: pontok felvétele, húzása, mozgatás, nagyítás ----
  const ptr = new Map(); let drag = null, pin = null, tapT = 0, tap = [0, 0];
  const at = e => { const r = cv.getBoundingClientRect(), z = r.width / W || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; };
  const zoom = (x, y, f) => { const k = Math.max(0.05, Math.min(400, S.k * f)); f = k / S.k; S.ox = x - (x - S.ox) * f; S.oy = y - (y - S.oy) * f; S.k = k; draw(); };
  cv.onwheel = e => { e.preventDefault(); const [x, y] = at(e); zoom(x, y, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); };
  cv.oncontextmenu = e => e.preventDefault(); cv.addEventListener('touchend', e => e.preventDefault());   // az alak bezárásakor visszatérő panel gombját ne nyomja meg ugyanaz az érintés
  cv.onpointerdown = e => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.pointerType === 'touch' && !S.draw && !S.add && !pic.on) { S.seen = true; $('.be-hint').classList.add('seen'); }   // telefonon az első érintés után nem takarja a rajzot
    const p = at(e); ptr.set(e.pointerId, p); cv.setPointerCapture(e.pointerId);
    if (ptr.size === 2) { pin = two(); if (pic.on && !pic.tool && !(drag && drag.g && drag.g.kept)) pic.keep(); if (drag && drag.kept) step(S.undo, []); drag = null; return; }
    const g = pic.on && dr() && !e.button ? pic.grab(p[0], p[1], e.pointerType === 'touch') : null; if (g || pic.on && dr()) { drag = { x: p[0], y: p[1], g, moved: false, btn: e.button }; return; }
    if (S.dim && dr()) { drag = { x: p[0], y: p[1], h: null, dim: e.button ? null : near(p[0], p[1], e.pointerType === 'touch' ? 30 : 12), moved: false, btn: e.button }; return; }
    const more = dr() && !S.draw && !S.add && !e.button && (S.multi || e.ctrlKey || e.metaKey || e.shiftKey);
    if (dr() && !S.draw && !e.button && (more || S.m.size > 1)) {
      const g = near(p[0], p[1], e.pointerType === 'touch' ? 26 : 11), has = g && S.m.has(key(g.l, g.i)); if (more || has) { drag = { x: p[0], y: p[1], h: null, more: more ? g : null, one: more ? null : g, grp: g && (has || e.pointerType !== 'touch') ? g : null, box: more && !g && e.pointerType !== 'touch', keepSel: more, moved: false, btn: 0 }; return; }
    }
    const h = dr() && e.button === 0 && !S.draw ? near(p[0], p[1], e.pointerType === 'touch' ? 24 : 11) : null; drag = { x: p[0], y: p[1], h, moved: false, btn: e.button }; if (h) pick(h.l, h.i);
  };
  const two = () => { const [a, b] = [...ptr.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2(b[1] - a[1], b[0] - a[0])]; };
  cv.onpointermove = e => {
    const p = at(e), q = back(p[0], p[1]); $('.be-pos').textContent = !dr() ? '' : pl_() ? `X${(q.d / 2 - PLAN0).toFixed(1)}  Y${q.z.toFixed(1)}` : `Ø${Math.max(0, q.d).toFixed(1)}  Z${q.z.toFixed(1)}`;
    if (dr() && S.draw && !pic.on && e.pointerType !== 'touch') { S.cur = snap(p[0], p[1]); if (!drag) draw(); }
    if (!drag && !ptr.size) { cv.style.cursor = !dr() ? 'default' : pic.on ? pic.cursor(p[0], p[1]) : S.dim ? (near(p[0], p[1], 12) ? 'pointer' : 'default') : S.draw ? 'crosshair' : near(p[0], p[1], 11) ? 'move' : S.add ? 'crosshair' : 'default'; return; }
    const o = ptr.get(e.pointerId); if (!o) return; ptr.set(e.pointerId, p);
    if (pin && ptr.size === 2) { const n = two(); if (pic.on && !pic.tool && dr()) { pic.pinch(pin, n); pin = n; return; } S.ox += n[1] - pin[1]; S.oy += n[2] - pin[2]; zoom(n[1], n[2], n[0] / (pin[0] || 1)); pin = n; return; }
    if (!drag) return; if (!drag.moved && Math.hypot(p[0] - drag.x, p[1] - drag.y) < 5) return;
    if (drag.box) { S.box = [[drag.x, drag.y], p]; drag.moved = true; return draw(); }
    if (drag.grp) {
      const g = drag.grp; if (!drag.kept) { if (!S.m.has(key(g.l, g.i))) S.m.add(key(g.l, g.i)); keep(); drag.kept = true; S.l = g.l; S.i = g.i; drag.at = { ...S.b.loops[g.l][g.i] }; for (const [l, i] of sel()) delete S.b.loops[l][i].m; }
      const P = S.b.loops[g.l], n = P.length, t = P[g.i], w = snap(p[0], p[1], S.m.has(key(g.l, (g.i + 1) % n)) || S.m.has(key(g.l, (g.i + n - 1) % n)) ? -1 : g.i); shift(w.d - t.d, w.z - t.z); info(); draw(); drag.moved = true; return;
    }
    if (drag.g) pic.drag(drag.g, drag.moved ? o : [drag.x, drag.y], p);
    else if (drag.h) { if (!drag.kept) { keep(); drag.kept = true; } { const n = snap(p[0], p[1], S.i); L()[S.i].d = n.d; L()[S.i].z = n.z; } delete L()[S.i].m; const r = tab.querySelector('tr.on'); if (r) { r.querySelector('[data-f=d]').value = xv(L()[S.i].d); r.querySelector('[data-f=z]').value = L()[S.i].z; } info(); draw(); }
    else { S.ox += p[0] - o[0]; S.oy += p[1] - o[1]; draw(); }
    drag.moved = true;
  };
  const up = e => {
    const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (ptr.size < 2) pin = null; const d = drag; drag = null; if (d && d.box) { const B = S.box; S.box = null; if (B && e.type !== 'pointercancel') { const [x0, x1] = [B[0][0], B[1][0]].sort((a, b) => a - b), [y0, y1] = [B[0][1], B[1][1]].sort((a, b) => a - b); if (!S.m.size && S.i >= 0) S.m.add(key(S.l, S.i)); S.b.loops.forEach((P, l) => P.forEach((o, i) => { const q = px(o.d, o.z); if (q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1) { S.m.add(key(l, i)); S.l = l; S.i = i; } })); return all(); } return draw(); } if (d && d.grp && d.moved) return all(); if (!d || !p || e.type === 'pointercancel' || d.moved || d.btn || !dr()) return; if (pic.on) return pic.tap(p[0], p[1]); if (S.dim) return pickDim(d.dim); if (d.more) return toggle(d.more); if (d.one) return pick(d.one.l, d.one.i); if (d.keepSel) return;
    if (S.draw) {
      const P = L(); if (P.length > 2) { const q = px(P[0].d, P[0].z); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < (e.pointerType === 'touch' ? 24 : 12)) return close(); }
      const n = snap(p[0], p[1]), l = P[P.length - 1]; if (l && l.d === n.d && l.z === n.z) return; keep(); P.push(n); S.i = P.length - 1; S.cur = null; return all();
    }
    const now = performance.now(), dbl = now - tapT < 350 && Math.hypot(p[0] - tap[0], p[1] - tap[1]) < 14; tapT = dbl ? 0 : now; tap = p; if (d.h) return; if (S.add) return insert(p);
    if (dbl) { const g = edge(p[0], p[1], 14); if (g) { keep(); S.l = g.l; const n = snap(p[0], p[1]), P = L(); if (P[g.i].m) n.m = 1; P.splice(g.i + 1, 0, n); S.i = g.i + 1; return all(); } }
    if (S.i >= 0 || S.m.size) pick(S.l, -1);
  };
  // új pont a legközelebbi vonalba; ha ettől a kontúr keresztezné magát, a következő szóba jövő vonalba
  const insert = p => {
    const n = snap(p[0], p[1]), was = blankError(S.b), A = []; if (S.b.loops.some(P => P.some(q => q.d === n.d && q.z === n.z))) return;
    S.b.loops.forEach((P, l) => { if (P.length > 2) P.forEach((q, i) => { const a = px(q.d, q.z), w = P[(i + 1) % P.length], c = px(w.d, w.z), dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))), e = Math.hypot(a[0] + dx * t - p[0], a[1] + dy * t - p[1]), o = Math.hypot(p[0] - a[0], p[1] - a[1]) + Math.hypot(p[0] - c[0], p[1] - c[1]) - Math.hypot(dx, dy); A.push({ l, i, v: e + o * .01 }); }); });
    A.sort((a, b) => a.v - b.v); const put = g => { const P = S.b.loops[g.l], m = { ...n }; if (P[g.i].m) m.m = 1; P.splice(g.i + 1, 0, m); }; let g = A[0]; if (!g) return;
    if (!was) for (const c of A.slice(0, 6)) { put(c); const ok = !blankError(S.b); S.b.loops[c.l].splice(c.i + 1, 1); if (ok) { g = c; break; } }
    keep(); put(g); S.l = g.l; S.i = g.i + 1; all();
  };
  cv.onpointerup = up; cv.onpointercancel = up; cv.onpointerleave = () => { if (S.cur) { S.cur = null; draw(); } };

  // ---- táblázat ----
  tab.addEventListener('focusin', e => { const r = e.target.closest('tr[data-i]'); if (r && +r.dataset.i !== S.i) pick(S.l, +r.dataset.i); if (e.target.type === 'text') e.target.select(); });
  tab.addEventListener('click', e => { const r = e.target.closest('tr[data-i]'); if (r && !e.target.closest('input, select')) { if (e.ctrlKey || e.metaKey || S.multi) toggle({ l: S.l, i: +r.dataset.i }); else if (e.shiftKey && S.i >= 0) { const a = S.i, b = +r.dataset.i; for (let i = Math.min(a, b); i <= Math.max(a, b); i++) S.m.add(key(S.l, i)); info(); draw(); row(); } else pick(S.l, +r.dataset.i); } });
  const edit = (e, p, r) => {
    const f = e.target.dataset.f; if (f === 'q') { keep(); if (e.target.checked) p.q = 1; else delete p.q; } else {
      const s = r.querySelector('[data-f=s]'), v = val(f === 't' ? s.value : e.target.value), bad = Number.isNaN(v) || (f !== 'z' && !(f === 'd' && pl_()) && v < 0); e.target.classList.toggle('bad', bad); if (bad) return false; keep();
      if (f === 'd' || f === 'z') { p[f] = f === 'd' ? dv(v) : rnd(v); e.target.value = f === 'd' ? xv(p.d) : p[f]; } else { delete p.r; delete p.c; if (v) p[r.querySelector('[data-f=t]').value] = rnd(v); }
    } return true;
  };
  tab.addEventListener('change', e => { const r = e.target.closest('tr[data-i]'), p = r && e.target.dataset.f && L()[+r.dataset.i]; if (p && edit(e, p, r)) { info(); draw(); } });
  $('.be-one').addEventListener('change', e => { const p = L()[S.i]; if (p && e.target.dataset.f && edit(e, p, $('.be-one'))) all(); }); $('.be-one').addEventListener('focusin', e => { if (e.target.type === 'text') e.target.select(); });
  $('.be-many').addEventListener('change', e => {
    const f = e.target.dataset.n, i = f === 't' ? $('.be-many [data-n=s]') : e.target, v = val(i.value); if (!f || i.value.trim() === '') return i.classList.remove('bad'); const bad = Number.isNaN(v) || i.dataset.n === 's' && v < 0; i.classList.toggle('bad', bad); if (bad) return; keep();
    if (i.dataset.n === 's') { const t = $('.be-many [data-n=t]').value; for (const [l, j] of sel()) { const p = S.b.loops[l][j]; delete p.r; delete p.c; if (v) p[t] = rnd(v); } } else { shift(i.dataset.n === 'd' ? (pl_() ? 2 * v : v) : 0, i.dataset.n === 'z' ? v : 0); i.value = ''; } all();
  });
  $('.be-dim').querySelectorAll('input').forEach(i => { i.onfocus = () => i.select(); i.onchange = () => {
    const m = S.dim, v = val(i.value); if (!m || !m.b) return; const n = Number.isNaN(v) || i.value.trim() === '' ? null : setPointGap(S.b, m.a, m.b, { [i.dataset.m]: v }), bad = !n || blankError(n) && !blankError(S.b); i.classList.toggle('bad', !!bad);
    if (bad) { $('.be-err').textContent = 'Ezzel a mérettel az alak nem jöhet ki.'; return; } if (pointGap(S.b, m.a, m.b)[i.dataset.m] === rnd(v)) return; keep(); S.b = n; all(); i.value = pointGap(S.b, m.a, m.b)[i.dataset.m];
  }; });
  // telefonon a táblázat és a többi mező lenyitható, hogy a rajzé legyen a hely
  dlg.querySelectorAll('[data-p]').forEach(b => { b.onclick = () => { const on = dlg.dataset.panel === b.dataset.p ? '' : b.dataset.p; dlg.dataset.panel = on; dlg.querySelectorAll('[data-p]').forEach(q => { q.classList.toggle('on', q.dataset.p === on); q.setAttribute('aria-selected', String(q.dataset.p === on)); }); refit = true; row(); }; });
  dlg.addEventListener('keydown', e => {
    if (e.key === 'Enter' && e.target.matches('input') && e.target.closest('.be-img, .be-tool')) { e.preventDefault(); e.stopPropagation(); return pic.enter(e.target); }
    if (e.key === 'Enter' && e.target.closest('.be-dim, .be-one, .be-many') && e.target.matches('input')) { e.preventDefault(); e.stopPropagation(); return off(e.target); }
    if (e.key === 'Escape' && (S.m.size > 1 || S.multi) && !S.dim) { e.preventDefault(); e.stopPropagation(); if (S.m.size) pick(S.l, -1); else { S.multi = false; info(); } return; }
    if (dr() && !S.draw && !pic.on && !e.target.matches('input[type=text], select')) { if ((e.ctrlKey || e.metaKey) && /^a$/i.test(e.key)) { e.preventDefault(); e.stopPropagation(); S.dim = null; S.add = false; S.b.loops.forEach((P, l) => P.forEach((_, i) => S.m.add(key(l, i)))); info(); draw(); return row(); } if (/^k$/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); e.stopPropagation(); return act('sel'); } }
    if (e.key === 'Escape' && S.dim) { e.preventDefault(); e.stopPropagation(); return act('dim'); }
    const f = e.target.dataset && e.target.dataset.f, inp = e.target.matches('input[type=text], select');
    if (e.target.dataset && e.target.dataset.v && e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); const A = [...$('.fields').querySelectorAll('input')], n = A[A.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; if (n) n.focus(); else off(e.target); return; }
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.target.matches('button')) return e.target.click(); if (!f) return off(e.target); const A = [...tab.querySelectorAll('input[data-f=d], input[data-f=z], input[data-f=s]')], n = A[A.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; if (n) n.focus(); else off(e.target); return; }
    if (f && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.type === 'text') { const r = tab.querySelector(`tr[data-i="${S.i + (e.key === 'ArrowDown' ? 1 : -1)}"] [data-f=${f}]`); e.preventDefault(); if (r) r.focus(); return; }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !inp) { e.preventDefault(); e.stopPropagation(); return act(/y/i.test(e.key) || e.shiftKey ? 'redo' : 'undo'); }
    if (inp || !dr() || pic.on) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); act('del'); }
    if (e.key === 'Escape' && S.draw && (L().length || S.b.loops.length > 1)) { e.preventDefault(); e.stopPropagation(); step(S.undo, S.redo); } else if (e.key === 'Escape' && S.add) { e.preventDefault(); e.stopPropagation(); act('pts'); }
  }, true);
  dlg.querySelectorAll('[data-g]').forEach(i => { i.onchange = () => { const v = val(i.value); i.classList.toggle('bad', Number.isNaN(v)); if (Number.isNaN(v) || rnd(v) === (+S.b[i.dataset.g === 'dz' ? 'sh' : 'off'] || 0)) return; keep(); if (i.dataset.g === 'off') { S.b.off = rnd(v); info(); return draw(); } S.b = { ...shiftBlank(S.b, v - (S.b.sh || 0)), sh: rnd(v) }; table(); info(); fit(); }; });   // sh: mennyit toltunk rajta, amióta nyitva van; a pontok vele mennek

  // ---- gombok ----
  // hely az alak körül, ha a rajz kitöltené a képet
  const room = () => { const Q = [...blankLoops(S.b), ...(S.tpl ? S.tpl.loops : [])].flat().map(p => px(2 * p[0], p[1])); if (Q.some(q => q[0] < 40 || q[0] > W - 40 || q[1] < 60 || q[1] > H - 20) || Q.some(q => q[1] < 80)) zoom(W / 2, H * .55, .72); };
  const act = async a => {
    if (S.dim && !/^(dim|swap|undo|redo|fit|rot|eye)$/.test(a)) S.dim = null; if (!/^(undo|redo|fit|rot|eye|sel|del|save)$/.test(a)) S.m.clear();
    if (a === 'none') { S.i = -1; return all(); }
    if (a === 'sel') { if (pic.on) pic.mode(false); S.add = false; S.multi = !S.multi; if (S.multi && S.i >= 0) S.m.add(key(S.l, S.i)); info(); return draw(); }
    if (a === 'del' && S.m.size) { const D = S.m; keep(); S.b.loops = S.b.loops.map((P, l) => P.filter((_, i) => !D.has(key(l, i)))); const L2 = S.b.loops.filter(P => P.length > 2); S.b.loops = L2.length ? L2 : [S.b.loops.find(P => P.length) || []]; S.m = new Set(); S.l = 0; S.i = -1; return all(); }
    if (a === 'dim') { if (pic.on) pic.mode(false); S.dim = S.dim ? null : { a: null, b: null }; S.add = false; S.i = -1; return all(); } if (a === 'swap') { const m = S.dim; if (m && m.b) S.dim = { a: m.b, b: m.a }; info(); return draw(); }
    if (a === 'img') return pic.p ? pic.mode(!pic.on) : pic.pick(); if (a === 'eye') { pic.p.hide = !pic.p.hide; pic.sync(); return draw(); }
    if (pic.on && (a === 'undo' || a === 'redo')) { pic.undo(a === 'redo'); return info(); } if (pic.on && a !== 'fit' && a !== 'rot') pic.mode(false);
    if (a === 'draw') { if (S.draw) { if (L().length > 2) close(); return; } if (S.b.loops.some(l => l.length) && !(await app.confirm('Új rajz', 'A mostani alak helyett újat rajzolsz? (Visszavonható.)'))) return; keep(); S.b = { ...empty(), name: S.b.name }; S.l = 0; S.i = -1; S.draw = true; return all(); }
    if (a === 'ring') {
      const m = S.v.rod || S.v.tube || {}, A = flat, R = A.length ? hi(A, p => p[0]) : 30, z0 = A.length ? lo(A, p => p[1]) : -50;
      keep(); S.b = ringBlank(+m.d || rnd(Math.ceil(2 * R)), +m.di || 0, rnd(m.l ? (+m.z || 0) - m.l : Math.floor(z0)), +m.z || 0, S.b.name); S.l = 0; S.i = -1; S.draw = false; table(); info(); return fit();
    }
    if (a === 'stp') return pickStep();
    if (a === 'auto') { changed = true; auto(); form(); info(); return fit(); }
    if (a === 'rot') { if (pl_()) return; S.up = S.upL = !S.up; const v = app.settings.view; v.blankUp = { ...(v.blankUp || {}), [app.machine().id]: S.up }; app.saveSettings(); if (!S.b.loops.some(l => l.length)) pic.swap(); pic.sync(); info(); return fit(); }
    if (a === 'undo') return step(S.undo, S.redo); if (a === 'redo') return step(S.redo, S.undo); if (a === 'fit') return fit();
    if (a === 'add') { const P = L(), i = S.i < 0 ? P.length - 1 : S.i, p = P[i], q = P[(i + 1) % P.length]; keep(); const n = { d: rnd((p.d + q.d) / 2), z: rnd((p.z + q.z) / 2) }; if (p.m) n.m = 1; P.splice(i + 1, 0, n); S.i = i + 1; return all(); }
    if (a === 'del') { if (S.i < 0) return; keep(); L().splice(S.i, 1); if (!L().length && S.b.loops.length > 1) { S.b.loops.splice(S.l, 1); S.l = 0; S.i = -1; S.draw = false; } else S.i = Math.min(S.i, L().length - 1); return all(); }
    if (a === 'tpl') {
      if (S.tpl) { keep(); S.tpl = null; if (S.draw && !L().length && S.b.loops.length > 1) { S.b.loops.splice(S.l, 1); S.l = 0; S.draw = false; } return all(); }
      const flat0 = !(+S.b.off); keep(); const z = +S.b.dz || 0, loops = blankLoops(S.b); S.tpl = { loops, pts: flat0 ? S.b.loops.flat().map(p => ({ d: +p.d, z: rnd(p.z + z), r: p.r, c: p.c })) : loops.flat().map(p => ({ d: rnd(2 * p[0]), z: rnd(p[1]) })) };
      S.b = { ...empty(), name: S.b.name }; S.l = 0; S.i = -1; S.draw = true; all(); return room();
    }
    if (a === 'pts') { S.add = !S.add; if (S.add) room(); return info(); }
    if (a === 'body') { if (S.draw) { if (S.b.loops.length > 1) { keep(); S.b.loops.splice(S.l, 1); S.l = 0; S.i = -1; S.draw = false; all(); } return; } keep(); S.b.loops = S.b.loops.filter(l => l.length > 2); S.b.loops.push([]); S.l = S.b.loops.length - 1; S.i = -1; S.draw = true; room(); return all(); }
    if (a === 'delb') { if (S.b.loops.length < 2) return; keep(); S.b.loops.splice(S.l, 1); S.l = 0; S.i = -1; return all(); }
    if (/^ofs/.test(a)) {
      const E = $('.be-err'), d = Math.abs(val($('[data-o=d]').value.trim())) || 0, sec = $('[data-o=w]').value === 'sec', to = Math.round(val($('[data-o=to]').value.trim())) - 1; if (S.draw) return E.textContent = 'Előbb zárd be a megkezdett rajzot.'; if (!(d > 0)) return E.textContent = 'Írd be az offset távolságát.';
      if (sec && (S.i < 0 || !(to >= 0 && to < L().length) || to === S.i)) return E.textContent = S.i < 0 ? 'Jelöld ki a szakasz első pontját, és írd be az utolsó pont sorszámát.' : 'Írd be a szakasz utolsó pontjának sorszámát (a táblázat első oszlopa).';
      const r = offsetBlank(S.b, d * +a.slice(3), sec ? S.l : null, sec ? S.i : null, sec ? to : null); if (r.error) return E.textContent = r.error; keep(); S.b = r.b; if (S.i >= L().length) S.i = -1; return all();
    }
    if (a === 'zero') { const p = L()[S.i]; if (!p) return; keep(); if (pl_()) { const k = p.d - dv(0); for (const P of S.b.loops) for (const q of P) q.d = rnd(q.d - k); } const z = p.z; for (const P of S.b.loops) for (const q of P) q.z = rnd(q.z - z); S.b.sh = 0; table(); info(); fit(); return; }
    if (a === 'flip' && pl_()) { keep(); S.b.loops = S.b.loops.map(P => [...P].reverse().map(q => ({ ...q, d: dv(-xv(q.d)) }))); S.i = -1; return all(); }
    if (a === 'flip') { keep(); S.b = { ...flipBlank(S.b, 0), sh: 0 }; S.i = -1; table(); info(); fit(); $('.be-hint').classList.remove('seen'); $('.be-hint').textContent = 'Megfordítva: a legnagyobb Z most 0. Az „Eltolás Z-ben” mezővel állíthatod át.'; return; }
    if (a === 'save') { const n = (S.b.name || (doc.name || 'nyersdarab').replace(/\.[^.]*$/, '')).replace(/[^\p{L}\p{N}._ -]+/gu, '_') + '.alak'; try { const r = await app.platform.saveProgramAs(n, blankText({ ...(pl_() ? planOut(S.b, S.v.plan.z, S.v.plan.h) : S.b), name: S.b.name || n.replace(/\.alak$/, '') })); if (r) { S.b.name = String(r.name || n).replace(/\.alak$/i, ''); app.status('Alak mentve: ' + (r.name || n)); } } catch (e) { app.status('Mentési hiba: ' + (e.message || e)); } return; }
    if (a === 'open') { let r; try { r = await app.platform.openProgram(); if (!r) return; const b = parseBlank(r.text), pk = b.kind === 'plan' ? 'plan' : 'drawn'; if (!kinds.includes(pk)) throw new Error('felülnézetben rajzolt alak, csak marógépnél használható'); S.draw = S.draw && L().length > 0; if (S.kind !== pk) setKind(pk); keep(); if (pk === 'plan') { S.v.plan = { z: b.z, h: b.h }; form(); } S.b = { ...(pk === 'plan' ? planIn(b) : shiftBlank(b)), name: b.name || String(r.name || '').replace(/\.alak$/i, '') }; S.l = 0; S.i = -1; S.draw = false; table(); info(); fit(); } catch (e) { $('.be-err').textContent = `${r ? r.name + ': ' : ''}${e.message || e}`; } }
  };
  dlg.querySelectorAll('button[data-a]').forEach(b => { b.onclick = () => act(b.dataset.a); }); $('select[data-a=step]').onchange = e => { S.step = +e.target.value; };
  dlg.querySelectorAll('[data-k]').forEach(b => { b.onclick = () => setKind(b.dataset.k); }); $('[data-a2=def]').onchange = () => { changed = true; };
  $('[data-o=w]').onchange = e => $('.be-to').classList.toggle('hidden', e.target.value !== 'sec');
  if (mdl && (mesh || mdl.loops)) { const l = $('.be-mod'), i = l.querySelector('input'); l.hidden = false; i.checked = mdOn(); i.onchange = () => { app.settings.view.blankModel = i.checked; app.saveSettings(); if (i.checked && !S.draw) fit(); else draw(); }; }
  const rs = $('[data-a2=rest]'); if (rs) rs.onchange = () => { const q = rests[+rs.value]; if (rs.value === '' || !q) return; const b = q.get(); rs.value = ''; if (!b.loops.length) return $('.be-err').textContent = 'Abból a darabból nem maradt semmi.'; keep(); S.b = shiftBlank(b); S.l = 0; S.i = -1; S.draw = false; table(); info(); fit(); $('.be-hint').textContent = 'Átvéve. Ha a másik oldaláról fogod meg, nyomd meg a Megfordítás gombot.'; };
  let first = true; const ro = new ResizeObserver(() => { const q = cv.parentElement, w = q.clientWidth, h = q.clientHeight; if (!w || !h) return; const dpr = devicePixelRatio || 1; const re = refit && !S.draw; refit = false; if (!first) { S.ox += (w - W) / 2; S.oy += (h - H) / 2; } W = w; H = h; cv.width = w * dpr; cv.height = h * dpr; if (first) { first = false; fit(); } else if (re) fit(); else draw(); }); ro.observe(cv.parentElement);
  if (sides.length > 1) { const c = C(); $('.be-leg').innerHTML = `<span style="color:${c.feed}">Bal revolver pályája</span><span style="color:${c.arc !== c.feed ? c.arc : c.sync}">Jobb revolver pályája</span>`; }
  setKind(S.kind, true); if (step0) step3(step0); return dlg;
}
// melyik fajtával nyíljon; esztergán adott rúd marón henger és fordítva
function startKind(b, kinds) { if (b && b.kind === 'plan') return kinds.includes('plan') ? 'plan' : 'none'; if (!b) return 'none'; if (!b.kind) return kinds.includes('drawn') ? 'drawn' : 'none'; if (kinds.includes(b.kind)) return b.kind; if (b.kind === 'xrod') return 'none'; return b.kind === 'rod' || b.kind === 'tube' ? 'cyl' : b.kind === 'cyl' ? (+b.hd > 0 ? 'tube' : 'rod') : 'none'; }
// rúd, cső vagy a nullponton álló henger méretei a rajzolt alakhoz
function conv2(k, v) { if (!v) return null; if (k === 'rod' || k === 'tube') return { d: +v.d, di: k === 'tube' ? +v.di || 0 : 0, l: +v.l, z: +v.z || 0 }; return k === 'cyl' && !(+v.cx) && !(+v.cy) && !(+v.hx) && !(+v.hy) ? { d: +v.d, di: +v.hd || 0, l: +v.h, z: +v.z || 0 } : null; }
function conv(b, k) { const { kind, ...v } = b; if (kind === k) return v; if (k === 'cyl') return { d: v.d, h: v.l, z: v.z, cx: 0, cy: 0, hd: v.di || 0 }; return { d: v.d, l: v.h, z: v.z, di: v.hd || 0 }; }
// a gép állása: függőleges esztergánál állva rajzol
const standing = app => !app.isMill() && app.homeView() === 'v';
// a program előtoló mozgásai háttérnek: { s: oldal, p: [[r, z], …] }; a sugár mindkét revolvernél pozitív, így a két pálya egymásra kerül
function pathOf(app) {
  const tl = app.timeline, out = []; if (!tl) return out;
  for (const s of Object.keys(tl.ch)) for (const e of tl.ch[s].res.trace) for (const g of e.segs) {
    if (g.type !== 'feed' && g.type !== 'arc') continue; if (g.pp) { out.push({ s, p: g.pp.map(p => [Math.hypot(p[0], p[1]), p[2]]), xy: g.pp }); continue; }   // marón: sugár és Z a darab tengelyéhez képest
    const P = []; if (g.type === 'arc') { const n = Math.max(2, Math.ceil(Math.abs(g.sweep) / 0.12)); for (let i = 0; i <= n; i++) { const a = g.a0 + g.sweep * i / n; P.push([Math.abs(g.c.r + g.rad * Math.cos(a)), g.c.z + g.rad * Math.sin(a)]); } } else P.push([Math.abs(g.from.r), g.from.z], [Math.abs(g.to.r), g.to.z]);
    out.push({ s, p: P });
  }
  return out;
}
