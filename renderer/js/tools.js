/* ============================================================
   tools.js — pointer interactions: select/move/resize, marquee,
   pen/marker/highlighter with hold-to-straighten, eraser, text,
   sticky notes, shapes, connectors, images, pan & zoom
   ============================================================ */
(function () {
  const Tools = {
    tool: 'select',
    widthSets: {
      pen: [2.2, 3.6, 6.4],
      marker: [5, 8, 12],
      highlighter: [7, 11, 17],
      shape: [2.5, 4.5, 8]
    }
  };

  const HOLD_SHOW = 170, HOLD_DONE = 470, MOVE_TOL = 4, MIN_STEP = 1.4;
  const SNAP_STEP = 32;
  let board = null;
  let spaceDown = false;
  let ptr = null;
  let hintTimer1 = 0, hintTimer2 = 0;
  let clip = null;
  let lastScreen = { x: 0, y: 0 };

  /* ---------------- small helpers ---------------- */
  function ui() { return Store.doc.ui; }
  function isTyping(t) {
    if (!t || !t.tagName) { return false; }
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }
  function snapV(v) { return ui().snap ? Math.round(v / SNAP_STEP) * SNAP_STEP : v; }
  function curColorRef() {
    const u = ui();
    return (u.colorIdx | 0) >= 5 ? (u.customColor || Theme.T.custom) : ('pal:' + (u.colorIdx | 0));
  }
  function activeLayerId() {
    const d = Store.doc, u = ui();
    const L = Store.layer(u.activeLayer || d.activeLayer);
    if (L && L.visible && !L.locked) { return L.id; }
    for (const l of d.layers) { if (l.visible && !l.locked) { return l.id; } }
    return null;
  }
  function inkLayerId() {
    const d = Store.doc;
    for (const l of d.layers) {
      if ((l.id === 'ink' || l.kind === 'ink') && l.visible && !l.locked) { return l.id; }
    }
    return activeLayerId();
  }
  function anchorXY(o) {
    if (!o) { return [0, 0]; }
    if (o.type === 'stroke') {
      const b = Store.bbox(o);
      return [b.x, b.y];
    }
    if (o.type === 'shape' && (o.shape === 'arrow' || o.shape === 'line')) {
      return [Math.min(o.x1, o.x2), Math.min(o.y1, o.y2)];
    }
    return [o.x, o.y];
  }
  function translateObj(o, orig, dx, dy) {
    // Keep every gesture (drag, arrow-key nudge, paste/duplicate) inside the
    // hard world bounds: the anchor point is clamped to ±WORLD_LIMIT and the
    // effective delta is recomputed, so nothing can be "lost" far away.
    const lim = Render.WORLD_LIMIT || 32000;
    const a = anchorXY(orig);
    const tx = U.clamp(isFinite(a[0] + dx) ? a[0] + dx : a[0], -lim, lim);
    const ty = U.clamp(isFinite(a[1] + dy) ? a[1] + dy : a[1], -lim, lim);
    dx = tx - a[0]; dy = ty - a[1];
    if (o.type === 'stroke') {
      const src = orig.points || [];
      o.points = src.map((p) => [U.round(p[0] + dx, 2), U.round(p[1] + dy, 2)]);
      return;
    }
    if (o.type === 'shape' && (o.shape === 'arrow' || o.shape === 'line')) {
      o.x1 = orig.x1 + dx; o.y1 = orig.y1 + dy; o.x2 = orig.x2 + dx; o.y2 = orig.y2 + dy;
      if (orig.x != null) { o.x = orig.x + dx; o.y = orig.y + dy; }
      return;
    }
    if (o.type !== 'connector') { o.x = orig.x + dx; o.y = orig.y + dy; }
  }
  function refresh() { if (App.refreshSelectionUI) { App.refreshSelectionUI(); } }

  /* ---------------- hint pill (hold to straighten) ---------------- */
  function showHint(cx, cy, cls, text) {
    const el = U.$('#hint');
    if (!el) { return; }
    el.style.left = Math.round(cx) + 'px';
    el.style.top = Math.round(cy) + 'px';
    el.classList.remove('hidden', 'progress', 'done');
    if (cls) { el.classList.add(cls); }
    U.$('#hintText').textContent = text;
  }
  function hideHint() {
    const el = U.$('#hint');
    if (el) { el.classList.add('hidden'); }
  }
  function resetHoldTimers() {
    if (hintTimer1) { clearTimeout(hintTimer1); hintTimer1 = 0; }
    if (hintTimer2) { clearTimeout(hintTimer2); hintTimer2 = 0; }
  }
  function armHoldTimers() {
    resetHoldTimers();
    hintTimer1 = setTimeout(() => {
      if (ptr && ptr.mode === 'stroke' && !ptr.held) { showHint(lastScreen.x, lastScreen.y, 'progress', 'Hold to straighten'); }
    }, HOLD_SHOW);
    hintTimer2 = setTimeout(() => {
      if (ptr && ptr.mode === 'stroke' && !ptr.held) {
        ptr.held = true;
        const d = ptr.draft;
        d.held = true;
        d.p1 = [d.cur[0], d.cur[1]];
        showHint(lastScreen.x, lastScreen.y, 'done', 'Release to straighten');
        Render.request();
      }
    }, HOLD_DONE);
  }

  /* ---------------- cursor ---------------- */
  function setCursor(c) {
    const v = c || '';
    if (board && board.style.cursor !== v) { board.style.cursor = v; }
  }
  function handleAt(o, sx, sy) {
    if (!o || Store.isLocked(o)) { return null; }
    const b = Store.bbox(o);
    if (!b) { return null; }
    const r = Render.screenRect(b);
    const R = 9;
    const near = (hx, hy) => Math.hypot(sx - hx, sy - hy) <= R;
    if (o.type === 'card' || o.type === 'sticky' || o.type === 'image' || (o.type === 'shape' && (o.shape === 'rect' || o.shape === 'ellipse'))) {
      if (near(r.x, r.y)) { return 'nw'; }
      if (near(r.x + r.w, r.y)) { return 'ne'; }
      if (near(r.x, r.y + r.h)) { return 'sw'; }
      if (near(r.x + r.w, r.y + r.h)) { return 'se'; }
    }
    if (o.type === 'card') {
      if (near(r.x + r.w, r.y + r.h / 2)) { return 'connect'; }
    }
    if (o.type === 'shape' && (o.shape === 'arrow' || o.shape === 'line')) {
      const a = Render.toScreen(o.x1, o.y1), c = Render.toScreen(o.x2, o.y2);
      if (Math.hypot(sx - a.x, sy - a.y) <= R) { return 'p1'; }
      if (Math.hypot(sx - c.x, sy - c.y) <= R) { return 'p2'; }
    }
    return null;
  }
  Tools.handleAt = handleAt;

  function updateCursor(e) {
    if (!board) { return; }
    if (ptr) { return; }
    const t = Tools.tool;
    if (spaceDown || t === 'pan') { setCursor('grab'); return; }
    if (t === 'select') {
      if (e) {
        const sx = e.clientX, sy = e.clientY;
        const w = Render.toWorld(sx, sy);
        if (Store.sel.size === 1) {
          const o = Store.doc.objects[Array.from(Store.sel)[0]];
          const h = handleAt(o, sx, sy);
          if (h === 'connect') { setCursor('crosshair'); return; }
          if (h === 'nw' || h === 'se') { setCursor('nwse-resize'); return; }
          if (h === 'ne' || h === 'sw') { setCursor('nesw-resize'); return; }
          if (h === 'p1' || h === 'p2') { setCursor('crosshair'); return; }
        }
        const hit = Render.hitTest(w.x, w.y);
        if (hit) {
          if (hit.type === 'card' && handleAt(hit, sx, sy) === 'connect') { setCursor('crosshair'); return; }
          setCursor(Store.isLocked(hit) ? 'not-allowed' : 'move');
          return;
        }
        setCursor('default');
        return;
      }
      setCursor('default');
      return;
    }
    if (t === 'text') { setCursor('text'); return; }
    if (t === 'eraser') { setCursor('cell'); return; }
    if (t === 'note' || t === 'image') { setCursor('copy'); return; }
    setCursor('crosshair');
  }
  Tools.refreshCursor = function () { updateCursor(null); };

  /* ---------------- pointer down ---------------- */
  function onDown(e) {
    if (e.target !== board) { return; }
    if (e.button === 2) { return; }
    lastScreen = { x: e.clientX, y: e.clientY };
    const w = Render.toWorld(e.clientX, e.clientY);

    if (Editor.cur) { Editor.commit(); }
    if (App.closePopovers) { App.closePopovers(); }

    if (Search.active) {
      const hit = Render.hitTest(w.x, w.y);
      let idx = -1;
      if (hit) { idx = Search.results.findIndex((r) => r.objId === hit.id); }
      if (idx >= 0) { Search.jump(idx); } else { Search.close(true); }
      return;
    }
    if (e.button === 1 || spaceDown || Tools.tool === 'pan') { startPan(e); return; }
    if (e.button !== 0) { return; }
    const t = Tools.tool;
    if (t === 'select') { selectDown(e, w); }
    else if (t === 'pen' || t === 'marker' || t === 'highlighter') { strokeDown(e, w); }
    else if (t === 'text') { textDown(e, w); }
    else if (t === 'note') { noteDown(w); }
    else if (t === 'shape') { shapeDown(e, w); }
    else if (t === 'image') { pickImageAt(w); }
    else if (t === 'eraser') { eraserDown(e, w); }
  }

  function capture(e) {
    try { board.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
  }

  function startPan(e) {
    Render.stopAnim();
    const cam = Store.doc.camera;
    ptr = { mode: 'pan', id: e.pointerId, sx: e.clientX, sy: e.clientY, camX: cam.x, camY: cam.y };
    App.dragMode = 'pan';
    setCursor('grabbing');
    capture(e);
  }

  /* ---------------- select / move / resize / connector / marquee ---------------- */
  function cloneMap(ids) {
    const m = {};
    for (const id of ids) {
      const o = Store.doc.objects[id];
      if (o) { m[id] = Store.clone(o); }
    }
    return m;
  }

  function selectDown(e, w) {
    const sx = e.clientX, sy = e.clientY;
    if (Store.sel.size === 1) {
      const o = Store.doc.objects[Array.from(Store.sel)[0]];
      if (o && !Store.isLocked(o)) {
        const h = handleAt(o, sx, sy);
        if (h === 'connect') { startConnector(e, o, w); return; }
        if (h === 'p1' || h === 'p2') { startShapeEnd(e, o, h); return; }
        if (h === 'nw' || h === 'ne' || h === 'sw' || h === 'se') { startResize(e, o, h); return; }
      }
    }
    const hit = Render.hitTest(w.x, w.y);
    if (hit) {
      if (Store.isLocked(hit)) { App.toast('This layer is locked or hidden'); return; }
      if (e.shiftKey) {
        if (Store.sel.has(hit.id)) { Store.sel.delete(hit.id); } else { Store.sel.add(hit.id); }
        refresh(); Render.request();
        return;
      }
      if (!Store.sel.has(hit.id)) {
        Store.sel.clear(); Store.sel.add(hit.id);
        refresh();
      }
      const ids = Array.from(Store.sel).filter((id) => {
        const o = Store.doc.objects[id];
        return o && o.type !== 'connector' && !Store.isLocked(o);
      });
      if (!ids.length) { Render.request(); return; }
      const prim = (hit.type !== 'connector' && ids.indexOf(hit.id) >= 0) ? hit : Store.doc.objects[ids[0]];
      const before = cloneMap(ids);
      ptr = {
        mode: 'move', id: e.pointerId, sx: sx, sy: sy, wx: w.x, wy: w.y,
        ids: ids, prim: prim, before: before, change: Store.beginChange(ids), moved: false
      };
      App.dragMode = 'move';
      capture(e);
      return;
    }
    // empty canvas: marquee selection
    if (!e.shiftKey) {
      Store.sel.clear();
      refresh();
    }
    ptr = { mode: 'marquee', id: e.pointerId, sx: sx, sy: sy, wx: w.x, wy: w.y, x1: w.x, y1: w.y, x2: w.x, y2: w.y, add: e.shiftKey, base: new Set(Store.sel) };
    App.dragMode = 'marquee';
    App.draft = { kind: 'marquee', x1: w.x, y1: w.y, x2: w.x, y2: w.y };
    capture(e);
    Render.request();
  }

  function startResize(e, o, h) {
    ptr = { mode: 'resize', id: e.pointerId, o: o, handle: h, before: Store.clone(o), change: Store.beginChange([o.id]) };
    App.dragMode = 'resize';
    capture(e);
  }
  function startShapeEnd(e, o, which) {
    ptr = { mode: 'shapeend', id: e.pointerId, o: o, which: which, change: Store.beginChange([o.id]) };
    App.dragMode = 'shapeend';
    capture(e);
  }
  function startConnector(e, o, w) {
    const b = Store.bbox(o);
    ptr = { mode: 'connector', id: e.pointerId, from: o, ax: b.x + b.w, ay: b.y + b.h / 2 };
    App.draft = { kind: 'connector', ax: ptr.ax, ay: ptr.ay, x2: w.x, y2: w.y };
    App.dragMode = 'connector';
    capture(e);
    Render.request();
  }

  function finishMarquee(p) {
    App.draft = null;
    const x1 = Math.min(p.x1, p.x2), y1 = Math.min(p.y1, p.y2);
    const x2 = Math.max(p.x1, p.x2), y2 = Math.max(p.y1, p.y2);
    const wS = (x2 - x1) * Store.doc.camera.zoom, hS = (y2 - y1) * Store.doc.camera.zoom;
    if (wS < 4 && hS < 4) {
      if (p.add) { p.base.forEach((id) => Store.sel.add(id)); }
      refresh(); Render.request();
      return;
    }
    const rect = { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    const ids = Store.queryRect(rect);
    if (p.add) { Store.sel.clear(); p.base.forEach((id) => Store.sel.add(id)); }
    for (const id of ids) {
      const o = Store.doc.objects[id];
      if (!o || o.type === 'connector' || Store.isLocked(o)) { continue; }
      const b = Store.bbox(o);
      if (b && U.rectsIntersect(b, rect)) { Store.sel.add(id); }
    }
    refresh(); Render.request();
  }

  function finishConnector(p, w) {
    const draft = App.draft;
    App.draft = null;
    App.dragMode = null;
    App.hoverCardId = null;
    ptr = null;
    const hit = Render.hitTest(w.x, w.y);
    if (hit && hit.id !== p.from.id && hit.type !== 'connector' && !Store.isLocked(hit)) {
      const o = { id: U.uid('c'), type: 'connector', layerId: p.from.layerId, from: p.from.id, to: hit.id, color: null };
      Store.addObject(o);
      Store.pushHistory('Connect', [{ id: o.id, before: undefined, after: Store.clone(o) }]);
    }
    void draft;
    Render.request();
  }

  /* ---------------- ink tools ---------------- */
  function strokeDown(e, w) {
    const tool = Tools.tool;
    const layerId = inkLayerId();
    if (!layerId) { App.toast('All layers are hidden or locked'); return; }
    const u = ui();
    const widths = Tools.widthSets[tool] || Tools.widthSets.pen;
    const width = widths[U.clamp(u.widthIdx | 0, 0, 2)];
    const o = {
      id: U.uid('s'), type: 'stroke', layerId: layerId, kind: tool,
      points: [[U.round(w.x, 2), U.round(w.y, 2)]], color: curColorRef(), width: width, opacity: 100, straight: false
    };
    const draft = { kind: 'stroke', o: o, held: false, p0: [w.x, w.y], p1: [w.x, w.y], cur: [w.x, w.y] };
    App.draft = draft;
    ptr = {
      mode: 'stroke', id: e.pointerId, draft: draft,
      sx: e.clientX, sy: e.clientY, lastS: [e.clientX, e.clientY], held: false
    };
    App.dragMode = 'stroke';
    capture(e);
    armHoldTimers();
    Render.request();
  }

  function finishStroke(p) {
    resetHoldTimers();
    hideHint();
    const d = p.draft;
    App.draft = null;
    App.dragMode = null;
    ptr = null;
    const z = Store.doc.camera.zoom;
    let pts;
    if (p.held) {
      const p0 = d.p0, p1 = d.cur;
      const distS = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) * z;
      pts = distS >= 6 ? [[p0[0], p0[1]], [p1[0], p1[1]]] : [[p0[0], p0[1]]];
      d.o.straight = pts.length === 2;
    } else {
      const eps = Math.max(0.3, 0.85 / z);
      pts = U.rdp(d.o.points, eps);
      if (!pts.length) { pts = [[d.p0[0], d.p0[1]]]; }
    }
    d.o.points = pts.map((q) => [U.round(q[0], 2), U.round(q[1], 2)]);
    Store.addObject(d.o);
    Store.pushHistory(d.o.straight ? 'Straighten line' : 'Draw', [{ id: d.o.id, before: undefined, after: Store.clone(d.o) }]);
    Render.request();
  }

  /* ---------------- text tool ---------------- */
  function createTextAt(w) {
    const layerId = activeLayerId();
    if (!layerId) { App.toast('All layers are hidden or locked'); return; }
    const x = ui().snap ? snapV(w.x) : Math.round(w.x);
    const y = ui().snap ? snapV(w.y) : Math.round(w.y);
    const size = 32;
    const o = {
      id: U.uid('t'), type: 'text', layerId: layerId, x: x, y: y, text: '', size: size,
      bold: !!ui().textBold, italic: !!ui().textItalic, underline: !!ui().textUnderline,
      color: curColorRef(), font: ui().font || "'Segoe UI', sans-serif",
      opacity: 100, width: null, w: Math.ceil(size * 0.6), h: Math.round(size * 1.33)
    };
    Store.addObject(o);
    Store.reindex(o);
    Store.sel.clear(); Store.sel.add(o.id);
    App.pendingNewId = o.id;
    Tools.setTool('select');
    Editor.start(o.id, 'text');
    refresh();
    Render.request();
  }

  function focusObj(id, field) {
    const o = Store.doc.objects[id];
    if (!o || Store.isLocked(o)) { return; }
    Store.sel.clear(); Store.sel.add(id);
    refresh();
    Editor.start(id, field);
    Render.request();
  }
  Tools.editObject = focusObj;

  function textDown(e, w) {
    const hit = Render.hitTest(w.x, w.y);
    if (hit && !Store.isLocked(hit)) {
      if (hit.type === 'text' || hit.type === 'sticky') { focusObj(hit.id, 'text'); return; }
      if (hit.type === 'card') {
        const b = Store.bbox(hit);
        focusObj(hit.id, (w.y - b.y) < b.h * 0.56 ? 'title' : 'sub');
        return;
      }
    }
    createTextAt(w);
  }

  /* ---------------- sticky notes ---------------- */
  function noteDown(w) {
    const layerId = activeLayerId();
    if (!layerId) { App.toast('All layers are hidden or locked'); return; }
    const size = 150;
    let x = Math.round(w.x - size / 2), y = Math.round(w.y - size / 2);
    if (ui().snap) { x = snapV(x); y = snapV(y); }
    let n = 0;
    for (const id in Store.doc.objects) { if (Store.doc.objects[id].type === 'sticky') { n++; } }
    const info = Theme.sticky[n % Theme.sticky.length];
    const o = { id: U.uid('n'), type: 'sticky', layerId: layerId, x: x, y: y, w: size, h: size, text: '', fill: info.fill, ink: info.ink, opacity: 100 };
    Store.addObject(o);
    Store.sel.clear(); Store.sel.add(o.id);
    App.pendingNewId = o.id;
    Tools.setTool('select');
    Editor.start(o.id, 'text');
    refresh();
    Render.request();
  }
  Tools.addNoteAt = function (w) { noteDown(w); };
  Tools.addTextAt = function (w) { createTextAt(w); };

  /* ---------------- shapes ---------------- */
  function shapeDown(e, w) {
    const layerId = activeLayerId();
    if (!layerId) { App.toast('All layers are hidden or locked'); return; }
    const shape = e.shiftKey ? 'ellipse' : (e.altKey ? 'arrow' : 'rect');
    const widths = Tools.widthSets.shape;
    const width = widths[U.clamp(ui().widthIdx | 0, 0, 2)];
    const ox = ui().snap ? snapV(w.x) : w.x, oy = ui().snap ? snapV(w.y) : w.y;
    const o = {
      id: U.uid('r'), type: 'shape', shape: shape, layerId: layerId, stroke: curColorRef(), width: width,
      fill: 'none', opacity: 100, x: ox, y: oy, w: 0, h: 0, x1: ox, y1: oy, x2: ox, y2: oy
    };
    const draft = { kind: 'shape', o: o };
    App.draft = draft;
    ptr = { mode: 'shape', id: e.pointerId, draft: draft, ox: ox, oy: oy, sx: e.clientX, sy: e.clientY, started: false };
    App.dragMode = 'shape';
    capture(e);
    Render.request();
  }

  function finishShape(p) {
    App.draft = null;
    App.dragMode = null;
    ptr = null;
    const o = p.draft.o;
    const z = Store.doc.camera.zoom;
    let ok = p.started;
    if (o.shape === 'arrow') {
      ok = ok && Math.hypot(o.x2 - o.x1, o.y2 - o.y1) * z >= 8;
      if (ok) { delete o.x; delete o.y; delete o.w; delete o.h; }
    } else {
      ok = ok && o.w * z >= 8 && o.h * z >= 6;
      if (ok) { delete o.x1; delete o.y1; delete o.x2; delete o.y2; }
    }
    if (ok) {
      Store.addObject(o);
      Store.pushHistory('Add shape', [{ id: o.id, before: undefined, after: Store.clone(o) }]);
      Store.sel.clear(); Store.sel.add(o.id);
      Tools.setTool('select');
      refresh();
    }
    Render.request();
  }

  /* ---------------- images ---------------- */
  function readImageFile(file, cb) {
    if (!file) { return; }
    if (file.size > 24 * 1024 * 1024) { App.toast('That image is too large (max 24 MB)'); return; }
    const r = new FileReader();
    r.onload = () => cb(r.result);
    r.onerror = () => App.toast('Could not read that image');
    r.readAsDataURL(file);
  }

  // Cap stored image data so a board (and its undo history / localStorage copy)
  // never balloons because someone dropped a 12-megapixel photo.
  const IMG_MAX_DIM = 1280, IMG_MAX_BYTES = 900 * 1024;
  function shrinkImage(dataUrl, cb) {
    if (typeof dataUrl !== 'string' || dataUrl.length <= IMG_MAX_BYTES) { cb(dataUrl); return; }
    const img = new Image();
    img.onload = () => {
      try {
        let w0 = img.naturalWidth || 1, h0 = img.naturalHeight || 1;
        const k = Math.min(1, IMG_MAX_DIM / Math.max(w0, h0));
        const cw = Math.max(1, Math.round(w0 * k)), ch = Math.max(1, Math.round(h0 * k));
        const c = document.createElement('canvas');
        c.width = cw; c.height = ch;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, cw, ch);
        let out = c.toDataURL('image/jpeg', 0.86);
        if (!out || out.indexOf('data:image/jpeg') !== 0) { out = c.toDataURL('image/png'); }
        cb((out && out.length < dataUrl.length) ? out : dataUrl);
      } catch (e) { cb(dataUrl); }
    };
    img.onerror = () => cb(dataUrl);
    img.src = dataUrl;
  }

  function insertImage(dataUrl, cx, cy) {
    shrinkImage(dataUrl, (src) => insertImageFinal(src, cx, cy));
  }
  function insertImageFinal(dataUrl, cx, cy) {
    const layerId = activeLayerId();
    if (!layerId) { App.toast('All layers are hidden or locked'); return; }
    const img = new Image();
    img.onload = () => {
      const maxW = 420, maxH = 320;
      let w = img.naturalWidth || 320, h = img.naturalHeight || 240;
      const k = Math.min(1, maxW / w, maxH / h);
      w = Math.max(24, Math.round(w * k)); h = Math.max(24, Math.round(h * k));
      const o = { id: U.uid('i'), type: 'image', layerId: layerId, x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: w, h: h, src: dataUrl, opacity: 100 };
      if (ui().snap) { o.x = snapV(o.x); o.y = snapV(o.y); }
      Store.addObject(o);
      Store.pushHistory('Add image', [{ id: o.id, before: undefined, after: Store.cloneLite(o) }]);
      Store.sel.clear(); Store.sel.add(o.id);
      Tools.setTool('select');
      refresh();
      Render.request();
    };
    img.onerror = () => App.toast('Could not read that image');
    img.src = dataUrl;
  }
  Tools.insertImage = insertImage;

  /* ---------------- eraser ---------------- */
  function collectDelete(id, entries, seen) {
    if (seen.has(id)) { return; }
    const o = Store.doc.objects[id];
    if (!o) { return; }
    seen.add(id);
    if (o.type === 'connector') {
      entries.push({ id: id, before: Store.clone(o), after: undefined });
      return;
    }
    const objs = Store.doc.objects;
    for (const cid in objs) {
      const c = objs[cid];
      if (c.type === 'connector' && (c.from === id || c.to === id)) { collectDelete(cid, entries, seen); }
    }
    entries.push({ id: id, before: Store.clone(o), after: undefined });
  }
  function applyDeletes(entries) {
    for (const en of entries) {
      if (Store.doc.objects[en.id]) { Store.removeObjectRaw(en.id); }
      Store.sel.delete(en.id);
    }
  }

  function eraseAt(w) {
    if (!ptr) { return; }
    const hit = Render.hitTest(w.x, w.y);
    if (!hit || ptr.seen.has(hit.id) || Store.isLocked(hit)) { return; }
    const fresh = [];
    collectDelete(hit.id, fresh, ptr.seen);
    applyDeletes(fresh);
    for (const en of fresh) { ptr.entries.push(en); }
    Render.request();
  }
  function eraserDown(e, w) {
    if (!ptr) {
      ptr = { mode: 'erase', id: e.pointerId, entries: [], seen: new Set() };
      App.dragMode = 'erase';
      capture(e);
    }
    eraseAt(w);
  }

  function deleteWithHistory(ids) {
    const entries = [];
    const seen = new Set();
    for (const id of ids) { collectDelete(id, entries, seen); }
    applyDeletes(entries);
    if (entries.length) { Store.pushHistory('Delete', entries); }
    return entries.length;
  }
  Tools.deleteSelection = function () {
    const ids = Array.from(Store.sel);
    if (!ids.length) { return; }
    deleteWithHistory(ids);
    refresh();
    Render.request();
  };

  /* ---------------- clipboard ---------------- */
  function clipFromSelection() {
    const objs = Store.doc.objects;
    const ids = Array.from(Store.sel).filter((id) => objs[id] && objs[id].type !== 'connector');
    if (!ids.length) { return null; }
    const set = new Set(ids);
    const items = ids.map((id) => Store.clone(objs[id]));
    const conns = [];
    for (const id in objs) {
      const o = objs[id];
      if (o.type === 'connector' && set.has(o.from) && set.has(o.to)) { conns.push(Store.clone(o)); }
    }
    return { items: items, conns: conns, pastes: 0 };
  }

  function pasteItems(items, conns, offset) {
    const map = {};
    const created = [];
    for (const it of items) {
      const b = Store.clone(it);
      const c = Store.clone(it);
      c.id = U.uid('p');
      map[b.id] = c.id;
      translateObj(c, b, offset, offset);
      c.z = null;
      if (c.type === 'text') { c.w = null; c.h = null; Store.ensureTextDims(c); }
      created.push(c);
    }
    for (const k of conns) {
      const c = Store.clone(k);
      c.id = U.uid('p');
      c.from = map[k.from] || k.from;
      c.to = map[k.to] || k.to;
      c.z = null;
      created.push(c);
    }
    const entries = [];
    for (const c of created) {
      Store.addObject(c);
      entries.push({ id: c.id, before: undefined, after: Store.clone(c) });
    }
    if (entries.length) { Store.pushHistory('Paste', entries); }
    Store.sel.clear();
    for (const c of created) { if (c.type !== 'connector') { Store.sel.add(c.id); } }
    refresh();
    Render.request();
  }

  Tools.copySelection = function () {
    const c = clipFromSelection();
    if (c) { clip = c; }
    return !!c;
  };
  Tools.cutSelection = function () {
    if (Tools.copySelection()) { Tools.deleteSelection(); }
  };
  Tools.paste = function () {
    if (!clip) { return false; }
    clip.pastes += 1;
    pasteItems(clip.items, clip.conns, 24 * clip.pastes);
    return true;
  };
  Tools.hasClip = function () { return !!clip; };
  Tools.duplicate = function () {
    const c = clipFromSelection();
    if (!c) { return; }
    pasteItems(c.items, c.conns, 24);
  };
  Tools.selectAll = function () {
    Store.sel.clear();
    for (const id in Store.doc.objects) {
      const o = Store.doc.objects[id];
      if (o.type !== 'connector' && Store.isVisible(o) && !Store.layerLocked(o.layerId)) { Store.sel.add(id); }
    }
    refresh();
    Render.request();
  };
  Tools.nudge = function (dx, dy) {
    const ids = Array.from(Store.sel).filter((id) => {
      const o = Store.doc.objects[id];
      return o && o.type !== 'connector' && !Store.isLocked(o);
    });
    if (!ids.length) { return; }
    const change = Store.beginChange(ids);
    for (const id of ids) {
      const o = Store.doc.objects[id];
      translateObj(o, o, dx, dy);
      Store.reindex(o);
    }
    change.commit('Move');
    Render.request();
    if (App.updateStatus) { App.updateStatus(); }
  };
  Tools.pasteImageFromClipboard = function (e) {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) { return false; }
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === 'file' && it.type && it.type.indexOf('image/') === 0) {
        const f = it.getAsFile();
        if (f) {
          const cam = Store.doc.camera;
          readImageFile(f, (dataUrl) => insertImage(dataUrl, cam.x, cam.y));
          return true;
        }
      }
    }
    return false;
  };

  /* ---------------- z-order ---------------- */
  Tools.zOrder = function (mode) {
    const ids = Array.from(Store.sel).filter((id) => {
      const o = Store.doc.objects[id];
      return o && o.type !== 'connector' && !Store.isLocked(o);
    });
    if (!ids.length) { return; }
    const change = Store.beginChange(ids);
    if (mode === 'front') {
      for (const id of ids) { Store.doc.objects[id].z = Store.nextZ(); }
    } else {
      let minZ = Infinity;
      for (const id in Store.doc.objects) {
        const o = Store.doc.objects[id];
        if (o.type !== 'connector' && o.z < minZ) { minZ = o.z; }
      }
      if (!isFinite(minZ)) { minZ = 1; }
      let z = minZ - ids.length;
      for (const id of ids) { Store.doc.objects[id].z = z++; }
      // keep maxZ sane
      if (Store.maxZ < minZ) { Store.maxZ = minZ; }
    }
    change.commit('Reorder');
    Render.request();
  };
  Tools.toggleShapeKind = function (o) {
    if (!o || o.type !== 'shape' || (o.shape !== 'rect' && o.shape !== 'ellipse')) { return; }
    const change = Store.beginChange([o.id]);
    o.shape = o.shape === 'rect' ? 'ellipse' : 'rect';
    change.commit('Change shape');
    Render.request();
  };

  /* ---------------- pointer move ---------------- */
  function onMove(e) {
    lastScreen = { x: e.clientX, y: e.clientY };
    const w = Render.toWorld(e.clientX, e.clientY);
    if (App.setCursorPos) { App.setCursorPos(w.x, w.y); }
    if (!ptr) {
      if (Tools.tool === 'select' && !Search.active) {
        const hit = Render.hitTest(w.x, w.y);
        const hid = hit && hit.type === 'card' && !Store.isLocked(hit) ? hit.id : null;
        if (hid !== App.hoverCardId) { App.hoverCardId = hid; Render.request(); }
      } else if (App.hoverCardId) { App.hoverCardId = null; Render.request(); }
      updateCursor(e);
      return;
    }
    if (ptr.id != null && e.pointerId !== ptr.id) { return; }

    switch (ptr.mode) {
      case 'pan': {
        const cam = Store.doc.camera, z = cam.zoom;
        cam.x = ptr.camX - (e.clientX - ptr.sx) / z;
        cam.y = ptr.camY - (e.clientY - ptr.sy) / z;
        Render.clampCam(cam);
        Render.request();
        if (App.updateStatus) { App.updateStatus(); }
        break;
      }
      case 'move': {
        if (!ptr.moved && Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) < 3) { break; }
        ptr.moved = true;
        let dx = w.x - ptr.wx, dy = w.y - ptr.wy;
        const lim = Render.WORLD_LIMIT || 32000;
        if (ptr.prim && ptr.before[ptr.prim.id]) {
          const a0 = anchorXY(ptr.before[ptr.prim.id]);
          dx = U.clamp(dx, -lim - a0[0], lim - a0[0]);
          dy = U.clamp(dy, -lim - a0[1], lim - a0[1]);
        }
        if (ui().snap && ptr.prim && ptr.before[ptr.prim.id]) {
          const a = anchorXY(ptr.before[ptr.prim.id]);
          dx = snapV(a[0] + dx) - a[0];
          dy = snapV(a[1] + dy) - a[1];
        }
        for (const id of ptr.ids) {
          const o = Store.doc.objects[id], b = ptr.before[id];
          if (!o || !b) { continue; }
          translateObj(o, b, dx, dy);
          if (o.type === 'text') { Store.ensureTextDims(o); }
          Store.reindex(o);
        }
        Render.request();
        if (App.updateStatus) { App.updateStatus(); }
        break;
      }
      case 'resize': {
        const b = ptr.before;
        let x1 = b.x, y1 = b.y, x2 = b.x + b.w, y2 = b.y + b.h;
        const wx = ui().snap ? snapV(w.x) : w.x, wy = ui().snap ? snapV(w.y) : w.y;
        const hI = ptr.handle;
        if (hI === 'nw' || hI === 'sw') { x1 = wx; } else { x2 = wx; }
        if (hI === 'nw' || hI === 'ne') { y1 = wy; } else { y2 = wy; }
        const minS = 32;
        if (x2 - x1 < minS) { if (hI.indexOf('w') >= 0) { x1 = x2 - minS; } else { x2 = x1 + minS; } }
        if (y2 - y1 < minS) { if (hI.indexOf('n') >= 0) { y1 = y2 - minS; } else { y2 = y1 + minS; } }
        const o = ptr.o;
        o.x = x1; o.y = y1; o.w = x2 - x1; o.h = y2 - y1;
        if (o.type === 'sticky') {
          const info = Theme.stickyByFill(o.fill);
          o.ink = info.ink;
        }
        Store.reindex(o);
        Render.request();
        break;
      }
      case 'shapeend': {
        const o = ptr.o;
        const wx = ui().snap ? snapV(w.x) : w.x, wy = ui().snap ? snapV(w.y) : w.y;
        if (ptr.which === 'p1') { o.x1 = wx; o.y1 = wy; } else { o.x2 = wx; o.y2 = wy; }
        Store.reindex(o);
        Render.request();
        break;
      }
      case 'marquee': {
        ptr.x2 = w.x; ptr.y2 = w.y;
        App.draft = { kind: 'marquee', x1: ptr.x1, y1: ptr.y1, x2: w.x, y2: w.y };
        Render.request();
        break;
      }
      case 'connector': {
        App.draft.x2 = w.x; App.draft.y2 = w.y;
        const hit = Render.hitTest(w.x, w.y);
        const hid = hit && hit.id !== ptr.from.id && hit.type !== 'connector' && !Store.isLocked(hit) ? hit.id : null;
        if (hid !== App.hoverCardId) { App.hoverCardId = hid; }
        Render.request();
        break;
      }
      case 'stroke': {
        const d = ptr.draft;
        d.cur = [w.x, w.y];
        const fromLast = Math.hypot(e.clientX - ptr.lastS[0], e.clientY - ptr.lastS[1]);
        if (ptr.held) {
          if (fromLast > MOVE_TOL) {
            ptr.held = false; d.held = false;
            hideHint();
            armHoldTimers();
          } else {
            d.p1 = [w.x, w.y];
            Render.request();
            break;
          }
        }
        d.p1 = [w.x, w.y];
        if (fromLast >= MIN_STEP) {
          if (d.o.points.length < 6000) { d.o.points.push([U.round(w.x, 2), U.round(w.y, 2)]); }
          ptr.lastS = [e.clientX, e.clientY];
          if (!d.held) {
            hideHint();
            armHoldTimers();
          }
          Render.request();
        }
        break;
      }
      case 'shape': {
        const d = ptr.draft, o = d.o;
        if (!ptr.started && Math.hypot(e.clientX - ptr.sx, e.clientY - ptr.sy) < 3) { break; }
        ptr.started = true;
        let wx = w.x, wy = w.y;
        if (ui().snap) { wx = snapV(wx); wy = snapV(wy); }
        if (o.shape === 'arrow') {
          o.x1 = ptr.ox; o.y1 = ptr.oy; o.x2 = wx; o.y2 = wy;
        } else {
          o.x = Math.min(ptr.ox, wx); o.y = Math.min(ptr.oy, wy);
          o.w = Math.abs(wx - ptr.ox); o.h = Math.abs(wy - ptr.oy);
        }
        Render.request();
        break;
      }
      case 'erase': {
        eraseAt(w);
        break;
      }
    }
  }

  /* ---------------- pointer up ---------------- */
  function onUp(e) {
    if (!ptr) { return; }
    if (ptr.id != null && e.pointerId !== ptr.id) { return; }
    const w = Render.toWorld(e.clientX, e.clientY);
    const p = ptr;
    switch (p.mode) {
      case 'pan':
        ptr = null; App.dragMode = null;
        setCursor(spaceDown ? 'grab' : '');
        updateCursor(null);
        Store.scheduleSave();
        break;
      case 'move':
        ptr = null; App.dragMode = null;
        if (p.moved) { p.change.commit('Move'); }
        refresh();
        Render.request();
        break;
      case 'resize':
        ptr = null; App.dragMode = null;
        p.change.commit('Resize');
        refresh();
        Render.request();
        break;
      case 'shapeend':
        ptr = null; App.dragMode = null;
        p.change.commit('Reshape');
        refresh();
        Render.request();
        break;
      case 'marquee':
        ptr = null; App.dragMode = null;
        finishMarquee(p);
        break;
      case 'connector':
        finishConnector(p, w);
        break;
      case 'stroke':
        finishStroke(p);
        break;
      case 'shape':
        finishShape(p);
        break;
      case 'erase':
        ptr = null; App.dragMode = null;
        if (p.entries.length) { Store.pushHistory('Erase', p.entries); }
        refresh();
        Render.request();
        break;
    }
    if (App.updateStatus) { App.updateStatus(); }
    if (!ptr) { updateCursor(null); }
  }

  /* ---------------- wheel / zoom ---------------- */
  function onWheel(e) {
    e.preventDefault();
    const cam = Store.doc.camera;
    let dx = e.deltaX, dy = e.deltaY;
    if (e.deltaMode === 1) { dx *= 16; dy *= 16; }
    else if (e.deltaMode === 2) { dx *= 400; dy *= 400; }
    if (e.ctrlKey || e.metaKey) {
      const factor = Math.exp(-dy * 0.0024);
      Render.zoomBy(factor, e.clientX, e.clientY);
    } else {
      if (e.shiftKey && !dx) { dx = dy; dy = 0; }
      cam.x += dx / cam.zoom;
      cam.y += dy / cam.zoom;
      Render.clampCam(cam);
      Render.stopAnim();
      Store.scheduleSave();
      Render.request();
      if (App.updateStatus) { App.updateStatus(); }
    }
    if (!ptr) { updateCursor(e); }
  }

  /* ---------------- double click / context menu ---------------- */
  function onDbl(e) {
    if (Search.active) { return; }
    const w = Render.toWorld(e.clientX, e.clientY);
    const hit = Render.hitTest(w.x, w.y);
    if (hit) {
      if (Store.isLocked(hit)) { return; }
      if (hit.type === 'card') {
        const b = Store.bbox(hit);
        focusObj(hit.id, (w.y - b.y) < b.h * 0.56 ? 'title' : 'sub');
      } else if (hit.type === 'sticky' || hit.type === 'text') {
        focusObj(hit.id, 'text');
      }
      return;
    }
    if (Tools.tool === 'select' || Tools.tool === 'text') { createTextAt(w); }
  }

  function onCtx(e) {
    e.preventDefault();
    if (Search.active || Editor.cur) { return; }
    const w = Render.toWorld(e.clientX, e.clientY);
    const hit = Render.hitTest(w.x, w.y);
    if (hit && !Store.isLocked(hit)) {
      if (!Store.sel.has(hit.id)) {
        Store.sel.clear(); Store.sel.add(hit.id);
        refresh(); Render.request();
      }
      const o = hit;
      const items = [];
      if (o.type === 'card') {
        items.push({ label: 'Edit title', k: 'Enter', action: () => focusObj(o.id, 'title') });
        items.push({ label: 'Edit subtitle', action: () => focusObj(o.id, 'sub') });
      }
      if (o.type === 'sticky' || o.type === 'text') { items.push({ label: 'Edit text', k: 'Enter', action: () => focusObj(o.id, 'text') }); }
      if (o.type === 'shape' && (o.shape === 'rect' || o.shape === 'ellipse')) {
        items.push({ label: o.shape === 'rect' ? 'Switch to ellipse' : 'Switch to rectangle', action: () => Tools.toggleShapeKind(o) });
      }
      items.push({ label: 'Bring to front', action: () => Tools.zOrder('front') });
      items.push({ label: 'Send to back', action: () => Tools.zOrder('back') });
      items.push({ sep: true });
      items.push({ label: 'Duplicate', k: 'Ctrl D', action: () => Tools.duplicate() });
      items.push({ label: 'Delete', k: 'Del', danger: true, action: () => Tools.deleteSelection() });
      App.showMenu(items, e.clientX, e.clientY);
      return;
    }
    if (hit && Store.isLocked(hit)) {
      App.showMenu([{ label: 'Layer is locked or hidden', disabled: true }], e.clientX, e.clientY);
      return;
    }
    if (Tools.tool === 'select' && !e.shiftKey) {
      Store.sel.clear(); refresh(); Render.request();
    }
    const items = [
      { label: 'Add sticky note here', action: () => Tools.addNoteAt(w) },
      { label: 'Add text here', action: () => Tools.addTextAt(w) },
      { label: 'Paste', k: 'Ctrl V', disabled: !clip, action: () => Tools.paste() },
      { sep: true },
      { label: 'Select all', k: 'Ctrl A', action: () => Tools.selectAll() },
      { label: 'Zoom to fit', k: 'Shift 1', action: () => Render.zoomToFit(true) },
      { label: 'Reset zoom to 100%', k: 'Ctrl 0', action: () => App.resetZoom() }
    ];
    App.showMenu(items, e.clientX, e.clientY);
  }

  /* ---------------- drag & drop images ---------------- */
  function hasFiles(e) {
    const dt = e.dataTransfer;
    if (!dt) { return false; }
    const t = dt.types;
    if (!t) { return false; }
    for (let i = 0; i < t.length; i++) { if (t[i] === 'Files') { return true; } }
    return false;
  }
  function onDrop(e) {
    if (!hasFiles(e)) { return; }
    e.preventDefault();
    const files = Array.from(e.dataTransfer.files || []).filter((f) => f.type && f.type.indexOf('image/') === 0);
    if (!files.length) { return; }
    const w = Render.toWorld(e.clientX, e.clientY);
    files.forEach((f, i) => {
      readImageFile(f, (dataUrl) => insertImage(dataUrl, w.x + i * 28, w.y + i * 28));
    });
  }

  /* ---------------- keyboard helpers (space pan) ---------------- */
  function onKeyDown(e) {
    if (e.code === 'Space' && !isTyping(e.target) && !Search.active) {
      if (!spaceDown) {
        spaceDown = true;
        document.body.classList.add('space-pan');
        updateCursor(null);
      }
      e.preventDefault();
    }
  }
  function onKeyUp(e) {
    if (e.code === 'Space') {
      if (spaceDown) {
        spaceDown = false;
        document.body.classList.remove('space-pan');
        updateCursor(null);
      }
    }
  }

  function pickImageAt(w) {
    const at = w || { x: Store.doc.camera.x, y: Store.doc.camera.y };
    if (window.Chrome && Chrome.openImageDialog) {
      Chrome.openImageDialog((dataUrl) => { if (dataUrl) { insertImage(dataUrl, at.x, at.y); } });
      return;
    }
    // browser fallback (no desktop bridge): temporary file input, never a native Electron dialog
    const inp = document.createElement('input');
    inp.type = 'file'; inp.accept = 'image/*';
    inp.addEventListener('change', () => {
      const f = inp.files && inp.files[0];
      if (!f) { return; }
      readImageFile(f, (dataUrl) => insertImage(dataUrl, at.x, at.y));
    });
    inp.click();
  }
  Tools.pickImage = function () {
    const c = Store.doc.camera;
    pickImageAt({ x: c.x, y: c.y });
  };

  /* ---------------- init ---------------- */
  Tools.init = function () {
    board = U.$('#board');
    board.addEventListener('pointerdown', onDown);
    board.addEventListener('pointermove', onMove);
    board.addEventListener('pointerup', onUp);
    board.addEventListener('pointercancel', onUp);
    board.addEventListener('dblclick', onDbl);
    board.addEventListener('wheel', onWheel, { passive: false });
    board.addEventListener('contextmenu', onCtx);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', () => { spaceDown = false; document.body.classList.remove('space-pan'); });
    window.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; } });
    window.addEventListener('drop', onDrop);
    Tools.applyTool(Store.doc.ui.tool || 'select');
  };

  Tools.applyTool = function (name) {
    Tools.tool = name;
    Store.doc.ui.tool = name;
    document.body.setAttribute('data-tool', name);
    U.$$('#rail .tool').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tool') === name));
    if (App.hoverCardId) { App.hoverCardId = null; }
    updateCursor(null);
    Render.request();
    if (App.updateStatus) { App.updateStatus(); }
  };
  Tools.setTool = function (name) {
    if (Tools.tool === name) { return; }
    Editor.cur && Editor.commit();
    Tools.applyTool(name);
    Store.scheduleSave();
  };

  window.Tools = Tools;
})();
