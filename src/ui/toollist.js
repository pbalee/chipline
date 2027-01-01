// Szerszámlista, ciklusidő szerszámonként és nyomtatható beállítólap
import { currentBlank, materialRow } from '../cnc/blanktext.js';
import { sketchSvg, sketchModel, bindSketch, sheetOf } from './sketch.js';
import { millModel, millSheet, bindMill } from './millsketch.js';
import { LatheTools, turnToolNum } from './lathetools.js';
import { SHAPES, hasZp, fullTool, toolKey } from '../cnc/lathetool.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const fmtTime = (t) => {
  if (!isFinite(t)) return '–';
  t = Math.max(0, Math.round(t));
  const h = Math.floor(t / 3600), m = Math.floor(t / 60) % 60, s = t % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};
const num = (v, d = 3) => (v == null || !isFinite(v) ? '' : String(+v.toFixed(d)));

function chanLabel(app, s) {
  if (app.isMT()) return s === 'L' ? 'Felső fej' : 'Alsó revolver';
  if (app.lone()) return 'Program';
  return s === 'L' ? 'Bal revolver' : 'Jobb revolver';
}

// Csatornánként a szerszámok (egymás utáni, azonos T-jű mondatok egy csoport)
export function toolSummary(app) {
  const tl = app.timeline; if (!tl) return [];
  const lathe = !app.isMill();
  const out = [];
  for (const s of Object.keys(tl.ch)) {
    const ch = tl.ch[s], tr = ch.res.trace;
    const groups = []; let g = null;
    tr.forEach((e, i) => {
      const key = e.tool || '—';
      if (!g || g.tool !== key) {
        if (!e.segs.length && !e.dur && g) return;          // üres mondat nem nyit új csoportot
        g = { tool: key, name: e.toolName || '', line: e.prog === 0 ? e.line : (e.callLine ?? e.line), t0: ch.t0[i], t1: ch.t1[i], cut: 0, rapid: 0, S: new Set(), F: new Set(), rMin: Infinity, rMax: -Infinity, zMin: Infinity, zMax: -Infinity, idx: i };
        groups.push(g);
      }
      g.t1 = ch.t1[i]; if (!g.name && e.toolName) g.name = e.toolName;
      let cutting = false;
      for (const sg of e.segs) {
        if (sg.type === 'feed' || sg.type === 'arc') {
          g.cut += sg.dur || 0; cutting = true;
          if (lathe) for (const p of [sg.from, sg.to]) { g.rMin = Math.min(g.rMin, p.r); g.rMax = Math.max(g.rMax, p.r); g.zMin = Math.min(g.zMin, p.z); g.zMax = Math.max(g.zMax, p.z); }
        } else g.rapid += sg.dur || 0;
      }
      if (cutting) {
        if (e.S) g.S.add((e.spMode === 96 ? 'Vc' : 'S') + num(e.S, 1));
        if (e.F) g.F.add(num(e.F, 4) + (e.feedMode === 98 || e.feedMode === 94 ? ' mm/p' : ' mm/f'));
      }
    });
    const total = tr.length ? ch.t1[tr.length - 1] : 0;
    const G = groups.filter(x => x.cut > 0 || (x.tool !== '—' && x.t1 - x.t0 > 0.05)), nth = {}; for (const x of G) x.k = `${s}|${x.tool}|${nth[x.tool] = (nth[x.tool] || 0) + 1}`;   // a lapról kihagyott szerszámok azonosítója
    out.push({ side: s, label: chanLabel(app, s), name: chName(app, s), groups: G, total });
  }
  return out;
}
function chName(app, s) {
  const d = app.isMT() && s === 'R' ? app.docs.L : app.docs[s];
  return d && d.name ? d.name : '';
}

const MATS = ['Alumínium', 'C45', '42CrMo4', '16MnCr5', 'S355', 'Rozsdamentes acél', 'Öntöttvas', 'Sárgaréz', 'Bronz'];   // javaslat; a beírtak elé kerülnek
// a lapról levett szerszámok nélkül (a ciklusidőbe beleszámítanak)
const shown = (app, sum) => { const H = new Set(sheetOf(app).hide); return H.size ? sum.map(c => ({ ...c, groups: c.groups.filter(g => !H.has(g.k)) })) : sum; };

// tömör táblázat; két revolvernél egymás mellé kerülnek
function tableHtml(app, c, clickable) {
  const lathe = !app.isMill();
  const rows = c.groups.map(g => `<tr${clickable ? ` data-s="${c.side}" data-t="${g.t0}" data-k="${esc(g.k)}"` : ''}><td><b>${esc(g.tool)}</b></td><td>${esc(g.name)}</td><td>${g.line + 1}</td>
    <td><b>${fmtTime(g.t1 - g.t0)}</b></td><td>${fmtTime(g.cut)}</td><td>${esc([...g.S].join(', '))}</td><td>${esc([...g.F].join(', '))}</td>
    ${lathe ? `<td>${isFinite(g.rMin) ? `Ø${num(2 * g.rMin, 2)}…${num(2 * g.rMax, 2)}<br>Z${num(g.zMin, 2)}…${num(g.zMax, 2)}` : ''}</td>` : ''}${clickable ? `<td class="bs-x"><button type="button" data-hide="${esc(g.k)}" title="Levétel a lapról" aria-label="${esc(g.tool)} levétele a lapról">×</button></td>` : ''}</tr>`).join('');
  return `<table class="tl-table"><thead><tr><th>Szerszám</th><th>Megnevezés</th><th>Sor</th><th>Idő</th><th>Forgácsol</th><th>Fordulat</th><th>Előtolás</th>${lathe ? '<th>Tartomány</th>' : ''}${clickable ? '<th></th>' : ''}</tr></thead><tbody>${rows || '<tr><td colspan="9">Nincs szerszám.</td></tr>'}</tbody></table>`;
}
const tables = (app, sum, click) => `<div class="bs-tabs${sum.length > 1 ? ' two' : ''}">${sum.map(c => `<div><h2>${esc(c.label)}${c.name ? ' – ' + esc(c.name) : ''} (${fmtTime(c.total)})</h2>${tableHtml(app, c, click)}</div>`).join('')}</div>`;

// a programban használt esztergakések: a lapka beállított állása a programozott ponttal, a szám és a program megjegyzése
const NOINS = 'nincs lapka megadva', PT = { a: 'elméleti csúcs', b: 'elméleti csúcs', c: 'csúcssugár közepe' };
function cards(app, side, sum, click) {
  if (app.isMill() && !app.isMT()) return ''; const LT = new LatheTools(app), key = t => (app.isMT() ? turnToolNum(app, t) : toolKey(t)), used = new Map(); for (const g of (sum.find(c => c.side === side) || { groups: [] }).groups) { const k = key(g.tool); used.set(k, [...(used.get(k) || []), g.k]); }
  return LT.list().filter(q => q.s === side && q.keys.some(k => used.has(k))).map(q => {
    const def = LT.def(side, q.n), ks = q.keys.flatMap(k => used.get(k) || []), f = fullTool(def), nm = f && SHAPES[f.shape].name.replace(/\s*\(.*\)$/, '');
    const dt = !f ? NOINS : [nm, f.shape === 'P' ? f.dims.map(v => num(v, 2)).join(' × ') + ' mm' : 'RF'.includes(f.shape) ? 'Ø' + num(f.size) : f.shape === 'G' ? num(f.size) + ' mm' : '', !'RF'.includes(f.shape) && f.re ? 'R' + num(f.re) : '', hasZp(f) ? 'pont: ' + PT[f.zp] : ''].filter(Boolean).join(', ');
    return `<div class="bs-card"${click ? ` data-ks="${esc(ks.join(' '))}"` : ''}>${click ? `<button type="button" class="bs-cx" title="Levétel a lapról" aria-label="${LT.label(q.n)} levétele a lapról">×</button>` : ''}${LT.svg(def, side, 64)}<div><b>${LT.label(q.n)}</b> ${esc(q.name)}<small>${esc(dt)}</small></div></div>`;
  }).join('');
}
// a lap felső része: középen a skicc, mellette a lapkák, két revolvernél bal és jobb oldalon
function topPart(app, sum, middle, page, click) {
  const two = sum.length > 1, C = sum.map(c => cards(app, c.side, sum, click)), hd = i => (two ? `<h3>${esc(sum[i].label)}</h3>` : ''); if (!middle && !C.some(Boolean)) return '';
  const col = (i, k) => (C[i] ? `<div class="bs-col ${k}">${hd(i)}${C[i]}</div>` : two && middle ? `<div class="bs-col ${k}">${hd(i)}</div>` : '');
  return `<div class="bs-top${two ? ' two' : ''}${app.isMill() && !app.isMT() ? ' mill' : ''}${middle ? '' : ' nosk'}${page === 'p' ? ' por' : ''}">${two ? col(0, 'l') : ''}${middle ? `<div class="bs-mid">${middle}</div>` : ''}${col(two ? 1 : 0, 'r')}</div>`;
}

export function openToolList(app) {
  const sum = toolSummary(app);
  if (!sum.length) { app.status('Nincs betöltött program.'); return; }
  const total = app.timeline ? app.timeline.total : 0, mv = !!millModel(app, { v: 'top' }), sk = mv || sketchModel(app), sh = sheetOf(app);
  const vis = shown(app, sum), body = `${topPart(app, vis, sk ? '<div class="sk-ed"></div>' : '', '', true)}
    <label class="bs-note bs-mat"><span>Alapanyag neve (nem kötelező)</span><input type="text" maxlength="60" list="bsMats" autocomplete="off" placeholder="például 42CrMo4" value="${esc(sh.mat)}"><small></small></label><datalist id="bsMats">${[...new Set([...(app.settings.mats || []), ...MATS])].map(x => `<option value="${esc(x)}"></option>`).join('')}</datalist>
    <label class="bs-note"><span>Megjegyzés a lapra</span><textarea rows="2" maxlength="500" placeholder="Üresen hagyva kézzel írható sorok kerülnek a lap aljára">${esc(sh.note)}</textarea></label>
    <p class="bs-hid" ${sh.hide.length ? '' : 'hidden'}><span></span> <button type="button" class="btn">Vissza mindet</button></p>
    ${app.isMill() && !app.isMT() && !sk ? '<p class="hint">Méretezhető rajz akkor tehető a lapra, ha megadod a nyersdarabot (Nyersdarab gomb).</p>' : ''}
    ${tables(app, vis, true)}
    <p><b>Teljes ciklusidő: ${fmtTime(total)}</b> <span class="hint">A szimuláció becslése a gép beállításai szerint, a valós gépidő eltérhet. Egy sorra kattintva a szimuláció a szerszám első mondatára ugrik.</span></p>`;
  const dlg = app.dialog({
    title: 'Beállítólap és szerszámlista', body,
    buttons: [['Beállítólap nyomtatása', 'print'], ['Beállítólap mentése (HTML)', 'save'], ['Bezár', null, true]],
  });
  dlg.classList.add('wide', 'bs');
  const keep = o => app.setSheet({ ...o, note: sheetOf(app).note, mat: sheetOf(app).mat, hide: sheetOf(app).hide }), ed = mv ? bindMill(app, dlg.querySelector('.sk-ed'), keep) : sk ? bindSketch(app, dlg.querySelector('.sk-ed'), keep, body.includes(NOINS) ? 'Van szerszám lapka nélkül: ha a Szerszámtáblában megadod a lapkáját, pontosabb lesz a rajz és a mért méret.' : '') : null;
  const mi = dlg.querySelector('.bs-mat input'), mt = () => { const q = materialRow(app, mi.value); dlg.querySelector('.bs-mat small').textContent = (q ? `A lapon: ${q[0]}: ${q[1]}` : '') + (currentBlank(app) ? '' : `${q ? '. ' : ''}A mérete is rákerül, ha megadod a nyersdarabot.`); };
  mi.oninput = () => { app.setSheet({ ...sheetOf(app), mat: mi.value }); mt(); }; mi.onchange = () => { const x = sheetOf(app).mat.trim(); if (x) { app.settings.mats = [x, ...(app.settings.mats || []).filter(q => q !== x)].slice(0, 12); app.saveSettings(); } }; mt();
  dlg.querySelector('.bs-note textarea').oninput = e => app.setSheet({ ...sheetOf(app), note: e.target.value });
  dlg.addEventListener('keydown', e => { if (ed && ed.key(e)) { e.preventDefault(); e.stopPropagation(); } });
  // szerszám levétele a lapról: csak a lapon tűnik el, a program és a szerszámtábla nem változik
  const all = new Set(sum.flatMap(c => c.groups.map(g => g.k))), hid = () => { const n = sheetOf(app).hide.filter(k => all.has(k)).length, p = dlg.querySelector('.bs-hid'); p.hidden = !n; p.querySelector('span').textContent = `${n} sor levéve a lapról. A ciklusidőbe beleszámít.`; };
  const hide = ks => {
    const o = sheetOf(app), H = [...new Set([...o.hide, ...ks])]; app.setSheet({ ...o, hide: H });
    dlg.querySelectorAll('tr[data-k]').forEach(t => { if (H.includes(t.dataset.k)) t.remove(); }); dlg.querySelectorAll('.bs-card[data-ks]').forEach(c => { if (c.dataset.ks.split(' ').every(k => H.includes(k))) c.remove(); }); hid();
  };
  dlg.querySelectorAll('[data-hide]').forEach(b => { b.onclick = e => { e.stopPropagation(); hide([b.dataset.hide]); }; }); dlg.querySelectorAll('.bs-cx').forEach(b => { b.onclick = () => hide(b.parentElement.dataset.ks.split(' ')); });
  dlg.querySelector('.bs-hid button').onclick = () => { app.setSheet({ ...sheetOf(app), hide: [] }); dlg.close(); openToolList(app); }; hid();
  dlg.querySelectorAll('tr[data-t]').forEach(tr => tr.onclick = () => {
    app.time = +tr.dataset.t + 1e-6; app.refreshPlayback(true); dlg.close();
  });
  const B = v => [...dlg.querySelectorAll('.dlg-foot button')].find(b => b.value === v);
  B('print').onclick = ev => { ev.preventDefault(); printSheet(app); };
  B('save').onclick = async ev => { ev.preventDefault(); await saveSheet(app); };
}

function simImage(app) {
  // a látható szimulációs vászon képe, a program végén
  const T = app.time;
  try {
    app.time = app.timeline ? app.timeline.total : T;
    const views = app.isMill() ? [app.mview] : app.views;
    let url = null;
    for (const v of views) {
      if (!v || !v.cv || !v.cv.offsetParent) continue;
      v.draw(); url = v.cv.toDataURL('image/png'); break;
    }
    return url;
  } catch { return null; }
  finally { app.time = T; app.refreshPlayback(true); }
}

export function sheetHtml(app, standalone) {
  const sum = toolSummary(app), vis = shown(app, sum), m = app.machine(), st = app.stock(), o = sheetOf(app), total = app.timeline ? app.timeline.total : 0, mr = materialRow(app, o.mat);
  const sk = millSheet(app, o) || sketchSvg(app, o), img = o.pic || !sk ? simImage(app) : null, pre = c => (sum.length > 1 ? esc(c.label) + ' ' : '');
  const names = sum.map(c => c.name).filter((v, i, a) => v && a.indexOf(v) === i).join(' / ');
  const zeroRows = [];
  for (const c of sum) {
    const res = app.timeline.ch[c.side].res;
    for (const [k, z] of Object.entries(res.zero || {})) {
      if ((z.X || z.Z) && (z.X?.v == null && z.Z?.v == null)) continue;
      if (z.X || z.Z) zeroRows.push(`${pre(c)}<b>G${esc(k)}</b> X${z.X && z.X.v != null ? num(z.X.v) : '–'} Z${z.Z && z.Z.v != null ? num(z.Z.v) : '–'}`);
      else if (z.off) zeroRows.push(`${pre(c)}<b>${esc(k)}</b> ${['x', 'y', 'z', 'a', 'c'].filter(a => z.off[a]).map(a => a.toUpperCase() + num(z.off[a])).join(' ') || '0'}`);
    }
  }
  const css = `
    .sheet { font: 10.5px/1.3 Arial, Helvetica, sans-serif; color: #000; background: #fff; }
    .sheet h1 { font-size: 17px; margin: 0 0 3px; } .sheet h2 { font-size: 12px; margin: 0 0 3px; } .sheet h3 { font-size: 11px; margin: 0 0 1.5mm; padding-bottom: .8mm; border-bottom: .4mm solid #000; }
    .sheet .meta { display: flex; flex-wrap: wrap; gap: 0 7mm; margin-bottom: 2.5mm; padding-bottom: 1.5mm; border-bottom: .4mm solid #000; }
    .sheet table { border-collapse: collapse; width: 100%; } .sheet th, .sheet td { border: .2mm solid #999; padding: 1px 4px; text-align: left; vertical-align: top; } .sheet th { background: #eee; } .sheet tr { break-inside: avoid; }
    .sheet .bs-tabs { display: grid; gap: 5mm; margin-top: 3mm; align-items: start; } .sheet .bs-tabs.two { grid-template-columns: 1fr 1fr; } .sheet .bs-tabs.two table { font-size: 9px; } .sheet .bs-tabs.two th, .sheet .bs-tabs.two td { padding: 1px 2.5px; }
    .sheet .bs-top { display: grid; gap: 3mm; grid-template-columns: 1fr 45mm; align-items: start; } .sheet .bs-top.two { grid-template-columns: 43mm 1fr 43mm; }
    .sheet .bs-top.por { grid-template-columns: 1fr 1fr; } .sheet .bs-top.por .bs-mid { grid-column: 1 / -1; grid-row: 1; } .sheet .bs-top.por:not(.two) .bs-col { grid-column: 1 / -1; display: grid; grid-template-columns: 1fr 1fr 1fr; } .sheet .bs-top.nosk { grid-template-columns: 1fr 1fr; }
    .sheet .bs-card { display: flex; gap: 2mm; align-items: center; margin-bottom: 1.5mm; break-inside: avoid; } .sheet .bs-card > div { min-width: 0; overflow-wrap: anywhere; } .sheet .bs-card svg { width: 13mm; height: 13mm; flex: none; border: .2mm solid #999; } .sheet .bs-card small { display: block; font-size: 8.5px; color: #333; }
    .sheet .bs-top.two .l .bs-card { flex-direction: row-reverse; text-align: right; } .sheet .bs-top.two .l h3 { text-align: right; } .sheet .bs-top.por.two .l .bs-card { flex-direction: row; text-align: left; } .sheet .bs-top.por.two .l h3 { text-align: left; }
    .sheet .lt-i { fill: #e2a400; stroke: #000; stroke-width: .5; vector-effect: non-scaling-stroke; } .sheet .lt-s { fill: #ccd0d4; } .sheet .lt-c { stroke: #c00000; fill: none; }
    .sheet .bs-top.mill { grid-template-columns: 1fr; } .sheet .mv-grid { display: flex; flex-wrap: wrap; gap: 4mm 5mm; } .sheet .mv { width: calc(50% - 2.5mm); break-inside: avoid; } .sheet .mv.f { width: 100%; }
    .sheet svg.sk { display: block; width: 100%; height: auto; } .sheet img { max-width: 100%; max-height: 90mm; border: .2mm solid #999; margin-top: 3mm; }
    .sheet .note { margin-top: 3mm; white-space: pre-wrap; border: .4mm solid #000; padding: 1.5mm 2mm; font-size: 12px; } .sheet .lines { margin-top: 3mm; } .sheet .lines div { border-bottom: .2mm solid #aaa; height: 6.5mm; }
    @page { size: A4 ${o.page === 'p' ? 'portrait' : 'landscape'}; margin: 10mm; } @media print { .sheet * { -webkit-print-color-adjust: exact; print-color-adjust: exact; } }`;
  const I = (k, v) => `<span>${k}: <b>${v}</b></span>`;
  const inner = `<div class="sheet">
    <h1>Beállítólap${names ? ' – ' + esc(names) : ''}</h1>
    <div class="meta">${I('Gép', esc(m.name))}${mr ? I(mr[0], esc(mr[1])) : ''}${I('Dátum', new Date().toLocaleDateString('hu-HU'))}${I('Ciklusidő (becsült)', fmtTime(total))}${st ? I('Homlok', `Z${num(st.z1, 2)}`) : ''}${zeroRows.map(z => `<span>${z}</span>`).join('')}</div>
    ${topPart(app, vis, sk, o.page)}${img ? `<img src="${img}" alt="szerszámpálya">` : ''}
    ${o.note.trim() ? `<div class="note">${esc(o.note)}</div>` : ''}
    ${tables(app, vis, false)}
    ${o.note.trim() ? '' : '<div class="lines"><div></div><div></div></div>'}
    <p style="font-size:9px;color:#555;margin:2mm 0 0">LemonNC – a pálya és az idők szimulációs becslések; a gépen mindig ellenőrizd!</p>
  </div>`;
  if (!standalone) return { inner, css };
  return `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><title>Beállítólap${names ? ' – ' + esc(names) : ''}</title><style>body{margin:0}${css} @media screen{.sheet{box-sizing:border-box;max-width:${o.page === 'p' ? 210 : 297}mm;margin:0 auto;padding:10mm}}</style></head><body>${inner}</body></html>`;
}

// a rendszer nyomtatójának szánt lap: a margót a lap maga adja, minden oldalon (a táblázat ismétlődő feje és lába), mert a nyomtatóé készülékenként más
const pagePad = html => html.replace('margin: 10mm; }', 'margin: 0; }').replace('<body>', '<body><style>.pg{width:100%;border-collapse:collapse}.pg>*>tr>td{padding:0 10mm;border:0}.pg>thead>tr>td,.pg>tfoot>tr>td{height:10mm}@media print{.sheet{max-width:none!important;padding:0!important}}</style><table class="pg"><thead><tr><td></td></tr></thead><tfoot><tr><td></td></tr></tfoot><tbody><tr><td>').replace('</body>', '</td></tr></tbody></table></body>');

export function printSheet(app) {
  if (app.platform.printHtml) { const html = sheetHtml(app, true); return app.platform.printHtml((/<title>(.*?)<\/title>/.exec(html) || [])[1] || 'Beállítólap', pagePad(html), sheetOf(app).page !== 'p').catch(e => app.status(`A nyomtatás nem indult el: ${(e && e.message) || e}. Mentsd el HTML-ként, és nyomtasd böngészőből.`)); }
  const { inner, css } = sheetHtml(app, false);
  let host = document.getElementById('printSheet');
  if (!host) { host = document.createElement('div'); host.id = 'printSheet'; document.body.appendChild(host); }
  host.innerHTML = `<style>${css}</style>${inner}`;
  document.body.classList.add('printing');
  const done = () => { document.body.classList.remove('printing'); window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  try { window.print(); } catch { app.status('A nyomtatás itt nem érhető el – mentsd el HTML-ként, és nyisd meg böngészőben.'); }
  setTimeout(done, 60000);
}

export async function saveSheet(app) {
  const html = sheetHtml(app, true);
  const sum = toolSummary(app);
  const base = (sum.find(c => c.name) || {}).name || 'program';
  const name = base.replace(/[^\p{L}\p{N}._ -]+/gu, '_').replace(/\.[^.]*$/, '') + '_beallitolap.html';
  try {
    const r = await app.platform.saveProgramAs(name, html);
    if (r) app.status('Beállítólap mentve: ' + (r.name || name));
  } catch (e) { app.status('Mentési hiba: ' + e.message); }
}
