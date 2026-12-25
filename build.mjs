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
  }) + ';\n');
const copy = () => { copyFileSync('src/index.html', 'www/index.html'); copyFileSync('src/app.css', 'www/app.css'); copyFileSync('LICENSE', 'www/LICENSE.txt'); copyFileSync('build-res/icon.png', 'www/icon.png'); copyFonts(); copyOcr(); };
// betűtípusok (SIL Open Font License) – a csomagban, internet nélkül is
function copyFonts() {
  mkdirSync('www/fonts', { recursive: true });
  const f = (p, n) => copyFileSync(`node_modules/@fontsource/${p}/files/${n}`, 'www/fonts/' + n);
  for (const w of [400, 500, 600]) for (const x of ['latin', 'latin-ext']) f('barlow', `barlow-${x}-${w}-normal.woff2`);
  for (const w of [400, 500, 600]) for (const x of ['latin', 'latin-ext']) f('inter', `inter-${x}-${w}-normal.woff2`);
  for (const n of ['latin-400', 'latin-ext-400', 'latin-700']) f('jetbrains-mono', `jetbrains-mono-${n}-normal.woff2`);
  for (const p of ['barlow', 'inter', 'jetbrains-mono']) copyFileSync(`node_modules/@fontsource/${p}/LICENSE`, `www/fonts/${p}-OFL.txt`);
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
  // PaddleOCR (fő felismerő): ONNX futtatókörnyezet (wasm) + angol detektáló és sorfelismerő modell + jelkészlet
  const pd = {
    'ocr-ort.wasm': 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',
    'ocr-ort.mjs': 'node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',
    'ocr-det.onnx': 'node_modules/paddle-ocr-onnx-models/models/en_PP-OCRv3_det_infer.onnx',
    'ocr-rec.onnx': 'node_modules/paddle-ocr-onnx-models/models/en_PP-OCRv4_rec.onnx',
    'ocr-dict.txt': 'build-res/ocr/en_dict.txt',
  };
  for (const [to, from] of Object.entries(pd)) {
    if (!existsSync(from)) { console.warn('OCR: hiányzik ' + from + ' (npm install?)'); continue; }
    copyFileSync(from, 'www/' + to);
  }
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
  const ver = JSON.parse(readFileSync('package.json', 'utf8')).version;
  const n = writeNotices(r.metafile, ver);
  console.log(`www/ kész (licencjegyzék: ${n.bundled} beépített csomag, ${n.runtime} futtatókörnyezet)`);
}
