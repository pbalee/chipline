// PaddleOCR-alapú szövegfelismerés (PP-OCR: DB szövegdetektálás + CTC sorfelismerés), ONNX futtatókörnyezettel.
// A futtatókörnyezet (onnxruntime-web vagy -node) kívülről jön: { ort, detModel, recModel, dict }.
// A kép bemenete: { width, height, data: RGBA Uint8ClampedArray } (canvas ImageData vagy hasonló).
// Kimenet: hasábonként a sorok [{ text, alt (eltérő olvasat), conf (0–100), box }] fentről lefelé.

const MEAN = [0.485, 0.456, 0.406], STD = [0.229, 0.224, 0.225];

export class PaddleOcr {
  constructor({ ort, det, rec, dict }) { this.ort = ort; this.det = det; this.rec = rec; this.dict = dict; }
  static async create({ ort, detModel, recModel, dict, opts = {} }) {
    const so = { executionProviders: ['wasm'], graphOptimizationLevel: 'all', ...opts };
    const det = await ort.InferenceSession.create(detModel, so);
    const rec = await ort.InferenceSession.create(recModel, so);
    const chars = (typeof dict === 'string' ? dict.split(/\r?\n/) : dict).filter((c, i, a) => c !== '' || i < a.length - 1);
    return new PaddleOcr({ ort, det, rec, dict: ['', ...chars, ' '] });   // 0 = CTC üres, a végén szóköz
  }

  // ---- 1. detektálás: valószínűségi térkép ----
  async detect(img, maxSide = 1280) {
    const { width: W, height: H } = img;
    const k = Math.min(1, maxSide / Math.max(W, H));
    const w = Math.max(32, Math.round(W * k / 32) * 32), h = Math.max(32, Math.round(H * k / 32) * 32);
    const sx = W / w, sy = H / h;
    const x = new Float32Array(3 * w * h);
    for (let yy = 0; yy < h; yy++) {
      const syy = Math.min(H - 1, Math.floor((yy + 0.5) * sy));
      for (let xx = 0; xx < w; xx++) {
        const sxx = Math.min(W - 1, Math.floor((xx + 0.5) * sx)), o = (syy * W + sxx) * 4, p = yy * w + xx;
        for (let c = 0; c < 3; c++) x[c * w * h + p] = (img.data[o + c] / 255 - MEAN[c]) / STD[c];
      }
    }
    const out = await this.det.run({ [this.det.inputNames[0]]: new this.ort.Tensor('float32', x, [1, 3, h, w]) });
    const prob = out[this.det.outputNames[0]].data;
    return { prob, w, h, sx, sy };
  }

  // összefüggő területek a küszöb felett -> dobozok (eredeti képkoordinátákban), dőlésszöggel
  boxes({ prob, w, h, sx, sy }, thr = 0.3, boxThr = 0.5) {
    const lab = new Int32Array(w * h), out = [];
    let id = 0; const stack = [];
    for (let i = 0; i < w * h; i++) {
      if (lab[i] || prob[i] < thr) continue;
      id++; lab[i] = id; stack.push(i);
      let n = 0, sum = 0, x0 = w, x1 = 0, y0 = h, y1 = 0, mx = 0, my = 0, mxx = 0, myy = 0, mxy = 0;
      while (stack.length) {
        const p = stack.pop(), px = p % w, py = (p - px) / w;
        n++; sum += prob[p]; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py;
        mx += px; my += py; mxx += px * px; myy += py * py; mxy += px * py;
        for (const q of [p - 1, p + 1, p - w, p + w]) {
          if (q < 0 || q >= w * h || lab[q] || prob[q] < thr) continue;
          if ((q === p - 1 && px === 0) || (q === p + 1 && px === w - 1)) continue;
          lab[q] = id; stack.push(q);
        }
      }
      if (n < 6 || sum / n < boxThr) continue;
      mx /= n; my /= n;
      const cxx = mxx / n - mx * mx, cyy = myy / n - my * my, cxy = mxy / n - mx * my;
      const ang = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      // DB „unclip”: a magterület kitágítása (terület·1.5 / kerület)
      const bw = x1 - x0 + 1, bh = y1 - y0 + 1, d = (bw * bh * 1.6) / (2 * (bw + bh));
      out.push({ x0: Math.max(0, (x0 - d) * sx), y0: Math.max(0, (y0 - d) * sy), x1: Math.min(w * sx, (x1 + 1 + d) * sx), y1: Math.min(h * sy, (y1 + 1 + d) * sy), n, ang, wgt: bw });
    }
    return out;
  }

  // a dőlés becslése a hosszú dobozokból (fokban)
  static skew(bs) {
    const long = bs.filter(b => (b.x1 - b.x0) > 3 * (b.y1 - b.y0));
    if (long.length < 3) return 0;
    const a = long.map(b => b.ang * 180 / Math.PI).sort((p, q) => p - q);
    return a[a.length >> 1];
  }

  // dobozok sorokba rendezése (függőleges átfedés alapján)
  static lines(bs) {
    const s = bs.slice().sort((a, b) => (a.y0 + a.y1) - (b.y0 + b.y1));
    const rows = [];
    for (const b of s) {
      const cy = (b.y0 + b.y1) / 2, hh = b.y1 - b.y0;
      const r = rows.find(r => Math.abs(r.cy - cy) < 0.5 * Math.min(hh, r.h));
      if (r) { r.bs.push(b); r.cy = (r.cy * (r.bs.length - 1) + cy) / r.bs.length; r.h = Math.max(r.h, hh); }
      else rows.push({ cy, h: hh, bs: [b] });
    }
    rows.sort((a, b) => a.cy - b.cy);
    return rows.map(r => {
      r.bs.sort((a, b) => a.x0 - b.x0);
      // a sorban egymás mellett álló dobozok: ha nagy a hézag, külön darab (külön felismerés), egyébként egybe
      const segs = []; let cur = null;
      for (const b of r.bs) {
        if (cur && b.x0 - cur.x1 < 2.5 * r.h) { cur.x1 = Math.max(cur.x1, b.x1); cur.y0 = Math.min(cur.y0, b.y0); cur.y1 = Math.max(cur.y1, b.y1); }
        else { cur = { ...b }; segs.push(cur); }
      }
      return segs;
    });
  }

  // ---- hasábok: ahol sok sor ugyanott kezdődik, és alig nyúlik át rajta más, ott új hasáb van ----
  // vissza: a hasábok bal szélei (az első mindig 0); max: legfeljebb ennyi
  static columns(bs, W, max = 4) {
    const B = bs.filter(b => b.x1 - b.x0 > 1.5 * (b.y1 - b.y0)), tol = W * .012, out = [0]; if (B.length < 10) return out;
    const H = Math.max(...B.map(b => b.y1)) - Math.min(...B.map(b => b.y0)), C = [];
    for (const s of B) {
      const G = B.filter(b => Math.abs(b.x0 - s.x0) < tol), ys = G.map(b => (b.y0 + b.y1) / 2).sort((p, q) => p - q), rows = ys.filter((y, i) => !i || y - ys[i - 1] > 6).length; if (rows < 5 || ys[ys.length - 1] - ys[0] < H * .25) continue;
      const x = G.reduce((t, b) => Math.min(t, b.x0), Infinity), cross = B.filter(b => b.x0 < x - tol && b.x1 > x + tol * 1.5 && b.y1 > ys[0] && b.y0 < ys[ys.length - 1]).length, left = B.filter(b => b.x1 < x + tol * 1.5 && b.y1 > ys[0] && b.y0 < ys[ys.length - 1]).length;
      if (cross <= rows * .1 && left >= 5) C.push({ x, rows });
    }
    for (const c of C.sort((p, q) => q.rows - p.rows)) if (out.length < max && out.every(x => Math.abs(x - c.x) > W * .12)) out.push(c.x - 2);
    return out.sort((p, q) => p - q);
  }

  // ---- 2. sorfelismerés egy kivágásra; soft: simítás a sormagassághoz képest (a képernyő csíkozása, a zaj ellen) ----
  async recognize(img, box, soft = 0, maxW = 2400) {
    const H = 48, { width: W, height: IH, data } = img, ph = (box.y1 - box.y0) * .04, pw = (box.y1 - box.y0) * .2;
    const X0 = Math.max(0, Math.floor(box.x0 - pw)), X1 = Math.min(W, Math.ceil(box.x1 + pw)), Y0 = Math.max(0, Math.floor(box.y0 - ph)), Y1 = Math.min(IH, Math.ceil(box.y1 + ph)), cw = X1 - X0, chh = Y1 - Y0; if (cw < 2 || chh < 2) return null;
    let P = new Float32Array(cw * chh * 3); for (let y = 0; y < chh; y++) for (let x = 0; x < cw; x++) for (let c = 0; c < 3; c++) P[(y * cw + x) * 3 + c] = data[((y + Y0) * W + x + X0) * 4 + c];
    const sg = soft * chh; if (sg > .3) {
      const r = Math.ceil(sg * 3), K = []; let t = 0; for (let i = -r; i <= r; i++) { const v = Math.exp(-i * i / (2 * sg * sg)); K.push(v); t += v; }
      const pass = (S, n, m, dn, dm) => { const O = new Float32Array(S.length); for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { let v = 0; for (let k = -r; k <= r; k++) v += K[k + r] * S[(Math.max(0, Math.min(n - 1, i + k)) * dn + j * dm) * 3 + c]; O[(i * dn + j * dm) * 3 + c] = v / t; } return O; };
      P = pass(pass(P, cw, chh, 1, cw), chh, cw, cw, 1);
    }
    const w = Math.max(16, Math.min(maxW, Math.round(H * cw / chh))), x = new Float32Array(3 * H * w), at = (y, q, c) => P[(y * cw + q) * 3 + c];
    for (let yy = 0; yy < H; yy++) {
      const fy = (yy + 0.5) * chh / H - 0.5, y0 = Math.max(0, Math.min(chh - 1, Math.floor(fy))), y1 = Math.min(chh - 1, y0 + 1), ty = Math.max(0, Math.min(1, fy - y0));
      for (let xx = 0; xx < w; xx++) {
        const fx = (xx + 0.5) * cw / w - 0.5, x0 = Math.max(0, Math.min(cw - 1, Math.floor(fx))), x1 = Math.min(cw - 1, x0 + 1), tx = Math.max(0, Math.min(1, fx - x0));
        for (let c = 0; c < 3; c++) { const v = (at(y0, x0, 2 - c) * (1 - tx) + at(y0, x1, 2 - c) * tx) * (1 - ty) + (at(y1, x0, 2 - c) * (1 - tx) + at(y1, x1, 2 - c) * tx) * ty; x[c * H * w + yy * w + xx] = (v / 255 - 0.5) / 0.5; }   // BGR sorrend: így tanították a hálót
      }
    }
    const out = await this.rec.run({ [this.rec.inputNames[0]]: new this.ort.Tensor('float32', x, [1, 3, H, w]) });
    const t = out[this.rec.outputNames[0]], [, T, C] = t.dims, p = t.data;
    // CTC: lépésenként a legvalószínűbb jel; ismétlés és „üres” kiesik. i: a jel helye, ebből látszik a kihagyott szóköz
    const chars = []; let prev = 0;
    for (let i = 0; i < T; i++) {
      let b1 = 0, v1 = -1; for (let c = 0; c < C; c++) if (p[i * C + c] > v1) { b1 = c; v1 = p[i * C + c]; }
      if (b1 !== 0 && b1 !== prev) chars.push({ c: this.dict[b1] ?? '', p: v1, i }); else if (b1 !== 0 && chars.length && v1 > chars[chars.length - 1].p) chars[chars.length - 1].p = v1;
      prev = b1;
    }
    const d = chars.slice(1).map((c, i) => c.i - chars[i].i).sort((a, b) => a - b), pitch = d[d.length >> 1] || 0;
    if (chars.length > 7) for (let i = chars.length - 1; i > 0; i--) if (chars[i].c !== ' ' && chars[i - 1].c !== ' ' && chars[i].i - chars[i - 1].i > pitch * 1.9 + 1) chars.splice(i, 0, { c: ' ', p: 1, i: chars[i].i - 1 });
    return chars;
  }

  // egy sordarab háromféle simítással olvasva: a többség (holtversenynél a biztosabb) nyer; alt: az eltérő olvasat
  async vote(img, box) {
    const R = [], key = t => t.replace(/[\s;:]/g, '').toUpperCase().replace(/O/g, '0').replace(/×/g, 'X'), one = n => ({ t: R[0].t, p: R[0].p, min: R[0].min, n, alt: null });
    for (const s of [.033, .02, .046]) { const ch = await this.recognize(img, box, s); if (ch && ch.length) R.push({ t: ch.map(c => c.c).join(''), p: ch.reduce((a, c) => a + c.p, 0) / ch.length, min: Math.min(...ch.filter(c => c.c !== ' ').map(c => c.p), 1) });
      if (R.length === 1 && s === .033 && R[0].min > .93) return one(3); if (R.length === 2 && s === .02 && key(R[0].t) === key(R[1].t)) return one(3); }   // ha biztos vagy egyezik, nem kell több olvasás
    if (!R.length) return null;
    for (const r of R) r.n = R.filter(q => key(q.t) === key(r.t)).length; const best = R.reduce((a, b) => (b.n > a.n || (b.n === a.n && b.p > a.p + .002) ? b : a)), alt = R.find(q => key(q.t) !== key(best.t)); return { t: best.t, p: best.p, min: best.min, n: best.n, alt: alt ? alt.t : null };
  }

  // ---- teljes kép; cols: 0 = a hasábok számának felismerése, 1, 2 … = legfeljebb ennyi ----
  async read(img, onProgress, cols = 0) {
    let d = await this.detect(img);
    let bs = this.boxes(d);
    const sk = PaddleOcr.skew(bs);
    let src = img;
    if (Math.abs(sk) > 0.8 && Math.abs(sk) < 30 && this.rotate) {   // ferde kép: kiegyenesítés, újra detektálás
      src = this.rotate(img, -sk);
      d = await this.detect(src); bs = this.boxes(d);
    }
    const E = PaddleOcr.columns(bs, src.width, cols || 4), parts = E.map((x, i) => bs.filter(b => { const m = Math.min(b.x0 + src.width * .012, (b.x0 + b.x1) / 2); return m >= x && (i === E.length - 1 || m < E[i + 1]); })).map(b => PaddleOcr.lines(b)), all = parts.reduce((s, p) => s + p.length, 0), out = []; let k = 0;
    for (const rows of parts) {
      const col = [];
      for (const segs of rows) {
        const R = []; for (const s of segs) { const v = await this.vote(src, s); if (v) R.push(v); } k++; onProgress && onProgress(k / all); if (!R.length) continue;
        const text = R.map(r => r.t).join(' ').replace(/\s+/g, ' ').trim(); if (!text) continue; const sure = Math.min(...R.map(r => r.n)) === 3;
        col.push({ text, alt: R.some(r => r.alt) ? R.map(r => r.alt || r.t).join(' ').replace(/\s+/g, ' ').trim() : null, conf: Math.round(100 * Math.min(...R.map(r => r.p)) - (sure ? 0 : 30) - (Math.min(...R.map(r => r.min)) < .5 ? 15 : 0)), box: { x0: segs[0].x0, y0: Math.min(...segs.map(s => s.y0)), x1: segs[segs.length - 1].x1, y1: Math.max(...segs.map(s => s.y1)) } });
      }
      out.push(col);
    }
    return { cols: out, height: src.height, skew: sk };
  }
}

// kép elforgatása (RGBA) a középpont körül, fokban; a sarkok fehérek
export function rotateRGBA(img, deg) {
  const a = deg * Math.PI / 180, co = Math.cos(a), si = Math.sin(a);
  const { width: W, height: H, data } = img;
  const nw = Math.ceil(Math.abs(W * co) + Math.abs(H * si)), nh = Math.ceil(Math.abs(W * si) + Math.abs(H * co));
  const out = new Uint8ClampedArray(nw * nh * 4).fill(255);
  const cx = W / 2, cy = H / 2, ncx = nw / 2, ncy = nh / 2;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    const dx = x - ncx, dy = y - ncy;
    const sx = Math.round(co * dx + si * dy + cx), sy = Math.round(-si * dx + co * dy + cy);
    if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue;
    const o = (y * nw + x) * 4, s = (sy * W + sx) * 4;
    out[o] = data[s]; out[o + 1] = data[s + 1]; out[o + 2] = data[s + 2]; out[o + 3] = 255;
  }
  return { width: nw, height: nh, data: out };
}
