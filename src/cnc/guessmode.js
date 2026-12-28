// Melyik üzemmód programja? Csak egyértelmű esetben ad választ (esztergamarón mindkét fajta jel előfordul).
export function guessProgMode(text) {
  const t = String(text).replace(/\([^)]*\)?/g, ' ').replace(/;.*$/gm, ' ').toUpperCase();
  const mill = [], lathe = [];
  if (/(?<![A-Z])G0?43(?![\d.])/.test(t)) mill.push('G43');
  if (/(?<![A-Z])M0?6(?![\d.])/.test(t)) mill.push('M6');
  if (/(^|[^A-Z#])Y\s*-?[\d.#[]/m.test(t)) mill.push('Y tengely');
  if (/(?<![A-Z])(G54\.1|G68)(?!\d)/.test(t)) mill.push('G54.1/G68');
  if (/(?<![A-Z])G8[1-9](?![\d.])/.test(t) && /(?<![A-Z])G17(?![\d.])/.test(t)) mill.push('fúróciklus G17-ben');
  if (/(?<![A-Z])G96(?![\d.])/.test(t)) lathe.push('G96');
  if (/(?<![A-Z])G50\s*S/.test(t)) lathe.push('G50 S');
  if (/(?<![A-Z])G7[0-6](?![\d.])/.test(t)) lathe.push('G70–G76');
  if (/(?<![A-Z])T\d{4}(?!\d)/.test(t)) lathe.push('T0101-féle szerszámhívás');
  if (/(^|[^A-Z#])[UW]\s*-?[\d.]/m.test(t)) lathe.push('U/W');
  if (mill.length >= 2 && lathe.length <= 1) return { mode: 'mill', why: mill.join(', ') };
  if (lathe.length >= 2 && mill.length === 0) return { mode: 'lathe', why: lathe.join(', ') };
  return null;
}
// csak esztergálás van benne (esztergamarón nyitott programnál)
export function isPureTurning(text, m) {
  const t = String(text).replace(/\([^)]*\)?/g, ' ').toUpperCase(), on = String((m.mt && m.mt.millOn) || '').split(/[\s,;]+/).filter(Boolean).map(Number);
  if (/(^|[^A-Z#])[BCY]\s*-?[\d.#[]/m.test(t) || /G(12\.1|112|7\.1|107|68\.2|53\.5)(?!\d)/.test(t)) return false;
  return ![...t.matchAll(/M(\d+)/g)].some(q => on.includes(+q[1]));
}
