// Webes rész fordítása: src -> www (Electron és Android is ezt használja)
import * as esbuild from 'esbuild';
import { writeNotices } from './scripts/notices.mjs';
import { buildGuide } from './scripts/guide.mjs';
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, existsSync } from 'fs';

const watch = process.argv.includes('--watch');
mkdirSync('www', { recursive: true });
buildGuide();
writeFileSync('src/samples.gen.js',
  '// automatikusan generált (build.mjs)\nexport const SAMPLES = ' + JSON.stringify({
    L: readFileSync('samples/pelda/bal.nc', 'utf8'),
    R: readFileSync('samples/pelda/jobb.nc', 'utf8'),
    MT: readFileSync('samples/pelda/esztergamaro.nc', 'utf8'),
    H: readFileSync('samples/pelda/tengely.nc', 'utf8'),
    M: readFileSync('samples/pelda/maro.nc', 'utf8'),
  }) + ';\n');
const copy = () => { copyFileSync('src/index.html', 'www/index.html'); copyFileSync('src/app.css', 'www/app.css'); copyFileSync('LICENSE', 'www/LICENSE.txt'); copyFileSync('build-res/icon.png', 'www/icon.png'); copyFileSync('build-res/avatar.webp', 'www/avatar.webp'); copyFonts(); copyOcr(); copyStep(); };
// betűtípusok (SIL Open Font License) – a csomagban, internet nélkül is
function copyFonts() {
  mkdirSync('www/fonts', { recursive: true });
  const f = (p, n) => copyFileSync(`node_modules/@fontsource/${p}/files/${n}`, 'www/fonts/' + n);
  for (const w of [400, 500, 600]) for (const x of ['latin', 'latin-ext']) f('barlow', `barlow-${x}-${w}-normal.woff2`);
  for (const w of [400, 500, 600]) for (const x of ['latin', 'latin-ext']) f('inter', `inter-${x}-${w}-normal.woff2`);
  for (const n of ['latin-400', 'latin-ext-400', 'latin-700']) f('jetbrains-mono', `jetbrains-mono-${n}-normal.woff2`);
  // kézírásos betűk a gravírozáshoz
  for (const [p, W] of [['caveat', [400, 700]], ['dancing-script', [400, 700]], ['great-vibes', [400]]]) for (const w of W) for (const r of ['latin', 'latin-ext']) f(p, `${p}-${r}-${w}-normal.woff2`);
  for (const p of ['barlow', 'inter', 'jetbrains-mono', 'caveat', 'dancing-script', 'great-vibes']) copyFileSync(`node_modules/@fontsource/${p}/LICENSE`, `www/fonts/${p}-OFL.txt`);
}
// szövegfelismerő (Program fényképről): a Tesseract fájljai a www mellé – csak akkor töltődnek be, ha használod.
// A nyelvi adat base64-ben, hogy minden platformon szövegként (fetch / Electron readAppFile) betölthető legyen.
let ocrDone = false;
function copyOcr() {
  if (ocrDone) return; ocrDone = true;
  const src = {
    'ocr-main.js': 'node_modules/tesseract.js/dist/tesseract.min.js',
    'ocr-worker.js': 'node_modules/tesseract.js/dist/worker.min.js',
    'ocr-core.js': 'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
  };
  for (const [to, from] of Object.entries(src)) {
    if (!existsSync(from)) { console.warn('OCR: hiányzik ' + from + ' (npm install?)'); return; }
    // a forrástérkép-hivatkozást kivesszük (a .map nincs mellette)
    let txt = readFileSync(from, 'utf8').replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n');
    // tesseract.js hiba: a nyelvi objektumnál ({ code, data }) az inicializálás a data-t adja át nyelvnévként – a code kell
    if (to === 'ocr-worker.js') {
      const bug = 'return"string"==typeof t?t:t.data})).join("+")';
      if (txt.includes(bug)) txt = txt.replace(bug, 'return"string"==typeof t?t:t.code})).join("+")');
      else console.warn('OCR: a worker javítása nem alkalmazható (új tesseract.js verzió?)');
    }
    writeFileSync('www/' + to, txt);
  }
  writeFileSync('www/ocr-eng.b64', readFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz').toString('base64'));
  // PaddleOCR (fő felismerő): ONNX futtatókörnyezet (wasm) + detektáló (PP-OCRv3) és sorfelismerő modell (PP-OCRv6 small, csak latin betűkkel) + jelkészlet
  const pd = {
    'ocr-ort.wasm': 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
    'ocr-ort.mjs': 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
    'ocr-det.onnx': 'node_modules/paddle-ocr-onnx-models/models/en_PP-OCRv3_det_infer.onnx',
    'ocr-rec.onnx': 'build-res/ocr/rec.onnx',
    'ocr-dict.txt': 'build-res/ocr/dict.txt',
  };
  for (const [to, from] of Object.entries(pd)) {
    if (!existsSync(from)) { console.warn('OCR: hiányzik ' + from + ' (npm install?)'); continue; }
    copyFileSync(from, 'www/' + to);
  }
}
// STEP-beolvasó (nyersdarab STEP fájlból): az OpenCASCADE WebAssembly-fordítása (LGPL-2.1), külön, cserélhető fájlokban.
// A program tartalombiztonsági szabálya tiltja a szövegből futtatott kódot, ezért a hívásokat összerakó két függvény helyére azonos működésű, kódszöveg nélküli kerül.
let stepDone = false;
function copyStep() {
  if (stepDone) return; stepDone = true; const D = 'node_modules/occt-import-js/dist/'; let t = readFileSync(D + 'occt-import-js.js', 'utf8');
  const swap = (from, to, name) => { const a = t.indexOf(from), b = t.indexOf(to, a); if (a < 0 || b < 0) throw new Error('STEP: a csere nem alkalmazható (új occt-import-js verzió?)'); t = t.slice(0, a) + readFileSync('build-res/step/' + name, 'utf8').replace(/^\/\/.*\n/gm, '').trim() + t.slice(b); };
  swap('function createJsInvoker(', 'var ensureOverloadTable', 'invoker.js'); swap('var __emval_get_method_caller=', 'var __emval_get_property=', 'caller.js');
  if (/newFunc\(Function|new Function\(|[^.\w]eval\(/.test(t)) throw new Error('STEP: szövegből futtatott kód maradt a csomagban');
  writeFileSync('www/step-occt.js', '/* occt-import-js 0.0.23 (LGPL-2.1, https://github.com/kovacsv/occt-import-js), a LemonNC build.mjs fájljában leírt módosítással */\n' + t); copyFileSync(D + 'occt-import-js.wasm', 'www/step-occt.wasm'); copyFileSync('src/stepworker.js', 'www/step-worker.js');
}
const opts = {
  entryPoints: ['src/app.js'], bundle: true, outfile: 'www/app.js', format: 'iife',
  target: ['chrome100'], minify: !watch, sourcemap: watch ? 'inline' : false, metafile: true,
  plugins: [{ name: 'copy', setup(b) { b.onEnd(() => copy()); } }],
};
if (watch) { const ctx = await esbuild.context(opts); await ctx.watch(); console.log('figyelés…'); }
else {
  const r = await esbuild.build(opts);
  // a PaddleOCR-csomag külön fájlba (csak a fényképes beolvasás tölti be)
  await esbuild.build({ entryPoints: ['src/ocrpaddle.js'], bundle: true, outfile: 'www/ocr-paddle.js', format: 'iife', target: ['chrome100'], minify: true, logLevel: 'error' });
  // PDF-lap a háttérbe: külön fájl, csak PDF megnyitásakor töltődik be
  await esbuild.build({ entryPoints: ['src/pdfmain.js'], bundle: true, outfile: 'www/pdf.js', format: 'iife', target: ['chrome100'], minify: true, logLevel: 'error', define: { 'import.meta.url': '""' }, external: ['canvas', 'path2d', 'fs', 'module', 'url', 'http', 'https', 'zlib'] });
  const ver = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const n = writeNotices(r.metafile, ver);
  console.log(`www/ kész (licencjegyzék: ${n.bundled} beépített csomag, ${n.runtime} futtatókörnyezet)`);
}
