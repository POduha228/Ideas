/* ============================================================
   app.js — bootstrap, showcase scenes, keyboard shortcuts and the
   app-level glue between Store / Render / Tools / Chrome / Search
   ============================================================ */
(function () {
  const App = {
    draft: null,
    hoverCardId: null,
    dragMode: null,
    editing: null,
    pendingNewId: null,
    search: null,
    cursor: { x: 0, y: 0 },
    scene: '',
    snapMode: false
  };
  window.App = App;

  const TOOLS = ['select', 'pen', 'marker', 'highlighter', 'text', 'note', 'shape', 'arrow', 'image', 'eraser'];
  const KEY_STORAGE = 'ideas.toolKeys.v1';
  const defaults = {};
  const toolKeys = {};

  function updateKeys(keys) {
    for (const button of U.$$('#rail .tool')) {
      const tool = button.dataset.tool;
      toolKeys[tool] = keys[tool];
      button.dataset.keys = keys[tool];
      button.setAttribute('aria-keyshortcuts', keys[tool]);
    }
  }

  function loadKeys() {
    for (const button of U.$$('#rail .tool')) { defaults[button.dataset.tool] = button.dataset.keys; }
    let saved;
    try { saved = JSON.parse(localStorage.getItem(KEY_STORAGE)); } catch (_) { /* use defaults */ }
    // Keep existing bindings, including a custom A, when upgrading a nine-tool profile.
    if (saved && typeof saved === 'object' && !saved.arrow) {
      saved.arrow = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ').find(k => !Object.values(saved).includes(k));
    }
    const valid = saved && TOOLS.every((tool) => /^[A-Z]$/.test(saved[tool])) &&
      new Set(TOOLS.map((tool) => saved[tool])).size === TOOLS.length;
    updateKeys(valid ? saved : defaults);
  }

  App.bindTool = function (tool, letter) {
    const keys = { ...defaults };
    if (tool) {
      Object.assign(keys, toolKeys);
      const other = TOOLS.find((name) => keys[name] === letter);
      if (other) { keys[other] = keys[tool]; }
      keys[tool] = letter;
    }
    updateKeys(keys);
    try { localStorage.setItem(KEY_STORAGE, JSON.stringify(keys)); }
    catch (_) { Chrome.toast('Shortcuts changed for this session only'); }
  };

  let lastStatus = '';

  function ui() { return Store.doc.ui; }
  function W(dx, dy) { return { x: dx - 800, y: dy - 500 }; }

  /* ============================================================
     status line / cursor
     ============================================================ */
  App.setCursorPos = function (wx, wy) {
    const x = Math.round(wx), y = Math.round(wy);
    if (x === App.cursor.x && y === App.cursor.y) { return; }
    App.cursor.x = x; App.cursor.y = y;
    App.updateStatus();
  };

  App.updateStatus = function () {
    const el = U.$('#status');
    if (!el || !Store.doc) { return; }
    const tool = Tools.tool || 'select';
    const tail = tool === 'select' ? (I18n.ru()?('сетка '+(Store.doc.ui.snap?'вкл':'выкл')):('snap ' + (Store.doc.ui.snap ? 'on' : 'off'))) : I18n.t(tool[0].toUpperCase()+tool.slice(1));
    const s = 'x: ' + App.cursor.x + '  y: ' + App.cursor.y + '   /   ' + Chrome.zoomText() + '   /   ' + tail;
    if (s !== lastStatus) { lastStatus = s; el.textContent = s; }
  };

  App.refreshTitle = function () {
    const name = (Store.doc && Store.doc.title) ? Store.doc.title : 'Untitled';
    document.title = 'Ideas — ' + name + ' · Infinite Canvas';
    if (window.Tabs && Tabs.activeId) {
      const b = Tabs.boards.find((x) => x.id === Tabs.activeId);
      if (b && b.title !== name) { b.title = name; Tabs.render(); }
    }
  };

  /* ============================================================
     small pass-throughs used by the other modules
     ============================================================ */
  App.toast = function (msg, ms) { Chrome.toast(msg, ms); };
  App.showMenu = function (items, x, y) { Chrome.showMenu(items, x, y); };
  App.closePopovers = function () { return Chrome.closePopovers(); };

  App.refreshSelectionUI = function () {
    if (!Store.doc) { return; }
    for (const id of Array.from(Store.sel)) { if (!Store.doc.objects[id]) { Store.sel.delete(id); } }
    Chrome.sync();
    Render.request();
    App.updateStatus();
  };

  App.onHistory = function () {
    App.updateStatus();
  };

  App.afterHistoryApply = function (label, dir) {
    if (!Store.doc) { return; }
    for (const id of Array.from(Store.sel)) { if (!Store.doc.objects[id]) { Store.sel.delete(id); } }
    Render.pruneImages();
    if (Search.active) { Search.update(true); }
    Chrome.sync();
    Render.request();
    App.updateStatus();
    Store.scheduleSave();
    if (label) { Chrome.toast((dir === 'undo' ? 'Undo: ' : 'Redo: ') + label, 1100); }
  };

  App.onDocEdited = function () {
    if (!Store.doc) { return; }
    Render.pruneImages();
    Chrome.sync();
    Render.request();
    App.updateStatus();
  };

  App.onBoardReplaced = function () {
    AI.disconnect();
    if (Tabs.prefs.theme) ui().theme=Tabs.prefs.theme;
    if (Editor.cur) {
      const ta = Editor.cur.ta;
      Editor.cur = null;
      App.editing = null;
      try { ta.remove(); } catch (e) { /* ignore */ }
    }
    App.draft = null; App.hoverCardId = null; App.dragMode = null; App.pendingNewId = null;
    if (Search.active) { Search.close(true); }
    Theme.apply(ui().theme === 'dark' ? 'dark' : 'light');
    App.cursor = { x: 0, y: 0 };
    Tools.applyTool(ui().tool || 'select');
    Chrome.retheme();
    Chrome.sync();
    App.refreshTitle();
    if (window.Tabs && Tabs.render) { Tabs.render(); }
    Render.pruneImages();
    Render.request();
    App.updateStatus();
  };

  App.resetZoom = function () {
    if (!Store.doc) { return; }
    const cam = Store.doc.camera;
    Render.stopAnim();
    cam.zoom = 1;
    Render.clampCam(cam);
    Store.scheduleSave();
    Render.request();
    App.updateStatus();
  };

  /* ============================================================
     import (.ideas.json)
     ============================================================ */
  App.importDoc = function (data) {
    const seed = Store.buildSeed().doc;
    const layers = [];
    const layerIds = new Set();
    const srcLayers = Array.isArray(data && data.layers) ? data.layers : [];
    for (const L of srcLayers) {
      if (!L || typeof L !== 'object') { continue; }
      let id = (typeof L.id === 'string' && L.id) ? L.id : U.uid('L');
      while (layerIds.has(id)) { id = id + '_'; }
      layerIds.add(id);
      const name = (L.name == null ? '' : String(L.name)).trim().slice(0, 40) || 'Layer';
      layers.push({
        id: id, name: name,
        kind: typeof L.kind === 'string' ? L.kind : 'layer',
        visible: L.visible !== false, locked: !!L.locked, ...(L.renamed ? {renamed:true} : {})
      });
    }
    if (!layers.length) {
      for (const L of seed.layers) { layers.push(Object.assign({}, L)); layerIds.add(L.id); }
    }
    const activeLayer = layerIds.has(data.activeLayer) ? data.activeLayer : layers[0].id;
    const objects = {};
    let z = 1;
    const srcObjs = (data.objects && typeof data.objects === 'object') ? data.objects : {};
    const connectors = [];
    for (const key in srcObjs) {
      const src = srcObjs[key];
      if (!src || typeof src !== 'object' || typeof src.type !== 'string') { continue; }
      let o;
      try { o = U.deepClone(src); } catch (e) { continue; }
      o.id = (typeof o.id === 'string' && o.id) ? o.id : String(key);
      if (objects[o.id]) { continue; }
      if (!layerIds.has(o.layerId)) { o.layerId = activeLayer; }
      if (typeof o.x !== 'number' || !isFinite(o.x)) { o.x = 0; }
      if (typeof o.y !== 'number' || !isFinite(o.y)) { o.y = 0; }
      if (o.type === 'connector') { connectors.push(o); continue; }
      if (o.type === 'stroke') {
        const pts = Array.isArray(o.points) ? o.points : [];
        o.points = pts.filter((p) => Array.isArray(p) && isFinite(p[0]) && isFinite(p[1])).map((p) => [p[0], p[1]]);
        if (!o.points.length) { continue; }
        if (!isFinite(o.width) || o.width <= 0) { o.width = 3; }
        if (Tools.widthSets[o.kind] == null) { o.kind = 'pen'; }
      } else if (o.type === 'text') {
        o.size = isFinite(o.size) && o.size > 0 ? U.clamp(o.size, 8, 200) : 32;
        o.text = o.text == null ? '' : String(o.text);
        o.width = Number.isFinite(o.width) && o.width > 0 ? o.width : null;
        o.w = null; o.h = null;
        Store.ensureTextDims(o);
      } else if (o.type === 'sticky' || o.type === 'card' || o.type === 'image') {
        if (!(o.w > 0)) { o.w = o.type === 'card' ? 220 : 150; }
        if (!(o.h > 0)) { o.h = o.type === 'card' ? 84 : o.w; }
        if (o.type === 'image' && typeof o.src !== 'string') { continue; }
        if (o.type === 'card') {
          o.title = o.title == null ? '' : String(o.title);
          o.sub = o.sub == null ? '' : String(o.sub);
        } else if (o.type === 'sticky') {
          o.text = o.text == null ? '' : String(o.text);
          const info = Theme.stickyByFill(o.fill);
          if (!o.fill || !U.isHex(o.fill)) { o.fill = info.fill; }
          if (!o.ink || !U.isHex(o.ink)) { o.ink = info.ink; }
          Typography.fit(o);
        }
      } else if (o.type === 'shape') {
        if (o.shape !== 'rect' && o.shape !== 'ellipse' && o.shape !== 'arrow' && o.shape !== 'line') { o.shape = 'rect'; }
        if (o.shape === 'arrow' || o.shape === 'line') {
          if (!isFinite(o.x1) || !isFinite(o.y1) || !isFinite(o.x2) || !isFinite(o.y2)) { continue; }
          delete o.x; delete o.y; delete o.w; delete o.h;
        } else {
          if (!(o.w > 0)) { o.w = 120; }
          if (!(o.h > 0)) { o.h = 80; }
          delete o.x1; delete o.y1; delete o.x2; delete o.y2;
        }
        if (!isFinite(o.width) || o.width <= 0) { o.width = 2.5; }
      } else {
        // unknown object type — keep only if it carries a size so it cannot break the renderer
        if (!(o.w > 0) || !(o.h > 0)) { continue; }
      }
      if (typeof o.z !== 'number' || !isFinite(o.z)) { o.z = z; }
      z = Math.max(z, o.z) + 1;
      objects[o.id] = o;
    }
    for (const c of connectors) {
      if (!objects[c.from] || !objects[c.to] || c.from === c.to) { continue; }
      if (!(typeof c.z === 'number' && isFinite(c.z))) { c.z = 0; }
      objects[c.id] = c;
    }
    const uiSrc = (data.ui && typeof data.ui === 'object') ? data.ui : {};
    const uiNew = Object.assign({}, seed.ui, uiSrc);
    uiNew.theme = uiNew.theme === 'dark' ? 'dark' : 'light';
    uiNew.tool = TOOLS.indexOf(uiNew.tool) >= 0 ? uiNew.tool : 'select';
    delete uiNew.sel;
    const camSrc = (data.camera && typeof data.camera === 'object') ? data.camera : {};
    const camera = {
      x: isFinite(camSrc.x) ? camSrc.x : 0,
      y: isFinite(camSrc.y) ? camSrc.y : 0,
      zoom: (isFinite(camSrc.zoom) && camSrc.zoom > 0.02) ? U.clamp(camSrc.zoom, 0.05, 32) : 1
    };
    const title = (data.title == null ? '' : String(data.title)).trim().slice(0, 60) || 'Imported board';
    const doc = { version: 1, title: title, layers: layers, activeLayer: activeLayer, objects: objects, camera: camera, ui: uiNew };
    Store.adoptDoc(doc);
    if (Store.ready) { Store.saveNow(); }
    App.onBoardReplaced();
    if (window.Tabs && Tabs.activeId) {
      Tabs.rename(Tabs.activeId, title);
      Tabs.render();
      Tabs.persist();
    }
  };

  /* ============================================================
     showcase scenes (?scene=…)
     ============================================================ */
  function bezierWorld(p0, p1, p2, p3, n) {
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, s = 1 - t;
      const x = s * s * s * p0[0] + 3 * s * s * t * p1[0] + 3 * s * t * t * p2[0] + t * t * t * p3[0];
      const y = s * s * s * p0[1] + 3 * s * s * t * p1[1] + 3 * s * t * t * p2[1] + t * t * t * p3[1];
      const w = W(x, y);
      pts.push([U.round(w.x, 1), U.round(w.y, 1)]);
    }
    return pts;
  }

  function buildPenDoc() {
    const def = Store.buildSeed().doc;
    const layers = [
      { id: 'ink', name: 'Ink', kind: 'pen', visible: true, locked: false },
      { id: 'hl', name: 'Highlight', kind: 'highlight', visible: true, locked: false },
      { id: 'grid', name: 'Grid', kind: 'grid', visible: true, locked: false }
    ];
    const objs = {};
    let z = 1;
    const put = (o) => { o.z = z++; objs[o.id] = o; return o; };

    // soft yellow highlighter swipe
    put({
      id: 'pen_hl', type: 'stroke', layerId: 'hl', kind: 'highlighter',
      points: [[W(360, 668).x, W(360, 668).y], [W(640, 668).x, W(640, 668).y]],
      color: '#F2C14E', width: 3, opacity: 95, straight: true
    });

    // two orange pen doodles
    put({
      id: 'pen_o1', type: 'stroke', layerId: 'ink', kind: 'pen',
      points: bezierWorld([840, 700], [900, 640], [980, 740], [1050, 680], 18),
      color: 'pal:1', width: 7, opacity: 100, straight: false
    });
    put({
      id: 'pen_o2', type: 'stroke', layerId: 'ink', kind: 'pen',
      points: bezierWorld([840, 760], [920, 720], [980, 800], [1070, 750], 18),
      color: 'pal:1', width: 7, opacity: 100, straight: false
    });

    // black ink: a wobbly stroke that settles into a straight line
    put({
      id: 'pen_ink', type: 'stroke', layerId: 'ink', kind: 'pen',
      points: bezierWorld([380, 560], [470, 548], [520, 566], [600, 552], 20),
      color: 'text', width: 5, opacity: 100, straight: false
    });

    const u = Object.assign({}, def.ui, {
      tool: 'pen', colorIdx: 5, customColor: null, widthIdx: 2, snap: true,
      fillIdx: 0, textColorRef: 'pal:1', textBold: true, activeLayer: 'ink'
    });
    return {
      version: 1, title: 'Launch', layers: layers, activeLayer: 'ink', objects: objs,
      camera: { x: 0, y: 0, zoom: 1 }, ui: u
    };
  }

  function afterPenScene() {
    const o = { id: 'pen_draft', type: 'stroke', layerId: 'ink', kind: 'pen', points: [], color: 'text', width: 5, opacity: 100, straight: true };
    const p0 = W(600, 552), p1 = W(980, 520);
    const g0 = W(380, 560), g1 = W(1004, 518);
    App.draft = {
      kind: 'stroke', o: o, held: true,
      p0: [p0.x, p0.y], p1: [p1.x, p1.y],
      g0: [g0.x, g0.y], g1: [g1.x, g1.y]
    };
    App.dragMode = 'stroke';
    const hint = U.$('#hint');
    if (hint) {
      hint.classList.remove('hidden', 'progress');
      hint.classList.add('done');
      U.$('#hintText').textContent = 'Drag to adjust endpoint';
      hint.style.left = '700px';
      hint.style.top = '414px';
      hint.style.transform = 'none';
      hint.style.width = '250px';
      hint.style.height = '44px';
      hint.style.padding = '0';
      hint.style.borderRadius = '22px';
      hint.style.justifyContent = 'center';
      hint.style.fontSize = '17.3px';
      const ring = hint.querySelector('.hint-ring');
      if (ring) { ring.style.display = 'none'; }
    }
    App.setCursorPos(640, 210);
    if (App.updateStatus) { App.updateStatus(); }
    Render.request();
  }

  const SCENES = ['search', 'search-empty', 'search-dark', 'collapsed', 'pen', 'dark'];

  function prepareScene(name) {
    if (name === 'search' || name === 'search-empty' || name === 'search-dark') {
      const doc = Search.buildDemoDoc();
      if (name === 'search-dark') { doc.ui.theme = 'dark'; }
      Store.adoptDoc(doc);
      Store.ready = false;
      return () => { Search.open(name === 'search-empty' ? 'pricing' : 'str'); };
    }
    if (name === 'collapsed') {
      const doc = Store.buildSeed().doc;
      doc.ui.leftCollapsed = true;
      doc.ui.rightCollapsed = true;
      Store.adoptDoc(doc);
      Store.ready = false;
      Store.sel.add('seed_t2');
      return null;
    }
    if (name === 'pen') {
      const doc = buildPenDoc();
      Store.adoptDoc(doc);
      Store.ready = false;
      return afterPenScene;
    }
    if (name === 'dark') {
      const doc = Store.buildSeed().doc;
      doc.ui.theme = 'dark';
      Store.adoptDoc(doc);
      Store.ready = false;
      Store.sel.add('seed_t2');
      return null;
    }
    return null;
  }

  /* ============================================================
     keyboard / clipboard
     ============================================================ */
  function isTypingTarget(t) {
    if (!t || !t.tagName) { return false; }
    const tag = t.tagName;
    return (tag === 'INPUT' && t.type !== 'range') || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }

  function onKeyDown(e) {
    if (window.Chrome && Chrome.isModalOpen && Chrome.isModalOpen()) { return; }
    if (Editor.cur) { return; }
    if (isTypingTarget(e.target)) { return; }
    if (!Store.doc) { return; }
    if (e.isComposing || e.defaultPrevented || e.altKey) { return; }
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) { return; }
    const key = e.code === 'BracketLeft' ? '[' : e.code === 'BracketRight' ? ']' : e.key;
    // Physical positions keep shortcuts consistent across Latin and Cyrillic layouts.
    const letter = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : '';
    const lower = letter ? letter.toLowerCase() : key;
    const mod = e.ctrlKey || e.metaKey;

    if (App.dragMode && mod) { e.preventDefault(); return; }
    if (mod && (lower === 'k' || lower === 'f')) {
      e.preventDefault();
      if (!Search.active) { Search.open(); }
      else {
        const inp = U.$('#searchInput');
        try { inp.focus(); inp.select(); } catch (err) { /* ignore */ }
      }
      return;
    }

    if (key === 'Escape' && document.body.classList.contains('focus-mode')) { Workspace.focus();return; }
    if (key === 'Escape') {
      if (App.closePopovers()) { e.preventDefault(); return; }
      if (Search.active) { e.preventDefault(); Search.close(true); return; }
      if (e.target && e.target.blur && e.target.tagName === 'INPUT') { e.target.blur(); }
      if (Store.sel.size) { Store.sel.clear(); App.refreshSelectionUI(); e.preventDefault(); }
      return;
    }

    if (Search.active) { return; }
    if (key === 'F1' && !mod && !App.dragMode) {
      e.preventDefault();
      if (!e.repeat) { Chrome.openShortcuts(); }
      return;
    }
    if (!App.dragMode && !Search.active && Workspace.shortcut(e)) return;
    if (mod) {
      if (e.repeat && ['t', 'w', 's', 'o', 'b', 'i', 'u'].includes(lower)) { e.preventDefault(); return; }
      if (lower === 's' || lower === 'o') {
        e.preventDefault();
        App.closePopovers();
        if (lower === 'o') { Chrome.importBoard(); }
        else if (e.shiftKey) { Chrome.exportPNG(); }
        else { Chrome.exportBoard(); }
        return;
      }
      if (Chrome.textShortcut(e)) { return; }
      if (window.Tabs) {
        if (lower === 't') {
          e.preventDefault();
          const b = Tabs.newBoard();
          if (b) { Chrome.toast('New board — “' + b.title + '”', 1400); }
          return;
        }
        if (lower === 'w') {
          e.preventDefault();
          if (Tabs.activeId) { Tabs.close(Tabs.activeId); }
          return;
        }
        if (key === 'Tab') {
          e.preventDefault();
          Tabs.cycle(e.shiftKey ? -1 : 1);
          return;
        }
        if (/^[1-8]$/.test(key) && !e.altKey) {
          const b = Tabs.boards[parseInt(key, 10) - 1];
          if (b) { e.preventDefault(); Tabs.activate(b.id); return; }
        }
      }
      if (lower === 'z') { e.preventDefault(); if (e.shiftKey) { Store.redo(); } else { Store.undo(); } return; }
      if (lower === 'y') { e.preventDefault(); Store.redo(); return; }
      if (lower === 'c') { e.preventDefault(); Tools.copySelection(); return; }
      if (lower === 'x') { e.preventDefault(); Tools.cutSelection(); return; }
      if (lower === 'v') { return; /* the paste event does the work */ }
      if (lower === 'd') { e.preventDefault(); Tools.duplicate(); return; }
      if (lower === 'a') { e.preventDefault(); Tools.selectAll(); return; }
      if (lower === '0') { e.preventDefault(); App.resetZoom(); return; }
      if (lower === '=' || lower === '+') { e.preventDefault(); Render.zoomBy(1.2); return; }
      if (lower === '-') { e.preventDefault(); Render.zoomBy(1 / 1.2); return; }
      if (key === "'" || e.code === 'Quote') {
        e.preventDefault();
        Store.doc.ui.showGrid = !Store.doc.ui.showGrid;
        Store.scheduleSave();
        Render.request();
        Chrome.toast(Store.doc.ui.showGrid ? 'Grid shown' : 'Grid hidden', 1100);
        return;
      }
      return;
    }

    if (e.repeat && !key.startsWith('Arrow') && key !== 'Backspace' && key !== 'Delete') { return; }

    // F2 — rename the active board (tab)
    if (key === 'F2') {
      e.preventDefault();
      if (window.Tabs && Tabs.beginRename) { Tabs.beginRename(Tabs.activeId); }
      return;
    }

    // [ and ] — slide the tool rail / layers panel away and back
    if (key === '[' || key === ']') {
      e.preventDefault();
      const u = Store.doc.ui;
      if (key === '[') { u.leftCollapsed = !u.leftCollapsed; } else { u.rightCollapsed = !u.rightCollapsed; }
      Store.scheduleSave(); Chrome.sync(); Render.request();
      const isLeft = key === '[';
      const collapsed = isLeft ? u.leftCollapsed : u.rightCollapsed;
      const what = isLeft ? 'Tools' : 'Panels';
      Chrome.toast(collapsed ? what + ' hidden — press ' + key + ' or the edge handle to bring back' : what + ' shown', 1500);
      return;
    }

    // Shift+1 — zoom to fit
    if (e.shiftKey && (key === '!' || e.code === 'Digit1')) { e.preventDefault(); Render.zoomToFit(true); return; }

    // Enter — edit the selected object
    if (key === 'Enter') {
      if (Store.sel.size === 1) {
        const id = Array.from(Store.sel)[0];
        const o = Store.doc.objects[id];
        if (o && !Store.isLocked(o)) {
          if (o.type === 'card') { e.preventDefault(); Tools.editObject(id, 'title'); }
          else if (o.type === 'text' || o.type === 'sticky') { e.preventDefault(); Tools.editObject(id, 'text'); }
        }
      }
      return;
    }

    // Delete / Backspace — remove selection
    if (key === 'Delete' || key === 'Backspace') {
      if (Store.sel.size) { e.preventDefault(); Tools.deleteSelection(); }
      return;
    }

    // Arrows — nudge selection
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'ArrowUp' || key === 'ArrowDown') {
      if (Search.active || !Store.sel.size) { return; }
      const step = e.shiftKey ? 10 : 1;
      const dx = key === 'ArrowLeft' ? -step : (key === 'ArrowRight' ? step : 0);
      const dy = key === 'ArrowUp' ? -step : (key === 'ArrowDown' ? step : 0);
      e.preventDefault();
      Tools.nudge(dx, dy);
      return;
    }

    if (e.shiftKey) { return; }
    const tool = TOOLS.find((name) => toolKeys[name] === letter);
    if (tool) {
      e.preventDefault();
      Tools.holdTool(e.code, tool);
    }
  }

  function onPaste(e) {
    if (Editor.cur || isTypingTarget(e.target) || Search.active || Chrome.isModalOpen() || App.dragMode) { return; }
    if (!Store.doc) { return; }
    if (Tools.pasteImageFromClipboard(e)) { e.preventDefault(); return; }
    if (Tools.paste()) { e.preventDefault(); }
  }

  function bindKeys() {
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('paste', onPaste);
    window.addEventListener('beforeunload', e => {
      if (Editor.cur) { Editor.commit(); }
      if (Store.ready && !Store.saveNow() && !Tabs.allowExit) {
        e.preventDefault(); e.returnValue = false;
        Workspace.unsaved();
      }
    });
  }

  /* ============================================================
     boot
     ============================================================ */
  function boot() {
    const params = new URLSearchParams(location.search);
    const sceneParam = (params.get('scene') || '').toLowerCase();
    const snap = location.hash === '#snap';
    App.snapMode = snap;
    App.scene = sceneParam;
    let post = null;

    let demoMode = false, loaded = false, library;
    if (sceneParam && SCENES.indexOf(sceneParam) >= 0) {
      // scene docs never touch localStorage
      Store.ready = false;
      demoMode = true;
      post = prepareScene(sceneParam);
      Theme.apply(Store.doc.ui.theme === 'dark' ? 'dark' : 'light');
    } else if (snap) {
      const doc = Store.buildSeed().doc;
      Store.adoptDoc(doc);
      Store.ready = false;
      demoMode = true;
      Store.sel.add('seed_t2');
      Theme.apply('light');
    } else {
      library = Tabs.projectIO('load');
      if (library.data) Store.adoptDoc(Tabs.blankDoc());
      else loaded = Store.load();
      Theme.apply(Store.doc.ui.theme === 'dark' ? 'dark' : 'light');
      if (!loaded && !library.data) { Store.adoptDoc(Tabs.blankDoc()); }
      Store.ready = true;
    }

    Render.init();
    Tooltip.init();
    Chrome.init();
    Tools.init();
    Search.init();
    if (window.Tabs) {
      if (demoMode) {
        Tabs.initDemo();
        Tabs.init();
      } else {
        Store.onPersist = () => Tabs.persist();
        Tabs.load(loaded,library);
        Tabs.init();
        Tabs.persist();
      }
    }
    loadKeys();
    Workspace.init();
    bindKeys();

    App.refreshTitle();
    App.updateStatus();
    Render.request();
    if (post) { post(); }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
