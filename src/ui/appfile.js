// A program mellé csomagolt, csak szükség esetén betöltött fájlok (www mappa): fetch, file:// alatt az Electron olvassa be.
export async function appText(name) {
  try { const r = await fetch(name); if (r.ok) return await r.text(); } catch { /* file:// alatt a fetch nem megy */ }
  if (window.cncNative && window.cncNative.readAppFile) return window.cncNative.readAppFile(name);
  throw new Error('nem olvasható: ' + name);
}
export async function appBin(name) {
  try { const r = await fetch(name); if (r.ok) return new Uint8Array(await r.arrayBuffer()); } catch { /* file:// */ }
  if (window.cncNative && window.cncNative.readAppFileBin) return new Uint8Array(await window.cncNative.readAppFileBin(name));
  throw new Error('nem olvasható: ' + name);
}
export function loadScript(src) {
  return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('nem tölthető be: ' + src)); document.head.appendChild(s); });
}
