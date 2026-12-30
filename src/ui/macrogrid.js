// Excel-szerű makró táblázat (és marógépnél szerszámtábla)
import { toolingBar, bindToolingBar, refreshToolingBar } from './tooling.js';
import { macroInfo, varGroup, GROUP_NAMES } from '../cnc/macroinfo.js';
import { isTurning } from './lathetools.js';
import { openProfile, startProfile, profileText } from './toolprofile.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const SIDE_HU = { L: 'Bal', R: 'Jobb' };
function fmtV(v) { if (v == null) return ''; const s = (Math.round(v * 10000) / 10000).toString(); return s; }
function parseNum(s) { if (s == null) return null; const t = String(s).trim().replace(',', '.'); if (t === '') return null; const v = parseFloat(t); return isFinite(v) ? v : NaN; }

export class MacroGrid {
  constructor(app, root) {
    this.app = app; this.root = root;
    this.side = 'L'; this.tab = 'vars';
    this.filter = ''; this.group = 'used'; this.sort = { key: 'n', dir: 1 };
    this.build();
  }
  get machine() { return this.app.machine(); }
  isMill() { return this.machine.type === 'mill'; }
  build() {
    const r = this.root;
    r.innerHTML = `
      <div class="mp-head">
        <b># Makró táblázat</b>
        <span class="tabsw2" id="mgTabs"></span>
        <span class="ph-flex"></span>
        <button type="button" data-a="refresh" title="Frissítés: a program és az alprogramok újraolvasása a lemezről, makrók és szimuláció újraszámolása">Frissítés</button>
        <button type="button" data-a="close" title="Bezár">×</button>
      </div>
      <div class="mg-bar">
        <input type="search" id="mgFilter" placeholder="Keresés: szám vagy név…">
        <select id="mgGroup">${Object.entries(GROUP_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select>
 <button type="button" data-a="nextPart" title="Következő darab: a program végén kialakult értékek (közös #100–199 és tartós #500–999, mindkét oldalon) lesznek az új kezdőértékek – így a darabszámlálók lépnek">Következő darab</button>
        <button type="button" data-a="undoPart" title="Az utolsó „Következő darab” visszavonása">Vissza</button>
        <button type="button" data-a="suggest" title="A megjegyzésekben talált javasolt értékek beírása az üres mezőkbe">Javasolt értékek</button>
        <button type="button" data-a="paste" title="Táblázat beillesztése (Excelből másolt cellák: szám, érték, név)">Beillesztés</button>
        <button type="button" data-a="csvSave" title="Mentés CSV-be (Excelben megnyitható)">CSV mentése</button>
        <button type="button" data-a="csvLoad" title="Betöltés CSV-ből">CSV betöltése</button>
        <span class="mg-prof">Profil: <select id="mgProf"></select>
        <button type="button" data-a="profSave" title="A mostani kezdőértékek mentése névvel">Mentés…</button>
        <button type="button" data-a="profDel" title="Profil törlése">Törlés</button></span>
      </div>
      <div class="mp-body" id="mgBody" tabindex="-1"></div>
      <div class="mp-foot">
        <span>#</span><input type="number" id="mgNewN" placeholder="szám" min="1">
        <span>=</span><input type="text" inputmode="decimal" id="mgNewV" placeholder="érték">
        <input type="text" id="mgNewName" placeholder="név (nem kötelező)" class="mg-name">
        <button type="button" data-a="add">Hozzáad</button>
        <span class="hint" id="mgTime"></span>
      </div>`;
    r.querySelector('#mgFilter').oninput = e => { this.filter = e.target.value.trim(); this.render(true); };
    r.querySelector('#mgGroup').onchange = e => { this.group = e.target.value; this.render(true); };
    r.querySelector('#mgProf').onchange = e => this.loadProfile(e.target.value);
    r.querySelectorAll('[data-a]').forEach(b => b.onclick = () => this.act(b.dataset.a));
    // húzható fejléc
    const head = r.querySelector('.mp-head');
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button') || window.innerWidth < 820) return;
      const rc = r.getBoundingClientRect(); const ox = e.clientX - rc.left, oy = e.clientY - rc.top;
      head.setPointerCapture(e.pointerId);
      const mv = ev => { r.style.left = Math.max(0, ev.clientX - ox) + 'px'; r.style.top = Math.max(0, ev.clientY - oy) + 'px'; r.style.right = 'auto'; };
      const up = () => { head.removeEventListener('pointermove', mv); head.removeEventListener('pointerup', up); };
      head.addEventListener('pointermove', mv); head.addEventListener('pointerup', up);
    });
    r.querySelector('#mgBody').addEventListener('focusout', () => setTimeout(() => {
      const a = document.activeElement;
      if (this.stale && !(a && a.matches('#mgBody table input'))) this.render(true);
    }, 0));
    // Excelből beillesztés (több cella)
    r.querySelector('#mgBody').addEventListener('paste', e => {
      const t = (e.clipboardData || window.clipboardData).getData('text');
      if (t && /[\t\n]/.test(t.trim())) { e.preventDefault(); this.importRows(t); }
    });
  }
  open(side) {
    if (side) this.side = side;
    this.root.classList.remove('hidden');
    this.render(true);
  }
  close() { this.root.classList.add('hidden'); }
  visible() { return !this.root.classList.contains('hidden'); }

  // ---- adatok ----
  key() { return this.side === 'R' ? 'macrosR' : 'macrosL'; }
  presets() { const m = this.machine; m[this.key()] = m[this.key()] || {}; return m[this.key()]; }
  names() { const m = this.machine; m.macroNames = m.macroNames || {}; return m.macroNames; }
  info() {
    const d = this.app.docs[this.side];
    const texts = [this.app.docText(d)];
    for (const t of (d.subs || new Map()).values()) texts.push(typeof t === 'string' ? t : (t && t.text) || '');
    for (const t of (d.manualSubs || new Map()).values()) texts.push(t);
    return macroInfo(texts);
  }
  setPreset(n, v) {
    const p = this.presets();
    if (v == null) delete p[n]; else p[n] = v;
    this.changed();
  }
  changed() {
    this.app.saveSettings();
    const d = this.app.docs[this.side];
    clearTimeout(this.recalcT);
    this.recalcT = setTimeout(() => { if (d.loaded) this.app.recalc(this.side, false); }, 250);
  }

  rows() {
    const res = this.app.docs[this.side].res;
    const pre = this.presets(); const names = this.names(); const info = this.info();
    const missing = new Map((res?.readsEmpty || []).map(r => [r.n, r]));
    const used = new Set(res?.usedVars || []);
    const all = new Set([...used, ...Object.keys(pre).map(Number), ...missing.keys()]);
    const toolBases = this.isMill() ? [this.machine.toolLenBase || 0, this.machine.toolDiaBase || 0] : [];
    const out = [];
    for (const n of all) {
      if (!(n > 0)) continue;
      // a szerszámtábla változóit külön fülön kezeljük
      if (toolBases.some(b => b && n > b && n < b + 1000) && pre[n] == null) continue;
      const inf = info.get(n) || {};
      const sinName = n >= 20000 && n < 21000 ? `R${n - 20000} (Sinumerik)` : n >= 21000 && n < 22000 ? 'Sinumerik DEF változó' : '';
      out.push({ n, name: names[n] || inf.name || sinName, autoName: !names[n] && (!!inf.name || !!sinName), pre: pre[n], suggest: inf.suggest, used: used.has(n), missing: missing.get(n) || null, group: varGroup(n) });
    }
    const f = this.filter.toLowerCase();
    let list = out.filter(r => {
      if (f && !(String(r.n).includes(f.replace('#', '')) || r.name.toLowerCase().includes(f))) return false;
      if (this.group === 'all') return true;
      if (this.group === 'used') return r.used || r.pre != null || r.missing;
      if (this.group === 'missing') return !!r.missing && r.pre == null;
      return r.group === this.group;
    });
    const { key, dir } = this.sort;
    list.sort((a, b) => key === 'name' ? dir * a.name.localeCompare(b.name) : dir * (a.n - b.n));
    return list;
  }

  // Enter és ↑↓: a beírt érték mentése, majd ugyanabban az oszlopban a következő (kitölthető) sor; az utolsónál vége
  step(inp, key, dir) {
    inp.dispatchEvent(new Event('change'));
    if (inp.classList.contains('bad')) { inp.select(); return; }
    const col = [...this.root.querySelectorAll(`#mgBody input[data-${key}="${inp.dataset[key]}"]`)].filter(x => !x.disabled);
    const nx = col[col.indexOf(inp) + dir];
    if (nx) { nx.focus({ preventScroll: true }); nx.select(); nx.scrollIntoView({ block: 'nearest' }); } else if (dir > 0) inp.blur();
  }

  // ---- megjelenítés ----
  render(full) {
    if (!this.visible()) return;
    // beírás közben nem építjük újra a táblázatot (elveszne a kurzor és a félig beírt szám): csak az aktuális értékek
    // frissülnek, a teljes újrarajzolás akkor jön, amikor a kurzor elhagyja a táblázatot
    const sig = [this.tab, this.side, this.machine.id].join('|'), act = document.activeElement;
    if (full && this.sig === sig && act && act.matches('#mgBody table input') && this.root.contains(act)) { this.stale = true; full = false; }
    else if (full) { this.sig = sig; this.stale = false; }
    const app = this.app; const sides = app.activeSides();
    if (!sides.includes(this.side)) this.side = sides[0];
    const mill = this.isMill();
    if (full) {
      const tabs = sides.map(s => `<button type="button" data-s="${s}" class="${this.tab === 'vars' && s === this.side ? 'on' : ''}">${mill ? 'Változók' : SIDE_HU[s]}</button>`).join('')
        ;   // a szerszámtábla az alsó sorban önálló fül
      const T = this.root.querySelector('#mgTabs'); T.innerHTML = this.tab === 'tools' || sides.length < 2 ? '' : tabs;
      this.root.querySelector('.mp-head b').textContent = this.tab === 'tools' ? 'Szerszámtábla' : '# Makró táblázat';
      T.querySelectorAll('button').forEach(b => b.onclick = () => { this.side = b.dataset.s; this.render(true); });
      this.root.querySelector('#mgGroup').value = this.group;
      this.root.querySelector('.mg-bar').classList.toggle('tools', this.tab === 'tools');
      this.root.querySelector('.mp-head').style.display = this.tab === 'tools' ? 'none' : '';
      this.root.querySelector('.mp-foot').style.display = this.tab === 'tools' ? 'none' : '';
      this.fillProfiles();
      if (this.tab === 'tools') return this.renderTools();
      this.renderVars();
    }
    if (this.tab === 'vars') this.updateCurrent();
  }
  renderVars() {
    const list = this.rows();
    const m = this.machine;
    const sortMark = k => this.sort.key === k ? (this.sort.dir > 0 ? ' ▲' : ' ▼') : '';
    const body = this.root.querySelector('#mgBody');
    const missingCnt = list.filter(r => r.missing && r.pre == null).length;
    body.innerHTML = `<table class="mg"><thead><tr>
        <th data-k="n" class="c-n">#${sortMark('n')}</th><th data-k="name">Név${sortMark('name')}</th>
        <th class="c-v">Kezdőérték</th><th class="c-cur">Aktuális</th><th>Utolsó értékadás · állapot</th></tr></thead><tbody>${
      list.map((r, i) => `<tr data-n="${r.n}" class="g-${r.group}${r.missing && r.pre == null ? ' miss' : ''}">
        <td class="c-n">#${r.n}</td>
        <td><input enterkeyhint="go" class="mg-name${r.autoName ? ' auto' : ''}" data-col="name" data-i="${i}" value="${esc(r.name)}" placeholder="—"></td>
        <td class="c-v"><input enterkeyhint="go" data-col="v" data-i="${i}" inputmode="decimal" value="${esc(fmtV(r.pre))}" placeholder="${r.suggest != null ? 'javasolt: ' + r.suggest : 'üres'}"></td>
        <td class="c-cur"></td>
        <td class="src"></td></tr>`).join('') || `<tr><td colspan="5" class="hint">Nincs találat. ${this.group !== 'all' ? 'Válaszd a „Mind” csoportot, vagy add hozzá alul.' : ''}</td></tr>`}
      </tbody></table>
      <p class="hint mg-hint">${missingCnt ? `<b class="warnc">⚠ ${missingCnt} változót olvas a program érték nélkül</b> – töltsd ki a Kezdőérték oszlopot (piros sorok). ` : ''}A kezdőérték a gép (${esc(m.name)}) makró táblázata: a program indulásakor ezek élnek, gépenként mentve. Excelből több cellát is bemásolhatsz (szám · érték · név). Enter / ↑↓: lépés a sorok között.</p>`;
    body.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { const k = th.dataset.k; this.sort = { key: k, dir: this.sort.key === k ? -this.sort.dir : 1 }; this.render(true); });
    const inputs = [...body.querySelectorAll('input[data-col]')];
    inputs.forEach(inp => {
      const n = +inp.closest('tr').dataset.n;
      inp.addEventListener('change', () => {
        if (inp.dataset.col === 'v') {
          const v = parseNum(inp.value);
          if (Number.isNaN(v)) { inp.classList.add('bad'); return; }
          inp.classList.remove('bad'); this.setPreset(n, v);
        } else { const nm = this.names(); if (inp.value.trim()) nm[n] = inp.value.trim(); else delete nm[n]; this.app.saveSettings(); }
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); this.step(inp, 'col', e.key === 'ArrowUp' ? -1 : 1);
        }
      });
      inp.addEventListener('focus', () => inp.select());
    });
    body.querySelectorAll('td.src').forEach(td => td.addEventListener('click', e => {
      const b = e.target.closest('[data-sug]');
      if (b) { this.setPreset(+td.closest('tr').dataset.n, parseFloat(b.dataset.sug)); this.render(true); return; }
      const l = td.dataset.line; if (l) this.app.editors[this.side].setPickLine(+l, true);
    }));
    this.updateCurrent();
  }
  updateCurrent() {
    const body = this.root.querySelector('#mgBody'); if (!body) return;
    const { vals, src } = this.app.macroValuesAt(this.side, this.app.time);
    const res = this.app.docs[this.side].res;
    const miss = new Map((res?.readsEmpty || []).map(r => [r.n, r]));
    const info = this.info();
    body.querySelectorAll('tr[data-n]').forEach(tr => {
      const n = +tr.dataset.n; const v = vals.get(n);
      const cur = tr.querySelector('.c-cur'); const s = tr.querySelector('.src');
      const t = v == null ? '—' : fmtV(v);
      if (cur.textContent !== t) cur.textContent = t;
      const pre = this.presets()[n];
      tr.classList.toggle('changed', v != null && pre !== v);
      const e = src.get(n);
      let html = '', line = '';
      if (e) { html = esc(`${e.subProg ? 'O' + String(e.subProg).padStart(4, '0') + ' ' : ''}sor ${e.line + 1}: ${(e.raw || '').trim()}`); line = e.subProg ? (e.callLine ?? '') : e.line; }
      else if (pre != null) html = 'kezdőérték';
      const ms = miss.get(n);
      if (ms && pre == null) {
        html = `<span class="warnc">⚠ olvassa, de nincs értéke</span> – ${ms.prog ? 'O' + String(ms.prog).padStart(4, '0') + ' ' : ''}${ms.line + 1}. sor` + (html ? ' · ' + html : '');
        if (!ms.prog) line = ms.line;
      }
      const sug = info.get(n)?.suggest;
      if (sug != null && pre == null) html += ` <button type="button" class="sug" data-sug="${sug}" title="Javasolt érték a megjegyzésből">= ${sug}</button>`;
      if (s.dataset.h !== html) { s.innerHTML = html; s.dataset.h = html; }
      s.dataset.line = line;
    });
    const tm = this.root.querySelector('#mgTime');
    if (tm) tm.textContent = `${this.app.sidePre(this.side)}${this.app.time.toFixed(1)} s`;
  }

  // ---- szerszámtábla (maró) ----
  renderTools() {
    const m = { ...this.machine, tools: this.app.millRows() }, edited = () => { this.app.commitMill(m.tools); refreshToolingBar(this.app, body, 'L'); this.changed(); };
    const body = this.root.querySelector('#mgBody');
    const used = new Set();
    const res = this.app.docs.L.res;
    const mt = this.app.isMT(), turned = new Set();   // esztergamarón az esztergakések a saját táblájukban vannak
    if (res) for (const e of res.trace) { if (mt && isTurning(e)) turned.add(parseInt(e.tool.slice(1), 10)); if (e.tool && (!mt || e.millMode)) used.add(parseInt(e.tool.slice(1), 10)); if (!mt && e.Hl && e.tool) used.add(e.Hl); if (e.dn > 0 && e.segs.some(s => s.cc === 41 || s.cc === 42)) used.add(e.dn); }   // a G41/G42 D száma is egy sor
    if (mt) m.tools = m.tools.filter(x => used.has(+x.t) || !turned.has(+x.t) || x.own || x.name || x.len || x.dia || x.param || x.vis || x.drad);
    for (const t of used) if (!m.tools.some(x => +x.t === t)) m.tools.push({ t, name: '', len: '', dia: '' });
    m.tools.sort((a, b) => a.t - b.t);
    // a program megjegyzéséből vett név, átmérő, alak: halványabban látszik, amíg át nem írod
    const AU = m.tools.map(t => this.app.millAuto(t)), va = (i, k) => (AU[i][k] != null ? AU[i][k] : m.tools[i][k] ?? ''), ca = (i, k) => (AU[i][k] != null ? ' mg-auto" title="A program megjegyzéséből. Felülírhatod.' : '');
    const SH = [['flat','Lapos'],['ball','Gömb'],['corner','Sarok R'],['drill','Fúró csúcs'],['chamfer','Letörő, fokos'],['form','Alakos']];
    const pHint = sh => sh === 'corner' ? 'R mm' : sh === 'drill' ? '118°' : sh === 'chamfer' ? '90°' : sh === 'form' ? 'profil' : '';
    body.innerHTML = `${toolingBar(this.app, 'L')}<table class="mg"><thead><tr><th class="c-n">T</th><th>Név</th><th class="c-v">Hossz</th><th class="c-v">Átmérő</th><th>Csúcs alak</th><th class="c-v">R / szög</th><th class="c-v" title="Fokos marónál a hegy átmérője, ha nem hegyes">Hegy Ø</th><th class="c-v" title="A rajzon látható kinyúlás (ha üres: a hossz, vagy 3×Ø)">Kinyúlás</th><th class="c-v" title="A G41/G42 korrekció sugara (D). Üresen az átmérő fele. Ha a program eleve a szerszámközép pályáját írja le (CAM), ide 0 vagy a kopás kerül.">D sugár</th><th></th></tr></thead><tbody>${
      m.tools.map((t, i) => `<tr data-i="${i}" class="${used.has(+t.t) ? '' : 'unused'}"><td class="c-n">T${t.t}</td>
        <td><input enterkeyhint="go" class="mg-name${ca(i, 'name')}" data-f="name" data-i="${i}" value="${esc(va(i, 'name'))}" placeholder="—"></td>
        <td class="c-v"><input enterkeyhint="go" data-f="len" data-i="${i}" inputmode="decimal" value="${esc(t.len)}" placeholder="mm"></td>
        <td class="c-v"><input enterkeyhint="go" class="${ca(i, 'dia')}" data-f="dia" data-i="${i}" inputmode="decimal" value="${esc(va(i, 'dia'))}" placeholder="mm"></td>
        <td><select data-shape="${i}">${SH.map(([k, n]) => `<option value="${k}" ${(va(i, 'shape') || 'flat') === k ? 'selected' : ''}>${n}</option>`).join('')}</select></td>
        <td class="c-v"><input enterkeyhint="go" class="${ca(i, 'param')}" data-f="param" data-i="${i}" inputmode="decimal" value="${esc(va(i, 'param'))}" placeholder="${pHint(va(i, 'shape'))}" ${['corner', 'drill', 'chamfer'].includes(va(i, 'shape')) ? '' : 'disabled'}${t.shape === 'form' ? ' hidden' : ''}>${t.shape === 'form' ? `<button type="button" data-prof="${i}">Profil…</button>` : ''}</td>
        <td class="c-v"><input enterkeyhint="go" data-f="tipDia" data-i="${i}" inputmode="decimal" value="${esc(t.tipDia ?? '')}" placeholder="${va(i, 'shape') === 'chamfer' ? 'hegyes' : ''}" ${va(i, 'shape') === 'chamfer' ? '' : 'disabled'}></td>
        <td class="c-v"><input enterkeyhint="go" data-f="vis" data-i="${i}" inputmode="decimal" value="${esc(t.vis ?? '')}" placeholder="auto"></td>
        <td class="c-v"><input enterkeyhint="go" data-f="drad" data-i="${i}" inputmode="decimal" value="${esc(t.drad ?? '')}" placeholder="${parseFloat(va(i, 'dia')) > 0 ? +(parseFloat(va(i, 'dia')) / 2).toFixed(3) : 'Ø/2'}"></td>
        <td><button type="button" class="del" data-del="${i}" title="Sor törlése">Törlés</button></td></tr>`).join('')}</tbody></table>
      <div class="mg-addtool">T <input type="number" id="mgNewT" min="1" placeholder="szám"> <button type="button" id="mgAddT">Szerszám hozzáadása</button></div>
      <p class="hint mg-hint">Az átmérő és a csúcs alak alapján a szerszám arányos méretben látszik a szimuláción; a Kinyúlás a rajzon látható hossz (üresen: a Hossz, ha nincs: 3×Ø). D sugár: a G41/G42 korrekció sugara. Ha a programban D7 áll, a T7 sor számít, D nélkül a szerszám saját sora (üresen az átmérő fele; ha a program a szerszámközép pályáját írja, legyen 0 vagy a kopás). Sarok R: a sarokrádiusz; Fúró / Letörő: a csúcsszög (alap 118° / 90°). A program a szerszám hosszát / átmérőjét változóból olvashatja: hossz → <b>#${m.toolLenBase}+T</b>, átmérő → <b>#${m.toolDiaBase}+T</b>${m.curToolVar ? `, aktuális szerszám → <b>#${m.curToolVar}</b>` : ''} (a gép beállításaiban módosítható). Halvány sor: a program nem használja. A név átírása a programot is átírja. A dőlt név, átmérő és alak a program megjegyzéséből jön, például <b>T1 M6 (MARO D20)</b>.</p>`;
    bindToolingBar(this.app, body, () => 'L', () => this.render(true));
    body.querySelectorAll('input[data-f]').forEach(inp => {
      inp.addEventListener('change', () => {
        const t = m.tools[+inp.dataset.i]; const f = inp.dataset.f; inp.classList.remove('mg-auto');
        if (f === 'name') {   // a név a programba kerül; ha ott nincs hova (alprogramban hívott szerszám), a táblában marad
          const v = inp.value.trim(), had = t.name; t.name = ''; if (v && !this.app.renameTool('L', t.t, v)) { t.name = v; if (this.app.docs.L.loaded) this.app.status('A szerszám hívása nincs ebben a programban, ezért a név csak a táblában változott.'); }
          if (t.name === had && !had) return this.render(true);
        }
        else { const v = parseNum(inp.value); if (Number.isNaN(v)) { inp.classList.add('bad'); return; } inp.classList.remove('bad'); t[f] = v == null ? '' : v; }
        edited(); if (f === 'name' || inp.value.trim() === '') this.render(true);   // az új név új átmérőt adhat; amíg a táblában állsz, a rajzolás vár
      });
      inp.addEventListener('keydown', e => {
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault(); this.step(inp, 'f', e.key === 'ArrowUp' ? -1 : 1);
        }
      });
    });
    body.querySelectorAll('select[data-shape]').forEach(sel => sel.onchange = () => { const i = +sel.dataset.shape, t = m.tools[i], was = { shape: va(i, 'shape'), dia: va(i, 'dia'), param: va(i, 'param'), tipDia: t.tipDia };
      t.shape = sel.value; t.param = ''; if (sel.value === 'form') { const P = startProfile(was); if (P) { t.param = profileText(P); t.dia = parseFloat(was.dia); } }   // a rajzolás az eddigi szerszámból indul
      edited(); this.render(true); });
    body.querySelectorAll('[data-prof]').forEach(b => b.onclick = () => openProfile(this.app, m.tools[+b.dataset.prof], () => { edited(); this.render(true); }, va(+b.dataset.prof, 'name')));
    body.querySelectorAll('[data-del]').forEach(b => b.onclick = () => { m.tools.splice(+b.dataset.del, 1); edited(); this.render(true); });
    body.querySelector('#mgAddT').onclick = () => {
      const t = parseInt(body.querySelector('#mgNewT').value, 10); if (!(t > 0) || m.tools.some(x => +x.t === t)) return;
      m.tools.push({ t, name: '', len: '', dia: '', own: 1 }); edited(); this.render(true);
    };
  }

  // ---- műveletek ----
  async act(a) {
    const app = this.app;
    if (a === 'close') return this.close();
    if (a === 'refresh') return app.refreshAll();
    if (a === 'add') {
      const n = parseInt(this.root.querySelector('#mgNewN').value, 10);
      const v = parseNum(this.root.querySelector('#mgNewV').value);
      const nm = this.root.querySelector('#mgNewName').value.trim();
      if (!(n > 0) || Number.isNaN(v)) return;
      if (nm) { this.names()[n] = nm; }
      this.setPreset(n, v);
      this.root.querySelectorAll('.mp-foot input').forEach(i => i.value = '');
      if (this.group === 'missing') this.group = 'used';
      return this.render(true);
    }
    if (a === 'nextPart') {
      if (app.probe) return app.status('Megállás-próba közben nem léptethető a darab. Előbb zárd le a próbát.');
      const m = this.machine; const tl = app.timeline;
      if (!tl) return app.status('Nincs futtatható program.');
      m.macroUndo = { macrosL: { ...(m.macrosL || {}) }, macrosR: { ...(m.macrosR || {}) } };
      let k = 0; const changes = [];
      for (const s of app.activeSides()) {
        if (!app.docs[s].res) continue;
        const { vals } = app.macroValuesAt(s, tl.total + 1);
        const key = s === 'R' ? 'macrosR' : 'macrosL'; m[key] = m[key] || {};
        // csak a „megmaradó” változók: amelyiknek van kezdőértéke, vagy a program a saját értékéből számolja
        // (számláló: #561=#561+1), vagy érték nélkül olvassa – a program által újra beállított konstansok nem
        const res = app.docs[s].res; const keep = new Set(Object.keys(m[key]).map(Number));
        for (const r of res.readsEmpty || []) keep.add(r.n);
        const seen = new Set();
        for (const e of res.trace) for (const as of e.assigns || []) {
          if (seen.has(as.n)) continue; seen.add(as.n);
          const rhs = (e.raw || '').replace(/\([^)]*\)/g, '').split('=').slice(1).join('=');
          if (new RegExp('#\\s*' + as.n + '(?!\\d)').test(rhs)) keep.add(as.n);
        }
        for (const [n, v] of vals) {
          const g = varGroup(n);
          if (keep.has(n) && (g === 'common' || g === 'keep') && v != null && m[key][n] !== v) { if (changes.length < 6) changes.push(`#${n}: ${m[key][n] ?? 'üres'} → ${fmtV(v)}`); m[key][n] = v; k++; }
        }
      }
      app.saveSettings();
      app.pause();
      for (const s of app.activeSides()) if (app.docs[s].loaded) await app.recalc(s, false);
      app.setTime(0);
      this.render(true);
      return app.status(k ? `Következő darab – ${k} kezdőérték frissült: ${changes.join(', ')}${k > 6 ? ' …' : ''}` : 'Következő darab: nem változott kezdőérték.');
    }
    if (a === 'undoPart') {
      const m = this.machine; if (!m.macroUndo) return app.status('Nincs mit visszavonni.');
      m.macrosL = m.macroUndo.macrosL; m.macrosR = m.macroUndo.macrosR; m.macroUndo = null;
      app.saveSettings(); for (const s of app.activeSides()) if (app.docs[s].loaded) await app.recalc(s, false);
      this.render(true); return app.status('A „Következő darab” visszavonva.');
    }
    if (a === 'suggest') {
      let k = 0;
      for (const [n, inf] of this.info()) if (inf.suggest != null && this.presets()[n] == null) { this.presets()[n] = inf.suggest; k++; }
      this.changed(); this.render(true);
      return app.status(k ? `${k} javasolt érték beírva.` : 'Nincs beírható javasolt érték.');
    }
    if (a === 'paste') {
      let t = null;
      try { t = await navigator.clipboard.readText(); } catch { /* */ }
      if (!t) t = await app.promptArea('Beillesztés', 'Másold be ide a cellákat (Excelből: szám, érték, név – soronként):');
      if (t) this.importRows(t);
      return;
    }
    if (a === 'csvSave') {
      const rows = [['szam', 'nev', 'kezdoertek']];
      const pre = this.presets(); const names = this.names(); const info = this.info();
      const ns = new Set([...Object.keys(pre).map(Number), ...this.rows().map(r => r.n)]);
      [...ns].sort((x, y) => x - y).forEach(n => rows.push([n, names[n] || info.get(n)?.name || '', pre[n] ?? '']));
      if (this.isMill()) { rows.push([]); rows.push(['T', 'nev', 'hossz', 'atmero', 'csucs', 'R_szog', 'kinyulas']); this.app.millTools().forEach(t => rows.push(['T' + t.t, t.name || '', t.len ?? '', t.dia ?? '', t.shape || 'flat', t.param ?? '', t.vis ?? ''])); }
      const csv = '﻿' + rows.map(r => r.map(c => /[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c).join(';')).join('\r\n');
      const name = `makro_${this.machine.id}${this.app.lone() ? '' : '_' + (this.side === 'L' ? 'bal' : 'jobb')}.csv`;
      try { const r = await app.platform.saveProgramAs(name, csv); if (r) app.status('Makró táblázat mentve: ' + r.name); } catch (e) { app.alert('CSV mentés', esc(e.message)); }
      return;
    }
    if (a === 'csvLoad') {
      const r = await app.platform.openProgram(); if (!r) return;
      this.importRows(r.text.replace(/^﻿/, ''));
      return;
    }
    if (a === 'profSave') {
      const name = await app.prompt('Makró profil mentése', 'Profil neve (pl. alkatrész száma):', this.machine.macroProfile || '');
      if (!name) return;
      const m = this.machine; m.macroProfiles = m.macroProfiles || {};
      m.macroProfiles[name] = { macrosL: { ...(m.macrosL || {}) }, macrosR: { ...(m.macrosR || {}) }, tools: JSON.parse(JSON.stringify(this.app.millTools())) };
      m.macroProfile = name; app.saveSettings(); this.fillProfiles();
      return app.status(`Profil mentve: ${name}`);
    }
    if (a === 'profDel') {
      const m = this.machine; const n = m.macroProfile; if (!n || !m.macroProfiles?.[n]) return;
      if (!(await app.confirm('Profil törlése', `Törlöd a(z) „${esc(n)}” profilt? (A jelenlegi értékek maradnak.)`))) return;
      delete m.macroProfiles[n]; m.macroProfile = null; app.saveSettings(); this.fillProfiles();
    }
  }
  fillProfiles() {
    const m = this.machine; const sel = this.root.querySelector('#mgProf');
    const names = Object.keys(m.macroProfiles || {});
    sel.innerHTML = `<option value="">— nincs —</option>` + names.map(n => `<option ${n === m.macroProfile ? 'selected' : ''}>${esc(n)}</option>`).join('');
  }
  async loadProfile(name) {
    const m = this.machine; const p = m.macroProfiles?.[name];
    if (!name || !p) { m.macroProfile = null; this.app.saveSettings(); return; }
    m.macrosL = { ...p.macrosL }; m.macrosR = { ...p.macrosR }; if (p.tools && this.isMill()) this.app.commitMill(JSON.parse(JSON.stringify(p.tools)));
    m.macroProfile = name;
    this.app.saveSettings();
    for (const s of this.app.activeSides()) if (this.app.docs[s].loaded) await this.app.recalc(s, false);
    this.render(true); this.app.status(`Profil betöltve: ${name}`);
  }
  // Excel / CSV sorok: "#100<TAB>12.5<TAB>név", "100;12,5;név", "T4;név;200.2;32.75"
  importRows(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
    let nv = 0, nt = 0, tr = null;
    const m = this.machine; const pre = this.presets(); const names = this.names();
    for (const l of lines) {
      const cells = l.includes('\t') ? l.split('\t') : l.split(/;|,(?=\s*[#A-Za-z"])/);
      const c = cells.map(x => x.trim().replace(/^"|"$/g, ''));
      if (/^T\s*\d+$/i.test(c[0])) {
        const t = parseInt(c[0].replace(/\D/g, ''), 10); 
        const R = tr ||= this.app.millRows(); let row = R.find(x => +x.t === t); if (!row) { row = { t, name: '', len: '', dia: '' }; R.push(row); }
        if (c[1]) row.name = c[1];
        const L = parseNum(c[2]), D = parseNum(c[3]);
        if (L != null && !Number.isNaN(L)) row.len = L; if (D != null && !Number.isNaN(D)) row.dia = D;
        if (['flat', 'ball', 'corner', 'drill', 'chamfer'].includes(c[4])) row.shape = c[4];
        const P = parseNum(c[5]), V = parseNum(c[6]);
        if (P != null && !Number.isNaN(P)) row.param = P; if (V != null && !Number.isNaN(V)) row.vis = V;
        nt++; continue;
      }
      const n = parseInt(String(c[0]).replace(/^#/, ''), 10);
      if (!(n > 0)) continue;
      // érték: 2. oszlop, ha szám; különben 3.
      let v = parseNum(c[1]), name = c[2];
      if ((v == null || Number.isNaN(v)) && c[2] != null && !Number.isNaN(parseNum(c[2]))) { v = parseNum(c[2]); name = c[1]; }
      if (v != null && !Number.isNaN(v)) { pre[n] = v; nv++; }
      if (name && !/^[-+]?\d*[.,]?\d+$/.test(name)) names[n] = name;
    }
    if (tr) this.app.commitMill(tr);
    this.changed(); this.render(true);
    this.app.status(`Beillesztve: ${nv} makróérték${nt ? `, ${nt} szerszám` : ''}.`);
  }
}
