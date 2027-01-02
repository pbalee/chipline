// A STEP-beolvasó háttérszála. A www/step-occt.js (OpenCASCADE, LGPL) elé vagy mögé fűzve, blobként indul.
self.onmessage = async e => {
  const { bytes, wasm, opt } = e.data, log = [];
  try {
    const occt = await self.occtimportjs({ wasmBinary: wasm, print() {}, printErr: t => log.push(t) }), r = occt.ReadStepFile(bytes, opt); if (!r || !r.success) throw new Error('hibás');
    const buf = [], meshes = r.meshes.map(m => { const p = Float64Array.from(m.attributes.position.array), n = m.attributes.normal ? Float32Array.from(m.attributes.normal.array) : null, i = Uint32Array.from(m.index.array); buf.push(p.buffer, i.buffer); if (n) buf.push(n.buffer); return { name: m.name, attributes: { position: { array: p }, normal: n && { array: n } }, index: { array: i }, brep_faces: m.brep_faces.map(f => ({ first: f.first, last: f.last })) }; });
    self.postMessage({ meshes }, buf);
  } catch (x) { self.postMessage({ err: String(x && x.message || x), log: log.slice(0, 5) }); }
};
