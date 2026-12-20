/* ============================================================
   search.js — canvas search: results popup, filters, highlighting,
   keyboard navigation and camera jump. Mirrors design/lib_search*.ps1
   ============================================================ */
(function () {
  const Search = {
    active: false,
    query: '',
    filter: 'all',
    selected: 0,
    results: [],          // flat list of visible results (badge order)
    groups: [],           // visible groups
    counts: { headings: 0, text: 0, notes: 0 },
    total: 0,
    _all: { headings: [], text: [], notes: [] }
  };

  const DOT = '\u00B7';
  const LQ = '\u201C';
  const RQ = '\u201D';

  const TRY = ['structure', 'raw', 'straighten'];

  const MAG_SVG = '<svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true">' +
    '<circle cx="12.5" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="2.2"></circle>' +
    '<line x1="18" y1="17.5" x2="23.5" y2="23" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"></line></svg>';

  const GLYPH_H = '<span class="g-t">T</span>';
  const GLYPH_T = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">' +
    '<g stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none">' +
    '<line x1="1.5" y1="4" x2="14.5" y2="4"></line><line x1="1.5" y1="8" x2="14.5" y2="8"></line><line x1="1.5" y1="12" x2="9" y2="12"></line></g></svg>';
  const GLYPH_N = '<span class="sp-note-glyph"><i></i><i></i></span>';

  const JUMP_SVG = '<svg viewBox="0 0 14 14" width="13" height="13" aria-hidden="true">' +
    '<path d="M10 3 V7.5 H3.5 M6 5 L3.5 7.5 L6 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

  const ARR_UP = '<svg viewBox="0 0 21 20" width="21" height="20"><path d="M10.5 14.5 V6 M7.5 9 L10.5 6 L13.5 9" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  const ARR_DOWN = '<svg viewBox="0 0 21 20" width="21" height="20"><path d="M10.5 5.5 V14 M7.5 11 L10.5 14 L13.5 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';
  const ARR_ENTER = '<svg viewBox="0 0 21 20" width="21" height="20"><path d="M14.5 6 V10.5 H6.5 M10 7 L6.5 10.5 L10 14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"></path></svg>';

  /* ---------------- text helpers ---------------- */
  function norm(s) { return String(s == null ? '' : s).toLowerCase(); }
  function flat(s) { return String(s == null ? '' : s).replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim(); }
  function hlHtml(s, q) {
    const str = String(s == null ? '' : s);
    const ql = norm(q);
    const i = ql ? str.toLowerCase().indexOf(ql) : -1;
    if (i < 0) { return U.escapeHtml(str); }
    return U.escapeHtml(str.slice(0, i)) + '<mark>' + U.escapeHtml(str.slice(i, i + ql.length)) + '</mark>' + U.escapeHtml(str.slice(i + ql.length));
  }
  function hlFirstHtml(s, n) {
    const str = String(s == null ? '' : s);
    const k = Math.max(0, Math.min(n, str.length));
    return '<mark>' + U.escapeHtml(str.slice(0, k)) + '</mark>' + U.escapeHtml(str.slice(k));
  }

  /* ---------------- matching ---------------- */
  function collect(qRaw) {
    const q = norm(qRaw);
    const out = { headings: [], text: [], notes: [] };
    if (!q) { return out; }
    const cam = Store.doc.camera;
    const objs = Store.doc.objects;
    for (const id in objs) {
      const o = objs[id];
      if (!Store.layerVisible(o.layerId)) { continue; }
      if (o.type === 'card') {
        if (norm(o.title).indexOf(q) >= 0) {
          let n = 0;
          for (const cid in objs) {
            const c = objs[cid];
            if (c.type === 'connector' && (c.from === id || c.to === id)) { n++; }
          }
          const subTxt = n ? (n + (n === 1 ? ' connection' : ' connections')) : 'no connections';
          out.headings.push({ objId: id, field: 'title', group: 'headings', glyph: 'h', title: o.title || '', sub: 'Heading ' + DOT + ' ' + subTxt, _t: o.title || '' });
        }
        if (norm(o.sub).indexOf(q) >= 0) {
          out.text.push({ objId: id, field: 'sub', group: 'text', glyph: 't', title: o.sub || '', sub: 'Text ' + DOT + ' inside card "' + (o.title || 'Untitled') + '"', _t: o.sub || '' });
        }
      } else if (o.type === 'text') {
        if (norm(o.text).indexOf(q) >= 0) {
          const lines = String(o.text || '').split('\n').filter((s) => s.trim().length);
          const b = Store.bbox(o);
          let subTxt;
          if (lines.length > 1) { subTxt = 'Text block ' + DOT + ' ' + lines.length + ' lines'; }
          else {
            const cx = b ? b.x + b.w / 2 : o.x;
            subTxt = 'Text line ' + DOT + ' ' + (cx < cam.x ? 'left column' : 'right column');
          }
          const t = flat(o.text);
          out.text.push({ objId: id, field: 'text', group: 'text', glyph: 't', title: t, sub: subTxt, _t: t });
        }
      } else if (o.type === 'sticky') {
        // demoMatch lets a showcase note match a keyword that is not spelled out in its visible text
        const dm = (typeof o.demoMatch === 'string') ? norm(o.demoMatch) : '';
        const direct = norm(o.text).indexOf(q) >= 0;
        if (direct || (dm && dm.indexOf(q) >= 0)) {
          const st = Theme.stickyByFill(o.fill);
          const t = flat(o.text);
          out.notes.push({ objId: id, field: 'text', group: 'notes', glyph: 'n', title: t, sub: 'Note ' + DOT + ' ' + st.name + ' sticky', _t: t, _k: direct ? t : dm, hlFirst: direct ? 0 : q.length });
        }
      }
    }
    const sortG = (arr) => arr.sort((a, b) => {
      const ta = (a._k || a._t).toLowerCase(), tb = (b._k || b._t).toLowerCase();
      const sa = ta.indexOf(q) === 0 ? 0 : (ta.indexOf(' ' + q) >= 0 ? 1 : 2);
      const sb = tb.indexOf(q) === 0 ? 0 : (tb.indexOf(' ' + q) >= 0 ? 1 : 2);
      if (sa !== sb) { return sa - sb; }
      const ba = Store.bbox(Store.doc.objects[a.objId]), bb = Store.bbox(Store.doc.objects[b.objId]);
      if (ba && bb) {
        if (Math.abs(ba.y - bb.y) > 6) { return ba.y - bb.y; }
        return ba.x - bb.x;
      }
      return 0;
    });
    sortG(out.headings); sortG(out.text); sortG(out.notes);
    return out;
  }

  /* ---------------- rendering the popup ---------------- */
  function glyphHtml(k) { return k === 'h' ? GLYPH_H : (k === 't' ? GLYPH_T : GLYPH_N); }
  function tryChipsHtml() {
    return '<span class="lbl">Try:</span>' + TRY.map((t) => '<button class="chip" data-try="' + t + '">' + t + '</button>').join('');
  }
  function footSimpleHtml() {
    return '<div class="sp-foot-rule"></div><div class="sp-foot"><span class="grp"><span class="kc">Esc</span><b>Close</b></span><span class="right">Search is case-insensitive</span></div>';
  }
  function headerHtml(q, cntText, showChips) {
    return '<div class="sp-head"><div class="sp-line1"><span><span class="pre">Results for </span><span class="q">' + LQ + U.escapeHtml(q) + RQ + '</span></span><span class="cnt">' + cntText + '</span></div>' +
      (showChips === false ? '' : '<div class="sp-chips">' + chipsHtml() + '</div>') + '</div><div class="sp-div"></div>';
  }
  function chipsHtml() {
    const c = Search.counts;
    const defs = [
      { key: 'all', label: 'All', n: Search.total },
      { key: 'headings', label: 'Headings', n: c.headings },
      { key: 'text', label: 'Text', n: c.text },
      { key: 'notes', label: 'Notes', n: c.notes }
    ];
    let h = '';
    for (const d of defs) {
      if (d.key !== 'all' && !d.n) { continue; }
      h += '<button class="sp-chip' + (Search.filter === d.key ? ' on' : '') + '" data-f="' + d.key + '">' + I18n.t(d.label) + ' ' + d.n + '</button>';
    }
    return h;
  }

  function renderIntro() {
    const el = U.$('#searchPopup');
    el.innerHTML =
      '<div class="sp-head"><div class="sp-line1"><span class="q">Search canvas</span><span class="cnt">Type to search</span></div></div><div class="sp-div"></div>' +
      '<div class="sp-empty">' +
      '<div class="sp-empty-ill">' + MAG_SVG + '</div>' +
      '<div class="sp-empty-title">Find anything on your board</div>' +
      '<div class="sp-empty-text">Searches heading titles, text on canvas, and notes<br>as you type. Matches are highlighted on the board.</div>' +
      '<div class="sp-try">' + tryChipsHtml() + '</div>' +
      footSimpleHtml() +
      '</div>';
    I18n.region(el); el.classList.remove('hidden');
  }

  function renderEmpty() {
    const el = U.$('#searchPopup');
    const q = Search.query.trim();
    el.innerHTML = headerHtml(q, '0 results', false) +
      '<div class="sp-empty">' +
      '<div class="sp-empty-ill">' + MAG_SVG + '</div>' +
      '<div class="sp-empty-title">No matches for ' + LQ + U.escapeHtml(q) + RQ + '</div>' +
      '<div class="sp-empty-text">Search looks through heading titles, text on canvas,<br>and notes. Try a shorter word or check the spelling.</div>' +
      '<div class="sp-try">' + tryChipsHtml() + '</div>' +
      footSimpleHtml() +
      '</div>';
    I18n.region(el); el.classList.remove('hidden');
  }

  function renderResults() {
    const el = U.$('#searchPopup');
    const q = Search.query.trim();
    let body = '';
    let idx = 0;
    for (const g of Search.groups) {
      body += '<div class="sp-group"><div class="sp-group-label">' + U.escapeHtml(g.label) + '</div>';
      for (const it of g.items) {
        const i = idx++;
        const sel = i === Search.selected;
        body += '<div class="sp-row' + (sel ? ' sel' : '') + '" data-i="' + i + '">' +
          '<div class="sp-glyph">' + glyphHtml(it.glyph) + '</div>' +
          '<div class="sp-texts"><div class="sp-title">' + (it.hlFirst ? hlFirstHtml(it.title, it.hlFirst) : hlHtml(it.title, q)) + '</div><div class="sp-sub">' + hlHtml(it.sub, q) + '</div></div>' +
          (sel ? '<div class="sp-jump"><span>Jump</span><span class="sp-key">' + JUMP_SVG + '</span></div>' : '') +
          '</div>';
      }
      body += '</div>';
    }
    const foot = '<div class="sp-foot-wrap"><div class="sp-foot-rule"></div><div class="sp-foot">' +
      '<span class="grp"><span class="kc arrow">' + ARR_UP + '</span><span class="kc arrow">' + ARR_DOWN + '</span><b>Navigate</b></span>' +
      '<span class="grp"><span class="kc arrow">' + ARR_ENTER + '</span><b>Jump</b></span>' +
      '<span class="grp"><span class="kc">Esc</span><b>Close</b></span>' +
      '<span class="right">' + Search.total + ' ' + (Search.total === 1 ? 'result' : 'results') + '</span></div></div>';
    el.innerHTML = headerHtml(q, Search.total + ' ' + (Search.total === 1 ? 'result' : 'results')) +
      '<div class="sp-body">' + body + '</div>' + foot;
    I18n.region(el); el.classList.remove('hidden');
  }

  function applyFilter() {
    const all = Search._all || { headings: [], text: [], notes: [] };
    const defs = [
      { key: 'headings', label: 'Headings', items: all.headings },
      { key: 'text', label: 'Text on canvas', items: all.text },
      { key: 'notes', label: 'Notes', items: all.notes }
    ];
    const groups = [];
    for (const d of defs) {
      if (Search.filter !== 'all' && Search.filter !== d.key) { continue; }
      if (!d.items.length) { continue; }
      groups.push({ key: d.key, label: d.label, items: d.items });
    }
    Search.groups = groups;
    Search.results = [];
    for (const g of groups) { for (const it of g.items) { Search.results.push(it); } }
    if (Search.selected >= Search.results.length) { Search.selected = Math.max(0, Search.results.length - 1); }
    if (Search.total === 0) { renderEmpty(); } else { renderResults(); }
    Render.request();
  }

  Search.update = function (keepSel) {
    const inp = U.$('#searchInput');
    Search.query = inp.value;
    const q = Search.query.trim();
    if (!q) {
      Search._all = { headings: [], text: [], notes: [] };
      Search.results = []; Search.groups = [];
      Search.counts = { headings: 0, text: 0, notes: 0 }; Search.total = 0; Search.selected = 0;
      renderIntro();
      Render.request();
      return;
    }
    Search._all = collect(q);
    Search.counts = { headings: Search._all.headings.length, text: Search._all.text.length, notes: Search._all.notes.length };
    Search.total = Search.counts.headings + Search.counts.text + Search.counts.notes;
    if (!keepSel) { Search.selected = 0; }
    applyFilter();
  };

  Search.setFilter = function (f) {
    Search.filter = f;
    Search.selected = 0;
    applyFilter();
  };

  /* ---------------- camera helpers ---------------- */
  function ensureVisible(r) {
    const o = Store.doc.objects[r.objId];
    if (!o) { return; }
    const b = Store.bbox(o);
    if (!b) { return; }
    const cam = Store.doc.camera, z = cam.zoom;
    const vw = Render.vw(), vh = Render.vh();
    const sr = Render.screenRect(b);
    const pad = Render.searchPad(o);
    const rx = sr.x - pad, ry = sr.y - pad, rw = sr.w + pad * 2, rh = sr.h + pad * 2;
    const pop = U.$('#searchPopup').getBoundingClientRect();
    const popL = pop.width ? pop.left : vw / 2 - 280;
    const popR = pop.width ? pop.right : vw / 2 + 280;
    const popB = pop.height ? pop.bottom : 500;
    const m = 18, topM = 78;
    const inside = rx - 12 >= m && ry - 12 >= topM && rx + rw + 12 <= vw - m && ry + rh + 12 <= vh - m;
    const hitsPopup = !(rx + rw + 18 < popL || rx - 18 > popR || ry > popB + 18 || ry + rh < 56);
    if (inside && !hitsPopup) { return; }
    const cxs = rx + rw / 2;
    const leftZone = popL / 2;
    const rightZone = popR + (vw - popR) / 2;
    const targetSx = cxs < vw / 2 ? leftZone : rightZone;
    const targetSy = U.clamp(vh / 2, topM + rh / 2, vh - 44);
    const target = {
      x: b.x + b.w / 2 - (targetSx - vw / 2) / z,
      y: b.y + b.h / 2 - (targetSy - vh / 2) / z,
      zoom: z
    };
    Render.animateCam(target, 260);
  }

  /* ---------------- actions ---------------- */
  Search.open = function (q) {
    const inp = U.$('#searchInput');
    if (!Search.active) {
      Search.active = true;
      document.body.classList.add('search-mode');
    }
    const hint = U.$('#searchHint');
    if (hint) { hint.textContent = 'Esc'; }
    if (q != null) { inp.value = q; Search.filter = 'all'; }
    Search.update();
    try { inp.focus(); const n = inp.value.length; inp.setSelectionRange(n, n); } catch (e) { /* ignore */ }
    if (App.updateStatus) { App.updateStatus(); }
  };

  Search.close = function (clear) {
    const inp = U.$('#searchInput');
    const was = Search.active;
    Search.active = false;
    document.body.classList.remove('search-mode');
    U.$('#searchPopup').classList.add('hidden');
    const hint = U.$('#searchHint');
    if (hint) { hint.textContent = 'Ctrl K'; }
    if (clear) {
      inp.value = '';
      Search.query = ''; Search.filter = 'all';
      Search.results = []; Search.groups = [];
      Search.total = 0; Search.counts = { headings: 0, text: 0, notes: 0 }; Search.selected = 0;
    }
    if (document.activeElement === inp) { inp.blur(); }
    if (was) { Render.request(); }
    if (App.updateStatus) { App.updateStatus(); }
  };

  Search.move = function (delta) {
    const n = Search.results.length;
    if (!n) { return; }
    Search.selected = (Search.selected + delta + n) % n;
    renderResults();
    Render.request();
    ensureVisible(Search.results[Search.selected]);
  };

  Search.jump = function (i) {
    const r = Search.results[i];
    if (!r) { return; }
    const o = Store.doc.objects[r.objId];
    if (!o) { return; }
    const b = Store.bbox(o);
    Search.close(true);
    Store.sel.clear();
    Store.sel.add(r.objId);
    const z = U.clamp(Store.doc.camera.zoom, 0.75, 1.4);
    Render.centerOn(b, z, true, 300);
    if (App.refreshSelectionUI) { App.refreshSelectionUI(); }
  };

  /* ---------------- init ---------------- */
  Search.init = function () {
    App.search = Search;
    const inp = U.$('#searchInput');
    const box = U.$('#searchBox');
    const pop = U.$('#searchPopup');
    const clr = U.$('#searchClear');

    box.addEventListener('pointerdown', (e) => {
      if (e.target === inp) { return; }
      if (e.target === clr || (clr.contains(e.target) && Search.active)) { return; }
      e.preventDefault();
      Search.open();
    });
    inp.addEventListener('focus', () => { if (!Search.active) { Search.open(); } });
    inp.addEventListener('input', () => {
      if (!Search.active) {
        Search.active = true;
        document.body.classList.add('search-mode');
        const hint = U.$('#searchHint');
        if (hint) { hint.textContent = 'Esc'; }
      }
      Search.filter = 'all';
      Search.update();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); Search.close(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); Search.move(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); Search.move(-1); }
      else if (e.key === 'Enter') { e.preventDefault(); if (Search.results.length) { Search.jump(Search.selected); } }
      else if ((e.ctrlKey || e.metaKey) && (e.code === 'KeyK' || e.code === 'KeyF')) { e.preventDefault(); try { inp.select(); } catch (err) { /* ignore */ } }
      else if (e.key === 'Tab') {
        e.preventDefault();
        const keys = ['all'].concat(['headings', 'text', 'notes'].filter((k) => Search.counts[k] > 0));
        let i = keys.indexOf(Search.filter);
        i = (i + (e.shiftKey ? -1 : 1) + keys.length) % keys.length;
        Search.setFilter(keys[i]);
      }
      else { e.stopPropagation(); }
    });
    clr.addEventListener('click', (e) => {
      e.preventDefault(); e.stopPropagation();
      inp.value = '';
      Search.filter = 'all';
      Search.update();
      inp.focus();
    });
    pop.addEventListener('pointerdown', (e) => { e.preventDefault(); });
    pop.addEventListener('click', (e) => {
      const chip = e.target.closest ? e.target.closest('.sp-chip') : null;
      if (chip) { Search.setFilter(chip.getAttribute('data-f')); inp.focus(); return; }
      const row = e.target.closest ? e.target.closest('.sp-row') : null;
      if (row) { Search.jump(parseInt(row.getAttribute('data-i'), 10)); return; }
      const tr = e.target.closest ? e.target.closest('.chip[data-try]') : null;
      if (tr) {
        inp.value = tr.getAttribute('data-try');
        Search.filter = 'all';
        Search.update();
        inp.focus();
      }
    });
    pop.addEventListener('wheel', (e) => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
  };

  /* ---------------- demo board for the search showcase scenes ---------------- */
  Search.buildDemoDoc = function () {
    const W = (dx, dy) => ({ x: dx - 800, y: dy - 500 });
    const layers = [
      { id: 'ink', name: 'Sketch', kind: 'ink', visible: true, locked: false },
      { id: 'notes', name: 'Notes', kind: 'notes', visible: true, locked: false },
      { id: 'grid', name: 'Grid', kind: 'grid', visible: true, locked: false }
    ];
    const objs = {};
    let z = 2;
    const put = (o) => { o.z = z++; objs[o.id] = o; return o; };
    const card = (id, dx, dy, w, h, title, sub) => { const p = W(dx, dy); return put({ id, type: 'card', layerId: 'notes', x: p.x, y: p.y, w, h, title, sub }); };
    const text = (id, dx, dy, t, size, color) => { const p = W(dx, dy); return put({ id, type: 'text', layerId: 'notes', x: p.x, y: p.y, text: t, size, bold: true, italic: false, underline: false, color, font: "'Segoe UI', sans-serif", w: null, h: null }); };
    const sticky = (id, dx, dy, s, fill, t) => { const p = W(dx, dy); const info = Theme.stickyByFill(fill); return put({ id, type: 'sticky', layerId: 'notes', x: p.x, y: p.y, w: s, h: s, text: t, fill: info.fill, ink: info.ink }); };

    card('d_stream', 56, 140, 250, 96, 'Stream of ideas', 'no order, no filter');
    card('d_cap', 56, 290, 220, 84, 'Capture', 'raw thought, 2 sec');
    card('d_struct', 1112, 128, 238, 96, 'Structure', 'group + connect');
    card('d_ref', 1112, 268, 238, 96, 'Refine', 'straighten lines');
    card('d_line', 1112, 408, 238, 96, 'Streamline', 'strategy in motion');

    text('d_smap', 72, 462, 'Strategy map', 32, 'text');
    text('d_sketch', 72, 504, 'sketch, then refine', 32, 'pal:1');
    text('d_from', 626, 902, 'from stream to structure', 31, 'text');
    text('d_chaos', 1134, 790, 'structure beats chaos', 29, 'text');

    put({ id: 'd_k1', type: 'connector', layerId: 'grid', from: 'd_cap', to: 'd_struct' });
    put({ id: 'd_k2', type: 'connector', layerId: 'grid', from: 'd_struct', to: 'd_ref' });
    put({ id: 'd_k3', type: 'connector', layerId: 'grid', from: 'd_ref', to: 'd_line' });

    sticky('d_n1', 1110, 548, 150, '#F0A6BC', 'structure\nideas before\nthey vanish');
    sticky('d_n2', 1284, 572, 146, '#A4DBBE', 'start with\na rough\nsketch').demoMatch = 'strategy';
    sticky('d_n3', 50, 640, 150, '#F0A6BC', 'straighten\nthe messy\nparts first');
    sticky('d_n4', 228, 684, 140, '#A4DBBE', 'strategy\nbefore\ntools');
    sticky('d_n5', 300, 842, 130, '#F2D27A', "stream it,\ndon't stall");
    sticky('d_n6', 1460, 852, 124, '#F2D27A', '');

    const def = Store.buildSeed().doc;
    return { version: 1, title: 'Launch', layers: layers, activeLayer: 'notes', objects: objs, camera: { x: 0, y: 0, zoom: 1 }, ui: def.ui };
  };

  window.Search = Search;
})();
