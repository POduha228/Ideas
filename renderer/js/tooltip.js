/* ============================================================
   tooltip.js — one custom hover popup for every control.
   Reads data-tip (title), data-desc (optional second line) and
   data-keys (optional shortcut, e.g. "Ctrl K") by delegation,
   so controls rendered later (layers, tabs, swatches) work too.
   ============================================================ */
(function () {
  const Tooltip = {};
  const SHOW_DELAY = 1200;
  const HIDE_DELAY = 70;
  let el = null;
  let cur = null;       // element the tooltip belongs to
  let shown = false;
  let showTimer = 0, hideTimer = 0, showFallback = 0, leaveTimer = 0;
  let lastPointer = { x: -1, y: -1 };

  function ensure() {
    if (el) { return el; }
    el = U.$('#tooltip');
    if (!el) {
      el = document.createElement('div');
      el.id = 'tooltip';
      el.className = 'tooltip';
      el.setAttribute('role', 'tooltip');
      el.setAttribute('aria-hidden', 'true');
      document.body.appendChild(el);
    }
    return el;
  }

  function clearTimers() {
    if (showTimer) { clearTimeout(showTimer); showTimer = 0; }
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    if (showFallback) { clearTimeout(showFallback); showFallback = 0; }
  }

  function targetOf(node) {
    let t = node && node.nodeType === 3 ? node.parentElement : node;
    if (!t || !t.closest) { return null; }
    const hit = t.closest('[data-tip]');
    if (!hit || hit.disabled) { return null; }
    if (hit.closest('.menu, .popover')) { return null; }
    return hit;
  }

  function keyChips(str) {
    const parts = String(str || '').trim().split(/\s+/).filter(Boolean);
    return parts.map((p) => '<kbd>' + U.escapeHtml(p) + '</kbd>').join('');
  }

  function build(hit) {
    const tip = hit.matches('.tab,.layer-row') ? hit.dataset.tip : I18n.t(hit.getAttribute('data-tip') || '');
    const desc = I18n.t(hit.getAttribute('data-desc') || '');
    const keys = (hit.matches('#rail .tool') ? I18n.t('Hold')+' ' : '') + (hit.getAttribute('data-keys') || '');
    const html = '<div class="tip-main"><span class="tip-title">' + U.escapeHtml(tip) + '</span>' +
      (keys ? '<span class="tip-keys">' + keyChips(keys) + '</span>' : '') + '</div>' +
      (desc ? '<div class="tip-desc">' + U.escapeHtml(desc) + '</div>' : '');
    return html;
  }

  function place(hit) {
    const tip = ensure();
    const r = hit.getBoundingClientRect();
    const tr = tip.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const gap = 10;
    const pos = hit.getAttribute('data-tip-pos') || 'top';
    let x, y, origin;
    if (pos === 'right') {
      x = r.right + gap; y = r.top + r.height / 2 - tr.height / 2; origin = 'left center';
    } else if (pos === 'left') {
      x = r.left - gap - tr.width; y = r.top + r.height / 2 - tr.height / 2; origin = 'right center';
    } else if (pos === 'bottom') {
      x = r.left + r.width / 2 - tr.width / 2; y = r.bottom + gap; origin = 'center top';
    } else {
      x = r.left + r.width / 2 - tr.width / 2; y = r.top - gap - tr.height; origin = 'center bottom';
    }
    // keep inside the window
    x = U.clamp(x, 8, Math.max(8, vw - tr.width - 8));
    y = U.clamp(y, 8, Math.max(8, vh - tr.height - 8));
    tip.style.left = Math.round(x) + 'px';
    tip.style.top = Math.round(y) + 'px';
    tip.style.setProperty('--tip-origin', origin);
  }

  function showNow(hit) {
    const tip = ensure();
    if (!hit || !hit.isConnected || !hit.getAttribute('data-tip')) { return; }
    // never show two tips at once; switching target rebuilds the content
    cur = hit;
    tip.innerHTML = build(hit);
    tip.classList.remove('on', 'leaving');
    tip.setAttribute('aria-hidden', 'false');
    tip.style.visibility = 'hidden';
    tip.classList.add('measuring');
    place(hit);
    tip.style.visibility = '';
    tip.classList.remove('measuring');
    // next frame so the transition always runs; a timer backs it up when frames are throttled
    requestAnimationFrame(() => { if (cur === hit) { tip.classList.add('on'); } });
    if (showFallback) { clearTimeout(showFallback); }
    showFallback = setTimeout(() => { showFallback = 0; if (cur === hit) { tip.classList.add('on'); } }, 80);
    shown = true;
  }

  function hideNow(immediate) {
    if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
    if (showTimer) { clearTimeout(showTimer); showTimer = 0; }
    if (showFallback) { clearTimeout(showFallback); showFallback = 0; }
    cur = null;
    const tip = el;
    if (!tip || !shown) { shown = false; return; }
    shown = false;
    tip.classList.remove('on');
    tip.setAttribute('aria-hidden', 'true');
    if (leaveTimer) { clearTimeout(leaveTimer); leaveTimer = 0; }
    if (immediate) { tip.classList.remove('leaving'); return; }
    tip.classList.add('leaving');
    leaveTimer = setTimeout(() => { leaveTimer = 0; if (!shown && el) { el.classList.remove('leaving'); } }, 170);
  }

  Tooltip.hide = function () { hideNow(true); };

  Tooltip.refresh = function (hit) {
    if (shown && cur && hit && (cur === hit || cur.contains(hit))) {
      el.innerHTML = build(cur);
      place(cur);
    }
  };

  function armShow(hit) {
    clearTimers();
    if (!hit) { return; }
    if (shown && cur === hit) { return; }
    if (shown) { hideNow(true); }
    showTimer = setTimeout(() => { showTimer = 0; showNow(hit); }, Tabs.prefs.tipDelay ?? SHOW_DELAY);
  }

  function armHide() {
    if (showTimer) { clearTimeout(showTimer); showTimer = 0; }
    if (!shown) { return; }
    if (hideTimer) { clearTimeout(hideTimer); }
    hideTimer = setTimeout(() => { hideTimer = 0; hideNow(false); }, HIDE_DELAY);
  }

  Tooltip.init = function () {
    const tip = ensure();
    if (Tooltip._inited) { return; }
    Tooltip._inited = true;

    document.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch' || e.buttons) { return; }
      const hit = targetOf(e.target);
      if (hit && hit !== targetOf(e.relatedTarget)) { armShow(hit); }
    });
    document.addEventListener('pointerout', (e) => {
      const hit = targetOf(e.target);
      if (hit && hit !== targetOf(e.relatedTarget)) { armHide(); }
    });
    // keyboard focus shows the tip too (only for non-text controls)
    document.addEventListener('focusin', (e) => {
      const hit = targetOf(e.target);
      if (!hit || !e.target.matches(':focus-visible')) { return; }
      const tag = e.target.tagName;
      if (tag === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') { return; }
      if (tag === 'TEXTAREA') { return; }
      armShow(hit);
    });
    document.addEventListener('focusout', () => { armHide(); });
    document.addEventListener('pointerdown', () => { hideNow(true); }, true);
    document.addEventListener('keydown', (e) => { hideNow(true); }, true);
    document.addEventListener('wheel', () => { hideNow(true); }, { capture: true, passive: true });
    window.addEventListener('blur', () => { hideNow(true); });
    window.addEventListener('resize', () => { hideNow(true); });
    document.addEventListener('scroll', () => { hideNow(true); }, true);
    // a hovered control that gets re-rendered (layer list, tabs) should not leave a stale tip
    const mo = new MutationObserver(() => {
      if (cur && !cur.isConnected) { hideNow(true); }
    });
    mo.observe(document.body, { childList: true, subtree: true });
  };

  window.Tooltip = Tooltip;
})();
