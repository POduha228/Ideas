/* ============================================================
   chrome.js — DOM chrome: top bar, layers + style inspector,
   bottom pill, minimap, menus, popovers, toasts, export/import
   ============================================================ */
(function () {
  const Chrome = {};
  const RECENTS_KEY = 'ideas.recentColors.v1';
  let opBefore = null;
  let mmDown = false;

  function ui() { return Store.doc.ui; }
  function T() { return Theme.T; }

  /* ---------------- icons ---------------- */
  const IC = {
    eyeOn: '<svg viewBox="0 0 18 14" width="17" height="13"><path d="M1 7 C3.5 2.8 6.5 1.5 9 1.5 C11.5 1.5 14.5 2.8 17 7 C14.5 11.2 11.5 12.5 9 12.5 C6.5 12.5 3.5 11.2 1 7 Z" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="9" cy="7" r="2.3" fill="currentColor"/></svg>',
    eyeOff: '<svg viewBox="0 0 18 14" width="17" height="13"><path d="M1 7 C3.5 2.8 6.5 1.5 9 1.5 C11.5 1.5 14.5 2.8 17 7 C14.5 11.2 11.5 12.5 9 12.5 C6.5 12.5 3.5 11.2 1 7 Z" fill="none" stroke="currentColor" stroke-width="1.5" opacity=".55"/><line x1="2.5" y1="12.5" x2="15.5" y2="1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>',
    lockOff: '<svg viewBox="0 0 18 16" width="15" height="14"><rect x="3.5" y="7" width="11" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 7 V5.2 A3 3 0 0 1 12 5.2 V7" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
    lockOn: '<svg viewBox="0 0 18 16" width="15" height="14"><rect x="3.5" y="7" width="11" height="8" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 7 V5.2 A3 3 0 0 1 11.7 4.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
    ink: '<svg viewBox="0 0 34 34" width="34" height="34"><path d="M9 19 C14 11 20 23 25 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"></path></svg>',
    pen: '<svg viewBox="0 0 34 34" width="34" height="34"><g fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 24 L13.6 15.6 L21 8.2 A2.9 2.9 0 0 1 25.1 12.3 L17.7 19.7 Z"></path><path d="M13.6 15.6 L17.7 19.7"></path></g></svg>',
    highlight: '<svg viewBox="0 0 34 34" width="34" height="34"><path d="M10 17 H24" fill="none" stroke="#F2C14E" stroke-width="5.5" stroke-linecap="round"></path></svg>',
    notes: '<svg viewBox="0 0 34 34" width="34" height="34"><rect x="10" y="10" width="14" height="14" rx="3" fill="#F0A6BC"></rect></svg>',
    grid: '<svg viewBox="0 0 34 34" width="34" height="34"><g stroke="currentColor" stroke-width="1.2" opacity=".8"><line x1="9" y1="14" x2="25" y2="14"/><line x1="9" y1="20" x2="25" y2="20"/><line x1="14" y1="9" x2="14" y2="25"/><line x1="20" y1="9" x2="20" y2="25"/></g></svg>',
    layer: '<svg viewBox="0 0 34 34" width="34" height="34"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"><rect x="8" y="13" width="14" height="14" rx="3"></rect><path d="M12 9.5 H22 A3 3 0 0 1 25 12.5 V22.5"></path></g></svg>'
  };
  function glyphFor(kind) { return IC[kind] || IC.layer; }

  /* ---------------- helpers ---------------- */
  function stop(e) { e.stopPropagation(); }
  function isTyping(t) {
    if (!t || !t.tagName) { return false; }
    const tag = t.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable;
  }
  function applyToSelected(label, fn) {
    const ids = Array.from(Store.sel).filter((id) => {
      const o = Store.doc.objects[id];
      return o && !Store.isLocked(o);
    });
    if (!ids.length) { return false; }
    const change = Store.beginChange(ids);
    for (const id of ids) { fn(Store.doc.objects[id], id); }
    change.commit(label);
    return true;
  }
  function inkFor(hex) { return U.luminance(hex) > 0.55 ? '#1B1B19' : '#FFFFFF'; }
  function primaryText() {
    for (const id of Store.sel) {
      const o = Store.doc.objects[id];
      if (o && o.type === 'text' && !Store.isLocked(o)) { return o; }
    }
    return null;
  }
  function primaryFill() {
    for (const id of Store.sel) {
      const o = Store.doc.objects[id];
      if (o && (o.type === 'sticky' || (o.type === 'shape' && o.shape !== 'arrow' && o.shape !== 'line')) && !Store.isLocked(o)) { return o; }
    }
    return null;
  }
  function loadRecents() {
    try { const a = JSON.parse(localStorage.getItem(RECENTS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }
  function pushRecent(hex) {
    let a = loadRecents().filter((c) => c.toUpperCase() !== hex.toUpperCase());
    a.unshift(hex);
    a = a.slice(0, 8);
    try { localStorage.setItem(RECENTS_KEY, JSON.stringify(a)); } catch (e) { /* ignore */ }
  }

  /* ---------------- toast / menus ---------------- */
  let toastN = 0;
  Chrome.toast = function (msg, ms) {
    const wrap = U.$('#toasts');
    if (!wrap) { return; }
    while (wrap.children.length >= 3) { wrap.removeChild(wrap.firstChild); }
    const d = document.createElement('div');
    d.className = 'toast';
    d.textContent = msg;
    wrap.appendChild(d);
    toastN += 1;
    setTimeout(() => { d.classList.add('out'); setTimeout(() => { if (d.parentNode) { d.parentNode.removeChild(d); } }, 280); }, ms || 2600);
  };

  function renderMenu(el, items, x, y) {
    el.innerHTML = '';
    for (const it of items) {
      if (it.sep) { const d = document.createElement('div'); d.className = 'menu-sep'; el.appendChild(d); continue; }
      if (it.title) { const t = document.createElement('div'); t.className = 'menu-title'; t.textContent = it.title; el.appendChild(t); continue; }
      const d = document.createElement('div');
      d.className = 'menu-item' + (it.danger ? ' danger' : '') + (it.disabled ? ' disabled' : '');
      if (it.checked) {
        const ic = document.createElement('span'); ic.className = 'ic'; ic.innerHTML = '<svg viewBox="0 0 14 14" width="13" height="13"><path d="M2.5 7.5 L5.5 10.5 L11.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        d.appendChild(ic);
      }
      const lab = document.createElement('span'); lab.textContent = it.label; d.appendChild(lab);
      if (it.k) { const k = document.createElement('span'); k.className = 'k'; k.textContent = it.k; d.appendChild(k); }
      d.addEventListener('click', (ev) => {
        ev.stopPropagation();
        hideMenus();
        if (!it.disabled && it.action) { it.action(); }
      });
      el.appendChild(d);
    }
    el.classList.remove('hidden');
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    let px = x, py = y;
    if (px + r.width > vw - 8) { px = vw - r.width - 8; }
    if (py + r.height > vh - 8) { py = vh - r.height - 8; }
    el.style.left = Math.max(8, px) + 'px';
    el.style.top = Math.max(8, py) + 'px';
  }

  function hideMenus() {
    ['#boardMenu', '#contextMenu', '#colorPopover'].forEach((s) => {
      const el = U.$(s);
      if (el) { el.classList.add('hidden'); }
    });
    popTarget = null;
  }
  Chrome.hideMenus = hideMenus;
  Chrome.showMenu = function (items, x, y) {
    hideMenus();
    renderMenu(U.$('#contextMenu'), items, x, y);
  };
  Chrome.closePopovers = function () {
    const open = ['#boardMenu', '#contextMenu', '#colorPopover'].some((s) => { const el = U.$(s); return el && !el.classList.contains('hidden'); });
    if (open) { hideMenus(); }
    return open;
  };

  /* ---------------- layers ---------------- */
  function renderLayers() {
    const list = U.$('#layerList');
    if (!list) { return; }
    const d = Store.doc, u = ui();
    const active = u.activeLayer || d.activeLayer || (d.layers[0] && d.layers[0].id);
    let html = '';
    for (const L of d.layers) {
      const isAct = L.id === active;
      html += '<div class="layer-row' + (isAct ? ' active' : '') + (L.visible ? '' : ' hidden-layer') + '" data-id="' + U.escapeHtml(L.id) + '" title="' + (L.locked ? 'Locked — ' : '') + 'Click to make active">' +
        '<div class="layer-glyph">' + glyphFor(L.kind) + '</div>' +
        '<div class="layer-name">' + U.escapeHtml(L.name) + '</div>' +
        '<button class="layer-btn eye' + (L.visible ? '' : ' off') + '" title="' + (L.visible ? 'Hide layer' : 'Show layer') + '">' + (L.visible ? IC.eyeOn : IC.eyeOff) + '</button>' +
        '<button class="layer-btn lock' + (L.locked ? ' locked' : '') + '" title="' + (L.locked ? 'Unlock layer' : 'Lock layer') + '">' + (L.locked ? IC.lockOn : IC.lockOff) + '</button>' +
        '</div>';
    }
    list.innerHTML = html;
  }

  function bindLayerList() {
    const list = U.$('#layerList');
    list.addEventListener('click', (e) => {
      const row = e.target.closest ? e.target.closest('.layer-row') : null;
      if (!row) { return; }
      const id = row.getAttribute('data-id');
      const L = Store.layer(id);
      if (!L) { return; }
      if (e.target.closest('.eye')) {
        L.visible = !L.visible;
        Store.scheduleSave(); renderLayers(); Render.request();
        Chrome.toast(L.visible ? L.name + ' layer shown' : L.name + ' layer hidden', 1500);
        return;
      }
      if (e.target.closest('.lock')) {
        L.locked = !L.locked;
        Store.itemsUnused = null;
        if (!L.locked) { /* keep locked objects out of selection */ }
        const keep = [];
        Store.sel.forEach((sid) => { const o = Store.doc.objects[sid]; if (o && o.layerId === id && L.locked) { keep.push(sid); } });
        keep.forEach((sid) => Store.sel.delete(sid));
        Store.scheduleSave(); renderLayers(); Render.request();
        if (App.refreshSelectionUI) { App.refreshSelectionUI(); }
        Chrome.toast(L.locked ? L.name + ' layer locked' : L.name + ' layer unlocked', 1500);
        return;
      }
      Store.doc.ui.activeLayer = id;
      Store.doc.activeLayer = id;
      Store.scheduleSave();
      renderLayers();
      Chrome.toast('Drawing on ' + L.name, 1200);
    });
    list.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const row = e.target.closest ? e.target.closest('.layer-row') : null;
      if (!row) { return; }
      const id = row.getAttribute('data-id');
      const L = Store.layer(id);
      if (!L) { return; }
      App.showMenu([
        { label: L.visible ? 'Hide layer' : 'Show layer', action: () => { L.visible = !L.visible; Store.scheduleSave(); renderLayers(); Render.request(); } },
        { label: L.locked ? 'Unlock layer' : 'Lock layer', action: () => { L.locked = !L.locked; Store.scheduleSave(); renderLayers(); Render.request(); } },
        { sep: true },
        { label: 'Rename layer…', disabled: true },
        { label: 'Clear layer', danger: true, action: () => clearLayer(id) }
      ], e.clientX, e.clientY);
    });
  }

  function clearLayer(id) {
    const objs = Store.doc.objects;
    const ids = [];
    for (const oid in objs) { if (objs[oid].layerId === id) { ids.push(oid); } }
    if (!ids.length) { Chrome.toast('Layer is already empty', 1500); return; }
    // collect every object that will disappear: layer objects plus connectors
    // attached to removed nodes (even when those connectors live on another layer),
    // connectors first so that undo (which applies entries in reverse) restores nodes first.
    const entries = [];
    const seen = new Set();
    const collect = (oid) => {
      if (seen.has(oid)) { return; }
      const o = objs[oid];
      if (!o) { return; }
      seen.add(oid);
      if (o.type === 'connector') {
        entries.push({ id: oid, before: Store.clone(o), after: undefined });
        return;
      }
      for (const cid in objs) {
        const c = objs[cid];
        if (c.type === 'connector' && (c.from === oid || c.to === oid)) { collect(cid); }
      }
      entries.push({ id: oid, before: Store.clone(o), after: undefined });
    };
    for (const oid of ids) { collect(oid); }
    if (!entries.length) { Chrome.toast('Layer is already empty', 1500); return; }
    for (const en of entries) {
      if (Store.doc.objects[en.id]) { Store.removeObjectRaw(en.id); }
      Store.sel.delete(en.id);
    }
    Store.pushHistory('Clear layer', entries);
    if (App.refreshSelectionUI) { App.refreshSelectionUI(); }
    Render.request();
    Chrome.toast('Layer cleared — Ctrl+Z to undo', 1800);
  }

  /* ---------------- inspector: swatches & style ---------------- */
  let popTarget = null, popAnchor = null;

  function buildSwatchRow(el, kind) {
    el.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const b = document.createElement('button');
      b.className = 'sw'; b.setAttribute('data-i', String(i));
      b.title = 'Palette color ' + (i + 1);
      b.addEventListener('click', () => { onSwatch(kind, i); });
      el.appendChild(b);
    }
    const w = document.createElement('button');
    w.className = 'sw wheel'; w.title = 'Custom color…';
    w.addEventListener('click', (e) => { e.stopPropagation(); openColorPopover(w, kind); });
    el.appendChild(w);
  }

  function onSwatch(kind, i) {
    const u = ui();
    const hex = T().palette[i];
    if (kind === 'fill') {
      u.fillIdx = i;
      u.fillRef = 'pal:' + i;
      u.fillColor = null;
      const ok = applyToSelected('Change fill', (o) => {
        if (o.type === 'sticky') { o.fill = hex; o.ink = inkFor(hex); }
        else if (o.type === 'shape') { o.fill = hex; }
      });
      void ok;
    } else if (kind === 'text') {
      u.textColorRef = 'pal:' + i;
      applyToSelected('Change text color', (o) => { if (o.type === 'text') { o.color = 'pal:' + i; } });
    }
    Store.scheduleSave();
    Chrome.sync();
    Render.request();
  }

  function applyCustomColor(kind, hex) {
    const u = ui();
    if (kind === 'pill') {
      u.colorIdx = 5; u.customColor = hex;
      applyToSelected('Change color', (o) => {
        if (o.type === 'stroke') { o.color = hex; }
        else if (o.type === 'shape') { o.stroke = hex; }
        else if (o.type === 'connector') { o.color = hex; }
        else if (o.type === 'text') { o.color = hex; }
      });
    } else if (kind === 'fill') {
      u.fillIdx = 5; u.fillColor = hex; u.fillRef = hex;
      applyToSelected('Change fill', (o) => {
        if (o.type === 'sticky') { o.fill = hex; o.ink = inkFor(hex); }
        else if (o.type === 'shape') { o.fill = hex; }
      });
    } else if (kind === 'text') {
      u.textColorRef = hex;
      applyToSelected('Change text color', (o) => { if (o.type === 'text') { o.color = hex; } });
    }
    Store.scheduleSave();
    Chrome.sync();
    Render.request();
  }

  function openColorPopover(anchor, kind) {
    const pop = U.$('#colorPopover');
    popTarget = kind; popAnchor = anchor;
    const u = ui();
    let cur;
    if (kind === 'pill') { cur = u.customColor || T().custom; }
    else if (kind === 'fill') { cur = u.fillColor || (u.fillRef && u.fillRef.charAt(0) === '#' ? u.fillRef : null) || T().orange; }
    else { cur = (u.textColorRef && u.textColorRef.charAt(0) === '#') ? u.textColorRef : (u.customColor || T().orange); }
    if (!U.isHex(cur)) { cur = '#EF9876'; }
    const recents = loadRecents();
    pop.innerHTML = '<div class="pop-title">Custom color</div>' +
      '<div class="pop-row"><button class="pop-sw" id="popPreview" style="background:' + cur + '" title="Preview"></button>' +
      '<input type="text" id="popHex" value="' + cur.toUpperCase() + '" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex color">' +
      '<button class="pop-apply" id="popApply">Apply</button></div>' +
      '<div class="pop-native"><input type="color" id="popNative" value="' + cur.toLowerCase() + '"><span>Pick with the system color picker</span></div>' +
      (recents.length ? '<div class="pop-swatches" id="popRecents">' + recents.map((c) => '<button class="sw" data-c="' + c + '" style="background:' + c + '" title="' + c + '"></button>').join('') + '</div>' : '');
    pop.classList.remove('hidden');
    const r = anchor.getBoundingClientRect();
    const pr = pop.getBoundingClientRect();
    let left = r.left + r.width / 2 - pr.width / 2;
    left = U.clamp(left, 8, window.innerWidth - pr.width - 8);
    let top = r.top - pr.height - 12;
    if (top < 66) { top = r.bottom + 12; }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';
    const hex = U.$('#popHex'), pv = U.$('#popPreview'), nat = U.$('#popNative');
    hex.addEventListener('input', () => {
      if (U.isHex(hex.value)) { const h = U.normHex(hex.value); pv.style.background = h; nat.value = h.toLowerCase(); }
    });
    hex.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); applyCustom(); }
      else if (e.key === 'Escape') { e.preventDefault(); hideMenus(); }
    });
    nat.addEventListener('input', () => {
      const h = U.normHex(nat.value);
      hex.value = h; pv.style.background = h;
    });
    U.$('#popApply').addEventListener('click', applyCustom);
    pop.querySelectorAll('#popRecents .sw').forEach((b) => {
      b.addEventListener('click', () => { hex.value = b.getAttribute('data-c'); applyCustom(); });
    });
    setTimeout(() => { try { hex.focus(); hex.select(); } catch (e) { /* ignore */ } }, 0);
  }

  function applyCustom() {
    const hexEl = U.$('#popHex');
    if (!hexEl) { return; }
    if (!U.isHex(hexEl.value)) { Chrome.toast('Enter a hex color like #EF9876'); try { hexEl.focus(); } catch (e) {} return; }
    const hex = U.normHex(hexEl.value);
    pushRecent(hex);
    const kind = popTarget;
    hideMenus();
    if (kind) { applyCustomColor(kind, hex); }
  }

  function pillClick(i) {
    const u = ui();
    if (i >= 5) {
      u.colorIdx = 5;
      const wheel = U.$('#pillColors').querySelector('.wheel-btn');
      openColorPopover(wheel, 'pill');
      Chrome.sync();
      return;
    }
    u.colorIdx = i;
    u.customColor = null;
    const ref = 'pal:' + i;
    const hex = T().palette[i];
    applyToSelected('Change color', (o) => {
      if (o.type === 'stroke') { o.color = ref; }
      else if (o.type === 'shape') { o.stroke = ref; }
      else if (o.type === 'connector') { o.color = hex; }
      else if (o.type === 'text') { o.color = ref; }
    });
    Store.scheduleSave();
    Chrome.sync();
    Render.request();
  }

  function widthClick(i) {
    const u = ui();
    u.widthIdx = i;
    applyToSelected('Change width', (o) => {
      if (o.type === 'stroke') {
        const set = Tools.widthSets[o.kind] || Tools.widthSets.pen;
        o.width = set[U.clamp(i, 0, 2)];
        Store.reindex(o);
      } else if (o.type === 'shape') {
        o.width = Tools.widthSets.shape[U.clamp(i, 0, 2)];
        Store.reindex(o);
      }
    });
    Store.scheduleSave();
    Chrome.sync();
    Render.request();
  }

  function buildPill() {
    const el = U.$('#pillColors');
    el.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const b = document.createElement('button');
      b.className = 'swatch-btn'; b.setAttribute('data-i', String(i)); b.title = 'Color ' + (i + 1);
      b.addEventListener('click', () => pillClick(i));
      el.appendChild(b);
    }
    const w = document.createElement('button');
    w.className = 'wheel-btn'; w.title = 'Custom color…';
    w.addEventListener('click', (e) => { e.stopPropagation(); pillClick(5); });
    el.appendChild(w);
  }

  function retheme() {
    const t = T();
    U.$$('#fillRow .sw[data-i], #textColorRow .sw[data-i]').forEach((b) => {
      const i = parseInt(b.getAttribute('data-i'), 10);
      b.style.background = t.palette[i];
    });
    U.$$('#pillColors .swatch-btn').forEach((b) => {
      const i = parseInt(b.getAttribute('data-i'), 10);
      b.style.background = t.palette[i];
    });
    U.$$('.wheel-btn').forEach((b) => {
      b.style.setProperty('--wheel-hole', '#FFFFFF');
    });
    const u = Store.doc.ui;
    if (u.colorIdx >= 5) {
      const wb = U.$('#pillColors').querySelector('.wheel-btn');
      if (wb) { wb.style.setProperty('--wheel-hole', u.customColor || t.custom); }
    }
  }
  Chrome.retheme = retheme;

  /* ---------------- sync UI with state ---------------- */
  Chrome.sync = function () {
    if (!Store.doc) { return; }
    const u = ui(), t = T();
    // rail active
    U.$$('#rail .tool').forEach((b) => b.classList.toggle('active', b.getAttribute('data-tool') === Tools.tool));
    // layers
    renderLayers();
    // collapsed
    document.body.classList.toggle('left-collapsed', !!u.leftCollapsed);
    document.body.classList.toggle('right-collapsed', !!u.rightCollapsed);
    // pill colors
    const pillSel = U.clamp(u.colorIdx | 0, 0, 5);
    U.$$('#pillColors .swatch-btn').forEach((b) => b.classList.toggle('sel', parseInt(b.getAttribute('data-i'), 10) === pillSel));
    const wheel = U.$('#pillColors').querySelector('.wheel-btn');
    if (wheel) {
      wheel.classList.toggle('sel', pillSel === 5);
      wheel.style.setProperty('--wheel-hole', pillSel === 5 ? (u.customColor || t.custom) : '#FFFFFF');
    }
    // widths
    U.$$('#pillWidths button').forEach((b) => b.classList.toggle('sel', parseInt(b.getAttribute('data-w'), 10) === U.clamp(u.widthIdx | 0, 0, 2)));
    // snap
    const st = U.$('#snapToggle');
    st.classList.toggle('on', !!u.snap);
    st.setAttribute('aria-checked', u.snap ? 'true' : 'false');
    // zoom label
    const zl = U.$('#zoomLabel');
    if (zl) { zl.textContent = Chrome.zoomText(); }
    // fill row
    const pf = primaryFill();
    let fillSel = U.clamp(u.fillIdx == null ? 0 : u.fillIdx, 0, 5);
    if (pf) {
      const hex = (pf.fill || '').toUpperCase();
      let found = -1;
      for (let i = 0; i < 5; i++) { if (t.palette[i].toUpperCase() === hex) { found = i; break; } }
      fillSel = found >= 0 ? found : (hex === 'NONE' || !hex ? -1 : 5);
    }
    U.$$('#fillRow .sw[data-i]').forEach((b) => b.classList.toggle('sel', parseInt(b.getAttribute('data-i'), 10) === fillSel));
    const fw = U.$('#fillRow .wheel');
    if (fw) { fw.classList.toggle('sel', fillSel === 5); }
    // text color row
    const pt = primaryText();
    let tcRef = u.textColorRef || 'pal:1';
    if (pt) { tcRef = pt.color || 'text'; }
    let tcSel = -1;
    if (tcRef === 'text' || tcRef === 'pal:0') { tcSel = 0; }
    else if (tcRef.indexOf('pal:') === 0) { tcSel = parseInt(tcRef.slice(4), 10); }
    else if (tcRef.charAt(0) === '#') { tcSel = 5; }
    U.$$('#textColorRow .sw[data-i]').forEach((b) => b.classList.toggle('sel', parseInt(b.getAttribute('data-i'), 10) === tcSel));
    const tw = U.$('#textColorRow .wheel');
    if (tw) { tw.classList.toggle('sel', tcSel === 5); }
    // format buttons
    const bold = pt ? !!pt.bold : !!u.textBold;
    const ital = pt ? !!pt.italic : !!u.textItalic;
    const und = pt ? !!pt.underline : !!u.textUnderline;
    U.$$('#fmtRow button').forEach((b) => {
      const f = b.getAttribute('data-fmt');
      b.classList.toggle('on', f === 'bold' ? bold : (f === 'italic' ? ital : und));
    });
    const fs = U.$('#fontSelect');
    if (fs) { fs.value = pt ? (pt.font || "'Segoe UI', sans-serif") : (u.font || "'Segoe UI', sans-serif"); }
    // opacity
    const or = U.$('#opacityRange');
    let opv = 100;
    for (const id of Store.sel) {
      const o = Store.doc.objects[id];
      if (o && o.opacity != null) { opv = o.opacity; break; }
    }
    if (or && !opBefore) { or.value = String(opv); }
  };

  Chrome.zoomText = function () {
    const z = Store.doc.camera.zoom;
    const p = z * 100;
    if (p < 10) { return (Math.round(p * 10) / 10) + '%'; }
    return Math.round(p) + '%';
  };

  /* ---------------- board menu / rename / files ---------------- */
  function safeName(s) { return String(s || 'ideas').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'ideas'; }
  Chrome.safeName = safeName;

  function beginRename() {
    const btn = U.$('#boardMenuBtn');
    const span = U.$('#boardName');
    if (btn.querySelector('.crumb-input')) { return; }
    const inp = document.createElement('input');
    inp.className = 'crumb-input';
    inp.value = Store.doc.title || 'Untitled';
    inp.maxLength = 40;
    inp.spellcheck = false;
    span.style.display = 'none';
    btn.insertBefore(inp, span.nextSibling);
    inp.focus(); inp.select();
    let done = false;
    const finish = (commit) => {
      if (done) { return; }
      done = true;
      const v = inp.value.trim();
      if (commit && v && v !== Store.doc.title) {
        Store.doc.title = v;
        if (App.refreshTitle) { App.refreshTitle(); }
        Store.scheduleSave();
      }
      if (inp.parentNode) { inp.parentNode.removeChild(inp); }
      span.style.display = '';
      if (App.updateStatus) { App.updateStatus(); }
    };
    inp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); finish(true); }
      else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    });
    inp.addEventListener('blur', () => finish(true));
    inp.addEventListener('pointerdown', stop);
    inp.addEventListener('click', stop);
  }

  function newBoard() {
    const def = Store.buildSeed().doc;
    const uiObj = Object.assign({}, def.ui);
    uiObj.theme = Theme.name;
    const doc = { version: 1, title: 'Untitled', layers: def.layers, activeLayer: 'notes', objects: {}, camera: { x: 0, y: 0, zoom: 1 }, ui: uiObj };
    Store.adoptDoc(doc);
    Store.ready = true;
    Store.saveNow();
    if (App.onBoardReplaced) { App.onBoardReplaced(); }
    Chrome.toast('New board created — Board menu → Restore demo board brings the demo back', 3000);
  }

  function restoreDemo() {
    Store.resetAll();
    if (App.onBoardReplaced) { App.onBoardReplaced(); }
    Chrome.toast('Demo board restored', 1800);
  }

  function saveTextFile(name, text) {
    const desktop = window.desktop;
    if (desktop && desktop.saveFile) {
      return desktop.saveFile({ defaultName: name, data: text, encoding: 'utf8', filters: [{ name: 'Ideas board', extensions: ['json'] }] })
        .then((res) => ({ ok: !!(res && res.ok), canceled: !!(res && res.canceled), error: res && res.error }));
    }
    try {
      const blob = new Blob([text], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      return Promise.resolve({ ok: true });
    } catch (e) { return Promise.resolve({ ok: false, error: String(e) }); }
  }

  function exportBoard() {
    const data = JSON.stringify(Store.serialize(), null, 1);
    saveTextFile(safeName(Store.doc.title) + '.ideas.json', data).then((res) => {
      if (res.canceled) { return; }
      if (res.ok) { Chrome.toast('Board exported'); } else { Chrome.toast('Export failed' + (res.error ? ': ' + res.error : '')); }
    });
  }

  function importBoardData(text) {
    let data = null;
    try { data = JSON.parse(text); } catch (e) { data = null; }
    if (!data || typeof data !== 'object' || !data.objects || !data.layers) {
      Chrome.toast('That file is not an Ideas board'); return;
    }
    Store.ready = true;
    if (App.importDoc) { App.importDoc(data); }
    Chrome.toast('Board imported');
  }

  function importBoard() {
    const desktop = window.desktop;
    if (desktop && desktop.openFile) {
      desktop.openFile({ filters: [{ name: 'Ideas board', extensions: ['json'] }, { name: 'All files', extensions: ['*'] }] }).then((res) => {
        if (!res || res.canceled) { return; }
        if (res.ok) { importBoardData(res.data); } else { Chrome.toast('Import failed' + (res.error ? ': ' + res.error : '')); }
      });
    } else {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = '.json,application/json';
      inp.addEventListener('change', () => {
        const f = inp.files && inp.files[0];
        if (!f) { return; }
        const r = new FileReader();
        r.onload = () => importBoardData(String(r.result || ''));
        r.readAsText(f);
      });
      inp.click();
    }
  }
  Chrome.importBoardData = importBoardData;

  function exportPNG() {
    const b = Render.contentBounds(true);
    if (!b) { Chrome.toast('Nothing to export yet'); return; }
    const pad = 60;
    const x0 = b.x - pad, y0 = b.y - pad, w = b.w + pad * 2, h = b.h + pad * 2;
    let k = Math.min(2, 2600 / w, 2600 / h);
    k = Math.max(0.2, k);
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const g = c.getContext('2d');
    const t = T();
    g.fillStyle = t.canvas; g.fillRect(0, 0, cw, ch);
    g.setTransform(k, 0, 0, k, -x0 * k, -y0 * k);
    const all = Store.sortedObjects(null).filter((o) => Store.layerVisible(o.layerId));
    for (const o of all) {
      const bb = Store.bbox(o);
      if (!bb || !U.rectsIntersect(bb, { x: x0, y: y0, w: w, h: h })) { continue; }
      Render.paintObject(g, o, t, null);
    }
    const dataUrl = c.toDataURL('image/png');
    const name = safeName(Store.doc.title) + '.png';
    const desktop = window.desktop;
    if (desktop && desktop.saveFile) {
      desktop.saveFile({ defaultName: name, data: dataUrl, encoding: 'base64', filters: [{ name: 'PNG image', extensions: ['png'] }] }).then((res) => {
        if (!res || res.canceled) { return; }
        if (res.ok) { Chrome.toast('PNG exported'); } else { Chrome.toast('Export failed' + (res.error ? ': ' + res.error : '')); }
      });
    } else {
      const a = document.createElement('a');
      a.href = dataUrl; a.download = name; a.click();
      Chrome.toast('PNG exported');
    }
  }

  function boardMenuItems() {
    return [
      { label: 'Rename board…', action: beginRename },
      { sep: true },
      { label: 'New board', action: newBoard },
      { label: 'Restore demo board', action: restoreDemo },
      { sep: true },
      { label: 'Import board…', action: importBoard },
      { label: 'Export board (.json)', action: exportBoard },
      { label: 'Export as PNG', action: exportPNG },
      { sep: true },
      { label: 'Toggle grid', checked: !!Store.doc.ui.showGrid, k: "Ctrl '", action: () => { Store.doc.ui.showGrid = !Store.doc.ui.showGrid; Store.scheduleSave(); Render.request(); } },
      { label: 'Zoom to fit', k: 'Shift 1', action: () => Render.zoomToFit(true) },
      { label: 'Reset zoom to 100%', k: 'Ctrl 0', action: () => App.resetZoom() }
    ];
  }

  /* ---------------- minimap ---------------- */
  function mmMove(e) {
    const mc = U.$('#minimapCanvas');
    const r = mc.getBoundingClientRect();
    const p = Render.minimapPick((e.clientX - r.left) * (248 / r.width), (e.clientY - r.top) * (152 / r.height));
    if (!p) { return; }
    const cam = Store.doc.camera;
    Render.stopAnim();
    cam.x = p.x; cam.y = p.y;
    Render.request();
    if (App.updateStatus) { App.updateStatus(); }
  }

  /* ---------------- init ---------------- */
  Chrome.init = function () {
    const u = ui();

    // rail
    U.$$('#rail .tool').forEach((b) => {
      b.addEventListener('click', () => { Tools.setTool(b.getAttribute('data-tool')); });
    });

    // collapse handles
    U.$('#handleLeft').addEventListener('click', () => {
      u.leftCollapsed = !u.leftCollapsed;
      Store.scheduleSave(); Chrome.sync(); Render.request();
    });
    U.$('#handleRight').addEventListener('click', () => {
      u.rightCollapsed = !u.rightCollapsed;
      Store.scheduleSave(); Chrome.sync(); Render.request();
    });

    // inspector
    buildSwatchRow(U.$('#fillRow'), 'fill');
    buildSwatchRow(U.$('#textColorRow'), 'text');
    bindLayerList();
    U.$('#addLayerBtn').addEventListener('click', () => {
      const d = Store.doc;
      const id = U.uid('L');
      const n = d.layers.length + 1;
      d.layers.push({ id: id, name: 'Layer ' + n, kind: 'layer', visible: true, locked: false });
      d.ui.activeLayer = id;
      d.activeLayer = id;
      Store.scheduleSave(); Chrome.sync(); Render.request();
      Chrome.toast('Layer ' + n + ' added', 1400);
    });
    U.$$('#fmtRow button').forEach((b) => {
      b.addEventListener('click', () => {
        const f = b.getAttribute('data-fmt');
        const pt = primaryText();
        const key = f === 'bold' ? 'bold' : (f === 'italic' ? 'italic' : 'underline');
        const uiKey = f === 'bold' ? 'textBold' : (f === 'italic' ? 'textItalic' : 'textUnderline');
        const curVal = pt ? !!pt[key] : !!u[uiKey];
        const next = !curVal;
        if (pt) {
          applyToSelected('Format text', (o) => {
            if (o.type === 'text') {
              o[key] = next;
              Store.ensureTextDims(o);
              Store.reindex(o);
            }
          });
        } else {
          u[uiKey] = next;
        }
        Store.scheduleSave(); Chrome.sync(); Render.request();
      });
    });
    const fs = U.$('#fontSelect');
    fs.addEventListener('change', () => {
      const fam = fs.value;
      const pt = primaryText();
      if (pt) {
        applyToSelected('Change font', (o) => {
          if (o.type === 'text') { o.font = fam; Store.ensureTextDims(o); Store.reindex(o); }
        });
      } else {
        u.font = fam;
      }
      Store.scheduleSave(); Chrome.sync(); Render.request();
    });
    fs.addEventListener('keydown', stop);
    fs.addEventListener('pointerdown', stop);

    const or = U.$('#opacityRange');
    or.addEventListener('pointerdown', stop);
    or.addEventListener('keydown', stop);
    or.addEventListener('input', () => {
      const v = parseInt(or.value, 10);
      const ids = Array.from(Store.sel).filter((id) => {
        const o = Store.doc.objects[id];
        return o && !Store.isLocked(o);
      });
      if (!ids.length) { u.opacity = v; return; }
      if (!opBefore) { opBefore = { change: Store.beginChange(ids) }; }
      for (const id of ids) { Store.doc.objects[id].opacity = v; }
      Render.request();
    });
    or.addEventListener('change', () => {
      if (opBefore) { opBefore.change.commit('Opacity'); opBefore = null; }
      Store.scheduleSave(); Chrome.sync();
    });

    // pill
    buildPill();
    U.$$('#pillWidths button').forEach((b) => {
      b.addEventListener('click', () => widthClick(parseInt(b.getAttribute('data-w'), 10)));
    });
    U.$('#snapToggle').addEventListener('click', () => {
      u.snap = !u.snap;
      Store.scheduleSave(); Chrome.sync(); Render.request();
      if (App.updateStatus) { App.updateStatus(); }
    });
    U.$('#zoomOut').addEventListener('click', () => { Render.zoomBy(1 / 1.2); });
    U.$('#zoomIn').addEventListener('click', () => { Render.zoomBy(1.2); });
    U.$('#zoomLabel').addEventListener('click', () => { App.resetZoom(); });

    // theme toggle
    U.$('#themeToggle').addEventListener('click', () => {
      const name = Theme.toggle();
      u.theme = name;
      Store.scheduleSave();
      retheme();
      Chrome.sync();
      Render.request();
      Chrome.toast(name === 'dark' ? 'Dark theme' : 'Light theme', 1200);
    });

    // demo-only controls
    U.$('#shareBtn').addEventListener('click', () => {
      Chrome.toast('Demo only — sharing and collaboration are not connected in this local build');
    });
    U.$('#avatars').addEventListener('click', () => {
      Chrome.toast('Demo only — A, B and C are placeholder collaborators');
    });

    // board menu
    const bmBtn = U.$('#boardMenuBtn');
    const bm = U.$('#boardMenu');
    bmBtn.addEventListener('pointerdown', stop);
    bmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!bm.classList.contains('hidden')) { hideMenus(); return; }
      hideMenus();
      const r = bmBtn.getBoundingClientRect();
      renderMenu(bm, boardMenuItems(), r.left, r.bottom + 8);
    });
    bm.addEventListener('pointerdown', stop);

    // menus / popover global close
    window.addEventListener('pointerdown', (e) => {
      const t = e.target;
      if (!t || !t.closest) { return; }
      if (t.closest('.menu') || t.closest('.popover') || t.closest('#boardMenuBtn')) { return; }
      hideMenus();
    }, true);
    window.addEventListener('resize', hideMenus);

    // minimap
    const mc = U.$('#minimapCanvas');
    mc.addEventListener('pointerdown', (e) => {
      mmDown = true;
      try { mc.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      mmMove(e);
      e.preventDefault(); e.stopPropagation();
    });
    mc.addEventListener('pointermove', (e) => { if (mmDown) { mmMove(e); } });
    mc.addEventListener('pointerup', () => { if (mmDown) { mmDown = false; Store.scheduleSave(); } });
    mc.addEventListener('pointercancel', () => { mmDown = false; });
    mc.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });

    retheme();
    Chrome.sync();
  };

  Chrome.beginRename = beginRename;
  Chrome.exportPNG = exportPNG;

  window.Chrome = Chrome;
})();
