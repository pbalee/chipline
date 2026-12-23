// PaddleOCR-alapú szövegfelismerés (PP-OCR: DB szövegdetektálás + CTC sorfelismerés), ONNX futtatókörnyezettel.
// A futtatókörnyezet (onnxruntime-web vagy -node) kívülről jön: { ort, detModel, recModel, dict }.
// A kép bemenete: { width, height, data: RGBA Uint8ClampedArray } (canvas ImageData vagy hasonló).
// Kimenet: sorok [{ text, conf (0–100), chars: [{ c, p, alts:[{c,p}] }], box }] fentről lefelé.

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

  // ---- 2. sorfelismerés egy kivágásra ----
  async recognize(img, b, maxW = 2400) {
    const H = 48;
    const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
    if (bw < 2 || bh < 2) return null;
    const w = Math.max(16, Math.min(maxW, Math.round(H * bw / bh)));
    const x = new Float32Array(3 * H * w);
    const { width: W, height: IH, data } = img;
    for (let yy = 0; yy < H; yy++) {
      const fy = b.y0 + (yy + 0.5) * bh / H - 0.5, y0 = Math.max(0, Math.min(IH - 1, Math.floor(fy))), y1 = Math.min(IH - 1, y0 + 1), ty = Math.max(0, Math.min(1, fy - y0));
      for (let xx = 0; xx < w; xx++) {
        const fx = b.x0 + (xx + 0.5) * bw / w - 0.5, x0 = Math.max(0, Math.min(W - 1, Math.floor(fx))), x1 = Math.min(W - 1, x0 + 1), tx = Math.max(0, Math.min(1, fx - x0));
        for (let c = 0; c < 3; c++) {
          const v = (data[(y0 * W + x0) * 4 + c] * (1 - tx) + data[(y0 * W + x1) * 4 + c] * tx) * (1 - ty) + (data[(y1 * W + x0) * 4 + c] * (1 - tx) + data[(y1 * W + x1) * 4 + c] * tx) * ty;
          x[c * H * w + yy * w + xx] = (v / 255 - 0.5) / 0.5;
        }
      }
    }
    const out = await this.rec.run({ [this.rec.inputNames[0]]: new this.ort.Tensor('float32', x, [1, 3, H, w]) });
    const t = out[this.rec.outputNames[0]], [, T, C] = t.dims, p = t.data;
    // CTC: lépésenként a legvalószínűbb jel; ismétlés és „üres” kiesik. Minden jelhez a 2. és 3. jelölt is megmarad.
    const chars = []; let prev = 0;
    for (let i = 0; i < T; i++) {
      let b1 = 0, v1 = -1, b2 = 0, v2 = -1, b3 = 0, v3 = -1;
      for (let c = 0; c < C; c++) {
        const v = p[i * C + c];
        if (v > v1) { b3 = b2; v3 = v2; b2 = b1; v2 = v1; b1 = c; v1 = v; } else if (v > v2) { b3 = b2; v3 = v2; b2 = c; v2 = v; } else if (v > v3) { b3 = c; v3 = v; }
      }
      if (b1 !== 0 && b1 !== prev) chars.push({ c: this.dict[b1] ?? '', p: v1, alts: [[b2, v2], [b3, v3]].filter(([k]) => k !== 0).map(([k, v]) => ({ c: this.dict[k] ?? '', p: v })) });
      else if (b1 !== 0 && b1 === prev && chars.length && v1 > chars[chars.length - 1].p) chars[chars.length - 1].p = v1;
      prev = b1;
    }
    return chars;
  }

  // ---- teljes kép ----
  async read(img, onProgress) {
    let d = await this.detect(img);
    let bs = this.boxes(d);
    const sk = PaddleOcr.skew(bs);
    let src = img;
    if (Math.abs(sk) > 0.8 && Math.abs(sk) < 30 && this.rotate) {   // ferde kép: kiegyenesítés, újra detektálás
      src = this.rotate(img, -sk);
      d = await this.detect(src); bs = this.boxes(d);
    }
    const rows = PaddleOcr.lines(bs), lines = [];
    let k = 0;
    for (const segs of rows) {
      const parts = [];
      for (const s of segs) { const ch = await this.recognize(src, s); if (ch && ch.length) parts.push(ch); }
      k++; onProgress && onProgress(k / rows.length);
      if (!parts.length) continue;
      const chars = []; parts.forEach((p, i) => { if (i) chars.push({ c: ' ', p: 1, alts: [] }); chars.push(...p); });
      const text = chars.map(c => c.c).join('').replace(/\s+/g, ' ').trim();
      if (!text) continue;
      const conf = Math.round(100 * Math.min(...chars.filter(c => c.c !== ' ').map(c => c.p).concat([1])));
      const avg = Math.round(100 * chars.reduce((s, c) => s + c.p, 0) / chars.length);
      lines.push({ text, conf: Math.round((conf + avg) / 2), chars, box: segs[0] });
    }
    return { lines, skew: sk };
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
