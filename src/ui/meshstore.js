// A marós modellek háromszöghálója nagy, ezért nem a beállítások közt, hanem a böngészőmotor saját adattárában van, azonosító szerint.
const DB = 'lemonnc-modell', ST = 'mesh', KEEP = 12;
const db = () => new Promise((res, rej) => { const q = indexedDB.open(DB, 1); q.onupgradeneeded = () => q.result.createObjectStore(ST, { keyPath: 'id' }); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const run = async (mode, f) => { const d = await db(); try { return await new Promise((res, rej) => { const t = d.transaction(ST, mode), q = f(t.objectStore(ST)); t.oncomplete = () => res(q && q.result); t.onerror = t.onabort = () => rej(t.error); }); } finally { d.close(); } };
export async function putMesh(m) { try { await run('readwrite', s => s.put({ ...m, at: Date.now() })); const L = await run('readonly', s => s.getAll()); if (L.length > KEEP) for (const q of L.sort((a, b) => b.at - a.at).slice(KEEP)) await run('readwrite', s => s.delete(q.id)); return true; } catch (e) { console.warn('modell tárolása', e); return false; } }
export async function getMesh(id) { try { return (await run('readonly', s => s.get(id))) || null; } catch { return null; } }
