// Marós darab képe WebGL2-vel: minden képpontnál a látósugár és az alakok pontos metszete (forgástest vagy téglatest mínusz szerszámnyomok).
let G = null, dead = false, losses = [], wait = 0, again = null;
export const onSolidRedraw = f => { again = f; };
function lost() { G = null; const t = performance.now(); losses = losses.filter(x => t - x < 60000); losses.push(t); wait = t + 250 * losses.length; if (losses.length > 4) dead = true; setTimeout(() => again && again(), 260 * losses.length); }
const VS = `#version 300 es
void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp int; precision highp sampler2D;
precision highp isampler2D; uniform sampler2D E, H; uniform isampler2D T, L; uniform int nE, TS; uniform vec3 O, U, W, N, colM, colR, colN; uniform vec4 V; uniform vec2 c0; uniform vec3 lo, hi; uniform bool isBox, isExt; uniform float HS; uniform int nC; uniform vec4 C[2];
#ifdef EDGE
layout(location=0) out vec4 o; layout(location=1) out uvec4 g0; layout(location=2) out uvec4 g1;   // g0, g1: felületirány és mélység az élek kereséséhez
#else
out vec4 o;
#endif
vec3 gf; float gid;   // a legutóbb árnyalt felület iránya a nézethez képest és a száma: pozitív az alapdarab sima része, negatív a szerszámnyom
vec4 e(int i, int k) { return texelFetch(E, ivec2((i * 3 + k) & 1023, (i * 3 + k) >> 10), 0); }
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
// ék és sugár: hat sík közé eső szakasz
bool wedge(vec3 x, vec3 v, vec4 t0, vec4 t1, vec4 t2, vec3 w, out float a, out float b) {
  vec3 n = cross(t1.xyz, w); float k = (t2.y - t2.x) / t1.w; a = -1e9; b = 1e9;
  float z = dot(x, t1.xyz), dz = dot(v, t1.xyz), y = dot(x, n), dy = dot(v, n), l = dot(x, w), dl = dot(v, w);
  for (int j = 0; j < 6; j++) { float g = j == 0 ? -z : j == 1 ? z - t1.w : j == 2 ? -l : j == 3 ? l - t0.w : j == 4 ? y - t2.x - k * z : -y - t2.x - k * z, h = j == 0 ? -dz : j == 1 ? dz : j == 2 ? -dl : j == 3 ? dl : j == 4 ? dy - k * dz : -dy - k * dz;
    if (abs(h) < 1e-7) { if (g > 0.0) return false; continue; } float s = -g / h; if (h > 0.0) b = min(b, s); else a = max(a, s); }
  return b > a;
}
// metszet: a sugárnak a levágott térrészbe eső szakasza; w: melyik síknál lép ki
bool clip(vec3 p, vec3 v, out float a, out float b, out int w, out int u) {
  a = -1e9; b = 1e9; w = u = 0; if (nC == 0) return false;
  for (int i = 0; i < nC; i++) { float d = dot(C[i].xyz, v), g = C[i].w - dot(C[i].xyz, p); if (abs(d) < 1e-7) { if (g >= 0.0) return false; continue; } float s = g / d; if (d > 0.0) { if (s > a) { a = s; u = i; } } else if (s < b) { b = s; w = i; } }
  return b > a;
}
// egy szerszámnyom szakasza(i) a sugáron: [a, b] és [a2, b2]; k: a felület, ahol az első végén kilép, q: ahol belép (100000 fölött a gyűrű belső fala)
bool span(int h0, vec3 p, vec3 v, out float a, out float b, out float a2, out float b2, out int k, out int q) {
  vec4 t3 = h(h0, 3), t0 = h(h0, 0), t1 = h(h0, 1), t2 = h(h0, 2); a2 = b2 = 0.0; k = q = h0;
        if (t3.w > 1.5) { if (!wedge(p - t0.xyz, v, t0, t1, t2, t3.xyz, a, b)) return false; }
        else if (t3.w > 0.5) { a = -1e9; b = 1e9; bool ok = true; for (int g = 0; g < 3; g++) { vec4 t = g == 0 ? t0 : g == 1 ? t1 : t2; float w = dot(t.xyz, v), z = dot(t.xyz, p), H1 = g == 0 ? t3.x : g == 1 ? t3.y : t3.z; if (abs(w) < 1e-7) { if (z < t.w || z > H1) ok = false; continue; } float x0 = (t.w - z) / w, x1 = (H1 - z) / w; a = max(a, min(x0, x1)); b = min(b, max(x0, x1)); } if (!ok || b <= a) return false; }
        else {
          vec3 y = p - t0.xyz - t1.xyz * (t1.w * 0.5); float g = dot(y, v); if (dot(y, y) - g * g > t3.y) return false;   // messze megy el mellette
          if (!cone(p - t0.xyz, v, t1.xyz, t1.w, t2.x, t2.y, a, b)) return false;
          float e0, e1; if (t2.z + t2.w > 1e-5 && cone(p - t0.xyz, v, t1.xyz, t1.w, t2.z, t2.w, e0, e1)) { if (e1 < b - 1e-4) { a2 = e1; b2 = b; } if (e0 > a + 1e-4) { b = e0; k += 100000; } else { a = a2; b = b2; b2 = 0.0; a2 = 0.0; q += 100000; if (b <= a) return false; } }
        }
  return true;
}
#ifdef FIELD
// magasságmező (gravírozás, domborzat): a rács fölötti anyag hiányzik
uniform sampler2D FD; uniform vec4 FR; uniform ivec2 FN;
float fz(ivec2 q) { return texelFetch(FD, clamp(q, ivec2(0), FN - 1), 0).x; }
float fh(vec2 q) { q = (q - FR.xy) / FR.z - 0.5; vec2 b = floor(q), f = q - b; ivec2 i = ivec2(b); return mix(mix(fz(i), fz(i + ivec2(1, 0)), f.x), mix(fz(i + ivec2(0, 1)), fz(i + ivec2(1, 1)), f.x), f.y); }
// ha a sugár s pontja a mező fölötti üres részben van: hol ér újra anyagot
float leave(vec3 p, vec3 v, float s, float end) {
  vec2 b0 = FR.xy, b1 = FR.xy + vec2(FN) * FR.z; vec3 q = p + v * (s + 2e-3); if (any(lessThan(q.xy, b0)) || any(greaterThan(q.xy, b1)) || q.z <= fh(q.xy)) return s;
  float t1 = end, l = length(v.xy); for (int k = 0; k < 2; k++) if (abs(v[k]) > 1e-7) t1 = min(t1, max((b0[k] - p[k]) / v[k], (b1[k] - p[k]) / v[k])); if (l < 1e-4) return v.z < 0.0 ? min(t1, (fh(q.xy) - p.z) / v.z) : t1; if (v.z < 0.0) t1 = min(t1, (FR.w - 1e-3 - p.z) / v.z);
  float a = s + 2e-3, d = max((t1 - a) / 500.0, FR.z * 0.7 / l); for (int i = 0; i < 502; i++) { float n = min(a + d, t1); vec3 w = p + v * n; if (w.z <= fh(w.xy)) { for (int j = 0; j < 8; j++) { float m = 0.5 * (a + n); vec3 u = p + v * m; if (u.z <= fh(u.xy)) n = m; else a = m; } return n; } if (n >= t1) break; a = n; } return t1;
}
#endif
// a sugáron az első pont a from után, ahol még anyag van: s, hit (melyik felület), hole (szerszámnyom); end, endHit: ahol az alapdarab véget ér
float S[24], s, end, ca, cb; int I[24], n = 0, hit = -1, endHit, cw, cv; bool hole = false, cut, full; ivec2 tl; float P0[32], P1[32]; int K[32];
bool find(float from, vec3 p, vec3 v) {
  bool found = false; s = 0.0; hit = -1; hole = false;
  for (int i = 0; i < n && !found; i++) {
    if (I[i] < 0) continue; int j = i + 1; for (; j < n; j++) if (I[j] < 0) break; if (j >= n) break; end = S[j]; endHit = -1 - I[j]; if (end - max(S[i], from) < 1e-4) continue;
    s = S[i]; hit = I[i]; hole = false; if (from > s) s = from;
    for (int pass = 0; pass < 60 && s < end - 1e-3; pass++) {
      float s0 = s; int m = 0; full = false;
      if (cut && ca < end && cb > s + 2e-3) { if (ca <= s + 2e-3) { s = cb; hit = -5; hole = true; if (s >= end - 1e-3) break; } else { P0[0] = ca; P1[0] = cb; K[0] = -5; m = 1; } }
      for (int c = 0; c < tl.y; c++) {
        int li = tl.x + c, h0 = texelFetch(L, ivec2(li & 1023, li >> 10), 0).x; float a, b, a2, b2; int k, q; if (!span(h0, p, v, a, b, a2, b2, k, q)) continue;
        for (int g = 0; g < 2; g++) {
          if (g == 1) { if (b2 <= a2) break; a = a2; b = b2; k = h0; }
          if (b <= s + 2e-3 || a >= end) continue; if (a <= s + 2e-3) { s = b; hit = k; hole = true; } else if (m < 32) { P0[m] = a; P1[m] = b; K[m] = k; m++; } else full = true;
        }
      }
      for (int r = 0; r < 34; r++) { bool go = false; for (int t = 0; t < m; t++) if (P0[t] <= s + 2e-3 && P1[t] > s + 2e-3) { s = P1[t]; hit = K[t]; hole = true; go = true; } if (!go || s >= end - 1e-3) break; }
#ifdef FIELD
      if (s < end - 1e-3) { float t = leave(p, v, s, end); if (t > s + 2.5e-3) { s = t; hit = -6; hole = true; full = true; } }
#endif
      if (!full || s == s0) break;
    }
    if (s < end - 1e-3) found = true; else i = j;
  }
  return found;
}
// a felület színe a találat helyén; al: áttetszőnél mennyit takar
vec3 shade(int hit, bool hole, vec3 X, vec3 v, int cw, out float al) {
  vec3 f; float raw = 0.0;
  if (!hole) { if (isBox) { f = hit == 0 ? vec3(-sign(v.x), 0, 0) : hit == 1 ? vec3(0, -sign(v.y), 0) : vec3(0, 0, -sign(v.z)); raw = 1.0; } else if (isExt) { raw = 1.0; if (hit >= nE) f = vec3(0, 0, hit == nE ? 1 : -1); else { vec4 g = e(hit, 0), a = e(hit, 1); vec2 d = g.zw - g.xy; f = vec3(mix(a.xy, a.zw, clamp(dot(X.xy - g.xy, d) / dot(d, d), 0.0, 1.0)), 0); } } else { vec4 g = e(hit, 0), a = e(hit, 1); vec2 r = X.xy - c0; float l = max(length(r), 1e-6), dz = g.w - g.y, dr = g.z - g.x, u = clamp(abs(dz) > abs(dr) ? (X.z - g.y) / dz : (l - g.x) / dr, 0.0, 1.0); vec2 w = mix(a.xy, a.zw, u); f = vec3(r / l * w.x, w.y); raw = e(hit, 2).x; } }
  else if (hit == -5) f = C[cw].xyz;
#ifdef FIELD
  else if (hit == -6) { float g = FR.z; f = vec3(fh(X.xy - vec2(g, 0)) - fh(X.xy + vec2(g, 0)), fh(X.xy - vec2(0, g)) - fh(X.xy + vec2(0, g)), 2.0 * g); }
#endif
  else {
    bool inner = hit >= 100000; int i = inner ? hit - 100000 : hit; vec4 t3 = h(i, 3), t0 = h(i, 0), t1 = h(i, 1), t2 = h(i, 2);
    if (t3.w > 1.5) { vec3 x = X - t0.xyz, n1 = cross(t1.xyz, t3.xyz); float k = (t2.y - t2.x) / t1.w, z = dot(x, t1.xyz), y = dot(x, n1), sd = abs(t2.x + k * z - abs(y)) / sqrt(1.0 + k * k); if (z < sd) f = t1.xyz; else if (t1.w - z < sd) f = -t1.xyz; else f = -(n1 * (y < 0.0 ? -1.0 : 1.0) - t1.xyz * k); }
    else if (t3.w > 0.5) { float b = 1e9; for (int j = 0; j < 3; j++) { vec4 t = j == 0 ? t0 : j == 1 ? t1 : t2; float H1 = j == 0 ? t3.x : j == 1 ? t3.y : t3.z, z = dot(t.xyz, X); if (abs(z - t.w) < b) { b = abs(z - t.w); f = t.xyz; } if (abs(z - H1) < b) { b = abs(z - H1); f = -t.xyz; } } }
    else { raw = t3.x; vec3 x = X - t0.xyz; float z = dot(x, t1.xyz), r0 = inner ? t2.z : t2.x, r1 = inner ? t2.w : t2.y, k = (r1 - r0) / t1.w, l = length(x - t1.xyz * z); vec3 w = (x - t1.xyz * z) / max(l, 1e-6); float ds = abs(l - (r0 + k * z)) / sqrt(1.0 + k * k); if (!inner && min(z, t1.w - z) < ds) f = z < t1.w - z ? t1.xyz : -t1.xyz; else f = (inner ? 1.0 : -1.0) * (w - t1.xyz * k); }
  }
  f = normalize(f); vec3 c = raw > 0.5 ? colR : hole && hit != -5 ? colN : colM; vec3 M = vec3(dot(f, U), dot(f, W), dot(f, N)); al = 1.0;
#ifdef XRAY
  if (M.z < 0.0) M = -M; al = hit == -5 ? 0.6 : mix(hole ? 0.38 : 0.15, 0.78, pow(1.0 - clamp(M.z, 0.0, 1.0), 2.5));
#endif
  gf = M; gid = hit == -5 ? 9000.0 + float(cw) : hit == -6 ? 7000.0 : hole ? -1.0 : isBox ? float(hit + 1) : isExt && hit >= nE ? 8000.0 + float(hit - nE) : e(hit, 2).y; if (M.z < 0.02) M = normalize(vec3(M.xy, 0.02));
  float d1 = max(0.0, dot(M, normalize(vec3(-0.35, 0.75, 0.6)))), d2 = max(0.0, dot(M, normalize(vec3(0.85, 0.05, 0.5)))), sp = pow(max(0.0, dot(M, normalize(vec3(-0.18, 0.42, 0.89)))), 38.0), rim = pow(1.0 - M.z, 3.0);
  c = c * (0.30 + 0.16 * M.y + 0.78 * d1 + 0.22 * d2) + vec3((raw > 0.5 ? 0.04 : 0.16) * sp) + c * 0.10 * rim; if (hole) c *= 0.92;
  if (hit == -5) {   // a metszett felület vonalkázva
    vec3 e1 = normalize(cross(f, abs(f.z) < 0.9 ? vec3(0, 0, 1) : vec3(1, 0, 0))), e2 = cross(f, e1); float hs = V.z * 11.0 * HS, t = dot(X, (e1 + e2) * 0.7071) / hs, d = abs(fract(t) - 0.5) * 11.0 * HS; c = colM * mix(0.62, 0.95, clamp(d - 0.5 * HS, 0.0, 1.0)) + 0.04;
  }
#ifdef PLAN
  c = vec3(1.0); if (hit == -5) { vec3 e1 = normalize(cross(f, abs(f.z) < 0.9 ? vec3(0, 0, 1) : vec3(1, 0, 0))), e2 = cross(f, e1); float t = dot(X, (e1 + e2) * 0.7071) / (V.z * 11.0 * HS), d = abs(fract(t) - 0.5) * 11.0 * HS; c = vec3(mix(0.55, 1.0, clamp(d - 0.6 * HS, 0.0, 1.0))); }   // vonalas rajz: fehér felület, a metszet vonalkázva
#endif
  return c;
}
void main() {
  vec2 q = gl_FragCoord.xy * V.zw + V.xy; vec3 p = O + U * q.x + W * q.y, v = -N;
  // a sugár a darab közepéhez legközelebbi pontjáról indul: kicsi számokkal a kártya kerekítése nem okoz szőrös peremet
  p -= v * dot(p - 0.5 * (lo + hi), v);
  // a kiinduló darab metszetei a sugár mentén
  if (isBox) {
    vec3 iv = 1.0 / mix(v, vec3(1e-9), lessThan(abs(v), vec3(1e-9))), a = (lo - p) * iv, b = (hi - p) * iv, mn = min(a, b), mx = max(a, b); float s0 = max(mn.x, max(mn.y, mn.z)), s1 = min(mx.x, min(mx.y, mx.z)); if (s1 <= s0) discard;
    S[0] = s0; I[0] = mn.x >= s0 ? 0 : mn.y >= s0 ? 1 : 2; S[1] = s1; I[1] = mx.x <= s1 ? -1 : mx.y <= s1 ? -2 : -3; n = 2;
  } else if (isExt) {   // felülnézetben rajzolt alak: függőleges falak, alul és felül lap
    for (int i = 0; i < nE && n < 21; i++) { vec4 g = e(i, 0); vec2 d = g.zw - g.xy; float D = v.x * d.y - v.y * d.x, L = dot(d, d); if (abs(D) < 1e-7) continue; float s = ((g.x - p.x) * d.y - (g.y - p.y) * d.x) / D, t = dot(p.xy + v.xy * s - g.xy, d), z = p.z + v.z * s, m = 1.5e-3 * sqrt(L); if (t < -m || t > L + m || z < lo.z - 1.5e-3 || z > hi.z + 1.5e-3) continue; S[n] = s; I[n] = D < 0.0 ? i : -1 - i; n++; }
    if (abs(v.z) > 1e-7) for (int k = 0; k < 2; k++) { float s = ((k == 0 ? hi.z : lo.z) - p.z) / v.z; vec2 q = p.xy + v.xy * s; bool c = false; for (int i = 0; i < nE; i++) { vec4 g = e(i, 0); if ((g.w > q.y) != (g.y > q.y) && q.x < (g.x - g.z) * (q.y - g.w) / (g.y - g.w) + g.z) c = !c; } if (c) { S[n] = s; I[n] = (k == 0 ? v.z < 0.0 : v.z > 0.0) ? nE + k : -1 - nE - k; n++; } }
  } else {
    // a forgástengelyhez legközelebbi pontból (de legfeljebb a darab méretéig eltolva) a diszkrimináns szorzatként írható, így érintő iránynál is pontos
    vec3 x = p - vec3(c0, 0.0); float vv = dot(v.xy, v.xy), sl = 0.5 * length(hi - lo), sa = vv > 1e-4 ? clamp(-dot(x.xy, v.xy) / vv, -sl, sl) : 0.0; vec3 xa = x + v * sa; float da = length(xa.xy), ba = abs(sa) < sl && vv > 1e-4 ? 0.0 : dot(xa.xy, v.xy);
    for (int i = 0; i < nE && n < 23; i++) {
      vec4 g = e(i, 0); float dz = g.w - g.y; vec4 m = e(i, 1);
      if (abs(dz) < 1e-5) { if (abs(v.z) < 1e-7) continue; float s = (g.y - x.z) / v.z; vec2 r = x.xy + v.xy * s; float l = length(r); if (l < min(g.x, g.z) - 1.5e-3 || l > max(g.x, g.z) + 1.5e-3) continue; S[n] = s; I[n] = (g.z > g.x ? -1.0 : 1.0) * v.z < 0.0 ? i : -1 - i; n++; continue; }
      // a kúp egyenlete dz, dr egységhosszú párral (lapos szakasznál sem nagy szám), a gyökök kivonás nélkül
      float hl = length(vec2(dz, g.z - g.x)), cz = dz / hl, cr = (g.z - g.x) / hl, R = cz * g.x + cr * (xa.z - g.y), A = cz * cz * vv - cr * cr * v.z * v.z, B = cz * cz * ba - cr * v.z * R, C = (cz * da - R) * (cz * da + R), s1, s2, tol; int c = 2;   // tol: érintő iránynál a gyök hibája megnő, a szomszédos szakaszok között ettől ne maradjon rés
      { float D = B * B - A * C; if (D < -abs(A) * da * da * 1e-6) continue; D = sqrt(max(D, 0.0)); tol = 1.5e-3 + min(0.3, 4e-7 * da * da / max(D, 1e-6)); float q = B > 0.0 ? -B - D : -B + D; if (abs(q) < 1e-12) continue; float u = C / q; if (abs(A) < 1e-8) { s1 = s2 = u; c = 1; } else if (B > 0.0) { s1 = q / A; s2 = u; } else { s1 = u; s2 = q / A; } }
      for (int j = 0; j < c && n < 23; j++) { float s = j == 0 ? s1 : s2, z = xa.z + v.z * s; if ((cz * g.x + cr * (z - g.y)) * cz < 0.0) continue; float al = (length(xa.xy + v.xy * s) - g.x) * cr + (z - g.y) * cz; if (al < -tol || al > hl + tol) continue;   // a tűrés a szakasz mentén értendő, nem magasságban
        float o1 = dz > 0.0 ? 1.0 : -1.0, up = c == 1 ? B : j == 0 ? -1.0 : 1.0; S[n] = s + sa; I[n] = up * o1 < 0.0 ? i : -1 - i; n++; }
    }
  }
  if (!isBox) {
    for (int i = 1; i < n; i++) { float s = S[i]; int t = I[i], j = i - 1; for (; j >= 0 && S[j] > s; j--) { S[j + 1] = S[j]; I[j + 1] = I[j]; } S[j + 1] = s; I[j + 1] = t; }
  }
  if (n < 2) discard;
  cut = clip(p, v, ca, cb, cw, cv);
  tl = texelFetch(T, ivec2(gl_FragCoord.xy) / TS, 0).xy;
  if (!find(-1e9, p, v)) discard;
#ifdef XRAY
  // áttetsző: a sugár minden falon átmegy, elölről hátra haladva összegez; élben állva sűrűbb, mint az üveg
  vec3 sum = vec3(0.0); float left = 1.0, a; bool free = true;
#ifdef EDGE
  g0 = g1 = uvec4(0u);
#endif
  for (int lay = 0; lay < 9 && left > 0.03; lay++) {
    vec3 c = shade(hit, hole, p + v * s, v, cw, a);
    float e1 = end; int h1 = endHit; bool hx = false; int cx = 0;
    if (cut && ca > s + 2e-3 && ca < e1) { e1 = ca; h1 = -5; hx = true; cx = cv; }
    for (int t = 0; t < tl.y; t++) { int li = tl.x + t; float a1, b, a2, b2; int k, q; if (!span(texelFetch(L, ivec2(li & 1023, li >> 10), 0).x, p, v, a1, b, a2, b2, k, q)) continue; if (a1 > s + 2e-3 && a1 < e1) { e1 = a1; h1 = q; hx = true; } if (b2 > a2 && a2 > s + 2e-3 && a2 < e1) { e1 = a2; h1 = q + 100000; hx = true; } }
#ifdef EDGE
    if (lay == 0) g0 = floatBitsToUint(vec4(gf.xy, gid, s)); if (free && hole && hit != -5) { free = false; g1 = floatBitsToUint(vec4(gf.xy, gid, s)); }
#endif
    if (e1 - s > 0.02) { sum += left * a * c; left *= 1.0 - a; c = shade(h1, hx, p + v * e1, v, cx, a); sum += left * a * c; left *= 1.0 - a;
#ifdef EDGE
      if (free && hx && h1 != -5) { free = false; g1 = floatBitsToUint(vec4(gf.xy, gid, e1)); }
#endif
    }
    if (!find(e1 + 1e-3, p, v)) break;
  }
  o = vec4(min(sum, vec3(1.0 - left)), 1.0 - left);
#else
  float a; o = vec4(min(shade(hit, hole, p + v * s, v, cw, a), vec3(1.0)), 1.0);
#ifdef EDGE
  g0 = floatBitsToUint(vec4(gf.xy, gid, s)); g1 = uvec4(0u);
#endif
#endif
}`;
// élek: ahol a szomszéd képponton a felület iránya megtörik, vagy a mélység ugrik. A második képen csak a szerszámnyomok vannak (áttetszőnél a belső furatok)
const FE = `#version 300 es
precision highp float; precision highp int; precision highp usampler2D; uniform usampler2D A, B; uniform sampler2D K; uniform int w; uniform float px; out vec4 o;
vec4 at(usampler2D t, ivec2 p) { return uintBitsToFloat(texelFetch(t, clamp(p, ivec2(0), textureSize(t, 0) - 1), 0)); }
vec3 nrm(vec4 a) { return vec3(a.xy, sqrt(max(0.0, 1.0 - dot(a.xy, a.xy)))); }
float ang(vec4 a, vec4 b) { return a.z == 0.0 || b.z == 0.0 ? 0.0 : acos(clamp(dot(nrm(a), nrm(b)), -1.0, 1.0)); }
bool edge(usampler2D t, ivec2 p) {
  vec4 c = at(t, p); if (c.z == 0.0) return false; float nz = max(nrm(c).z, 0.05);
  for (int i = 0; i < 4; i++) {
    vec2 d = i == 0 ? vec2(1, 0) : i == 1 ? vec2(-1, 0) : i == 2 ? vec2(0, 1) : vec2(0, -1); ivec2 e = ivec2(d); vec4 q = at(t, p + e * w); if (q.z == 0.0) return true;
    float sl = dot(c.xy, d) / nz, m = float(w) * px, far = q.w - c.w - sl * m; if (far > m * (6.0 + 4.0 * abs(sl))) return true;
    // törés: az alapdarabnál a sima szakaszcsoportok határa (pozitív szám); két szerszámnyomnál (negatív) az egyetlen lépésben elforduló irány
    for (int j = 0; j < w; j++) {
      vec4 a = at(t, p + e * j), b = at(t, p + e * (j + 1)); if (a.z == 0.0 || b.z == 0.0) return true; if (a.z > 0.0 && b.z > 0.0) { if (a.z != b.z) return true; continue; }
      float k = ang(a, b); if (a.z * b.z < 0.0 ? k > 0.15 : k > 0.35 && k > 2.2 * max(ang(at(t, p + e * (j - 1)), a), ang(b, at(t, p + e * (j + 2))))) return true;
    }
  }
  return false;
}
void main() { ivec2 p = ivec2(gl_FragCoord.xy); vec4 c = texelFetch(K, p, 0); float e = edge(A, p) ? 0.9 : edge(B, p) ? 0.7 : 0.0; o = vec4(c.rgb * (1.0 - e), c.a * (1.0 - e) + e); }`;
function init() {
  const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { antialias: false, alpha: true, preserveDrawingBuffer: true }); if (!gl) return null;
  const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); return x; };
  const link = fs => { const pr = gl.createProgram(); gl.attachShader(pr, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
  const u = {}; for (const k of ['E', 'H', 'T', 'L', 'TS', 'nE', 'O', 'U', 'W', 'N', 'colM', 'colR', 'colN', 'V', 'c0', 'lo', 'hi', 'isBox', 'isExt', 'nC', 'C', 'HS', 'FD', 'FR', 'FN']) u[k] = gl.getUniformLocation(pr, k); return { pr, u }; };
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return t; };
  cv.addEventListener('webglcontextlost', e => { e.preventDefault(); if (G && G.cv === cv) lost(); });
  return { cv, gl, link, sh, full: link(FS), E: tex(), H: tex(), T: tex(), L: tex(), tex, bE: null, vao: gl.createVertexArray() };
}
// egy nyom 16 száma a kártyának
function pack(p) {
  if (p.box) return [...p.n[0], p.lo[0], ...p.n[1], p.lo[1], ...p.n[2], p.lo[2], ...p.hi, 1];
  if (p.wedge) return [...p.a, p.l, ...p.d, p.h, p.r0, p.r1, 0, 0, ...p.w, 2];
  return [...p.a, 0, ...p.d, p.h, p.r0, p.r1, p.i0, p.i1, p.raw ? 1 : 0, (p.h / 2) ** 2 + Math.max(p.r0, p.r1) ** 2 + 0.01, 0, 0];
}
// a nyomokat befogó pontok és sugár
function bound(p) {
  const at = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t];
  if (p.box) return [[p.pq[0], p.pq[1], at(p.pq[0], p.d, p.h), at(p.pq[1], p.d, p.h)], p.r];
  const c = [p.a, at(p.a, p.d, p.h)]; if (p.wedge) c.push(at(c[0], p.w, p.l), at(c[1], p.w, p.l)); return [c, Math.max(p.r0, p.r1)];
}
function bins(prims, o, w, h) {
  const [R0, R1] = o.M, b = o.b, fx = w / o.w, fy = h / o.h, n = prims.length, box = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const [P, r] = prims[i].bd ||= bound(prims[i]); let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of P) { const x = (o.ox + o.k * (R0[0] * p[0] + R0[1] * p[1] + R0[2] * p[2] + b[0])) * fx, y = h - (o.oy - o.k * (R1[0] * p[0] + R1[1] * p[1] + R1[2] * p[2] + b[1])) * fy; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    const m = r * o.k * Math.max(fx, fy) + 1.5; box[i * 4] = x0 - m; box[i * 4 + 1] = x1 + m; box[i * 4 + 2] = y0 - m; box[i * 4 + 3] = y1 + m;
  }
  for (let ts = 16; ; ts *= 2) {
    const nx = Math.ceil(w / ts), ny = Math.ceil(h / ts), cnt = new Int32Array(nx * ny); let sum = 0; const lim = 3e6;
    const each = f => { for (let i = 0; i < n; i++) { const x0 = box[i * 4], x1 = box[i * 4 + 1], y0 = box[i * 4 + 2], y1 = box[i * 4 + 3]; if (x1 < 0 || y1 < 0 || x0 > w || y0 > h) continue; const a = Math.max(0, Math.floor(x0 / ts)), c = Math.min(nx - 1, Math.floor(x1 / ts)), d = Math.max(0, Math.floor(y0 / ts)), g = Math.min(ny - 1, Math.floor(y1 / ts)); if (f(i, a, c, d, g) === false) return; } };
    each((i, a, c, d, g) => { sum += (c - a + 1) * (g - d + 1); if (sum > lim && ts < 512) return false; for (let y = d; y <= g; y++) for (let x = a; x <= c; x++) cnt[y * nx + x]++; }); if (sum > lim && ts < 512) continue;
    const tiles = new Int32Array(nx * ny * 2); let at = 0; for (let i = 0; i < nx * ny; i++) { tiles[i * 2] = at; at += cnt[i]; }
    const list = new Int32Array(1024 * Math.max(1, Math.ceil(at / 1024))); each((i, a, c, d, g) => { for (let y = d; y <= g; y++) for (let x = a; x <= c; x++) { const t = (y * nx + x) * 2; list[tiles[t] + tiles[t + 1]++] = i; } });
    return { ts, nx, ny, tiles, list };
  }
}
// o: { M: 3×3 nézetmátrix sorai (jobbra, fel, a néző felé), b: eltolás, k, ox, oy, w, h, scale, colM, colR }
// a körvonal sima részei: szakaszonként egy szám, 20 foknál nagyobb törésnél új rész kezdődik
export function smooth(S) {
  const n = S.length / 9, up = Array.from({ length: n }, (_, i) => i), top = i => { while (up[i] !== i) i = up[i]; return i; }, at = new Map(), key = (r, z) => r.toFixed(4) + ' ' + z.toFixed(4); for (let i = 0; i < n; i++) at.set(key(S[i * 9], S[i * 9 + 1]), i);
  for (let i = 0; i < n; i++) { const a = i * 9, j = at.get(key(S[a + 2], S[a + 3])); if (j == null || j === i) continue; const b = j * 9, x = S[a + 2] - S[a], y = S[a + 3] - S[a + 1], u = S[b + 2] - S[b], v = S[b + 3] - S[b + 1]; if (x * u + y * v > 0.94 * Math.hypot(x, y) * Math.hypot(u, v)) up[top(i)] = top(j); }
  return up.map((_, i) => top(i) + 1);
}
// az élekhez a kép előbb textúrákba készül (szín, irány és mélység kétszer)
function edgeTarget(gl, w, h) {
  let q = G.edge; if (!q) { gl.activeTexture(gl.TEXTURE4); const pr = gl.createProgram(); gl.attachShader(pr, G.sh(gl.VERTEX_SHADER, VS)); gl.attachShader(pr, G.sh(gl.FRAGMENT_SHADER, FE)); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr)); q = G.edge = { pr, u: Object.fromEntries(['A', 'B', 'K', 'w', 'px'].map(k => [k, gl.getUniformLocation(pr, k)])), fb: gl.createFramebuffer(), t: [G.tex(), G.tex(), G.tex()], w: 0, h: 0 }; }
  gl.bindFramebuffer(gl.FRAMEBUFFER, q.fb);
  if (q.w !== w || q.h !== h) {
    q.t.forEach((t, i) => { gl.activeTexture(gl.TEXTURE4 + i); gl.bindTexture(gl.TEXTURE_2D, t); if (i) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32UI, w, h, 0, gl.RGBA_INTEGER, gl.UNSIGNED_INT, null); else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0); }); q.w = w; q.h = h;
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]); if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); G.noEdge = true; return null; }
  }
  gl.clearBufferfv(gl.COLOR, 0, [0, 0, 0, 0]); for (const i of [1, 2]) gl.clearBufferuiv(gl.COLOR, i, [0, 0, 0, 0]); return q;
}
export function solidImage(base, segs, prims, o) {
  if (dead || performance.now() < wait) return null;
  try {
    if (!G) G = init(); if (!G) { dead = true; return null; }
    const { cv, gl } = G, ed = !!o.edges && !G.noEdge, fd = prims.field || null, { pr, u } = o.xray || ed || fd ? ((G.alt ||= {})[`${!!o.xray}${ed}${!!o.plan}${!!fd}`] ||= G.link(FS.replace('es\n', `es\n${o.xray ? '#define XRAY\n' : ''}${ed ? '#define EDGE\n' : ''}${o.plan ? '#define PLAN\n' : ''}${fd ? '#define FIELD\n' : ''}`))) : G.full, w = Math.max(1, Math.round(o.w * o.scale)), h = Math.max(1, Math.round(o.h * o.scale)); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.useProgram(pr); gl.bindVertexArray(G.vao);
    const nE = segs ? segs.length / 9 : 0, nH = prims.length, put = (t, unit, d, rows) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 1024, rows, 0, gl.RGBA, gl.FLOAT, d); };
    const rows = Math.max(1, Math.ceil(nE * 3 / 1024)), e = new Float32Array(1024 * rows * 4); for (let i = 0; i < nE; i++) { const s = i * 9, q = i * 12; for (let k = 0; k < 9; k++) e[q + k] = segs[s + k]; } if (o.edges && nE) smooth(segs).forEach((v, i) => { e[i * 12 + 9] = v; });
    put(G.E, 0, e, rows);
    const hr = Math.max(1, Math.ceil(nH * 4 / 1024)), H = new Float32Array(1024 * hr * 4); for (let i = 0; i < nH; i++) H.set(prims[i].pk ||= pack(prims[i]), i * 16);
    put(G.H, 1, H, hr);
    // csempék: melyik nyom a kép melyik részére eshet
    const B = bins(prims, o, w, h), ip = (t, unit, f, it, W, Hh, d) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, f, W, Hh, 0, it, gl.INT, d); };
    ip(G.T, 2, gl.RG32I, gl.RG_INTEGER, B.nx, B.ny, B.tiles); ip(G.L, 3, gl.R32I, gl.RED_INTEGER, 1024, B.list.length / 1024, B.list);
    gl.uniform1i(u.E, 0); gl.uniform1i(u.H, 1); gl.uniform1i(u.T, 2); gl.uniform1i(u.L, 3); gl.uniform1i(u.TS, B.ts); gl.uniform1i(u.nE, nE);
    const [R0, R1, R2] = o.M, b = o.b;
    // képernyő -> munkadarab: P = Mᵀ·(nézet − b); a sugár a nézővel szemközti oldalról indul
    const P = v => [0, 1, 2].map(i => R0[i] * v[0] + R1[i] * v[1] + R2[i] * v[2]), D = o.depth, O = P([-b[0], -b[1], D - b[2]]);
    gl.uniform3f(u.O, ...O); gl.uniform3f(u.U, ...R0); gl.uniform3f(u.W, ...R1); gl.uniform3f(u.N, ...R2);
    gl.uniform4f(u.V, -o.ox / o.k, (o.oy - o.h) / o.k, o.w / w / o.k, o.h / h / o.k);
    gl.uniform1i(u.isBox, base.type === 'box' ? 1 : 0); gl.uniform1i(u.isExt, base.type === 'ext' ? 1 : 0); gl.uniform2f(u.c0, base.c[0], base.c[1]); const x = base.box; gl.uniform3f(u.lo, x[0], x[2], x[4]); gl.uniform3f(u.hi, x[1], x[3], x[5]);
    gl.uniform3f(u.colM, ...o.colM.map(v => v / 255)); gl.uniform3f(u.colR, ...o.colR.map(v => v / 255)); gl.uniform3f(u.colN, ...(o.colN || o.colM).map(v => v / 255));
    { const L = o.cut || [], F = new Float32Array(8); L.slice(0, 2).forEach(([n, c], i) => F.set([...n, c], i * 4)); gl.uniform1i(u.nC, Math.min(2, L.length)); gl.uniform4fv(u.C, F); gl.uniform1f(u.HS, o.hs || w / o.w); }
    if (fd) {   // csak akkor tölti fel újra, ha változott
      gl.activeTexture(gl.TEXTURE7); G.FD ||= G.tex(); gl.bindTexture(gl.TEXTURE_2D, G.FD); if (G.fdOf !== fd || G.fdRev !== fd.rev) { gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, fd.nx, fd.ny, 0, gl.RED, gl.FLOAT, fd.H); G.fdOf = fd; G.fdRev = fd.rev; }
      gl.uniform1i(u.FD, 7); gl.uniform4f(u.FR, fd.x0, fd.y0, fd.c, fd.lo); gl.uniform2i(u.FN, fd.nx, fd.ny);
    }
    const q = ed && edgeTarget(gl, w, h); if (ed && !q) return solidImage(base, segs, prims, o);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (q) { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.useProgram(q.pr); q.t.forEach((t, i) => { gl.activeTexture(gl.TEXTURE4 + i); gl.bindTexture(gl.TEXTURE_2D, t); }); gl.uniform1i(q.u.K, 4); gl.uniform1i(q.u.A, 5); gl.uniform1i(q.u.B, 6); gl.uniform1i(q.u.w, Math.max(1, Math.round(w / o.w * 0.8))); gl.uniform1f(q.u.px, o.w / w / o.k); gl.drawArrays(gl.TRIANGLES, 0, 3); }
    const er = gl.getError(); if (er && !gl.isContextLost()) throw new Error('GL ' + er); if (o.sync) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));   // megvárja a kártyát, hogy az idő mérhető legyen
    if (gl.isContextLost()) { if (G) lost(); return null; } return cv;
  } catch (x) { console.warn('WebGL:', x); if (o.edges && G && !G.noEdge && !G.gl.isContextLost()) { G.noEdge = true; G.gl.bindFramebuffer(G.gl.FRAMEBUFFER, null); return solidImage(base, segs, prims, o); } if (losses.length || (G && G.gl.isContextLost())) { if (G) lost(); } else dead = true; return null; }
}
export const solidLite = () => losses.length > 0;
