// A PaddleOCR-felismerő külön csomagban (www/ocr-paddle.js): csak a „Program fényképről” használatakor töltődik be.
import * as ort from 'onnxruntime-web/wasm';
import { PaddleOcr, rotateRGBA } from './cnc/paddle.js';

// wasm: a bináris tartalmat a hívó adja (fetch / Electron IPC), így file:// alatt sem kell semmit utólag betölteni
export async function createPaddle({ wasm, glue, det, rec, dict }) {
  ort.env.wasm.wasmBinary = wasm;
  // a wasm JS-ragasztója (ES modul) blobként: így nem kell a szerverről / fájlból utólag importálni
  // (a blob címhez képest nem lehet relatív címet feloldani, ezért az import.meta.url helyére az oldal címe kerül)
  const g = String(glue).split('import.meta.url').join(JSON.stringify(location.href));
  ort.env.wasm.wasmPaths = { mjs: URL.createObjectURL(new Blob([g], { type: 'text/javascript' })) };
  ort.env.wasm.numThreads = 1;      // szálak nélkül: nem kell külön worker-fájl (és SharedArrayBuffer)
  ort.env.wasm.proxy = false;
  const o = await PaddleOcr.create({ ort, detModel: det, recModel: rec, dict });
  o.rotate = rotateRGBA;
  return o;
}
window.CncPaddle = { createPaddle };
