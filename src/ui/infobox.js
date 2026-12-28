// Az adatdoboz háttere és kerete; az XP-s témákban olyan, mint az értesítési buborék: tömör sárga, fekete keret, árnyék, csücsök a tip pont felé
export function bubble(ctx, theme, x, y, w, h, { alt, tip, line = 0, round = true } = {}) {
  const C = theme.colors, body = () => { ctx.beginPath(); if (ctx.roundRect && round) ctx.roundRect(x, y, w, h, 6); else ctx.rect(x, y, w, h); };
  ctx.lineWidth = 1; ctx.fillStyle = C.boxBg;
  if (!theme.balloon) {
    ctx.globalAlpha = .92; ctx.strokeStyle = alt ? C.measure : C.tool; body(); ctx.fill(); ctx.stroke();
    if (tip) { ctx.globalAlpha = .6; ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(x < tip[0] ? x + w : x, y + line); ctx.stroke(); }
    ctx.globalAlpha = 1; return;
  }
  const shade = f => { ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 4; ctx.shadowOffsetX = ctx.shadowOffsetY = 2; f(); ctx.restore(); };
  ctx.globalAlpha = 1; ctx.strokeStyle = alt ? C.uiAccent : '#000'; ctx.lineJoin = 'round'; shade(() => { body(); ctx.fill(); }); body(); ctx.stroke();
  const [tx, ty] = tip || [0, 0]; if (!tip || ty >= y - 3 && ty <= y + h + 3 && tx >= x - 3 && tx <= x + w + 3) return;
  // a csücsök a doboz ahhoz az oldalához tartozik, amerre a pont van
  const v = ty > y + h + 3 || ty < y - 3, e = v ? (ty > y ? y + h : y) : tx > x ? x + w : x, a = v ? Math.max(x + 8, Math.min(x + w - 22, tx - 7)) : Math.max(y + 8, Math.min(y + h - 22, ty - 7)), P = (s, t) => (v ? [s, t] : [t, s]);
  ctx.beginPath(); ctx.moveTo(...P(a, e)); ctx.lineTo(tx, ty); ctx.lineTo(...P(a + 14, e)); ctx.fill(); ctx.stroke();
  if (v) ctx.fillRect(a + .8, e - 1, 12.4, 2); else ctx.fillRect(e - 1, a + .8, 2, 12.4);   // a csücsök tövénél ne legyen vonal
}

// Rögzített adatdobozok a rajzon: a szerszám és a kijelölt mondat adatai egy állandó helyen, nem a vizsgált pont mellett.
// Egérrel vagy ujjal bárhova húzhatók, a helyüket oldalanként megjegyzi; dupla kattintásra visszakerülnek az eredetire.
export class InfoBoxes {
  constructor(view) {
    this.v = view; this.list = []; this.rects = []; this.drag = null; this.lastDown = 0;
    const cv = view.cv, at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    const hit = ([x, y]) => (view.app.mode === 'info' && !(view.app.cof && view.app.cof.picking) ? this.rects.find(q => x >= q.x && x <= q.x + q.w && y >= q.y && y <= q.y + q.h) : null);
    // elfogja az eseményt, mielőtt a rajz mozgatná vagy kijelölne
    cv.addEventListener('pointerdown', e => {
      const p = at(e), q = e.button ? null : hit(p); if (!q) return; e.stopImmediatePropagation();
      const now = performance.now(); if (now - this.lastDown < 350) { this.lastDown = 0; delete this.pos[q.key]; view.app.saveSettings(); return view.render(); } this.lastDown = now;
      const g = this.rects.filter(r => r.key === q.key)[0]; this.drag = { id: e.pointerId, key: q.key, dx: p[0] - g.x, dy: p[1] - g.y, w: g.w, h: g.h, from: p, on: false }; cv.setPointerCapture(e.pointerId);
    }, true);
    cv.addEventListener('pointermove', e => {
      const p = at(e), D = this.drag;
      if (D && D.id === e.pointerId) {
        e.stopImmediatePropagation(); if (!D.on && Math.hypot(p[0] - D.from[0], p[1] - D.from[1]) < 4) return; D.on = true; this.lastDown = 0;
        this.pos[D.key] = [Math.max(0, Math.min(1, (p[0] - D.dx) / Math.max(1, view.w - D.w))), Math.max(0, Math.min(1, (p[1] - D.dy) / Math.max(1, view.h - D.h)))]; return view.render();
      }
      const on = !e.buttons && !!hit(p); cv.classList.toggle('onbox', on); if (on) { e.stopImmediatePropagation(); if (view.cross) { view.cross.p = null; view.cross.update(); } }
    }, true);
    const up = e => { if (!this.drag || this.drag.id !== e.pointerId) return; e.stopImmediatePropagation(); const moved = this.drag.on; this.drag = null; if (moved) view.app.saveSettings(); };
    cv.addEventListener('pointerup', up, true); cv.addEventListener('pointercancel', up, true);
  }
  get pos() { return this.v.app.settings.view.boxPos ||= {}; }
  // a szerszám mellett csak akkor, ha a buborék ott van bekapcsolva
  get fixed() { const s = this.v.app.settings.view; return !(s.showLabels && !s.boxFix); }
  add(lines, key, alt) { this.list.push({ lines, key, alt }); }
  flush(C) {
    const L = this.list, v = this.v, ctx = v.ctx; this.list = []; this.rects = []; if (!L.length) return;
    const dpr = v.dpr || 1, small = v.w < 520, lh = small ? 12 : 14, px = small ? 4 : 6, o = v.boxArea(); ctx.save(); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = (small ? '10px ' : '11px ') + v.app.theme.font; ctx.lineWidth = 1; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.setLineDash([]);
    for (const key of [...new Set(L.map(q => q.key))]) {
      const bs = L.filter(q => q.key === key).sort((a, b) => (a.alt ? 1 : 0) - (b.alt ? 1 : 0)).filter((q, i, A) => A.findIndex(r => r.lines.join() === q.lines.join()) === i);
      for (const q of bs) { q.w = Math.max(...q.lines.map(l => ctx.measureText(l).width)) + px * 2; q.h = q.lines.length * lh + 8; }
      const p = this.pos[key], w0 = bs[0].w, h0 = bs[0].h, sumH = bs.reduce((s, q) => s + q.h + 6, -6), W = Math.max(...bs.map(q => q.w));
      const rightSide = p ? p[0] > 0.5 : o.right(key);
      let x = p ? p[0] * (v.w - w0) : rightSide ? v.w - w0 - 8 : 8, y = p ? p[1] * (v.h - h0) : o.y(key, h0);
      const upward = y + h0 / 2 > v.h / 2;                    // az alsó félen fölfelé, a felsőn lefelé sorakoznak
      y = upward ? Math.max(o.top + sumH - h0, Math.min(v.h - h0 - 4, y)) : Math.max(o.top, Math.min(v.h - sumH - 4, y));
      const yTop = upward ? y + h0 - sumH : y; x = Math.max(4, Math.min(v.w - W - (yTop < o.padBelow ? v.rightPad ? v.rightPad() : 46 : 4), rightSide ? x + w0 - W : x));
      let cy = y;
      bs.forEach((q, i) => {
        if (i) cy = upward ? cy - q.h - 6 : cy + bs[i - 1].h + 6;
        const bx = rightSide ? x + W - q.w : x; this.rects.push({ key, x: bx, y: cy, w: q.w, h: q.h });
        bubble(ctx, v.app.theme, bx, cy, q.w, q.h, { alt: q.alt, round: o.round });
        ctx.globalAlpha = 1; ctx.fillStyle = C.boxText; q.lines.forEach((l, k) => ctx.fillText(l, bx + px, cy + 4 + lh * (k + 0.8)));
      });
    }
    ctx.restore();
  }
}
