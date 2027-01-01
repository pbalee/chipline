// Térbeli nézet egy STEP testhez: forgatás, nagyítás, és a kattintott lap kiválasztása. A képet WebGL rajzolja, a feliratok és a tengely fölé kerülnek.
const VS = `#version 300 es
precision highp float; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in float f; uniform mat3 R; uniform vec3 T; uniform vec4 V; uniform float dz; out vec3 N; flat out float F;
void main() { vec3 q = R * p + T; N = R * n; F = f; gl_Position = vec4(q.x * V.z + V.x, q.y * V.w + V.y, -q.z * dz, 1.0); }`;
const FS = `#version 300 es
precision highp float; in vec3 N; flat in float F; uniform vec3 col, hi, sel; uniform float hov; uniform sampler2D K; uniform int line, np; uniform vec3 pal[5]; out vec4 o;
void main() { if (line == 1) { o = vec4(col * .3, 1.0); return; } vec3 n = normalize(N); float l = .34 + .5 * abs(n.z) + .22 * max(0.0, n.y); int i = int(F + .5); float k = texelFetch(K, ivec2(i & 1023, i >> 10), 0).r; vec3 c = np > 0 ? pal[clamp(i, 0, 4)] : k > .75 ? sel : k > .25 ? mix(col, sel, .45) : col; if (np == 0 && abs(F - hov) < .5) c = mix(c, hi, .6); o = vec4(min(c * l, vec3(1.0)), 1.0); }`;
const hex = s => { const m = /^#?([\da-f]{6})/i.exec(s || ''); const v = m ? parseInt(m[1], 16) : 0x8899aa; return [(v >> 16) / 255, (v >> 8 & 255) / 255, (v & 255) / 255]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class MeshView {
  // o: { colors(), draw(ctx, view), pick(hit | null), next(), up }
  constructor(cv, o) {
    Object.assign(this, { cv, o, w: 0, h: 0, k: 1, ox: 0, oy: 0, S: null, F: null, hov: -1, mark: new Map(), ptr: new Map() }); this.home();
    this.gc = document.createElement('canvas'); const gl = this.gl = this.gc.getContext('webgl2', { antialias: true, alpha: true, preserveDrawingBuffer: true }); this.ok = !!gl; if (gl) try { this.init(); } catch (e) { console.warn('WebGL:', e); this.ok = false; }
    this.gc.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; this.draw(); }); this.bind();
  }
  init() {
    const gl = this.gl, sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; }, pr = this.pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    this.u = Object.fromEntries(['R', 'T', 'V', 'dz', 'col', 'hi', 'sel', 'hov', 'K', 'line', 'np', 'pal'].map(k => [k, gl.getUniformLocation(pr, k)])); this.va = gl.createVertexArray(); this.vl = gl.createVertexArray(); this.ba = gl.createBuffer(); this.bl = gl.createBuffer(); this.tk = gl.createTexture();
  }
  // esztergán a Z jobbra, az X felfelé néz, kicsit megdöntve; marón a Z felfelé
  home() { const a = this.o.up ? [.6, .42] : [-.55, .35]; this.yaw = a[0]; this.pit = a[1]; }
  // S: a testek (step3d.js), base: lapsorszámok eltolása testenként, F: a beforgatott rendszer
  load(S, keep, edges, pal) {
    this.pal = pal || null;
    this.S = S; let n = 0, b = 0; const D = [], L = []; for (const s of S) { n += s.T.length; const E = new Map(); for (const t of s.T) { t.v.forEach((v, k) => D.push(...s.P[v], ...(t.N ? t.N[k] : t.n), b + t.f)); for (const [i, j] of [[0, 1], [1, 2], [2, 0]]) { const x = Math.min(t.v[i], t.v[j]), y = Math.max(t.v[i], t.v[j]), k = x * s.P.length + y, e = E.get(k); if (e === undefined) E.set(k, t.f); else if (e !== t.f && e >= 0) { E.set(k, -1); L.push(...s.P[x], 0, 0, 1, -9, ...s.P[y], 0, 0, 1, -9); } } } b += s.n; }
    if (edges) { L.length = 0; for (const e of edges) L.push(...e.a, 0, 0, 1, -9, ...e.b, 0, 0, 1, -9); } this.n = n * 3; this.nl = L.length / 7; this.nf = b; if (this.ok) { const gl = this.gl; for (const [v, q, d] of [[this.va, this.ba, D], [this.vl, this.bl, L]]) { gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, q); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(d), gl.STATIC_DRAW); for (const [l, c, f] of [[0, 3, 0], [1, 3, 12], [2, 1, 24]]) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, c, gl.FLOAT, false, 28, f); } } }
    this.hov = -1; this.fitted = !!keep && this.fitted;
  }
  frame(F, fit) { this.F = F; const B = this.box = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]]; for (const s of this.S) for (const p of s.P) F.to(p).forEach((v, i) => { B[0][i] = Math.min(B[0][i], v); B[1][i] = Math.max(B[1][i], v); }); if (fit || !this.fitted) this.fit(); this.draw(); }
  // a beforgatott pont a képernyőn: [x, y, mélység]
  view() { const c = Math.cos(this.yaw), s = Math.sin(this.yaw), d = Math.cos(this.pit), e = Math.sin(this.pit); return this.o.up ? [[c, s, 0], [-s * e, c * e, d], [s * d, -c * d, e]] : [[0, s, c], [d, -c * e, s * e], [e, c * d, -s * d]]; }   // jobbra, fel, a néző felé
  at(p) { const M = this.view(); return [this.ox + this.k * dot(M[0], p), this.oy - this.k * dot(M[1], p), dot(M[2], p)]; }
  fit() {
    if (!this.w || !this.box) return; const M = this.view(), B = this.box, C = []; for (let i = 0; i < 8; i++) C.push([B[i & 1][0], B[i >> 1 & 1][1], B[i >> 2][2]]); const X = C.map(p => dot(M[0], p)), Y = C.map(p => dot(M[1], p)), x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y);
    this.k = Math.min((this.w - 120) / (x1 - x0 || 1), (this.h - 130) / (y1 - y0 || 1)); this.ox = this.w / 2 - this.k * (x0 + x1) / 2; this.oy = this.h / 2 + this.k * (y0 + y1) / 2; this.fitted = true; this.draw();
  }
  resize(w, h, d) { const f = !this.w; if (!f) { this.ox += (w - this.w) / 2; this.oy += (h - this.h) / 2; } this.w = w; this.h = h; this.dpr = d; this.cv.width = this.gc.width = Math.max(1, Math.round(w * d)); this.cv.height = this.gc.height = Math.max(1, Math.round(h * d)); if (f || !this.fitted) this.fit(); this.draw(); }
  draw() { if (this.need) return; this.need = true; requestAnimationFrame(() => { this.need = false; this.paint(); }); }
  paint() {
    const c = this.o.colors(), x = this.cv.getContext('2d'); if (!this.w) return; x.setTransform(this.dpr, 0, 0, this.dpr, 0, 0); x.fillStyle = c.simBg1; x.fillRect(0, 0, this.w, this.h); if (!this.S || !this.F) return;
    if (this.ok) {
      const gl = this.gl, M = this.view(), F = this.F, A = [F.X, F.Y, F.Z], R = M.map(m => [0, 1, 2].map(j => m[0] * A[0][j] + m[1] * A[1][j] + m[2] * A[2][j])), T = M.map(m => -dot(m, F.o)), mid = this.box[0].map((v, i) => (v + this.box[1][i]) / 2), r = Math.hypot(...this.box[0].map((v, i) => v - this.box[1][i])) / 2 || 1; T[2] -= dot(M[2], mid);
      gl.viewport(0, 0, this.gc.width, this.gc.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.enable(gl.DEPTH_TEST); gl.useProgram(this.pr);
      gl.uniformMatrix3fv(this.u.R, true, R.flat()); gl.uniform3f(this.u.T, ...T); gl.uniform4f(this.u.V, 2 * this.ox / this.w - 1, 1 - 2 * this.oy / this.h, 2 * this.k / this.w, 2 * this.k / this.h); gl.uniform1f(this.u.dz, .9 / r);
      const K = new Uint8Array(1024 * Math.max(1, Math.ceil(this.nf / 1024))); for (const [f, v] of this.mark) K[f] = v; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.tk); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 1024, K.length / 1024, 0, gl.RED, gl.UNSIGNED_BYTE, K); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
      gl.uniform3f(this.u.col, ...hex(c.simStock)); gl.uniform3f(this.u.hi, ...hex(c.measure)); gl.uniform3f(this.u.sel, ...hex(c.uiAccent || c.zero)); gl.uniform1f(this.u.hov, this.hov); gl.uniform1i(this.u.K, 0); gl.uniform1i(this.u.np, this.pal ? 5 : 0); if (this.pal) gl.uniform3fv(this.u.pal, this.pal.flatMap(hex));
      gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1); gl.uniform1i(this.u.line, 0); gl.bindVertexArray(this.va); gl.drawArrays(gl.TRIANGLES, 0, this.n); gl.disable(gl.POLYGON_OFFSET_FILL); gl.uniform1i(this.u.line, 1); gl.bindVertexArray(this.vl); gl.drawArrays(gl.LINES, 0, this.nl);
      x.drawImage(this.gc, 0, 0, this.w, this.h);
    }
    this.o.draw(x, this);
  }
  // a képernyőpont alatti legközelebbi háromszög: { f, p: a pont a fájl rendszerében }
  hit(px, py) {
    if (!this.S || !this.F) return null; const M = this.view(), F = this.F, sx = (px - this.ox) / this.k, sy = (this.oy - py) / this.k; let best = null, base = 0; const A = [F.X, F.Y, F.Z], W = M.map(m => [0, 1, 2].map(j => m[0] * A[0][j] + m[1] * A[1][j] + m[2] * A[2][j])), T = M.map(m => -dot(m, F.o));
    for (const s of this.S) { if (!s.sc || s.scv !== this.viewId()) { const q = s.sc ||= new Float64Array(s.P.length * 3); s.P.forEach((p, i) => { q[3 * i] = dot(W[0], p) + T[0]; q[3 * i + 1] = dot(W[1], p) + T[1]; q[3 * i + 2] = dot(W[2], p) + T[2]; }); s.scv = this.viewId(); }
      const q = s.sc; for (const t of s.T) { const [i, j, k] = t.v, ax = q[3 * i], ay = q[3 * i + 1], bx = q[3 * j], by = q[3 * j + 1], cx = q[3 * k], cy = q[3 * k + 1], D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay); if (Math.abs(D) < 1e-12) continue; const u = ((bx - sx) * (cy - sy) - (cx - sx) * (by - sy)) / D, v = ((cx - sx) * (ay - sy) - (ax - sx) * (cy - sy)) / D, w = 1 - u - v; if (u < 0 || v < 0 || w < 0) continue; const z = u * q[3 * i + 2] + v * q[3 * j + 2] + w * q[3 * k + 2]; if (!best || z > best.z) best = { z, f: base + t.f, t, p: s.P[i].map((a, n) => a * u + s.P[j][n] * v + s.P[k][n] * w) }; } base += s.n; }
    return best;
  }
  viewId() { return [this.yaw, this.pit, ...this.F.X, ...this.F.Z, ...this.F.o].join(); }
  bind() {
    const cv = this.cv, at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * this.w / r.width, (e.clientY - r.top) * this.h / r.height]; };
    cv.style.touchAction = 'none'; cv.addEventListener('contextmenu', e => { e.preventDefault(); });
    cv.addEventListener('wheel', e => { if (!this.on()) return; e.preventDefault(); this.zoom(Math.pow(1.0015, -e.deltaY), ...at(e)); }, { passive: false });
    cv.addEventListener('pointerdown', e => { if (!this.on()) return; cv.setPointerCapture(e.pointerId); const p = at(e); this.ptr.set(e.pointerId, { s: p, p, b: e.button, m: false }); if (this.ptr.size === 2) { const [a, b] = [...this.ptr.values()]; a.m = b.m = true; this.pin = [Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]), (a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2]; } });
    cv.addEventListener('pointermove', e => {
      if (!this.on()) return; const p = at(e), q = this.ptr.get(e.pointerId); if (!q) { if (e.pointerType !== 'touch') { const h = this.hit(...p), f = h ? h.f : -1; if (this.o.over) this.o.over(h, p); if (f !== this.hov) { this.hov = f; cv.style.cursor = f >= 0 ? 'pointer' : 'grab'; this.draw(); } } return; }
      if (this.ptr.size === 2) { q.p = p; const [a, b] = [...this.ptr.values()], n = [Math.hypot(a.p[0] - b.p[0], a.p[1] - b.p[1]), (a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2]; this.ox += n[1] - this.pin[1]; this.oy += n[2] - this.pin[2]; if (this.pin[0] > 5) this.zoom(n[0] / this.pin[0], n[1], n[2]); this.pin = n; return this.draw(); }
      if (!q.m && Math.hypot(p[0] - q.s[0], p[1] - q.s[1]) < 6) return; q.m = true; const dx = p[0] - q.p[0], dy = p[1] - q.p[1]; q.p = p;
      if (q.b === 1 || e.shiftKey) { this.ox += dx; this.oy += dy; } else { const C = this.box[0].map((v, i) => (v + this.box[1][i]) / 2), a = this.at(C); this.yaw += dx * .009 * (this.o.up ? -1 : 1); this.pit = Math.max(-1.57, Math.min(1.57, this.pit + dy * .009)); const b = this.at(C); this.ox += a[0] - b[0]; this.oy += a[1] - b[1]; } this.draw();
    });
    const up = e => { const q = this.ptr.get(e.pointerId); this.ptr.delete(e.pointerId); if (!q || q.m || e.type === 'pointercancel' || !this.on()) return; if (q.b === 2) return this.o.next(); if (q.b === 0) this.o.pick(this.hit(...q.s)); };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up); cv.addEventListener('pointerleave', () => { if (this.hov >= 0) { this.hov = -1; this.draw(); } });
  }
  on() { return !!this.S && !!this.F && this.o.active(); }
  zoom(f, x, y) { const k = Math.max(.01, Math.min(2000, this.k * f)), g = k / this.k; this.ox = x - (x - this.ox) * g; this.oy = y - (y - this.oy) * g; this.k = k; this.draw(); }
  free() { this.S = null;  const e = this.gl && this.gl.getExtension('WEBGL_lose_context'); if (e) e.loseContext(); }
}
