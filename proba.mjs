import fs from 'node:fs';
const l = await (await fetch('http://127.0.0.1:9222/json')).json(), v = await (await fetch('http://127.0.0.1:9222/json/version')).json(); console.log(v.Browser, l[0].url);
const ws = new WebSocket(l[0].webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; }); let id = 0; const w = {}; ws.onmessage = e => { const m = JSON.parse(e.data); if (w[m.id]) w[m.id](m); };
const ev = x => new Promise(r => { w[++id] = r; ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: x, awaitPromise: true, returnByValue: true } })); }).then(m => m.result.exceptionDetails ? 'HIBA ' + JSON.stringify(m.result.exceptionDetails).slice(0, 400) : m.result.result.value);
let s = fs.readFileSync('src/platform/tauri-selftest.js', 'utf8'); s = s.slice(s.indexOf('const csp ='), s.indexOf('export async function run')).replace('export async function uiTest(app)', 'window.__ui = async function(app)').replace('openPhotoImport(app)', "app.action('ocr')");
console.log('platform', await ev('cncApp.platform.kind+" "+cncApp.constructor.name+" bovitmenyek:"+Object.keys(Capacitor.Plugins).join()'));
await ev('{' + s + '}'); console.log(await ev('__ui(cncApp).then(a=>a.join("\\n"))'));
console.log('beallitas mentes', await ev('Promise.resolve(cncApp.saveSettings()).then(()=>"ok")')); console.log('pelda', await ev('Promise.resolve(cncApp.loadSample()).then(()=>new Promise(r=>setTimeout(()=>r(cncApp.timeline&&cncApp.timeline.total),2500)))'));
process.exit(0);
