// melyik egérgomb forgat a rajzon: alapból a jobb; „cad” módban a lenyomott görgő, és a jobb gomb is mozgat, mint a bal
export const MOUSE = [['', 'Jobb gomb: forgatás'], ['cad', 'Jobb gomb: mozgatás, lenyomott görgő: forgatás']];
export const turnBtn = app => (app.settings.view.mouse === 'cad' ? 1 : 2);
// a lenyomott görgő a böngészőben görgetne vagy beillesztene, ez itt nem kell
export const noWheelClick = cv => { for (const t of ['mousedown', 'auxclick']) cv.addEventListener(t, e => { if (e.button === 1) e.preventDefault(); }); };
