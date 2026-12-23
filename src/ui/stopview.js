// Megállás-próba ablaka: típusonként végigpróbálja a makró számlálók riasztásait, és bármelyiket megmutatja a szimulációban.
import { scanStops, pickVar, checkStops, runProbe, caseText, condText } from '../cnc/stopcheck.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const NM = { L: 'Bal', R: 'Jobb' }, O = n => (typeof n === 'number' ? 'O' + String(n).padStart(4, '0') : `<${n}>`);

export async function openStopCheck(app) {
  if (app.isMill()) return app.status('A megállás-próba esztergaprogramokhoz való.');
  const sides = app.activeSides().filter(s => app.docs[s].loaded), two = app.activeSides().length > 1;
  if (!sides.length) return app.alert('Megállás-próba', '<p>Előbb nyiss meg egy programot. Két revolvernél a bal és a jobb oldalit is.</p>');
  app.pause();
  const dlg = app.dialog({ title: 'Megállás-próba', body: '<div class="sc"><p>Alprogramok keresése…</p></div>', buttons: [['Bezár', null, true]] }); dlg.classList.add('wide');
  const box = dlg.querySelector('.sc');
  const chans = () => Object.fromEntries(sides.map(s => [s, { text: app.docText(app.docs[s]), subs: app.subTexts(app.docs[s]), opts: app.latheOpts(s) }]));
  const pick = pickVar(sides.map(s => { const c = chans()[s]; return scanStops(c.text, c.subs); }));
  await loadSubs(app, sides, chans, pick);
  if (!dlg.open) return;
  const C = chans(), res = new Map(), vals = pick ? pick.values : [null];
  const cur0 = pick && sides.map(s => C[s].opts.vars[pick.n]).find(v => v != null);
  const get = v => { if (!res.has(v)) res.set(v, checkStops(C, pick ? { n: pick.n, v } : null)); return res.get(v); };
  const lack = r => sides.some(s => r.missing[s].length) && !r.reached;
  const st = r => (lack(r) ? '' : r.level);
  let cur = vals.includes(cur0) ? cur0 : null;
  if (cur == null) cur = vals.find(v => !lack(get(v))) ?? vals[0];
  const show = c => {
    dlg.close();
    app.probe = { over: c.over };
    const txt = c.ts.length ? c.ts.map(t => `${two ? NM[t.side] + ' ' : ''}#${t.n} = ${t.start}`).join(', ') : 'számlálók nulláról';
    app.shell.banner(`Megállás-próba: ${pick ? `#${pick.n} = ${cur}, ` : ''}${txt}. A makrótáblázatod nem változik.`, [['Másik eset', () => openStopCheck(app)], ['Próba vége', () => endProbe(app)]]);
    recalcAll(app).then(() => app.setTime(app.timeline ? app.timeline.total : 0));
  };
  const draw = () => {
    const r = get(cur), title = c => c.ts.map(t => `${two ? NM[t.side] + ' ' : ''}${condText(t)}`).join(' és ');
    const row = c => `<div class="sc-c ${c.level === 'ok' && c.stuck ? 'warn' : c.level}"><div><b>${esc(title(c))}</b>${c.ts.length === 1 && c.ts[0].msg ? ` <small>${esc(c.ts[0].msg)}</small>` : ''}<p>${esc(caseText(c))}${c.stuck ? ' <b>Újraindítás után azonnal megint kiáll</b>, mert a számláló ezen az értéken marad.' : ''}</p></div><button type="button" class="btn" data-i="${r.cases.indexOf(c)}">Megnézem</button></div>`;
    const one = r.cases.filter(c => c.ts.length === 1), pair = r.cases.filter(c => c.ts.length === 2), nb = r.cases.filter(c => c.level !== 'ok' || c.stuck).length, bad = r.cases.filter(c => c.level === 'bad').length;
    const miss = sides.flatMap(s => r.missing[s].map(n => `${two ? NM[s] + ' ' : ''}${O(n)}`));
    box.innerHTML = `${pick ? `<div class="sc-pick"><span>Típus, #${pick.n} =</span>${vals.map(v => `<button type="button" class="btn ${v === cur ? 'on' : ''}" data-v="${v}">${res.has(v) ? `<i class="${st(res.get(v))}"></i>` : '<i></i>'}${v}</button>`).join('')}</div>` : ''}
      ${two && sides.length < 2 ? `<p><b>Csak a ${NM[sides[0]].toLowerCase()} oldal van megnyitva</b>, így a másik oldal viselkedését nem tudom megnézni.</p>` : ''}
      ${lack(r) ? `<p class="sc-sum">Ehhez a típushoz hiányzik egy alprogram.</p><p>Nem találom: ${esc(miss.join(', '))}. Tedd a főprogram mellé, vagy töltsd be az Alprogramok ablakban.</p>`
      : `<p class="sc-sum">${r.plain.stop ? 'Számlálók nélkül is megáll a program.' : !r.cases.length ? 'Ennél a típusnál nem találtam számlálóhoz kötött riasztást.' : bad ? `${bad} esetben az egyik oldal kiáll, a másik tovább dolgozik.` : nb ? `${nb} esetet érdemes megnézni, a többi rendben.` : 'Rendben: megálláskor egyik oldal sem dolgozik tovább.'}</p>
      ${miss.length ? `<p>Hiányzó alprogram, a próbából kimaradt: ${esc(miss.join(', '))}.</p>` : ''}
      ${r.plain.stop ? row0(r, two) : ''}
      ${one.length ? `<h4>${two ? 'Csak az egyik oldal éri el a határt' : 'Riasztások'}</h4>${one.map(row).join('')}` : ''}
      ${pair.length ? `<h4>Mindkét oldal egyszerre éri el</h4>${pair.map(row).join('')}` : ''}
      ${r.notes.length ? `<h4>Számlálók</h4>${r.notes.map(n => `<div class="sc-c warn"><div><b>${two ? NM[n.side] + ' ' : ''}#${n.n}</b><p>${n.kind === 'unchecked' ? 'Ennél a típusnál számolja, de a határát nem vizsgálja, ezért nem fog kiállni miatta.' : 'Ennél a típusnál a határát vizsgálja, de nem növeli.'}</p></div></div>`).join('')}` : ''}
      ${r.never.length ? `<p><small>A programban szerepel, de ennél a típusnál nem fordulhat elő: ${esc(r.never.map(t => `${two ? NM[t.side].toLowerCase() + ' ' : ''}${condText(t)}`).join(', '))}.</small></p>` : ''}`}
      <p><small>A próba a szinkront szigorúan veszi: eltérő kódnál mindkét oldal áll. Hogy riasztáskor és eltérő kódnál a te géped pontosan mit tesz, a vezérlő beállításától függ, ezért a gépen is ellenőrizd.</small></p>`;
    box.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { cur = +b.dataset.v; draw(); });
    box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => show(r.cases[+b.dataset.i]));
    const p0 = box.querySelector('[data-p]'); if (p0) p0.onclick = () => show({ over: r.base, ts: [] });
  };
  draw();
  // a többi típus a háttérben, hogy a jelölésük is látszódjon
  for (const v of vals) { if (res.has(v)) continue; await new Promise(r => setTimeout(r, 10)); if (!dlg.open) return; get(v); const i = box.querySelector(`[data-v="${v}"] i`); if (i) i.className = st(res.get(v)); }
}
const row0 = (r, two) => { const c = r.plain, S = c.stop, a = Object.entries(S.alarms).map(([s, x]) => `${two ? NM[s] + ': ' : ''}${x.msg || '#3000=' + x.code}`), h = Object.entries(S.held).map(([s, x]) => `${NM[s]} M${x.code}`); return `<div class="sc-c bad"><div><b>Nullázott számlálókkal</b><p>${esc(a.length ? 'Riasztás: ' + a.join(', ') + '.' : 'A két oldal eltérő szinkronkódnál ragad: ' + h.join(', ') + '.')}</p></div><button type="button" class="btn" data-p>Megnézem</button></div>`; };

const recalcAll = async app => { for (const s of app.activeSides()) if (app.docs[s].loaded) await app.recalc(s, false); };
export function endProbe(app) { if (!app.probe) return; app.probe = null; app.pause(); recalcAll(app).then(() => app.setTime(0)); }

// a típusonként eltérő alprogramok (M98 P#…) megkeresése a főprogram mellett; az Alprogramok lista közben nem változik
async function loadSubs(app, sides, chans, pick) {
  const keep = sides.map(s => [app.docs[s].dynCalls, app.docs[s].subCalls]), asked = app._askedTree; app._askedTree = true;
  try {
    for (let k = 0; k < 4; k++) {
      let more = false; const C = chans();
      for (const s of sides) {
        const d = app.docs[s], need = new Set();
        for (const v of pick ? pick.values : [null]) for (const n of runProbe({ [s]: C[s] }, pick ? { [s]: { [pick.n]: v } } : {}).res[s].subsMissing) need.add(n);
        const nw = [...need].filter(n => !(d._scTried ||= new Set()).has(n)); if (!nw.length) continue;
        nw.forEach(n => d._scTried.add(n)); more = true;
        d.dynCalls = new Set([...(d.dynCalls || []), ...need]);
        await app.resolveSubsFor(d, s, app.docText(d), false);
      }
      if (!more) break;
    }
  } finally { sides.forEach((s, i) => { const d = app.docs[s]; [d.dynCalls, d.subCalls] = keep[i]; delete d._scTried; }); app._askedTree = asked; }
}
