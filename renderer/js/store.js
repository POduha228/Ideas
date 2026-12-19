/* ============================================================
   store.js — document model, seed board, spatial index, history, persistence
   ============================================================ */
(function () {
  const LS_KEY = 'ideas.doc.v1';
  const CELL = 512;
  const HISTORY_LIMIT = 120;
  const HISTORY_BUDGET = 24 * 1024 * 1024; // hard cap on retained undo/redo snapshots
  const bboxCache = new WeakMap();

  const Store = {
    doc: null,
    index: new Map(),      // cellKey -> Set(id)
    idCells: new Map(),    // id -> [cellKey]
    maxZ: 0,
    sel: new Set(),
    history: { undo: [], redo: [] },
    historyBytes: 0,
    onPersist: null,
    ready: false
  };

  /* ---------------- utility ---------------- */
  function clone(o) { return o === undefined ? undefined : JSON.parse(JSON.stringify(o)); }
  Store.clone = clone;
  // History snapshots: share the immutable image dataURL instead of copying it
  // on every nudge/resize, so dragging an image does not duplicate megabytes.
  Store.cloneLite = function (o) {
    if (o === undefined) { return undefined; }
    const c = JSON.parse(JSON.stringify(o));
    if (o && o.type === 'image' && typeof o.src === 'string' && o.src.length > 2048) { c.src = o.src; }
    return c;
  };
  function entryBytes(e) {
    let n = 0;
    for (const en of (e.entries || [])) {
      if (en.before !== undefined) { n += 220 + (en.before.type === 'image' ? 400 : 0); }
      if (en.after !== undefined) { n += 220 + (en.after.type === 'image' ? 400 : 0); }
    }
    return n;
  }

  function W(dx, dy) { return { x: dx - 800, y: dy - 500 }; }

  /* ---------------- bounding boxes ---------------- */
  let mctx = null;
  function measCtx() {
    if (!mctx) {
      const c = document.createElement('canvas');
      c.width = 8; c.height = 8;
      mctx = c.getContext('2d');
    }
    return mctx;
  }
  Store.ensureTextDims = function (o) {
    const ctx = measCtx();
    const font = U.fontStr(o);
    ctx.save(); ctx.font = font;
    const lines = o.width ? U.wrapLines(ctx, o.text || '', font, o.width) : String(o.text || '').split('\n');
    let w = 0;
    for (const ln of lines) {
      const t = typeof ln === 'string' ? ln : ln.text;
      const lw = ctx.measureText(t).width;
      if (lw > w) { w = lw; }
    }
    ctx.restore();
    const lh = Math.round((o.size || 32) * 1.33);
    o.w = o.width || Math.max(20, Math.ceil(w) + 4);
    o.h = Math.max(lh, lines.length * lh);
    return { w: o.w, h: o.h, lines: lines, lineH: lh };
  };

  Store.strokePad = function (o) {
    const w = (o.width || 3);
    if (o.kind === 'highlighter') { return w * 6 / 2; }
    return w / 2;
  };

  function computeBBox(o) {
    switch (o.type) {
      case 'stroke': {
        const pts = o.points || [];
        if (!pts.length) { return { x: o.x || 0, y: o.y || 0, w: 1, h: 1 }; }
        let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
        for (let i = 0; i < pts.length; i++) {
          const p = pts[i];
          if (p[0] < x1) { x1 = p[0]; } if (p[0] > x2) { x2 = p[0]; }
          if (p[1] < y1) { y1 = p[1]; } if (p[1] > y2) { y2 = p[1]; }
        }
        const pad = Store.strokePad(o) + 2;
        return { x: x1 - pad, y: y1 - pad, w: (x2 - x1) + pad * 2, h: (y2 - y1) + pad * 2 };
      }
      case 'text': {
        if (o.w == null || o.h == null) { Store.ensureTextDims(o); }
        return { x: o.x, y: o.y, w: o.w, h: o.h };
      }
      case 'connector': {
        const a = Store.doc.objects[o.from], b = Store.doc.objects[o.to];
        if (!a || !b) { return null; }
        return U.unionRect(Store.bbox(a), Store.bbox(b));
      }
      case 'shape': {
        if (o.shape === 'arrow' || o.shape === 'line') {
          const pad = (o.width || 3) / 2 + (o.shape === 'arrow' ? 12 : 2);
          const x1 = Math.min(o.x1, o.x2) - pad, y1 = Math.min(o.y1, o.y2) - pad;
          const x2 = Math.max(o.x1, o.x2) + pad, y2 = Math.max(o.y1, o.y2) + pad;
          return { x: x1, y: y1, w: Math.max(1, x2 - x1), h: Math.max(1, y2 - y1) };
        }
        return { x: o.x, y: o.y, w: o.w, h: o.h };
      }
      default:
        return { x: o.x, y: o.y, w: o.w, h: o.h };
    }
  }
  // Cached bounding boxes: pointer-move hit tests and redraws touch the same
  // objects many times per second, and strokes would otherwise rescan all points.
  function bboxSig(o) {
    switch (o.type) {
      case 'stroke': {
        const p = o.points || [];
        const f = p[0], l = p[p.length - 1];
        return 's|' + p.length + '|' + (f ? f[0] + ',' + f[1] : '') + '|' + (l ? l[0] + ',' + l[1] : '') + '|' + (o.width || 0) + '|' + (o.kind || '') + '|' + (o.x || 0) + '|' + (o.y || 0);
      }
      case 'text':
        return 't|' + o.x + '|' + o.y + '|' + o.w + '|' + o.h;
      case 'connector': {
        const a = Store.doc.objects[o.from], b = Store.doc.objects[o.to];
        return 'c|' + (a ? bboxSig(a) : '-') + '>' + (b ? bboxSig(b) : '-');
      }
      case 'shape':
        return 'h|' + (o.shape || '') + '|' + o.x + '|' + o.y + '|' + o.w + '|' + o.h + '|' + o.x1 + '|' + o.y1 + '|' + o.x2 + '|' + o.y2 + '|' + (o.width || 0);
      default:
        return 'd|' + o.x + '|' + o.y + '|' + o.w + '|' + o.h;
    }
  }
  Store.bbox = function (o) {
    if (!o) { return null; }
    const c = bboxCache.get(o);
    const sig = bboxSig(o);
    if (c && c.sig === sig) { return c.b; }
    const b = computeBBox(o);
    bboxCache.set(o, { sig: sig, b: b });
    return b;
  };
  Store.objBBox = Store.bbox;

  /* ---------------- spatial index ---------------- */
  function isIndexed(o) { return o && o.type !== 'connector'; }
  function cellKeysFor(b) {
    const keys = [];
    if (!b) { return keys; }
    const x1 = Math.floor((b.x - 2) / CELL), x2 = Math.floor((b.x + b.w + 2) / CELL);
    const y1 = Math.floor((b.y - 2) / CELL), y2 = Math.floor((b.y + b.h + 2) / CELL);
    // extremely large objects (e.g. huge images) are clamped to a sane cell span
    const sx = Math.max(0, x2 - x1 - 24) ? 1 : 1;
    const lim = 64;
    const ex = Math.min(x2, x1 + lim), ey = Math.min(y2, y1 + lim);
    for (let cx = x1; cx <= ex; cx++) {
      for (let cy = y1; cy <= ey; cy++) { keys.push(cx + ':' + cy); }
    }
    return keys;
  }
  Store.reindex = function (o) {
    if (!o) { return; }
    const prev = Store.idCells.get(o.id);
    if (prev) {
      for (const k of prev) {
        const s = Store.index.get(k);
        if (s) { s.delete(o.id); if (!s.size) { Store.index.delete(k); } }
      }
      Store.idCells.delete(o.id);
    }
    if (!isIndexed(o)) { return; }
    const keys = cellKeysFor(Store.bbox(o));
    for (const k of keys) {
      let s = Store.index.get(k);
      if (!s) { s = new Set(); Store.index.set(k, s); }
      s.add(o.id);
    }
    Store.idCells.set(o.id, keys);
  };

  Store.queryRect = function (r) {
    const out = new Set();
    const x1 = Math.floor(r.x / CELL), x2 = Math.floor((r.x + r.w) / CELL);
    const y1 = Math.floor(r.y / CELL), y2 = Math.floor((r.y + r.h) / CELL);
    if ((x2 - x1 + 1) * (y2 - y1 + 1) > 900) {
      // viewport is enormous (tiny zoom) — just return everything
      for (const id in Store.doc.objects) { out.add(id); }
      return out;
    }
    for (let cx = x1; cx <= x2; cx++) {
      for (let cy = y1; cy <= y2; cy++) {
        const s = Store.index.get(cx + ':' + cy);
        if (s) { for (const id of s) { out.add(id); } }
      }
    }
    return out;
  };

  /* ---------------- layers / z ---------------- */
  Store.layer = function (id) {
    const ls = Store.doc.layers;
    for (let i = 0; i < ls.length; i++) { if (ls[i].id === id) { return ls[i]; } }
    return ls[0];
  };
  Store.layerIndex = function (id) {
    const ls = Store.doc.layers;
    for (let i = 0; i < ls.length; i++) { if (ls[i].id === id) { return i; } }
    return 0;
  };
  Store.layerVisible = function (id) { return !!Store.layer(id).visible; };
  Store.layerLocked = function (id) { return !!Store.layer(id).locked; };
  Store.nextZ = function () { Store.maxZ += 1; return Store.maxZ; };
  Store.isVisible = function (o) { return o && Store.layerVisible(o.layerId); };
  Store.isLocked = function (o) { return o && (Store.layerLocked(o.layerId) || !Store.layerVisible(o.layerId)); };
  Store.typeRank = function (o) {
    // connectors under content by default (unless on a higher layer)
    return Store.layerIndex(o.layerId) * 1000000 + (o.z || 0) + (o.type === 'connector' ? 0 : 0);
  };
  Store.sortedObjects = function (ids) {
    const arr = [];
    if (ids) { for (const id of ids) { const o = Store.doc.objects[id]; if (o) { arr.push(o); } } }
    else { for (const id in Store.doc.objects) { arr.push(Store.doc.objects[id]); } }
    arr.sort((a, b) => {
      const la = Store.layerIndex(a.layerId), lb = Store.layerIndex(b.layerId);
      if (la !== lb) { return la - lb; }
      const za = a.type === 'connector' ? -1e9 + (a.z || 0) : (a.z || 0);
      const zb = b.type === 'connector' ? -1e9 + (b.z || 0) : (b.z || 0);
      return za - zb;
    });
    return arr;
  };

  /* ---------------- CRUD ---------------- */
  Store.addObject = function (o) {
    if (o.z == null) { o.z = Store.nextZ(); }
    else if (o.z > Store.maxZ) { Store.maxZ = o.z; }
    if (o.type === 'text' && (o.w == null || o.h == null)) { Store.ensureTextDims(o); }
    Store.doc.objects[o.id] = o;
    Store.reindex(o);
    return o;
  };
  Store.removeObjectRaw = function (id) {
    const o = Store.doc.objects[id];
    if (!o) { return; }
    // drop connectors attached to it as well
    for (const cid in Store.doc.objects) {
      const c = Store.doc.objects[cid];
      if (c.type === 'connector' && (c.from === id || c.to === id)) {
        Store.removeObjectRaw(cid);
      }
    }
    const prev = Store.idCells.get(id);
    if (prev) {
      for (const k of prev) {
        const s = Store.index.get(k);
        if (s) { s.delete(id); if (!s.size) { Store.index.delete(k); } }
      }
      Store.idCells.delete(id);
    }
    delete Store.doc.objects[id];
    Store.sel.delete(id);
  };
  // put an object snapshot (or delete when undefined) without touching history
  Store.applySnap = function (id, snap) {
    if (snap === undefined) {
      if (Store.doc.objects[id]) { Store.removeObjectRaw(id); }
    } else {
      const o = clone(snap);
      Store.doc.objects[id] = o;
      if (o.z > Store.maxZ) { Store.maxZ = o.z; }
      if (o.type === 'text' && (o.w == null || o.h == null)) { Store.ensureTextDims(o); }
      Store.reindex(o);
    }
  };

  /* ---------------- history ---------------- */
  function trimHistory() {
    const h = Store.history;
    while (h.undo.length > HISTORY_LIMIT) {
      const dropped = h.undo.shift();
      Store.historyBytes -= dropped.bytes || 0;
    }
    // drop the oldest snapshots first when the byte budget is exceeded
    while (h.undo.length > 1 && Store.historyBytes > HISTORY_BUDGET) {
      const dropped = h.undo.shift();
      Store.historyBytes -= dropped.bytes || 0;
    }
    if (Store.historyBytes < 0) { Store.historyBytes = 0; }
  }
  Store.clearHistory = function () {
    Store.history.undo.length = 0; Store.history.redo.length = 0;
    Store.historyBytes = 0;
  };
  Store.beginChange = function (ids) {
    const before = {};
    const list = Array.isArray(ids) ? ids : [ids];
    for (const id of list) {
      const o = Store.doc.objects[id];
      if (o) { before[id] = Store.cloneLite(o); }
    }
    return {
      before: before,
      // capture after-state and push to history
      commit: (label) => {
        const entries = [];
        for (const id in before) {
          const cur = Store.doc.objects[id];
          const after = cur ? Store.cloneLite(cur) : undefined;
          if (JSON.stringify(after) !== JSON.stringify(before[id])) {
            entries.push({ id: id, before: before[id], after: after });
          }
        }
        if (entries.length) { Store.pushHistory(label, entries); }
      }
    };
  };
  Store.pushHistory = function (label, entries) {
    if (!entries || !entries.length) { return; }
    const h = Store.history;
    for (const e of h.redo) { Store.historyBytes -= e.bytes || 0; }
    h.redo.length = 0;
    const bytes = entryBytes({ entries: entries });
    h.undo.push({ label: label, entries: entries, bytes: bytes });
    Store.historyBytes += bytes;
    trimHistory();
    Store.scheduleSave();
    if (App.onHistory) { App.onHistory(); }
  };
  Store.canUndo = () => Store.history.undo.length > 0;
  Store.canRedo = () => Store.history.redo.length > 0;
  Store.undo = function () {
    const e = Store.history.undo.pop();
    if (!e) { return false; }
    for (let i = e.entries.length - 1; i >= 0; i--) {
      const en = e.entries[i];
      Store.applySnap(en.id, en.before);
    }
    Store.history.redo.push(e);
    if (App.afterHistoryApply) { App.afterHistoryApply(e.label, 'undo'); }
    return true;
  };
  Store.redo = function () {
    const e = Store.history.redo.pop();
    if (!e) { return false; }
    for (const en of e.entries) {
      Store.applySnap(en.id, en.after);
    }
    Store.history.undo.push(e);
    if (App.afterHistoryApply) { App.afterHistoryApply(e.label, 'redo'); }
    return true;
  };

  /* ---------------- persistence ---------------- */
  let saveTimer = null;
  Store.scheduleSave = function () {
    if (!Store.ready) { return; }
    clearTimeout(saveTimer);
    saveTimer = setTimeout(Store.saveNow, 320);
  };
  Store.serialize = function () {
    const d = Store.doc;
    return {
      version: 1, title: d.title, layers: d.layers, activeLayer: d.activeLayer,
      objects: d.objects, camera: d.camera, ui: Object.assign({}, d.ui, { sel: undefined })
    };
  };
  Store.saveNow = function () {
    clearTimeout(saveTimer); saveTimer = null;
    try { localStorage.setItem(LS_KEY, JSON.stringify(Store.serialize())); }
    catch (e) {
      // quota exceeded: keep working in memory, but tell the user once that the
      // board is no longer being autosaved (export as a file to keep it).
      if (!Store._saveWarned) {
        Store._saveWarned = true;
        try { if (window.Chrome && Chrome.toast) { Chrome.toast('Local storage is full — export this board as a file to keep it safe', 3200); } } catch (err) { /* ignore */ }
      }
    }
    if (Store.onPersist) { try { Store.onPersist(); } catch (e) { /* ignore */ } }
  };

  /* ---------------- seed board (mirrors unified-01 mockup) ---------------- */
  Store.buildSeed = function () {
    const t = Theme.tokens.light;
    const objs = [];
    const layers = [
      { id: 'ink', name: 'Sketch', kind: 'ink', visible: true, locked: false },
      { id: 'notes', name: 'Notes', kind: 'notes', visible: true, locked: false },
      { id: 'grid', name: 'Grid', kind: 'grid', visible: true, locked: false }
    ];
    let z = 1;
    const put = (o) => { o.z = z++; objs.push(o); return o; };

    const pc = W(170, 300), ps = W(480, 232), pr = W(480, 462);
    const cap = put({ id: 'seed_cap', type: 'card', layerId: 'notes', x: pc.x, y: pc.y, w: 220, h: 84, title: 'Capture', sub: 'raw thought, 2 sec' });
    const str = put({ id: 'seed_str', type: 'card', layerId: 'notes', x: ps.x, y: ps.y, w: 230, h: 96, title: 'Structure', sub: 'group + connect' });
    const ref = put({ id: 'seed_ref', type: 'card', layerId: 'notes', x: pr.x, y: pr.y, w: 230, h: 96, title: 'Refine', sub: 'straighten lines' });
    put({ id: 'seed_c1', type: 'connector', layerId: 'grid', from: cap.id, to: str.id });
    put({ id: 'seed_c2', type: 'connector', layerId: 'grid', from: str.id, to: ref.id });

    const p1 = W(820, 236), p2 = W(1020, 250);
    put({ id: 'seed_st1', type: 'sticky', layerId: 'notes', x: p1.x, y: p1.y, w: 170, h: 170, text: 'structure ideas\nbefore they vanish', fill: '#F0A6BC', ink: '#8A3355' });
    put({ id: 'seed_st2', type: 'sticky', layerId: 'notes', x: p2.x, y: p2.y, w: 140, h: 140, text: "ship it before\nit's perfect", fill: '#F2D27A', ink: '#7A5B1E' });

    const pt1 = W(876, 540), pt2 = W(876, 578);
    put({ id: 'seed_t1', type: 'text', layerId: 'notes', x: pt1.x, y: pt1.y, text: 'Infinite canvas', size: 35, bold: true, italic: false, color: 'text', font: "'Segoe UI', sans-serif" });
    put({ id: 'seed_t2', type: 'text', layerId: 'notes', x: pt2.x, y: pt2.y, text: 'for raw ideas', size: 35, bold: true, italic: false, color: 'pal:1', font: "'Segoe UI', sans-serif" });

    // pen doodles on the Sketch layer (coral wave + little loop)
    const wave = [];
    for (let i = 0; i <= 22; i++) {
      const dx = 884 + i * 11.5;
      const dy = 636 + Math.sin(i / 2.2) * 5 - i * 0.15;
      const p = W(dx, dy); wave.push([U.round(p.x, 1), U.round(p.y, 1)]);
    }
    const w0 = W(884, 636);
    put({ id: 'seed_k1', type: 'stroke', layerId: 'ink', kind: 'pen', points: wave, color: 'pal:1', width: 4.5, straight: false });

    const loop = [];
    for (let i = 0; i <= 18; i++) {
      const a = -0.5 + i * 0.36;
      const r = 26 + i * 0.8;
      const p = W(1250 + Math.cos(a) * r, 616 + Math.sin(a) * r * 0.72);
      loop.push([U.round(p.x, 1), U.round(p.y, 1)]);
    }
    put({ id: 'seed_k2', type: 'stroke', layerId: 'ink', kind: 'marker', points: loop, color: 'pal:1', width: 3.2, straight: false });

    const doc = {
      version: 1, title: 'Launch', layers: layers, activeLayer: 'notes',
      objects: {}, camera: { x: 0, y: 0, zoom: 1 },
      ui: {
        theme: 'light', tool: 'select', colorIdx: 1, customColor: null, widthIdx: 1,
        snap: true, leftCollapsed: false, rightCollapsed: false, showGrid: true,
        font: "'Segoe UI', sans-serif", textColorRef: 'pal:1', textBold: false,
        textItalic: false, textUnderline: false
      }
    };
    let maxZ = 0;
    for (const o of objs) {
      if (o.type === 'text') { Store.ensureTextDims(o); }
      doc.objects[o.id] = o; maxZ = Math.max(maxZ, o.z || 0);
    }
    return { doc: doc, maxZ: maxZ };
  };

  Store.load = function () {
    let data = null;
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) { data = JSON.parse(raw); }
    } catch (e) { data = null; }
    const loaded = !!(data && data.version === 1 && data.objects && data.layers);
    if (loaded) {
      const def = Store.buildSeed().doc;
      Store.doc = Object.assign(def, data);
      Store.doc.ui = Object.assign({}, def.ui, data.ui || {});
      Store.doc.camera = Object.assign({ x: 0, y: 0, zoom: 1 }, data.camera || {});
      if (window.Render && Render.clampCam) { Render.clampCam(Store.doc.camera); }
      Store.maxZ = 0;
      for (const id in Store.doc.objects) {
        const o = Store.doc.objects[id];
        if (o.z > Store.maxZ) { Store.maxZ = o.z; }
        if (o.type === 'text') { Store.ensureTextDims(o); }
      }
    } else {
      const seed = Store.buildSeed();
      Store.doc = seed.doc; Store.maxZ = seed.maxZ;
    }
    Store.index.clear(); Store.idCells.clear();
    for (const id in Store.doc.objects) { Store.reindex(Store.doc.objects[id]); }
    Store.clearHistory();
    Store.ready = true;
    return loaded;
  };

  // replace the current document with an arbitrary doc (import / demo scenes)
  Store.adoptDoc = function (doc) {
    Store.doc = doc;
    if (doc.camera && window.Render && Render.clampCam) { Render.clampCam(doc.camera); }
    Store.maxZ = 0;
    for (const id in doc.objects) {
      const o = doc.objects[id];
      if ((o.z || 0) > Store.maxZ) { Store.maxZ = o.z; }
      if (o.type === 'text') { Store.ensureTextDims(o); }
    }
    Store.index.clear(); Store.idCells.clear();
    for (const id in doc.objects) { Store.reindex(doc.objects[id]); }
    Store.clearHistory();
    Store.sel.clear();
  };

  Store.resetAll = function () {
    try { localStorage.removeItem(LS_KEY); } catch (e) {}
    const seed = Store.buildSeed();
    Store.doc = seed.doc; Store.maxZ = seed.maxZ;
    Store.index.clear(); Store.idCells.clear();
    for (const id in Store.doc.objects) { Store.reindex(Store.doc.objects[id]); }
    Store.sel.clear();
    Store.clearHistory();
    Store.saveNow();
  };

  Store.resolveColor = function (c) {
    const T = Theme.T;
    if (!c) { return T.text; }
    if (c.charAt(0) === '#') { return c; }
    if (c.indexOf('pal:') === 0) {
      const i = parseInt(c.slice(4), 10);
      return T.palette[i] || T.palette[0];
    }
    if (c === 'text') { return T.text; }
    if (c === 'text2') { return T.text2; }
    return c;
  };

  Store.strokeWidths = [2.5, 4.5, 8];

  window.Store = Store;
})();
