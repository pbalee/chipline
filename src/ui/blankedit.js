// Nyersdarab alakja: rajzoló és ponttáblázat egy ablakban. Fekvő állásban Z jobbra, a sugár felfelé; állóban (függőleges eszterga) Z felfelé, a sugár jobbra.
import { blankLoops, blankError, blankText, parseBlank, flipBlank, ringBlank, emptyBlank, rnd } from '../cnc/blank.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const val = s => { const t = String(s).trim().replace(',', '.'); if (t === '') return 0; return /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? parseFloat(t) : NaN; };
const STEPS = [0, 0.1, 0.5, 1, 5, 10];

export function openBlankEditor(app, side) {
  const doc = app.docs[side], start = app.blankOf(side), C = () => app.theme.colors;
  const S = { b: structuredClone(start || emptyBlank()), l: 0, i: -1, draw: !start, step: 1, undo: [], redo: [], k: 4, ox: 0, oy: 0, cur: null, up: app.settings.view.blankUp?.[app.machine().id] ?? standing(app) };
  const path = pathOf(app), flat = path.flatMap(q => q.p), sides = [...new Set(path.map(q => q.s))];
  const dlg = app.dialog({
    title: 'Nyersdarab alakja', buttons: [['Alak törlése', 'none'], ['Mégse', 'cancel'], ['Kész', 'ok', true]],
    body: `<div class="be"><div class="be-l"><div class="be-bar">
        <button type="button" data-a="draw">Rajzolás</button><button type="button" data-a="ring">Henger</button>
        <button type="button" data-a="undo" aria-label="Visszavonás" title="Visszavonás (Ctrl+Z)">↶</button><button type="button" data-a="redo" aria-label="Mégis" title="Mégis (Ctrl+Y)">↷</button><button type="button" data-a="fit">Illesztés</button>
        <label>Rács <select data-a="step">${STEPS.map(v => `<option value="${v}" ${v === 1 ? 'selected' : ''}>${v ? v + ' mm' : 'szabad'}</option>`).join('')}</select></label><span class="be-pos"></span></div>
      <div class="be-cv"><canvas></canvas><p class="be-hint"></p><button type="button" class="be-rot" data-a="rot" aria-label="Elforgatás 90 fokkal" title="Elforgatás 90°-kal (fekvő vagy függőleges eszterga)"><svg class="ic"><use href="#i-rotr"/></svg>90°</button><p class="be-leg"></p></div></div>
      <div class="be-r"><div class="be-bar"><button type="button" data-a="open">Megnyitás</button><button type="button" data-a="save">Mentés</button><button type="button" data-a="flip" title="A darab átfordítása a második felfogáshoz">Megfordítás</button></div>
        <div class="be-loops"></div><div class="be-tab"></div>
        <div class="be-bar"><button type="button" data-a="add">Új pont</button><button type="button" data-a="del">Pont törlése</button></div>
        <label class="row">Az egész alak vastagítása (mm)<input type="text" inputmode="text" data-g="off"></label>
        <label class="row">Eltolás Z-ben (mm)<input type="text" inputmode="text" data-g="dz"></label>
        <p class="hint">Vékonyításhoz írj mínusz számot. A „?” azt jelöli, amit nem tudtál pontosan megmérni.</p><p class="be-err" role="alert"></p></div></div>`,
    onClose: v => { ro.disconnect(); if (v === 'ok') app.setBlank(side, S.b.loops.some(l => l.length > 2) ? S.b : start); else if (v === 'none') app.setBlank(side, null); },
  });
  dlg.classList.add('wide', 'bedlg');
  const $ = q => dlg.querySelector(q), cv = $('canvas'), ctx = cv.getContext('2d'), tab = $('.be-tab'), okB = [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === 'ok'), noneB = [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === 'none');
  noneB.style.marginRight = 'auto'; noneB.classList.toggle('hidden', !start);
  let changed = false, W = 0, H = 0;
  // elvetés előtt kérdez, ha volt változás
  const guard = async e => { if (!changed) return; e.preventDefault(); if (await app.confirm('Nyersdarab alakja', 'Elveted a rajz módosításait?')) { changed = false; dlg.close('cancel'); } };
  dlg.addEventListener('cancel', guard); [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === 'cancel').addEventListener('click', guard);

  const L = () => S.b.loops[S.l] || (S.b.loops[S.l] = []);
  const keep = () => { S.undo.push(JSON.stringify([S.b, S.l, S.i, S.draw])); if (S.undo.length > 200) S.undo.shift(); S.redo = []; changed = true; };
  const step = (from, to) => { if (!from.length) return; to.push(JSON.stringify([S.b, S.l, S.i, S.draw])); [S.b, S.l, S.i, S.draw] = JSON.parse(from.pop()); changed = true; all(); };
  const px = (d, z) => (S.up ? [S.ox + d / 2 * S.k, S.oy - z * S.k] : [S.ox + z * S.k, S.oy - d / 2 * S.k]), back = (x, y) => (S.up ? { d: 2 * (x - S.ox) / S.k, z: (S.oy - y) / S.k } : { d: 2 * (S.oy - y) / S.k, z: (x - S.ox) / S.k });
  const fit = () => {
    const P = [...blankLoops(S.b).flat().map(p => [p[0], p[1]]), ...S.b.loops.flat().map(p => [p.d / 2, p.z])]; if (P.length < 3) P.push(...flat.map(p => [p[0], p[1]])); if (!P.length) P.push([0, -60], [40, 5]);
    const z0 = Math.min(...P.map(p => p[1])), z1 = Math.max(...P.map(p => p[1])), r0 = Math.min(...P.map(p => p[0])), r1 = Math.max(...P.map(p => p[0]), r0 + 5), low = r0 < (r1 - r0) * 1.2 ? 0 : r0;
    const zz = Math.max(5, z1 - z0), rr = r1 - low, zc = (z0 + z1) / 2, rc = (low + r1) / 2; S.k = Math.max(0.05, Math.min(200, S.up ? Math.min((W - 90) / rr, (H - 70) / zz) : Math.min((W - 90) / zz, (H - 70) / rr)));
    if (S.up) { S.ox = W / 2 - rc * S.k; S.oy = H / 2 + zc * S.k; } else { S.ox = W / 2 - zc * S.k; S.oy = H / 2 + rc * S.k; } draw();
  };
  // igazítás: előbb a szomszéd pontok Ø-je és Z-je (vízszintes, függőleges vonal), aztán a rács
  const snap = (x, y, skip = -1) => {
    const q = back(x, y), P = L(), n = P.length, g = v => (S.step ? Math.round(v / S.step) * S.step : v); let d = g(Math.max(0, q.d)), z = g(q.z);
    const nb = skip >= 0 ? [P[(skip + n - 1) % n], P[(skip + 1) % n]] : S.draw && n ? [P[n - 1], P[0]] : [];
    for (const p of nb) { if (!p) continue; if (Math.abs(p.d - q.d) / 2 * S.k < 7) d = p.d; if (Math.abs(p.z - q.z) * S.k < 7) z = p.z; }
    if (q.d / 2 * S.k < 8) d = 0;
    return { d: rnd(d), z: rnd(z) };
  };
  const near = (x, y, r) => { let b = null, m = r; S.b.loops.forEach((P, l) => P.forEach((p, i) => { const q = px(p.d, p.z), e = Math.hypot(q[0] - x, q[1] - y) - (l === S.l ? 1 : 0); if (e < m) { m = e; b = { l, i }; } })); return b; };
  const edge = (x, y, r) => { let b = null, m = r; S.b.loops.forEach((P, l) => { if (P.length > 2) P.forEach((p, i) => { const a = px(p.d, p.z), c = px(P[(i + 1) % P.length].d, P[(i + 1) % P.length].z), dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))), e = Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y); if (e < m) { m = e; b = { l, i }; } }); }); return b; };

  function draw() {
    const c = C(), dpr = devicePixelRatio || 1; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.fillStyle = c.simBg1; ctx.fillRect(0, 0, W, H);
    // rács
    const g = [0.1, 0.5, 1, 5, 10, 50, 100, 500].find(v => v * S.k > 9) || 1000, c1 = back(0, 0), c2 = back(W, H), Z0 = Math.min(c1.z, c2.z), Z1 = Math.max(c1.z, c2.z), R0 = Math.max(0, Math.min(c1.d, c2.d) / 2), R1 = Math.max(c1.d, c2.d) / 2, seg = (d0, z0, d1, z1) => { const a = px(d0, z0), b = px(d1, z1), h = v => Math.round(v) + .5; ctx.moveTo(h(a[0]), h(a[1])); ctx.lineTo(h(b[0]), h(b[1])); };
    ctx.strokeStyle = c.simText; ctx.fillStyle = c.simText; ctx.font = '11px sans-serif'; ctx.lineWidth = 1;
    for (const big of [0, 1]) { const v = big ? g * 5 : g; ctx.globalAlpha = big ? 0.16 : 0.06; ctx.beginPath(); for (let z = Math.ceil(Z0 / v) * v; z <= Z1; z += v) seg(2 * R0, z, 2 * R1, z); for (let r = Math.ceil(R0 / v) * v; r <= R1; r += v) seg(2 * r, Z0, 2 * r, Z1); ctx.stroke(); }
    ctx.globalAlpha = .55; let v = g * 5; while (v * S.k < 48) v *= 2;
    for (let z = Math.ceil(Z0 / v) * v; z <= Z1; z += v) { const q = px(0, z); if (S.up) ctx.fillText('Z' + rnd(z), 4, q[1] - 3); else ctx.fillText('Z' + rnd(z), q[0] + 3, H - 6); }
    for (let r = Math.ceil(R0 / v) * v; r <= R1; r += v) { const q = px(2 * r, 0); if (S.up) { if (q[0] > 40) ctx.fillText('Ø' + rnd(2 * r), q[0] + 3, H - 6); } else if (q[1] < H - 20) ctx.fillText('Ø' + rnd(2 * r), 4, q[1] - 3); }
    ctx.globalAlpha = .8; ctx.strokeStyle = c.axis; ctx.setLineDash([12, 4, 2, 4]); ctx.beginPath(); seg(0, Z0, 0, Z1); ctx.stroke(); ctx.setLineDash([2, 4]); ctx.beginPath(); seg(2 * R0, 0, 2 * R1, 0); ctx.stroke(); ctx.setLineDash([]);
    // az alak: kitöltve, lekerekítésekkel; a megmunkált oldalak más színnel
    const pl = blankLoops(S.b), line = P => { P.forEach((p, i) => { const q = px(2 * p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); };
    if (!S.draw || L().length > 2) { ctx.globalAlpha = S.draw ? .25 : .5; ctx.fillStyle = c.simStock; ctx.beginPath(); for (const P of pl) { line(P); ctx.closePath(); } ctx.fill('evenodd'); }
    ctx.globalAlpha = 1; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    if (!S.draw) for (const m of [0, 1]) { ctx.strokeStyle = m ? c.simText : c.simRaw || '#c08a5a'; ctx.beginPath(); for (const P of pl) P.forEach((p, i) => { if ((p[2] ? 1 : 0) !== m) return; const q = P[(i + 1) % P.length], x = px(2 * p[0], p[1]), y = px(2 * q[0], q[1]); ctx.moveTo(x[0], x[1]); ctx.lineTo(y[0], y[1]); }); ctx.stroke(); }
    else { ctx.strokeStyle = c.simRaw || '#c08a5a'; ctx.beginPath(); line(L().map(p => [p.d / 2, p.z])); if (S.cur) { const q = px(S.cur.d, S.cur.z); if (L().length) ctx.lineTo(q[0], q[1]); } ctx.stroke(); }
    // a program pályája az alak fölött, hogy látszódjon, hol jár benne; két revolvernél mindkettő ugyanazon az oldalon, külön színnel
    ctx.globalAlpha = .95; ctx.lineWidth = 1.3; for (const sd of sides) { ctx.strokeStyle = sd === 'R' ? (c.arc !== c.feed ? c.arc : c.sync) : c.feed; ctx.beginPath(); for (const l of path) if (l.s === sd) l.p.forEach((p, i) => { const q = px(2 * p[0], p[1]); if (i) ctx.lineTo(q[0], q[1]); else ctx.moveTo(q[0], q[1]); }); ctx.stroke(); }
    ctx.globalAlpha = 1;
    // a megadott pontok
    const few = S.b.loops.reduce((n, l) => n + l.length, 0) < 160;
    S.b.loops.forEach((P, l) => P.forEach((p, i) => {
      const on = l === S.l && i === S.i; if (!few && !on) return; const q = px(p.d, p.z), s = on ? 6 : 4.5;
      ctx.beginPath(); if (p.q) ctx.arc(q[0], q[1], s, 0, 7); else ctx.rect(q[0] - s, q[1] - s, 2 * s, 2 * s); ctx.fillStyle = on ? c.measure : c.simBg1; ctx.fill(); ctx.lineWidth = 1.6; ctx.strokeStyle = on ? c.simText : c.measure; if (p.q) ctx.setLineDash([3, 2]); ctx.stroke(); ctx.setLineDash([]);
    }));
    const p = L()[S.i], t = S.cur && S.draw ? S.cur : p; if (t) { const q = px(t.d, t.z), s = `Ø${t.d}  Z${t.z}`; ctx.font = '12px sans-serif'; const w = ctx.measureText(s).width + 12, x = Math.max(2, Math.min(W - w - 2, q[0] + 12)), y = Math.max(2, q[1] - 30); ctx.fillStyle = c.boxBg; ctx.globalAlpha = .93; ctx.fillRect(x, y, w, 20); ctx.globalAlpha = 1; ctx.fillStyle = c.boxText; ctx.fillText(s, x + 6, y + 14); }
  }
  function table() {
    const n = S.b.loops.length, P = L();
    $('.be-loops').innerHTML = n > 1 ? `<label class="row">Kontúr<select>${S.b.loops.map((l, i) => `<option value="${i}" ${i === S.l ? 'selected' : ''}>${i + 1}. (${l.length} pont)</option>`).join('')}</select></label>` : '';
    const ls = $('.be-loops select'); if (ls) ls.onchange = () => { S.l = +ls.value; S.i = -1; all(); };
    tab.innerHTML = `<table><thead><tr><th>#</th><th>Ø</th><th>Z</th><th colspan="2">Sarok</th><th title="Nem pontosan mért">?</th></tr></thead><tbody>${P.map((p, i) => `<tr data-i="${i}" class="${i === S.i ? 'on' : ''}"><td>${i + 1}</td><td><input type="text" inputmode="decimal" enterkeyhint="next" data-f="d" value="${p.d}"></td><td><input type="text" inputmode="text" enterkeyhint="next" data-f="z" value="${p.z}"></td><td><select data-f="t" aria-label="Sarok fajtája"><option value="r">R</option><option value="c" ${p.c ? 'selected' : ''}>C</option></select></td><td><input type="text" inputmode="decimal" enterkeyhint="next" data-f="s" value="${p.r || p.c || ''}" placeholder="éles"></td><td><input type="checkbox" data-f="q" aria-label="Nem pontosan mért" ${p.q ? 'checked' : ''}></td></tr>`).join('')}</tbody></table>${P.length ? '' : '<p class="hint">Itt jelennek meg a pontok, a méreteket számmal is átírhatod.</p>'}`;
  }
  function info() {
    const e = !S.draw && S.b.loops.some(l => l.length) ? blankError(S.b) : null; $('.be-err').textContent = e || ''; okB.disabled = !!e || S.draw && L().length > 0; $('[data-a=draw]').classList.toggle('on', S.draw);
    $('[data-a=undo]').disabled = !S.undo.length; $('[data-a=redo]').disabled = !S.redo.length; $('[data-a=del]').disabled = S.i < 0; $('[data-a=add]').disabled = S.draw || L().length < 2;
    for (const k of ['save', 'flip']) $(`[data-a=${k}]`).disabled = S.draw || !!blankError(S.b);
    for (const k of ['off', 'dz']) { const i = $(`[data-g=${k}]`); if (document.activeElement !== i) i.value = S.b[k] || ''; }
    $('.be-hint').textContent = S.draw ? (L().length > 2 ? 'Az első pontra kattintva bezárul az alak.' : 'Kattints sorban a metszet sarkaira. Elég nagyjából, a pontos méretet a táblázatban átírhatod.') : S.b.loops.some(l => l.length) ? 'A pontok húzhatók. Új ponthoz kattints duplán egy vonalra.' : '';
  }
  const row = () => { tab.querySelectorAll('tr').forEach(r => r.classList.toggle('on', r.dataset.i === String(S.i))); const r = tab.querySelector('tr.on'); if (r) r.scrollIntoView({ block: 'nearest' }); };
  const all = () => { table(); info(); draw(); row(); };
  const pick = (l, i) => { const other = l !== S.l; S.l = l; S.i = i; if (other) table(); info(); draw(); row(); };
  const close = () => { keep(); S.draw = false; S.cur = null; S.i = 0; all(); };

  // ---- rajz: pontok felvétele, húzása, mozgatás, nagyítás ----
  const ptr = new Map(); let drag = null, pin = null, tapT = 0, tap = [0, 0];
  const at = e => { const r = cv.getBoundingClientRect(), z = r.width / W || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; };
  const zoom = (x, y, f) => { const k = Math.max(0.05, Math.min(400, S.k * f)); f = k / S.k; S.ox = x - (x - S.ox) * f; S.oy = y - (y - S.oy) * f; S.k = k; draw(); };
  cv.onwheel = e => { e.preventDefault(); const [x, y] = at(e); zoom(x, y, Math.exp(-e.deltaY * (e.deltaMode ? 0.05 : 0.0015))); };
  cv.oncontextmenu = e => e.preventDefault();
  cv.onpointerdown = e => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    const p = at(e); ptr.set(e.pointerId, p); cv.setPointerCapture(e.pointerId);
    if (ptr.size === 2) { const [a, b] = [...ptr.values()]; pin = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (drag && drag.kept) step(S.undo, []); drag = null; return; }
    const h = e.button === 0 && !S.draw ? near(p[0], p[1], e.pointerType === 'touch' ? 24 : 11) : null; drag = { x: p[0], y: p[1], h, moved: false, btn: e.button }; if (h) pick(h.l, h.i);
  };
  cv.onpointermove = e => {
    const p = at(e), q = back(p[0], p[1]); $('.be-pos').textContent = `Ø${Math.max(0, q.d).toFixed(1)}  Z${q.z.toFixed(1)}`;
    if (S.draw && e.pointerType !== 'touch') { S.cur = snap(p[0], p[1]); if (!drag) draw(); }
    if (!drag && !ptr.size) { cv.style.cursor = S.draw ? 'crosshair' : near(p[0], p[1], 11) ? 'move' : 'default'; return; }
    const o = ptr.get(e.pointerId); if (!o) return; ptr.set(e.pointerId, p);
    if (pin && ptr.size === 2) { const [a, b] = [...ptr.values()], n = [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; S.ox += n[1] - pin[1]; S.oy += n[2] - pin[2]; zoom(n[1], n[2], n[0] / (pin[0] || 1)); pin = n; return; }
    if (!drag) return; if (!drag.moved && Math.hypot(p[0] - drag.x, p[1] - drag.y) < 5) return;
    if (drag.h) { if (!drag.kept) { keep(); drag.kept = true; } Object.assign(L()[S.i], snap(p[0], p[1], S.i)); delete L()[S.i].m; const r = tab.querySelector('tr.on'); if (r) { r.querySelector('[data-f=d]').value = L()[S.i].d; r.querySelector('[data-f=z]').value = L()[S.i].z; } info(); draw(); }
    else { S.ox += p[0] - o[0]; S.oy += p[1] - o[1]; draw(); }
    drag.moved = true;
  };
  const up = e => {
    const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (ptr.size < 2) pin = null; const d = drag; drag = null; if (!d || !p || e.type === 'pointercancel' || d.moved || d.btn) return;
    if (S.draw) {
      const P = L(); if (P.length > 2) { const q = px(P[0].d, P[0].z); if (Math.hypot(q[0] - p[0], q[1] - p[1]) < (e.pointerType === 'touch' ? 24 : 12)) return close(); }
      const n = snap(p[0], p[1]), l = P[P.length - 1]; if (l && l.d === n.d && l.z === n.z) return; keep(); P.push(n); S.i = P.length - 1; S.cur = null; return all();
    }
    const now = performance.now(), dbl = now - tapT < 350 && Math.hypot(p[0] - tap[0], p[1] - tap[1]) < 14; tapT = dbl ? 0 : now; tap = p; if (d.h) return;
    if (dbl) { const g = edge(p[0], p[1], 14); if (g) { keep(); S.l = g.l; const n = snap(p[0], p[1]), P = L(); if (P[g.i].m) n.m = 1; P.splice(g.i + 1, 0, n); S.i = g.i + 1; return all(); } }
    if (S.i >= 0) pick(S.l, -1);
  };
  cv.onpointerup = up; cv.onpointercancel = up; cv.onpointerleave = () => { if (S.cur) { S.cur = null; draw(); } };

  // ---- táblázat ----
  tab.addEventListener('focusin', e => { const r = e.target.closest('tr[data-i]'); if (r && +r.dataset.i !== S.i) pick(S.l, +r.dataset.i); if (e.target.type === 'text') e.target.select(); });
  tab.addEventListener('click', e => { const r = e.target.closest('tr[data-i]'); if (r && !e.target.closest('input, select')) pick(S.l, +r.dataset.i); });
  tab.addEventListener('change', e => {
    const f = e.target.dataset.f, r = e.target.closest('tr[data-i]'); if (!f || !r) return; const p = L()[+r.dataset.i]; if (!p) return;
    if (f === 'q') { keep(); if (e.target.checked) p.q = 1; else delete p.q; } else {
      const s = r.querySelector('[data-f=s]'), v = val(f === 't' ? s.value : e.target.value), bad = Number.isNaN(v) || (f !== 'z' && v < 0); e.target.classList.toggle('bad', bad); if (bad) return; keep();
      if (f === 'd' || f === 'z') { p[f] = rnd(v); e.target.value = p[f]; } else { delete p.r; delete p.c; if (v) p[r.querySelector('[data-f=t]').value] = rnd(v); }
    }
    info(); draw();
  });
  dlg.addEventListener('keydown', e => {
    const f = e.target.dataset && e.target.dataset.f, inp = e.target.matches('input[type=text], select');
    if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (e.target.matches('button')) return e.target.click(); if (!f) return e.target.blur(); const A = [...tab.querySelectorAll('input[data-f=d], input[data-f=z], input[data-f=s]')], n = A[A.indexOf(e.target) + (e.shiftKey ? -1 : 1)]; if (n) n.focus(); else e.target.blur(); return; }
    if (f && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && e.target.type === 'text') { const r = tab.querySelector(`tr[data-i="${S.i + (e.key === 'ArrowDown' ? 1 : -1)}"] [data-f=${f}]`); e.preventDefault(); if (r) r.focus(); return; }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !inp) { e.preventDefault(); e.stopPropagation(); return /y/i.test(e.key) || e.shiftKey ? step(S.redo, S.undo) : step(S.undo, S.redo); }
    if (inp) return;
    if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); act('del'); }
    if (e.key === 'Escape' && S.draw && L().length) { e.preventDefault(); e.stopPropagation(); step(S.undo, S.redo); }
  }, true);
  dlg.querySelectorAll('[data-g]').forEach(i => { i.onchange = () => { const v = val(i.value); i.classList.toggle('bad', Number.isNaN(v)); if (Number.isNaN(v)) return; keep(); S.b[i.dataset.g] = rnd(v); info(); draw(); }; });

  // ---- gombok ----
  const act = async a => {
    if (a === 'draw') { if (S.draw) { if (L().length > 2) close(); return; } if (S.b.loops.some(l => l.length) && !(await app.confirm('Új rajz', 'A mostani alak helyett újat rajzolsz? (Visszavonható.)'))) return; keep(); S.b = { ...emptyBlank(), name: S.b.name }; S.l = 0; S.i = -1; S.draw = true; return all(); }
    if (a === 'ring') {
      const m = app.machine().stock || {}, A = flat, R = A.length ? Math.max(...A.map(p => p[0])) : 30, z0 = A.length ? Math.min(...A.map(p => p[1])) : -50;
      keep(); S.b = ringBlank(+m.d || rnd(Math.ceil(2 * R)), +m.di || 0, rnd(m.l ? (+m.z || 0) - m.l : Math.floor(z0)), +m.z || 0, S.b.name); S.l = 0; S.i = -1; S.draw = false; table(); info(); return fit();
    }
    if (a === 'rot') { S.up = !S.up; const v = app.settings.view; v.blankUp = { ...(v.blankUp || {}), [app.machine().id]: S.up }; app.saveSettings(); return fit(); }
    if (a === 'undo') return step(S.undo, S.redo); if (a === 'redo') return step(S.redo, S.undo); if (a === 'fit') return fit();
    if (a === 'add') { const P = L(), i = S.i < 0 ? P.length - 1 : S.i, p = P[i], q = P[(i + 1) % P.length]; keep(); const n = { d: rnd((p.d + q.d) / 2), z: rnd((p.z + q.z) / 2) }; if (p.m) n.m = 1; P.splice(i + 1, 0, n); S.i = i + 1; return all(); }
    if (a === 'del') { if (S.i < 0) return; keep(); L().splice(S.i, 1); if (!L().length && S.b.loops.length > 1) { S.b.loops.splice(S.l, 1); S.l = 0; S.i = -1; } else S.i = Math.min(S.i, L().length - 1); return all(); }
    if (a === 'flip') { keep(); S.b = flipBlank(S.b, 0); S.i = -1; table(); info(); fit(); $('.be-hint').textContent = 'Megfordítva: a legnagyobb Z most 0. Az „Eltolás Z-ben” mezővel állíthatod át.'; return; }
    if (a === 'save') { const n = (S.b.name || (doc.name || 'nyersdarab').replace(/\.[^.]*$/, '')).replace(/[^\p{L}\p{N}._ -]+/gu, '_') + '.alak'; try { const r = await app.platform.saveProgramAs(n, blankText({ ...S.b, name: S.b.name || n.replace(/\.alak$/, '') })); if (r) { S.b.name = String(r.name || n).replace(/\.alak$/i, ''); app.status('Alak mentve: ' + (r.name || n)); } } catch (e) { app.status('Mentési hiba: ' + (e.message || e)); } return; }
    if (a === 'open') { let r; try { r = await app.platform.openProgram(); if (!r) return; const b = parseBlank(r.text); keep(); S.b = { ...b, name: b.name || String(r.name || '').replace(/\.alak$/i, '') }; S.l = 0; S.i = -1; S.draw = false; table(); info(); fit(); } catch (e) { $('.be-err').textContent = `${r ? r.name + ': ' : ''}${e.message || e}`; } }
  };
  dlg.querySelectorAll('button[data-a]').forEach(b => { b.onclick = () => act(b.dataset.a); }); $('select[data-a=step]').onchange = e => { S.step = +e.target.value; };
  let first = true; const ro = new ResizeObserver(() => { const q = cv.parentElement, w = q.clientWidth, h = q.clientHeight; if (!w || !h) return; const dpr = devicePixelRatio || 1; if (!first) { S.ox += (w - W) / 2; S.oy += (h - H) / 2; } W = w; H = h; cv.width = w * dpr; cv.height = h * dpr; if (first) { first = false; fit(); } else draw(); }); ro.observe(cv.parentElement);
  if (sides.length > 1) { const c = C(); $('.be-leg').innerHTML = `<span style="color:${c.feed}">Bal revolver pályája</span><span style="color:${c.arc !== c.feed ? c.arc : c.sync}">Jobb revolver pályája</span>`; }
  table(); info(); return dlg;
}
// a gép állása: függőleges esztergánál állva rajzol
const standing = app => !app.isMill() && app.homeView() === 'v';
// a program előtoló mozgásai háttérnek: { s: oldal, p: [[r, z], …] }; a sugár mindkét revolvernél pozitív, így a két pálya egymásra kerül
function pathOf(app) {
  const tl = app.timeline, out = []; if (!tl) return out;
  for (const s of Object.keys(tl.ch)) for (const e of tl.ch[s].res.trace) for (const g of e.segs) {
    if (g.type !== 'feed' && g.type !== 'arc') continue; if (g.pp) { out.push({ s, p: g.pp.map(p => [Math.hypot(p[0], p[1]), p[2]]) }); continue; }   // marón: sugár és Z a darab tengelyéhez képest
    const P = []; if (g.type === 'arc') { const n = Math.max(2, Math.ceil(Math.abs(g.sweep) / 0.12)); for (let i = 0; i <= n; i++) { const a = g.a0 + g.sweep * i / n; P.push([Math.abs(g.c.r + g.rad * Math.cos(a)), g.c.z + g.rad * Math.sin(a)]); } } else P.push([Math.abs(g.from.r), g.from.z], [Math.abs(g.to.r), g.to.z]);
    out.push({ s, p: P });
  }
  return out;
}
