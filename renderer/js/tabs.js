/* ============================================================
   tabs.js — several boards in one window, browser-style tabs in
   the custom title bar. Boards live in localStorage as a set;
   the active board is mirrored to the legacy single-doc key.
   ============================================================ */
(function () {
  const BOARDS_KEY = 'ideas.boards.v1';
  const MAX_BOARDS = 8;
  const DEMO_TABS = ['Research', 'Moodboard'];

  const Tabs = {
    boards: [],
    activeId: null,
    demo: false,
    _persistWarned: false,
    _renaming: null
  };

  function cleanDoc(doc) { return JSON.parse(JSON.stringify(doc)); }

  function blankDoc(title) {
    const seed = Store.buildSeed().doc;
    const u = Object.assign({}, seed.ui);
    u.theme = Theme.name === 'dark' ? 'dark' : 'light';
    u.tool = 'select';
    u.leftCollapsed = !!(Store.doc && Store.doc.ui && Store.doc.ui.leftCollapsed);
    u.rightCollapsed = !!(Store.doc && Store.doc.ui && Store.doc.ui.rightCollapsed);
    u.snap = true;
    u.showGrid = true;
    return {
      version: 1, title: title || 'Untitled',
      layers: seed.layers.map((L) => Object.assign({}, L)),
      activeLayer: seed.layers[1] ? seed.layers[1].id : seed.layers[0].id,
      objects: {}, camera: { x: 0, y: 0, zoom: 1 }, ui: u
    };
  }

  function defaultUi(data) {
    const seed = Store.buildSeed().doc;
    const d = Object.assign({}, blankDoc('Untitled'), data || {});
    d.ui = Object.assign({}, seed.ui, (data && data.ui) || {});
    d.camera = Object.assign({ x: 0, y: 0, zoom: 1 }, (data && data.camera) || {});
    return d;
  }

  function glyph() {
    return '<svg viewBox="0 0 30 30" width="14" height="14" aria-hidden="true"><rect x="0" y="0" width="30" height="30" rx="9" fill="currentColor" opacity=".22"></rect><path d="M8 23 C12 9 18 23 22 10" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"></path></svg>';
  }

  function esc(s) { return U.escapeHtml(String(s == null ? '' : s)); }

  /* ---------------- persistence ---------------- */
  Tabs.syncCurrent = function () {
    if (!Store.doc || !Tabs.activeId) { return; }
    const b = Tabs.boards.find((x) => x.id === Tabs.activeId);
    if (!b) { return; }
    b.title = Store.doc.title || 'Untitled';
    // Store.serialize() already returns a detached top-level snapshot; keeping the
    // live object maps avoids a second full deep-copy of (possibly megabyte) boards
    // on every autosave. Stashed boards stay stable because Store.adoptDoc() swaps
    // in a fresh document for the next board.
    if (Tabs._renaming !== b.id) { b.doc = Store.serialize(); }
  };

  Tabs.persist = function () {
    if (Tabs.demo) { return; }
    Tabs.syncCurrent();
    try {
      const out = {
        v: 1,
        active: Tabs.activeId,
        boards: Tabs.boards.map((b) => ({ id: b.id, title: b.title, doc: b.doc }))
      };
      localStorage.setItem(BOARDS_KEY, JSON.stringify(out));
    } catch (e) {
      if (!Tabs._persistWarned) {
        Tabs._persistWarned = true;
        if (window.Chrome && Chrome.toast) { Chrome.toast('Storage is full — this board is kept in memory only', 2600); }
      }
    }
  };

  Tabs.load = function () {
    Tabs.demo = false;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(BOARDS_KEY) || 'null'); } catch (e) { saved = null; }
    if (saved && saved.v === 1 && Array.isArray(saved.boards) && saved.boards.length) {
      const seen = new Set();
      for (const b of saved.boards) {
        if (!b || typeof b !== 'object' || !b.doc || !b.doc.objects || !b.doc.layers) { continue; }
        let id = (typeof b.id === 'string' && b.id) ? b.id : U.uid('B');
        while (seen.has(id)) { id = U.uid('B'); }
        seen.add(id);
        Tabs.boards.push({
          id: id,
          title: (typeof b.title === 'string' && b.title.trim()) ? b.title.trim().slice(0, 40) : 'Untitled',
          doc: defaultUi(b.doc)
        });
      }
      if (Tabs.boards.length) {
        Tabs.activeId = Tabs.boards.some((b) => b.id === saved.active) ? saved.active : Tabs.boards[0].id;
        const cur = Tabs.boards.find((b) => b.id === Tabs.activeId);
        // the active board is loaded fresh from the single-doc key by Store.load()
        cur.title = Store.doc.title || cur.title;
        cur.doc = cleanDoc(Store.serialize());
        Tabs.render();
        return;
      }
    }
    Tabs.boards = [{ id: U.uid('B'), title: Store.doc.title || 'Untitled', doc: cleanDoc(Store.serialize()) }];
    Tabs.activeId = Tabs.boards[0].id;
    Tabs.render();
  };

  Tabs.initDemo = function () {
    Tabs.demo = true;
    const id1 = 'B_demo_1', id2 = 'B_demo_2', id3 = 'B_demo_3';
    Tabs.boards = [
      { id: id1, title: Store.doc.title || 'Launch', doc: null },
      { id: id2, title: DEMO_TABS[0], doc: null },
      { id: id3, title: DEMO_TABS[1], doc: null }
    ];
    Tabs.activeId = id1;
    Tabs.render();
  };

  /* ---------------- switching ---------------- */
  Tabs.stash = function () {
    if (!Store.doc || !Tabs.activeId) { return; }
    if (Tabs.demo) { return; }
    Tabs.syncCurrent();
  };

  Tabs.activate = function (id) {
    if (!id || id === Tabs.activeId) { return; }
    const next = Tabs.boards.find((b) => b.id === id);
    if (!next) { return; }
    if (!Tabs.demo) {
      Tabs.syncCurrent();
      if (!next.doc) { next.doc = blankDoc(next.title); }
      Store.adoptDoc(cleanDoc(next.doc));
      // active board in localStorage is mirrored by Store
      Tabs.activeId = id;
      Store.ready = true;
      if (App.onBoardReplaced) { App.onBoardReplaced(); }
      if (App.importDoc) { /* not used here: doc is already valid */ }
      if (Store.doc.ui && Store.doc.ui.tool) { Tools.applyTool(Store.doc.ui.tool); }
      Store.saveNow();   // persists both keys via Store.onPersist -> Tabs.persist
    } else {
      Tabs.activeId = id;
      Tabs.render();
    }
    Tabs.render();
  };

  Tabs.cycle = function (dir) {
    if (Tabs.boards.length < 2) { return; }
    const i = Tabs.boards.findIndex((b) => b.id === Tabs.activeId);
    const n = Tabs.boards.length;
    const j = ((i + dir) % n + n) % n;
    Tabs.activate(Tabs.boards[j].id);
  };

  Tabs.newBoard = function (opts) {
    if (Tabs.boards.length >= MAX_BOARDS) {
      if (window.Chrome && Chrome.toast) { Chrome.toast('Up to ' + MAX_BOARDS + ' boards at once — close one first', 2200); }
      return null;
    }
    const o = opts || {};
    if (!Tabs.demo) { Tabs.stash(); }
    // unique title
    let n = 1;
    const used = new Set(Tabs.boards.map((b) => b.title));
    let title = 'Untitled';
    if (used.has(title)) { while (used.has('Untitled ' + (++n))) { /* find free */ } title = 'Untitled ' + n; }
    const doc = blankDoc(title);
    if (o.theme) { doc.ui.theme = o.theme; }
    const board = { id: U.uid('B'), title: title, doc: doc };
    const at = Tabs.boards.findIndex((b) => b.id === Tabs.activeId);
    Tabs.boards.splice(at >= 0 ? at + 1 : Tabs.boards.length, 0, board);
    if (Tabs.demo) {
      Tabs.activeId = board.id;
      Tabs.render();
      return board;
    }
    Tabs.activeId = board.id;
    Store.adoptDoc(cleanDoc(doc));
    Store.ready = true;
    if (App.onBoardReplaced) { App.onBoardReplaced(); }
    if (Store.doc.ui && Store.doc.ui.tool) { Tools.applyTool(Store.doc.ui.tool); }
    if (Tabs._onNewBoard) { /* noop */ }
    Tabs.render();
    Store.saveNow();
    return board;
  };

  Tabs.duplicate = function (id) {
    if (Tabs.boards.length >= MAX_BOARDS) {
      if (window.Chrome && Chrome.toast) { Chrome.toast('Up to ' + MAX_BOARDS + ' boards at once — close one first', 2200); }
      return null;
    }
    if (!Tabs.demo && id === Tabs.activeId) { Tabs.syncCurrent(); }
    const src = Tabs.boards.find((b) => b.id === id);
    if (!src) { return null; }
    const copy = { id: U.uid('B'), title: (src.title + ' copy').slice(0, 40), doc: src.doc ? cleanDoc(src.doc) : blankDoc(src.title) };
    copy.doc.title = copy.title;
    const at = Tabs.boards.findIndex((b) => b.id === id);
    Tabs.boards.splice(at + 1, 0, copy);
    Tabs.render();
    if (!Tabs.demo) { Tabs.activate(copy.id); } else { Tabs.persist(); }
    return copy;
  };

  Tabs.close = function (id) {
    const idx = Tabs.boards.findIndex((b) => b.id === id);
    if (idx < 0) { return; }
    if (!Tabs.demo && id === Tabs.activeId) { Tabs.syncCurrent(); }
    const wasActive = id === Tabs.activeId;
    if (Tabs.boards.length === 1) {
      // never leave the window without a board: recycle the last tab into a fresh one
      const old = Tabs.boards[0];
      const fresh = blankDoc('Untitled');
      old.title = 'Untitled'; old.doc = fresh;
      Tabs._renaming = null;
      if (!Tabs.demo) {
        Store.adoptDoc(cleanDoc(fresh));
        Store.ready = true;
        if (App.onBoardReplaced) { App.onBoardReplaced(); }
        Store.saveNow();
      }
      Tabs.render();
      if (window.Chrome && Chrome.toast) { Chrome.toast('New blank board', 1300); }
      return;
    }
    Tabs.boards.splice(idx, 1);
    if (wasActive) {
      const next = Tabs.boards[Math.min(idx, Tabs.boards.length - 1)];
      Tabs.activeId = null;
      const target = next.id;
      Tabs.activeId = id; // so activate() sees a change
      Tabs.activate(target);
      return;
    }
    Tabs.render();
    Tabs.persist();
  };

  Tabs.rename = function (id, title) {
    const b = Tabs.boards.find((x) => x.id === id);
    const v = String(title == null ? '' : title).trim().slice(0, 40);
    if (!b || !v) { return; }
    b.title = v;
    if (id === Tabs.activeId && Store.doc) {
      Store.doc.title = v;
      if (App.refreshTitle) { App.refreshTitle(); }
      // keep the legacy single-doc key in sync right away, so a quick reload never resurrects the old name
      if (Store.ready && Store.saveNow) { Store.saveNow(); }
      else if (Store.scheduleSave) { Store.scheduleSave(); }
    }
    Tabs.render();
    Tabs.persist();
  };

  /* ---------------- inline rename ---------------- */
  Tabs.beginRename = function (id) {
    const bid = id || Tabs.activeId;
    const b = Tabs.boards.find((x) => x.id === bid);
    if (!b) { return; }
    const tabEl = U.$('#tabStrip .tab[data-id="' + bid + '"]');
    if (!tabEl || tabEl.querySelector('.tab-rename')) { return; }
    Tabs._renaming = bid;
    const titleEl = tabEl.querySelector('.tab-title');
    const inp = document.createElement('input');
    inp.className = 'tab-rename';
    inp.value = b.title;
    inp.maxLength = 40;
    inp.spellcheck = false;
    inp.setAttribute('aria-label', 'Board name');
    if (titleEl) { titleEl.style.display = 'none'; tabEl.insertBefore(inp, titleEl); } else { tabEl.appendChild(inp); }
    inp.focus(); inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) { return; }
      done = true;
      Tabs._renaming = null;
      const v = inp.value.trim();
      if (inp.parentNode) { inp.parentNode.removeChild(inp); }
      if (titleEl) { titleEl.style.display = ''; }
      if (commit && v) { Tabs.rename(bid, v); } else { Tabs.render(); }
    };
    inp.addEventListener('pointerdown', (e) => e.stopPropagation());
    inp.addEventListener('click', (e) => e.stopPropagation());
    inp.addEventListener('dblclick', (e) => e.stopPropagation());
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    inp.addEventListener('blur', () => finish(true));
  };

  /* ---------------- render ---------------- */
  Tabs.render = function () {
    const strip = U.$('#tabStrip');
    if (!strip) { return; }
    let html = '';
    for (const b of Tabs.boards) {
      const act = b.id === Tabs.activeId;
      const title = b.title || 'Untitled';
      html += '<div class="tab' + (act ? ' active' : '') + '" role="tab" aria-selected="' + (act ? 'true' : 'false') + '" data-id="' + esc(b.id) + '" data-tip="' + esc(title) + '" data-desc="' + (act ? 'Active board — double-click to rename' : 'Click to switch to this board') + '" data-tip-pos="bottom">' +
        '<span class="tab-glyph">' + glyph() + '</span>' +
        '<span class="tab-title">' + esc(title) + '</span>' +
        '<button class="tab-close" tabindex="-1" data-tip="Close board" data-keys="Ctrl W" data-tip-pos="bottom" aria-label="Close board">' +
        '<svg viewBox="0 0 12 12" width="10" height="10"><path d="M2.4 2.4 L9.6 9.6 M9.6 2.4 L2.4 9.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"></path></svg></button>' +
        '</div>';
    }
    strip.innerHTML = html;
    const actEl = strip.querySelector('.tab.active');
    if (actEl && actEl.scrollIntoView) {
      try { actEl.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch (e) { /* ignore */ }
    }
  };

  Tabs.tabMenu = function (id, x, y) {
    const b = Tabs.boards.find((o) => o.id === id);
    if (!b) { return; }
    if (App.showMenu) {
      App.showMenu([
        { label: 'Rename board…', action: () => Tabs.beginRename(id) },
        { label: 'Duplicate board', action: () => Tabs.duplicate(id) },
        { sep: true },
        { label: 'Close board', k: 'Ctrl W', danger: true, action: () => Tabs.close(id) }
      ], x, y);
    }
  };

  Tabs.init = function () {
    const strip = U.$('#tabStrip');
    const add = U.$('#tabAddBtn');
    if (add) {
      add.addEventListener('click', () => {
        const b = Tabs.newBoard();
        if (b) { if (window.Chrome && Chrome.toast) { Chrome.toast('New board — “' + b.title + '”', 1400); } }
      });
    }
    if (strip) {
      strip.addEventListener('click', (e) => {
        const closeBtn = e.target.closest ? e.target.closest('.tab-close') : null;
        const tab = e.target.closest ? e.target.closest('.tab') : null;
        if (!tab) { return; }
        const id = tab.getAttribute('data-id');
        if (closeBtn) { e.stopPropagation(); Tabs.close(id); return; }
        Tabs.activate(id);
      });
      strip.addEventListener('dblclick', (e) => {
        const tab = e.target.closest ? e.target.closest('.tab') : null;
        if (!tab || (e.target.closest && e.target.closest('.tab-close'))) { return; }
        Tabs.beginRename(tab.getAttribute('data-id'));
      });
      strip.addEventListener('auxclick', (e) => {
        if (e.button !== 1) { return; }
        const tab = e.target.closest ? e.target.closest('.tab') : null;
        if (tab) { e.preventDefault(); Tabs.close(tab.getAttribute('data-id')); }
      });
      strip.addEventListener('contextmenu', (e) => {
        const tab = e.target.closest ? e.target.closest('.tab') : null;
        if (!tab) { return; }
        e.preventDefault();
        Tabs.tabMenu(tab.getAttribute('data-id'), e.clientX, e.clientY);
      });
      strip.addEventListener('wheel', (e) => {
        if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) { return; }
        strip.scrollLeft += e.deltaY;
        e.preventDefault();
      }, { passive: false });
    }
    Tabs.render();
  };

  window.Tabs = Tabs;
})();
