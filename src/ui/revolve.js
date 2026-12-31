// Forgástest árnyalt képe WebGL2-vel: a körvonal (r, z) szakaszaiból körbeforgatott felület, sima árnyalással és élsimítással.
// Egy közös, láthatatlan vászonra rajzol; ha a WebGL2 nem érhető el, null.
let G = null, dead = false, lite = 0, losses = [], again = null, wait = 0;
// A grafikus kártya bármikor kieshet (telefonon főleg nagy terhelésnél). Ilyenkor újraindul, ismétlődésnél könnyebb rajzzal; csak sokadszorra marad az egyszerű kép.
export const onRedraw = f => { again = f; };
function lost() { G = null; const t = performance.now(); losses = losses.filter(x => t - x < 60000); losses.push(t); lite = Math.min(2, losses.length); wait = t + 250 * losses.length; if (losses.length > 5) dead = true; setTimeout(() => again && again(), 260 * losses.length); }
export const glState = () => ({ dead, lite, losses: losses.length });
// a körvonal ritkítása: a tol távolságnál kisebb eltérésű pontok kimaradnak, a megmunkált és a nyers felület határa megmarad
export function thin(loops, tol) {
  const out = [];
  for (const P of loops) {
    const n = P.length; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); } if (loops.length > 1 && Math.max(x1 - x0, y1 - y0) < 3 * tol) continue; if (n < 8) { out.push(P); continue; }
    const keep = new Uint8Array(n); let far = 0, d0 = -1; for (let i = 0; i < n; i++) { if (!P[i][2] !== !P[(i + n - 1) % n][2] || !P[i][3] !== !P[(i + n - 1) % n][3]) keep[i] = 1; const d = Math.hypot(P[i][0] - P[0][0], P[i][1] - P[0][1]); if (d > d0) { d0 = d; far = i; } } keep[0] = keep[far] = 1;
    const K = []; for (let i = 0; i < n; i++) if (keep[i]) K.push(i); const st = K.map((a, i) => [a, i + 1 < K.length ? K[i + 1] : n]);
    while (st.length) { const [a, b] = st.pop(); if (b - a < 2) continue; const A = P[a], B = P[b % n], dx = B[0] - A[0], dy = B[1] - A[1], l = Math.hypot(dx, dy); let m = tol, w = -1; for (let i = a + 1; i < b; i++) { const e = l > 1e-9 ? Math.abs((P[i][0] - A[0]) * dy - (P[i][1] - A[1]) * dx) / l : Math.hypot(P[i][0] - A[0], P[i][1] - A[1]); if (e > m) { m = e; w = i; } } if (w > 0) { keep[w] = 1; st.push([a, w], [w, b]); } }
    const Q = P.filter((_, i) => keep[i]); out.push(Q.length > 2 ? Q : P);
  }
  return out;
}
// ritkítás, amíg legfeljebb max szakasz marad
export function thinTo(loops, tol, max) { let L = thin(loops, tol); for (let t = tol * 2; L.reduce((s, P) => s + P.length, 0) > max && t < 2; t *= 2) L = thin(loops, t); return L; }
let thinned = { src: null, tol: 0, max: 0, L: null };
// legfeljebb max szakasz, a képernyőn alig látható eltéréssel
export function light(loops, tol, max) {
  tol = 2 ** Math.round(Math.log2(tol)); if (thinned.src === loops && thinned.tol === tol && thinned.max === max) return thinned.L; let L = thin(loops, tol); for (let t = tol * 2; L.reduce((s, P) => s + P.length, 0) > max && t < tol * 64; t *= 2) L = thin(loops, t);
  thinned = { src: loops, tol, max, L }; return L;
}
const VS = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec4 seg; layout(location=2) in vec4 nrm; layout(location=3) in float raw; flat out float rw;
uniform vec3 X, Z, Y; uniform vec4 V; uniform float dz; uniform vec2 A; out vec3 n;
void main() { rw = raw; float t = A.x + q.y * A.y, c = cos(t), s = sin(t); vec2 p = mix(seg.xy, seg.zw, q.x), m = mix(nrm.xy, nrm.zw, q.x);
  vec3 w = X * (p.x * c) + Z * p.y + Y * (p.x * s); n = X * (m.x * c) + Z * m.y + Y * (m.x * s);
  gl_Position = vec4((w.x * V.z + V.x), (w.y * V.w + V.y), -w.z * dz, 1.0); }`;
const FS = `#version 300 es
precision highp float; in vec3 n; flat in float rw; uniform vec3 colM, colR, colN; uniform float xr, ed; out vec4 o;   // xr: 0 tömör; áttetszőnél 1 a hátsó, 2 az elülső falak
void main() { vec3 col = rw > 1.5 ? colN : rw > 0.5 ? colR : colM; vec3 m = normalize(n); m.y = -m.y; if (xr > 0.5) { if ((m.z < 0.0) != (xr < 1.5)) discard; if (m.z < 0.0) m = -m; } float nz = abs(m.z); if (m.z < 0.02) m = normalize(vec3(m.xy, 0.02));
  float d1 = max(0.0, dot(m, normalize(vec3(-0.35, 0.75, 0.6)))), d2 = max(0.0, dot(m, normalize(vec3(0.85, 0.05, 0.5)))), sp = pow(max(0.0, dot(m, normalize(vec3(-0.18, 0.42, 0.89)))), 38.0), rim = pow(1.0 - m.z, 3.0);
  vec3 c = col * (0.30 + 0.16 * m.y + 0.78 * d1 + 0.22 * d2) + vec3((rw > 0.5 && rw < 1.5 ? 0.04 : 0.20) * sp) + col * 0.10 * rim;
  if (ed > 0.0) c *= mix(1.0, smoothstep(0.7, 1.6, nz / max(fwidth(n.z), 1e-6) / ed), 0.9);   // kontúr: ahol a palást élben áll
  float a = xr > 0.5 ? mix(rw > 1.5 ? 0.26 : 0.15, 0.75, pow(1.0 - clamp(nz, 0.0, 1.0), 2.5)) : 1.0; o = vec4(min(c, vec3(1.0)) * a, a); }`;
// élek: a profil sarkainak körei, állandó vastagságú szalagként
const VR = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec2 c; uniform vec3 X, Z, Y; uniform vec4 V; uniform float dz; uniform vec2 A, px;
void main() { float t = A.x + q.y * A.y, a = cos(t), b = sin(t); vec3 w = X * (c.x * a) + Z * c.y + Y * (c.x * b), d = Y * a - X * b; vec2 s = vec2(d.x * V.z, d.y * V.w) / px; float l = length(s); s = l > 1e-9 ? vec2(-s.y, s.x) / l : vec2(0.0, 1.0);
  gl_Position = vec4(vec2(w.x * V.z + V.x, w.y * V.w + V.y) + s * (q.x * 2.0 - 1.0) * px, -w.z * dz - 0.003, 1.0); }`;
const FR = `#version 300 es
precision highp float; uniform float al; out vec4 o; void main() { o = vec4(0.0, 0.0, 0.0, al); }`;
// a körvonal sarkai, ahol a felület iránya legalább 20 fokot törik
const corners = loops => loops.flatMap(P => P.filter((b, i) => { const a = P[(i + P.length - 1) % P.length], c = P[(i + 1) % P.length], x = b[0] - a[0], y = b[1] - a[1], u = c[0] - b[0], v = c[1] - b[1], l = Math.hypot(x, y) * Math.hypot(u, v); return b[0] > 1e-3 && l > 0 && (x * u + y * v) / l < 0.94; }).map(b => [b[0], b[1]]));
// metszetlap: a körvonal kitöltve, vonalkázva; a szélén a felület vonala
const VC = `#version 300 es
layout(location=0) in vec3 p; uniform vec3 X, Z, Y; uniform vec4 V; uniform float dz, bias; uniform vec2 cs; out vec2 q; flat out float kind;
void main() { q = p.xy; kind = p.z; vec3 w = X * (p.x * cs.x) + Z * p.y + Y * (p.x * cs.y); gl_Position = vec4((w.x * V.z + V.x), (w.y * V.w + V.y), -w.z * dz - bias, 1.0); }`;
const FC = `#version 300 es
precision highp float; in vec2 q; flat in float kind; uniform vec3 colM, colR, colN; uniform float hs, al, ed; uniform vec2 hd; out vec4 o;
void main() { if (kind > 1.5) { float t = dot(q, hd) / hs + 0.5, d = abs(fract(t) - 0.5), a = fwidth(t); o = vec4(colM * mix(0.60, 0.82, (1.0 - smoothstep(0.05, 0.05 + a, d)) * clamp(1.4 - 2.0 * a, 0.0, 1.0)), 1.0); }
  else if (ed > 0.5) o = vec4(vec3(0.0), 1.0); else o = vec4(kind > 1.1 ? min(colN * 1.15, vec3(1.0)) : kind > 0.5 ? colR : min(colM * 1.25, vec3(1.0)), 1.0); o *= al; }`;
// mi marad meg körben: [kezdőszög, szög]. cut: 'full' = a néző felőli fél elvéve, 'half' = csak a negyede, a side oldalon (+1 / -1). fy: a néző felé eső Y irány
export function cutRange(cut, side, fy) {
  const h = Math.PI / 2, f = fy >= 0;
  if (cut === 'full') return [f ? 2 * h : 0, 2 * h];
  if (cut === 'half') return [(f ? (side > 0 ? 1 : 2) : side > 0 ? 4 : 3) * h, 3 * h];
  return [0, 4 * h];
}
function init() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: !lite, alpha: true, stencil: true, preserveDrawingBuffer: true }); if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const link = (vs, fs, names) => { const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); const u = {}; for (const k of names) u[k] = gl.getUniformLocation(pr, k); return [pr, u]; };
  const base = ['X', 'Z', 'Y', 'V', 'dz', 'colM', 'colR', 'colN'], [pr, u] = link(VS, FS, [...base, 'A', 'xr', 'ed']), [prC, uC] = link(VC, FC, [...base, 'cs', 'bias', 'hs', 'hd', 'al', 'ed']), [prR, uR] = link(VR, FR, ['X', 'Z', 'Y', 'V', 'dz', 'A', 'px', 'al']);
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G && G.cv === cv) lost(); });
  return { cv, gl, pr, u, prC, uC, prR, uR, cor: gl.createBuffer(), cap: gl.createBuffer(), ring: gl.createBuffer(), inst: gl.createBuffer(), N: 0 };
}
// a körvonal szakaszai a két végükön érvényes normálissal: kis törésnél közös (sima felület), nagynál külön (él)
export function ringSegs(loops) {
  const out = [];
  for (const P of loops) {
    const n = P.length, N = P.map((a, i) => { const b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, l]; });
    // közös normális a szomszéd szakaszokkal, a rövidebbik szava kevesebbet ér
    const mix = (a, b) => { if (a[0] * b[0] + a[1] * b[1] < 0.82) return a; const x = a[0] * b[2] + b[0] * a[2], y = a[1] * b[2] + b[1] * a[2], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if (a[0] < 1e-6 && b[0] < 1e-6) continue; const p = mix(N[i], N[(i + n - 1) % n]), q = mix(N[i], N[(i + 1) % n]); out.push(a[0], a[1], b[0], b[1], p[0], p[1], q[0], q[1], a[2] ? 1 : a[3] ? 2 : 0); }
  }
  return new Float32Array(out);
}
export function revolveImage(loops, o) {
  if (dead || performance.now() < wait) return null;
  try {
    if (!G) G = init(); if (!G) { dead = true; return null; }
    const px = lite ? Math.min(o.dpr, lite > 1 ? 1 : 1.5) : o.dpr, key = [o.cut, o.side, o.M, o.D, o.k, o.ox, o.oy, o.w, o.h, px, o.color, o.raw, o.fresh, o.detail, o.xray, o.edges].join(); if (G.key === key && G.src === loops) return G.cv;   // semmi nem változott: a kész kép újra felhasználható
    const { cv, gl } = G, w = Math.max(1, Math.round(o.w * px)), h = Math.max(1, Math.round(o.h * px)), A = cutRange(o.cut, o.side, o.D[2]), lim = o.small ? [48, 128, 192] : [72, 160, 288]; G.key = null;
    // körben és a körvonal mentén is csak annyi pont, amennyi a képen látszik
    let R = 1; for (const P of loops) for (const p of P) R = Math.max(R, p[0]); const need = Math.ceil(Math.PI / Math.sqrt(0.5 / Math.max(4, R * o.k * px)) * A[1] / Math.PI / 2 / 8) * 8, N = Math.max(24, Math.min((lim[o.detail] || lim[1]) >> lite, need)), src = loops; loops = light(loops, 0.2 / (o.k * px), (o.small ? 260 : 1600) >> lite);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT); gl.enable(gl.DEPTH_TEST);
    if (G.N !== N) { const r = new Float32Array((N + 1) * 4); for (let i = 0; i <= N; i++) { const a = i / N; r.set([0, a, 1, a], i * 4); } gl.bindBuffer(gl.ARRAY_BUFFER, G.ring); gl.bufferData(gl.ARRAY_BUFFER, r, gl.STATIC_DRAW); G.N = N; }
    gl.bindBuffer(gl.ARRAY_BUFFER, G.ring); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, G.inst); if (G.up !== loops) { G.S = ringSegs(loops); gl.bufferData(gl.ARRAY_BUFFER, G.S, gl.DYNAMIC_DRAW); G.up = loops; } const S = G.S;
    for (const [l, f, c] of [[1, 0, 4], [2, 16, 4], [3, 32, 1]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 36, f); gl.vertexAttribDivisor(l, 1); }
    let ext = 1; for (const P of loops) for (const [r, z] of P) ext = Math.max(ext, Math.hypot(r, z));
    const [a, b, e, c, d, f] = o.M, D = o.D;
    const use = (pr, u) => { gl.useProgram(pr); gl.uniform3f(u.X, a, c, D[0]); gl.uniform3f(u.Z, b, d, D[1]); gl.uniform3f(u.Y, e, f, D[2]);
      gl.uniform4f(u.V, 2 * o.ox / o.w - 1, 1 - 2 * o.oy / o.h, 2 * o.k / o.w, -2 * o.k / o.h); gl.uniform1f(u.dz, 0.95 / ext);
      gl.uniform3f(u.colM, ...o.color.map(v => v / 255)); gl.uniform3f(u.colR, ...(o.raw || o.color).map(v => v / 255)); gl.uniform3f(u.colN, ...(o.fresh || o.color).map(v => v / 255)); };
    use(G.pr, G.u); gl.uniform2f(G.u.A, A[0], A[1]); gl.uniform1f(G.u.ed, o.edges ? px * 1.2 : 0); const body = q => { gl.uniform1f(G.u.xr, q); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (N + 1) * 2, S.length / 9); };
    if (o.xray) { gl.depthMask(false); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); body(1); body(2); } else body(0);
    if (o.cut === 'full' || o.cut === 'half') caps(loops, o, A, use);
    if (o.edges) {   // áttetszőnél a takart élek is látszanak
      const c = corners(loops), { prR, uR } = G; if (c.length) {
        gl.useProgram(prR); gl.uniform3f(uR.X, a, o.M[3], D[0]); gl.uniform3f(uR.Z, b, d, D[1]); gl.uniform3f(uR.Y, e, f, D[2]); gl.uniform4f(uR.V, 2 * o.ox / o.w - 1, 1 - 2 * o.oy / o.h, 2 * o.k / o.w, -2 * o.k / o.h); gl.uniform1f(uR.dz, 0.95 / ext); gl.uniform2f(uR.A, A[0], A[1]); gl.uniform2f(uR.px, 1.5 / o.w, 1.5 / o.h); gl.uniform1f(uR.al, o.xray ? 0.75 : 0.9);
        gl.bindBuffer(gl.ARRAY_BUFFER, G.ring); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0); gl.bindBuffer(gl.ARRAY_BUFFER, G.cor); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(c.flat()), gl.DYNAMIC_DRAW);
        for (const l of [2, 3]) gl.disableVertexAttribArray(l); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0); gl.vertexAttribDivisor(1, 1); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (N + 1) * 2, c.length);
      }
    }
    gl.depthMask(true); gl.disable(gl.BLEND);
    if (gl.isContextLost()) { if (G) lost(); return null; } G.key = key; G.src = src; return cv;
  } catch (x) { console.warn('WebGL:', x); if (losses.length || (G && G.gl.isContextLost())) { if (G) lost(); } else dead = true; return null; }
}
// a két metszetlap: a kitöltés stencillel (lyukas, több részből álló alaknál is jó), a szél vonala külön
function caps(loops, o, A, use) {
  const { gl, prC, uC } = G, V = [], fans = []; let r1 = 0, z0 = 1e9, z1 = -1e9;
  for (const P of loops) { if (P.length < 3) continue; fans.push([V.length / 3, P.length]); for (const [r, z] of P) { V.push(r, z, 2); r1 = Math.max(r1, r); z0 = Math.min(z0, z); z1 = Math.max(z1, z); } }
  if (!fans.length) return;
  const quad = V.length / 3; V.push(0, z0, 2, r1, z0, 2, 0, z1, 2, r1, z1, 2);
  const edge = V.length / 3, w = 1.1 / o.k;
  for (const P of loops) P.forEach((a, i) => {
    const b = P[(i + 1) % P.length]; if (a[0] < 1e-6 && b[0] < 1e-6) return;
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (!l) return; const x = (b[0] - a[0]) / l * w, y = (b[1] - a[1]) / l * w, k = a[2] ? 1 : a[3] ? 1.25 : 0, e = x * 0.5, g = y * 0.5;
    const p = [a[0] - e - y, a[1] - g + x, k], q = [a[0] - e + y, a[1] - g - x, k], s = [b[0] + e - y, b[1] + g + x, k], t = [b[0] + e + y, b[1] + g - x, k]; V.push(...p, ...q, ...s, ...s, ...q, ...t);
  });
  use(prC, uC); gl.uniform1f(uC.hs, 11 / o.k); gl.uniform1f(uC.al, o.xray ? 0.6 : 1); gl.uniform1f(uC.ed, o.edges ? 1 : 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, G.cap); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V), gl.DYNAMIC_DRAW);
  for (const l of [1, 2, 3]) gl.disableVertexAttribArray(l); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  // a sraffozás a képernyőn mindig ugyanarra dől, mint a síkbeli metszeten, mindkét félen; csak ott vált, ahol a lap épp élben áll
  const [a, b, e, c, d, f] = o.M, [a0, b0, c0, d0] = o.M0 || [a, b, c, d], sg = v => (v < 0 ? -1 : 1), hz = sg(b0 + d0) * sg(b * b0 + d * d0);
  for (const t of [A[0], A[0] + A[1]]) {
    const x = Math.cos(t), y = Math.sin(t); gl.uniform2f(uC.hd, sg(a0 + c0) * sg((a * x + e * y) * a0 + (c * x + f * y) * c0), hz);
    gl.uniform2f(uC.cs, Math.cos(t), Math.sin(t)); gl.uniform1f(uC.bias, 0);
    gl.enable(gl.STENCIL_TEST); gl.disable(gl.DEPTH_TEST); gl.colorMask(false, false, false, false); gl.stencilFunc(gl.ALWAYS, 0, 1); gl.stencilOp(gl.INVERT, gl.INVERT, gl.INVERT);
    for (const [i, n] of fans) gl.drawArrays(gl.TRIANGLE_FAN, i, n);
    gl.enable(gl.DEPTH_TEST); gl.colorMask(true, true, true, true); gl.stencilFunc(gl.EQUAL, 1, 1); gl.stencilOp(gl.KEEP, gl.ZERO, gl.ZERO);
    gl.drawArrays(gl.TRIANGLE_STRIP, quad, 4); gl.disable(gl.STENCIL_TEST); gl.clear(gl.STENCIL_BUFFER_BIT);
    gl.uniform1f(uC.bias, 0.002); gl.drawArrays(gl.TRIANGLES, edge, V.length / 3 - edge);
  }
}
