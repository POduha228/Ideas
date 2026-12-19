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
  function renderLayers() {
    const list = U.$('#layerList');
    if (!list) { return; }
    const d = Store.doc, u = ui();
    const active = u.activeLayer || d.activeLayer || (d.layers[0] && d.layers[0].id);
    let html = '';
    for (const L of d.layers) {
      const isAct = L.id === active;
      const tip = (L.locked ? 'Locked layer — ' : '') + 'Click to make active';
      html += '<div class="layer-row' + (isAct ? ' active' : '') + (L.visible ? '' : ' hidden-layer') + '" data-id="' + U.escapeHtml(L.id) + '" data-tip="' + U.escapeHtml(L.name) + '" data-desc="' + tip + '" data-tip-pos="left">' +
        '<div class="layer-glyph">' + glyphFor(L.kind) + '</div>' +
        '<div class="layer-name">' + U.escapeHtml(L.name) + '</div>' +
        '<button class="layer-btn eye' + (L.visible ? '' : ' off') + '" data-tip="' + (L.visible ? 'Hide layer' : 'Show layer') + '" data-tip-pos="left">' + (L.visible ? IC.eyeOn : IC.eyeOff) + '</button>' +
        '<button class="layer-btn lock' + (L.locked ? ' locked' : '') + '" data-tip="' + (L.locked ? 'Unlock layer' : 'Lock layer') + '" data-tip-pos="left">' + (L.locked ? IC.lockOn : IC.lockOff) + '</button>' +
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
    const u = ui();
    let cur;
    if (kind === 'pill') { cur = u.customColor || T().custom; }
    else if (kind === 'fill') { cur = u.fillColor || (u.fillRef && u.fillRef.charAt(0) === '#' ? u.fillRef : null) || T().orange; }
    else { cur = (u.textColorRef && u.textColorRef.charAt(0) === '#') ? u.textColorRef : (u.customColor || T().orange); }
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
      else if (e.key === 'Escape') { e.preventDefault(); hideMenus(); }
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
    const curFont = pt ? (pt.font || FONTS[0][0]) : (u.font || FONTS[0][0]);
    const fl = U.$('#fontLabel');
    if (fl) { fl.textContent = fontLabel(curFont); }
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
    if (window.Tabs && Tabs.beginRename) { Tabs.beginRename(Tabs.activeId); }
  }

  function newBoard() {
    if (window.Tabs && Tabs.newBoard) {
      const b = Tabs.newBoard();
      if (b) { Chrome.toast('New board — “' + b.title + '”. Restore demo board brings the demo back', 2600); }
      return;
    }
  }

  function restoreDemo() {
    if (Store.ready) { Store.resetAll(); } else {
      const seed = Store.buildSeed();
      Store.adoptDoc(seed.doc);
    }
    if (App.onBoardReplaced) { App.onBoardReplaced(); }
    if (window.Tabs && Tabs.activeId) { Tabs.rename(Tabs.activeId, Store.doc.title || 'Launch'); }
    Chrome.toast('Demo board restored', 1800);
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
    if (!m) { return; }
    m.classList.add('leaving');
    const done = () => {
      m.classList.add('hidden');
      m.classList.remove('leaving');
      m.innerHTML = '';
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
    const m = U.$('#modalLayer');
    if (!m) { return null; }
    if (modalKeyHandler) { document.removeEventListener('keydown', modalKeyHandler, true); }
    m.innerHTML = '<div class="modal-card">' + html + '</div>';
    m.classList.remove('hidden', 'leaving');
    m.setAttribute('aria-hidden', 'false');
    modalKeyHandler = (e) => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeModal(); }
      else if (Chrome._modalKey) { Chrome._modalKey(e); }
    };
    document.addEventListener('keydown', modalKeyHandler, true);
    return m.querySelector('.modal-card');
  }

  function modalHead(title, sub) {
    return '<div class="modal-head"><div><div class="modal-title">' + U.escapeHtml(title) + '</div>' +
      (sub ? '<div class="modal-sub">' + U.escapeHtml(sub) + '</div>' : '') + '</div>' +
      '<button class="modal-x" id="modalX" aria-label="Close"><svg viewBox="0 0 12 12" width="12" height="12"><path d="M2.4 2.4 L9.6 9.6 M9.6 2.4 L2.4 9.6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"></path></svg></button></div>';
  }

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
      if (e.key === 'Enter') { e.preventDefault(); fbConfirm(); }
    });
    q('#fbUp').addEventListener('click', () => { if (fb && fb.parent) { fbLoad(fb.parent); } });
    q('#fbList').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && fb && fb.sel) { e.preventDefault(); if (fb.sel.isDir) { fbLoad(fb.sel.path); } else { fbConfirm(); } }
    });
    q('#fbList').addEventListener('contextmenu', (e) => e.preventDefault());
    Chrome._modalKey = (e) => {
      if (e.altKey && e.key === 'ArrowUp' && fb && fb.parent) { e.preventDefault(); fbLoad(fb.parent); }
      else if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L')) { e.preventDefault(); try { nameInp.focus(); nameInp.select(); } catch (err) { /* ignore */ } }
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
    const m = U.$('#fbMsg');
    if (m) { m.textContent = text || ''; m.classList.toggle('on', !!text); }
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
    fb.busy = true;
    fbSetMsg('');
    const pick = fb.onPick;
    desktop.fsWrite({ path: target, data: fb.data, encoding: fb.encoding || 'utf8' }).then((res) => {
      fb.busy = false;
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
    saveViaDialog({
      title: 'Export as PNG', sub: 'Choose where to save the image',
      defaultName: name, exts: ['png'], suffix: '.png', data: dataUrl, encoding: 'base64',
      fallback: () => downloadFallback(name, dataUrl, false)
    }).then((res) => {
      if (res.canceled) { return; }
      if (res.ok) { Chrome.toast('PNG exported — ' + (res.path || name)); } else { Chrome.toast('Export failed' + (res.error ? ': ' + res.error : '')); }
    });
  }

  /* ---------------- version history (in-app git checkpoints) ---------------- */
  function fmtCommitDate(iso) {
    try {
      const d = new Date(iso);
      return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) + ', ' + d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    } catch (e) { return String(iso || ''); }
  }
  function openVersionsDialog() {
    const desktop = window.desktop;
    if (!desktop || !desktop.gitInfo) { Chrome.toast('Version history is available in the desktop app'); return; }
    openModal(
      modalHead('Version history', 'One-click rollback — every checkpoint is a local git commit') +
      '<div class="ver-new"><input type="text" id="verMsg" class="ver-input" maxlength="120" spellcheck="false" autocomplete="off" placeholder="Checkpoint note — e.g. before redesigning panels" aria-label="Checkpoint note"><button class="btn primary" id="verAdd">Create checkpoint</button></div>' +
      '<div class="ver-msg" id="verMsgLine" role="alert"></div>' +
      '<div class="ver-list" id="verList"><div class="ver-empty">Loading versions…</div></div>' +
      '<div class="ver-foot"><span id="verBranch"></span><span class="ver-foot-note">Restoring replaces the working files with the chosen version and relaunches Ideas.</span></div>'
    );
    const card = U.$('#modalLayer .modal-card');
    if (!card) { return; }
    const q = (s) => card.querySelector(s);
    q('#modalX').addEventListener('click', closeModal);
    const msgInp = q('#verMsg'), msgLine = q('#verMsgLine'), list = q('#verList');

    function say(text, kind) {
      msgLine.textContent = text || '';
      msgLine.className = 'ver-msg' + (text ? ' on' : '') + (kind ? ' ' + kind : '');
    }
    function loadList() {
      desktop.gitInfo().then((info) => {
        if (!U.$('#verList')) { return; }
        if (!info || !info.ok) {
          list.innerHTML = '<div class="ver-empty">' + U.escapeHtml((info && info.error) || 'Git repository is not available') + '</div>';
          q('#verBranch').textContent = '';
          return;
        }
        q('#verBranch').textContent = 'Branch ' + (info.branch || 'main') + ' · ' + info.commits.length + ' versions' + (info.changes ? ' · ' + info.changes + ' uncommitted change' + (info.changes === 1 ? '' : 's') : '');
        if (!info.commits.length) {
          list.innerHTML = '<div class="ver-empty">No checkpoints yet — create the first one above.</div>';
          return;
        }
        list.innerHTML = info.commits.map((c, i) =>
          '<div class="ver-row" data-hash="' + U.escapeHtml(c.hash) + '">' +
            '<span class="ver-dot' + (i === 0 ? ' head' : '') + '"></span>' +
            '<div class="ver-main"><div class="ver-subj">' + U.escapeHtml(c.subject) + '</div>' +
            '<div class="ver-meta"><code>' + U.escapeHtml(c.short) + '</code>' + (i === 0 ? '<span class="ver-pill">current</span>' : '') + '<span>' + U.escapeHtml(fmtCommitDate(c.date)) + '</span><span>' + U.escapeHtml(c.author || '') + '</span></div></div>' +
            '<div class="ver-act"><button class="btn small ghost ver-restore" data-tip="Roll back to this version" data-tip-pos="left">Restore</button></div>' +
          '</div>').join('');
        list.querySelectorAll('.ver-row').forEach((row) => {
          const hash = row.getAttribute('data-hash');
          const act = row.querySelector('.ver-act');
          act.querySelector('.ver-restore').addEventListener('click', () => {
            act.innerHTML = '<span class="ver-confirm-lbl">Replace files?</span><button class="btn small danger ver-yes">Restore</button><button class="btn small ghost ver-no">Cancel</button>';
            act.querySelector('.ver-no').addEventListener('click', () => {
              act.innerHTML = '<button class="btn small ghost ver-restore" data-tip="Roll back to this version" data-tip-pos="left">Restore</button>';
              loadList();
            });
            act.querySelector('.ver-yes').addEventListener('click', () => {
              say('Restoring this version…', '');
              desktop.gitRestore({ hash: hash }).then((res) => {
                if (res && res.ok) {
                  if (res.restarting) {
                    card.classList.add('ver-restart');
                    list.innerHTML = '<div class="ver-empty">Rolled back — Ideas is relaunching…</div>';
                  } else { say('Rolled back', 'ok'); loadList(); }
                } else { say('Restore failed: ' + ((res && res.error) || 'unknown error'), 'bad'); }
              }).catch((err) => say('Restore failed: ' + String(err && err.message || err), 'bad'));
            });
          });
        });
      }).catch((err) => {
        if (U.$('#verList')) { list.innerHTML = '<div class="ver-empty">' + U.escapeHtml(String(err && err.message || err)) + '</div>'; }
      });
    }
    q('#verAdd').addEventListener('click', () => {
      const message = msgInp.value.trim();
      if (!message) { say('Write a short note so you can recognise this checkpoint later', 'bad'); msgInp.focus(); return; }
      q('#verAdd').disabled = true;
      say('Saving checkpoint…', '');
      desktop.gitCheckpoint({ message: message }).then((res) => {
        q('#verAdd').disabled = false;
        if (res && res.ok) { msgInp.value = ''; say('Checkpoint saved', 'ok'); loadList(); }
        else if (res && res.noChanges) { say('No file changes since the last checkpoint', 'bad'); }
        else { say('Checkpoint failed: ' + ((res && res.error) || 'unknown error'), 'bad'); }
      }).catch((err) => { q('#verAdd').disabled = false; say('Checkpoint failed: ' + String(err && err.message || err), 'bad'); });
    });
    msgInp.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); q('#verAdd').click(); } });
    loadList();
  }
  Chrome.openVersions = openVersionsDialog;

  function boardMenuItems() {
    return [
      { label: 'Rename board…', action: beginRename },
      { label: 'New board', k: 'Ctrl T', action: newBoard },
      { label: 'Duplicate board', action: () => { if (window.Tabs) { Tabs.duplicate(Tabs.activeId); } } },
      { sep: true },
      { label: 'Restore demo board', action: restoreDemo },
      { label: 'Import board…', action: importBoard },
      { label: 'Export board (.json)', action: exportBoard },
      { label: 'Export as PNG', action: exportPNG },
      { sep: true },
      { label: 'Toggle grid', checked: !!Store.doc.ui.showGrid, k: "Ctrl '", action: () => { Store.doc.ui.showGrid = !Store.doc.ui.showGrid; Store.scheduleSave(); Render.request(); } },
      { label: 'Zoom to fit', k: 'Shift 1', action: () => Render.zoomToFit(true) },
      { label: 'Reset zoom to 100%', k: 'Ctrl 0', action: () => App.resetZoom() },
      { sep: true },
      { label: 'Version history…', action: openVersionsDialog }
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
        const curVal = pt ? !!pt[key] : !!ui()[uiKey];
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
          ui()[uiKey] = next;
        }
        Store.scheduleSave(); Chrome.sync(); Render.request();
      });
    });
    function applyFont(fam) {
      const pt = primaryText();
      if (pt) {
        applyToSelected('Change font', (o) => {
          if (o.type === 'text') { o.font = fam; Store.ensureTextDims(o); Store.reindex(o); }
        });
      } else {
        ui().font = fam;
      }
      Store.scheduleSave(); Chrome.sync(); Render.request();
    }
    function openFontMenu() {
      const pt = primaryText();
      const cur = pt ? (pt.font || FONTS[0][0]) : (ui().font || FONTS[0][0]);
      const btn = U.$('#fontSelect');
      const r = btn.getBoundingClientRect();
      const items = FONTS.map((f) => ({ label: f[1], checked: f[0] === cur, action: () => applyFont(f[0]) }));
      const ctx = U.$('#contextMenu');
      renderMenu(ctx, items, r.left, r.bottom + 6);
      ctx.setAttribute('data-kind', 'font');
      if (r.left + ctx.offsetWidth > window.innerWidth - 8) {
        ctx.style.left = Math.round(r.right - ctx.offsetWidth) + 'px';
      }
    }
    const fs = U.$('#fontSelect');
    if (fs) {
      fs.addEventListener('pointerdown', (e) => { e.stopPropagation(); });
      fs.addEventListener('click', (e) => {
        e.stopPropagation();
        const ctx = U.$('#contextMenu');
        if (!ctx.classList.contains('hidden') && ctx.getAttribute('data-kind') === 'font') { hideMenus(); return; }
        hideMenus();
        openFontMenu();
      });
    }

    const or = U.$('#opacityRange');
    or.addEventListener('pointerdown', stop);
    or.addEventListener('keydown', stop);
    or.addEventListener('input', () => {
      const v = parseInt(or.value, 10);
      const ids = Array.from(Store.sel).filter((id) => {
        const o = Store.doc.objects[id];
        return o && !Store.isLocked(o);
      });
      if (!ids.length) { ui().opacity = v; return; }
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
