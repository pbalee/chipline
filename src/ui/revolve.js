// Forgástest árnyalt képe WebGL2-vel: a körvonal (r, z) szakaszaiból körbeforgatott felület, sima árnyalással és élsimítással.
// Egy közös, láthatatlan vászonra rajzol; ha a WebGL2 nem érhető el, null.
let G = null, dead = false;
const VS = `#version 300 es
layout(location=0) in vec2 q; layout(location=1) in vec4 seg; layout(location=2) in vec4 nrm; layout(location=3) in float raw; flat out float rw;
uniform vec3 X, Z, Y; uniform vec4 V; uniform float dz; out vec3 n;
void main() { rw = raw; float c = cos(q.y), s = sin(q.y); vec2 p = mix(seg.xy, seg.zw, q.x), m = mix(nrm.xy, nrm.zw, q.x);
  vec3 w = X * (p.x * c) + Z * p.y + Y * (p.x * s); n = X * (m.x * c) + Z * m.y + Y * (m.x * s);
  gl_Position = vec4((w.x * V.z + V.x), (w.y * V.w + V.y), -w.z * dz, 1.0); }`;
const FS = `#version 300 es
precision highp float; in vec3 n; flat in float rw; uniform vec3 colM, colR; out vec4 o;
void main() { vec3 col = rw > 0.5 ? colR : colM; vec3 m = normalize(n); m.y = -m.y; if (m.z < 0.02) m = normalize(vec3(m.xy, 0.02));
  float d1 = max(0.0, dot(m, normalize(vec3(-0.35, 0.75, 0.6)))), d2 = max(0.0, dot(m, normalize(vec3(0.85, 0.05, 0.5)))), sp = pow(max(0.0, dot(m, normalize(vec3(-0.18, 0.42, 0.89)))), 38.0), rim = pow(1.0 - m.z, 3.0);
  vec3 c = col * (0.30 + 0.16 * m.y + 0.78 * d1 + 0.22 * d2) + vec3((rw > 0.5 ? 0.04 : 0.20) * sp) + col * 0.10 * rim;
  o = vec4(min(c, vec3(1.0)), 1.0); }`;
function init() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: true }); if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  const u = {}; for (const k of ['X', 'Z', 'Y', 'V', 'dz', 'colM', 'colR']) u[k] = gl.getUniformLocation(pr, k);
  cv.addEventListener('webglcontextlost', () => { G = null; });
  return { cv, gl, pr, u, ring: gl.createBuffer(), inst: gl.createBuffer(), N: 0 };
}
// a körvonal szakaszai a két végükön érvényes normálissal: kis törésnél közös (sima felület), nagynál külön (él)
export function ringSegs(loops) {
  const out = [];
  for (const P of loops) {
    const n = P.length, N = P.map((a, i) => { const b = P[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l, -(b[0] - a[0]) / l, l]; });
    // közös normális a szomszéd szakaszokkal, a rövidebbik szava kevesebbet ér
    const mix = (a, b) => { if (a[0] * b[0] + a[1] * b[1] < 0.82) return a; const x = a[0] * b[2] + b[0] * a[2], y = a[1] * b[2] + b[1] * a[2], l = Math.hypot(x, y) || 1; return [x / l, y / l]; };
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; if (a[0] < 1e-6 && b[0] < 1e-6) continue; const p = mix(N[i], N[(i + n - 1) % n]), q = mix(N[i], N[(i + 1) % n]); out.push(a[0], a[1], b[0], b[1], p[0], p[1], q[0], q[1], a[2] ? 1 : 0); }
  }
  return new Float32Array(out);
}
export function revolveImage(loops, o) {
  if (dead) return null;
  try {
    if (!G) G = init(); if (!G) { dead = true; return null; }
    const { cv, gl, pr, u } = G, w = Math.max(1, Math.round(o.w * o.dpr)), h = Math.max(1, Math.round(o.h * o.dpr)), N = [72, 160, 288][o.detail] || 160;
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(pr);
    if (G.N !== N) { const r = new Float32Array((N + 1) * 4); for (let i = 0; i <= N; i++) { const a = i / N * 2 * Math.PI; r.set([0, a, 1, a], i * 4); } gl.bindBuffer(gl.ARRAY_BUFFER, G.ring); gl.bufferData(gl.ARRAY_BUFFER, r, gl.STATIC_DRAW); G.N = N; }
    gl.bindBuffer(gl.ARRAY_BUFFER, G.ring); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const S = ringSegs(loops); gl.bindBuffer(gl.ARRAY_BUFFER, G.inst); gl.bufferData(gl.ARRAY_BUFFER, S, gl.DYNAMIC_DRAW);
    for (const [l, f, c] of [[1, 0, 4], [2, 16, 4], [3, 32, 1]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 36, f); gl.vertexAttribDivisor(l, 1); }
    let ext = 1; for (const P of loops) for (const [r, z] of P) ext = Math.max(ext, Math.hypot(r, z));
    const [a, b, e, c, d, f] = o.M, D = o.D;
    gl.uniform3f(u.X, a, c, D[0]); gl.uniform3f(u.Z, b, d, D[1]); gl.uniform3f(u.Y, e, f, D[2]);
    gl.uniform4f(u.V, 2 * o.ox / o.w - 1, 1 - 2 * o.oy / o.h, 2 * o.k / o.w, -2 * o.k / o.h); gl.uniform1f(u.dz, 0.95 / ext);
    gl.uniform3f(u.colM, ...o.color.map(v => v / 255)); gl.uniform3f(u.colR, ...(o.raw || o.color).map(v => v / 255));
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (N + 1) * 2, S.length / 9);
    return G ? cv : null;
  } catch (x) { console.warn('WebGL:', x); dead = true; return null; }
}
