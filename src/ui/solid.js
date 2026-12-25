// Marós darab képe WebGL2-vel: minden képpontnál a látósugár és az alakok pontos metszete (forgástest vagy téglatest mínusz szerszámnyomok).
let G = null, dead = false;
const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
uniform sampler2D E, H; uniform int nE, nH; uniform vec3 O, U, W, N, colM, colR; uniform vec4 V; uniform vec2 c0; uniform vec3 lo, hi; uniform bool isBox; out vec4 o;
vec4 e(int i, int k) { return texelFetch(E, ivec2((i * 2 + k) & 1023, (i * 2 + k) >> 10), 0); }
vec4 h(int i, int k) { return texelFetch(H, ivec2((i * 4 + k) & 1023, (i * 4 + k) >> 10), 0); }
// csonkakúp és sugár: a közös szakasz
bool cone(vec3 x, vec3 v, vec3 d, float ht, float r0, float r1, out float a, out float b) {
  float z = dot(x, d), vd = dot(v, d); a = -1e9; b = 1e9;
  if (abs(vd) < 1e-6) { if (z < 0.0 || z > ht) return false; } else { a = -z / vd; b = (ht - z) / vd; if (a > b) { float t = a; a = b; b = t; } }
  float k = (r1 - r0) / ht; vec3 xp = x - d * z, vp = v - d * vd; float R = r0 + k * z, A = dot(vp, vp) - k * k * vd * vd, B = dot(xp, vp) - k * vd * R, C = dot(xp, xp) - R * R;
  if (abs(A) < 1e-7) { if (abs(B) < 1e-9) return C <= 0.0 && b > a; float s = -C / (2.0 * B); if (B > 0.0) b = min(b, s); else a = max(a, s); return b > a; }
  float q = B * B - A * C; if (q <= 0.0) return A < 0.0 && b > a; q = sqrt(q); float s1 = (-B - q) / A, s2 = (-B + q) / A; if (s1 > s2) { float t = s1; s1 = s2; s2 = t; }
  if (A > 0.0) { a = max(a, s1); b = min(b, s2); return b > a; }
  float b1 = min(b, s1), a2 = max(a, s2); if (b1 - a > b - a2) b = b1; else a = a2; return b > a;
}
void main() {
  vec2 q = gl_FragCoord.xy * V.zw + V.xy; vec3 p = O + U * q.x + W * q.y, v = -N;
  // a kiinduló darab metszetei a sugár mentén
  float S[24]; int I[24]; int n = 0;
  if (isBox) {
    vec3 iv = 1.0 / mix(v, vec3(1e-9), lessThan(abs(v), vec3(1e-9))), a = (lo - p) * iv, b = (hi - p) * iv, mn = min(a, b), mx = max(a, b); float s0 = max(mn.x, max(mn.y, mn.z)), s1 = min(mx.x, min(mx.y, mx.z)); if (s1 <= s0) discard;
    S[0] = s0; I[0] = mn.x >= s0 ? 0 : mn.y >= s0 ? 1 : 2; S[1] = s1; I[1] = -1; n = 2;
  } else {
    vec3 x = p - vec3(c0, 0.0);
    for (int i = 0; i < nE && n < 23; i++) {
      vec4 g = e(i, 0); float dz = g.w - g.y; vec4 m = e(i, 1);
      if (abs(dz) < 1e-5) { if (abs(v.z) < 1e-7) continue; float s = (g.y - x.z) / v.z; vec2 r = x.xy + v.xy * s; float l = length(r); if (l < min(g.x, g.z) - 1.5e-3 || l > max(g.x, g.z) + 1.5e-3) continue; S[n] = s; I[n] = (g.z > g.x ? -1.0 : 1.0) * v.z < 0.0 ? i : -1 - i; n++; continue; }
      float k = (g.z - g.x) / dz, R = g.x + k * (x.z - g.y), A = dot(v.xy, v.xy) - k * k * v.z * v.z, B = dot(x.xy, v.xy) - k * v.z * R, C = dot(x.xy, x.xy) - R * R, s1, s2; int c = 2;
      if (abs(A) < 1e-7) { if (abs(B) < 1e-9) continue; s1 = s2 = -C / (2.0 * B); c = 1; } else { float D = B * B - A * C; if (D < 0.0) continue; D = sqrt(D); s1 = (-B - D) / A; s2 = (-B + D) / A; }
      for (int j = 0; j < c && n < 23; j++) { float s = j == 0 ? s1 : s2, z = x.z + v.z * s; if (z < min(g.y, g.w) - 1.5e-3 || z > max(g.y, g.w) + 1.5e-3) continue; float r = g.x + k * (z - g.y); if (r < 0.0) continue; vec2 w = (x.xy + v.xy * s) / max(r, 1e-6); float o1 = dz > 0.0 ? 1.0 : -1.0; vec3 f = vec3(w, -k) * o1; S[n] = s; I[n] = dot(f, v) < 0.0 ? i : -1 - i; n++; }
    }
    for (int i = 1; i < n; i++) { float s = S[i]; int t = I[i], j = i - 1; for (; j >= 0 && S[j] > s; j--) { S[j + 1] = S[j]; I[j + 1] = I[j]; } S[j + 1] = s; I[j + 1] = t; }
  }
  if (n < 2) discard;
  float first = S[0], last = S[n - 1];
  // a sugarat érő nyomok
  float P0[40], P1[40]; int K[40]; int m = 0;
  for (int i = 0; i < nH && m < 38; i++) {
    vec4 t3 = h(i, 3), t0 = h(i, 0), t1 = h(i, 1), t2 = h(i, 2); float a, b;
    if (t3.w > 0.5) { a = -1e9; b = 1e9; bool ok = true; int ax = 0; for (int j = 0; j < 3; j++) { vec4 t = j == 0 ? t0 : j == 1 ? t1 : t2; float w = dot(t.xyz, v), z = dot(t.xyz, p), H1 = j == 0 ? t3.x : j == 1 ? t3.y : t3.z; if (abs(w) < 1e-7) { if (z < t.w || z > H1) ok = false; continue; } float s0 = (t.w - z) / w, s1 = (H1 - z) / w; a = max(a, min(s0, s1)); b = min(b, max(s0, s1)); } if (ok && b > a) { P0[m] = a; P1[m] = b; K[m] = i; m++; } continue; }
    vec3 y = p - t0.xyz - t1.xyz * (t1.w * 0.5); float g = dot(y, v); if (dot(y, y) - g * g > t3.y) continue;   // messze megy el mellette
    if (!cone(p - t0.xyz, v, t1.xyz, t1.w, t2.x, t2.y, a, b) || b < first || a > last) continue;
    float c, d; if (t2.z + t2.w > 1e-5 && cone(p - t0.xyz, v, t1.xyz, t1.w, t2.z, t2.w, c, d)) { if (c > a + 1e-4) { P0[m] = a; P1[m] = c; K[m] = i + 100000; m++; } if (d < b - 1e-4) { P0[m] = d; P1[m] = b; K[m] = i; m++; } }
    else { P0[m] = a; P1[m] = b; K[m] = i; m++; }
  }
  // az első pont, ahol még anyag van
  int hit = -1; bool hole = false; float s = 0.0; bool found = false;
  for (int i = 0; i < n && !found; i++) {
    if (I[i] < 0) continue; int j = i + 1; for (; j < n; j++) if (I[j] < 0) break; if (j >= n) break; float end = S[j]; if (end - S[i] < 1e-4) { continue; }
    s = S[i]; hit = I[i]; hole = false;
    for (int r = 0; r < 40; r++) { bool go = false; for (int t = 0; t < m; t++) if (P0[t] <= s + 2e-3 && P1[t] > s + 2e-3) { s = P1[t]; hit = K[t]; hole = true; go = true; } if (!go || s >= end - 1e-3) break; }
    if (s < end - 1e-3) found = true; else i = j;
  }
  if (!found) discard;
  vec3 X = p + v * s, f; float raw = 0.0;
  if (!hole) { if (isBox) { f = hit == 0 ? vec3(-sign(v.x), 0, 0) : hit == 1 ? vec3(0, -sign(v.y), 0) : vec3(0, 0, -sign(v.z)); raw = 1.0; } else { vec4 g = e(hit, 0), a = e(hit, 1); vec2 r = X.xy - c0; float l = max(length(r), 1e-6), dz = g.w - g.y, dr = g.z - g.x, u = clamp(abs(dz) > abs(dr) ? (X.z - g.y) / dz : (l - g.x) / dr, 0.0, 1.0); vec2 w = mix(a.xy, a.zw, u); f = vec3(r / l * w.x, w.y); raw = texelFetch(H, ivec2(hit & 1023, 255), 0).x; } }
  else {
    bool inner = hit >= 100000; int i = inner ? hit - 100000 : hit; vec4 t3 = h(i, 3), t0 = h(i, 0), t1 = h(i, 1), t2 = h(i, 2);
    if (t3.w > 0.5) { float b = 1e9; for (int j = 0; j < 3; j++) { vec4 t = j == 0 ? t0 : j == 1 ? t1 : t2; float H1 = j == 0 ? t3.x : j == 1 ? t3.y : t3.z, z = dot(t.xyz, X); if (abs(z - t.w) < b) { b = abs(z - t.w); f = t.xyz; } if (abs(z - H1) < b) { b = abs(z - H1); f = -t.xyz; } } }
    else { raw = t3.x; vec3 x = X - t0.xyz; float z = dot(x, t1.xyz), r0 = inner ? t2.z : t2.x, r1 = inner ? t2.w : t2.y, k = (r1 - r0) / t1.w, l = length(x - t1.xyz * z); vec3 w = (x - t1.xyz * z) / max(l, 1e-6); float ds = abs(l - (r0 + k * z)) / sqrt(1.0 + k * k); if (!inner && min(z, t1.w - z) < ds) f = z < t1.w - z ? t1.xyz : -t1.xyz; else f = (inner ? 1.0 : -1.0) * (w - t1.xyz * k); }
  }
  f = normalize(f); vec3 c = raw > 0.5 ? colR : colM; vec3 M = vec3(dot(f, U), dot(f, W), dot(f, N)); if (M.z < 0.02) M = normalize(vec3(M.xy, 0.02));
  float d1 = max(0.0, dot(M, normalize(vec3(-0.35, 0.75, 0.6)))), d2 = max(0.0, dot(M, normalize(vec3(0.85, 0.05, 0.5)))), sp = pow(max(0.0, dot(M, normalize(vec3(-0.18, 0.42, 0.89)))), 38.0), rim = pow(1.0 - M.z, 3.0);
  c = c * (0.30 + 0.16 * M.y + 0.78 * d1 + 0.22 * d2) + vec3((raw > 0.5 ? 0.04 : 0.16) * sp) + c * 0.10 * rim; if (hole) c *= 0.92; o = vec4(min(c, vec3(1.0)), 1.0);
}`;
function init() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: false, alpha: true, preserveDrawingBuffer: true }); if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  const u = {}; for (const k of ['E', 'H', 'nE', 'nH', 'O', 'U', 'W', 'N', 'colM', 'colR', 'V', 'c0', 'lo', 'hi', 'isBox']) u[k] = gl.getUniformLocation(pr, k);
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
  cv.addEventListener('webglcontextlost', () => { G = null; });
  return { cv, gl, pr, u, E: tex(), H: tex(), bE: null, vao: gl.createVertexArray() };
}
// o: { M: 3×3 nézetmátrix sorai (jobbra, fel, a néző felé), b: eltolás, k, ox, oy, w, h, scale, colM, colR }
export function solidImage(base, segs, prims, o) {
  if (dead) return null;
  try {
    if (!G) G = init(); if (!G) { dead = true; return null; }
    const { cv, gl, pr, u } = G, w = Math.max(1, Math.round(o.w * o.scale)), h = Math.max(1, Math.round(o.h * o.scale)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(pr); gl.bindVertexArray(G.vao);
    const nE = segs ? segs.length / 9 : 0, nH = prims.length, put = (t, unit, d, rows) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, rows, 0, gl.RGBA, gl.FLOAT, d); };
    const rows = Math.max(1, Math.ceil(nE * 2 / 1024)), e = new Float32Array(1024 * rows * 4); for (let i = 0; i < nE; i++) { const s = i * 9, q = i * 8; e.set([segs[s], segs[s + 1], segs[s + 2], segs[s + 3], segs[s + 4], segs[s + 5], segs[s + 6], segs[s + 7]], q); }
    put(G.E, 0, e, rows);
    const H = new Float32Array(1024 * 256 * 4); prims.forEach((p, i) => { const q = i * 16; if (p.box) { for (let j = 0; j < 3; j++) H.set([...p.n[j], p.lo[j]], q + j * 4); H.set([...p.hi, 1], q + 12); } else { H.set([...p.a, 0, ...p.d, p.h, p.r0, p.r1, p.i0, p.i1, p.raw ? 1 : 0, (p.h / 2) ** 2 + Math.max(p.r0, p.r1) ** 2 + 0.01, 0, 0], q); } });
    for (let i = 0; i < Math.min(nE, 1024); i++) H[(255 * 1024 + i) * 4] = segs[i * 9 + 8];
    put(G.H, 1, H, 256);
    gl.uniform1i(u.E, 0); gl.uniform1i(u.H, 1); gl.uniform1i(u.nE, nE); gl.uniform1i(u.nH, nH);
    const [R0, R1, R2] = o.M, b = o.b;
    // képernyő -> munkadarab: P = Mᵀ·(nézet − b); a sugár a nézővel szemközti oldalról indul
    const P = v => [0, 1, 2].map(i => R0[i] * v[0] + R1[i] * v[1] + R2[i] * v[2]), D = o.depth, O = P([-b[0], -b[1], D - b[2]]);
    gl.uniform3f(u.O, ...O); gl.uniform3f(u.U, ...R0); gl.uniform3f(u.W, ...R1); gl.uniform3f(u.N, ...R2);
    gl.uniform4f(u.V, -o.ox / o.k, (o.oy - o.h) / o.k, o.w / w / o.k, o.h / h / o.k);
    gl.uniform1i(u.isBox, base.type === 'box' ? 1 : 0); gl.uniform2f(u.c0, base.c[0], base.c[1]); const x = base.box; gl.uniform3f(u.lo, x[0], x[2], x[4]); gl.uniform3f(u.hi, x[1], x[3], x[5]);
    gl.uniform3f(u.colM, ...o.colM.map(v => v / 255)); gl.uniform3f(u.colR, ...o.colR.map(v => v / 255));
    gl.drawArrays(gl.TRIANGLES, 0, 3); const er = gl.getError(); if (er) throw new Error('GL ' + er); if (o.sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // megvárja a kártyát, hogy az idő mérhető legyen
    return G ? cv : null;
  } catch (x) { console.warn('WebGL:', x); dead = true; return null; }
}
export const solidDead = () => dead;
