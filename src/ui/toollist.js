// Szerszámlista, ciklusidő szerszámonként és nyomtatható beállítólap
import { stockOf } from '../cnc/stock.js';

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
  if (app.isMill()) return 'Program';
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
    out.push({ side: s, label: chanLabel(app, s), name: chName(app, s), groups: groups.filter(x => x.cut > 0 || (x.tool !== '—' && x.t1 - x.t0 > 0.05)), total });
  }
  return out;
}
function chName(app, s) {
  const d = app.isMT() && s === 'R' ? app.docs.L : app.docs[s];
  return d && d.name ? d.name : '';
}

function tableHtml(app, c, clickable) {
  const lathe = !app.isMill();
  const rows = c.groups.map((g, i) => `<tr${clickable ? ` data-s="${c.side}" data-t="${g.t0}"` : ''}>
    <td>${i + 1}</td><td><b>${esc(g.tool)}</b></td><td>${esc(g.name)}</td><td>${g.line + 1}</td>
    <td>${fmtTime(g.t0)}</td><td><b>${fmtTime(g.t1 - g.t0)}</b></td><td>${fmtTime(g.cut)}</td>
    <td>${esc([...g.S].join(', '))}</td><td>${esc([...g.F].join(', '))}</td>
    ${lathe ? `<td>${isFinite(g.rMin) ? `Ø${num(2 * g.rMin, 2)}…${num(2 * g.rMax, 2)}<br>Z${num(g.zMin, 2)}…${num(g.zMax, 2)}` : ''}</td>` : ''}</tr>`).join('');
  return `<table class="tl-table"><thead><tr><th>#</th><th>Szerszám</th><th>Megnevezés</th><th>Sor</th><th>Kezdés</th><th>Idő</th><th>Forgácsolás</th><th>Fordulat</th><th>Előtolás</th>${lathe ? '<th>Tartomány</th>' : ''}</tr></thead><tbody>${rows || `<tr><td colspan="10">Nincs szerszám.</td></tr>`}</tbody></table>`;
}

export function openToolList(app) {
  const sum = toolSummary(app);
  if (!sum.length) { app.status('Nincs betöltött program.'); return; }
  const total = app.timeline ? app.timeline.total : 0;
  const body = `<p class="hint">Kattints egy sorra: a szimuláció a szerszám első mondatára ugrik. Az idők a szimuláció becslései (gyorsjárat, előtolás, szerszámcsere ideje a gép beállításai szerint) – a valós gépidő ettől eltérhet.</p>
    ${sum.map(c => `<h4>${esc(c.label)}${c.name ? ' – ' + esc(c.name) : ''} <span class="hint">(${fmtTime(c.total)})</span></h4>${tableHtml(app, c, true)}`).join('')}
    <p><b>Teljes ciklusidő: ${fmtTime(total)}</b></p>`;
  const dlg = app.dialog({
    title: 'Szerszámlista és ciklusidő', body,
    buttons: [['Beállítólap nyomtatása', 'print'], ['Beállítólap mentése (HTML)', 'save'], ['Bezár', null, true]],
  });
  dlg.classList.add('wide');
  dlg.querySelectorAll('tr[data-t]').forEach(tr => tr.onclick = () => {
    app.time = +tr.dataset.t + 1e-6; app.refreshPlayback(true); dlg.close();
  });
  const bPrint = [...dlg.querySelectorAll('button')].find(b => b.value === 'print' || /nyomtatása/.test(b.textContent));
  const bSave = [...dlg.querySelectorAll('button')].find(b => b.value === 'save' || /mentése \(HTML\)/.test(b.textContent));
  if (bPrint) bPrint.onclick = (ev) => { ev.preventDefault(); printSheet(app); };
  if (bSave) bSave.onclick = async (ev) => { ev.preventDefault(); await saveSheet(app); };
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
  const sum = toolSummary(app);
  const m = app.machine();
  const st = !app.isMill() ? stockOf(m) : null;
  const total = app.timeline ? app.timeline.total : 0;
  const img = simImage(app);
  const date = new Date();
  const names = sum.map(c => c.name).filter((v, i, a) => v && a.indexOf(v) === i).join(' / ');
  const zeroRows = [];
  for (const c of sum) {
    const res = app.timeline.ch[c.side].res;
    for (const [k, z] of Object.entries(res.zero || {})) {
      if ((z.X || z.Z) && (z.X?.v == null && z.Z?.v == null)) continue;
      if (z.X || z.Z) zeroRows.push(`<tr><td>${esc(c.label)}</td><td>G${esc(k)}</td><td>X ${z.X && z.X.v != null ? num(z.X.v) : '–'}</td><td>Z ${z.Z && z.Z.v != null ? num(z.Z.v) : '–'}</td></tr>`);
      else if (z.off) zeroRows.push(`<tr><td>${esc(c.label)}</td><td>${esc(k)}</td><td colspan="2">${['x', 'y', 'z', 'a', 'c'].filter(a => z.off[a]).map(a => a.toUpperCase() + ' ' + num(z.off[a])).join('  ') || '0'}</td></tr>`);
    }
  }
  const css = `
    .sheet { font: 12px/1.35 Arial, Helvetica, sans-serif; color: #000; background: #fff; padding: 8mm; }
    .sheet h1 { font-size: 18px; margin: 0 0 4px; } .sheet h2 { font-size: 14px; margin: 12px 0 4px; border-bottom: 1px solid #000; }
    .sheet table { border-collapse: collapse; width: 100%; margin: 4px 0; }
    .sheet th, .sheet td { border: 1px solid #888; padding: 3px 5px; text-align: left; vertical-align: top; }
    .sheet th { background: #eee; } .sheet .meta td { border: 0; padding: 1px 8px 1px 0; }
    .sheet img { max-width: 100%; max-height: 90mm; border: 1px solid #888; margin-top: 4px; }
    .sheet .notes div { border-bottom: 1px solid #aaa; height: 7mm; }`;
  const inner = `<div class="sheet">
    <h1>Beállítólap${names ? ' – ' + esc(names) : ''}</h1>
    <table class="meta"><tr><td>Gép:</td><td><b>${esc(m.name)}</b></td><td>Dátum:</td><td>${date.toLocaleDateString('hu-HU')}</td></tr>
      <tr><td>Ciklusidő (becsült):</td><td><b>${fmtTime(total)}</b></td><td>Programok:</td><td>${sum.map(c => esc(c.label) + ': ' + esc(c.name || '–')).join('<br>')}</td></tr>
      ${st ? `<tr><td>Nyersdarab:</td><td colspan="3">Ø${num(st.R * 2, 2)}${st.Ri > 0 ? ' / furat Ø' + num(st.Ri * 2, 2) : ''} × ${num(st.z1 - st.z0, 2)} mm, homlok Z${num(st.z1, 2)}</td></tr>` : ''}</table>
    ${zeroRows.length ? `<h2>Nullpontok</h2><table>${zeroRows.join('')}</table>` : ''}
    ${sum.map(c => `<h2>${esc(c.label)}${c.name ? ' – ' + esc(c.name) : ''} (${fmtTime(c.total)})</h2>${tableHtml(app, c, false)}`).join('')}
    ${img ? `<h2>Szerszámpálya</h2><img src="${img}" alt="szerszámpálya">` : ''}
    <h2>Megjegyzések</h2><div class="notes"><div></div><div></div><div></div><div></div></div>
    <p style="font-size:10px;color:#555">ChipLine – a pálya és az idők szimulációs becslések; a gépen mindig ellenőrizd!</p>
  </div>`;
  if (!standalone) return { inner, css };
  return `<!DOCTYPE html><html lang="hu"><head><meta charset="utf-8"><title>Beállítólap${names ? ' – ' + esc(names) : ''}</title><style>body{margin:0}${css} @page{size:A4;margin:10mm}</style></head><body>${inner}</body></html>`;
}

export function printSheet(app) {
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
