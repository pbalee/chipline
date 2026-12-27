// PDF-lap képpé rajzolása külön csomagban (www/pdf.js): csak a rajzoló háttérképéhez, PDF megnyitásakor töltődik be.
// A pdf.js „worker” része ugyanebben a fájlban van, így file:// alatt sem kell utólag betölteni semmit.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
globalThis.pdfjsWorker = worker;
const PT = 25.4 / 72;
window.CncPdf = {
  async open(data) {
    const doc = await pdfjs.getDocument({ data, isEvalSupported: false, enableXfa: false, stopAtErrors: false, verbosity: 0 }).promise;
    return {
      n: doc.numPages, close: () => doc.destroy(),
      // max: a kép hosszabb oldala képpontban; mm: a lap hosszabb oldala
      async page(i, max) {
        const p = await doc.getPage(i), v0 = p.getViewport({ scale: 1 }), long = Math.max(v0.width, v0.height), v = p.getViewport({ scale: max / long }), c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(v.width)); c.height = Math.max(1, Math.round(v.height)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
        await p.render({ canvasContext: x, viewport: v, background: '#fff' }).promise; return { img: c, mm: long * PT, w: v0.width * PT, h: v0.height * PT };
      },
    };
  },
};
