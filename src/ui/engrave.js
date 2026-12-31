// Gravírozás: rajz a darab felülnézetén (vonal, téglalap, kör, szöveg, DXF), háttérkép körberajzoláshoz, és belőle programrész.
import { DEF, NAME, circle, about, move, bounds, segsOf, arcOf, flat, toPaths, textPaths, badChars, decodeDxf, parseDxf, engraveCode, findBlock, check, cutWidth, cleanEngrave } from '../cnc/engrave.js';
import { grayOf, threshold, trace } from '../cnc/imgtrace.js';
import { topPicture, snapMill } from './millsketch.js';
import { toolImage, IMG_BTNS, IMG_BAR, IMG_TOOL } from './blankimg.js';
import { sheetOf } from './sketch.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), hyp = Math.hypot, rnd = v => Math.round(v * 1000) / 1000 + 0, num = s => parseFloat(String(s).replace(',', '.').replace('−', '-')), show = v => String(rnd(v));
const TOOLS = [['sel', 'Kijelölés'], ['line', 'Vonal'], ['rect', 'Téglalap'], ['circ', 'Kör'], ['text', 'Szöveg'], ['dim', 'Méretezés']], big = new WeakMap(), MAXP = 6000;
const isCircle = s => s.k === 'path' && s.c && s.p.length === 2 && s.p.every(p => Math.abs(Math.abs(p[2] || 0) - 1) < 1e-6), points = l => l.reduce((n, s) => n + (s.k === 'path' ? s.p.length : 1), 0);

export function openEngrave(app) {
  if (!app.isMill() || app.isMT()) return app.status('A gravírozás marógépen használható.');
  const doc = app.docs.L, mem = big.get(doc), old = mem || sheetOf(app).grav || { list: [], o: { ...DEF, w: (doc.res && doc.res.partZero) || 'G54' } }, C = () => app.theme.colors, tools = () => app.millTools().filter(t => +t.t > 0);
  const S = { list: old.list, o: { ...DEF, ...old.o }, sel: new Set(), pt: -1, seg: -1, tool: old.list.length ? 'sel' : 'line', d: [], cur: null, dm: [], u: [], r: [], k: 4, ox: 0, oy: 0, step: 1, edge: true, box: null, neu: null, tr: null };
  const fresh = () => { const L = tools().map(t => +t.t); let t = 1; while (L.includes(t)) t++; S.neu = { t, dia: 6, ang: 60, tip: .1 }; S.o.t = t; };
  // új rajznál: a tábla hegyes szerszáma, vagy ha nincs, egy új tű
  if (!old.list.length) { const t = tools().find(t => t.shape === 'chamfer' && !(+t.tipDia > 1)); if (t) S.o.t = +t.t; else fresh(); }
  const F = (k, n, u = '', w = '') => `<label><span>${n}</span><input type="text" inputmode="decimal" data-o="${k}" value="${show(S.o[k])}" ${w}>${u ? `<small>${u}</small>` : ''}</label>`;
  const dlg = app.dialog({
    title: 'Gravírozás', buttons: [['Bezár', 'cancel'], ['Új program', 'new'], ['Beszúrás a kurzorhoz', 'ins', true]],
    body: `<div class="gv"><div class="gv-l">
      <div class="be-bar" role="toolbar">${TOOLS.map(([k, n]) => `<button type="button" data-t="${k}">${n}</button>`).join('')}<button type="button" data-a="dxf">DXF megnyitása</button>${IMG_BTNS}<button type="button" data-a="trace" class="hidden" title="A kétszínű háttérkép sötét részeiből vonalak">Vonalak a képből</button></div>
      <div class="be-bar"><button type="button" data-a="undo" aria-label="Visszavonás" title="Visszavonás (Ctrl+Z)">↶</button><button type="button" data-a="redo" aria-label="Mégis" title="Mégis (Ctrl+Y)">↷</button><button type="button" data-a="fit">Illesztés</button><label>Rács <select data-a="step"><option value="0">nincs</option><option value="0.1">0,1</option><option value="0.5">0,5</option><option value="1" selected>1</option><option value="5">5</option><option value="10">10</option></select></label><label><input type="checkbox" data-a="edge" checked> Ugrás a darab éleire</label>
        <span class="gv-draft" hidden><label>Hossz <input type="text" inputmode="decimal" data-g="l"></label><label>Szög ° <input type="text" inputmode="decimal" data-g="a"></label><button type="button" data-g="go">Tovább</button><button type="button" data-g="close">Zárás</button><button type="button" data-g="end">Kész a vonal</button></span></div>
      ${IMG_BAR}${IMG_TOOL}<div class="be-cv gv-cv"><canvas aria-label="A gravírozás rajza"></canvas><span class="be-pos"></span></div><div class="be-hint" aria-live="polite"></div><div class="be-err" role="alert"></div></div>
      <div class="gv-r"><section class="gv-sel"></section><section class="gv-mach"><h3>Megmunkálás</h3>
        <label><span>Szerszám</span><select data-k="tool"></select></label><div class="gv-new" hidden></div>
        <div class="gv-f">${F('s', 'Fordulat', '/perc')}${F('f', 'Előtolás', 'mm/perc')}${F('fz', 'Z előtolás', 'mm/perc')}${F('d', 'Mélység', 'mm')}${F('q', 'Fogás', '0: egyben')}${F('z', 'Felső Z', 'mm')}${F('up', 'Átállás e fölött', 'mm')}${F('safe', 'Biztonsági', 'mm')}</div>
        <label><span>Nullpont</span><input type="text" data-k="w" value="${esc(S.o.w)}" maxlength="10"></label>
        <label class="gv-ck"><input type="checkbox" data-k="full" ${S.o.full ? 'checked' : ''}> Szerszámcserével, főorsó indítással</label><label class="gv-ck"><input type="checkbox" data-k="cool" ${S.o.cool ? 'checked' : ''}> Hűtés (M8)</label><p class="gv-info hint"></p></section></div></div>`,
    onClose: v => { ro.disconnect(); store(); if (v === 'ins' || v === 'rep' || v === 'new') out(v); },
  });
  dlg.classList.add('wide', 'gvdlg'); const $ = q => dlg.querySelector(q), cv = $('canvas'), x = cv.getContext('2d'); let W = 0, H = 0, pic0 = null; const block = () => (doc.loaded ? findBlock(doc.editor.getText()) : null);
  { const f = $('.dlg-foot'), b = f.querySelector('[value=ins]'); if (!doc.loaded) { b.remove(); f.querySelector('[value=new]').classList.add('primary'); } else if (block()) { b.classList.remove('primary'); b.insertAdjacentHTML('afterend', '<button value="rep" class="primary">A meglévő cseréje</button>'); } }
  const store = () => {
    const g = cleanEngrave({ list: S.list, o: S.o }); if (points(S.list) > MAXP) big.set(doc, g); else { big.delete(doc); if (doc.loaded && (S.list.length || sheetOf(app).grav)) app.setSheet({ ...sheetOf(app), grav: g }); else if (!doc.loaded) big.set(doc, g); }
  };
  const pic = toolImage({ app, dlg, cv, S, doc, slot: 'gravir', size: () => [W, H], draw: () => draw(), fit: () => fit(), changed: () => { info(); draw(); }, spot: { hint: 'Kattints egy ismert pontra a képen.', html: '<label>X <input type="text" inputmode="decimal" data-num="1" data-t="a" value="0"></label><label>Y <input type="text" inputmode="decimal" data-num="1" data-t="b" value="0"></label>', at: (a, b) => [a, b] } });
  const px = (a, b) => [S.ox + a * S.k, S.oy - b * S.k], back = (a, b) => [(a - S.ox) / S.k, (S.oy - b) / S.k];
  const snapS = () => JSON.stringify([S.list, [...S.sel]]), keep = () => { S.u.push(snapS()); while (S.u.length > (points(S.list) > 5000 ? 8 : 80)) S.u.shift(); S.r = []; }, step = (a, b) => { if (!a.length) return; b.push(snapS()); const q = JSON.parse(a.pop()); S.list = q[0]; S.sel = new Set(q[1]); S.pt = S.seg = -1; S.d = []; S.dm = []; all(); };
  // ---- vonalak a háttérképből ----
  function startTrace() {
    if (!pic.p) return pic.pick(); if (pic.on) pic.mode(false); const im = pic.p.img, f = Math.min(1, 1400 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(2, Math.round(im.width * f)); c.height = Math.max(2, Math.round(im.height * f)); const t = c.getContext('2d', { willReadFrequently: true }); t.imageSmoothingQuality = 'high'; t.drawImage(im, 0, 0, c.width, c.height);
    const g = grayOf(t.getImageData(0, 0, c.width, c.height).data, c.width, c.height); S.sel.clear(); S.d = []; S.dm = []; S.tool = 'sel'; S.pt = S.seg = -1; S.tr = { g, w: c.width, h: c.height, f, th: Math.round(threshold(g)), neg: false, mode: 'edge', tol: 1.2, min: 6, list: [] }; const mm = scaleOf(); S.tr.tolmm = rnd(Math.max(.005, +(1.2 * mm).toPrecision(1))); S.tr.minmm = rnd(+(8 * mm).toPrecision(1)); retrace(); all();
  }
  const scaleOf = () => hyp(pic.p.m[0], pic.p.m[1]) / S.tr.f;
  function retrace() { const q = S.tr; if (!q || !pic.p) return; const mm = scaleOf(), m = pic.p.m, k = 1 / q.f, a = -pic.p.img.width / 2, b = -pic.p.img.height / 2, M = [m[0] * k, m[1] * k, m[2] * k, m[3] * k, m[0] * a + m[2] * b + m[4], m[1] * a + m[3] * b + m[5]]; q.list = trace(q.g, q.w, q.h, { th: q.th, neg: q.neg, mode: q.mode, tol: q.tolmm / mm, min: q.minmm / mm }).map(s => move(s, M)); const n = $('.gv-tn'); if (n) n.textContent = q.list.length ? `${q.list.length} vonal, ${points(q.list)} pont` : 'Ezzel a küszöbbel nincs vonal.'; draw(); }
  let trT = 0; const later = () => { clearTimeout(trT); trT = setTimeout(retrace, 60); };
  function tracePanel(P) {
    const q = S.tr; P.innerHTML = `<h3>Vonalak a képből</h3><div class="gv-f one"><label><span>Mi legyen a vonal</span><select data-r="mode"><option value="edge">a sötét foltok széle</option><option value="mid">a vonalak közepe</option></select></label><label><span>Küszöb</span><input type="range" min="5" max="250" data-r="th" value="${q.th}"></label><label class="gv-ck"><input type="checkbox" data-r="neg" ${q.neg ? 'checked' : ''}> A világos részek kellenek</label></div><div class="gv-f"><label><span>Eltérhet</span><input type="text" inputmode="decimal" data-r="tolmm" value="${show(q.tolmm)}"><small>mm</small></label><label><span>Kihagyja ez alatt</span><input type="text" inputmode="decimal" data-r="minmm" value="${show(q.minmm)}"><small>mm</small></label></div><p class="hint">Nagyobb eltéréssel kevesebb, simább vonal és ív lesz. A kép méretét előbb a Háttérkép gombnál állítsd be.</p><p class="gv-tn"></p><div class="gv-b"><button type="button" data-r="ok" class="primary">Vonalak átvétele</button><button type="button" data-r="no">Mégse</button></div>`;
    P.querySelector('[data-r=mode]').value = q.mode; P.querySelector('[data-r=mode]').onchange = e => { q.mode = e.target.value; retrace(); }; P.querySelector('[data-r=th]').oninput = e => { q.th = +e.target.value; later(); }; P.querySelector('[data-r=neg]').onchange = e => { q.neg = e.target.checked; retrace(); }; for (const k of ['tolmm', 'minmm']) P.querySelector(`[data-r=${k}]`).onchange = e => { const v = num(e.target.value), ok = v >= 0 && (k === 'minmm' || v > 0); e.target.classList.toggle('bad', !ok); if (ok) { q[k] = v; retrace(); } };
    P.querySelector('[data-r=no]').onclick = () => { S.tr = null; all(); }; P.querySelector('[data-r=ok]').onclick = () => { if (!q.list.length) return; keep(); const n = S.list.length; S.list.push(...q.list); S.sel = new Set(q.list.map((_, i) => n + i)); S.tr = null; if (pic.p) pic.p.hide = true; pic.sync(); all(); }; $('.gv-tn').textContent = q.list.length ? `${q.list.length} vonal, ${points(q.list)} pont` : 'Ezzel a küszöbbel nincs vonal.';
  }
  const chosen = () => [...S.sel].map(i => S.list[i]).filter(Boolean);
  // a kijelölt alakzatok leképezése; tükrözött szövegből vonal lesz
  const apply = (M, idx = [...S.sel]) => { const I = new Set(idx), L = [], n = new Set(); S.list.forEach((s, i) => { for (const q of I.has(i) ? [move(s, M)].flat() : [s]) { if (I.has(i) && S.sel.has(i)) n.add(L.length); L.push(q); } }); S.list = L; S.sel = n; };

  // ---- igazítás ----
  function snap(a, b, skip = -1) {
    const [u, v] = back(a, b), t = 9 / S.k; let best = null; const put = (p, w = 0) => { const d = hyp(p[0] - u, p[1] - v); if (d < t && (!best || d + w < best.d)) best = { d: d + w, p }; };
    S.list.forEach((s, i) => { if (i === skip || s.k !== 'path' || s.p.length > 400) return; if (isCircle(s)) return put([(s.p[0][0] + s.p[1][0]) / 2, (s.p[0][1] + s.p[1][1]) / 2]); for (const p of s.p) put(p); }); for (const p of S.d) put(p); put([0, 0]);
    if (!best && S.edge && pic0) { const q = snapMill(pic0.m, v, u, t, -1, false); if (q.k !== 'szabad') best = { p: [q.p[1], q.p[0]], e: q }; } if (best) return { p: best.p, on: true, e: best.e };
    const g = w => (S.step ? Math.round(w / S.step) * S.step : w), l = S.d.at(-1); let p = [g(u), g(v)]; if (l && S.tool === 'line') { if (Math.abs(u - l[0]) * S.k < 7) p[0] = l[0]; if (Math.abs(v - l[1]) * S.k < 7) p[1] = l[1]; } return { p: p.map(rnd), on: false };
  }
  // a darab élére ugrott pont pontosítása kattintáskor
  const exact = q => { if (!q.e) return q.p; const r = snapMill(pic0.m, q.p[1], q.p[0], 9 / S.k, -1, true); return r.k === 'szabad' ? q.p : [r.p[1], r.p[0]]; };
  const segHit = (s, a, b, r) => { let best = null; const n = s.k === 'text' ? textPaths(s) : [s]; for (const q of n) segsOf(q).forEach(([p, w], i) => { let o = px(p[0], p[1]); for (const f of flat(p, w, .5 / S.k)) { const e = px(f[0], f[1]), dx = e[0] - o[0], dy = e[1] - o[1], t = Math.max(0, Math.min(1, ((a - o[0]) * dx + (b - o[1]) * dy) / (dx * dx + dy * dy || 1))), d = hyp(o[0] + dx * t - a, o[1] + dy * t - b); if (d < r && (!best || d < best.d)) best = { d, i }; o = e; } }); return best; };
  const hit = (a, b, r) => { let best = null; S.list.forEach((s, i) => { const h = segHit(s, a, b, r); if (h && (!best || h.d < best.d - (S.sel.has(best.s) ? 3 : 0))) best = { d: h.d, s: i, seg: h.i }; }); return best; };
  const only = () => (S.sel.size === 1 ? S.list[[...S.sel][0]] : null), handle = (a, b, r) => { const s = only(); if (!s || s.k !== 'path' || isCircle(s) || s.p.length > 400) return -1; let n = -1, m = r; s.p.forEach((p, i) => { const q = px(p[0], p[1]), d = hyp(q[0] - a, q[1] - b); if (d < m) { m = d; n = i; } }); return n; };

  // ---- rajz ----
  function draw() {
    if (!W) return; const c = C(), dpr = devicePixelRatio || 1, hp = v => Math.round(v) + .5; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; x.fillStyle = c.simBg1; x.fillRect(0, 0, W, H); if (pic.shown) pic.paint(x);
    if (pic0) { const q = px(pic0.x0, pic0.z1); x.imageSmoothingQuality = 'high'; x.drawImage(pic0.cv, q[0], q[1], pic0.cv.width / pic0.k * S.k, pic0.cv.height / pic0.k * S.k); }
    const g = [.1, .5, 1, 5, 10, 50, 100, 500].find(v => v * S.k > 8) || 1000, [u0, v1] = back(0, 0), [u1, v0] = back(W, H); x.strokeStyle = x.fillStyle = c.simText; x.lineWidth = 1; x.font = '11px sans-serif';
    for (const f of [1, 5]) { const w = g * f; x.globalAlpha = f > 1 ? .14 : .05; x.beginPath(); for (let v = Math.ceil(u0 / w) * w; v <= u1; v += w) { const q = hp(S.ox + v * S.k); x.moveTo(q, 0); x.lineTo(q, H); } for (let v = Math.ceil(v0 / w) * w; v <= v1; v += w) { const q = hp(S.oy - v * S.k); x.moveTo(0, q); x.lineTo(W, q); } x.stroke(); }
    x.globalAlpha = .55; let w = g * 5; while (w * S.k < 48) w *= 2; for (let v = Math.ceil(u0 / w) * w; v <= u1; v += w) x.fillText(String(rnd(v)), S.ox + v * S.k + 3, H - 6); for (let v = Math.ceil(v0 / w) * w; v <= v1; v += w) x.fillText(String(rnd(v)), 4, S.oy - v * S.k - 3);
    { const [a, b] = [hp(S.ox), hp(S.oy)]; x.globalAlpha = .9; x.lineWidth = 2; for (const [k, i, j, n] of [['axisX', 34, 0, 'X'], ['axisY', 0, -34, 'Y']]) { x.strokeStyle = x.fillStyle = c[k] || c.zero; x.beginPath(); x.moveTo(a, b); x.lineTo(a + i, b + j); x.stroke(); x.fillText(n, a + i + 4, b + j + 4); } x.globalAlpha = 1; x.strokeStyle = c.zero; x.lineWidth = 1.4; x.beginPath(); x.arc(a, b, 5, 0, 7); x.stroke(); }
    const trace_ = s => { for (const q of s.k === 'text' ? textPaths(s) : [s]) { x.moveTo(...px(q.p[0][0], q.p[0][1])); for (const [p, e] of segsOf(q)) for (const f of flat(p, e, .3 / S.k)) x.lineTo(...px(f[0], f[1])); } }, cw = (cutWidth(tool(), S.o.d) || 0) * S.k;
    x.lineCap = x.lineJoin = 'round'; for (const on of [false, true]) { x.beginPath(); S.list.forEach((s, i) => { if (S.sel.has(i) === on) trace_(s); }); const col = on ? c.measure : c.feed || c.tool; if (cw > 2.5) { x.globalAlpha = .3; x.strokeStyle = col; x.lineWidth = cw; x.stroke(); } x.globalAlpha = 1; x.strokeStyle = col; x.lineWidth = on ? 2.4 : 1.7; x.stroke(); } x.lineCap = 'butt'; if (S.tr) { x.beginPath(); S.tr.list.forEach(trace_); x.strokeStyle = c.measure; x.lineWidth = 2; x.stroke(); }
    if (pic.on) return pic.overlay(x);
    const dot_ = (p, on) => { const q = px(p[0], p[1]), s = on ? 6 : 4; x.fillStyle = on ? c.measure : c.simBg1; x.strokeStyle = on ? c.simText : c.measure; x.lineWidth = 1.5; x.beginPath(); x.rect(q[0] - s, q[1] - s, 2 * s, 2 * s); x.fill(); x.stroke(); };
    const o1 = only(); if (S.tool === 'sel' && o1 && o1.k === 'path' && !isCircle(o1) && o1.p.length <= 400) { if (S.seg >= 0) { const q = segsOf(o1)[S.seg]; if (q) { x.beginPath(); x.moveTo(...px(...q[0])); for (const f of flat(q[0], q[1], .3 / S.k)) x.lineTo(...px(...f)); x.strokeStyle = c.simText; x.lineWidth = 3; x.stroke(); } } o1.p.forEach((p, i) => dot_(p, i === S.pt)); }
    // készülő vonal, téglalap, kör
    x.strokeStyle = c.measure; x.lineWidth = 1.8; const e = S.cur && S.cur.p;
    if (S.d.length) { x.beginPath(); if (S.tool === 'line') { S.d.forEach((p, i) => (i ? x.lineTo(...px(...p)) : x.moveTo(...px(...p)))); x.stroke(); if (e) { x.setLineDash([5, 4]); x.beginPath(); x.moveTo(...px(...S.d.at(-1))); x.lineTo(...px(...e)); x.stroke(); x.setLineDash([]); label(`${show(hyp(e[0] - S.d.at(-1)[0], e[1] - S.d.at(-1)[1]))} mm  ${show(Math.round(Math.atan2(e[1] - S.d.at(-1)[1], e[0] - S.d.at(-1)[0]) * 1800 / Math.PI) / 10)}°`, px(...e)); } S.d.forEach((p, i) => dot_(p, !i && S.d.length > 2)); } else if (e) { const a = px(...S.d[0]), b = px(...e); if (S.tool === 'rect') { x.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); label(`${show(Math.abs(e[0] - S.d[0][0]))} × ${show(Math.abs(e[1] - S.d[0][1]))}`, b); } else { x.arc(a[0], a[1], hyp(b[0] - a[0], b[1] - a[1]), 0, 7); label(`Ø${show(2 * hyp(e[0] - S.d[0][0], e[1] - S.d[0][1]))}`, b); } x.stroke(); } }
    if (S.dm.length) { x.strokeStyle = c.zero; const P = S.dm.map(p => px(...p)); P.forEach((q, i) => { x.beginPath(); x.arc(q[0], q[1], 8, 0, 7); x.stroke(); x.fillStyle = c.simText; x.font = 'bold 12px sans-serif'; x.fillText('AB'[i], q[0] + 11, q[1] - 8); }); const b = P[1] || (e && px(...e)); if (b) { x.setLineDash(P[1] ? [] : [5, 4]); x.beginPath(); x.moveTo(...P[0]); x.lineTo(...b); x.stroke(); x.setLineDash([]); const t = S.dm[1] || e; label(show(hyp(t[0] - S.dm[0][0], t[1] - S.dm[0][1])) + ' mm', [(P[0][0] + b[0]) / 2, (P[0][1] + b[1]) / 2]); } }
    if (S.cur && !S.box && S.tool !== 'sel') { const q = px(...S.cur.p); x.strokeStyle = S.cur.on ? c.zero : c.measure; x.lineWidth = 1.5; x.beginPath(); x.arc(q[0], q[1], S.cur.on ? 7 : 3, 0, 7); x.stroke(); }
    if (S.box) { const [a, b, u, v] = S.box; x.globalAlpha = .15; x.fillStyle = c.measure; x.fillRect(a, b, u - a, v - b); x.globalAlpha = 1; x.strokeStyle = c.measure; x.lineWidth = 1; x.strokeRect(a, b, u - a, v - b); }
  }
  function label(t, q) { const c = C(); x.save(); x.setLineDash([]); x.font = '12px sans-serif'; const w = x.measureText(t).width + 12, a = Math.max(2, Math.min(W - w - 2, q[0] + 14)), b = Math.max(2, q[1] - 30); x.globalAlpha = .93; x.fillStyle = c.boxBg; x.fillRect(a, b, w, 20); x.globalAlpha = 1; x.fillStyle = c.boxText; x.fillText(t, a + 6, b + 14); x.restore(); }
  function fit() { if (!W) return; const b = bounds(S.list), L = []; if (b) L.push(b); const I = pic.bounds(); if (I.length && (pic.on || !b)) L.push([Math.min(...I.map(p => p[1])), Math.max(...I.map(p => p[1])), Math.min(...I.map(p => p[0])), Math.max(...I.map(p => p[0]))]); if (pic0 && !pic.on) L.push([pic0.m.z0, pic0.m.z1, pic0.m.xa, pic0.m.xb]); if (!L.length) L.push([-50, 50, -35, 35]); const a = Math.min(...L.map(q => q[0])), c = Math.max(...L.map(q => q[1])), d = Math.min(...L.map(q => q[2])), e = Math.max(...L.map(q => q[3])); S.k = Math.max(.02, Math.min(300, (W - 70) / Math.max(1, c - a), (H - 60) / Math.max(1, e - d))); S.ox = W / 2 - (a + c) / 2 * S.k; S.oy = H / 2 + (d + e) / 2 * S.k; draw(); }

  // ---- jobb oldal ----
  const tool = () => (S.neu ? { shape: 'chamfer', dia: S.neu.dia, param: S.neu.ang, tipDia: S.neu.tip } : tools().find(t => +t.t === +S.o.t)), SH = { flat: 'szármaró', ball: 'gömbvégű', corner: 'sarokrádiuszos', drill: 'fúró', chamfer: 'hegyes', form: 'alakos' };
  function toolRow() {
    const L = tools(), e = $('[data-k=tool]'); e.innerHTML = L.map(t => `<option value="${+t.t}" ${!S.neu && +t.t === +S.o.t ? 'selected' : ''}>T${+t.t}: ${+t.dia > 0 ? 'Ø' + show(+t.dia) + ' ' : ''}${SH[t.shape || 'flat'] || ''}</option>`).join('') + (!S.neu && !L.some(t => +t.t === +S.o.t) ? `<option value="${S.o.t}" selected>T${S.o.t}: nincs a szerszámtáblában</option>` : '') + `<option value="new" ${S.neu ? 'selected' : ''}>Új gravírozó tű…</option>`;
    const n = $('.gv-new'); n.hidden = !S.neu; if (S.neu) { n.innerHTML = [['t', 'Száma (T)'], ['dia', 'Szár Ø'], ['ang', 'Csúcsszög °'], ['tip', 'Hegy Ø']].map(([k, l]) => `<label><span>${l}</span><input type="text" inputmode="decimal" data-n="${k}" value="${show(S.neu[k])}"></label>`).join('') + '<small>A beszúráskor kerül a szerszámtáblába.</small>'; n.querySelectorAll('input').forEach(i => { i.oninput = () => { const v = num(i.value); i.classList.toggle('bad', !(v >= 0)); if (v >= 0) S.neu[i.dataset.n] = v; if (i.dataset.n === 't' && v > 0) S.o.t = Math.round(v); info(); draw(); }; }); }
  }
  $('[data-k=tool]').onchange = e => { if (e.target.value === 'new') fresh(); else { S.neu = null; S.o.t = +e.target.value; } toolRow(); info(); draw(); };
  dlg.querySelectorAll('[data-o]').forEach(i => { i.oninput = () => { const v = num(i.value), ok = Number.isFinite(v); i.classList.toggle('bad', !ok); if (ok) S.o[i.dataset.o] = i.dataset.o === 'd' ? Math.abs(v) : v; info(); draw(); }; });
  $('[data-k=w]').oninput = e => { const v = e.target.value.toUpperCase().trim(), ok = /^G5[4-9](\.1 ?P\d+)?$/.test(v); e.target.classList.toggle('bad', !ok); if (ok) S.o.w = v; }; for (const k of ['full', 'cool']) $(`[data-k=${k}]`).onchange = e => { S.o[k] = e.target.checked; info(); };
  // egy mező a kijelöltekhez: [címke, érték, mi történjen]
  function panel() {
    const P = $('.gv-sel'), L = chosen(), s = only(), f = [], B = []; let h = '';
    const T = (l, v, fn) => f.push([l, v, fn]), size = b => { T('Bal széle X', b[0], v => apply([1, 0, 0, 1, v - b[0], 0])); T('Alja Y', b[2], v => apply([1, 0, 0, 1, 0, v - b[2]])); if (b[1] - b[0] > 1e-6) T('Szélesség', b[1] - b[0], v => v > 0 && apply(about(b[0], b[2], v / (b[1] - b[0])))); if (b[3] - b[2] > 1e-6) T('Magasság', b[3] - b[2], v => v > 0 && apply(about(b[0], b[2], v / (b[3] - b[2])))); };
    if (S.tr) return tracePanel(P);
    if (S.tool === 'dim') {
      h = '<h3>Méretezés</h3>'; if (S.dm.length === 2) { const [a, b] = S.dm, l = hyp(b[0] - a[0], b[1] - a[1]); T('A valódi távolság', l, null); f.at(-1)[3] = 'dist'; B.push(['scale', S.sel.size ? 'A kijelöltek méretezése' : 'Az egész rajz méretezése'], ['mvb', 'Csak a B pont mozgatása']); } else h += `<p class="hint">Kattints két pontra a rajzon (A, B), aztán írd be a távolságukat. Az egész rajz arányosan méreteződik, vagy csak a B pont mozdul.</p>`;
    } else if (!L.length) h = `<h3>Rajz</h3><p class="hint">${S.list.length ? `${S.list.length} elem. Kattints egyre a kijelöléshez, vagy húzz köré keretet.` : 'Még üres. Válassz eszközt, vagy nyiss meg egy DXF-et.'}</p>`;
    else {
      const b = bounds(L); if (s && s.k === 'text') { h = `<h3>Szöveg</h3><label class="gv-txt"><textarea rows="2" maxlength="400" data-s>${esc(s.s)}</textarea></label>`; T('Betűmagasság', s.h, v => { if (v > 0) s.h = v; }); T('Szög °', s.a || 0, v => { s.a = v; }); T('X', s.x, v => { s.x = v; }); T('Y', s.y, v => { s.y = v; }); if (b) { T('Szélesség', b[1] - b[0], v => { if (v > 0) s.h *= v / (b[1] - b[0]); }); } }
      else if (s && isCircle(s)) { const [p, q] = s.p, c = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], r = hyp(p[0] - q[0], p[1] - q[1]) / 2; h = '<h3>Kör</h3>'; T('Közép X', c[0], v => apply([1, 0, 0, 1, v - c[0], 0])); T('Közép Y', c[1], v => apply([1, 0, 0, 1, 0, v - c[1]])); T('Átmérő', 2 * r, v => v > 0 && apply(about(c[0], c[1], v / 2 / r))); }
      else {
        h = `<h3>${s ? (s.c ? 'Zárt vonal' : 'Vonal') : L.length + ' elem kijelölve'}</h3>`; if (b) size(b);
        if (s && S.pt >= 0 && s.p[S.pt]) { f.push(['sub', `${S.pt + 1}. pont`]); T('X', s.p[S.pt][0], v => { s.p[S.pt][0] = v; }); T('Y', s.p[S.pt][1], v => { s.p[S.pt][1] = v; }); if (s.p.length > 2) B.push(['delp', 'Pont törlése']); }
        else if (s && S.seg >= 0) { const g = segsOf(s)[S.seg]; if (g) { const [p, q] = g, l = hyp(q[0] - p[0], q[1] - p[1]), a = Math.atan2(q[1] - p[1], q[0] - p[0]), A = arcOf(p, q), set = (l, a) => { q[0] = p[0] + l * Math.cos(a); q[1] = p[1] + l * Math.sin(a); }; f.push(['sub', A ? 'Kijelölt ív' : 'Kijelölt szakasz']); T(A ? 'Húr hossza' : 'Hossz', l, v => v > 0 && set(v, a)); T('Szög °', Math.round(a * 1.8e6 / Math.PI) / 1e4, v => set(l, v * Math.PI / 180)); T('Ív sugara', A ? (A.w > 0 ? A.r : -A.r) : 0, v => { if (!v) p.length = 2; else { const r = Math.max(l / 2, Math.abs(v)); p[2] = Math.sign(v) * Math.tan(Math.asin(l / 2 / r) / 2); } }); B.push(['addp', 'Pont a közepére']); } }
      }
      B.push(['r90', '90°'], ['mx', 'Tükrözés ↔'], ['my', 'Tükrözés ↕'], ['ctr', 'Közép a nullpontra'], ['copy', 'Másolat'], ['del', 'Törlés']);
    }
    P.innerHTML = h + `<div class="gv-f">${f.map((q, i) => (q[0] === 'sub' ? `<h4>${q[1]}</h4>` : `<label><span>${q[0]}</span><input type="text" inputmode="decimal" data-num="1" data-i="${i}" ${q[3] ? `data-x="${q[3]}"` : ''} value="${show(q[1])}"></label>`)).join('')}</div>${B.length ? `<div class="gv-b">${B.map(([k, n]) => `<button type="button" data-b="${k}">${n}</button>`).join('')}</div>` : ''}${s && s.k === 'path' && S.seg >= 0 && S.pt < 0 && !isCircle(s) ? '<p class="hint">Ív sugara: 0 egyenes, mínusz jellel a másik irányba hajlik.</p>' : ''}`;
    P.querySelectorAll('[data-i]').forEach(i => { i.onfocus = () => i.select(); i.onchange = () => { const v = num(i.value), q = f[+i.dataset.i]; if (!Number.isFinite(v)) return i.classList.add('bad'); if (!q[2] || Math.abs(v - rnd(q[1])) < 1e-9) return; keep(); q[2](v); const k = +i.dataset.i; all(); const n = P.querySelector(`[data-i="${k}"]`); if (n && dlg.contains(document.activeElement) && document.activeElement === document.body) n.focus(); }; i.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (i.dataset.x) act('scale'); else i.blur(); } }; });
    const t = P.querySelector('[data-s]'); if (t) { let k = false; t.oninput = () => { if (!k) { keep(); k = true; } s.s = t.value; info(); draw(); }; }
    P.querySelectorAll('[data-b]').forEach(b => { b.onclick = () => act(b.dataset.b); });
  }
  function act(a) {
    const b = bounds(chosen()), c = b && [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2];
    if (a === 'scale' || a === 'mvb') {
      const i = $('[data-x=dist]'), v = num(i.value), [A, B] = S.dm, l = hyp(B[0] - A[0], B[1] - A[1]); if (!(v > 0) || !(l > 1e-6)) return i.classList.add('bad');
      if (a === 'scale') { keep(); const all_ = S.sel.size ? [...S.sel] : S.list.map((_, i) => i); apply(about(A[0], A[1], v / l), all_); S.dm = [A, [A[0] + (B[0] - A[0]) * v / l, A[1] + (B[1] - A[1]) * v / l]]; }
      else { let n = 0; const N = [A[0] + (B[0] - A[0]) * v / l, A[1] + (B[1] - A[1]) * v / l], old = snapS(); for (const s of S.list) if (s.k === 'path' && !isCircle(s)) for (const p of s.p) if (hyp(p[0] - B[0], p[1] - B[1]) < 1e-3) { p[0] = N[0]; p[1] = N[1]; n++; } if (!n) return err('A B jel nem egy vonal végpontján van, ezért csak az egész rajz méretezhető.'); S.u.push(old); S.r = []; S.dm = [A, N]; }
      return all();
    }
    if (!S.sel.size) return; keep(); const s = only();
    if (a === 'del') { S.list = S.list.filter((_, i) => !S.sel.has(i)); S.sel.clear(); S.pt = S.seg = -1; } if (a === 'delp') { s.p.splice(S.pt, 1); S.pt = -1; } if (a === 'addp') { const [p, q] = segsOf(s)[S.seg], A = arcOf(p, q), m = A ? [A.x + A.r * Math.cos(A.a + A.w / 2), A.y + A.r * Math.sin(A.a + A.w / 2), Math.tan(A.w / 8)] : [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; if (A) p[2] = m[2]; s.p.splice(S.seg + 1, 0, m); S.pt = S.seg + 1; S.seg = -1; }
    if (a === 'r90') apply(about(c[0], c[1], 1, 90)); if (a === 'mx') apply([-1, 0, 0, 1, 2 * c[0], 0]); if (a === 'my') apply([1, 0, 0, -1, 0, 2 * c[1]]); if (a === 'ctr') apply([1, 0, 0, 1, -c[0], -c[1]]);
    if (a === 'copy') { const L = structuredClone(chosen()), d = Math.max(S.step || 1, 10 / S.k), n = S.list.length; S.list.push(...L.flatMap(q => move(q, [1, 0, 0, 1, d, -d]))); S.sel = new Set(S.list.map((_, i) => i).slice(n)); } all();
  }
  const err = t => { $('.be-err').textContent = t || ''; };
  function info() {
    $('[data-a=trace]').classList.toggle('hidden', !pic.p); if (S.tr && !pic.p) S.tr = null;
    dlg.querySelectorAll('[data-t].on, [data-t]').forEach(b => { if (b.tagName === 'BUTTON') { b.classList.toggle('on', b.dataset.t === S.tool && !pic.on); b.setAttribute('aria-pressed', String(b.dataset.t === S.tool && !pic.on)); } }); $('[data-a=undo]').disabled = !(pic.on ? pic.u : S.u).length; $('[data-a=redo]').disabled = !(pic.on ? pic.r : S.r).length;
    const dr = S.tool === 'line' && S.d.length > 0 && !pic.on; $('.gv-draft').hidden = !dr; $('[data-g=close]').disabled = S.d.length < 3; $('[data-g=end]').disabled = S.d.length < 2;
    $('.be-hint').textContent = pic.on ? pic.hint() : S.tr ? 'A sárga vonalak lesznek belőle. Állítsd a küszöböt, amíg a kép jól kirajzolódik.' : { sel: S.list.length ? 'Kattintás: kijelölés (Shift vagy Ctrl: több). A kijelölt húzható, a pontjai külön is. Üres helyről húzva keret.' : 'Még nincs rajz.', line: S.d.length ? 'Kattints a következő pontra. Az elsőre kattintva zárul; Enter vagy dupla kattintás: kész.' : 'Kattints a vonal első pontjára.', rect: S.d.length ? 'Kattints az átellenes sarokra.' : 'Kattints a téglalap egyik sarkára.', circ: S.d.length ? 'Kattints a kör szélére.' : 'Kattints a kör közepére.', text: 'Kattints oda, ahol a szöveg bal alsó sarka legyen.', dim: S.dm.length === 1 ? 'Most a második pontra (B).' : S.dm.length ? 'Írd be a valódi távolságot jobb oldalt.' : 'Kattints az első pontra (A).' }[S.tool];
    const bad = S.list.filter(s => s.k === 'text').map(s => badChars(s.s)).join(''), e = check(S.list, S.o), w = cutWidth(tool(), S.o.d); let t = bad ? `Ezt a jelet nem tudom gravírozni: ${bad}. ` : ''; if (!e) { const c = S.list.length && points(S.list) < 8000 ? engraveCode(S.list, S.o) : null; t += `${w ? `Vonalszélesség kb. ${show(Math.round(w * 100) / 100)} mm. ` : ''}${c ? `${c.paths} vonal, ${show(Math.round(c.len))} mm, ${c.lines.length} sor.` : ''}`; } $('.gv-info').textContent = e && S.list.length ? e : t;
    if (points(S.list) > MAXP) $('.gv-info').textContent += ' Nagy rajz: a program mellé nem mentődik el, csak amíg nyitva van az alkalmazás.'; dlg.querySelectorAll('.dlg-foot [value=ins], .dlg-foot [value=new], .dlg-foot [value=rep]').forEach(b => { b.disabled = !!e; });
  }
  const all = () => { panel(); info(); draw(); }, setTool = t => { S.tr = null; S.tool = t; S.d = []; S.dm = []; S.pt = S.seg = -1; if (t !== 'sel' && t !== 'dim') S.sel.clear(); if (pic.on) pic.mode(false); err(''); all(); };
  const add = s => { keep(); S.list.push(s); S.sel = new Set([S.list.length - 1]); S.pt = S.seg = -1; S.d = []; };
  const finish = c => { if (S.d.length > (c ? 2 : 1)) { add({ k: 'path', c: !!c, p: S.d.map(p => [p[0], p[1]]) }); S.sel.clear(); } S.d = []; all(); };
  function tap(a, b, ev) {
    if (S.tr) return; err(''); const t = ev.pointerType === 'touch' ? 20 : 9, q = snap(a, b), P = () => exact(q);
    if (S.tool === 'sel') { const n = handle(a, b, t); if (n >= 0) { S.pt = n; S.seg = -1; return all(); } const h = hit(a, b, t), m = ev.shiftKey || ev.ctrlKey || ev.metaKey; if (!h) { if (!m) S.sel.clear(); S.pt = S.seg = -1; return all(); } if (m) { if (S.sel.has(h.s)) S.sel.delete(h.s); else S.sel.add(h.s); S.seg = -1; } else { const was = S.sel.size === 1 && S.sel.has(h.s); S.sel = new Set([h.s]); S.seg = was || S.list[h.s].k === 'path' && S.list[h.s].p.length === 2 ? h.seg : -1; } S.pt = -1; return all(); }
    if (S.tool === 'line') { const f = S.d[0]; if (f && S.d.length > 2 && hyp(...px(...f).map((v, i) => v - [a, b][i])) < t + 2) return finish(true); const p = P(), l = S.d.at(-1); if (l && hyp(p[0] - l[0], p[1] - l[1]) < 1e-6) return; S.d.push(p); return all(); }
    if (S.tool === 'dim') { const p = P(); if (S.dm.length === 2) S.dm = []; S.dm.push(p); all(); if (S.dm.length === 2 && ev.pointerType !== 'touch') { const i = $('[data-x=dist]'); i.focus(); i.select(); } return; }
    if (S.tool === 'text') { const p = P(); add({ k: 'text', s: 'SZÖVEG', x: p[0], y: p[1], h: Math.max(1, Math.round(40 / S.k)), a: 0 }); S.tool = 'sel'; all(); const i = $('[data-s]'); if (i) { i.focus(); i.select(); } return; }
    const p = P(); if (!S.d.length) { S.d = [p]; return all(); } const o = S.d[0]; if (S.tool === 'rect') { if (Math.abs(p[0] - o[0]) < 1e-6 || Math.abs(p[1] - o[1]) < 1e-6) return; add({ k: 'path', c: true, p: [[o[0], o[1]], [p[0], o[1]], [p[0], p[1]], [o[0], p[1]]] }); } else { const r = hyp(p[0] - o[0], p[1] - o[1]); if (r < 1e-6) return; add(circle(o[0], o[1], rnd(r))); } all();
  }

  // ---- egér, ujj ----
  const Q = new Map(); let g = null, pin = null, last = 0; const at = e => { const r = cv.getBoundingClientRect(), z = r.width / W || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }, two = () => { const [a, b] = [...Q.values()]; return [hyp(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const zoom = (a, b, f) => { const k = Math.max(.02, Math.min(500, S.k * f)), q = back(a, b); S.k = k; S.ox = a - q[0] * k; S.oy = b + q[1] * k; draw(); };
  cv.addEventListener('wheel', e => { e.preventDefault(); const p = at(e); zoom(p[0], p[1], Math.exp(-e.deltaY * .0015)); }, { passive: false }); cv.oncontextmenu = e => e.preventDefault(); cv.addEventListener('mousedown', e => { if (e.button === 1) e.preventDefault(); });
  cv.addEventListener('pointerdown', e => {
    if (pic.on) return; if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); const p = at(e); Q.set(e.pointerId, p); cv.setPointerCapture(e.pointerId); if (Q.size === 2) { pin = two(); g = null; S.box = null; return; }
    const t = e.pointerType === 'touch', r = t ? 20 : 9; g = { p, o: p, b: e.button, k: 'pan', mv: false }; if (S.tr) return; if (!e.button && S.tool === 'sel') { const n = handle(p[0], p[1], r), h = n < 0 && hit(p[0], p[1], r); g.k = n >= 0 ? 'pt' : h ? 'mv' : t ? 'pan' : 'box'; g.n = n; g.h = h; } else if (!e.button && !t) g.k = 'none';
  });
  cv.addEventListener('pointermove', e => {
    if (pic.on) return; const p = at(e); if (Q.has(e.pointerId)) Q.set(e.pointerId, p); if (pin && Q.size === 2) { const n = two(); S.ox += n[1] - pin[1]; S.oy += n[2] - pin[2]; zoom(n[1], n[2], n[0] / (pin[0] || 1)); pin = n; return; }
    if (!g) { S.cur = snap(p[0], p[1]); $('.be-pos').textContent = `X${show(S.cur.p[0])} Y${show(S.cur.p[1])}`; cv.style.cursor = S.tool !== 'sel' ? 'crosshair' : handle(p[0], p[1], 9) >= 0 || hit(p[0], p[1], 8) ? 'move' : 'default'; return draw(); }
    if (!g.mv && hyp(p[0] - g.o[0], p[1] - g.o[1]) < (e.pointerType === 'touch' ? 10 : 4)) return; const first = !g.mv; g.mv = true;
    if (g.k === 'pan' || g.b) { S.ox += p[0] - g.p[0]; S.oy += p[1] - g.p[1]; } else if (g.k === 'box') S.box = [g.o[0], g.o[1], p[0], p[1]];
    else if (g.k === 'pt') { if (first) { keep(); S.pt = g.n; S.seg = -1; } const i = [...S.sel][0], q = snap(p[0], p[1], i).p; S.list[i].p[g.n][0] = q[0]; S.list[i].p[g.n][1] = q[1]; panel(); }
    else if (g.k === 'mv') { if (first) { keep(); if (!S.sel.has(g.h.s)) { S.sel = new Set([g.h.s]); } S.pt = S.seg = -1; g.base = S.list; g.sel = [...S.sel]; g.b0 = bounds(chosen()); } let [dx, dy] = [(p[0] - g.o[0]) / S.k, (g.o[1] - p[1]) / S.k]; if (S.step) { dx = Math.round((g.b0[0] + dx) / S.step) * S.step - g.b0[0]; dy = Math.round((g.b0[2] + dy) / S.step) * S.step - g.b0[2]; } S.list = g.base; S.sel = new Set(g.sel); apply([1, 0, 0, 1, dx, dy]); panel(); }
    g.p = p; draw();
  });
  const up = e => {
    if (!Q.has(e.pointerId)) return; Q.delete(e.pointerId); if (pin) { if (!Q.size) pin = null; return; } const q = g; g = null; if (!q) return;
    if (S.box) { const [a, b, u, v] = S.box, A = back(Math.min(a, u), Math.max(b, v)), B = back(Math.max(a, u), Math.min(b, v)), m = e.shiftKey || e.ctrlKey || e.metaKey; S.box = null; if (!m) S.sel.clear(); S.list.forEach((s, i) => { const n = bounds([s]); if (n && n[0] >= A[0] && n[1] <= B[0] && n[2] >= A[1] && n[3] <= B[1]) S.sel.add(i); }); S.pt = S.seg = -1; return all(); }
    if (q.mv || e.type === 'pointercancel') return all(); if (q.b === 2) { if (S.tool === 'line' && S.d.length) finish(false); return; } if (q.b === 1) return; const now = performance.now(); if (S.tool === 'line' && S.d.length > 1 && now - last < 320) { last = 0; return finish(false); } last = now; tap(q.o[0], q.o[1], e);
  };
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { if (!Q.size) { S.cur = null; $('.be-pos').textContent = ''; draw(); } });

  // ---- gombok, billentyűk, fájlok ----
  dlg.querySelectorAll('button[data-t]').forEach(b => { if (TOOLS.some(t => t[0] === b.dataset.t)) b.onclick = () => setTool(b.dataset.t); });
  dlg.querySelectorAll('button[data-a]').forEach(b => { b.onclick = () => { const a = b.dataset.a; if (pic.button(a)) return; if (a === 'undo') step(S.u, S.r); if (a === 'redo') step(S.r, S.u); if (a === 'fit') fit(); if (a === 'dxf') pickDxf(); if (a === 'trace') startTrace(); }; });
  $('select[data-a=step]').onchange = e => { S.step = +e.target.value; draw(); }; $('input[data-a=edge]').onchange = e => { S.edge = e.target.checked; };
  const go = () => { const l = num($('[data-g=l]').value), a = num($('[data-g=a]').value) || 0, p = S.d.at(-1); if (!(l > 0)) return $('[data-g=l]').classList.add('bad'); $('[data-g=l]').classList.remove('bad'); S.d.push([rnd(p[0] + l * Math.cos(a * Math.PI / 180)), rnd(p[1] + l * Math.sin(a * Math.PI / 180))]); all(); $('[data-g=l]').select(); };
  $('[data-g=go]').onclick = go; $('[data-g=close]').onclick = () => finish(true); $('[data-g=end]').onclick = () => finish(false); for (const k of ['l', 'a']) $(`[data-g=${k}]`).onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); setTimeout(go); } };
  dlg.addEventListener('keydown', e => {
    const inp = /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) && e.target.type !== 'checkbox', m = e.ctrlKey || e.metaKey; if (inp || pic.on) { if (inp && e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); e.stopPropagation(); e.target.blur(); } return; } const K = e.key.toLowerCase(), stop = () => { e.preventDefault(); e.stopPropagation(); };
    if (m && K === 'z') { stop(); if (S.d.length) { S.d.pop(); return all(); } if (e.shiftKey) step(S.r, S.u); else step(S.u, S.r); } else if (m && K === 'y') { stop(); step(S.r, S.u); } else if (m && K === 'a') { stop(); S.tool = 'sel'; S.sel = new Set(S.list.map((_, i) => i)); S.pt = S.seg = -1; all(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { stop(); if (S.d.length) { S.d.pop(); all(); } else act(S.pt >= 0 && only() && only().p.length > 2 ? 'delp' : 'del'); } else if (e.key === 'Enter' && S.d.length) { stop(); finish(false); }
  }, true);
  dlg.addEventListener('cancel', e => { if (e.target !== dlg || pic.on) return; if (S.d.length || S.dm.length || S.sel.size) { e.preventDefault(); e.stopImmediatePropagation(); S.d = []; S.dm = []; S.sel.clear(); S.pt = S.seg = -1; all(); } else { e.stopImmediatePropagation(); e.preventDefault(); dlg.close('cancel'); } }, true);
  async function dxf(f) {
    err(''); try {
      const q = parseDxf(decodeDxf(await f.arrayBuffer())); if (!q.list.length) throw new Error('Ebben a DXF-ben nincs gravírozható vonal.'); keep(); const n = S.list.length; S.list.push(...q.list); S.sel = new Set(q.list.map((_, i) => n + i)); S.tool = 'sel'; S.pt = S.seg = -1; S.d = []; all(); fit();
      const sk = Object.entries(q.skip).map(([k, v]) => `${k} (${v})`).join(', ');
      err([q.noUnit ? 'A fájl nem írja, milyen mértékegységben készült, mm-nek vettem. Ha nem jó, a Szélesség mezővel vagy a Méretezéssel állítsd be.' : '', sk ? 'Kihagyva: ' + sk + '.' : ''].filter(Boolean).join(' '));
    } catch (e) { err(e.message); }
  }
  function pickDxf() { const i = document.createElement('input'); i.type = 'file'; if (!matchMedia('(pointer: coarse)').matches) i.accept = '.dxf,.dwg'; i.onchange = () => i.files[0] && dxf(i.files[0]); i.click(); }
  dlg.addEventListener('drop', e => { const f = [...e.dataTransfer.files].find(f => /\.(dxf|dwg)$/i.test(f.name)); if (f) { e.preventDefault(); e.stopImmediatePropagation(); dxf(f); } }, true);

  // ---- a programba ----
  async function out(how) {
    if (check(S.list, S.o)) return; const text = engraveCode(S.list, S.o), side = 'L', neu = S.neu && { t: S.neu.t, dia: S.neu.dia, len: 60, shape: 'chamfer', param: String(S.neu.ang), tipDia: S.neu.tip }, put = () => { if (!neu) return; const L = app.millRows().filter(t => +t.t !== +neu.t && (+t.t > 0 || t.dia)); L.push(neu); app.commitMill(L); };
    if (how === 'new') {
      const used = new Set(app.tabs.L.map(d => d.name)); let n = 1; const nm = () => 'O' + String(n).padStart(4, '0'); while (used.has(nm())) n++; const blank = doc.blank ? structuredClone(doc.blank) : null, tl = structuredClone(app.millRows()), g = cleanEngrave({ list: S.list, o: S.o });
      const lines = [...text.lines]; lines.splice(lines.length - 1, 0, ...(S.o.full ? ['G91G28Z0.', 'G90'] : [])); await app.loadDoc(side, nm(), `%\n${nm()}(GRAVIR)\n${lines.join('\n')}\nM30\n%\n`, null, { machine: app.ownMachine() });
      const d = app.docs.L; d.dirty = true; if (blank && !d.blank) d.blank = blank; if (tl.length) app.commitMill(tl); put(); if (points(S.list) <= MAXP) app.setSheet({ ...sheetOf(app), grav: g }); else big.set(d, g); app.updateName(side); app.status(`Új program: ${nm()}, ${text.paths} gravírozott vonallal.`);
    } else {
      const v = doc.editor.view, D = v.state.doc, T = text.lines.join('\n'), b = how === 'rep' && block(); put();
      if (b) { const from = D.line(b[0] + 1).from; v.dispatch({ changes: { from, to: D.line(b[1] + 1).to, insert: T }, selection: { anchor: from }, scrollIntoView: true, userEvent: 'input.engrave' }); }
      else { let l = D.lineAt(v.state.selection.main.head); if (l.number === 1) for (let i = D.lines; i > 1; i--) if (/^\s*(N\d+\s*)?M(30|0?2|99)\b/.test(D.line(i).text)) { l = D.line(i - 1); break; }   // ha a kurzor még a program elején áll: a vége elé
        const e = !l.text.trim(), from = e ? l.from : l.to; v.dispatch({ changes: { from, to: l.to, insert: (e ? '' : '\n') + T }, selection: { anchor: from + (e ? 0 : 1) }, scrollIntoView: true, userEvent: 'input.engrave' }); }
      app.status(`Gravírozás ${b ? 'kicserélve' : 'beillesztve'}: ${text.paths} vonal, ${text.lines.length} sor (Ctrl+Z visszavonja).`);
    }
    await app.recalc(side, true);
  }
  const ro = new ResizeObserver(() => { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; const f = !W, dpr = devicePixelRatio || 1; if (!f) { S.ox += (w - W) / 2; S.oy += (h - H) / 2; } W = w; H = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); if (f) fit(); draw(); }); ro.observe(cv);
  try { pic0 = topPicture(app, C().simText); } catch (e) { console.warn(e); } if (!pic0) $('input[data-a=edge]').closest('label').hidden = true; toolRow(); all(); if (W) fit();
}
