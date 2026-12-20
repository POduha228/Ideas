/* Open tabs and closed projects share a single, versioned library. */
(function () {
  const BOARDS_KEY = 'ideas.boards.v1';
  const MAX_BOARDS = 8;
  const DEMO_TABS = ['Research', 'Moodboard'];

  const Tabs = {
    boards: [],
    activeId: null,
    demo: false,
    closed: [], prefs: {}, saveFailed: false,
    _renaming: null
  };

  const untitled=()=>I18n.ru()?'Без названия':'Untitled';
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
    u.textColorRef = 'pal:0';
    u.brushes = {
      pen: { colorIdx: 0, widthIdx: 1, opacity: 100 },
      marker: { colorIdx: 4, widthIdx: 1, opacity: 100 },
      highlighter: { colorIdx: 2, widthIdx: 1, opacity: 100 }
    };
    return {
      version: 1, title: title || untitled(),
      layers: seed.layers.map((L) => Object.assign({}, L)),
      activeLayer: seed.layers[1] ? seed.layers[1].id : seed.layers[0].id,
      objects: {}, camera: { x: 0, y: 0, zoom: 1 }, ui: u
    };
  }

  Tabs.blankDoc = blankDoc;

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
    b.doc = Store.serialize();
  };

  Tabs.projectIO = function (op,arg) {
    try {
      if (window.desktop?.projects) return window.desktop.projects(op,arg);
      if (op === 'load') return {ok:true,data:JSON.parse(localStorage.getItem('ideas.library.v2') || 'null')};
      if (op === 'save') { localStorage.setItem('ideas.library.v2',arg); return {ok:true}; }
    } catch (e) { return {ok:false,error:e.message}; }
    return {ok:false};
  };

  Tabs.persist = function () {
    if (Tabs.demo || !Tabs.activeId) return true;
    Tabs.syncCurrent();
    const snapshot = {v:2, active:Tabs.activeId, boards:Tabs.boards, closed:Tabs.closed, prefs:Tabs.prefs};
    let result;
    try { result = Tabs.projectIO('save',JSON.stringify(snapshot)); } catch {}
    Tabs.saveFailed = !result?.ok;
    U.$('#saveWarning').hidden = !Tabs.saveFailed;
    return !Tabs.saveFailed;
  };

  Tabs.load = function (hasActiveDoc,source) {
    Tabs.demo = false;
    const saved = source.data;
    if (saved) {
      Tabs.boards = saved.boards;
      Tabs.closed = saved.closed;
      Tabs.activeId = saved.active;
      Tabs.prefs = saved.prefs || {};
      Tabs.recovered = source.recovered;
    } else {
      let legacy;
      try { legacy = JSON.parse(localStorage.getItem(BOARDS_KEY)); } catch {}
      const rows = Array.isArray(legacy?.boards) ? legacy.boards : [];
      const now = Date.now();
      for (const b of rows) {
        if (!b?.doc?.objects || !b.doc.layers?.length) continue;
        const id = typeof b.id==='string' && b.id && !Tabs.boards.some(x=>x.id===b.id) ? b.id : U.uid('B');
        const doc = defaultUi(b.doc);
        doc.title = b.title || doc.title || untitled();
        Tabs.boards.push({id,title:doc.title,doc,recent:now});
      }
      if (!Tabs.boards.length) {
        Tabs.boards.push({id:U.uid('B'),title:Store.doc.title,doc:Store.serialize(),recent:now});
      }
      const selected = Tabs.boards.find(b=>b.id===legacy?.active) || Tabs.boards[0];
      Tabs.activeId = selected.id;
      // A stale active id must never overwrite another board during migration.
      if (hasActiveDoc && !Tabs.boards.some(b=>b.doc.title===Store.doc.title &&
          JSON.stringify(b.doc.objects)===JSON.stringify(Store.doc.objects) &&
          JSON.stringify(b.doc.layers)===JSON.stringify(Store.doc.layers))) {
        Tabs.closed.push({id:U.uid('B'),title:Store.doc.title,doc:Store.serialize(),recent:now});
        Tabs.recovered = true;
      }
    }
    const current = Tabs.boards.find(b=>b.id===Tabs.activeId);
    Store.adoptDoc(cleanDoc(current.doc));
    App.onBoardReplaced();
    Tabs.render();
  };

  Tabs.reopen = function (board, copy=false) {
    if (Tabs.boards.length >= MAX_BOARDS) { Chrome.toast('Close a tab first'); return false; }
    const restored = copy ? {...cleanDoc(board),id:U.uid('B')} : board;
    if (!copy) Tabs.closed = Tabs.closed.filter(b=>b.id!==board.id);
    Tabs.boards.push(restored);
    Tabs.activate(restored.id);
    return true;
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
      next.recent = Date.now();
      Tabs.activeId = id;
      Store.ready = true;
      if (App.onBoardReplaced) { App.onBoardReplaced(); }
      if (App.importDoc) { /* not used here: doc is already valid */ }
      Store.saveNow();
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
    const used = new Set([...Tabs.boards,...Tabs.closed].map((b) => b.title));
    let title = untitled();
    while (used.has(title)) title = untitled() + ' ' + (++n);
    const doc = blankDoc(title);
    if (o.theme) { doc.ui.theme = o.theme; }
    const board = { id: U.uid('B'), title, doc, recent: Date.now() };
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
    const copy = { id: U.uid('B'), title: (src.title + (I18n.ru()?' · копия':' copy')).slice(0, 40), doc: src.doc ? cleanDoc(src.doc) : blankDoc(src.title) };
    copy.doc.title = copy.title;
    const at = Tabs.boards.findIndex((b) => b.id === id);
    Tabs.boards.splice(at + 1, 0, copy);
    Tabs.render();
    if (!Tabs.demo) { Tabs.activate(copy.id); } else { Tabs.persist(); }
    return copy;
  };

  Tabs.close = function (id) {
    const board = Tabs.boards.find((b) => b.id === id);
    if (!board) { return; }
    const doc = id === Tabs.activeId ? Store.doc : board.doc;
    if (!Tabs.demo && doc && Object.keys(doc.objects).length) {
      Chrome.confirmClose(board.title, () => closeBoard(id));
    } else { closeBoard(id); }
  };

  function closeBoard(id) {
    const idx = Tabs.boards.findIndex((b) => b.id === id);
    if (idx < 0) { return; }
    if (!Tabs.demo && id === Tabs.activeId) { Tabs.syncCurrent(); }
    const wasActive = id === Tabs.activeId;
    const closing = Tabs.boards[idx];
    if (!Tabs.demo && closing.doc && (Object.keys(closing.doc.objects).length || !['Untitled','Без названия'].includes(closing.title))) {
      Tabs.closed.unshift({...closing,recent:Date.now()});
    }
    if (Tabs.boards.length === 1) {
      // never leave the window without a board: recycle the last tab into a fresh one
      const old = Tabs.boards[0];
      const fresh = blankDoc();
      if (!Tabs.demo) { old.id = Tabs.activeId = U.uid('B'); old.recent = Date.now(); }
      old.title = fresh.title; old.doc = fresh;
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
  }

  Tabs.rename = function (id, title) {
    const b = Tabs.boards.find((x) => x.id === id);
    const v = String(title == null ? '' : title).trim().slice(0, 40);
    if (!b || !v) { return; }
    b.title = v;
    if (b.doc) b.doc.title = v;
    if (id === Tabs.activeId && Store.doc) {
      Store.doc.title = v;
      if (App.refreshTitle) { App.refreshTitle(); }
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
