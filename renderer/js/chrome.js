/* ============================================================
   chrome.js — DOM chrome: top bar, layers + style inspector,
   bottom pill, minimap, menus, popovers, toasts, export/import
   ============================================================ */
(function () {
  const Chrome = {};
  const RECENTS_KEY = 'ideas.recentColors.v1';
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

  const FONTS = [
    ["'Segoe UI', sans-serif", 'Segoe UI'],
    ["'Trebuchet MS', sans-serif", 'Trebuchet MS'],
    ["'Georgia', serif", 'Georgia'],
    ["'Times New Roman', serif", 'Times New Roman'],
    ["'Consolas', monospace", 'Consolas'],
    ["'Comic Sans MS', cursive", 'Comic Sans MS']
  ];
  function fontLabel(fam) {
    for (const f of FONTS) { if (f[0] === fam) { return f[1]; } }
    const m = /^['"]?([^'",]+)/.exec(String(fam || ''));
    return m ? m[1] : 'Segoe UI';
  }
  Chrome.fontLabel = fontLabel;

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
  const hasLine = o => ['stroke','shape','connector'].includes(o.type);
  const hasFill = o => o.type === 'sticky' || (o.type === 'shape' && ['rect','ellipse'].includes(o.shape));
  const lineRef = o => o.type === 'shape' ? o.stroke || 'pal:1' : o.color || (o.type==='connector' ? T().connector : 'pal:0');
  const lineWidth = o => (o.width || (o.type==='connector'?2:3)) * (o.type==='stroke' ? Store.brushScale(o.kind) : 1);
  function targets() {
    if (!Editor.cur && (Tools.usesDrawingStyle() || ['note','text'].includes(Tools.tool))) return [];
    return Array.from(Store.sel,id=>Store.doc.objects[id]).filter(o=>o && !Store.isLocked(o));
  }
  function common(list,read,empty) {
    if(!list.length)return empty;
    const value=read(list[0]);
    return list.every(o=>read(o)===value)?value:null;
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
    d.textContent = I18n.t(msg);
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
      d.setAttribute('role', 'menuitem');
      if (it.checked) {
        const ic = document.createElement('span'); ic.className = 'ic'; ic.innerHTML = '<svg viewBox="0 0 14 14" width="13" height="13"><path d="M2.5 7.5 L5.5 10.5 L11.5 3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
        d.appendChild(ic);
      }
      const lab = document.createElement('span'); lab.textContent = I18n.t(it.label); d.appendChild(lab);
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
    U.$('#fontSelect').setAttribute('aria-expanded', 'false');
    U.$('#sizeMenu').setAttribute('aria-expanded', 'false');
    ['#boardMenu', '#contextMenu', '#colorPopover'].forEach((s) => {
      const el = U.$(s);
      if (el) { el.classList.add('hidden'); el.removeAttribute('data-kind'); }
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
  let layerMarkup;
  function layerTitle(layer) {
    if (!I18n.ru() || layer.renamed) return layer.name;
    const standard = {ink:['Sketch','Эскиз'],notes:['Notes','Заметки'],grid:['Grid','Сетка']}[layer.id];
    return standard && layer.name === standard[0] ? standard[1] : layer.name;
  }
  function renderLayers() {
    const list = U.$('#layerList');
    if (!list) { return; }
    const d = Store.doc, u = ui();
    const active = u.activeLayer || d.activeLayer || (d.layers[0] && d.layers[0].id);
    let html = '';
    for (const L of d.layers) {
      const isAct = L.id === active;
      const tip = (L.locked ? 'Locked layer — ' : '') + 'Click to make active';
      html += '<div class="layer-row' + (isAct ? ' active' : '') + (L.visible ? '' : ' hidden-layer') + '" data-id="' + U.escapeHtml(L.id) + '" data-tip="' + U.escapeHtml(layerTitle(L)) + '" data-desc="' + tip + '" data-tip-pos="left">' +
        '<div class="layer-glyph">' + glyphFor(L.kind) + '</div>' +
        '<div class="layer-name">' + U.escapeHtml(layerTitle(L)) + '</div>' +
        '<button class="layer-btn eye' + (L.visible ? '' : ' off') + '" data-tip="' + (L.visible ? 'Hide layer' : 'Show layer') + '" data-tip-pos="left">' + (L.visible ? IC.eyeOn : IC.eyeOff) + '</button>' +
        '<button class="layer-btn lock' + (L.locked ? ' locked' : '') + '" data-tip="' + (L.locked ? 'Unlock layer' : 'Lock layer') + '" data-tip-pos="left">' + (L.locked ? IC.lockOn : IC.lockOff) + '</button>' +
        '</div>';
    }
    // Committing a text edit on pointerdown must keep the clicked layer button alive.
    if (html !== layerMarkup) {
      list.innerHTML = html;
      layerMarkup = html;
    }
  }

  function toggleLayer(layer, key) {
    layer[key] = !layer[key];
    if (layer.locked || !layer.visible) {
      for (const id of Store.sel) {
        if (Store.doc.objects[id]?.layerId === layer.id) { Store.sel.delete(id); }
      }
    }
    Store.scheduleSave();
    App.refreshSelectionUI();
    const state = key === 'locked' ? (layer.locked ? 'locked' : 'unlocked') : (layer.visible ? 'shown' : 'hidden');
    Chrome.toast(layerTitle(layer) + ' layer ' + state, 1500);
  }

  function renameLayer(row, layer) {
    if (row.querySelector('input')) { return; }
    const field = document.createElement('input');
    field.className = 'layer-rename';
    field.setAttribute('aria-label', 'Layer name');
    field.value = layerTitle(layer);
    field.maxLength = 40;
    field.spellcheck = false;
    field.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) { return; }
      e.preventDefault();
      if (e.key === 'Escape') { field.value = layerTitle(layer); }
      field.blur();
    });
    field.addEventListener('click', stop);
    field.addEventListener('contextmenu', stop);
    field.addEventListener('blur', () => {
      const name = field.value.trim();
      field.remove();
      if (!name || name === layerTitle(layer)) { return; }
      layer.renamed = true;
      layer.name = row.dataset.tip = name;
      row.querySelector('.layer-name').textContent = name;
      layerMarkup = null;
      Store.scheduleSave();
    }, { once: true });
    row.appendChild(field);
    field.focus();
    field.select();
  }

  function bindLayerList() {
    const list = U.$('#layerList');
    list.addEventListener('dblclick', e => {
      const row = e.target.closest('.layer-row');
      if (row && e.target.closest('.layer-name')) { renameLayer(row, Store.layer(row.dataset.id)); }
    });
    list.addEventListener('click', (e) => {
      const row = e.target.closest ? e.target.closest('.layer-row') : null;
      if (!row) { return; }
      const id = row.getAttribute('data-id');
      const L = Store.layer(id);
      if (!L) { return; }
      if (e.target.closest('.eye')) { toggleLayer(L, 'visible'); return; }
      if (e.target.closest('.lock')) { toggleLayer(L, 'locked'); return; }
      if (Store.doc.activeLayer === id && Store.doc.ui.activeLayer === id) { return; }
      Store.doc.ui.activeLayer = id;
      Store.doc.activeLayer = id;
      Store.scheduleSave();
      renderLayers();
      Chrome.toast('Drawing on ' + layerTitle(L), 1200);
    });
    list.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const row = e.target.closest ? e.target.closest('.layer-row') : null;
      if (!row) { return; }
      const id = row.getAttribute('data-id');
      const L = Store.layer(id);
      if (!L) { return; }
      App.showMenu([
        { label: L.visible ? 'Hide layer' : 'Show layer', action: () => toggleLayer(L, 'visible') },
        { label: L.locked ? 'Unlock layer' : 'Lock layer', action: () => toggleLayer(L, 'locked') },
        { sep: true },
        { label: 'Rename layer…', action: () => renameLayer(row, L) },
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

  /* ---------------- inspector: text ---------------- */
  const sizes = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 48, 56, 64, 72, 96, 120, 144, 180, 200];
  const textDefaults = {
    font: 'font', size: 'textSize', align: 'textAlign', color: 'textColorRef',
    bold: 'textBold', italic: 'textItalic', underline: 'textUnderline', strike: 'textStrike'
  };

  function textTargets() {
    // A held T can return to the pen while the new text is still selected.
    return Array.from(Store.sel,id=>Store.doc.objects[id]).filter(o=>Typography.isText(o)&&!Store.isLocked(o));
  }

  function textPalette() {
    if (Editor.cur) { return !Editor.cur.single; }
    return Tools.tool === 'text' || (Tools.tool === 'select' && Store.sel.size > 0 &&
      Array.from(Store.sel).every(id => Typography.isText(Store.doc.objects[id])));
  }

  function currentStyle() {
    return Typography.read(textTargets(), Editor.range()) || Typography.defaults(ui());
  }

  function format(key, value) {
    const targets = textTargets();
    if (Editor.cur && !Editor.cur.single) {
      Editor.format(key, value);
      return;
    }
    if (targets.length) {
      const change = Store.beginChange(targets.map(o => o.id));
      for (const o of targets) {
        Typography.apply(o, key, value);
        Typography.fit(o);
        Store.reindex(o);
      }
      change.commit(key === 'size' ? 'Font size' : 'Format text');
    } else {
      const next = typeof value === 'function' ? value(Typography.defaults(ui())[key]) : value;
      ui()[textDefaults[key]] = key === 'size' ? Typography.size(next) : next;
    }
    Store.scheduleSave();
    Chrome.syncText();
    Render.request();
  }

  function stepSize(step) {
    format('size', n => U.clamp(Math.round(n + step), 8, 200));
  }

  Chrome.textShortcut = function (e) {
    const key = e.shiftKey ? { KeyX: 'strike', Comma: -1, Period: 1 }[e.code] :
      { KeyB: 'bold', KeyI: 'italic', KeyU: 'underline' }[e.code];
    if (!key) { return false; }
    e.preventDefault();
    if (typeof key === 'number') { stepSize(key); }
    else if (!e.repeat) { format(key, !currentStyle()[key]); }
    return true;
  };

  Chrome.syncText = function () {
    const style = currentStyle();
    const ref = style.color;
    const tc = !ref ? -1 : ref === 'text' ? 0 : ref.startsWith('pal:') ? Number(ref.slice(4)) : 5;
    if (textPalette()) { syncPalette(tc, tc === 5 && Store.resolveColor(ref)); }
    U.$$('#textColorRow .sw[data-i]').forEach(b => b.classList.toggle('sel', +b.dataset.i === tc));
    const wheel = U.$('#textColorRow .wheel');
    wheel.classList.toggle('sel', tc === 5);
    wheel.style.setProperty('--wheel-hole', tc === 5 ? Store.resolveColor(ref) : T().surface);
    for (const b of U.$$('#fmtRow button, #alignRow button')) {
      const key = b.dataset.fmt;
      const active = key ? style[key] : style.align === b.dataset.align;
      b.classList.toggle('on', !!active);
      b.setAttribute('aria-pressed', active == null ? 'mixed' : String(active));
    }
    U.$('#fontLabel').textContent = style.font ? fontLabel(style.font) : I18n.t('Mixed');
    const input = U.$('#fontSize');
    if (document.activeElement !== input) {
      input.value = style.size == null ? '' : String(Math.round(style.size));
      input.placeholder = style.size == null ? '—' : '';
    }
    if (style.size == null) { input.removeAttribute('aria-valuenow'); }
    else { input.setAttribute('aria-valuenow', String(style.size)); }
    U.$('#sizeDown').disabled = style.size === 8;
    U.$('#sizeUp').disabled = style.size === 200;
  };

  function toggleTextMenu(button, key, values) {
    const ctx = U.$('#contextMenu');
    const wasOpen = ctx.dataset.kind === key;
    hideMenus();
    if (wasOpen) { Editor.refocus(); return; }
    const current = currentStyle()[key];
    const rect = button.getBoundingClientRect();
    const items = values.map(([value, label]) => ({
      label, checked: current === value,
      action: () => { format(key, value); Editor.refocus(); }
    }));
    ctx.dataset.kind = key;
    button.setAttribute('aria-expanded', 'true');
    renderMenu(ctx, items, rect.left, rect.top);
    const panel = U.$('#inspector').getBoundingClientRect();
    ctx.style.left = Math.max(8, panel.left - ctx.offsetWidth - 12) + 'px';
    const bottom = U.$('#pill').getBoundingClientRect().top - 12;
    ctx.style.top = U.clamp(rect.top + rect.height / 2 - ctx.offsetHeight / 2, 8, bottom - ctx.offsetHeight) + 'px';
    const controls = Array.from(ctx.children);
    controls.forEach((item, i) => {
      item.tabIndex = -1;
      item.setAttribute('role', 'menuitemradio');
      item.setAttribute('aria-checked', String(items[i].checked));
      if (key === 'font') { item.style.fontFamily = values[i][0]; }
      item.onkeydown = e => {
        e.stopPropagation();
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); item.click(); }
        else if (e.key.startsWith('Arrow')) {
          e.preventDefault();
          const cols = key === 'size' ? 3 : 1;
          const step = { ArrowUp: -cols, ArrowDown: cols, ArrowLeft: -1, ArrowRight: 1 }[e.key];
          controls[(i + step + controls.length) % controls.length].focus();
        } else if (e.key === 'Escape' || e.key === 'Tab') {
          e.preventDefault(); hideMenus();
          if (Editor.cur) { Editor.refocus(); } else { button.focus(); }
        }
      };
    });
    let selected = Math.max(0, items.findIndex(it => it.checked));
    if (key === 'size' && current != null) {
      selected = sizes.reduce((nearest, n, i) => Math.abs(n - current) < Math.abs(sizes[nearest] - current) ? i : nearest, 0);
    }
    controls[selected].focus({ preventScroll: true });
    ctx.scrollTop = 0;
  }

  function bindTextStyle() {
    for (const b of U.$$('#fmtRow button, #alignRow button')) {
      b.setAttribute('aria-label', b.dataset.tip);
      b.addEventListener('click', () => {
        if (b.dataset.align) { format('align', b.dataset.align); }
        else { format(b.dataset.fmt, !currentStyle()[b.dataset.fmt]); }
        Editor.refocus();
      });
    }
    const input = U.$('#fontSize');
    function change(step) {
      if (document.activeElement === input) { input.blur(); }
      stepSize(step);
      Editor.refocus();
    }
    U.$('#sizeDown').onclick = () => change(-1);
    U.$('#sizeUp').onclick = () => change(1);
    const menuButton = U.$('#sizeMenu'), fontButton = U.$('#fontSelect');
    menuButton.onclick = () => toggleTextMenu(menuButton, 'size', sizes.map(s => [s, String(s)]));
    fontButton.onclick = () => toggleTextMenu(fontButton, 'font', FONTS);
    let changed = false;
    input.addEventListener('mousedown', e => {
      if (document.activeElement !== input && e.button === 0) {
        e.preventDefault();
        input.focus();
        input.select();
      }
    });
    input.addEventListener('focus', () => { changed = false; input.select(); });
    input.addEventListener('input', () => { changed = true; });
    function applySize() {
      if (!changed) { return; }
      changed = false;
      const raw = input.value.trim();
      if (/^\d+$/.test(raw)) { format('size', U.clamp(+raw, 8, 200)); }
    }
    input.addEventListener('change', applySize);
    input.addEventListener('blur', () => { applySize(); Chrome.syncText(); });
    input.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.key === 'Enter' || e.key === 'Escape') {
        e.preventDefault();
        if (e.key === 'Escape') { changed = false; } else { applySize(); }
        input.blur();
        Chrome.syncText();
        Editor.refocus();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        changed = true;
        const step = (e.shiftKey ? 10 : 1) * (e.key === 'ArrowUp' ? 1 : -1);
        input.value = String(U.clamp((Number(input.value) || currentStyle().size || 32) + step, 8, 200));
        input.select();
      }
    });
  }

  /* ---------------- inspector: swatches & style ---------------- */
  let popTarget = null, popAnchor = null;

  function buildSwatchRow(el, kind) {
    el.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const b = document.createElement('button');
      b.className = 'sw'; b.setAttribute('data-i', String(i));
      b.setAttribute('data-tip', 'Palette color ' + (i + 1)); b.setAttribute('data-tip-pos', 'left');
      b.addEventListener('click', () => { onSwatch(kind, i); });
      el.appendChild(b);
    }
    const w = document.createElement('button');
    w.className = 'sw wheel';
    w.setAttribute('data-tip', 'Custom color'); w.setAttribute('data-desc', 'Pick any shade with the color mixer'); w.setAttribute('data-tip-pos', 'left');
    w.addEventListener('click', (e) => { e.stopPropagation(); openColorPopover(w, kind); });
    el.appendChild(w);
  }

  function setColor(kind,ref) {
    const hex=Store.resolveColor(ref);
    if(kind==='text'){
      format('color',ref); Editor.refocus(); return;
    }
    if(kind==='fill'){
      if(Tools.tool==='note') ui().noteFill=hex;
      else if(Tools.tool==='shape') ui().shapeFill=hex;
      else applyToSelected('Change fill',o=>{
        if(!hasFill(o))return;
        if(o.type==='sticky'){
          if(ref==='none')return;
          o.ink=inkFor(hex);
        }
        o.fill=hex;
      });
    }else{
      const lines=targets().filter(hasLine);
      if(lines.length){
        applyToSelected('Change color',o=>{
          if(hasLine(o))o[o.type==='shape'?'stroke':'color']=ref;
        });
      }else{
        const custom=ref.startsWith('#');
        Object.assign(Tools.style(),{colorIdx:custom?5:+ref.slice(4),customColor:custom?ref:null});
      }
    }
    Store.scheduleSave();Chrome.sync();Render.request();
  }
  function onSwatch(kind,i){ setColor(kind,'pal:'+i); }

  function syncSwatches(row,ref){
    const hex=ref&&ref!=='none'?Store.resolveColor(ref):null;
    const index=hex?T().palette.findIndex(c=>c.toUpperCase()===hex.toUpperCase()):-1;
    row.querySelectorAll('[data-i]').forEach(b=>b.classList.toggle('sel',+b.dataset.i===index));
    const wheel=row.querySelector('.wheel');
    wheel.classList.toggle('sel',!!hex&&index<0);
    wheel.style.setProperty('--wheel-hole',hex||T().surface);
    row.dataset.hex=hex||'';
    return hex?(index<0?5:index):-1;
  }

    /* ---------------- custom color mixer (no native color dialog) ---------------- */
  function hexToHsv(hex) {
    const h = U.normHex(hex);
    const r = parseInt(h.slice(1, 3), 16) / 255, g = parseInt(h.slice(3, 5), 16) / 255, b = parseInt(h.slice(5, 7), 16) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    let hue = 0;
    if (d) {
      if (mx === r) { hue = ((g - b) / d) % 6; }
      else if (mx === g) { hue = (b - r) / d + 2; }
      else { hue = (r - g) / d + 4; }
      hue *= 60; if (hue < 0) { hue += 360; }
    }
    return { h: hue, s: mx ? d / mx : 0, v: mx };
  }
  function hsvToHex(h, s, v) {
    const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
    let r = 0, g = 0, b = 0;
    if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
    else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
    const to = (n) => { const k = Math.round((n + m) * 255); return (k < 16 ? '0' : '') + Math.max(0, Math.min(255, k)).toString(16); };
    return '#' + (to(r) + to(g) + to(b)).toUpperCase();
  }

  function openColorPopover(anchor, kind) {
    const pop = U.$('#colorPopover');
    popTarget = kind; popAnchor = anchor;
    pop.dataset.kind = kind;
    let cur;
    if(kind==='line'||kind==='pill')cur=U.$('#lineRow').dataset.hex || Tools.style().customColor || T().custom;
    else if(kind==='fill')cur=U.$('#fillRow').dataset.hex || T().orange;
    else cur=Store.resolveColor(currentStyle().color || 'pal:1');
    if (!U.isHex(cur)) { cur = '#EF9876'; }
    cur = U.normHex(cur);
    const recents = loadRecents();
    pop.innerHTML = '<div class="pop-title">Custom color</div>' +
      '<div class="pop-mix">' +
        '<div class="pop-sv" id="popSV" aria-label="Saturation and brightness"><span class="pop-knob" id="popKnob"></span></div>' +
        '<div class="pop-hue" id="popHue" aria-label="Hue"><span class="pop-hue-knob" id="popHueKnob"></span></div>' +
      '</div>' +
      '<div class="pop-row"><button class="pop-sw" id="popPreview" data-tip="Color preview" data-tip-pos="top"></button>' +
      '<input type="text" id="popHex" value="' + cur + '" maxlength="7" spellcheck="false" autocomplete="off" aria-label="Hex color">' +
      '<button class="pop-apply" id="popApply">Apply</button></div>' +
      (recents.length ? '<div class="pop-lbl">Recent</div><div class="pop-swatches" id="popRecents">' + recents.map((c) => '<button class="sw" data-c="' + c + '" style="background:' + c + '" data-tip="' + c + '" data-tip-pos="top"></button>').join('') + '</div>' : '');
    I18n.region(pop);
    pop.classList.remove('hidden');
    const pr = pop.getBoundingClientRect();
    const r = anchor.getBoundingClientRect();
    let left = r.left + r.width / 2 - pr.width / 2;
    if (kind !== 'pill') { left = r.right - pr.width + 14; }
    left = U.clamp(left, 8, window.innerWidth - pr.width - 8);
    let top = r.top - pr.height - 12;
    if (top < 66) { top = Math.min(window.innerHeight - pr.height - 8, r.bottom + 12); }
    pop.style.left = Math.round(left) + 'px';
    pop.style.top = Math.round(top) + 'px';

    const hex = U.$('#popHex'), pv = U.$('#popPreview');
    const sv = U.$('#popSV'), knob = U.$('#popKnob'), hueEl = U.$('#popHue'), hueKnob = U.$('#popHueKnob');
    const st = hexToHsv(cur);
    if (st.s === 0 || st.v === 0) { st.h = hexToHsv(cur).h || 14; }

    function paint(hsv, setHexInput) {
      const full = hsvToHex(hsv.h, 1, 1);
      sv.style.background = 'linear-gradient(to top, #000, rgba(0,0,0,0)), linear-gradient(to right, #FFF, ' + full + ')';
      knob.style.left = (hsv.s * 100) + '%';
      knob.style.top = ((1 - hsv.v) * 100) + '%';
      knob.style.background = hsvToHex(hsv.h, hsv.s, hsv.v);
      hueKnob.style.left = (hsv.h / 360 * 100) + '%';
      hueKnob.style.background = full;
      const out = hsvToHex(hsv.h, hsv.s, hsv.v);
      pv.style.background = out;
      if (setHexInput) { hex.value = out; }
      return out;
    }
    paint(st, false);

    function drag(el, fn) {
      let on = false;
      const fire = (e) => {
        const b = el.getBoundingClientRect();
        fn(U.clamp((e.clientX - b.left) / b.width, 0, 1), U.clamp((e.clientY - b.top) / b.height, 0, 1));
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault(); e.stopPropagation();
        on = true;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
        fire(e);
      });
      el.addEventListener('pointermove', (e) => { if (on) { fire(e); } });
      const end = () => { on = false; };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    }
    drag(sv, (nx, ny) => {
      st.s = nx; st.v = 1 - ny;
      paint(st, true);
    });
    drag(hueEl, (nx) => {
      st.h = Math.min(359.9, nx * 360);
      paint(st, true);
    });
    hex.addEventListener('input', () => {
      if (U.isHex(hex.value)) {
        const n = hexToHsv(hex.value);
        if (n.s > 0 && n.v > 0) { st.h = n.h; }
        st.s = n.s; st.v = n.v;
        paint(st, false);
      }
    });
    hex.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); applyCustom(); }
      else if (e.key === 'Escape') { e.preventDefault(); hideMenus(); Editor.refocus(); }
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
    if (kind) { setColor(kind, hex); }
  }

  function applyPillToSelection(label, change) {
    if (targets().some(hasLine)) { applyToSelected(label, change); }
  }

  function pillClick(i) {
    if (textPalette()) {
      if (i === 5) { openColorPopover(U.$('#pillColors .wheel-btn'), 'text'); }
      else { onSwatch('text', i); }
      return;
    }
    if (i >= 5) {
      const wheel = U.$('#pillColors').querySelector('.wheel-btn');
      openColorPopover(wheel, 'pill');
      Chrome.sync();
      return;
    }
    onSwatch('line',i);
  }

  function widthClick(i) {
    const u = Tools.style();
    if (!targets().some(hasLine)) { delete u.customWidth; u.widthIdx = i; }
    applyPillToSelection('Change width', (o) => {
      if (o.type === 'stroke') {
        const set = Tools.widthSets[o.kind] || Tools.widthSets.pen;
        o.width = set[U.clamp(i, 0, 2)];
        Store.reindex(o);
      } else if (o.type === 'shape' || o.type === 'connector') {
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
      b.className = 'swatch-btn'; b.setAttribute('data-i', String(i));
      b.setAttribute('data-tip', 'Color ' + (i + 1)); b.setAttribute('data-tip-pos', 'top');
      b.addEventListener('click', () => pillClick(i));
      el.appendChild(b);
    }
    const w = document.createElement('button');
    w.className = 'wheel-btn';
    w.setAttribute('data-tip', 'Custom color'); w.setAttribute('data-desc', 'Open the color mixer'); w.setAttribute('data-tip-pos', 'top');
    w.addEventListener('click', (e) => { e.stopPropagation(); pillClick(5); });
    el.appendChild(w);
  }

  function retheme() {
    const t = T();
    U.$$('#lineRow .sw[data-i], #fillRow .sw[data-i], #textColorRow .sw[data-i]').forEach((b) => {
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
  }
  Chrome.retheme = retheme;

  /* ---------------- sync UI with state ---------------- */
  function syncPalette(index, custom) {
    U.$$('#pillColors .swatch-btn').forEach(b => b.classList.toggle('sel', +b.dataset.i === index));
    const wheel = U.$('#pillColors .wheel-btn');
    wheel.classList.toggle('sel', index === 5);
    wheel.style.setProperty('--wheel-hole', index === 5 ? (custom || T().custom) : '#FFFFFF');
  }

  function opacityKey(){
    return Tools.tool==='note'?'noteOpacity':Tools.tool==='text'?'textOpacity':'opacity';
  }
  function showRange(input,output,value,suffix){
    input.value=String(value??(suffix==='%'?100:4));
    output.textContent=value==null?I18n.t('Mixed'):U.round(value,1)+suffix;
    input.setAttribute('aria-valuetext',output.textContent);
  }
  function bindStyleRange(id,out,width){
    const input=U.$(id);
    let edit;
    input.addEventListener('pointerdown',stop);
    input.addEventListener('input',()=>{
      const v=+input.value;
      showRange(input,U.$(out),v,width?' px':'%');
      if(!edit){
        const list=targets().filter(o=>!width||hasLine(o));
        if(list.length)edit={list,change:Store.beginChange(list.map(o=>o.id))};
      }
      if(!edit) Tools.style()[width?'customWidth':opacityKey()]=v;
      else for(const o of edit.list){
        if(!width)o.opacity=v;
        else {
          o.width=v/(o.type==='stroke'?Store.brushScale(o.kind):1);
          Store.reindex(o);
        }
      }
      Render.request();
    });
    input.addEventListener('change',()=>{
      if(edit){edit.change.commit(width?'Change width':'Opacity');edit=null;}
      Store.scheduleSave();Chrome.sync();
    });
  }

  Chrome.syncTool = function () {
    const u = Tools.style(), t = T();
    U.$$('#rail .tool').forEach((b) => {
      const key = b.dataset.tool;
      const active = key === Tools.tool;
      if (b.querySelector('.ink')) {
        const brush = ui().brushes?.[key] || ui();
        const color = brush.colorIdx >= 5 ? brush.customColor : t.palette[brush.colorIdx];
        b.style.setProperty('--ink-color', color || t.custom);
      }
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const asText = textPalette();
    U.$('#pill').classList.toggle('for-text', asText);
    const selected=targets(),lines=selected.filter(hasLine),fills=selected.filter(hasFill);
    const inspector=U.$('#inspector');
    const mode=[Tools.tool,!!lines.length,!!fills.length,asText].join('/');
    if(inspector.dataset.mode!==mode){inspector.dataset.mode=mode;inspector.scrollTop=0;}
    const lineMode=Tools.usesDrawingStyle()||lines.length>0;
    const shape=Tools.tool==='shape',note=Tools.tool==='note';
    U.$('#lineStyle').hidden=!lineMode;
    U.$('#fillStyle').hidden=!shape&&!note&&!fills.length;
    U.$('#noFill').hidden=!shape&&!fills.some(o=>o.type==='shape');
    U.$('#textStyle').hidden=!(asText||selected.some(Typography.isText)||(!Store.sel.size&&Tools.tool==='select'));
    const ref=common(lines,lineRef,u.colorIdx>=5?u.customColor:'pal:'+(u.colorIdx||0));
    const idx=syncSwatches(U.$('#lineRow'),ref);
    if(!asText)syncPalette(idx,ref);
    const fill=common(fills,o=>o.fill||'none',note?ui().noteFill:ui().shapeFill);
    syncSwatches(U.$('#fillRow'),fill);
    U.$('#noFill').classList.toggle('active',fill==='none'||(!fill&&!fills.length));
    const brush=Tools.isBrush()?Tools.tool:'shape';
    const scale=Store.brushScale(brush);
    const width=common(lines,o=>U.round(lineWidth(o),3),u.customWidth||Tools.widthSets[brush][u.widthIdx??1]*scale);
    showRange(U.$('#lineWidth'),U.$('#widthValue'),width,' px');
    const opacity=common(selected,o=>o.opacity??100,u[opacityKey()]??100);
    showRange(U.$('#opacityRange'),U.$('#opacityValue'),opacity,'%');
    Chrome.syncText();
    U.$$('#pillWidths button').forEach(b=>{
      const i=+b.dataset.w;
      const match=lines.length?lines.every(o=>o.width===(Tools.widthSets[o.kind]||Tools.widthSets.shape)[i]):!u.customWidth && i===(u.widthIdx|0);
      b.classList.toggle('sel',match);
    });
  };

  Chrome.sync = function () {
    if (!Store.doc) { return; }
    const u = ui(), t = T();
    Chrome.syncTool();
    renderLayers();
    document.body.classList.toggle('left-collapsed', !!u.leftCollapsed);
    document.body.classList.toggle('right-collapsed', !!u.rightCollapsed);
    // snap
    const st = U.$('#snapToggle');
    st.classList.toggle('on', !!u.snap);
    st.setAttribute('aria-checked', u.snap ? 'true' : 'false');
    // zoom label
    const zl = U.$('#zoomLabel');
    if (zl) { zl.textContent = Chrome.zoomText(); }
    // collapse handles: always on screen so a hidden panel can be brought back
    const hl = U.$('#handleLeft'), hr = U.$('#handleRight');
    if (hl) {
      const tip = u.leftCollapsed ? 'Show tools' : 'Hide tools';
      if (hl.getAttribute('data-tip') !== tip) {
        hl.setAttribute('data-tip', tip);
        hl.setAttribute('data-desc', u.leftCollapsed ? 'Bring the tool rail back' : 'Slide the tool rail away');
      }
      hl.setAttribute('aria-expanded', u.leftCollapsed ? 'false' : 'true');
      if (window.Tooltip) { Tooltip.refresh(hl); }
    }
    if (hr) {
      const tip = u.rightCollapsed ? 'Show panels' : 'Hide panels';
      if (hr.getAttribute('data-tip') !== tip) {
        hr.setAttribute('data-tip', tip);
        hr.setAttribute('data-desc', u.rightCollapsed ? 'Bring layers and style back' : 'Slide layers and style away');
      }
      hr.setAttribute('aria-expanded', u.rightCollapsed ? 'false' : 'true');
      if (window.Tooltip) { Tooltip.refresh(hr); }
    }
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
    if (window.Tabs && Tabs.beginRename) { Tabs.beginRename(Tabs.activeId); }
  }

  function newBoard() {
    if (window.Tabs && Tabs.newBoard) {
      const b = Tabs.newBoard();
      if (b) { Chrome.toast('New board — “' + b.title + '”', 1400); }
      return;
    }
  }

  /* ============================================================
     Custom modal dialogs (no native Windows prompts / file boxes)
     ============================================================ */
  const LAST_DIR_KEY = 'ideas.lastDir.v1';
  let fb = null;          // file browser state
  let modalKeyHandler = null;

  Chrome.isModalOpen = function () {
    const m = U.$('#modalLayer');
    return !!(m && !m.classList.contains('hidden'));
  };

  function closeModal() {
    const m = U.$('#modalLayer');
    if (!m || m.classList.contains('leaving')) { return; }
    m.classList.add('leaving');
    const done = () => {
      if (!m.classList.contains('leaving')) return;
      m.classList.add('hidden');
      m.classList.remove('leaving');
      m.innerHTML = '';
      Render.pruneImages();
      m.setAttribute('aria-hidden', 'true');
      fb = null;
      if (modalKeyHandler) { document.removeEventListener('keydown', modalKeyHandler, true); modalKeyHandler = null; }
      Chrome._modalKey = null;
      if (Chrome._onModalClose) { const f = Chrome._onModalClose; Chrome._onModalClose = null; f(); }
    };
    setTimeout(done, 130);
  }
  Chrome.closeModal = closeModal;

  function openModal(html) {
    Chrome._modalKey = null;
    const m = U.$('#modalLayer');
    if (!m) { return null; }
    hideMenus();
    Tools.releaseKeys();
    if (modalKeyHandler) { document.removeEventListener('keydown', modalKeyHandler, true); }
    m.innerHTML = '<div class="modal-card">' + html + '</div>';
    m.classList.remove('hidden', 'leaving');
    m.setAttribute('aria-hidden', 'false');
    modalKeyHandler = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); }
      else if (Chrome._modalKey) { Chrome._modalKey(e); }
    };
    document.addEventListener('keydown', modalKeyHandler, true);
    I18n.region(m);
    return m.querySelector('.modal-card');
  }

  function modalHead(title, sub) {
    return '<div class="modal-head"><div><div class="modal-title">' + U.escapeHtml(I18n.t(title)) + '</div>' +
      (sub ? '<div class="modal-sub">' + U.escapeHtml(I18n.t(sub)) + '</div>' : '') + '</div>' +
      '<button class="modal-x" id="modalX" aria-label="Close"><svg viewBox="0 0 12 12" width="12" height="12"><path d="M2.4 2.4 L9.6 9.6 M9.6 2.4 L2.4 9.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg></button></div>';
  }

  Object.assign(Chrome, { openModal, modalHead, saveViaDialog });

  Chrome.confirmClose = function (title, onConfirm) {
    const card = openModal(modalHead('Close “' + title + '”?',
      'This board will stay in your library. You can reopen it at any time.') +
      '<div class="key-footer"><button class="btn ghost" id="cancelClose">Cancel</button>' +
      '<button class="btn danger" id="removeBoard">Close tab</button></div>');
    card.classList.add('close-board');
    card.querySelector('#modalX').onclick = closeModal;
    const cancel = card.querySelector('#cancelClose');
    cancel.onclick = closeModal;
    cancel.focus();
    card.querySelector('#removeBoard').onclick = () => { closeModal(); onConfirm(); };
  };

  Chrome.openShortcuts = function () {
    const commands = [
      ['Undo', 'Ctrl Z'], ['Redo', 'Ctrl Y / Ctrl Shift Z'],
      ['Copy / Cut / Paste', 'Ctrl C / X / V'], ['Duplicate', 'Ctrl D'],
      ['Select all', 'Ctrl A'], ['Bold / Italic / Underline', 'Ctrl B / I / U'],
      ['Text size', 'Ctrl Shift , / .'], ['Strikethrough', 'Ctrl Shift X'],
      ['Group / Ungroup', 'Ctrl G / Ctrl Shift G'],
      ['Library / Settings', 'Ctrl L / Ctrl ,'], ['Focus mode', 'Tab'],
      ['Search', 'Ctrl F / K'], ['Pan', 'Hold Space'],
      ['Fit board / Actual size', 'Shift 1 / Ctrl 0'],
      ['New / Close board', 'Ctrl T / W'], ['Switch board', 'Ctrl Tab'],
      ['Open board', 'Ctrl O'], ['Save a copy', 'Ctrl S'], ['Export PNG', 'Ctrl Shift S']
    ];
    const buttons = U.$$('#rail .tool');
    const card = openModal(
      modalHead('Keyboard shortcuts', 'Hold a key to use a tool temporarily. Click the toolbar to keep it selected.') +
      '<div class="key-columns"><section><h3>Tools</h3>' +
      buttons.map((b) => '<div>' + U.escapeHtml(b.dataset.tip) +
        '<button class="btn small ghost key-bind" aria-label="Change shortcut for ' + U.escapeHtml(b.dataset.tip) + '"></button></div>').join('') +
      '</section><section><h3>Canvas &amp; boards</h3>' +
      commands.map(([label, keys]) => '<div>' + label + '<kbd>' + keys + '</kbd></div>').join('') +
      '</section></div><div class="key-footer"><span role="status"></span>' +
      '<button class="btn small ghost" id="resetKeys">Reset keys</button></div>');
    card.querySelector('#modalX').onclick = closeModal;
    card.querySelector('#modalX').focus();
    const shortcuts = card.querySelectorAll('.key-bind');
    const status = card.querySelector('[role=status]');
    let editing = null;
    function paint() {
      shortcuts.forEach((key, index) => {
        const tool = buttons[index];
        const active = editing === tool;
        key.textContent = active ? '…' : tool.dataset.keys;
        key.classList.toggle('primary', active);
        key.classList.toggle('ghost', !active);
      });
      status.textContent = editing ? (I18n.ru() ? 'Выберите клавишу A–Z для инструмента «'+I18n.t(editing.dataset.tip)+'». Занятые клавиши поменяются местами.' : 'Press A–Z for ' + editing.dataset.tip + '. Assigned keys will swap.') :
        I18n.t('Click a tool key to change it. Keys use the same positions in every layout.');
    }
    shortcuts.forEach((key, index) => {
      key.onclick = () => { editing = editing === buttons[index] ? null : buttons[index]; paint(); };
    });
    card.querySelector('#resetKeys').onclick = () => { editing = null; App.bindTool(); paint(); };
    Chrome._modalKey = (e) => {
      if (!editing || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || !/^Key[A-Z]$/.test(e.code)) { return; }
      e.preventDefault();
      if (e.repeat) { return; }
      App.bindTool(editing.dataset.tool, e.code.slice(3));
      editing = null;
      paint();
    };
    paint();
  };

  function fmtSize(n) {
    if (!n || n < 0) { return ''; }
    if (n < 1024) { return n + ' B'; }
    if (n < 1024 * 1024) { return Math.round(n / 1024) + ' KB'; }
    return (Math.round(n / 1024 / 1024 * 10) / 10) + ' MB';
  }
  function fmtDate(ms) {
    if (!ms) { return ''; }
    try {
      const d = new Date(ms);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ' ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function joinPath(dir, name) {
    const d = String(dir || '');
    if (!d) { return name; }
    const sep = d.indexOf('\\') >= 0 ? '\\' : '/';
    return d.replace(/[\\/]+$/, '') + sep + name;
  }

  function pathSegments(dir) {
    const s = String(dir || '');
    const out = [];
    if (/^[A-Za-z]:[\\/]/.test(s)) {
      let rest = s.slice(3).replace(/[\\/]+$/, '');
      out.push({ label: s.slice(0, 2) + '\\', path: s.slice(0, 3) });
      let acc = s.slice(0, 3);
      if (rest) {
        for (const part of rest.split(/[\\/]+/)) {
          acc = joinPath(acc, part);
          out.push({ label: part, path: acc });
        }
      }
    } else {
      const parts = s.split('/').filter(Boolean);
      let acc = s.charAt(0) === '/' ? '/' : '';
      for (const part of parts) {
        acc = acc === '/' ? '/' + part : (acc ? acc + '/' + part : part);
        out.push({ label: part, path: acc });
      }
    }
    return out;
  }

  function openFileDialog(opts) {
    const o = opts || {};
    const desktop = window.desktop;
    if (!desktop || !desktop.fsList) {
      // browser fallback: download (save) or temporary file input (open)
      if (o.fallbackSave) { o.fallbackSave(); return; }
      if (o.fallbackOpen) { o.fallbackOpen(); return; }
      return;
    }
    const mode = o.mode === 'open' ? 'open' : 'save';
    const ext = String(o.ext || '').toLowerCase().replace(/^\./, '');
    const suffix = o.suffix || (ext ? '.' + ext : '');
    let startDir = '';
    try { startDir = localStorage.getItem(LAST_DIR_KEY) || ''; } catch (e) { startDir = ''; }
    fb = {
      mode: mode, dir: startDir, entries: [], sel: null,
      ext: ext, exts: (o.exts || (ext ? [ext] : [])).map((x) => String(x).toLowerCase()),
      suffix: suffix, name: o.defaultName || '', onPick: o.onPick || null, busy: false,
      readMode: o.readMode || 'text'
    };
    const card = openModal(
      modalHead(o.title || (mode === 'save' ? 'Save file' : 'Open file'), o.sub || '') +
      '<div class="fb-body">' +
        '<div class="fb-side" id="fbPlaces"></div>' +
        '<div class="fb-main">' +
          '<div class="fb-path"><button class="fb-up" id="fbUp" data-tip="Up one folder" data-keys="Alt ↑" data-tip-pos="top" aria-label="Up one folder"><svg viewBox="0 0 14 14" width="13" height="13"><path d="M7 11.5 V3 M3 6.8 L7 2.8 L11 6.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"></path></svg></button><div class="fb-crumb" id="fbCrumb"></div></div>' +
          '<div class="fb-list" id="fbList" tabindex="0"></div>' +
        '</div>' +
      '</div>' +
      '<div class="fb-foot">' +
        '<div class="fb-name-wrap"><span class="fb-name-lbl">File name</span><input type="text" id="fbName" class="fb-name" spellcheck="false" autocomplete="off" aria-label="File name"></div>' +
        '<div class="fb-actions"><button class="btn ghost" id="fbCancel">Cancel</button><button class="btn primary" id="fbOk">' + (mode === 'save' ? 'Save' : 'Open') + '</button></div>' +
      '</div>' +
      '<div class="modal-msg" id="fbMsg" role="alert"></div>'
    );
    if (!card) { return; }
    const q = (s) => card.querySelector(s);
    q('#modalX').addEventListener('click', closeModal);
    q('#fbCancel').addEventListener('click', closeModal);
    q('#fbOk').addEventListener('click', () => fbConfirm());
    const nameInp = q('#fbName');
    nameInp.value = fb.name;
    nameInp.addEventListener('input', () => { fb.name = nameInp.value; fbSetMsg(''); });
    nameInp.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { e.preventDefault(); if (!e.repeat) { fbConfirm(); } }
    });
    q('#fbUp').addEventListener('click', () => { if (fb && fb.parent) { fbLoad(fb.parent); } });
    q('#fbList').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && fb && fb.sel) { e.preventDefault(); if (fb.sel.isDir) { fbLoad(fb.sel.path); } else { fbConfirm(); } }
    });
    q('#fbList').addEventListener('contextmenu', (e) => e.preventDefault());
    Chrome._modalKey = (e) => {
      if (e.altKey && e.key === 'ArrowUp' && fb && fb.parent) { e.preventDefault(); fbLoad(fb.parent); }
      else if ((e.ctrlKey || e.metaKey) && e.code === 'KeyL') { e.preventDefault(); try { nameInp.focus(); nameInp.select(); } catch (err) { /* ignore */ } }
    };
    if (desktop.fsPlaces) {
      desktop.fsPlaces().then((res) => {
        const box = q('#fbPlaces');
        if (!box || !fb) { return; }
        let html = '<div class="fb-side-title">Quick access</div>';
        for (const p of (res && res.places) || []) {
          html += '<button class="fb-place" data-path="' + U.escapeHtml(p.path) + '"><svg viewBox="0 0 16 14" width="15" height="13"><path d="M1 3.2 A1.2 1.2 0 0 1 2.2 2 H6 L7.6 3.8 H13.8 A1.2 1.2 0 0 1 15 5 V11 A1.2 1.2 0 0 1 13.8 12.2 H2.2 A1.2 1.2 0 0 1 1 11 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"></path></svg><span>' + U.escapeHtml(p.name) + '</span></button>';
        }
        box.innerHTML = html;
        box.querySelectorAll('.fb-place').forEach((b) => {
          b.addEventListener('click', () => { fbLoad(b.getAttribute('data-path')); });
        });
      });
    }
    fbLoad(fb.dir || '');
    if (mode === 'save') {
      setTimeout(() => { try { nameInp.focus(); nameInp.select(); } catch (e) { /* ignore */ } }, 30);
    }
  }
  Chrome.openFileDialog = openFileDialog;

  // Image tool: pick a picture through the custom file browser, never a native dialog.
  Chrome.openImageDialog = function (onPick) {
    const desktop = window.desktop;
    const exts = ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif', 'svg'];
    if (!desktop || !desktop.fsList) {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = 'image/*';
      inp.addEventListener('change', () => {
        const f = inp.files && inp.files[0];
        if (!f) { return; }
        const r = new FileReader();
        r.onload = () => { if (onPick) { onPick(String(r.result || '')); } };
        r.readAsDataURL(f);
      });
      inp.click();
      return;
    }
    openFileDialog({
      mode: 'open', title: 'Place an image', sub: 'Pick a PNG, JPG, GIF, WebP or SVG — it is placed where you clicked',
      exts: exts, readMode: 'dataurl',
      onPick: (info) => { if (onPick) { onPick(String((info && info.data) || '')); } }
    });
  };

  function fbSetMsg(text) {
    if (fb && fb.replacePath) {
      fb.replacePath = null;
      U.$('#fbOk').textContent = I18n.t('Save');
    }
    const m = U.$('#fbMsg');
    if (m) { m.textContent = I18n.t(text || ''); m.classList.toggle('on', !!text); }
  }

  function fbLoad(dir) {
    const desktop = window.desktop;
    if (!desktop || !desktop.fsList || !fb) { return; }
    fbSetMsg('');
    desktop.fsList(dir).then((res) => {
      if (!fb || !U.$('#fbList')) { return; }
      if (!res || !res.ok) { fbSetMsg(res && res.error ? 'Cannot open folder: ' + res.error : 'Cannot open folder'); return; }
      fb.dir = res.path; fb.parent = res.parent; fb.entries = res.entries || []; fb.sel = null;
      try { localStorage.setItem(LAST_DIR_KEY, res.path); } catch (e) { /* ignore */ }
      const crumb = U.$('#fbCrumb');
      const segs = pathSegments(res.path);
      if (crumb) {
        crumb.innerHTML = segs.map((s, i) => '<button class="fb-seg" data-path="' + U.escapeHtml(s.path) + '">' + U.escapeHtml(s.label) + '</button>' + (i < segs.length - 1 ? '<span class="fb-sep">›</span>' : '')).join('');
        crumb.querySelectorAll('.fb-seg').forEach((b) => {
          b.addEventListener('click', () => fbLoad(b.getAttribute('data-path')));
        });
        crumb.scrollLeft = crumb.scrollWidth;
      }
      fbRenderList();
    });
  }

  function fbRenderList() {
    const list = U.$('#fbList');
    if (!list || !fb) { return; }
    const items = fb.entries.filter((e) => e.isDir || (fb.mode === 'open' && fb.exts.indexOf(e.ext) >= 0) || (fb.mode === 'save' && fb.exts.indexOf(e.ext) >= 0));
    if (!items.length) {
      list.innerHTML = '<div class="fb-empty">' + (fb.mode === 'save' ? 'No folders here' : 'No matching files in this folder') + '</div>';
      return;
    }
    let html = '';
    for (const e of items) {
      const ic = e.isDir
        ? '<svg viewBox="0 0 20 18" width="19" height="17"><path d="M1.5 4 A1.6 1.6 0 0 1 3.1 2.4 H7.6 L9.6 4.6 H16.9 A1.6 1.6 0 0 1 18.5 6.2 V14 A1.6 1.6 0 0 1 16.9 15.6 H3.1 A1.6 1.6 0 0 1 1.5 14 Z" fill="currentColor" opacity=".2"></path><path d="M1.5 4 A1.6 1.6 0 0 1 3.1 2.4 H7.6 L9.6 4.6 H16.9 A1.6 1.6 0 0 1 18.5 6.2 V14 A1.6 1.6 0 0 1 16.9 15.6 H3.1 A1.6 1.6 0 0 1 1.5 14 Z" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"></path></svg>'
        : '<svg viewBox="0 0 16 18" width="15" height="17"><path d="M2 2.6 A1.6 1.6 0 0 1 3.6 1 H9.6 L14 5.4 V15.4 A1.6 1.6 0 0 1 12.4 17 H3.6 A1.6 1.6 0 0 1 2 15.4 Z" fill="currentColor" opacity=".14"></path><path d="M2 2.6 A1.6 1.6 0 0 1 3.6 1 H9.6 L14 5.4 V15.4 A1.6 1.6 0 0 1 12.4 17 H3.6 A1.6 1.6 0 0 1 2 15.4 Z M9.6 1 V5.4 H14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"></path></svg>';
      html += '<div class="fb-row' + (e.isDir ? ' dir' : '') + '" data-i="' + items.indexOf(e) + '" tabindex="-1">' +
        '<span class="fb-ic">' + ic + '</span>' +
        '<span class="fb-nm">' + U.escapeHtml(e.name) + '</span>' +
        '<span class="fb-meta">' + (e.isDir ? 'Folder' : fmtSize(e.size)) + '</span>' +
        '<span class="fb-meta fb-date">' + fmtDate(e.mtime) + '</span>' +
        '</div>';
    }
    list.innerHTML = html;
    list.querySelectorAll('.fb-row').forEach((row) => {
      const e = items[parseInt(row.getAttribute('data-i'), 10)];
      row.addEventListener('click', () => {
        list.querySelectorAll('.fb-row.sel').forEach((r) => r.classList.remove('sel'));
        row.classList.add('sel');
        fb.sel = e;
        if (!e.isDir) {
          fb.name = e.name;
          const inp = U.$('#fbName');
          if (inp) { inp.value = e.name; }
          fbSetMsg('');
        }
      });
      row.addEventListener('dblclick', () => {
        if (e.isDir) { fbLoad(e.path); }
        else { fb.sel = e; fb.name = e.name; fbConfirm(); }
      });
    });
    list.scrollTop = 0;
  }

  function fbConfirm() {
    if (!fb || fb.busy) { return; }
    const desktop = window.desktop;
    const nameInp = U.$('#fbName');
    const raw = String((nameInp && nameInp.value) || fb.name || '').trim();
    if (fb.mode === 'open') {
      let target = null;
      if (raw && /[\\/]/.test(raw)) { target = raw; }
      else if (fb.sel && !fb.sel.isDir && (!raw || raw.toLowerCase() === fb.sel.name.toLowerCase())) { target = fb.sel.path; }
      else if (raw) { target = joinPath(fb.dir, raw); }
      if (!target) { fbSetMsg('Pick a file or type its name'); return; }
      if (/[\\/][^\\/]*\.\.($|[\\/])/.test(raw) || raw.indexOf('..') >= 0 && /[\\/]/.test(raw)) { /* fs layer validates too */ }
      fb.busy = true;
      fbSetMsg('');
      desktop.fsExists && desktop.fsExists(target).then((exists) => {
        if (!exists) { fb.busy = false; fbSetMsg('That file does not exist'); return; }
        const pick = fb.onPick;
        const done = () => closeModal();
        const rmode = fb.readMode || 'text';
        const readP = desktop.fsRead ? desktop.fsRead({ path: target, mode: rmode }) : Promise.resolve({ ok: false, error: 'unavailable' });
        readP.then((res) => {
          fb.busy = false;
          if (!res || !res.ok) { fbSetMsg('Cannot read file: ' + ((res && res.error) || 'error')); return; }
          done();
          if (pick) { pick({ path: res.path || target, name: res.name || raw, data: rmode === 'dataurl' ? res.dataUrl : res.data, dataUrl: res.dataUrl }); }
        });
      });
      return;
    }
    // save
    if (!raw) { fbSetMsg('Enter a file name'); if (nameInp) { nameInp.focus(); } return; }
    if (/[\\/:*?"<>|]/.test(raw)) { fbSetMsg('A file name cannot contain \\ / : * ? " < > |'); return; }
    let fname = raw;
    if (fb.suffix && fname.toLowerCase().indexOf(fb.suffix.toLowerCase(), fname.length - fb.suffix.length) < 0) { fname += fb.suffix; }
    const target = raw.indexOf('\\') >= 0 || raw.indexOf('/') >= 0 ? raw : joinPath(fb.dir, fname);
    const dialog = fb;
    const overwrite = fb.replacePath === target;
    fb.busy = true;
    fbSetMsg('');
    const pick = fb.onPick;
    desktop.fsWrite({ path: target, data: fb.data, encoding: fb.encoding || 'utf8', overwrite }).then((res) => {
      if (fb !== dialog) { return; }
      fb.busy = false;
      if (res && res.exists) {
        fbSetMsg('“' + fname + '” already exists. Replace this file or choose another name.');
        fb.replacePath = target;
        U.$('#fbOk').textContent = I18n.t('Replace');
        return;
      }
      if (!res || !res.ok) { fbSetMsg('Cannot save: ' + ((res && res.error) || 'error')); return; }
      closeModal();
      if (pick) { pick({ path: res.path || target, name: res.name || fname }); }
    });
  }

  // Save through the custom file dialog; falls back to a plain download in a browser.
  function saveViaDialog(opts) {
    return new Promise((resolve) => {
      let settled = false;
      const finish = (r) => { if (!settled) { settled = true; resolve(r); } };
      if (!window.desktop || !window.desktop.fsList) {
        try {
          if (opts.fallback) { opts.fallback(); } else { finish({ ok: false, error: 'Desktop file access is unavailable' }); return; }
          finish({ ok: true });
        } catch (e) { finish({ ok: false, error: String(e && e.message || e) }); }
        return;
      }
      Chrome._onModalClose = () => finish({ ok: false, canceled: true });
      openFileDialog({
        mode: 'save', title: opts.title, sub: opts.sub, defaultName: opts.defaultName,
        exts: opts.exts, suffix: opts.suffix, ext: opts.exts && opts.exts[0]
      });
      if (fb) {
        fb.data = opts.data; fb.encoding = opts.encoding || 'utf8';
        fb.onPick = (info) => finish({ ok: true, path: info && info.path });
      }
    });
  }

  function downloadFallback(name, href, revoke) {
    const a = document.createElement('a');
    a.href = href; a.download = name; a.click();
    if (revoke) { setTimeout(() => URL.revokeObjectURL(href), 2000); }
  }

  function exportBoard() {
    const name = safeName(Store.doc.title) + '.ideas.json';
    const data = JSON.stringify(Store.serialize(), null, 1);
    saveViaDialog({
      title: 'Export board', sub: 'Choose where to save the .ideas.json file',
      defaultName: name, exts: ['json'], suffix: '.json', data: data,
      fallback: () => { const blob = new Blob([data], { type: 'application/json' }); downloadFallback(name, URL.createObjectURL(blob), true); }
    }).then((res) => {
      if (res.canceled) { return; }
      if (res.ok) { Chrome.toast('Board exported — ' + (res.path || name)); } else { Chrome.toast('Export failed' + (res.error ? ': ' + res.error : '')); }
    });
  }

  function importBoardData(text) {
    // Tolerate a UTF-8 BOM (Windows Notepad / PowerShell writes one) and blank padding.
    const src = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
    let data = null;
    try { data = JSON.parse(src); } catch (e) { data = null; }
    if (!data || typeof data !== 'object' || !data.objects || !data.layers) {
      Chrome.toast('That file is not an Ideas board'); return;
    }
    if (!Tabs.demo && !Tabs.newBoard()) { return; }
    Store.ready = true;
    if (App.importDoc) { App.importDoc(data); }
    Chrome.toast('Board imported');
  }

  function importBoard() {
    const desktop = window.desktop;
    if (desktop && desktop.fsList) {
      openFileDialog({
        mode: 'open', title: 'Import board', sub: 'Pick an .ideas.json board file',
        exts: ['json'],
        onPick: (info) => { importBoardData(String(info.data || '')); }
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
  Chrome.importBoard = importBoard;
  Chrome.exportBoard = exportBoard;

  function exportPNG() { return BoardExport.save('png'); }

  function boardMenuItems() {
    return [
      { label:'Project library', k:'Ctrl L', action:()=>Workspace.open('library') },
      { label:'Settings', k:'Ctrl ,', action:()=>Workspace.open('settings') },
      { label:'Brush presets', action:()=>Workspace.open('brushes') },
      { sep:true },
      { label: 'Undo', k: 'Ctrl Z', disabled: !Store.canUndo(), action: Store.undo },
      { label: 'Redo', k: 'Ctrl Y', disabled: !Store.canRedo(), action: Store.redo },
      { sep: true },
      { label: 'Rename board…', k: 'F2', action: beginRename },
      { label: 'New board', k: 'Ctrl T', action: newBoard },
      { label: 'Duplicate board', action: () => { if (window.Tabs) { Tabs.duplicate(Tabs.activeId); } } },
      { sep: true },
      { label: 'Open board…', k: 'Ctrl O', action: importBoard },
      { label: 'Save a copy (.json)…', k: 'Ctrl S', action: exportBoard },
      { label: 'Export as PNG…', k: 'Ctrl Shift S', action: exportPNG },
      { label: 'Export as PDF…', action: ()=>BoardExport.save('pdf') },
      ...(Store.sel.size ? [{label:'Export selection…',action:()=>Workspace.open('export')}] : []),
      { sep: true },
      { label: 'Toggle grid', checked: !!Store.doc.ui.showGrid, k: "Ctrl '", action: () => { Store.doc.ui.showGrid = !Store.doc.ui.showGrid; Store.scheduleSave(); Render.request(); } },
      { label: 'Zoom to fit', k: 'Shift 1', action: () => Render.zoomToFit(true) },
      { label: 'Reset zoom to 100%', k: 'Ctrl 0', action: () => App.resetZoom() },
      { sep: true },
      { label: 'Focus mode', k:'Tab', action:Workspace.focus },
      { label: 'Keyboard shortcuts…', k: 'F1', action: Chrome.openShortcuts },
      { label:'AI · MCP', action:()=>Workspace.open('ai') },
      { label: 'Quick tour', action:()=>Workspace.open('tour') },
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
    Render.clampCam(cam);
    Render.request();
    if (App.updateStatus) { App.updateStatus(); }
  }

  /* ---------------- init ---------------- */
  Chrome.init = function () {
    // rail
    U.$$('#rail .tool').forEach((b) => {
      b.addEventListener('click', () => { Tools.setTool(b.getAttribute('data-tool')); });
    });

    // collapse handles: always visible, flip the state of the *current* board
    U.$('#handleLeft').addEventListener('click', () => {
      const u = ui(); u.leftCollapsed = !u.leftCollapsed;
      Store.scheduleSave(); Chrome.sync(); Render.request();
    });
    U.$('#handleRight').addEventListener('click', () => {
      const u = ui(); u.rightCollapsed = !u.rightCollapsed;
      Store.scheduleSave(); Chrome.sync(); Render.request();
    });

    // inspector
    const inspector = U.$('#inspector'), handle = U.$('#handleRight');
    new ResizeObserver(() => {
      handle.style.top = (inspector.offsetTop + (inspector.offsetHeight - handle.offsetHeight) / 2) + 'px';
    }).observe(inspector);
    buildSwatchRow(U.$('#lineRow'), 'line');
    buildSwatchRow(U.$('#fillRow'), 'fill');
    U.$('#noFill').onclick=()=>setColor('fill','none');
    buildSwatchRow(U.$('#textColorRow'), 'text');
    bindLayerList();
    U.$('#addLayerBtn').addEventListener('click', () => {
      const d = Store.doc;
      const id = U.uid('L');
      const n = d.layers.length + 1;
      d.layers.push({ id: id, name: (I18n.ru()?'Слой ':'Layer ') + n, kind: 'layer', visible: true, locked: false });
      d.ui.activeLayer = id;
      d.activeLayer = id;
      Store.scheduleSave(); Chrome.sync(); Render.request();
      Chrome.toast(I18n.ru()?'Добавлен слой '+n:'Layer ' + n + ' added', 1400);
    });
    bindTextStyle();

    bindStyleRange('#lineWidth','#widthValue',true);
    bindStyleRange('#opacityRange','#opacityValue',false);

    // pill
    buildPill();
    U.$$('#pillWidths button').forEach((b) => {
      b.addEventListener('click', () => widthClick(parseInt(b.getAttribute('data-w'), 10)));
    });
    U.$('#snapToggle').addEventListener('click', () => {
      const u = ui();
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
      ui().theme = name;
      Tabs.prefs.theme = name;
      Store.scheduleSave();
      retheme();
      Chrome.sync();
      Render.request();
      Chrome.toast(name === 'dark' ? 'Dark theme' : 'Light theme', 1200);
    });

    // custom window controls (frameless window)
    const wMin = U.$('#winMin'), wMax = U.$('#winMax'), wClose = U.$('#winClose');
    const desktop = window.desktop;
    if (desktop && desktop.winMinimize) {
      wMin.addEventListener('click', () => { desktop.winMinimize(); });
      wMax.addEventListener('click', () => { desktop.winToggleMax(); });
      wClose.addEventListener('click', () => { desktop.winClose(); });
      const applyWinState = (st) => {
        const mx = !!(st && (st.maximized || st.fullscreen));
        document.body.classList.toggle('win-max', mx);
        const tip = mx ? 'Restore down' : 'Maximize';
        if (wMax.getAttribute('data-tip') !== tip) {
          wMax.setAttribute('data-tip', tip);
          if (window.Tooltip) { Tooltip.refresh(wMax); }
        }
      };
      if (desktop.onWinState) { desktop.onWinState(applyWinState); }
      if (desktop.winState) { desktop.winState().then(applyWinState).catch(() => {}); }
    } else {
      const wc = U.$('#winControls');
      if (wc) { wc.classList.add('hidden'); }
    }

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
      if (t.closest('.menu, .popover, #boardMenuBtn, #fontSelect, #sizeMenu')) { return; }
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
