// Alakos esztergalapka rajzolása: zárt körvonal a programozott (bemérési) ponthoz képest, sarokrádiuszokkal; pontok kattintással, húzással vagy a táblázatban.
// A rajz úgy áll, ahogy a gépen: a map ugyanaz a leképezés, mint a szerszámtábla képein. Belül pont: [sugárirány, tengelyirány, sarokrádiusz], valódi mm.
import { toolImage, IMG_BTNS, IMG_BAR, IMG_TOOL } from './blankimg.js';
import { toolShape, roundPoly, polyError, POSES } from '../cnc/lathetool.js';
const rnd = v => Math.round(v * 1000) / 1000, num = s => { const t = String(s).trim().replace(',', '.'); return /^-?(\d+(\.\d*)?|\.\d+)$/.test(t) ? parseFloat(t) : NaN; };
const STEPS = [0, 0.1, 0.5, 1, 5], START = [[0, 0, 0.3], [0, 6, 0.3], [12, 6, 0], [12, 0, 0]];

// új pont a zárt körvonal legközelebbi oldalára
export function insertPoint(P, p) {
  const Q = P.map(q => [...q]), n = Q.length, l = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]); if (n < 3) { Q.push([...p]); return { P: Q, i: n }; }
  let b = 0, m = Infinity; for (let i = 0; i < n; i++) { const c = Q[(i + 1) % n], v = l(Q[i], p) + l(p, c) - l(Q[i], c); if (v < m - 1e-9) { m = v; b = i; } } Q.splice(b + 1, 0, [...p]); return { P: Q, i: b + 1 };
}
// a b pont távolsága a-tól a k irányban v legyen; a vele egy vonalban lévő szomszédai vele mennek
export function moveTo(P, a, b, k, v) {
  if (!(v >= 0) || a === b) return null; const Q = P.map(q => [...q]), n = Q.length, old = Q[b][k], to = rnd(Q[a][k] + (old < Q[a][k] ? -1 : 1) * v);
  for (const s of [1, -1]) for (let i = (b + s + n) % n; i !== a && i !== b && Q[i][k] === old; i = (i + s + n) % n) Q[i][k] = to; Q[b][k] = to; return Q;
}

export function openInsert(app, { title, def, map, done }) {
  const pose = POSES[def.pose] || POSES.ko, sr = pose.sr || 1, sz = pose.sz || 1, flip = P => P.map(p => [rnd(p[0] * sr) || 0, rnd(p[1] * sz) || 0, p[2] || 0]);
  const S = { P: flip(Array.isArray(def.pts) && def.pts.length > 2 ? def.pts : START), i: -1, k: 10, ox: 0, oy: 0, step: 0.5, u: [], r: [], cur: null, dim: null };
  const m0 = map([1, 0]), m1 = map([0, 1]), vert = Math.abs(m1[1]) > .5;   // vert: a Z függőleges a képernyőn
  const d = app.dialog({
    title: `${title}: alakos lapka rajza`, buttons: [['Mégse', 'cancel'], ['Kész', 'ok', true]],
    body: `<div class="tp"><div class="tp-l"><div class="be-bar"><button type="button" data-a="new">Új rajz</button><button type="button" data-a="undo" aria-label="Visszavonás" title="Visszavonás (Ctrl+Z)">↶</button><button type="button" data-a="redo" aria-label="Mégis" title="Mégis (Ctrl+Y)">↷</button><button type="button" data-a="fit">Illesztés</button><button type="button" data-a="dim" aria-pressed="false" title="Két pont távolságának beírása">Méretezés</button>${IMG_BTNS}<button type="button" data-a="zero" title="A kijelölt pont lesz a programozott pont">Bemérés ide</button><button type="button" data-a="mir" title="Tükrözés Z irányban">Tükrözés</button><label>Rács <select>${STEPS.map(v => `<option value="${v}" ${v === S.step ? 'selected' : ''}>${v ? String(v).replace('.', ',') + ' mm' : 'szabad'}</option>`).join('')}</select></label><span class="be-pos"></span></div>${IMG_BAR}<div class="tp-cv"><canvas></canvas><p class="be-hint"></p>${IMG_TOOL}</div><div class="be-bar tp-dim" hidden><label>X irányban<input type="text" inputmode="decimal" enterkeyhint="done" data-m="0"></label><label>Z irányban<input type="text" inputmode="decimal" enterkeyhint="done" data-m="1"></label><button type="button" data-a="swap">Másik mozogjon</button></div></div><div class="tp-r"><div class="tp-t"></div><p class="hint">A kereszt a programozott pont (X0 Z0). A méretek valódi mm-ben vannak, az X is, nem átmérőben. Az R a sarok lekerekítése.</p><p class="be-err" role="alert"></p></div></div>`,
    onClose: v => { ro.disconnect(); if (v === 'ok' && !polyError(S.P)) done(flip(S.P)); },
  });
  d.classList.add('wide', 'tpdlg');
  const $ = q => d.querySelector(q), T = $('.tp-t'), B = $('.dlg-foot button.primary'), cv = $('canvas'), x = cv.getContext('2d'); let W = 0, H = 0;
  const pic = toolImage({ app, dlg: d, cv, S, doc: app.docs[app.focusSide()], slot: `K${title}`, size: () => [W, H], draw: () => draw(), fit: () => fit(), changed: () => { info(); draw(); },
    spot: { hint: 'Kattints egy ismert pontra, például arra, amit bemérsz.', html: '<label>X <input type="text" inputmode="text" data-num="1" data-t="a" value="0"></label><label>Z <input type="text" inputmode="text" data-num="1" data-t="b" value="0"></label>', at: (a, b) => [m0[0] * a + m1[0] * b, -(m0[1] * a + m1[1] * b)] } });
  const px = (a, b) => [S.ox + S.k * (m0[0] * a + m1[0] * b), S.oy + S.k * (m0[1] * a + m1[1] * b)], back = (u, v) => { const p = (u - S.ox) / S.k, q = (v - S.oy) / S.k; return [m0[0] * p + m0[1] * q, m1[0] * p + m1[1] * q]; }, J = JSON.stringify;
  const keep = img => { S.u.push(J([S.P, S.i, img ? pic.at() : null])); if (S.u.length > 200) S.u.shift(); S.r = []; }, step = (a, b) => { if (!a.length) return; const q = JSON.parse(a.pop()); b.push(J([S.P, S.i, q[2] ? pic.at() : null])); [S.P, S.i] = q; if (q[2]) pic.at(q[2]); all(); };
  const fit = () => { if (!W) return; const Q = [...[...S.P, [0, 0]].map(p => map([p[0], p[1]])), ...(pic.on || S.P.length < 3 ? pic.bounds().map(p => [p[1], -p[0]]) : [])], X = Q.map(p => p[0]), Y = Q.map(p => p[1]), a = Math.min(...X), b = Math.max(...X), c = Math.min(...Y), e = Math.max(...Y); S.k = Math.max(.02, Math.min(200, (W - 110) / Math.max(4, b - a), (H - 110) / Math.max(4, e - c))); S.ox = W / 2 - (a + b) / 2 * S.k; S.oy = H / 2 - (c + e) / 2 * S.k; draw(); };
  // igazítás a többi pont és a programozott pont vonalához, aztán a rácshoz
  const snap = (u, v, skip = -1) => { const q = back(u, v), g = w => (S.step ? Math.round(w / S.step) * S.step : w), o = [g(q[0]), g(q[1])]; [[0, 0], ...S.P].forEach((p, i) => { if (i - 1 === skip) return; for (const k of [0, 1]) if (Math.abs(p[k] - q[k]) * S.k < 6) o[k] = p[k]; }); return [rnd(o[0]) || 0, rnd(o[1]) || 0]; };
  const near = (u, v, r) => { let n = -1, m = r; S.P.forEach((p, i) => { const q = px(p[0], p[1]), e = Math.hypot(q[0] - u, q[1] - v); if (e < m) { m = e; n = i; } }); return n; }, f$ = v => String(rnd(v)).replace('.', ',');
  function draw() {
    if (!W) return; const c = app.theme.colors, dpr = devicePixelRatio || 1, hp = v => Math.round(v) + .5; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; x.fillStyle = c.simBg1; x.fillRect(0, 0, W, H); if (pic.shown) pic.paint(x);
    const g = [.1, .5, 1, 5, 10, 50].find(v => v * S.k > 8) || 100; x.strokeStyle = x.fillStyle = c.simText; x.lineWidth = 1; x.font = '11px sans-serif';
    for (const big of [0, 1]) { const w = (big ? g * 5 : g) * S.k; x.globalAlpha = big ? .16 : .06; x.beginPath(); for (let u = S.ox % w; u < W; u += w) { x.moveTo(hp(u), 0); x.lineTo(hp(u), H); } for (let v = S.oy % w; v < H; v += w) { x.moveTo(0, hp(v)); x.lineTo(W, hp(v)); } x.stroke(); }
    // a szár halványan, hogy látszódjon, merre van
    const P = S.P, ok = !polyError(P), path = q => { x.beginPath(); q.forEach((p, i) => { const s = px(p[0], p[1]); if (i) x.lineTo(...s); else x.moveTo(...s); }); x.closePath(); };
    if (ok) { const t = toolShape({ ...def, shape: 'P', pts: flip(P) }); if (t && t.shank) { path(t.shank); x.globalAlpha = .28; x.fillStyle = c.simHolder || c.axis; x.fill(); } }
    if (P.length > 1) { path(P.length > 2 ? roundPoly(P) : P); x.globalAlpha = pic.shown ? .16 : .4; x.fillStyle = c.tool; if (P.length > 2) x.fill(); x.globalAlpha = 1; x.strokeStyle = c.tool; x.lineWidth = 2; x.lineJoin = 'round'; x.stroke(); if (P.some(p => p[2])) { path(P); x.globalAlpha = .35; x.lineWidth = 1; x.setLineDash([3, 4]); x.stroke(); x.setLineDash([]); } }
    // programozott pont, irányok
    const o = [S.ox, S.oy], arrow = (m, l) => { const e = [o[0] + m[0] * 46, o[1] + m[1] * 46]; x.beginPath(); x.moveTo(...o); x.lineTo(...e); x.moveTo(e[0] - m[0] * 7 - m[1] * 4, e[1] - m[1] * 7 - m[0] * 4); x.lineTo(...e); x.lineTo(e[0] - m[0] * 7 + m[1] * 4, e[1] - m[1] * 7 + m[0] * 4); x.stroke(); x.fillText(l, e[0] + (m[0] ? m[0] * 6 - (m[0] < 0 ? 14 : 0) : 6), e[1] + (m[1] ? m[1] * 6 + (m[1] > 0 ? 8 : 0) : -6)); };
    x.globalAlpha = 1; x.strokeStyle = x.fillStyle = c.zero; x.lineWidth = 1.5; x.font = 'bold 12px sans-serif'; arrow(m0, 'X+'); arrow(m1, 'Z+'); x.beginPath(); x.arc(...o, 7, 0, 7); x.stroke();
    if (pic.on) return pic.overlay(x);
    const M = S.dim, A = M && P[M.a], Z = M && M.b >= 0 && P[M.b];
    if (A) {
      const a = px(A[0], A[1]), mark = (q, l) => { x.globalAlpha = 1; x.strokeStyle = c.zero; x.lineWidth = 2; x.beginPath(); x.arc(q[0], q[1], 10, 0, 7); x.stroke(); x.fillStyle = c.simText; x.font = 'bold 12px sans-serif'; x.fillText(l, q[0] + 13, q[1] - 9); }; mark(a, 'A');
      if (Z) {
        const b = px(Z[0], Z[1]), right = Math.min(W - 26, Math.max(a[0], b[0]) + 44), low = Math.min(H - 26, Math.max(a[1], b[1]) + 34), dx = Math.abs(Z[0] - A[0]), dz = Math.abs(Z[1] - A[1]), h = vert ? dz : dx, w = vert ? dx : dz; mark(b, 'B'); x.strokeStyle = c.measure; x.lineWidth = 1.2; x.beginPath();
        if (h > 0) { for (const q of [a, b]) { x.moveTo(q[0], q[1]); x.lineTo(right + 5, q[1]); } x.moveTo(right, a[1]); x.lineTo(right, b[1]); } if (w > 0) { for (const q of [a, b]) { x.moveTo(q[0], q[1]); x.lineTo(q[0], low + 5); } x.moveTo(a[0], low); x.lineTo(b[0], low); } x.stroke();
        const txt = (s, u, v) => { x.font = '12px sans-serif'; const m = x.measureText(s).width + 10; u = Math.max(2, Math.min(W - m - 2, u - m / 2)); x.globalAlpha = .93; x.fillStyle = c.boxBg; x.fillRect(u, v - 9, m, 18); x.globalAlpha = 1; x.fillStyle = c.boxText; x.fillText(s, u + 5, v + 4); }; if (h > 0) txt(f$(h), right, (a[1] + b[1]) / 2); if (w > 0) txt(f$(w), (a[0] + b[0]) / 2, low);
      }
    }
    if (S.cur && near(S.cur.a, S.cur.b, 11) < 0) { const q = insertPoint(P, S.cur.n), n = q.P.length, a = px(...S.cur.n); x.globalAlpha = .9; x.strokeStyle = c.measure; x.lineWidth = 1.3; x.setLineDash([5, 4]); x.beginPath(); if (n > 1) for (const k of n > 2 ? [q.i - 1, q.i + 1] : [q.i - 1]) { const e = q.P[(k + n) % n]; x.moveTo(...px(e[0], e[1])); x.lineTo(...a); } x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(...a, 4, 0, 7); x.stroke(); }
    x.globalAlpha = 1; P.forEach((p, i) => { const q = px(p[0], p[1]), on = i === S.i, s = on ? 6 : 4.5; x.fillStyle = on ? c.measure : c.simBg1; x.strokeStyle = on ? c.simText : c.measure; x.lineWidth = 1.6; x.beginPath(); x.rect(q[0] - s, q[1] - s, 2 * s, 2 * s); x.fill(); x.stroke(); });
    const s = P[S.i]; if (s) { const q = px(s[0], s[1]), l = `X${f$(s[0])}  Z${f$(s[1])}`; x.font = '12px sans-serif'; const w2 = x.measureText(l).width + 12, a = Math.max(2, Math.min(W - w2 - 2, q[0] + 12)), b = Math.max(2, q[1] - 30); x.fillStyle = c.boxBg; x.globalAlpha = .93; x.fillRect(a, b, w2, 20); x.globalAlpha = 1; x.fillStyle = c.boxText; x.fillText(l, a + 6, b + 14); }
  }
  const info = () => {
    const e = polyError(S.P); B.disabled = !!e; $('.be-err').textContent = e && S.P.length > 2 ? e : ''; $('[data-a=undo]').disabled = !(pic.on ? pic.u : S.u).length; $('[data-a=redo]').disabled = !(pic.on ? pic.r : S.r).length; $('[data-a=zero]').disabled = !S.P[S.i]; $('[data-a=mir]').disabled = !S.P.length;
    const two = !!S.dim && S.dim.b >= 0, bar = $('.tp-dim'), db = $('[data-a=dim]'); bar.hidden = !S.dim; bar.inert = !two; db.classList.toggle('on', !!S.dim); db.setAttribute('aria-pressed', String(!!S.dim)); db.disabled = S.P.length < 2 && !S.dim;
    bar.querySelectorAll('input').forEach(i => { if (!two) i.value = ''; else if (document.activeElement !== i) { i.value = rnd(Math.abs(S.P[S.dim.a][+i.dataset.m] - S.P[S.dim.b][+i.dataset.m])); i.classList.remove('bad'); } });
    $('.be-hint').textContent = pic.on ? pic.hint() : S.dim ? (S.dim.a < 0 ? 'Méretezés: válaszd ki az első pontot (A).' : !two ? 'Most a másodikat (B).' : 'Írd be a távolságot. A B pont mozdul.') : S.P.length < 3 ? 'Kattints végig a lapka körvonalának sarkain. A kereszt a programozott pont.' : matchMedia('(pointer: coarse)').matches ? 'Koppintás: új pont. Pont: húzd. Két ujj: nagyítás.' : 'Kattintás: új pont a legközelebbi oldalon. A pontok húzhatók, a Delete törli a kijelöltet.';
  };
  const table = () => {
    T.innerHTML = `<table><tr><th>#</th><th>X</th><th>Z</th><th>R</th><th></th></tr>${S.P.map((p, i) => `<tr data-r="${i}" class="${i === S.i ? 'on' : ''}"><td>${i + 1}</td>${[0, 1, 2].map(k => `<td><input type="text" inputmode="${k < 2 ? 'text' : 'decimal'}" enterkeyhint="next" data-i="${i}" data-k="${k}" value="${k === 2 && !p[2] ? '' : p[k]}" ${k === 2 ? 'placeholder="0"' : ''}></td>`).join('')}<td><button type="button" data-x="${i}" aria-label="Pont törlése">×</button></td></tr>`).join('')}</table>`;
    T.querySelectorAll('input').forEach(i => {
      i.oninput = () => { const k = +i.dataset.k, v = k === 2 && !i.value.trim() ? 0 : num(i.value), bad = Number.isNaN(v) || k === 2 && v < 0; i.classList.toggle('bad', bad); if (bad) return; if (!i.dataset.kept) { keep(); i.dataset.kept = '1'; } S.P[+i.dataset.i][k] = rnd(v); info(); draw(); };
      i.onfocus = () => { delete i.dataset.kept; S.i = +i.dataset.i; row(); info(); draw(); i.select(); };
    });
    T.querySelectorAll('[data-x]').forEach(b => { b.onclick = () => del(+b.dataset.x); });
  };
  const row = () => { T.querySelectorAll('tr[data-r]').forEach(r => r.classList.toggle('on', +r.dataset.r === S.i)); const r = T.querySelector('tr.on'); if (r) r.scrollIntoView({ block: 'nearest' }); };
  const all = () => { if (S.dim && S.dim.a >= 0 && !(S.P[S.dim.a] && (S.dim.b < 0 || S.P[S.dim.b]))) S.dim = { a: -1, b: -1 }; table(); info(); draw(); row(); };
  const del = i => { if (!S.P[i]) return; keep(); S.P.splice(i, 1); if (S.dim) S.dim = { a: -1, b: -1 }; S.i = Math.min(i, S.P.length - 1); all(); };
  const act = a => { if (pic.button(a)) return;
    if (a === 'undo') step(S.u, S.r); else if (a === 'redo') step(S.r, S.u); else if (a === 'fit') fit(); else if (a === 'dim') { S.dim = S.dim ? null : { a: -1, b: -1 }; S.cur = null; info(); draw(); } else if (a === 'swap') { S.dim = { a: S.dim.b, b: S.dim.a }; S.i = S.dim.b; info(); row(); draw(); } else if (a === 'new') { if (!S.P.length) return; keep(); S.dim = null; S.P = []; S.i = -1; all(); }
    else if (a === 'zero') { const p = S.P[S.i]; if (!p) return; keep(true); const [u, v] = p; { const g = map([u, v]); pic.move(-g[0], g[1]); } S.P = S.P.map(q => [rnd(q[0] - u) || 0, rnd(q[1] - v) || 0, q[2]]); const s = px(u, v); S.ox = s[0]; S.oy = s[1]; all(); } else if (a === 'mir') { keep(); S.P = S.P.map(q => [q[0], -q[1] || 0, q[2]]); all(); fit(); }
  };
  d.querySelectorAll('button[data-a]').forEach(b => { b.onclick = () => act(b.dataset.a); }); $('select').onchange = e => { S.step = +e.target.value; };
  // ---- rajz ----
  const ptr = new Map(); let drag = null, pin = null; const at = e => { const r = cv.getBoundingClientRect(), z = r.width / W || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }, two = () => { const [a, b] = [...ptr.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const zoom = (a, b, f) => { const k = Math.max(.3, Math.min(800, S.k * f)); f = k / S.k; S.ox = a - (a - S.ox) * f; S.oy = b - (b - S.oy) * f; S.k = k; draw(); };
  cv.onwheel = e => { e.preventDefault(); zoom(...at(e), Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0015))); }; cv.oncontextmenu = e => e.preventDefault(); cv.addEventListener('touchend', e => e.preventDefault());
  cv.onpointerdown = e => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); const p = at(e); ptr.set(e.pointerId, p); cv.setPointerCapture(e.pointerId); S.cur = null;
    if (ptr.size === 2) { if (drag && drag.kept) step(S.u, []); drag = null; pin = two(); return; } const i = e.button ? -1 : near(p[0], p[1], e.pointerType === 'touch' ? 24 : 11); drag = { x: p[0], y: p[1], i, btn: e.button }; if (i >= 0) { S.i = i; row(); info(); draw(); }
  };
  cv.onpointermove = e => {
    const p = at(e), q = back(...p); $('.be-pos').textContent = `X${q[0].toFixed(1)}  Z${q[1].toFixed(1)}`;
    if (!ptr.size) { const on = near(p[0], p[1], 11) >= 0; cv.style.cursor = S.dim ? (on ? 'pointer' : 'default') : on ? 'move' : 'crosshair'; S.cur = e.pointerType === 'touch' || on || S.dim ? null : { a: p[0], b: p[1], n: snap(...p) }; return draw(); }
    const o = ptr.get(e.pointerId); if (!o) return; ptr.set(e.pointerId, p); if (pin && ptr.size === 2) { const n = two(); S.ox += n[1] - pin[1]; S.oy += n[2] - pin[2]; zoom(n[1], n[2], n[0] / (pin[0] || 1)); pin = n; return; }
    if (!drag || !drag.moved && Math.hypot(p[0] - drag.x, p[1] - drag.y) < 5) return;
    if (drag.i >= 0) { if (!drag.kept) { keep(); drag.kept = true; } const i = drag.i, n = snap(p[0], p[1], i); S.P[i] = [n[0], n[1], S.P[i][2]]; T.querySelectorAll(`input[data-i="${i}"]`).forEach(f => { if (+f.dataset.k < 2) f.value = S.P[i][+f.dataset.k]; }); info(); draw(); } else { S.ox += p[0] - o[0]; S.oy += p[1] - o[1]; draw(); }
    drag.moved = true;
  };
  $('.tp-dim').querySelectorAll('input').forEach(f => { f.onfocus = () => f.select(); f.onchange = () => { const m = S.dim, Q = m && m.b >= 0 ? moveTo(S.P, m.a, m.b, +f.dataset.m, num(f.value)) : null; f.classList.toggle('bad', !Q); if (!Q || J(Q) === J(S.P)) return; keep(); S.P = Q; all(); }; });
  const up = e => {
    const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (ptr.size < 2) pin = null; const g = drag; drag = null; if (!g || !p || g.moved || g.btn || e.type === 'pointercancel') return;
    if (S.dim) { if (g.i < 0) return; if (S.dim.a < 0 || S.dim.b >= 0) S.dim = { a: g.i, b: -1 }; else if (S.dim.a !== g.i) S.dim.b = g.i; info(); draw(); return; } if (g.i >= 0) return; const q = insertPoint(S.P, [...snap(...p), 0]); keep(); S.P = q.P; S.i = q.i; all();
  };
  cv.onpointerup = up; cv.onpointercancel = up; cv.onpointerleave = () => { if (S.cur) { S.cur = null; draw(); } };
  d.addEventListener('keydown', e => {
    const inp = e.target.matches('input, select'); if (e.key === 'Enter' && e.target.matches('.tp-dim input')) { e.preventDefault(); e.stopPropagation(); e.target.dispatchEvent(new Event('change', { bubbles: true })); e.target.select(); return; } if (e.key === 'Escape' && S.dim) { e.preventDefault(); e.stopPropagation(); return act('dim'); }
    if (e.key === 'Enter' && e.target.matches('.tp-t input')) { e.preventDefault(); e.stopPropagation(); const A = [...T.querySelectorAll('input')], n = A[A.indexOf(e.target) + 1]; if (n) n.focus(); else e.target.blur(); return; }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !inp) { e.preventDefault(); e.stopPropagation(); return act(/y/i.test(e.key) || e.shiftKey ? 'redo' : 'undo'); } if (!inp && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); del(S.i); }
  }, true);
  let first = true; const ro = new ResizeObserver(() => { const q = cv.parentElement, w = q.clientWidth, h = q.clientHeight, dpr = devicePixelRatio || 1; if (!w || !h) return; if (!first) { S.ox += (w - W) / 2; S.oy += (h - H) / 2; } W = w; H = h; cv.width = w * dpr; cv.height = h * dpr; if (first) { first = false; fit(); } else draw(); }); ro.observe(cv.parentElement);
  all(); return d;
}
