/* ============================================================
   render.js — camera, infinite grid, virtualized canvas renderer,
   search highlight layer, minimap, hit-testing
   ============================================================ */
(function () {
  const Render = {};
  let canvas = null, ctx = null;
  let dirty = false, rafId = 0;
  let dpr = 1, cssW = 0, cssH = 0;
  const FUI = "'Segoe UI', sans-serif";
  const images = new Map();
  let mapCanvas = null, mapCtx = null, mapDpr = 1;
  // Hard world limits: the camera can never fly off into empty infinity and
  // the zoom range stays inside what the renderer can draw cleanly.
  const ZOOM_MIN = 0.05, ZOOM_MAX = 16;
  const PAN_LIMIT = 24000;      // world units from origin the view centre may reach
  const WORLD_LIMIT = 32000;    // world units an object may sit from origin
  Render.ZOOM_MIN = ZOOM_MIN;
  Render.ZOOM_MAX = ZOOM_MAX;
  Render.PAN_LIMIT = PAN_LIMIT;
  Render.WORLD_LIMIT = WORLD_LIMIT;

  Render.FONT_UI = FUI;

  Render.clampCam = function (cam) {
    if (!cam) { return cam; }
    cam.zoom = isFinite(cam.zoom) && cam.zoom > 0 ? U.clamp(cam.zoom, ZOOM_MIN, ZOOM_MAX) : 1;
    cam.x = isFinite(cam.x) ? U.clamp(cam.x, -PAN_LIMIT, PAN_LIMIT) : 0;
    cam.y = isFinite(cam.y) ? U.clamp(cam.y, -PAN_LIMIT, PAN_LIMIT) : 0;
    return cam;
  };
  Render.clampWorld = function (x, y) {
    return {
      x: isFinite(x) ? U.clamp(x, -WORLD_LIMIT, WORLD_LIMIT) : 0,
      y: isFinite(y) ? U.clamp(y, -WORLD_LIMIT, WORLD_LIMIT) : 0
    };
  };

  /* ---------------- init ---------------- */
  Render.init = function () {
    canvas = U.$('#board');
    ctx = canvas.getContext('2d', { alpha: false });
    mapCanvas = U.$('#minimapCanvas');
    mapCtx = mapCanvas.getContext('2d');
    Render.resize(true);
    window.addEventListener('resize', () => { Render.resize(false); Render.request(); });
  };

  Render.resize = function (first) {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    cssW = window.innerWidth; cssH = window.innerHeight;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    canvas.style.width = cssW + 'px';
    canvas.style.height = cssH + 'px';
    // minimap backing store
    mapDpr = dpr;
    mapCanvas.width = Math.round(248 * mapDpr);
    mapCanvas.height = Math.round(152 * mapDpr);
    if (first) { /* nothing */ }
  };

  Render.vw = () => cssW || window.innerWidth;
  Render.vh = () => cssH || window.innerHeight;

  /* ---------------- camera ---------------- */
  Render.toWorld = function (sx, sy) {
    const cam = Store.doc.camera;
    return { x: (sx - cssW / 2) / cam.zoom + cam.x, y: (sy - cssH / 2) / cam.zoom + cam.y };
  };
  Render.toScreen = function (wx, wy) {
    const cam = Store.doc.camera;
    return { x: (wx - cam.x) * cam.zoom + cssW / 2, y: (wy - cam.y) * cam.zoom + cssH / 2 };
  };
  Render.viewRect = function (padPx) {
    const cam = Store.doc.camera;
    const p = (padPx || 0) / cam.zoom;
    const hw = cssW / 2 / cam.zoom, hh = cssH / 2 / cam.zoom;
    return { x: cam.x - hw - p, y: cam.y - hh - p, w: hw * 2 + p * 2, h: hh * 2 + p * 2 };
  };
  Render.setZoomAt = function (sx, sy, newZoom) {
    const cam = Store.doc.camera;
    const z = U.clamp(isFinite(newZoom) ? newZoom : 1, ZOOM_MIN, ZOOM_MAX);
    const w = Render.toWorld(sx, sy);
    cam.zoom = z;
    cam.x = w.x - (sx - cssW / 2) / z;
    cam.y = w.y - (sy - cssH / 2) / z;
    Render.clampCam(cam);
    Render.stopAnim();
    Store.scheduleSave();
    Render.request();
    if (App.updateStatus) { App.updateStatus(); }
  };
  Render.zoomBy = function (factor, sx, sy) {
    const cam = Store.doc.camera;
    Render.setZoomAt(sx == null ? cssW / 2 : sx, sy == null ? cssH / 2 : sy, cam.zoom * factor);
  };
  Render.stopAnim = function () {
    if (Render._anim) { cancelAnimationFrame(Render._anim); Render._anim = null; }
  };
  Render.animateCam = function (target, ms, done) {
    Render.stopAnim();
    const cam = Store.doc.camera;
    Render.clampCam(cam);
    Render.clampCam(target);
    const from = { x: cam.x, y: cam.y, zoom: cam.zoom };
    const dur = ms == null ? 280 : ms;
    const t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / dur);
      const k = U.easeOut(t);
      cam.x = U.clamp(U.lerp(from.x, target.x, k), -PAN_LIMIT, PAN_LIMIT);
      cam.y = U.clamp(U.lerp(from.y, target.y, k), -PAN_LIMIT, PAN_LIMIT);
      cam.zoom = U.clamp(Math.exp(U.lerp(Math.log(from.zoom), Math.log(target.zoom), k)), ZOOM_MIN, ZOOM_MAX);
      Render.request();
      if (App.updateStatus) { App.updateStatus(); }
      if (t < 1) { Render._anim = requestAnimationFrame(step); }
      else { Render._anim = null; Store.scheduleSave(); if (done) { done(); } }
    };
    Render._anim = requestAnimationFrame(step);
  };
  Render.centerOn = function (bbox, zoom, animate, ms) {
    if (!bbox) { return; }
    const cam = Store.doc.camera;
    const z = zoom == null ? cam.zoom : zoom;
    // account for the floating top bar so the target sits visually centred in the free area
    const target = { x: bbox.x + bbox.w / 2, y: bbox.y + bbox.h / 2 - 18 / z, zoom: z };
    Render.clampCam(target);
    if (animate) { Render.animateCam(target, ms || 300); }
    else {
      cam.x = target.x; cam.y = target.y; cam.zoom = target.zoom; Render.clampCam(cam);
      Render.request(); Store.scheduleSave(); if (App.updateStatus) { App.updateStatus(); }
    }
  };
  Render.contentBounds = function (visibleOnly) {
    let r = null;
    for (const id in Store.doc.objects) {
      const o = Store.doc.objects[id];
      if (o.type === 'connector') { continue; }
      if (visibleOnly && !Store.layerVisible(o.layerId)) { continue; }
      const b = Store.bbox(o);
      if (b) { r = U.unionRect(r, b); }
    }
    return r;
  };
  Render.zoomToFit = function (animate) {
    const b = Render.contentBounds(true) || Render.viewRect(0);
    const pad = 120;
    const zx = (cssW - pad * 2) / Math.max(50, b.w);
    const zy = (cssH - pad * 2 - 60) / Math.max(50, b.h);
    const z = U.clamp(Math.min(zx, zy), ZOOM_MIN, 2);
    const cam = Store.doc.camera;
    const target = { x: b.x + b.w / 2, y: b.y + b.h / 2, zoom: z };
    Render.clampCam(target);
    if (animate) { Render.animateCam(target, 320); }
    else {
      cam.x = target.x; cam.y = target.y; cam.zoom = target.zoom; Render.clampCam(cam);
      Render.stopAnim(); Render.request(); Store.scheduleSave(); if (App.updateStatus) { App.updateStatus(); }
    }
  };

  Render.request = function () {
    if (dirty) { return; }
    dirty = true;
    rafId = requestAnimationFrame(() => { dirty = false; Render.draw(); });
  };

  /* ---------------- images ---------------- */
  function getImage(o) {
    let e = images.get(o.id);
    if (!e || e.src !== o.src) {
      const img = new Image();
      e = { src: o.src, img: img, ok: false };
      img.onload = () => { e.ok = true; Render.request(); };
      img.src = o.src;
      images.set(o.id, e);
    }
    return e.ok ? e.img : null;
  }
  Render.imageCacheSize = function () { return images.size; };
  Render.pruneImages = function () {
    // keep decoded bitmaps only for images that still exist with the same src
    for (const id of Array.from(images.keys())) {
      const o = Store.doc.objects[id];
      const e = images.get(id);
      if (!o || o.type !== 'image' || !e || e.src !== o.src) { images.delete(id); }
    }
    while (images.size > 32) { images.delete(images.keys().next().value); }
  };

  /* ---------------- text helpers ---------------- */
  function drawHLText(c, text, q, x, y, font, color, hlStyle, dy, h, pad) {
    c.font = font; c.textBaseline = 'top'; c.textAlign = 'left';
    const s = String(text == null ? '' : text);
    const idx = q ? s.toLowerCase().indexOf(q.toLowerCase()) : -1;
    if (idx < 0) { c.fillStyle = color; c.fillText(s, x, y); return; }
    const pre = s.slice(0, idx), m = s.slice(idx, idx + q.length), post = s.slice(idx + q.length);
    const wp = c.measureText(pre).width, wm = c.measureText(m).width;
    c.fillStyle = hlStyle.hlBg;
    U.roundRect(c, x + wp - pad, y + dy, wm + pad * 2, h, 4); c.fill();
    c.fillStyle = color;
    if (pre) { c.fillText(pre, x, y); }
    c.fillStyle = hlStyle.hlText; c.fillText(m, x + wp, y);
    c.fillStyle = color;
    if (post) { c.fillText(post, x + wp + wm, y); }
  }
  function drawWrappedHL(c, text, q, font, color, hlStyle, x, blockTop, blockH, maxW, lineH, dy, h, pad, forceFirst) {
    c.font = font; c.textBaseline = 'top'; c.textAlign = 'left';
    const s = String(text == null ? '' : text);
    const lines = U.wrapLines(c, s, font, maxW);
    const total = lines.length * lineH - (lineH - (h + 4));
    let y = blockTop + Math.max(0, (blockH - (lines.length * lineH - 6)) / 2);
    const ql = q ? q.toLowerCase() : '';
    let mi = ql ? s.toLowerCase().indexOf(ql) : -1;
    let mlen = q.length;
    if (mi < 0 && forceFirst && ql && lines.length && lines[0].text) {
      // showcase demo notes: let a short keyword stand in for the visible prefix
      mi = lines[0].start;
      mlen = Math.min(q.length, lines[0].text.length);
    }
    for (let i = 0; i < lines.length; i++) {
      const ln = lines[i];
      const ls = ln.start, le = ls + ln.text.length;
      if (mi >= 0 && mi < le && mi + mlen > ls) {
        const a = Math.max(mi, ls) - ls, b = Math.min(mi + mlen, le) - ls;
        const pre = ln.text.slice(0, a), m = ln.text.slice(a, b), post = ln.text.slice(b);
        const wp = c.measureText(pre).width, wm = c.measureText(m).width;
        c.fillStyle = hlStyle.hlBg;
        U.roundRect(c, x + wp - pad, y + dy, wm + pad * 2, h, 4); c.fill();
        c.fillStyle = color; if (pre) { c.fillText(pre, x, y); }
        c.fillStyle = hlStyle.hlText; c.fillText(m, x + wp, y);
        c.fillStyle = color; if (post) { c.fillText(post, x + wp + wm, y); }
      } else {
        c.fillStyle = color; c.fillText(ln.text, x, y);
      }
      y += lineH;
      void total;
    }
  }

  /* ---------------- object painters (world space) ---------------- */
  function paintCard(c, o, T, hq) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    if (T.shadow) {
      c.save();
      c.shadowColor = 'rgba(48,42,28,0.13)'; c.shadowBlur = 26; c.shadowOffsetY = 9;
      c.fillStyle = T.surface; U.roundRect(c, x, y, w, h, 14); c.fill();
      c.restore();
    }
    c.fillStyle = T.surface; U.roundRect(c, x, y, w, h, 14); c.fill();
    c.strokeStyle = T.border; c.lineWidth = 1; U.roundRect(c, x + 0.5, y + 0.5, w - 1, h - 1, 13.5); c.stroke();
    const hl = hq ? { hlBg: T.hlBg, hlText: T.hlText } : null;
    const fT = '600 21.3px ' + FUI, fS = '400 16px ' + FUI;
    const ed = (App.editing && App.editing.id === o.id) ? App.editing.field : null;
    if (hq) {
      if (ed !== 'title') { drawHLText(c, o.title || '', hq.q, x + 22, y + 18, fT, T.text, hl, 1, 25, 4); }
      if (ed !== 'sub') { drawHLText(c, o.sub || '', hq.q, x + 22, y + 47, fS, T.text2, hl, 0, 19, 3); }
    } else {
      c.textBaseline = 'top'; c.textAlign = 'left';
      if (ed !== 'title') { c.font = fT; c.fillStyle = T.text; c.fillText(o.title || '', x + 22, y + 18); }
      if (ed !== 'sub') { c.font = fS; c.fillStyle = T.text2; c.fillText(o.sub || '', x + 22, y + 47); }
    }
  }

  function paintSticky(c, o, T, hq) {
    const x = o.x, y = o.y, w = o.w, h = o.h;
    if (T.shadow) {
      c.save();
      c.shadowColor = 'rgba(48,42,28,0.16)'; c.shadowBlur = 18; c.shadowOffsetY = 7;
      c.fillStyle = o.fill || '#F0A6BC'; U.roundRect(c, x, y, w, h, 6); c.fill();
      c.restore();
    }
    c.fillStyle = o.fill || '#F0A6BC'; U.roundRect(c, x, y, w, h, 6); c.fill();
    const fs = Math.max(13, Math.min(19, w * 0.1));
    const font = '600 ' + U.round(fs, 1) + 'px ' + FUI;
    const lineH = Math.round(fs * 1.44);
    if (App.editing && App.editing.id === o.id && App.editing.field === 'text') { return; }
    if (hq) {
      let forceFirst = false;
      const ql = String(hq.q || '').toLowerCase();
      if (ql && o.demoMatch) {
        const txt = String(o.text || '').toLowerCase();
        if (txt.indexOf(ql) < 0 && String(o.demoMatch).toLowerCase().indexOf(ql) >= 0) { forceFirst = true; }
      }
      drawWrappedHL(c, o.text || '', hq.q, font, o.ink || '#8A3355', Theme.stickyHL, x + 16, y, h, w - 32, lineH, 2, Math.round(fs * 1.15), 3, forceFirst);
    } else {
      c.font = font; c.textBaseline = 'top'; c.textAlign = 'left';
      const lines = U.wrapLines(c, o.text || '', font, w - 32);
      let yy = y + (h - (lines.length * lineH - 6)) / 2;
      c.fillStyle = o.ink || '#8A3355';
      for (let i = 0; i < lines.length; i++) { c.fillText(lines[i].text, x + 16, yy); yy += lineH; }
    }
  }

  function paintTextObj(c, o, T, hq) {
    if (App.editing && App.editing.id === o.id) { return; }
    const font = U.fontStr(o);
    const color = Store.resolveColor(o.color || 'pal:0');
    const size = o.size || 32;
    const lineH = Math.round(size * 1.33);
    const hl = hq ? { hlBg: T.hlBg, hlText: T.hlText } : null;
    c.font = font; c.textBaseline = 'top'; c.textAlign = 'left';
    c.globalAlpha = (o.opacity == null ? 100 : o.opacity) / 100;
    const ul = (x, y, w) => {
      if (!o.underline) { return; }
      const c2 = c.fillStyle; c.fillStyle = color;
      c.fillRect(x, y + size * 1.13, w, Math.max(1.2, size * 0.055));
      c.fillStyle = c2;
    };
    if (o.width) {
      if (hq) { drawWrappedHL(c, o.text || '', hq.q, font, color, hl, o.x, o.y, o.h, o.width, lineH, size * 0.12, Math.round(size * 1.22), 5); }
      else {
        const lines = U.wrapLines(c, o.text || '', font, o.width);
        c.fillStyle = color;
        for (let i = 0; i < lines.length; i++) {
          const ly = o.y + i * lineH;
          c.fillText(lines[i].text, o.x, ly);
          if (o.underline) { ul(o.x, ly, c.measureText(lines[i].text).width); }
        }
      }
    } else {
      const lines = (o.text || '').split('\n');
      for (let i = 0; i < lines.length; i++) {
        const ly = o.y + i * lineH;
        if (hq) { drawHLText(c, lines[i], hq.q, o.x, ly, font, color, hl, size * 0.12, Math.round(size * 1.22), 5); }
        else {
          c.fillStyle = color; c.fillText(lines[i], o.x, ly);
          if (o.underline) { ul(o.x, ly, c.measureText(lines[i]).width); }
        }
      }
    }
    c.globalAlpha = 1;
  }

  function traceStroke(c, pts) {
    const n = pts.length;
    if (n === 0) { return; }
    if (n === 1) { c.beginPath(); c.arc(pts[0][0], pts[0][1], 0.5, 0, Math.PI * 2); return; }
    c.beginPath();
    c.moveTo(pts[0][0], pts[0][1]);
    if (n === 2) { c.lineTo(pts[1][0], pts[1][1]); return; }
    for (let i = 1; i < n - 1; i++) {
      const mx = (pts[i][0] + pts[i + 1][0]) / 2, my = (pts[i][1] + pts[i + 1][1]) / 2;
      c.quadraticCurveTo(pts[i][0], pts[i][1], mx, my);
    }
    c.lineTo(pts[n - 1][0], pts[n - 1][1]);
  }

  function paintStroke(c, o, T) {
    const pts = o.points || [];
    if (!pts.length) { return; }
    const color = Store.resolveColor(o.color || 'pal:0');
    const w = o.width || 3;
    c.save();
    c.globalAlpha = (o.opacity == null ? 100 : o.opacity) / 100;
    c.lineCap = 'round'; c.lineJoin = 'round';
    if (o.kind === 'highlighter') {
      c.strokeStyle = U.rgba(color, 0.36);
      c.lineWidth = w * 6;
      traceStroke(c, pts); c.stroke();
    } else {
      c.strokeStyle = color; c.fillStyle = color;
      c.lineWidth = o.kind === 'marker' ? w * 1.25 : w;
      traceStroke(c, pts); c.stroke();
    }
    c.restore();
  }

  function paintShape(c, o, T) {
    const stroke = Store.resolveColor(o.stroke || 'pal:1');
    const w = o.width || 2.5;
    c.save();
    c.globalAlpha = (o.opacity == null ? 100 : o.opacity) / 100;
    c.strokeStyle = stroke; c.lineWidth = w; c.lineJoin = 'round'; c.lineCap = 'round';
    if (o.shape === 'arrow' || o.shape === 'line') {
      const x1 = o.x1, y1 = o.y1, x2 = o.x2, y2 = o.y2;
      c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.stroke();
      if (o.shape === 'arrow') {
        const ang = Math.atan2(y2 - y1, x2 - x1);
        const len = Math.max(10, w * 4.2), sp = 0.46;
        c.beginPath();
        c.moveTo(x2 - len * Math.cos(ang - sp), y2 - len * Math.sin(ang - sp));
        c.lineTo(x2, y2);
        c.lineTo(x2 - len * Math.cos(ang + sp), y2 - len * Math.sin(ang + sp));
        c.stroke();
      }
    } else if (o.shape === 'ellipse') {
      c.beginPath();
      c.ellipse(o.x + o.w / 2, o.y + o.h / 2, Math.abs(o.w) / 2, Math.abs(o.h) / 2, 0, 0, Math.PI * 2);
      if (o.fill && o.fill !== 'none') { c.fillStyle = Store.resolveColor(o.fill); c.globalAlpha *= 0.35; c.fill(); c.globalAlpha /= 0.35; }
      c.stroke();
    } else {
      const r = 14;
      if (o.fill && o.fill !== 'none') { c.fillStyle = Store.resolveColor(o.fill); U.roundRect(c, o.x, o.y, o.w, o.h, r); c.fill(); }
      U.roundRect(c, o.x, o.y, o.w, o.h, r); c.stroke();
    }
    c.restore();
  }

  function edgeAnchors(b) {
    return [
      { x: b.x + b.w, y: b.y + b.h / 2, nx: 1, ny: 0 },
      { x: b.x, y: b.y + b.h / 2, nx: -1, ny: 0 },
      { x: b.x + b.w / 2, y: b.y + b.h, nx: 0, ny: 1 },
      { x: b.x + b.w / 2, y: b.y, nx: 0, ny: -1 }
    ];
  }
  Render.connectorEnds = function (o) {
    const a = Store.doc.objects[o.from], b = Store.doc.objects[o.to];
    if (!a || !b) { return null; }
    const ba = Store.bbox(a), bb = Store.bbox(b);
    if (!ba || !bb) { return null; }
    const A = edgeAnchors(ba), B = edgeAnchors(bb);
    let best = null, bd = Infinity;
    for (const p of A) {
      for (const q of B) {
        const d = Math.hypot(p.x - q.x, p.y - q.y);
        // prefer anchors that face each other
        const facing = (p.x - q.x) * p.nx + (p.y - q.y) * p.ny + (q.x - p.x) * q.nx + (q.y - p.y) * q.ny;
        const score = d - Math.max(0, facing) * 0.15;
        if (score < bd) { bd = score; best = { ax: p.x, ay: p.y, bx: q.x, by: q.y }; }
      }
    }
    return best;
  };
  function paintConnector(c, o, T) {
    const e = Render.connectorEnds(o);
    if (!e) { return; }
    const color = Store.resolveColor(o.color) === o.color && o.color && o.color.charAt(0) === '#' ? o.color : T.connector;
    c.save();
    c.strokeStyle = color; c.fillStyle = color; c.lineWidth = 2; c.lineCap = 'round';
    const ang = Math.atan2(e.by - e.ay, e.bx - e.ax);
    const ex = e.bx - Math.cos(ang) * 1.5, ey = e.by - Math.sin(ang) * 1.5;
    c.beginPath(); c.moveTo(e.ax, e.ay); c.lineTo(ex, ey); c.stroke();
    const len = 10, sp = 0.45;
    c.beginPath();
    c.moveTo(ex - len * Math.cos(ang - sp), ey - len * Math.sin(ang - sp));
    c.lineTo(ex, ey);
    c.lineTo(ex - len * Math.cos(ang + sp), ey - len * Math.sin(ang + sp));
    c.stroke();
    c.restore();
  }

  function paintImage(c, o, T) {
    const img = getImage(o);
    const x = o.x, y = o.y, w = o.w, h = o.h;
    c.save();
    if (T.shadow) { c.shadowColor = 'rgba(48,42,28,0.14)'; c.shadowBlur = 22; c.shadowOffsetY = 8; c.fillStyle = T.surface; U.roundRect(c, x, y, w, h, 8); c.fill(); }
    U.roundRect(c, x, y, w, h, 8); c.clip();
    c.fillStyle = T.surface2; c.fillRect(x, y, w, h);
    if (img) { c.globalAlpha = (o.opacity == null ? 100 : o.opacity) / 100; c.drawImage(img, x, y, w, h); }
    else { c.fillStyle = T.text3; c.font = '400 15px ' + FUI; c.textBaseline = 'middle'; c.textAlign = 'center'; c.fillText('Loading image…', x + w / 2, y + h / 2); }
    c.restore();
    c.strokeStyle = T.border; c.lineWidth = 1; U.roundRect(c, x + 0.5, y + 0.5, w - 1, h - 1, 8); c.stroke();
  }

  Render.paintObject = function (c, o, T, hq) {
    if (o.opacity != null && o.opacity < 100 && o.type !== 'stroke') { c.save(); c.globalAlpha = o.opacity / 100; }
    switch (o.type) {
      case 'card': paintCard(c, o, T, hq); break;
      case 'sticky': paintSticky(c, o, T, hq); break;
      case 'text': paintTextObj(c, o, T, hq); break;
      case 'stroke': paintStroke(c, o, T); break;
      case 'shape': paintShape(c, o, T); break;
      case 'connector': paintConnector(c, o, T); break;
      case 'image': paintImage(c, o, T); break;
    }
    if (o.opacity != null && o.opacity < 100 && o.type !== 'stroke') { c.restore(); }
  };

  /* ---------------- grid ---------------- */
  function drawGridT(c, T) {
    if (!Store.doc.ui.showGrid) { return; }
    const cam = Store.doc.camera, z = cam.zoom;
    let step = T.gridStep || 32;
    while (step * z < 15) { step *= 5; }
    const small = Math.max(1, z * step);
    const vw = cssW, vh = cssH;
    const ox = ((-cam.x * z + vw / 2) % small + small) % small;
    const oy = ((-cam.y * z + vh / 2) % small + small) % small;
    // major lines every 5 steps
    c.lineWidth = 1;
    c.strokeStyle = U.rgba(T.gridc, T.gridAlpha);
    c.beginPath();
    for (let x = ox; x < vw; x += small) {
      const col = Math.round((x - ox) / small);
      c.moveTo(Math.round(x) + 0.5, 0); c.lineTo(Math.round(x) + 0.5, vh);
    }
    for (let y = oy; y < vh; y += small) {
      c.moveTo(0, Math.round(y) + 0.5); c.lineTo(vw, Math.round(y) + 0.5);
    }
    c.stroke();
    // major
    const big = small * 5;
    const bx = ((-cam.x * z + vw / 2) % big + big) % big;
    const by = ((-cam.y * z + vh / 2) % big + big) % big;
    c.strokeStyle = U.rgba(T.gridc, Math.min(1, T.gridAlpha * 2));
    c.beginPath();
    for (let x = bx; x < vw; x += big) { c.moveTo(Math.round(x) + 0.5, 0); c.lineTo(Math.round(x) + 0.5, vh); }
    for (let y = by; y < vh; y += big) { c.moveTo(0, Math.round(y) + 0.5); c.lineTo(vw, Math.round(y) + 0.5); }
    c.stroke();
  }

  /* ---------------- screen-space overlays ---------------- */
  function screenRect(b) {
    const p1 = Render.toScreen(b.x, b.y), p2 = Render.toScreen(b.x + b.w, b.y + b.h);
    return { x: p1.x, y: p1.y, w: p2.x - p1.x, h: p2.y - p1.y };
  }
  Render.screenRect = screenRect;
  Render.radiusFor = function (o) { return o.type === 'card' || o.type === 'image' ? 14 : (o.type === 'sticky' ? 6 : 10); };
  Render.ringRadius = function (o) { return Math.max(2, Render.radiusFor(o) * Store.doc.camera.zoom); };

  Render.searchPad = function (o) { return o.type === 'text' ? 9 : 0; };

  function drawSearchRing(c, T, o, selected) {
    const b = Store.bbox(o);
    if (!b) { return; }
    const r = screenRect(b);
    const sp = Render.searchPad(o);
    r.x -= sp; r.y -= sp; r.w += sp * 2; r.h += sp * 2;
    const rr = Render.ringRadius(o);
    const acc = T.accent;
    c.lineJoin = 'round';
    c.strokeStyle = U.rgba(acc, 0.13); c.lineWidth = 8; U.roundRect(c, r.x - 4, r.y - 4, r.w + 8, r.h + 8, rr + 4); c.stroke();
    c.strokeStyle = U.rgba(acc, 0.24); c.lineWidth = 4; U.roundRect(c, r.x - 2, r.y - 2, r.w + 4, r.h + 4, rr + 2); c.stroke();
    c.strokeStyle = acc; c.lineWidth = selected ? 2.8 : 2; U.roundRect(c, r.x - 1, r.y - 1, r.w + 2, r.h + 2, rr + 1); c.stroke();
  }
  Render.drawSearchRing = drawSearchRing;

  function drawBadge(c, T, cx, cy, n) {
    c.save();
    if (T.shadow) { c.shadowColor = 'rgba(0,0,0,0.18)'; c.shadowBlur = 8; c.shadowOffsetY = 2; }
    c.fillStyle = T.surface; c.beginPath(); c.arc(cx, cy, 14, 0, Math.PI * 2); c.fill();
    c.restore();
    c.fillStyle = T.accent; c.beginPath(); c.arc(cx, cy, 11, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#FFFFFF'; c.font = '600 15px ' + FUI; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(String(n), cx, cy + 0.5);
    c.textAlign = 'left'; c.textBaseline = 'top';
  }
  Render.drawBadge = drawBadge;

  function drawSelection(c, T) {
    if (!Store.sel.size) { return; }
    if (App.editing) { return; }
    const ids = Array.from(Store.sel);
    for (const id of ids) {
      const o = Store.doc.objects[id];
      if (!o) { continue; }
      const b = Store.bbox(o);
      if (!b) { continue; }
      const r = screenRect(b);
      const rr = Render.ringRadius(o);
      c.strokeStyle = T.accent; c.lineWidth = 2; U.roundRect(c, r.x - 1, r.y - 1, r.w + 2, r.h + 2, rr + 1); c.stroke();
    }
    if (ids.length === 1) {
      const o = Store.doc.objects[ids[0]];
      if (o && (o.type === 'card' || o.type === 'sticky' || o.type === 'image' || (o.type === 'shape' && (o.shape === 'rect' || o.shape === 'ellipse')))) {
        const r = screenRect(Store.bbox(o));
        const pts = [[r.x, r.y], [r.x + r.w, r.y], [r.x, r.y + r.h], [r.x + r.w, r.y + r.h]];
        for (const p of pts) {
          c.fillStyle = '#FFFFFF'; c.fillRect(p[0] - 5, p[1] - 5, 10, 10);
          c.strokeStyle = T.accent; c.lineWidth = 2; c.strokeRect(p[0] - 5, p[1] - 5, 10, 10);
        }
      }
      if (o && o.type === 'text') {
        // subtle text-edit hint: small underline bar
        const r = screenRect(Store.bbox(o));
        c.fillStyle = T.accent; U.roundRect(c, r.x + r.w / 2 - 14, r.y + r.h + 8, 28, 4, 2); c.fill();
      }
    }
  }

  function drawDraft(c, T) {
    const d = App.draft;
    if (!d) { return; }
    const cam = Store.doc.camera;
    if (d.kind === 'marquee') {
      const p1 = Render.toScreen(Math.min(d.x1, d.x2), Math.min(d.y1, d.y2));
      const p2 = Render.toScreen(Math.max(d.x1, d.x2), Math.max(d.y1, d.y2));
      c.fillStyle = U.rgba(T.accent, 0.08); c.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      c.strokeStyle = T.accent; c.lineWidth = 1.5; c.strokeRect(p1.x + 0.5, p1.y + 0.5, p2.x - p1.x, p2.y - p1.y);
      return;
    }
    if (d.kind === 'connector') {
      const a = Render.toScreen(d.ax, d.ay), b = Render.toScreen(d.x2, d.y2);
      c.save();
      c.strokeStyle = T.accent; c.lineWidth = 2; c.setLineDash([6, 5]);
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      c.setLineDash([]);
      c.fillStyle = T.accent; c.beginPath(); c.arc(b.x, b.y, 4, 0, Math.PI * 2); c.fill();
      c.restore();
      return;
    }
    // world-space drafts (stroke / shape)
    c.save();
    c.setTransform(dpr * cam.zoom, 0, 0, dpr * cam.zoom, dpr * (cssW / 2 - cam.x * cam.zoom), dpr * (cssH / 2 - cam.y * cam.zoom));
    if (d.kind === 'stroke') {
      const o = d.o;
      if (d.held && d.p0 && d.p1) {
        const gx = d.p1[0] - d.p0[0], gy = d.p1[1] - d.p0[1];
        const glen = Math.hypot(gx, gy) || 1;
        const ext = 30 / cam.zoom;
        c.save();
        c.strokeStyle = U.rgba(T.accent, 0.34); c.lineWidth = 2.2 / cam.zoom; c.lineCap = 'round';
        c.beginPath();
        if (d.g0 && d.g1) { c.moveTo(d.g0[0], d.g0[1]); c.lineTo(d.g1[0], d.g1[1]); }
        else { c.moveTo(d.p0[0], d.p0[1]); c.lineTo(d.p1[0] + (gx / glen) * ext, d.p1[1] + (gy / glen) * ext); }
        c.stroke();
        c.restore();
        const tmp = { type: 'stroke', kind: o.kind, color: o.color, width: o.width, points: [d.p0, d.p1], opacity: o.opacity };
        paintStroke(c, tmp, T);
      } else {
        paintStroke(c, o, T);
      }
    } else if (d.kind === 'shape') {
      paintShape(c, d.o, T);
    }
    c.restore();
  }

  function drawHoverHandle(c, T) {
    if (App.search && App.search.active) { return; }
    const id = App.hoverCardId;
    if (!id || Store.doc.ui.tool !== 'select' || App.dragMode || Store.sel.has(id)) { return; }
    if (App.editing) { return; }
    const o = Store.doc.objects[id];
    if (!o || o.type !== 'card' || Store.isLocked(o)) { return; }
    const b = Store.bbox(o);
    const p = Render.toScreen(b.x + b.w, b.y + b.h / 2);
    c.save();
    c.fillStyle = T.surface; c.strokeStyle = T.accent; c.lineWidth = 2;
    c.beginPath(); c.arc(p.x, p.y, 7, 0, Math.PI * 2); c.fill(); c.stroke();
    c.strokeStyle = T.accent; c.lineWidth = 1.8; c.lineCap = 'round';
    c.beginPath(); c.moveTo(p.x - 3, p.y); c.lineTo(p.x + 3, p.y); c.moveTo(p.x, p.y - 3); c.lineTo(p.x, p.y + 3); c.stroke();
    c.restore();
  }

  /* ---------------- main draw ---------------- */
  Render.draw = function () {
    if (!ctx || !Store.doc) { return; }
    const T = Theme.T;
    const cam = Store.doc.camera;
    Render.clampCam(cam);
    const z = cam.zoom;
    const vw = cssW, vh = cssH;
    c_setup();
    function c_setup() {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.globalAlpha = 1;
      ctx.fillStyle = T.canvas;
      ctx.fillRect(0, 0, vw, vh);
      drawGridT(ctx, T);
    }

    const view = Render.viewRect(80);
    const view160 = Render.viewRect(160);
    const view140 = Render.viewRect(140);
    const search = App.search;
    const searching = search && search.active;
    const visibleIds = Store.queryRect(view);
    // connectors are not indexed: add all of them (cheap) if they intersect the view
    for (const id in Store.doc.objects) {
      const o = Store.doc.objects[id];
      if (o.type === 'connector') {
        const b = Store.bbox(o);
        if (b && U.rectsIntersect(b, view140)) { visibleIds.add(id); }
      }
    }
    const list = Store.sortedObjects(visibleIds).filter((o) => Store.layerVisible(o.layerId));

    // ---- world transform ----
    const tx = dpr * (vw / 2 - cam.x * z), ty = dpr * (vh / 2 - cam.y * z);
    ctx.setTransform(dpr * z, 0, 0, dpr * z, tx, ty);
    const drawOne = (o, hq) => {
      // cheap culling against viewport (already cell-filtered, still skip far objects)
      const b = Store.bbox(o);
      if (!b || !U.rectsIntersect(b, view160)) { return; }
      Render.paintObject(ctx, o, T, hq);
    };
    for (const o of list) { drawOne(o, null); }

    // ---- search mode: dim everything that is not a match, highlight matches ----
    if (searching) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = U.rgba(T.canvas, 150 / 255);
      ctx.fillRect(0, 0, vw, vh);
      // matched objects (bright, with real text highlight) — once per object, in z order
      const matched = new Set();
      for (const r of search.results) {
        const o = Store.doc.objects[r.objId];
        if (!o || !Store.layerVisible(o.layerId) || matched.has(r.objId)) { continue; }
        matched.add(r.objId);
        const b = Store.bbox(o);
        if (!b || !U.rectsIntersect(b, Render.viewRect(120))) { continue; }
        ctx.setTransform(dpr * z, 0, 0, dpr * z, tx, ty);
        Render.paintObject(ctx, o, T, { q: search.query });
      }
      // rings + badges in screen space
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const seen = new Set();
      const selId = search.results[search.selected] ? search.results[search.selected].objId : null;
      for (const r of search.results) {
        const o = Store.doc.objects[r.objId];
        if (!o || !Store.layerVisible(o.layerId)) { continue; }
        const key = r.objId + '|' + (r.objId === selId);
        if (seen.has(r.objId + '|' + (r.objId === selId))) { continue; }
        seen.add(key);
        drawSearchRing(ctx, T, o, r.objId === selId);
      }
      const badged = new Set();
      for (let i = 0; i < search.results.length; i++) {
        const r = search.results[i];
        if (badged.has(r.objId)) { continue; }
        badged.add(r.objId);
        const o = Store.doc.objects[r.objId];
        if (!o || !Store.layerVisible(o.layerId)) { continue; }
        const b = Store.bbox(o);
        const sr = Render.toScreen(b.x, b.y);
        const sp = Render.searchPad(o);
        if (sr.x < -40 || sr.y < -40 || sr.x > vw + 40 || sr.y > vh + 40) { continue; }
        drawBadge(ctx, T, sr.x + 2 - sp, sr.y + 2 - sp, i + 1);
      }
    } else {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawHoverHandle(ctx, T);
      // resize / connector handles for a single selected card
      if (Store.sel.size === 1) {
        const o = Store.doc.objects[Array.from(Store.sel)[0]];
        if (o && o.type === 'card' && !Store.isLocked(o) && !App.dragMode) {
          const b = Store.bbox(o);
          const p = Render.toScreen(b.x + b.w, b.y + b.h / 2);
          ctx.fillStyle = T.accent; ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2); ctx.fill();
        }
      }
      drawSelection(ctx, T);
    }
    drawDraft(ctx, T);

    // ---- minimap ----
    drawMinimap();
  };

  /* ---------------- minimap ---------------- */
  function drawMinimap() {
    if (!mapCtx) { return; }
    const T = Theme.T;
    const W = 248, H = 152;
    mapCtx.setTransform(mapDpr, 0, 0, mapDpr, 0, 0);
    mapCtx.clearRect(0, 0, W, H);
    const view = Render.viewRect(0);
    let bounds = Render.contentBounds(true);
    bounds = U.unionRect(bounds, view) || view;
    // padding so blocks don't touch edges
    const pad = 12;
    const s = Math.min((W - pad * 2) / Math.max(1, bounds.w), (H - pad * 2) / Math.max(1, bounds.h));
    const ox = pad + (W - pad * 2 - bounds.w * s) / 2;
    const oy = pad + (H - pad * 2 - bounds.h * s) / 2;
    Render._map = { bounds: bounds, s: s, ox: ox, oy: oy, W: W, H: H };
    const mapX = (wx) => ox + (wx - bounds.x) * s;
    const mapY = (wy) => oy + (wy - bounds.y) * s;
    const maxBlocks = 1500;
    let drawn = 0;
    for (const id in Store.doc.objects) {
      const o = Store.doc.objects[id];
      if (o.type === 'connector' || !Store.layerVisible(o.layerId)) { continue; }
      if (drawn++ > maxBlocks) { break; }
      const b = Store.bbox(o);
      if (!b) { continue; }
      if (o.type === 'stroke') {
        const pts = o.points || [];
        if (pts.length < 2) { continue; }
        mapCtx.strokeStyle = U.rgba(T.mapBlock, 0.95);
        mapCtx.lineWidth = 1.4; mapCtx.lineJoin = 'round'; mapCtx.lineCap = 'round';
        mapCtx.beginPath();
        const stepN = Math.max(1, Math.floor(pts.length / 24));
        mapCtx.moveTo(mapX(pts[0][0]), mapY(pts[0][1]));
        for (let i = stepN; i < pts.length; i += stepN) { mapCtx.lineTo(mapX(pts[i][0]), mapY(pts[i][1])); }
        mapCtx.stroke();
      } else {
        const x = mapX(b.x), y = mapY(b.y);
        const w = Math.max(3, b.w * s), h = Math.max(3, b.h * s);
        mapCtx.fillStyle = o.type === 'text' ? U.rgba(T.mapBlock, 0.65) : T.mapBlock;
        U.roundRect(mapCtx, x, y, w, h, Math.min(3, w / 3)); mapCtx.fill();
      }
    }
    // viewport rect
    const vx = mapX(view.x), vy = mapY(view.y), vw = view.w * s, vh = view.h * s;
    mapCtx.strokeStyle = T.accent; mapCtx.lineWidth = 2;
    mapCtx.strokeRect(vx, vy, vw, vh);
  }

  Render.minimapPick = function (px, py) {
    const m = Render._map;
    if (!m) { return null; }
    return { x: m.bounds.x + (px - m.ox) / m.s, y: m.bounds.y + (py - m.oy) / m.s };
  };

  /* ---------------- hit testing ---------------- */
  Render.hitTest = function (wx, wy, opts) {
    const o2 = opts || {};
    const r = { x: wx - 6, y: wy - 6, w: 12, h: 12 };
    const ids = Store.queryRect(r);
    for (const id in Store.doc.objects) {
      const o = Store.doc.objects[id];
      if (o.type === 'connector') { ids.add(id); }
    }
    const list = Store.sortedObjects(ids);
    const z = Store.doc.camera.zoom;
    for (let i = list.length - 1; i >= 0; i--) {
      const o = list[i];
      if (!Store.layerVisible(o.layerId)) { continue; }
      if (Store.layerLocked(o.layerId) && !o2.includeLocked) { continue; }
      if (o.type === 'stroke') {
        const pts = o.points || [];
        const tol = (Store.strokePad(o) + 5 / z);
        if (pts.length === 1) { if (U.dist(wx, wy, pts[0][0], pts[0][1]) <= tol) { return o; } continue; }
        for (let k = 0; k < pts.length - 1; k++) {
          if (U.distToSegment(wx, wy, pts[k][0], pts[k][1], pts[k + 1][0], pts[k + 1][1]) <= tol) { return o; }
        }
        continue;
      }
      if (o.type === 'connector') {
        const e = Render.connectorEnds(o);
        if (e && U.distToSegment(wx, wy, e.ax, e.ay, e.bx, e.by) <= 8 / z) { return o; }
        continue;
      }
      if (o.type === 'shape' && (o.shape === 'arrow' || o.shape === 'line')) {
        if (U.distToSegment(wx, wy, o.x1, o.y1, o.x2, o.y2) <= (o.width || 3) / 2 + 6 / z) { return o; }
        continue;
      }
      const b = Store.bbox(o);
      if (!b) { continue; }
      if (o.type === 'shape' && o.shape === 'ellipse') {
        const nx = (wx - (b.x + b.w / 2)) / (b.w / 2 || 1), ny = (wy - (b.y + b.h / 2)) / (b.h / 2 || 1);
        const pad = 6 / z;
        if (Math.abs(nx) <= 1 + pad / (b.w / 2 || 1) && Math.abs(ny) <= 1 + pad / (b.h / 2 || 1)) { return o; }
        continue;
      }
      if (U.pointInRect(wx, wy, b, 4 / z)) { return o; }
    }
    return null;
  };

  window.Render = Render;
})();
