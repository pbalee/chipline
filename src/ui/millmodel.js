// A kész darab ablaka marón: furatok és kontúrok kijelölése a testen a tervezőasztalhoz, és a megmunkált darab összehasonlítása a modellel.
import { MeshView } from './meshview.js';
import { meshOf, edgesOf, pickAt, allHoles, sameHole, keyOf, compareMill } from '../cnc/feat3d.js';
import { CMP, CMPCOL } from './model.js';
import { openDesk } from './desk.js';
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])), fmt = (v, n = 2) => String(+v.toFixed(n)).replace('.', ','), ORDER = [0, 1, 2, 3, 4];

export function openMillModel(app, tab = 'cut') {
  const m = app.modelOf(), M = meshOf(m); if (!M) return app.status('A modell még töltődik, vagy nincs meg ezen a gépen. Nyisd meg újra a STEP fájlt.');
  const E = edgesOf(M), E0 = E.length < 60000 ? E : []; let sel = [], by = new Map(), note = '', R = null, run = 0, at = null, live = true;   // sel: kijelölt furatok és falak; by: furatcsoportonként kézzel választott mód
  const dlg = app.dialog({
    title: `Kész darab: ${m.name || 'modell'}`, buttons: [['Bezárás', 'cancel']], onClose: () => { live = false; run++; ro.disconnect(); mv.free(); },
    body: `<div class="stp mmd"><div class="stp-cv"><canvas class="stp-3d"></canvas><div class="mm-pos" hidden></div></div><div class="stp-r"><div class="mm-tab" role="tablist"><button type="button" role="tab" data-tab="cut">Megmunkálás</button><button type="button" role="tab" data-tab="cmp">Összehasonlítás</button></div><div class="mm-p"></div>
      <div class="mm-f"><label class="row sw">Látszódjon a rajzon<input type="checkbox" data-a="show" ${app.settings.view.hideModel ? '' : 'checked'}></label><button type="button" data-a="new">Másik modell…</button><button type="button" data-a="del" class="danger">Modell törlése</button></div></div></div>` });
  dlg.classList.add('wide', 'stpdlg'); const $ = q => dlg.querySelector(q), P = $('.mm-p'), pos = $('.mm-pos');
  const mv = new MeshView($('.stp-3d'), { up: true, colors: () => app.theme.colors, active: () => true, next: () => tab === 'cut' && sel.length && toDesk(), pick: h => (tab === 'cut' ? pick(h) : 0),
    over: (h, p) => { if (tab !== 'cmp' || !R || !h) { pos.hidden = true; return; } const i = R.at ||= new Map(R.S[0].T.map((t, k) => [t, k])), d = R.D[i.get(h.t)], k = h.t.f; pos.hidden = false; pos.innerHTML = `<b>${k ? `${esc(CMP[k])}${k === 4 ? '' : ': '}` : 'Jó'}${!k || k === 4 ? '' : `${d >= 0 ? '+' : '−'}${fmt(Math.abs(d), 3)} mm`}</b><br>X${fmt(h.p[0])} Y${fmt(h.p[1])} Z${fmt(h.p[2])}`; pos.style.left = Math.min(mv.w - 190, p[0] + 16) + 'px'; pos.style.top = Math.max(4, p[1] - 54) + 'px'; },
    draw: (x, v) => {
      const k = app.theme.colors, L = Math.max(...v.box[1].map((q, i) => q - v.box[0][i])) * .18 + 16 / v.k, O = v.at([0, 0, 0]); for (const [d, n, col] of [[[1, 0, 0], 'X', '#e5534b'], [[0, 1, 0], 'Y', '#57ab5a'], [[0, 0, 1], 'Z', '#539bf5']]) { const b = v.at(d.map(q => q * L)); x.strokeStyle = x.fillStyle = col; x.lineWidth = 2; x.beginPath(); x.moveTo(O[0], O[1]); x.lineTo(b[0], b[1]); x.stroke(); x.font = '600 13px sans-serif'; x.fillText(n, b[0] + 4, b[1] - 3); } x.fillStyle = k.zero; x.beginPath(); x.arc(O[0], O[1], 4, 0, 7); x.fill();
      if (at && tab === 'cmp') { const q = v.at(at.p); x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.arc(q[0], q[1], 11, 0, 7); x.stroke(); }
    } });
  const ID = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1], o: [0, 0, 0], to: p => p, dir: d => d };
  const show = () => { if (tab === 'cmp' && R) { mv.load(R.S, true, E0, CMPCOL); } else mv.load(M.S, true); marks(); mv.frame(ID); };
  const marks = () => { mv.mark = new Map(tab === 'cut' ? sel.flatMap(q => [...q.fs].map(f => [f, 255])) : []); mv.draw(); };
  // ---- kijelölés ----
  const pick = h => {
    if (!h) return; const q = pickAt(M, h.f, h.p); note = ''; if (q.no) note = q.no; else { const k = keyOf(q), i = sel.findIndex(w => keyOf(w) === k); if (i >= 0) sel.splice(i, 1); else sel.push(q); } marks(); panel();
  };
  const groups = () => { const G = []; for (const q of sel) { const g = G.find(w => w.k === 'hole' && q.k === 'hole' && sameHole(w.L[0], q)); if (g) g.L.push(q); else G.push({ k: q.k, L: [q] }); } return G; }, gid = q => [q.dia, q.top, q.bot, q.through].join(), mode = q => by.get(gid(q)) || (q.dia > 25 || (q.dia >= 6 && !q.tip && !q.through) ? 'mill' : 'drill');
  // a megmunkálás mindig a nyers felülettől indul, így gyorsjárat akkor sem ér anyagba, ha fölötte még nincs kimarva
  const toDesk = () => {
    const ms = app.millSolid(), zb = Math.max(m.box[1][2], ms && ms.base && !ms.base.perm ? ms.base.box[5] : -Infinity), items = groups().map(g => { const q = g.L[0]; if (q.k === 'hole') { const mill = mode(q) === 'mill', d = zb - q.bot, own = q.top - q.bot; return { k: mill ? 'mill' : 'drill', els: g.L.map(h => ({ hole: [h.x, h.y, h.dia / 2] })), dia: q.dia, o: { top: zb, d: +(d + (q.through ? 1 : 0)).toFixed(3), ...(mill ? { side: 'in' } : { tip: q.through || q.tip, ...(own > 3 * q.dia ? { cyc: 'G83', q: +Math.max(1, q.dia / 2).toFixed(1) } : {}) }) } }; }
      const inner = Math.min(Infinity, ...arcs(q)); return { k: 'mill', els: [q.s], max: q.side === 'in' ? 2 * inner : 0, maxOut: q.side === 'out' ? 2 * inner : 0, o: { top: zb, d: +(zb - q.bot).toFixed(3), side: q.side } }; });
    dlg.close('cancel'); openDesk(app, null, 'xy', { items, name: m.name });
  };
  // a belső (a szerszám felőli oldalról homorú) ívek sugara: ennél nagyobb maró nem fér el
  const arcs = q => { const p = q.s.p; if (p.length === 2) return q.side === 'in' ? [Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]) / 2] : []; let A = 0; p.forEach((a, i) => { const b = p[(i + 1) % p.length]; A += a[0] * b[1] - b[0] * a[1]; }); const s = Math.sign(A) * (q.side === 'in' ? 1 : -1); return p.flatMap((a, i) => { const b = p[(i + 1) % p.length], t = a[2] || 0; return Math.sign(t) === s && t ? [Math.hypot(a[0] - b[0], a[1] - b[1]) * (1 + t * t) / (4 * Math.abs(t))] : []; }); };
  // ---- összehasonlítás ----
  const compare = async () => {
    const sim = app.millSim; if (!sim) return; const my = ++run, tol = app.settings.cmpTolM > 0 ? app.settings.cmpTolM : .1; R = null; at = null; show(); P.innerHTML = '<p class="stp-tip">Összehasonlítás… <b class="mm-n">0%</b></p><progress max="1" value="0"></progress>';
    const q = await compareMill(M, sim, app.timeline.total + 1, tol, v => { if (my !== run || !live) return false; const n = $('.mm-n'); if (n) { n.textContent = Math.round(v * 100) + '%'; $('.mm-p progress').value = v; } return true; }); if (!q || my !== run || !live) return; R = q; show(); panel();
  };
  const goTo = k => { const w = R.worst[k]; if (!w) return; at = w; const n = w.n; if (Math.abs(n[2]) > .98) { mv.pit = Math.sign(n[2]) * 1.2; } else { mv.yaw = Math.atan2(n[0], -n[1]) + .35; mv.pit = Math.max(-1.2, Math.min(1.2, Math.asin(n[2]) + .4)); } mv.fit(); mv.k *= 2.5; mv.ox = mv.oy = 0; const q = mv.at(w.p); mv.ox = mv.w / 2 - q[0]; mv.oy = mv.h / 2 - q[1]; mv.draw(); };
  // ---- jobb oldal ----
  function panel() {
    dlg.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === tab)));
    if (tab === 'cut') {
      const G = groups(), H = allHoles(M); P.innerHTML = `<p class="stp-tip">${esc(note || (G.length ? 'Újabb kattintás leveszi a kijelölést. Ha megvan minden, jöhet a tervezőasztal.' : 'Kattints egy furatra, egy zseb falára vagy a darab oldalára. Vízszintes lapon a legközelebbi él számít.'))}</p>
        ${G.map((g, i) => { const q = g.L[0], all = q.k === 'hole' ? H.filter(h => sameHole(h, q)).length : 0; return `<div class="mm-g"><div><b>${q.k === 'hole' ? `${g.L.length} furat Ø${fmt(q.dia)}` : q.side === 'in' ? 'Belső kontúr' : 'Külső kontúr'}</b><button type="button" data-x="${i}" aria-label="Kijelölés levétele">×</button></div><small>Z${fmt(q.top)} és Z${fmt(q.bot)} között${q.through ? ', átmenő' : q.tip ? ', kúpos fenékkel' : q.step ? ', lépcsős' : ''}${q.k === 'wall' && q.side === 'in' ? '. Csak a falát járja körbe, nagyobb zsebnél a közepe megmarad.' : ''}</small>${q.k === 'hole' ? `<div><select data-m="${i}" aria-label="Megmunkálás"><option value="drill">Fúrás</option><option value="mill" ${mode(q) === 'mill' ? 'selected' : ''}>Kontúrmarás belül</option></select>${all > g.L.length ? `<button type="button" data-all="${i}">Mind a ${all}</button>` : ''}</div>` : ''}</div>`; }).join('')}
        ${G.length ? '<button type="button" class="primary" data-a="desk">Tovább a tervezőasztalra</button>' : ''}${H.length ? `<button type="button" data-a="holes">Az összes függőleges furat (${H.length})</button>` : ''}${app.millSolid() ? '' : '<button type="button" data-a="box">Nyersdarab a modell köré</button>'}`; return;
    }
    const sim = app.millSim, miss = sim && sim.missing && sim.missing.length; if (!sim) { P.innerHTML = `<p class="stp-tip">${app.millSolid() ? 'Nyiss meg hozzá egy programot.' : 'Ehhez nyersdarab kell, amiből a program anyagot vesz le.'}</p>${app.millSolid() ? '' : '<button type="button" data-a="box">Nyersdarab a modell köré</button><button type="button" data-a="blank">Nyersdarab megadása…</button>'}`; return; } if (!R) return;
    P.innerHTML = `<p class="stp-tip">A program végén megmaradó darab a modellhez képest. Mutass egy felületre, és látod az eltérést.</p>${ORDER.map(k => { const w = R.worst[k]; if (k && !w) return ''; return `<div class="cc-r"><i style="background:${CMPCOL[k]}"></i><span>${CMP[k]}</span><b>${R.pct[k] > 0 && R.pct[k] < 1 ? '<1' : Math.round(R.pct[k])}%</b>${k ? `<button type="button" data-g="${k}" title="Odaugrás ${k === 4 ? 'egy ilyen helyre' : 'a legnagyobb eltérésre'}">${k === 4 ? 'mutasd' : `${w.d > 0 ? '+' : '−'}${fmt(Math.abs(w.d))} mm`}</button>` : '<span></span>'}</div>`; }).join('')}<label class="row">Tűrés mm<input type="text" inputmode="decimal" data-tol value="${fmt(R.tol, 3)}"></label>${miss ? `<p class="dk-w">Nincs átmérő a Szerszámtáblában: ${esc(sim.missing.map(q => q.tool).join(', '))}. Ezek nem vesznek le anyagot.</p>` : ''}`;
  }
  const setTab = t => { tab = t; at = null; pos.hidden = true; note = ''; if (t === 'cmp' && !R && app.millSim) { panel(); return void compare(); } run++; show(); panel(); };
  dlg.addEventListener('change', e => { const t = e.target; if (t.dataset.m) { by.set(gid(groups()[+t.dataset.m].L[0]), t.value); } else if ('tol' in t.dataset) { const v = parseFloat(t.value.replace(',', '.')); if (v >= .01 && v < 100) { app.settings.cmpTolM = v; app.saveSettings(); compare(); } else t.value = fmt(R.tol, 3); } else if (t.dataset.a === 'show') { app.settings.view.hideModel = !t.checked; app.saveSettings(); app.renderViews(); } });
  dlg.addEventListener('click', async e => {
    const b = e.target.closest('button[type=button]'); if (!b) return; const d = b.dataset; if (d.tab) return setTab(d.tab); if (d.g) return goTo(+d.g);
    if (d.x) { const L = groups()[+d.x].L; sel = sel.filter(q => !L.includes(q)); marks(); return panel(); } if (d.all) { const q = groups()[+d.all].L[0]; for (const h of allHoles(M)) if (sameHole(h, q) && !sel.some(w => keyOf(w) === keyOf(h))) sel.push(h); marks(); return panel(); }
    if (d.a === 'holes') { for (const h of allHoles(M)) if (!sel.some(w => keyOf(w) === keyOf(h))) sel.push(h); marks(); return panel(); } if (d.a === 'desk') return toDesk(); if (d.a === 'box') { app.boxForModel(); R = null; return setTab(tab); } if (d.a === 'blank') { dlg.close('cancel'); return app.editBlank('L'); } if (d.a === 'new') { dlg.close('cancel'); return app.pickModel('L'); }
    if (d.a === 'del' && await app.confirm('Modell törlése', 'Törlöd a kész darab modelljét ettől a programtól?')) { dlg.close('cancel'); app.setModel('L', null); app.status('A modell törölve.'); }
  });
  const ro = new ResizeObserver(() => { const q = $('.stp-cv'); if (q.clientWidth && q.clientHeight) mv.resize(q.clientWidth, q.clientHeight, devicePixelRatio || 1); }); ro.observe($('.stp-cv')); setTab(tab); mv.fit();
}
