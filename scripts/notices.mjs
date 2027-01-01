// Külső komponensek licencjegyzéke – automatikusan, a ténylegesen felhasznált csomagokból.
// - a webes részbe (www/app.js) belefordított npm-csomagok: az esbuild metafile alapján
// - a futtatókörnyezetek: Electron (Windows/Linux), Capacitor + AndroidX (Android)
// Kimenet: THIRD-PARTY-NOTICES.md (repó) és www/THIRD-PARTY-NOTICES.txt (minden kiadásban benne van)
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';

const LIC_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'license', 'license.md', 'LICENCE', 'LICENSE-MIT'];
function pkgInfo(dir) {
  const pj = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  let text = '';
  const f = LIC_FILES.find(n => existsSync(join(dir, n))) || (readdirSync(dir).find(n => /^licen[cs]e/i.test(n)));
  if (f) text = readFileSync(join(dir, f), 'utf8').trim();
  const lic = typeof pj.license === 'string' ? pj.license : (pj.license && pj.license.type) || (pj.licenses || []).map(l => l.type).join(' OR ') || '?';
  const repo = typeof pj.repository === 'string' ? pj.repository : pj.repository && pj.repository.url;
  return { name: pj.name, version: pj.version, license: lic, url: (pj.homepage || repo || '').replace(/^git\+/, ''), text };
}
// a csomag gyökere egy node_modules-beli útvonalból
function pkgRoot(p) {
  const m = /^(.*?node_modules\/)(@[^/]+\/[^/]+|[^/]+)/.exec(p.replace(/\\/g, '/'));
  return m ? m[1] + m[2] : null;
}

export function writeNotices(metafile, version) {
  const roots = new Set();
  for (const k of Object.keys(metafile.inputs)) { const r = pkgRoot(k); if (r) roots.add(r); }
  const bundled = [...roots].map(pkgInfo).sort((a, b) => a.name.localeCompare(b.name));
  const runtime = [];
  const add = (dir, note) => { if (existsSync(join(dir, 'package.json'))) runtime.push({ ...pkgInfo(dir), note }); };
  add('node_modules/electron', 'Windows / Linux keret. A kiadott program mellett a Chromium és a többi beépített komponens teljes licencszövege: LICENSES.chromium.html és LICENSE.electron.txt (az electron-builder automatikusan a program mappájába teszi).');
  if (!bundled.some(b => b.name === '@capacitor/core')) add('node_modules/@capacitor/core', 'Android keret (JavaScript oldal).');
  add('node_modules/@capacitor/android', 'Android keret (natív oldal).');
  // AndroidX / Jetpack és Cordova (Gradle-függőségek) – mind Apache 2.0
  const vars = existsSync('android/variables.gradle') ? readFileSync('android/variables.gradle', 'utf8') : '';
  const v = k => (new RegExp(k + "\\s*=\\s*'([^']+)'").exec(vars) || [])[1] || '';
  const android = [
    ['androidx.appcompat:appcompat', v('androidxAppCompatVersion')], ['androidx.core:core', v('androidxCoreVersion')],
    ['androidx.core:core-splashscreen', v('coreSplashScreenVersion')], ['androidx.activity:activity', v('androidxActivityVersion')],
    ['androidx.fragment:fragment', v('androidxFragmentVersion')], ['androidx.coordinatorlayout:coordinatorlayout', v('androidxCoordinatorLayoutVersion')],
    ['androidx.webkit:webkit', v('androidxWebkitVersion')], ['androidx.window:window', v('androidxWindowVersion')],
    ['androidx.documentfile:documentfile', '1.1.0'], ['org.apache.cordova:framework', v('cordovaAndroidVersion')],
  ];
  const apache = existsSync('node_modules/@capacitor/android/LICENSE') ? '' : '';
  // szövegfelismerő (Program fényképről) – a www mellé másolt fájlok
  const ocr = [];
  const addO = (dir, note, lic) => { if (existsSync(join(dir, 'package.json'))) { const i = pkgInfo(dir); ocr.push({ ...i, license: i.license === '?' && lic ? lic : i.license, note }); } };
  addO('node_modules/tesseract.js', 'Szövegfelismerés (ocr-main.js, ocr-worker.js). A worker-be fordítva: buffer (MIT), ieee754 (BSD-3-Clause), regenerator-runtime (MIT), zlib.js (MIT), wasm-feature-detect (Apache-2.0), is-url (MIT), bmp-js (MIT).');
  addO('node_modules/tesseract.js-core', 'A Tesseract OCR motor WebAssembly-fordítása (ocr-core.js). Benne: Tesseract OCR (Apache-2.0), Leptonica, libpng, libjpeg-turbo, libwebp, giflib, libtiff, zlib – ezek licencszövege lent.');
  addO('node_modules/@tesseract.js-data/eng', 'Angol nyelvi modell (ocr-eng.b64, tessdata_best int) – a tessdata Apache-2.0 licencű (Google / Tesseract), a csomagolás MIT.');
  addO('node_modules/onnxruntime-web', 'A neurális felismerő futtatókörnyezete (ocr-paddle.js, ocr-ort.mjs, ocr-ort.wasm – ONNX Runtime WebAssembly-fordítása).');
  addO('node_modules/paddle-ocr-onnx-models', 'PaddleOCR modellek ONNX formában (ocr-det.onnx: en_PP-OCRv3 szövegdetektáló, ocr-rec.onnx: PP-OCRv6 small sorfelismerő a RapidOCR (https://github.com/RapidAI/RapidOCR, Apache-2.0) kiadásából; módosítva: a kimenete a latin betűkre, számokra és írásjelekre szűkítve) és a jelkészlet (ocr-dict.txt) – PaddlePaddle / PaddleOCR, Apache-2.0.', 'Apache-2.0');
  for (const n of ['barlow', 'inter', 'jetbrains-mono', 'caveat', 'dancing-script', 'great-vibes']) addO('node_modules/@fontsource/' + n, 'Betűtípus (www/fonts), SIL Open Font License 1.1.', 'OFL-1.1');
  addO('node_modules/pdfjs-dist', 'PDF lapjának kirajzolása a nyersdarab rajzolójának hátterébe (pdf.js). Benne: core-js (MIT), OpenJPEG (BSD-2-Clause).');
  addO('node_modules/occt-import-js', 'STEP fájlok beolvasása (step-occt.js, step-occt.wasm): az Open CASCADE Technology WebAssembly-fordítása, © Open CASCADE SAS, LGPL-2.1 az Open CASCADE kivétellel. Külön, cserélhető fájlokban van. Forráskód: https://github.com/kovacsv/occt-import-js és https://github.com/Open-Cascade-SAS/OCCT. A step-occt.js két függvénye módosítva, a módosítás a LemonNC build.mjs és build-res/step fájljaiban olvasható.');
  const ocrLibs = ['leptonica', 'libpng', 'libjpeg-turbo', 'libwebp', 'giflib', 'libtiff', 'zlib', 'tessdata'].filter(n => existsSync(`licenses/ocr/${n}.txt`)).map(n => ({ name: n, text: readFileSync(`licenses/ocr/${n}.txt`, 'utf8').trim() }));
  // ---- Markdown (repó)
  let md = `# Külső komponensek és licencek (THIRD-PARTY-NOTICES)\n\nLemonNC ${version} · automatikusan generálva (\`scripts/notices.mjs\`, minden fordításkor).\n\nA program saját kódja MIT licencű (lásd [LICENSE](LICENSE)). Az alábbi külső komponensek a saját licencük szerint használhatók; a licencszövegek lent, teljes terjedelmükben.\n\n`;
  md += `## A programba fordított csomagok (www/app.js)\n\n| Csomag | Verzió | Licenc |\n|---|---|---|\n` + bundled.map(b => `| ${b.name} | ${b.version} | ${b.license} |`).join('\n') + '\n\n';
  md += `## Futtatókörnyezetek\n\n| Komponens | Verzió | Licenc | Megjegyzés |\n|---|---|---|---|\n` + runtime.map(b => `| ${b.name} | ${b.version} | ${b.license} | ${b.note} |`).join('\n') + '\n';
  md += `\n## Android könyvtárak (Gradle)\n\n| Könyvtár | Verzió | Licenc |\n|---|---|---|\n` + android.map(([n, ver]) => `| ${n} | ${ver} | Apache-2.0 |`).join('\n') + `\n\nEzek a közvetlen függőségek. A ténylegesen az APK-ba kerülő teljes, tranzitív függőségi lista (feloldott verziókkal, a Maven POM-ból vett licenccel) és az Apache License 2.0 teljes szövege: **[THIRD-PARTY-ANDROID.md](THIRD-PARTY-ANDROID.md)** – minden Android-fordításkor automatikusan frissül; az APK-ban a Névjegy → licencjegyzék alatt is olvasható. Az Apache-2.0 szövege a repóban: licenses/Apache-2.0.txt.\n`;
  md += `\n## Külön betöltött részek (szövegfelismerő, PDF, STEP) és betűtípusok\n\n| Komponens | Verzió | Licenc | Megjegyzés |\n|---|---|---|---|\n` + ocr.map(b => `| ${b.name} | ${b.version} | ${b.license} | ${b.note} |`).join('\n') + '\n';
  md += `\n## Színvilágok palettái\n\nCsak színértékek, forráskód nem került át. MIT-licencű paletták: Dracula (Zeno Rocha), Nord (Arctic Ice Studio, Sven Greb), Solarized (Ethan Schoonover), Gruvbox (Pavel Pertsev), Catppuccin (Catppuccin Org), Tokyo Night (enkia), One Dark (GitHub / Atom), VS Code Dark+ (Microsoft). Részletek: README.md.\n`;
  md += `\n## Csak a fordításhoz (nem kerülnek a programba)\n\nesbuild (MIT), electron-builder (MIT), @capacitor/cli (MIT), Gradle / Android Gradle Plugin (Apache-2.0).\n`;
  md += `\n## Licencszövegek\n\n` + [...bundled, ...runtime, ...ocr].map(b => `### ${b.name} ${b.version} (${b.license})\n\n${b.url ? b.url + '\n\n' : ''}\`\`\`\n${b.text || '(a csomag nem tartalmaz külön licencfájlt – licenc: ' + b.license + ')'}\n\`\`\`\n`).join('\n');
  const pdfLibs = ['core-js', 'OpenJPEG'].map(n => ({ name: n, text: readFileSync(`licenses/pdf/${n}.txt`, 'utf8').trim() }));
  md += pdfLibs.map(l => `\n### ${l.name} (a pdfjs-dist része)\n\n\`\`\`\n${l.text}\n\`\`\`\n`).join('');
  md += ocrLibs.map(l => `\n### ${l.name} (a tesseract.js-core része)\n\n\`\`\`\n${l.text}\n\`\`\`\n`).join('');
  { // ONNX Runtime: a saját licence és a wasm-be fordított külső összetevők közleményei
    const L = 'licenses/ocr/onnxruntime-LICENSE.txt', N = 'licenses/ocr/onnxruntime-ThirdPartyNotices.txt';
    if (existsSync(L)) md += `\n### ONNX Runtime (licenc)\n\n\`\`\`\n${readFileSync(L, 'utf8').trim()}\n\`\`\`\n`;
    if (existsSync(N)) md += `\n### ONNX Runtime – a wasm-be fordított külső összetevők (ThirdPartyNotices)\n\n\`\`\`\n${readFileSync(N, 'utf8').trim()}\n\`\`\`\n`;
  }
  const more = [...['Emscripten', 'musl', 'libc++'].map(n => [`${n} (a WebAssembly-részek futtatókönyvtára)`, `licenses/wasm/${n}.txt`]), ['Open CASCADE kivétel az LGPL 2.1-hez (az occt-import-js része)', 'licenses/step/OCCT_LGPL_EXCEPTION.txt']].map(([name, f]) => ({ name, text: readFileSync(f, 'utf8').trim() }));
  md += more.map(l => `\n### ${l.name}\n\n\`\`\`\n${l.text}\n\`\`\`\n`).join('');
  writeFileSync('THIRD-PARTY-NOTICES.md', md);
  // ---- egyszerű szöveg (a kiadott programban)
  let txt = `LemonNC ${version} - külső komponensek és licencek\n${'='.repeat(60)}\n\nA program saját kódja: MIT licenc, Copyright (c) 2026-2027 pbalee.\n\n`;
  txt += [...bundled, ...runtime].map(b => `${b.name} ${b.version} - ${b.license}${b.url ? '\n' + b.url : ''}${b.note ? '\n' + b.note : ''}\n\n${b.text || ''}\n\n${'-'.repeat(60)}\n`).join('\n');
  txt += ocr.map(b => `${b.name} ${b.version} - ${b.license}${b.url ? '\n' + b.url : ''}${b.note ? '\n' + b.note : ''}\n\n${b.text || ''}\n\n${'-'.repeat(60)}\n`).join('\n');
  txt += pdfLibs.map(l => `${l.name} (a pdfjs-dist része)\n\n${l.text}\n\n${'-'.repeat(60)}\n`).join('\n');
  txt += ocrLibs.map(l => `${l.name} (a tesseract.js-core része)\n\n${l.text}\n\n${'-'.repeat(60)}\n`).join('\n');
  txt += more.map(l => `${l.name}\n\n${l.text}\n\n${'-'.repeat(60)}\n`).join('\n');
  txt += `\nAndroid könyvtárak (Apache-2.0, https://www.apache.org/licenses/LICENSE-2.0):\n` + android.map(([n, ver]) => `  ${n} ${ver}`).join('\n') + '\n';
  for (const f of ['licenses/ocr/onnxruntime-LICENSE.txt', 'licenses/ocr/onnxruntime-ThirdPartyNotices.txt']) if (existsSync(f)) txt += `\nONNX Runtime – ${f.split('/').pop()}\n\n${readFileSync(f, 'utf8').trim()}\n\n${'-'.repeat(60)}\n`;
  writeFileSync('www/THIRD-PARTY-NOTICES.txt', txt);
  return { bundled: bundled.length, runtime: runtime.length };
}
