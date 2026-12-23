// Határérték-figyelmeztetések a lefutott pályán (eszterga és maró közös)
// - G96 állandó vágósebesség G50 S (fordulatkorlát) nélkül: kis átmérőn elszállhat a fordulat
// - gyanús előtolás: fordulatonkénti módban túl nagy (F25 – talán F0.25?), percenkéntiben túl kicsi
// - eszterga: a szerszám a G28 referenciaponton túlra menne (ott a gép mozgástartományának vége)

const isThread = (e) => (e.gcodes || []).some(g => [32, 33, 76, 92, 21].includes(Math.round(g))) || /menet/i.test(e.note || '');
const lineOf = (e) => (e.prog === 0 ? e.line : (e.callLine ?? e.line));

export function limitWarnings(trace, { lathe = true, ref = null, rpmLimit = 4000 } = {}) {
  const out = []; const seen = new Set();
  const add = (line, msg, kind = 'warn', key = msg) => { if (seen.has(key)) return; seen.add(key); out.push({ line, msg, kind }); };
  let cssWarned = false;
  for (const e of trace) {
    const cuts = (e.segs || []).filter(s => s.type === 'feed' || s.type === 'arc');
    if (!cuts.length) continue;
    // G96 fordulatkorlát nélkül (csak esztergán, ahol r = sugár)
    if (lathe && e.spMode === 96 && !(e.maxRpm > 0) && e.S > 0 && !cssWarned) {
      let rMin = Infinity;
      for (const s of cuts) rMin = Math.min(rMin, Math.abs(s.from.r), Math.abs(s.to.r));
      const n = e.S * 1000 / (Math.PI * Math.max(2 * rMin, 0.001));
      if (n > rpmLimit) {
        cssWarned = true;
        add(lineOf(e), `G96 fordulatkorlát (G50 S…) nélkül: Ø${(2 * rMin).toFixed(1)}-n a fordulat ${n > 99999 ? 'végtelenre' : Math.round(n) + ' 1/percre'} nőne`, 'error', 'g96');
      }
    }
    // gyanús előtolás
    if (e.F > 0 && !isThread(e)) {
      const perRev = lathe ? e.feedMode === 99 : e.feedMode === 95;
      if (perRev && e.F > 2) add(lineOf(e), `F${e.F} mm/fordulat gyanúsan nagy – talán F${(e.F / 100).toFixed(2)}? (G99 / fordulatonkénti előtolás)`, 'warn', 'frev' + lineOf(e));
      if (!perRev && e.F < 5) add(lineOf(e), `F${e.F} mm/perc gyanúsan kicsi – hiányzik a G99 (fordulatonkénti előtolás)?`, 'warn', 'fmin' + lineOf(e));
    }
  }
  // referenciaponton túl (eszterga)
  if (lathe && ref) {
    for (const e of trace) {
      for (const s of e.segs || []) {
        if (s.type === 'ref') continue;
        const p = s.to;
        if (p.r > ref.r + 0.5 || p.z > ref.z + 0.5) {
          add(lineOf(e), `A szerszám a G28 referenciaponton túlra menne (X${(2 * p.r).toFixed(1)} Z${p.z.toFixed(1)}; ref. X${(2 * ref.r).toFixed(1)} Z${ref.z.toFixed(1)}) – a gép mozgástartományán kívül?`, 'warn', 'ref' + lineOf(e));
          break;
        }
      }
    }
  }
  return out;
}
