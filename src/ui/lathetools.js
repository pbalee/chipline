// Szerszámtábla esztergán: szerszámonként a lapka alakja, mérete, állása és a szár – a rajzhoz.
import { toolingBar, bindToolingBar, refreshToolingBar } from './tooling.js';
import { SHAPES, POSES, hasZp, fullTool, toolShape, suggestTool, toolNum, toolKey, baseKey, defAt } from '../cnc/lathetool.js';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const T2 = n => 'T' + String(n).padStart(2, '0');
const sizeName = { R: 'Átmérő', G: 'Szélesség', F: 'Átmérő' };

// esztergamarón a T szám egyben a szerszám száma (nincs benne a korrekció)
export const turnToolNum = (app, t) => (app.isMT() ? parseInt(String(t || '').slice(1), 10) || null : toolNum(t));
// esztergamarón: a mondat esztergálás (nem hajtott szerszám)
export const isTurning = e => !!e.tool && !e.millMode && e.segs.some(q => (q.type === 'feed' || q.type === 'arc') && !q.mm);

export class LatheTools {
  constructor(app) { this.app = app; this.sel = null; }
  sides() { const A = this.app, tl = A.timeline; return A.isMT() ? (tl && Object.keys(tl.ch).length ? Object.keys(tl.ch) : ['L']) : A.activeSides(); }
  store(side) { return this.app.latheTools()[side] || {}; }
  def(side, n) { const M = this.store(side); return this.app.isMT() ? M[n] : defAt(M, n); }
  label(n) { return n > 99 && !this.app.isMT() ? 'T' + String(n).padStart(4, '0') : T2(n); }
  // a programban használt és a már megadott szerszámok, oldalanként
  list() {
    const A = this.app, tl = A.timeline, out = [];
    for (const s of this.sides()) {
      const seen = new Map(), ch = tl && tl.ch[s], raw = A.rawLathe()[s] || {}, mt = A.isMT(), vars = new Map();   // vars: szerszám -> a hozzá használt korrekciók
      if (ch) for (const e of ch.res.trace) {
        if (mt && !isTurning(e)) continue; const n = mt ? turnToolNum(A, e.tool) : toolKey(e.tool); if (!n) continue; const nm = e.toolName ? e.toolName.replace(/^T\d+\s*/i, '') : ''; if (!seen.get(n)) seen.set(n, nm);
        const b = mt ? n : baseKey(n); if (!vars.has(b)) vars.set(b, new Set()); if (mt || !/\d00$/.test(e.tool)) vars.get(b).add(n);
      }
      const notes = A.docs[s] && A.docs[s].notes, name = n => (notes && (!mt || s === 'L') && (notes.get(n) || (!mt && notes.get(baseKey(n))))) || seen.get(n) || ''; const rows = new Map();
      // a T0405 csak akkor külön sor, ha a szerszámnak több korrekciója van, vagy már külön meg van adva
      for (const [b, V] of vars) { const own = [...V].filter(n => n !== b && raw[n]); if (V.size < 2 && !own.length) rows.set(b, [...new Set([b, ...V])]); else for (const n of V) rows.set(n, [n]); }
      for (const n of Object.keys(raw)) if (!rows.has(+n) && !(vars.has(+n) && +n < 100)) rows.set(+n, [+n]);
      const at = n => (mt || n < 100 ? n * 100 : n + .5);
      [...rows].sort((a, b) => at(a[0]) - at(b[0])).forEach(([n, keys]) => { const d = raw[n]; out.push({ s, n, name: (d && d.name) || name(keys[keys.length - 1]) || name(n), keys }); });
    }
    return out;
  }
  // rajz: a kép iránya ugyanaz, mint a gép alapnézete
  map(side) {
    const v = this.app.isMT() ? !!(this.app.machine().mt && this.app.machine().mt.orient === 'v') : this.app.homeView ? this.app.homeView() === 'v' : this.app.latheNamed() !== 'h';
    return v ? ([r, z]) => [side === 'L' && !this.app.isMT() ? -r : r, -z] : ([r, z]) => [z, -r];
  }
  svg(def, side, px) {
    const q = toolShape(def), map = this.map(side);
    if (!q) return `<svg viewBox="-20 -34 40 40" width="${px}" height="${px}" aria-hidden="true"><path d="M0 0L-7-16H7Z" class="lt-i"/><path d="M-7-32H7V-16H-7Z" class="lt-s"/></svg>`;
    const I = q.insert.map(map), xs = I.map(p => p[0]).concat(0), ys = I.map(p => p[1]).concat(0), w = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 1.9;
    const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2, P = a => a.map(p => p.map(n => n.toFixed(3)).join(' ')).join('L'), k = w / px;
    return `<svg viewBox="${cx - w / 2} ${cy - w / 2} ${w} ${w}" width="${px}" height="${px}" aria-hidden="true">${q.shank ? `<path d="M${P(q.shank.map(map))}Z" class="lt-s"/>` : ''}<path d="M${P(I)}Z" class="lt-i"/>${px > 60 ? `<path d="M${-9 * k} 0H${9 * k}M0 ${-9 * k}V${9 * k}" class="lt-c" stroke-width="${1.6 * k}"/>` : ''}</svg>`;
  }
  render(root, force) {
    this.root = root; const L = this.list(), two = this.sides().length > 1, SD = this.app.isMT() ? { L: 'Felső ', R: 'Alsó ' } : { L: 'Bal ', R: 'Jobb ' };
    const sig = JSON.stringify([this.app.machine().id, L, this.sides().map(q => [this.app.toolDoc(q).id, !!this.app.ownTooling(q)])]);
    if (!force && sig === this.sig && root.firstChild) return;   // lejátszás, újraszámolás közben a mezők a helyükön maradnak
    if (!force && root.contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName) && this.sel && L.some(q => q.s === this.sel.s && q.n === this.sel.n)) return;
    this.sig = sig;
    root.classList.toggle('lt-wide', this.table = L.length > 0 && (this.app.settings.view.ltTable ?? root.clientWidth >= 720));
    if (!L.length) { root.innerHTML = this.app.isMT() && this.app.timeline ? '<p>Ebben a programban nincs esztergálás.</p>' : '<p>Nyiss meg egy programot, és itt megadhatod a benne lévő szerszámok alakját.</p>'; return; }
    if (!this.sel || !L.some(q => q.s === this.sel.s && q.n === this.sel.n)) this.sel = { s: L[0].s, n: L[0].n };
    const { s, n } = this.sel, cur = L.find(q => q.s === s && q.n === n), def = this.def(s, n) || {}, f = fullTool(def), own = (this.app.rawLathe()[s] || {})[n], au = this.app.latheAuto(s, n), sg = !def.shape && !own && !au && suggestTool(cur.name);
    const poses = Object.entries(POSES).filter(([k]) => def.shape === 'P' ? /^[kb][ot]$/.test(k) : k !== 'hn' || ['V35', 'D55', 'T60', 'R', 'G'].includes(def.shape));
    const fld = (k, name, ph, unit) => `<label><span>${name}</span><span class="lt-f"><input type="text" inputmode="decimal" enterkeyhint="go" data-k="${k}" value="${esc(def[k] ?? '')}" placeholder="${ph}"><small>${unit}</small></span></label>`;
    if (this.table) return this.renderTable(root, L, s, two ? SD : null);
    const quad = f && POSES[f.pose].sr && POSES[f.pose].sz;
    root.innerHTML = `${this.bar(s)}<div class="lt">
      <div class="lt-list">${L.map(q => `<button type="button" data-s="${q.s}" data-n="${q.n}" class="${q.s === s && q.n === n ? 'on' : ''}" aria-pressed="${q.s === s && q.n === n}">${this.svg(this.def(q.s, q.n), q.s, 34)}<span><b>${two ? SD[q.s] : ''}${this.label(q.n)}</b><small>${esc(q.name) || '&nbsp;'}</small></span></button>`).join('')}</div>
      <div class="lt-pre">${this.svg(def, s, 150)}<small>a kereszt a programozott pont</small></div>
      <div class="lt-form">
        ${n > 99 && !this.app.isMT() ? `<div class="lt-sg"><span>${own ? `Külön megadva a <b>${this.label(n)}</b> hívásához (${n % 100}-ös korrekció).` : `Most ugyanaz, mint a <b>${this.label(baseKey(n))}</b>. Amit itt átírsz, csak a <b>${this.label(n)}</b> hívására vonatkozik.`}</span></div>` : ''}
        <label><span>Név</span><span class="lt-f"><input type="text" enterkeyhint="done" data-nm value="${esc(cur.name)}" maxlength="60" autocapitalize="characters" autocomplete="off" spellcheck="false"></span></label>
        ${au && !own && n < 100 ? `<div class="lt-sg"><span>A program megjegyzéséből: <b>${esc(SHAPES[au.shape].name)}</b>. Már csak a helyzetét nézd meg, a rajzon látszik.</span></div>` : ''}
        ${sg ? `<div class="lt-sg"><span>A megjegyzés alapján: <b>${esc(SHAPES[sg.shape].name)}${sg.shape === 'R' || sg.shape === 'F' ? `, Ø${sg.size ?? SHAPES[sg.shape].size}` : sg.shape === 'G' ? `, ${sg.size ?? 3} mm` : ''}${sg.re != null ? `, R${sg.re}` : ''}${sg.k ? `, ${sg.k}°-ban döntve` : ''}</b></span><button type="button" class="btn" data-sg>Elfogadom</button></div>` : ''}
        <label><span>Alak</span><select data-k="shape"><option value="">Egyszerű jelölő (háromszög)</option>${this.shapes(def).map(([k, q]) => `<option value="${k}" ${def.shape === k ? 'selected' : ''}>${q.name}</option>`).join('')}</select></label>
        ${def.shape === 'P' && this.app.drawInsert ? `<label><span>Alak rajza${f ? `, ${f.dims.map(v => +v.toFixed(2)).join(' × ')} mm` : ''}</span><button type="button" class="btn" data-draw>Rajzolás…</button></label>` : ''}
        ${f ? `${f.shape === 'P' ? '' : fld('size', sizeName[f.shape] || 'Élhossz', SHAPES[f.shape].size, 'mm')}
        ${'RFP'.includes(f.shape) ? '' : fld('re', 'Csúcssugár', SHAPES[f.shape].re, 'mm')}
        ${f.shape === 'F' ? fld('k', 'Csúcsszög', 140, 'fok') : `<label><span>Helyzet</span><select data-k="pose">${poses.map(([k, q]) => `<option value="${k}" ${f.pose === k ? 'selected' : ''}>${q.name}</option>`).join('')}</select></label>`}
        ${hasZp(f) ? `<label><span>Bemérési pont ${f.pose === 'hn' ? 'X' : 'Z'}-ben</span><select data-k="zp">${(f.pose === 'hn' ? [['c', 'A csúcssugár közepe'], ['a', 'Elméleti csúcs, a tengely felől'], ['b', 'Elméleti csúcs, kívülről']] : [['c', 'A csúcssugár közepe'], ['a', 'Elméleti csúcs, a tokmány felől'], ['b', 'Elméleti csúcs, a szabad oldalról']]).map(([k, n]) => `<option value="${k}" ${f.zp === k ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
        ${(SHAPES[f.shape].eps && quad) || f.shape === 'G' ? `<label><span>${f.shape === 'G' ? 'Penge döntése (0 = X irányban áll)' : 'Állásszög'}</span><span class="lt-f"><button type="button" class="btn" data-rot="-5" aria-label="Forgatás 5 fokkal vissza">−5°</button><input type="text" inputmode="decimal" enterkeyhint="go" data-k="k" value="${esc(def.k ?? '')}" placeholder="${SHAPES[f.shape].k}"><button type="button" class="btn" data-rot="5" aria-label="Forgatás 5 fokkal előre">+5°</button></span></label>` : ''}
        <label><span>Szár iránya</span><select data-k="shank"><option value="X" ${f.shank === 'X' ? 'selected' : ''}>X irányban áll</option><option value="Z" ${f.shank === 'Z' ? 'selected' : ''}>Z irányban áll</option><option value="n" ${f.shank === 'n' ? 'selected' : ''}>Nem kell szár</option></select></label>
        ${f.shank === 'n' ? '' : fld('sw', 'Szár szélessége', f.shape === 'F' ? f.size : 25, 'mm') + fld('st', 'Szár döntése', 0, 'fok')}
        <button type="button" class="btn" data-del>${n > 99 && !this.app.isMT() ? 'Legyen, mint a ' + this.label(baseKey(n)) : 'Alaphelyzet'}</button>` : ''}
      </div></div>`;
    this.bind(root, s, n, sg);
  }
  bind(root, s, n, sg) {
    this.bindBar(root, s); const rd = () => ({ [n]: this.def(s, n) }), wr = () => this.app.latheEdit(s), save = () => this.save(root, s), set = (k, v) => this.set(root, s, n, k, v);
    const nm = root.querySelector('[data-nm]'); nm.onchange = () => { if (this.rename(root, s, n, nm.value)) this.render(root, true); }; const dr = root.querySelector('[data-draw]'); if (dr) dr.onclick = () => this.draw(root, s, n);
    const pre = () => { root.querySelector('.lt-pre svg').outerHTML = this.svg(rd()[n], s, 150); root.querySelector('.lt-list .on svg').outerHTML = this.svg(rd()[n], s, 34); };
    root.querySelectorAll('.lt-list button').forEach(b => b.onclick = () => { this.sel = { s: b.dataset.s, n: +b.dataset.n }; const x = root.querySelector('.lt-list'), p = [x.scrollLeft, x.scrollTop]; this.render(root, true); const y = root.querySelector('.lt-list'); [y.scrollLeft, y.scrollTop] = p; });
    root.querySelectorAll('select').forEach(x => x.onchange = () => {
      this.set(root, s, n, x.dataset.k, x.value); this.render(root, true); if (x.dataset.k === 'shape' && x.value === 'P') this.draw(root, s, n);
    });
    const I = [...root.querySelectorAll('input[data-k]')]; nm.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); nm.blur(); } };
    I.forEach((x, i) => {
      x.onfocus = () => x.select();
      x.oninput = () => { const t = x.value.trim(), ok = t === '' || (x.dataset.k === 'st' || (x.dataset.k === 'k' && (rd()[n] || {}).shape === 'G') ? /^-?\d*[.,]?\d*$/ : /^\d+([.,]\d*)?$|^[.,]\d+$/).test(t); x.classList.toggle('bad', !ok); if (ok) { set(x.dataset.k, t); pre(); } };
      x.onkeydown = e => { if (e.key !== 'Enter') return; e.preventDefault(); e.stopPropagation(); if (I[i + 1]) I[i + 1].focus(); else x.blur(); };
    });
    root.querySelectorAll('[data-rot]').forEach(b => b.onclick = e => { e.preventDefault(); const f = fullTool(rd()[n]), x = root.querySelector('[data-k=k]'); x.value = Math.max(f.shape === 'G' ? -90 : 0, Math.min(f.shape === 'G' ? 90 : 180, f.k + +b.dataset.rot)); x.oninput(); });
    const g = root.querySelector('[data-sg]'); if (g) g.onclick = () => { wr()[n] = { ...sg }; save(); this.render(root, true); };
    const d = root.querySelector('[data-del]'); if (d) d.onclick = () => { delete wr()[n]; save(); this.render(root, true); };
  }

  // ---- közös a kétféle nézetben ----
  shapes(def) { return Object.entries(SHAPES).filter(([k, q]) => !q.draw || this.app.drawInsert || def.shape === k); }   // rajzolt alak csak ott, ahol van hozzá szerkesztő
  bar(s) { return `<div class="lt-bar">${toolingBar(this.app, s)}<div class="lt-sw" role="group" aria-label="Nézet"><button type="button" class="btn ${this.table ? 'on' : ''}" data-v="1" aria-pressed="${!!this.table}">Táblázat</button><button type="button" class="btn ${this.table ? '' : 'on'}" data-v="" aria-pressed="${!this.table}">Egyenként</button></div></div>`; }
  bindBar(root, s) { bindToolingBar(this.app, root, () => s, () => this.render(root, true)); root.querySelectorAll('.lt-sw button').forEach(b => { b.onclick = () => { this.app.settings.view.ltTable = !!b.dataset.v; this.app.saveSettings(); this.render(root, true); }; }); }
  save(root, s) {
    this.app.saveTooling(s); refreshToolingBar(this.app, root, s); this.sig = JSON.stringify([this.app.machine().id, this.list(), this.sides().map(q => [this.app.toolDoc(q).id, !!this.app.ownTooling(q)])]);
    this.app.renderViews(); clearTimeout(this._t); this._t = setTimeout(() => { if (this.app.timeline) { this.app.rebuildTimeline(); this.app.renderViews(); } }, 350);   // a darab alakja is a lapkát követi
  }
  set(root, s, n, k, v) {
    const auto = this.app.latheAuto(s, n), st = this.app.latheEdit(s), d = (st[n] ||= { ...(auto || {}) }); if (k === 'shape') { delete d.size; delete d.re; delete d.k; }   // más alaknál más méret illik
    if (v === '') delete d[k]; else d[k] = v;
    if (k === 'shape' && !v && auto) st[n] = { none: 1, ...(d.name ? { name: d.name } : {}) }; else { delete d.none; if (!Object.keys(d).length || (k === 'shape' && !v && !d.name)) delete st[n]; }   // none: egyszerű jelölő, hiába van a megjegyzésben alak
    this.save(root, s);
  }
  // a név a programba kerül; ha ott nincs hova (alprogramban hívott szerszám), a táblában marad
  rename(root, s, n, v) {
    v = v.trim(); const cur = this.list().find(q => q.s === s && q.n === n); if (!cur || v === cur.name) return false; const st0 = (this.app.rawLathe()[s] || {})[n];
    if (!v) { if (st0 && st0.name) this.set(root, s, n, 'name', ''); return true; }
    if ((!this.app.isMT() || s === 'L') && this.app.renameTool(s, n, v)) { if (st0 && st0.name) { this.set(root, s, n, 'name', ''); } return true; }
    this.set(root, s, n, 'name', v); this.app.status('A szerszám hívása nincs ebben a programban, ezért a név csak a táblában változott.'); return true;
  }
  draw(root, s, n) { if (this.app.drawInsert) this.app.drawInsert({ title: this.label(n), def: this.def(s, n) || {}, map: this.map(s), done: pts => { this.set(root, s, n, 'pts', pts); this.render(root, true); } }); }

  // ---- táblázat: minden szerszám egyszerre ----
  renderTable(root, L, side, SD) {
    const opt = (o, v) => o.map(([k, n]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${n}</option>`).join('');
    root.innerHTML = `${this.bar(side)}<div class="lt-tw"><table class="mg lt-tb"><thead><tr><th></th><th class="c-n">T</th><th>Név</th><th>Alak</th><th class="c-v">Méret</th><th class="c-v">Csúcs R</th><th>Helyzet</th><th></th></tr></thead><tbody>${L.map((q, i) => {
      const d = this.def(q.s, q.n) || {}, f = fullTool(d), S = f && SHAPES[f.shape], own = (this.app.rawLathe()[q.s] || {})[q.n], c = own ? '' : 'mg-auto', num = (k, ph, off) => `<td class="c-v"><input type="text" inputmode="decimal" enterkeyhint="go" class="${c}" data-i="${i}" data-k="${k}" value="${off ? '' : esc(d[k] ?? '')}" placeholder="${off ? '' : ph}" ${off ? 'disabled' : ''}></td>`;
      const P = Object.entries(POSES).filter(([k]) => (d.shape === 'P' ? /^[kb][ot]$/.test(k) : k !== 'hn' || ['V35', 'D55', 'T60', 'R', 'G'].includes(d.shape))).map(([k, p]) => [k, p.name]);
      return `<tr data-i="${i}"><td class="lt-ic">${this.svg(d, q.s, 30)}</td><td class="c-n">${SD ? `<small>${SD[q.s]}</small>` : ''}${this.label(q.n)}</td><td><input type="text" enterkeyhint="go" class="mg-name" data-i="${i}" data-k="name" value="${esc(q.name)}" placeholder="—" maxlength="60" autocapitalize="characters" autocomplete="off" spellcheck="false"></td>
        <td><select data-i="${i}" data-k="shape" class="${c}" aria-label="Alak"><option value="">Egyszerű jelölő</option>${opt(this.shapes(d).map(([k, p]) => [k, p.name]), d.shape)}</select></td>
        ${f && f.shape === 'P' ? `<td class="c-v">${f.dims.map(v => +v.toFixed(2)).join(' × ')}</td>` : num('size', S ? S.size : '', !f)}${num('re', S ? S.re : '', !f || 'RFP'.includes(f.shape))}
        <td>${f && f.shape !== 'F' ? `<select data-i="${i}" data-k="pose" aria-label="Helyzet">${opt(P, f.pose)}</select>` : ''}</td><td><button type="button" data-go="${i}">${d.shape === 'P' && this.app.drawInsert ? 'Rajz, szár…' : 'Részletek'}</button></td></tr>`; }).join('')}</tbody></table></div>
      <p class="hint">A <b>név</b> átírása a programot is átírja: a szerszámhívás sorában lévő zárójeles szöveg cserélődik. A dőlt adat a program megjegyzéséből jön, az üres mezőben az alapérték látszik.</p>`;
    this.bindBar(root, side); const at = x => L[+x.dataset.i], upd = x => { const q = at(x), d = this.def(q.s, q.n); root.querySelector(`tr[data-i="${x.dataset.i}"] .lt-ic`).innerHTML = this.svg(d, q.s, 30); };
    const again = x => { const sel = `[data-i="${x.dataset.i}"][data-k="${x.dataset.k}"]`, w = root.querySelector('.lt-tw'), p = w.scrollLeft; this.render(root, true); const y = root.querySelector(sel); root.querySelector('.lt-tw').scrollLeft = p; if (y) y.focus({ preventScroll: true }); };
    root.querySelectorAll('select[data-k]').forEach(x => { x.onchange = () => { const q = at(x); this.set(root, q.s, q.n, x.dataset.k, x.value); this.sel = { s: q.s, n: q.n }; again(x); if (x.dataset.k === 'shape' && x.value === 'P') this.draw(root, q.s, q.n); }; });
    root.querySelectorAll('input[data-k]').forEach(x => {
      x.onfocus = () => x.select(); const nm = x.dataset.k === 'name';
      if (nm) x.onchange = () => { const q = at(x); if (this.rename(root, q.s, q.n, x.value)) setTimeout(() => { const a = document.activeElement; if (a && a.dataset && a.dataset.k && root.contains(a)) again(a); else this.render(root, true); }, 0); };
      else x.oninput = () => { const t = x.value.trim(), ok = /^(\d+([.,]\d*)?|[.,]\d+)?$/.test(t), q = at(x); x.classList.toggle('bad', !ok); if (ok) { this.set(root, q.s, q.n, x.dataset.k, t.replace(',', '.')); upd(x); } };
      x.onkeydown = e => { const v = e.key === 'Enter' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!v) return; e.preventDefault(); e.stopPropagation(); const C = [...root.querySelectorAll(`input[data-k="${x.dataset.k}"]`)].filter(y => !y.disabled), y = C[C.indexOf(x) + v]; if (y) y.focus(); else x.blur(); };
    });
    root.querySelectorAll('[data-go]').forEach(b => { b.onclick = () => { const q = at({ dataset: { i: b.dataset.go } }); this.sel = { s: q.s, n: q.n }; this.app.settings.view.ltTable = false; this.app.saveSettings(); this.render(root, true); }; });
  }
}
