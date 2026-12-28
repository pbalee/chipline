// Szerszámozás: a szerszámtábla a programhoz tartozik, gépenként külön (ugyanazon a tárhelyen más gépen más szerszám lehet).
// Amíg a programnak nincs sajátja, a gép alapja érvényes; az első módosítás a gép alapjának másolatából sajátot készít.
// Egy szerszámozás: { k: 'lathe' | 'mill' | 'mt', lt: esztergakések, tools: maró szerszámok }; esztergán az lt egy oldal táblája.
import { guessMillTool, renameTool } from '../cnc/toolnames.js';
import { suggestTool, baseKey } from '../cnc/lathetool.js';

const clone = x => JSON.parse(JSON.stringify(x)), esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
export const refKey = r => (r && ((r.tree && r.tree + '|' + r.path) || r.path || r.uri)) || null;
const keyOf = refKey, MAX = 300;

export const toolingMixin = {
  toolDoc(side) { return this.isMill() ? this.docs.L : this.docs[side]; },
  ownTooling(side) { const d = this.toolDoc(side); return (d && d.loaded && d.tooling && d.tooling[this.machine().id]) || null; },
  baseTooling(side, m = this.machine()) {
    const k = this.modeOf(m), lt = m.latheTools || {};
    return k === 'lathe' ? { k, lt: clone(lt[side] || {}) } : { k, tools: clone(m.tools || []), ...(k === 'mt' ? { lt: clone(lt) } : {}) };
  },
  // az érvényes szerszámok (olvasásra)
  // amit a táblában nem adtál meg, azt a program megjegyzése pótolja (d.notes, lásd toolnames.js); amit beírsz, az az erősebb
  millTools() {
    const o = this.ownTooling('L'), raw = (o ? o.tools : this.machine().tools) || [], notes = this.notesOf('L'), c = this._mt; if (!notes || !notes.size) return raw;
    if (c && c.raw === raw && c.notes === notes && c.n === (this._toolRev || 0)) return c.out;
    const seen = new Set(raw.map(t => +t.t)), out = raw.map(t => ({ ...t, ...this.millAuto(t) })); for (const n of notes.keys()) if (!seen.has(n)) { const t = { t: n, name: '', len: '', dia: '' }; out.push({ ...t, ...this.millAuto(t) }); }
    this._mt = { raw, notes, n: this._toolRev || 0, out }; return out;
  },
  notesOf(s) { const d = this.docs && this.docs[s]; return (d && d.loaded && d.notes) || null; },
  // egy sor hiányzó adatai a megjegyzésből
  millAuto(t) {
    const N = this.notesOf('L'), note = N && N.get(+t.t), o = {}; if (!t.name && note) { o.name = note; o.autoName = 1; }
    const g = t.shape !== 'form' && guessMillTool(t.name || note); if (!g) return o; if (!(parseFloat(t.dia) > 0)) o.dia = g.dia;
    if (!t.shape && g.shape !== 'flat') o.shape = g.shape; if (g.param && (t.param == null || t.param === '') && (t.shape || o.shape) === g.shape) o.param = g.param; return o;
  },
  rawLathe() {
    const lt = this.machine().latheTools || {}, o = s => this.ownTooling(s);
    if (this.isMill()) return (o('L') ? o('L').lt : lt) || {};
    return { L: o('L') ? o('L').lt : lt.L || {}, R: o('R') ? o('R').lt : lt.R || {} };
  },
  latheTools() {
    const raw = this.rawLathe(), N = this.isMill() ? [this.notesOf('L'), null] : [this.notesOf('L'), this.notesOf('R')], c = this._lt; if (!N.some(q => q && q.size)) return raw;
    if (c && c.L === raw.L && c.R === raw.R && c.N[0] === N[0] && c.N[1] === N[1] && c.n === (this._toolRev || 0)) return c.out;
    const out = { ...raw }; ['L', 'R'].forEach((s, i) => { if (!N[i]) return; const t = { ...(raw[s] || {}) }; for (const [n, name] of [...N[i]].sort((a, b) => a[0] - b[0])) if (!t[n] && !(n > 99 && !this.isMill() && (raw[s] || {})[baseKey(n)])) { const g = suggestTool(name), b = !this.isMill() && n > 99 && t[baseKey(n)]; if (g) t[n] = b && b.shape === g.shape ? { ...b, ...g } : g; } out[s] = t; });
    this._lt = { L: raw.L, R: raw.R, N, n: this._toolRev || 0, out }; return out;
  },
  latheAuto(side, n) {
    const N = this.isMill() && side !== 'L' ? null : this.notesOf(side), g = k => { const s = N && N.get(+k); return s ? suggestTool(s) : null; }, b = this.isMill() ? +n : baseKey(+n), own = b !== +n && (this.rawLathe()[side] || {})[b];
    if (own && !own.none) return clone({ ...own, name: undefined }); const a = g(n), c = b !== +n ? g(b) : null; return a && c && a.shape === c.shape ? { ...c, ...a } : a || c;
  },
  // a név átírása magában a programban; false: ott nincs mit átírni (például alprogramban van a szerszámhívás)
  renameTool(side, n, name) {
    const d = this.toolDoc(side); if (!d || !d.loaded) return false; const q = renameTool(this.docText(d), this.modeOf(this.machine()), +n, name); if (!q) return false;
    this.applyDocText({ s: d.side, d }, q.text); d.notes = new Map(d.notes || []).set(+n, q.name); d._nk = null; this._toolRev = (this._toolRev || 0) + 1;
    this.status(`A programban is átírva: ${q.name}${q.n > 1 ? ` (${q.n} sorban)` : ''}. Visszavonás: a kódban Ctrl+Z.`); return true;
  },
  // a program sajátja; ha még nincs, a gép alapjából készül
  editTooling(side) { const o = this.ownTooling(side); if (o) return o; const t = this.baseTooling(side); this.putTooling(side, t); return t; },
  putTooling(side, t) {
    const d = this.toolDoc(side), id = this.machine().id; if (!d || !d.loaded) return;
    d.tooling = { ...(d.tooling || {}) }; if (t) d.tooling[id] = t; else delete d.tooling[id]; this.keepTooling(d);
  },
  // a mentett helyhez kötve a beállítások közé; mentetlen programnál a munkamenet őrzi
  keepTooling(d) {
    const k = keyOf(d.ref), S = this.settings; if (!k || !d.tooling) return; const m = { ...(S.tooling || {}) }; delete m[k];
    if (Object.keys(d.tooling).length) m[k] = { n: d.name, m: d.tooling }; const K = Object.keys(m); while (K.length > MAX) delete m[K.shift()]; S.tooling = m;
  },
  toolingFor(ref) { const q = keyOf(ref) && (this.settings.tooling || {})[keyOf(ref)]; return q ? q.m : null; },
  // esztergakések egy oldalon, írásra
  latheEdit(side) {
    this._toolRev = (this._toolRev || 0) + 1;
    const d = this.toolDoc(side); if (!d || !d.loaded) { const m = this.machine(); m.latheTools ||= {}; return (m.latheTools[side] ||= {}); }
    const o = this.editTooling(side); return this.isMill() ? ((o.lt ||= {})[side] ||= {}) : o.lt;
  },
  saveTooling(side) { this._toolRev = (this._toolRev || 0) + 1; const d = this.toolDoc(side); if (d && d.loaded) this.keepTooling(d); this.saveSettings(); this.saveSessionSoon(); },
  // a maró szerszámtábla sorai; amíg nincs saját, piszkozat a gép alapjából
  millRows() {
    const m = this.machine(), d = this.docs.L, o = this.ownTooling('L'); if (o) return (o.tools ||= []); if (!d.loaded) return (m.tools ||= []);
    const sig = d.id + '|' + m.id + '|' + JSON.stringify(m.tools || []); if (!this._draft || this._draft.sig !== sig) this._draft = { sig, tools: clone(m.tools || []) }; return this._draft.tools;
  },
  commitMill(tools) {
    this._toolRev = (this._toolRev || 0) + 1;
    if (!this.docs.L.loaded) { this.machine().tools = tools; return this.saveSettings(); }
    this.editTooling('L').tools = tools; this._draft = null; this.saveTooling('L');
  },
  async applyTooling(side, t) {
    this.putTooling(side, t); this.saveTooling(side); for (const s of this.activeSides()) if (this.docs[s].loaded) await this.recalc(s, false); this.renderViews();
  },
  toolingLabel(side) { const d = this.toolDoc(side); return !d || !d.loaded ? 'a gép alapja' : this.ownTooling(side) ? 'ehhez a programhoz mentve' : 'a gép alapja, módosításkor ehhez a programhoz kerül'; },
};

export const toolingBar = (app, side) => `<div class="tset"><span>Szerszámozás: <b>${esc(app.toolingLabel(side))}</b></span><button type="button" class="btn" data-tset>Átvétel, mentés…</button></div>`;
export function bindToolingBar(app, root, side, done) { const b = root.querySelector('[data-tset]'); if (b) b.onclick = () => openTooling(app, side(), done); }
export function refreshToolingBar(app, root, side) { const b = root.querySelector('.tset b'); if (b) b.textContent = app.toolingLabel(side); }

// honnan vehető át: [csoport, név, szerszámozás vagy függvény]
export function toolingSources(app, side) {
  const S = app.settings, k = app.modeOf(app.machine()), mid = app.machine().id, cur = app.toolDoc(side), out = [], nm = id => (S.machines.find(m => m.id === id) || {}).name || id, seen = new Set([keyOf(cur.ref)]);
  const add = (g, name, tl, skip) => { for (const [id, t] of Object.entries(tl || {})) if (t && t.k === k && id !== skip) out.push({ g, n: `${name} (${nm(id)})`, t }); };
  add('Ez a program másik gépen', cur.name, cur.tooling, mid);
  for (const s of ['L', 'R']) for (const d of app.tabs[s]) if (d !== cur && d.loaded) { const key = keyOf(d.ref); if (key && seen.has(key)) continue; if (d.tooling && key) seen.add(key); add('Megnyitott programok', d.name, d.tooling); }
  for (const [key, q] of Object.entries(S.tooling || {}).reverse()) if (!seen.has(key)) add('Korábbi programok', q.n, q.m);
  for (const q of S.toolSets || []) if (q.t.k === k) out.push({ g: 'Mentett szerszámozások', n: q.n, t: q.t, set: q });
  for (const m of S.machines) if (app.modeOf(m) === k) for (const s of k === 'lathe' ? ['L', 'R'] : ['L']) {
    const t = app.baseTooling(s, m); if (!Object.keys(t.lt || {}).length && !(t.tools || []).length) continue;
    const two = k === 'lathe' && (m.sides === 'dual' || m.turrets === 2), here = m.id === mid && (k !== 'lathe' || s === side); out.push({ g: 'Gépek alapja', n: m.name + (two ? (s === 'L' ? ', bal' : ', jobb') : '') + (here ? ' (ez a gép)' : ''), t: here ? null : t });
  }
  out.push({ g: 'Üres', n: 'Üres szerszámtábla', t: k === 'lathe' ? { k, lt: {} } : { k, tools: [], ...(k === 'mt' ? { lt: {} } : {}) } });
  return out;
}

export function openTooling(app, side, done = () => {}) {
  const d = app.toolDoc(side); if (!d || !d.loaded) return app.alert('Szerszámozás', 'Előbb nyiss meg egy programot.');
  const two = !app.isMill() && app.activeSides().length > 1, dlg = app.dialog({ title: 'Szerszámozás', buttons: [['Bezárás', null, true]], body: `<div class="tsd"><p><b>${esc(d.name)}</b>${two ? (side === 'L' ? ', bal revolver' : ', jobb revolver') : ''}, ${esc(app.machine().name)}: <span class="ts-l"></span>.</p>
    <h4>Átvétel ehhez a programhoz</h4><div class="ts-r"><select class="ts-s" aria-label="Honnan"></select><button type="button" data-t="load">Átvétel</button></div><button type="button" data-t="del" class="hidden">A kijelölt mentett szerszámozás törlése</button>
    <h4>Mentés névvel</h4><div class="ts-r"><input type="text" class="ts-n" placeholder="pl. alkatrész és gép" aria-label="Név"><button type="button" data-t="save">Mentés</button></div>
    <h4>A gép alapja</h4><p class="hint">Ebből indul minden olyan program, amelyiknek még nincs saját szerszámozása.</p><button type="button" data-t="base">A mostani legyen a gép alapja</button><p class="ts-m" role="status"></p></div>` });
  const $ = q => dlg.querySelector(q), msg = t => { $('.ts-m').textContent = t; }; let L = [];
  const fill = () => {
    $('.ts-l').textContent = app.toolingLabel(side); L = toolingSources(app, side); const g = [...new Set(L.map(q => q.g))];
    $('.ts-s').innerHTML = g.map(x => `<optgroup label="${esc(x)}">${L.map((q, i) => (q.g === x ? `<option value="${i}">${esc(q.n)}</option>` : '')).join('')}</optgroup>`).join(''); pick();
  };
  const pick = () => $('[data-t=del]').classList.toggle('hidden', !(L[+$('.ts-s').value] || {}).set), now = () => clone(app.ownTooling(side) || app.baseTooling(side));
  $('.ts-s').onchange = pick;
  $('[data-t=load]').onclick = async () => { const q = L[+$('.ts-s').value]; await app.applyTooling(side, q.t && clone(q.t)); fill(); msg('Átvéve: ' + q.n); done(); };
  $('[data-t=del]').onclick = async () => { const q = L[+$('.ts-s').value]; if (!q.set || !(await app.confirm('Törlés', `Törlöd: ${esc(q.n)}? A programok szerszámozása megmarad.`))) return; app.settings.toolSets = app.settings.toolSets.filter(x => x !== q.set); app.saveSettings(); fill(); msg('Törölve: ' + q.n); };
  $('[data-t=save]').onclick = async () => {
    const n = $('.ts-n').value.trim(), t = now(), S = app.settings.toolSets || []; if (!n) { $('.ts-n').focus(); return msg('Írj be egy nevet.'); }
    const old = S.find(q => q.n === n && q.t.k === t.k); if (old && !(await app.confirm('Felülírás', `Már van ilyen nevű: ${esc(n)}. Felülírod?`))) return;
    app.settings.toolSets = [...S.filter(q => q !== old), { n, t }].sort((a, b) => a.n.localeCompare(b.n, 'hu')); app.saveSettings(); fill(); msg('Mentve: ' + n);
  };
  $('[data-t=base]').onclick = async () => {
    const m = app.machine(), t = now(); if (!(await app.confirm('A gép alapja', `A(z) ${esc(m.name)} gép alapja ez a szerszámozás lesz. A saját szerszámozású programok nem változnak.`))) return;
    if (t.k === 'lathe') m.latheTools = { ...(m.latheTools || {}), [side]: t.lt }; else { m.tools = t.tools; if (t.lt) m.latheTools = t.lt; } app.saveSettings(); for (const s of app.activeSides()) if (app.docs[s].loaded) await app.recalc(s, false); fill(); msg('A gép alapja beállítva.'); done();
  };
  fill();
}
