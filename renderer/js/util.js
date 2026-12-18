/* ============================================================
   util.js — small shared helpers (geometry, color, text, rdp)
   ============================================================ */
(function () {
  const U = {};

  U.$ = (sel, root) => (root || document).querySelector(sel);
  U.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  let _uidN = 0;
  U.uid = (prefix) => {
    _uidN += 1;
    return (prefix || 'o') + '_' + Date.now().toString(36) + '_' + _uidN.toString(36) + Math.floor(Math.random() * 1296).toString(36);
  };

  U.clamp = (v, a, b) => (v < a ? a : (v > b ? b : v));
  U.lerp = (a, b, t) => a + (b - a) * t;
  U.easeOut = (t) => 1 - Math.pow(1 - t, 3);
  U.round = (v, d) => { const m = Math.pow(10, d == null ? 2 : d); return Math.round(v * m) / m; };

  U.escapeHtml = (s) => String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  /* ---------- color ---------- */
  U.parseHex = (hex) => {
    let h = String(hex || '#000000').trim().replace('#', '');
    if (h.length === 3) { h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2]; }
    if (!/^[0-9a-fA-F]{6}$/.test(h)) { return { r: 0, g: 0, b: 0 }; }
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  };
  U.rgba = (hex, a) => {
    const c = U.parseHex(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + (a == null ? 1 : a) + ')';
  };
  U.mix = (hexA, hexB, t) => {
    const a = U.parseHex(hexA), b = U.parseHex(hexB);
    const to = (v) => ('0' + Math.round(U.lerp(v, 0, 0)).toString(16)).slice(-2);
    const r = Math.round(U.lerp(a.r, b.r, t)), g = Math.round(U.lerp(a.g, b.g, t)), bl = Math.round(U.lerp(a.b, b.b, t));
    return '#' + [r, g, bl].map((v) => ('0' + v.toString(16)).slice(-2)).join('');
  };
  U.isHex = (s) => /^#?[0-9a-fA-F]{6}$/.test(String(s || '').trim());
  U.normHex = (s) => {
    let h = String(s || '').trim();
    if (h[0] !== '#') { h = '#' + h; }
    return h.toUpperCase();
  };
  U.luminance = (hex) => {
    const c = U.parseHex(hex);
    return (0.299 * c.r + 0.587 * c.g + 0.114 * c.b) / 255;
  };

  /* ---------- geometry ---------- */
  U.rectsIntersect = (a, b) => !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
  U.pointInRect = (px, py, r, pad) => {
    const p = pad || 0;
    return px >= r.x - p && px <= r.x + r.w + p && py >= r.y - p && py <= r.y + r.h + p;
  };
  U.unionRect = (a, b) => {
    if (!a) { return b ? { x: b.x, y: b.y, w: b.w, h: b.h } : null; }
    if (!b) { return { x: a.x, y: a.y, w: a.w, h: a.h }; }
    const x1 = Math.min(a.x, b.x), y1 = Math.min(a.y, b.y);
    const x2 = Math.max(a.x + a.w, b.x + b.w), y2 = Math.max(a.y + a.h, b.y + b.h);
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  U.padRect = (r, p) => ({ x: r.x - p, y: r.y - p, w: r.w + p * 2, h: r.h + p * 2 });
  U.dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
  U.distToSegment = (px, py, ax, ay, bx, by) => {
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    let t = len2 > 0 ? ((px - ax) * dx + (py - ay) * dy) / len2 : 0;
    t = t < 0 ? 0 : (t > 1 ? 1 : t);
    return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
  };
  U.rectsOverlapArea = (a, b) => {
    const x = Math.max(a.x, b.x), y = Math.max(a.y, b.y);
    const x2 = Math.min(a.x + a.w, b.x + b.w), y2 = Math.min(a.y + a.h, b.y + b.h);
    return Math.max(0, x2 - x) * Math.max(0, y2 - y);
  };

  /* ---------- canvas helpers ---------- */
  U.roundRect = (ctx, x, y, w, h, r) => {
    let rr = r || 0;
    const m = Math.min(Math.abs(w), Math.abs(h)) / 2;
    if (rr > m) { rr = m; }
    ctx.beginPath();
    if (rr <= 0) { ctx.rect(x, y, w, h); return; }
    ctx.moveTo(x + rr, y);
    ctx.lineTo(x + w - rr, y);
    ctx.arcTo(x + w, y, x + w, y + rr, rr);
    ctx.lineTo(x + w, y + h - rr);
    ctx.arcTo(x + w, y + h, x + w - rr, y + h, rr);
    ctx.lineTo(x + rr, y + h);
    ctx.arcTo(x, y + h, x, y + h - rr, rr);
    ctx.lineTo(x, y + rr);
    ctx.arcTo(x, y, x + rr, y, rr);
    ctx.closePath();
  };

  /* ---------- text measuring / wrapping ---------- */
  const _mw = new Map();
  U.measure = (ctx, text, font) => {
    const key = font + '|' + text;
    let v = _mw.get(key);
    if (v == null) {
      ctx.save();
      ctx.font = font;
      v = ctx.measureText(text).width;
      ctx.restore();
      if (_mw.size > 4000) { _mw.clear(); }
      _mw.set(key, v);
    }
    return v;
  };
  U.fontStr = (o) => {
    const w = o.bold ? '600 ' : (o.weight || '400 ');
    const it = o.italic ? 'italic ' : '';
    const fam = o.font || "'Segoe UI', sans-serif";
    return it + w + (o.size || 32) + 'px ' + fam;
  };
  // wraps text into lines with start offsets in the original string
  U.wrapLines = (ctx, text, font, maxW) => {
    const lines = [];
    const paras = String(text == null ? '' : text).split('\n');
    let offset = 0;
    ctx.save();
    ctx.font = font;
    for (let p = 0; p < paras.length; p++) {
      const para = paras[p];
      const n = para.length;
      if (n === 0) { lines.push({ text: '', start: offset }); offset += 1; continue; }
      let start = 0;
      while (start < n) {
        let end = start;
        let lastBreak = -1;
        let width = 0;
        while (end < n) {
          const ch = para[end];
          if (ch === ' ') { lastBreak = end; }
          const w = ctx.measureText(para.slice(start, end + 1)).width;
          if (w > maxW && end > start) { break; }
          width = w;
          end++;
        }
        if (end < n && lastBreak > start) { end = lastBreak; }
        lines.push({ text: para.slice(start, end).replace(/\s+$/, ''), start: offset + start });
        start = end;
        while (start < n && para[start] === ' ') { start++; }
      }
      offset += n + 1;
    }
    ctx.restore();
    return lines;
  };
  U.truncate = (ctx, text, font, maxW) => {
    ctx.save(); ctx.font = font;
    let t = String(text || '');
    if (ctx.measureText(t).width <= maxW) { ctx.restore(); return t; }
    while (t.length > 1 && ctx.measureText(t + '…').width > maxW) { t = t.slice(0, -1); }
    ctx.restore();
    return t + '…';
  };

  /* ---------- polyline simplify (Ramer–Douglas–Peucker) ---------- */
  U.rdp = (points, eps) => {
    const n = points.length;
    if (n < 3) { return points.slice(); }
    const keep = new Uint8Array(n);
    keep[0] = 1; keep[n - 1] = 1;
    const stack = [[0, n - 1]];
    while (stack.length) {
      const seg = stack.pop();
      const s = seg[0], e = seg[1];
      const ax = points[s][0], ay = points[s][1], bx = points[e][0], by = points[e][1];
      let maxD = 0, idx = -1;
      for (let i = s + 1; i < e; i++) {
        const d = U.distToSegment(points[i][0], points[i][1], ax, ay, bx, by);
        if (d > maxD) { maxD = d; idx = i; }
      }
      if (maxD > eps && idx > 0) {
        keep[idx] = 1;
        stack.push([s, idx]);
        stack.push([idx, e]);
      }
    }
    const out = [];
    for (let i = 0; i < n; i++) { if (keep[i]) { out.push(points[i]); } }
    return out;
  };

  /* ---------- misc ---------- */
  U.debounce = (fn, ms) => {
    let t = null;
    return function () {
      const args = arguments, self = this;
      clearTimeout(t);
      t = setTimeout(() => fn.apply(self, args), ms);
    };
  };
  U.deepClone = (v) => JSON.parse(JSON.stringify(v));

  window.U = U;
})();
