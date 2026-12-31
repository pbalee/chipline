// Alakos maró profilja: rajzolva (pontok kattintással, húzással) és táblázatban, a csúcstól a szár felé. A rajz a tengelyre tükrözött, elég az egyik oldalt rajzolni.
import { parseProfile, toolProfile, guessMillTool, parseSingle, singleText, singleBody } from '../cnc/millstock.js';
import { toolImage, IMG_BTNS, IMG_BAR, IMG_TOOL } from './blankimg.js';
const num = s => { const t = String(s).trim().replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN; }, numH = s => { const t = String(s).trim().replace(',', '.').replace('−', '-'); return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : NaN; }, rnd = v => Math.round(v * 1000) / 1000;
const STEPS = [0, 0.1, 0.5, 1, 5], E = 1e-9;

// új pont [Ø, magasság] helye a profilban: a magasság a szár felé nem csökkenhet. A 0 a bemérési pont, alatta mínusz
export function addPoint(P, n) {
  const Q = P.map(p => [...p]); if (!Q.length) return { P: [[...n]], i: 0 };
  const len = (a, b) => (a && b ? Math.hypot((a[0] - b[0]) / 2, a[1] - b[1]) : 0), cand = []; for (let i = 0; i <= Q.length; i++) if ((!i || Q[i - 1][1] <= n[1] + E) && (i === Q.length || n[1] <= Q[i][1] + E)) cand.push(i);
  let best = cand[0], m = Infinity; for (const i of cand) { const v = len(Q[i - 1], n) + len(n, Q[i]) - len(Q[i - 1], Q[i]); if (v < m - E) { m = v; best = i; } }
  Q.splice(best, 0, [...n]); return { P: Q, i: best };
}
export const profileOk = P => P.length > 1 && P.every((p, i) => p[0] >= 0 && (!i || p[1] >= P[i - 1][1])) && P.some(p => p[0] > 0) && P[P.length - 1][1] > P[0][1];
// a táblázatba írt magasság szerint a helyére teszi a pontot (lentről felfelé)
export function sortPoint(P, i) { const Q = P.map(p => [...p]), [n] = Q.splice(i, 1); let k = i; while (k > 0 && Q[k - 1][1] > n[1]) k--; while (k < Q.length && Q[k][1] < n[1]) k++; Q.splice(k, 0, n); return { P: Q, i: k }; }

// két pont távolsága: h függőlegesen, w vízszintesen (valódi mm; opp: a b pont a tükrözött oldalon van)
export const gap = (P, a, b, opp) => ({ h: rnd(Math.abs(P[a][1] - P[b][1])), w: rnd(opp ? (P[a][0] + P[b][0]) / 2 : Math.abs(P[a][0] - P[b][0]) / 2) });
// új távolság: magasságnál a felső pont és minden fölötte lévő együtt mozog; vízszintesen a b pont és a vele egy hengeren lévő szomszédai. null: nem lehet
export function setGap(P, a, b, { h, w, opp }) {
  const Q = P.map(p => [...p]);
  if (h !== undefined) { const k = Math.max(a, b), v = h - Math.abs(P[a][1] - P[b][1]); if (h < 0) return null; for (let i = k; i < Q.length; i++) Q[i][1] = rnd(Q[i][1] + v); for (let i = 1; i < Q.length; i++) if (Q[i][1] < Q[i - 1][1]) return null; }
  if (w !== undefined) {
    const s = P[b][0] < P[a][0] ? -1 : 1, n = opp ? 2 * w - P[a][0] : P[a][0] + s * 2 * w, d = P[b][0]; if (w < 0 || n < 0) return null;
    for (const s2 of [-1, 1]) for (let i = b + s2; i !== a && P[i] && P[i][0] === d; i += s2) Q[i][0] = rnd(n); Q[b][0] = rnd(n);
  }
  return Q;
}

// két pont közti méret rajza: A és B jel, méretvonalak jobbra (h) és alul (w); mid: ettől balra a jel is a bal oldalra kerül
export function drawDim(x, c, W, H, mid, a, b, g) {
  const mark = (q, l) => { x.globalAlpha = 1; x.strokeStyle = c.zero; x.lineWidth = 2; x.beginPath(); x.arc(q[0], q[1], 10, 0, 7); x.stroke(); x.fillStyle = c.simText; x.font = 'bold 12px sans-serif'; x.fillText(l, q[0] + (q[0] < mid ? -22 : 14), q[1] + 4); }; mark(a, 'A'); if (!b) return;
  const right = Math.min(W - 26, Math.max(a[0], b[0], mid) + 44), low = Math.min(H - 24, Math.max(a[1], b[1]) + 30), txt = (s, u, v) => { x.font = '12px sans-serif'; const m = x.measureText(s).width + 10; u = Math.max(2, Math.min(W - m - 2, u - m / 2)); x.globalAlpha = .93; x.fillStyle = c.boxBg; x.fillRect(u, v - 9, m, 18); x.globalAlpha = 1; x.fillStyle = c.boxText; x.fillText(s, u + 5, v + 4); }, tip = (u, v, i, j) => { x.moveTo(u + i * 7 - j * 3, v + j * 7 - i * 3); x.lineTo(u, v); x.lineTo(u + i * 7 + j * 3, v + j * 7 + i * 3); };
  mark(b, 'B'); x.strokeStyle = c.measure; x.lineWidth = 1.2; x.beginPath();
  if (g.h > 0) { for (const q of [a, b]) { x.moveTo(q[0], q[1]); x.lineTo(right + 5, q[1]); } const u = Math.min(a[1], b[1]), v = Math.max(a[1], b[1]); x.moveTo(right, u); x.lineTo(right, v); tip(right, u, 0, 1); tip(right, v, 0, -1); }
  if (g.w > 0) { for (const q of [a, b]) { x.moveTo(q[0], q[1]); x.lineTo(q[0], low + 5); } const u = Math.min(a[0], b[0]), v = Math.max(a[0], b[0]); x.moveTo(u, low); x.lineTo(v, low); tip(u, low, 1, 0); tip(v, low, -1, 0); }
  x.stroke(); const f = v => String(v).replace('.', ','); if (g.h > 0) txt(f(g.h), right, (a[1] + b[1]) / 2); if (g.w > 0) txt(f(g.w), (a[0] + b[0]) / 2, low);
}

// a táblában megadott szerszám (fúró, gömb, letörő…) alakja profilként: ebből indul a rajzolás. [[Ø, magasság], …], fölül egy hengeres szakasszal
export function startProfile(t) {
  const D = parseFloat(t.dia) || 0; if (!(D > 0)) return null; const P = toolProfile({ dia: D, shape: t.shape === 'form' ? 'flat' : t.shape || 'flat', param: t.param, tipDia: parseFloat(t.tipDia) || 0 }).map(p => [rnd(p[1] * 2), rnd(p[0])]);
  const h = P[P.length - 1][1]; P.push([D, rnd(h + D)]); return P;
}
export const profileText = P => P.map(q => `${q[0]}x${q[1]}`).join(' ');

// note: a szerszám neve a programban; ha még nincs profil, abból is kiderülhet, mi volt (FURO D8.5)
export function openProfile(app, t, done, note = '') {
  const g0 = guessMillTool(t.name || note), D0 = parseFloat(t.dia) || 0, base = g0 && (!D0 || Math.abs(D0 - g0.dia) < 1e-6) ? g0 : { dia: D0 }, old = parseProfile(t.param), S = { P: old ? old.map(p => [rnd(p[1] * 2), rnd(p[0])]) : startProfile(base) || [[4, 0], [4, 2], [10, 5]], J: parseSingle(t.param), i: -1, k: 8, ox: 0, oy: 0, step: 0.5, u: [], r: [], cur: null, dim: null };
  const d = app.dialog({
    title: `T${t.t}: alakos maró profilja`, buttons: [['Mégse', 'cancel'], ['Kész', 'ok', true]],
    body: `<div class="tp"><div class="tp-l"><div class="be-bar"><button type="button" data-a="new">Új rajz</button><button type="button" data-a="undo" aria-label="Visszavonás" title="Visszavonás (Ctrl+Z)">↶</button><button type="button" data-a="redo" aria-label="Mégis" title="Mégis (Ctrl+Y)">↷</button><button type="button" data-a="fit">Illesztés</button><button type="button" data-a="dim" aria-pressed="false" title="Két pont távolságának beírása">Méretezés</button><button type="button" data-a="zero" title="A kijelölt pont magassága lesz a 0, vagyis a program Z-je">Bemérés ide</button>${IMG_BTNS}<label>Rács <select>${STEPS.map(v => `<option value="${v}" ${v === S.step ? 'selected' : ''}>${v ? String(v).replace('.', ',') + ' mm' : 'szabad'}</option>`).join('')}</select></label><span class="be-pos"></span></div>${IMG_BAR}<div class="tp-cv"><canvas></canvas><p class="be-hint"></p>${IMG_TOOL}</div><div class="be-bar tp-dim" hidden><label>Függőleges<input type="text" inputmode="decimal" enterkeyhint="done" data-m="h"></label><label>Vízszintes<input type="text" inputmode="decimal" enterkeyhint="done" data-m="w"></label><button type="button" data-a="swap" title="Vízszintesen a másik pont mozogjon">Másik mozogjon</button></div></div><div class="tp-r"><div class="tp-t"></div><p class="hint">A 0 magasság a bemérési pont, a program Z-je. Ami lejjebb van, annak mínusz a magassága. A rádiuszt több ponttal közelítsd. A forgás közben vágott átmérőt add meg; ami a szár felé vékonyodik, az felfelé húzva is vág.</p><div class="tp-j"><label class="switch"><input type="checkbox" data-j="on" ${S.J ? 'checked' : ''}><span></span>Egyélű szerszám (J)</label><div class="tp-jx"><p class="hint">Álló főorsóval, oldalra tolva megy át a furaton. Állva nem vág, forogva a megrajzolt profil dolgozik.</p><label>Átfér ezen: Ø <input type="text" inputmode="decimal" data-j="d" placeholder="a rajzból" value="${S.J && S.J.d ? S.J.d : ''}"></label><label>Az él iránya állva <select data-j="dir">${[['', 'a programból'], [0, 'X+'], [90, 'Y+'], [180, 'X−'], [270, 'Y−']].map(([v, n]) => `<option value="${v}" ${S.J && S.J.dir != null && String(S.J.dir) === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></label></div></div><p class="be-err" role="alert"></p></div></div>`,
    onClose: v => { ro.disconnect(); if (v === 'ok' && profileOk(S.P)) { t.param = profileText(S.P) + singleText(S.J); t.dia = Math.max(...S.P.map(q => q[0])); done(); } },
  });
  d.classList.add('wide', 'tpdlg');
  const $ = q => d.querySelector(q), T = $('.tp-t'), B = $('.dlg-foot button.primary'), cv = $('canvas'), x = cv.getContext('2d'); let W = 0, H = 0;
  const pic = toolImage({ app, dlg: d, cv, S, doc: app.docs.L, slot: `T${t.t}`, size: () => [W, H], draw: () => draw(), fit: () => fit(), changed: () => { info(); draw(); },
    spot: { hint: 'Kattints a tengelyvonalon arra a magasságra, ahol a szerszám be van mérve.', html: '<label>Ø <input type="text" inputmode="decimal" data-t="a" value="0"></label><label>Magasság <input type="text" inputmode="text" data-num="1" data-t="b" value="0"></label>', at: (a, b) => [a / 2, b] } });
  const J = q => d.querySelector(`[data-j=${q}]`), jset = () => { const v = num(J('d').value), bad = J('d').value.trim() !== '' && !(v > 0); J('d').classList.toggle('bad', bad); d.querySelector('.tp-jx').hidden = !J('on').checked; S.J = J('on').checked ? { d: bad ? 0 : v || 0, dir: J('dir').value === '' ? null : +J('dir').value } : null; draw(); };
  for (const q of ['on', 'dir']) J(q).onchange = jset; J('d').oninput = jset; J('d').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); e.target.blur(); } };
  const px = (dd, h) => [S.ox + dd / 2 * S.k, S.oy - h * S.k], back = (a, b) => [Math.abs(a - S.ox) * 2 / S.k, (S.oy - b) / S.k], snapH = JSON.stringify;
  const keep = img => { S.u.push(snapH([S.P, S.i, img ? pic.at() : null])); if (S.u.length > 200) S.u.shift(); S.r = []; }, step = (a, b) => { if (!a.length) return; const q = JSON.parse(a.pop()); b.push(snapH([S.P, S.i, q[2] ? pic.at() : null])); [S.P, S.i] = q; if (q[2]) pic.at(q[2]); all(); };
  const top = () => { const h = S.P.length ? S.P[S.P.length - 1][1] : 0; return h + Math.max(3, (S.P.length ? h - S.P[0][1] : 0) * .25 + 3); };
  const fit = () => { if (!W) return; const I = pic.on || S.P.length < 2 ? pic.bounds() : [], R = Math.max(I.length ? 1 : 5, ...S.P.map(p => p[0] / 2), ...I.map(p => Math.abs(p[1]))), h = Math.max(I.length ? 1 : S.P.length ? top() : 20, S.P.length ? top() : 0, ...I.map(p => p[0])), lo = Math.min(0, ...S.P.map(p => p[1]), ...I.map(p => p[0])); S.k = Math.max(.02, Math.min(200, (W - 80) / (2 * R), (H - 80) / (h - lo))); S.ox = W / 2; S.oy = H / 2 + (h + lo) * S.k / 2 + 8; draw(); };
  // igazítás: a szomszédos pontok átmérője és magassága, a tengely, aztán a rács
  const snap = (a, b, skip = -1) => {
    const q = back(a, b), g = v => (S.step ? Math.round(v / S.step) * S.step : v); let dd = g(q[0]), h = g(q[1]);
    S.P.forEach((p, i) => { if (i === skip) return; if (Math.abs(p[0] - q[0]) / 2 * S.k < 6) dd = p[0]; if (Math.abs(p[1] - q[1]) * S.k < 6) h = p[1]; }); if (Math.abs(q[1]) * S.k < 6) h = 0; if (q[0] / 2 * S.k < 7) dd = 0; return [rnd(Math.max(0, dd)), rnd(h)];
  };
  const near = (a, b, r) => { let n = -1, m = r; S.P.forEach((p, i) => { for (const s of [-1, 1]) { const q = px(p[0] * s, p[1]), e = Math.hypot(q[0] - a, q[1] - b); if (e < m) { m = e; n = i; } } }); return n; };
  function draw() {
    if (!W) return; const c = app.theme.colors, dpr = devicePixelRatio || 1; x.setTransform(dpr, 0, 0, dpr, 0, 0); x.globalAlpha = 1; x.fillStyle = c.simBg1; x.fillRect(0, 0, W, H); if (pic.shown) pic.paint(x);
    const g = [.1, .5, 1, 5, 10, 50].find(v => v * S.k > 8) || 100, r = Math.ceil(Math.max(S.ox, W - S.ox) / S.k), h0 = Math.floor((S.oy - H) / S.k), h1 = Math.ceil(S.oy / S.k), hp = v => Math.round(v) + .5; x.strokeStyle = x.fillStyle = c.simText; x.lineWidth = 1; x.font = '11px sans-serif';
    for (const big of [0, 1]) { const w = big ? g * 5 : g; x.globalAlpha = big ? .16 : .06; x.beginPath(); for (let v = 0; v <= r; v += w) for (const s of v ? [-1, 1] : [1]) { const q = hp(S.ox + s * v * S.k); x.moveTo(q, 0); x.lineTo(q, H); } for (let v = Math.ceil(h0 / w) * w; v <= h1; v += w) { const q = hp(S.oy - v * S.k); x.moveTo(0, q); x.lineTo(W, q); } x.stroke(); }
    x.globalAlpha = .55; let w = g * 5; while (w * S.k < 44) w *= 2; for (let v = w; v <= r; v += w) x.fillText('Ø' + rnd(2 * v), S.ox + v * S.k + 3, H - 6); for (let v = Math.ceil(h0 / w) * w; v <= h1; v += w) x.fillText(String(rnd(v)), 4, S.oy - v * S.k - 3);
    x.globalAlpha = .8; x.strokeStyle = c.axis; x.setLineDash([12, 4, 2, 4]); x.beginPath(); x.moveTo(hp(S.ox), 0); x.lineTo(hp(S.ox), H); x.stroke(); x.setLineDash([]);
    // a bemérési pont: a tengely és a 0 magasság
    { const y = hp(S.oy); x.globalAlpha = .75; x.strokeStyle = c.zero; x.lineWidth = 1.2; x.setLineDash([8, 5]); x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke(); x.setLineDash([]); x.globalAlpha = 1; x.beginPath(); x.arc(S.ox, y, 6, 0, 7); x.stroke(); x.fillStyle = c.zero; x.font = '12px sans-serif'; const l = 'Z0, bemérési pont'; x.fillText(l, W - x.measureText(l).width - 8, y - 6); }
    const P = S.P, L = P.length ? [...P, [P[P.length - 1][0], top()]] : [];
    if (P.length > 1) { x.beginPath(); L.forEach((p, i) => { const q = px(p[0], p[1]); if (i) x.lineTo(...q); else x.moveTo(...q); }); [...L].reverse().forEach(p => x.lineTo(...px(-p[0], p[1]))); x.closePath(); x.globalAlpha = pic.shown ? .14 : .3; x.fillStyle = c.tool; x.fill(); x.globalAlpha = 1; x.strokeStyle = c.tool; x.lineWidth = 2; x.lineJoin = 'round'; x.stroke(); }
    if (S.J && P.length > 1 && P.some(p => p[0] > 0)) {   // egyélű: a tömör rész csak az él oldalán van
      const Q = L.map(p => [p[1], p[0] / 2]), b = singleBody(Q, S.J), a = [], z = []; for (const [h, r] of Q) { const q = b.at(r, h); a.push(px(2 * (q.c + q.r), h)); z.push([S.ox + (q.c - q.r) * S.k, S.oy - h * S.k]); if (h === b.hs) { a.push(px(2 * r, h)); z.push([S.ox - r * S.k, S.oy - h * S.k]); } }
      x.beginPath(); [...a, ...z.reverse()].forEach((q, i) => (i ? x.lineTo(...q) : x.moveTo(...q))); x.closePath(); x.globalAlpha = .45; x.fillStyle = c.tool; x.fill(); x.globalAlpha = 1;
    }
    if (pic.on) return pic.overlay(x);
    // a két kijelölt pont közti méret
    const M = S.dim && S.dim.a >= 0 ? S.dim : null, A = M && P[M.a], Z = M && M.b >= 0 && P[M.b];
    if (A) {
      drawDim(x, c, W, H, S.ox, px(A[0] * M.sa, A[1]), Z ? px(Z[0] * M.sb, Z[1]) : null, Z ? gap(P, M.a, M.b, M.sa !== M.sb) : null);
    }
    // az egér alatti új pont és ahova bekötődik
    if (S.cur && near(S.cur.a, S.cur.b, 11) < 0) { const q = addPoint(P, S.cur.n), n = q.P[q.i], at = p => px(p[0], p[1]); x.globalAlpha = .9; x.strokeStyle = c.measure; x.lineWidth = 1.3; x.setLineDash([5, 4]); x.beginPath(); for (const o of [q.P[q.i - 1], q.P[q.i + 1]]) if (o) { x.moveTo(...at(o)); x.lineTo(...at(n)); } x.stroke(); x.setLineDash([]); x.beginPath(); x.arc(...at(n), 4, 0, 7); x.stroke(); }
    x.globalAlpha = 1; P.forEach((p, i) => { const q = px(p[0], p[1]), on = i === S.i, s = on ? 6 : 4.5; x.fillStyle = on ? c.measure : c.simBg1; x.strokeStyle = on ? c.simText : c.measure; x.lineWidth = 1.6; x.beginPath(); x.rect(q[0] - s, q[1] - s, 2 * s, 2 * s); x.fill(); x.stroke(); });
    const s = P[S.i]; if (s) { const q = px(s[0], s[1]), l = `Ø${s[0]}  ${s[1]} mm`; x.font = '12px sans-serif'; const w2 = x.measureText(l).width + 12, a = Math.max(2, Math.min(W - w2 - 2, q[0] + 12)), b = Math.max(2, q[1] - 30); x.fillStyle = c.boxBg; x.globalAlpha = .93; x.fillRect(a, b, w2, 20); x.globalAlpha = 1; x.fillStyle = c.boxText; x.fillText(l, a + 6, b + 14); }
  }
  const info = () => {
    const ok = profileOk(S.P); B.disabled = !ok; $('.be-err').textContent = ok || S.P.length < 2 ? '' : 'A pontok lentről felfelé jönnek, és legalább egy átmérő kell.';
    $('[data-a=undo]').disabled = !(pic.on ? pic.u : S.u).length; $('[data-a=redo]').disabled = !(pic.on ? pic.r : S.r).length; $('[data-a=zero]').disabled = !(S.P[S.i] && S.P[S.i][1]);
    const two = !!S.dim && S.dim.b >= 0, bar = $('.tp-dim'), db = $('[data-a=dim]'); bar.hidden = !S.dim; bar.inert = !two; if (!two) bar.querySelectorAll('input').forEach(i => { i.value = ''; }); db.classList.toggle('on', !!S.dim); db.setAttribute('aria-pressed', String(!!S.dim)); db.disabled = S.P.length < 2 && !S.dim;
    if (two) { const g = gap(S.P, S.dim.a, S.dim.b, S.dim.sa !== S.dim.sb); bar.querySelectorAll('input').forEach(i => { if (document.activeElement !== i) { i.value = g[i.dataset.m]; i.classList.remove('bad'); } }); }
    $('.be-hint').textContent = pic.on ? pic.hint() : S.dim ? (S.dim.a < 0 ? 'Méretezés: válaszd ki az első pontot (A).' : !two ? 'Most a másodikat (B). A tükrözött oldalon is választhatsz.' : 'Írd be a távolságot. Függőlegesen a fölső rész, vízszintesen a B pont mozdul.') : !S.P.length ? 'Kattints a szerszám aljának szélére, aztán haladj felfelé a szár felé.' : S.P.length < 2 ? 'Jöhet a következő pont, feljebb.' : matchMedia('(pointer: coarse)').matches ? 'Koppintás: új pont. Pont: húzd. Két ujj: nagyítás.' : 'Kattintás: új pont. A pontok húzhatók, a Delete törli a kijelöltet.';
  };
  const table = () => {
    T.innerHTML = `<table><tr><th>#</th><th>Ø</th><th>Magasság</th><th></th></tr>${S.P.map((p, i) => `<tr data-r="${i}" class="${i === S.i ? 'on' : ''}"><td>${i + 1}</td><td><input type="text" inputmode="decimal" enterkeyhint="next" data-i="${i}" data-k="0" value="${p[0]}"></td><td><input type="text" inputmode="text" data-num="1" enterkeyhint="next" data-i="${i}" data-k="1" value="${p[1]}"></td><td><button type="button" data-x="${i}" aria-label="Pont törlése">×</button></td></tr>`).join('')}</table><button type="button" data-add>Új pont</button>`;
    T.querySelectorAll('input').forEach(i => {
      i.oninput = () => { const v = (i.dataset.k === '1' ? numH : num)(i.value); i.classList.toggle('bad', Number.isNaN(v)); if (Number.isNaN(v)) return; if (!i.dataset.kept) { keep(); i.dataset.kept = '1'; } S.P[+i.dataset.i][+i.dataset.k] = rnd(v); info(); draw(); };
      if (i.dataset.k === '1') i.onchange = () => { const a = +i.dataset.i, q = sortPoint(S.P, a); if (q.i !== a && !Number.isNaN(numH(i.value))) setTimeout(() => { const f = document.activeElement, n = f && T.contains(f) && f.dataset.i != null ? S.P[+f.dataset.i] : null, k = f && f.dataset.k; S.P = q.P; S.i = q.i; all(); const j = n ? S.P.findIndex(p => p[0] === n[0] && p[1] === n[1]) : -1, g = j >= 0 && T.querySelector(`input[data-i="${j}"][data-k="${k}"]`); if (g) g.focus(); }); };
      i.onfocus = () => { delete i.dataset.kept; S.i = +i.dataset.i; row(); info(); draw(); i.select(); };
    });
    T.querySelectorAll('[data-x]').forEach(b => { b.onclick = () => del(+b.dataset.x); });
    T.querySelector('[data-add]').onclick = () => { keep(); const e = S.P[S.P.length - 1]; S.P.push(e ? [e[0], rnd(e[1] + 1)] : [10, 0]); S.i = S.P.length - 1; all(); T.querySelector(`input[data-i="${S.i}"]`).focus(); };
  };
  const row = () => { T.querySelectorAll('tr[data-r]').forEach(r => r.classList.toggle('on', +r.dataset.r === S.i)); const r = T.querySelector('tr.on'); if (r) r.scrollIntoView({ block: 'nearest' }); };
  const all = () => { if (S.dim && !(S.P[S.dim.a] && (S.dim.b < 0 || S.P[S.dim.b])) && S.dim.a >= 0) S.dim = { a: -1, b: -1 }; table(); info(); draw(); row(); };
  const del = i => { if (i < 0 || !S.P[i]) return; keep(); S.P.splice(i, 1); S.i = Math.min(i, S.P.length - 1); all(); };
  const act = a => { if (pic.button(a)) return; if (a === 'undo') step(S.u, S.r); else if (a === 'redo') step(S.r, S.u); else if (a === 'fit') fit(); else if (a === 'dim') { S.dim = S.dim ? null : { a: -1, b: -1 }; S.cur = null; info(); draw(); } else if (a === 'swap') { const m = S.dim; S.dim = { a: m.b, b: m.a, sa: m.sb, sb: m.sa }; S.i = m.a; info(); row(); draw(); } else if (a === 'zero') { const p = S.P[S.i]; if (!p || !p[1]) return; keep(true); const z = p[1]; S.P = S.P.map(q => [q[0], rnd(q[1] - z) || 0]); pic.move(0, -z); S.oy -= z * S.k; all(); } else if (a === 'new') { if (!S.P.length) return; keep(); S.dim = null; S.P = []; S.i = -1; all(); } };
  d.querySelectorAll('button[data-a]').forEach(b => { b.onclick = () => act(b.dataset.a); }); $('.be-bar select').onchange = e => { S.step = +e.target.value; };

  // ---- rajz ----
  const ptr = new Map(); let drag = null, pin = null; const at = e => { const r = cv.getBoundingClientRect(), z = r.width / W || 1; return [(e.clientX - r.left) / z, (e.clientY - r.top) / z]; }, two = () => { const [a, b] = [...ptr.values()]; return [Math.hypot(a[0] - b[0], a[1] - b[1]), (a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; };
  const zoom = (a, b, f) => { const k = Math.max(.1, Math.min(600, S.k * f)); f = k / S.k; S.ox = a - (a - S.ox) * f; S.oy = b - (b - S.oy) * f; S.k = k; draw(); };
  cv.onwheel = e => { e.preventDefault(); zoom(...at(e), Math.exp(-e.deltaY * (e.deltaMode ? .05 : .0015))); }; cv.oncontextmenu = e => e.preventDefault(); cv.addEventListener('touchend', e => e.preventDefault());
  cv.onpointerdown = e => {
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); const p = at(e); ptr.set(e.pointerId, p); cv.setPointerCapture(e.pointerId); S.cur = null;
    if (ptr.size === 2) { if (drag && drag.kept) step(S.u, []); drag = null; pin = two(); return; } const i = e.button ? -1 : near(p[0], p[1], e.pointerType === 'touch' ? 24 : 11); drag = { x: p[0], y: p[1], i, btn: e.button }; if (i >= 0) { S.i = i; row(); info(); draw(); }
  };
  cv.onpointermove = e => {
    const p = at(e), q = back(...p); $('.be-pos').textContent = `Ø${q[0].toFixed(1)}  ${q[1].toFixed(1)} mm`;
    if (!ptr.size) { const on = near(p[0], p[1], 11) >= 0; cv.style.cursor = on ? 'move' : 'crosshair'; if (S.dim) cv.style.cursor = on ? 'pointer' : 'default'; S.cur = e.pointerType === 'touch' || on || S.dim ? null : { a: p[0], b: p[1], n: snap(...p) }; return draw(); }
    const o = ptr.get(e.pointerId); if (!o) return; ptr.set(e.pointerId, p); if (pin && ptr.size === 2) { const n = two(); S.ox += n[1] - pin[1]; S.oy += n[2] - pin[2]; zoom(n[1], n[2], n[0] / (pin[0] || 1)); pin = n; return; }
    if (!drag || !drag.moved && Math.hypot(p[0] - drag.x, p[1] - drag.y) < 5) return;
    if (drag.i >= 0) {
      if (!drag.kept) { keep(); drag.kept = true; } const i = drag.i, n = snap(p[0], p[1], i), lo = i ? S.P[i - 1][1] : -Infinity, hi = i + 1 < S.P.length ? S.P[i + 1][1] : Infinity; S.P[i] = [n[0], Math.min(hi, Math.max(lo, n[1]))];
      T.querySelectorAll(`input[data-i="${i}"]`).forEach(f => { f.value = S.P[i][+f.dataset.k]; }); info(); draw();
    } else { S.ox += p[0] - o[0]; S.oy += p[1] - o[1]; draw(); } drag.moved = true;
  };
  // első, második pont; harmadik választásnál újrakezdi
  const pickDim = (i, p) => { if (i < 0) return; const s = p[0] < S.ox - 1 ? -1 : 1, m = S.dim; if (m.a < 0 || m.b >= 0) S.dim = { a: i, b: -1, sa: s, sb: 1 }; else if (m.a !== i || m.sa !== s && S.P[i][0] > 0) { m.b = i; m.sb = s; } info(); draw(); };
  $('.tp-dim').querySelectorAll('input').forEach(f => { f.onfocus = () => f.select(); f.onchange = () => {
    const v = num(f.value), m = S.dim; if (!m || m.b < 0) return; const opp = m.sa !== m.sb, Q = Number.isNaN(v) ? null : m.a === m.b ? (f.dataset.m === 'w' ? S.P.map((q, i) => (i === m.a ? [rnd(v), q[1]] : [...q])) : null) : setGap(S.P, m.a, m.b, { [f.dataset.m]: v, opp }); f.classList.toggle('bad', !Q);
    if (!Q) { $('.be-err').textContent = 'Ezzel a mérettel a profil nem jöhet ki.'; return; } if (JSON.stringify(Q) === JSON.stringify(S.P)) return; keep(); S.P = Q; all(); f.value = gap(S.P, m.a, m.b, opp)[f.dataset.m];
  }; });
  const up = e => { const p = ptr.get(e.pointerId); ptr.delete(e.pointerId); if (ptr.size < 2) pin = null; const g = drag; drag = null; if (!g || !p || g.moved || g.btn || e.type === 'pointercancel') return; if (S.dim) return pickDim(g.i, p); if (g.i >= 0) return; const q = addPoint(S.P, snap(...p)); keep(); S.P = q.P; S.i = q.i; all(); };
  cv.onpointerup = up; cv.onpointercancel = up; cv.onpointerleave = () => { if (S.cur) { S.cur = null; draw(); } };
  d.addEventListener('keydown', e => {
    const inp = e.target.matches('input, select'); if (e.key === 'Enter' && e.target.matches('.tp-dim input')) { e.preventDefault(); e.stopPropagation(); e.target.dispatchEvent(new Event('change', { bubbles: true })); e.target.select(); return; } if (e.key === 'Escape' && S.dim) { e.preventDefault(); e.stopPropagation(); return act('dim'); }
    if (e.key === 'Enter' && e.target.matches('.tp-t input')) { e.preventDefault(); e.stopPropagation(); const A = [...T.querySelectorAll('input:not(:disabled)')], n = A[A.indexOf(e.target) + 1]; if (n) n.focus(); else T.querySelector('[data-add]').click(); return; }
    if ((e.ctrlKey || e.metaKey) && /^[zy]$/i.test(e.key) && !inp) { e.preventDefault(); e.stopPropagation(); return act(/y/i.test(e.key) || e.shiftKey ? 'redo' : 'undo'); } if (!inp && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); del(S.i); }
  }, true);
  let first = true; const ro = new ResizeObserver(() => { const q = cv.parentElement, w = q.clientWidth, h = q.clientHeight, dpr = devicePixelRatio || 1; if (!w || !h) return; if (!first) { S.ox += (w - W) / 2; S.oy += (h - H) / 2; } W = w; H = h; cv.width = w * dpr; cv.height = h * dpr; if (first) { first = false; fit(); } else draw(); }); ro.observe(cv.parentElement);
  d.querySelector('.tp-jx').hidden = !S.J; all(); return d;
}
