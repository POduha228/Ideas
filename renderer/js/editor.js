/* In-place editing. Native selection offsets are mapped to plain board text, so
   formatting, search, undo and export never need to store or parse HTML. */
(function () {
  const Editor = { cur: null };
  Editor.isEditing = id => Editor.cur && Editor.cur.id === id;
  const object = () => Editor.cur && Store.doc.objects[Editor.cur.id];
  const clean = text => String(text ?? '').replace(/\r\n?/g, '\n');

  function offset(root, node, pos) {
    const range = document.createRange();
    range.selectNodeContents(root);
    range.setEnd(node, pos);
    return range.toString().length;
  }

  function point(root, pos) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode;
      if (pos <= node.length) { return [node, pos]; }
      pos -= node.length;
    }
    return [root, root.childNodes.length];
  }

  Editor.range = function () {
    const cur = Editor.cur;
    if (!cur || cur.single) { return null; }
    const sel = getSelection(), root = cur.ta;
    if (document.activeElement === root && root.contains(sel.anchorNode) && root.contains(sel.focusNode)) {
      const a = offset(root, sel.anchorNode, sel.anchorOffset);
      const b = sel.isCollapsed ? a : offset(root, sel.focusNode, sel.focusOffset);
      cur.range = { from: Math.min(a, b), to: Math.max(a, b), backward: a > b };
    }
    return cur.range;
  };

  function select(cur) {
    const { from, to, backward } = cur.range;
    const a = point(cur.ta, from), b = point(cur.ta, to);
    getSelection().setBaseAndExtent(...(backward ? b : a), ...(backward ? a : b));
  }

  // Inputs have their own native selection. Keep the affected words visible on the board.
  function showRange(cur) {
    CSS.highlights.delete('editing-range');
    if (!cur || cur.single || document.activeElement.tagName !== 'INPUT') { return; }
    const { from, to } = cur.range;
    if (from === to) { return; }
    const range = document.createRange();
    range.setStart(...point(cur.ta, from));
    range.setEnd(...point(cur.ta, to));
    CSS.highlights.set('editing-range', new Highlight(range));
  }

  Editor.refocus = function () {
    const cur = Editor.cur;
    if (!cur || cur.single) { return; }
    cur.ta.focus({ preventScroll: true });
    select(cur);
  };

  document.addEventListener('selectionchange', () => {
    const cur = Editor.cur;
    if (!cur || cur.single || cur.composing || document.activeElement !== cur.ta) { return; }
    Editor.range();
    Chrome.syncText();
  });

  // Moving focus to the size field or color mixer must not end the edit.
  function inside(e) {
    const cur = Editor.cur;
    if (!cur || cur.ta.contains(e.target)) { return true; }
    if (cur.single || !e.target.closest) { return false; }
    return !!e.target.closest('#textStyle, #pillColors, #contextMenu[data-kind="font"], #contextMenu[data-kind="size"], #colorPopover[data-kind="text"]');
  }
  window.addEventListener('pointerdown', e => {
    const cur = Editor.cur;
    if (!cur) { return; }
    if (!inside(e)) {
      if (document.activeElement === U.$('#fontSize')) { document.activeElement.blur(); }
      Editor.commit();
    } else if (!cur.ta.contains(e.target)) {
      Editor.range();
      if (e.target.closest('button, .menu-item')) { e.preventDefault(); }
    }
  }, true);
  document.addEventListener('focusin', e => {
    if (!inside(e)) { Editor.commit(); }
    else if (Editor.cur) { showRange(Editor.cur); }
  });

  Editor.position = function () {
    const cur = Editor.cur, o = object();
    if (!o) { return; }
    const ta = cur.ta, z = Store.doc.camera.zoom;
    const p = Render.toScreen(o.x, o.y);
    let dx = 0, dy = 0;
    if (cur.single) {
      dx = 20; dy = cur.field === 'title' ? 15 : 45;
    } else if (o.type === 'sticky') {
      dx = 16; dy = Math.max(0, (o.h - Typography.layout(o).height) / 2);
    }
    ta.style.left = (p.x + dx * z) + 'px';
    ta.style.top = (p.y + dy * z) + 'px';
    ta.style.transform = 'scale(' + z + ')';
  };

  function styleText(el, style, sticky) {
    el.style.font = U.fontStr(style);
    el.style.lineHeight = Typography.lineHeight(style, sticky) + 'px';
    el.style.color = Store.resolveColor(style.color);
    el.style.textDecorationLine = [style.underline && 'underline', style.strike && 'line-through'].filter(Boolean).join(' ') || 'none';
  }

  function refresh(cur, o) {
    const ta = cur.ta, sticky = o.type === 'sticky';
    Typography.fit(o);
    Store.reindex(o);
    const pieces = Typography.spans(o);
    // A minimum-size strut lets each line take its height from its largest run.
    if (pieces.length === 1) {
      styleText(ta, pieces[0].style, sticky);
      ta.textContent = o.text;
    } else {
      ta.style.fontSize = '0px';
      ta.style.lineHeight = '0px';
      ta.style.textDecorationLine = 'none';
      ta.replaceChildren(...pieces.map(r => {
        const span = document.createElement('span');
        span.textContent = o.text.slice(r.from, r.to);
        styleText(span, r.style, sticky);
        return span;
      }));
    }
    if (!o.text || o.text.endsWith('\n')) {
      // The trailing line needs a caret with the last run's height.
      const last = pieces.length > 1 ? ta.lastElementChild : ta;
      last.append(document.createElement('br'));
    }
    ta.style.textAlign = o.align || 'left';
    ta.style.whiteSpace = (sticky || o.width) ? 'pre-wrap' : 'pre';
    ta.style.width = (sticky ? Math.max(1, o.w - 32) : o.w) + 'px';
    ta.style.minHeight = Typography.layout(o).height + 'px';
    Editor.position();
    if (document.activeElement === ta) { select(cur); }
    else { showRange(cur); }
    Chrome.syncText();
    Render.request();
  }

  function snapshot(cur, o) { return { doc: Store.clone(o), range: { ...cur.range } }; }

  function remember(cur, o, kind) {
    const now = performance.now();
    const group = kind && cur.lastKind === kind && cur.cursor === cur.range.from &&
      cur.range.from === cur.range.to && now - cur.lastTime < 650;
    if (!group) {
      cur.undo.push(snapshot(cur, o));
      if (cur.undo.length > 80) { cur.undo.shift(); }
    }
    cur.lastKind = kind;
    cur.lastTime = now;
    cur.redo.length = 0;
  }

  function history(cur, redo) {
    const stack = redo ? cur.redo : cur.undo;
    if (!stack.length) { return; }
    (redo ? cur.undo : cur.redo).push(snapshot(cur, object()));
    const saved = stack.pop();
    cur.lastKind = null;
    cur.range = saved.range;
    Store.doc.objects[cur.id] = saved.doc;
    refresh(cur, saved.doc);
    Store.scheduleSave();
  }

  Editor.format = function (key, value) {
    const cur = Editor.cur, o = object();
    if (!o || cur.single || Store.isLocked(o)) { return; }
    Editor.range();
    remember(cur, o);
    Typography.apply(o, key, value, cur.range);
    refresh(cur, o);
    Store.scheduleSave();
  };

  function replace(cur, from, to, text, kind) {
    const o = object();
    remember(cur, o, kind);
    Typography.replace(o, from, to, text);
    cur.cursor = from + text.length;
    cur.range = { from: cur.cursor, to: cur.cursor };
    refresh(cur, o);
    Store.scheduleSave();
  }

  function onInput(cur, kind) {
    const prev = object().text, next = clean(cur.ta.textContent);
    if (prev === next) {
      Editor.range();
      refresh(cur, object());
      return;
    }
    // Use the pre-edit range to distinguish repeated characters with different styles.
    const sel = getSelection();
    const caret = cur.ta.contains(sel.focusNode) ? offset(cur.ta, sel.focusNode, sel.focusOffset) : next.length;
    let from = 0, to = prev.length, end = next.length;
    while (from < Math.min(caret, cur.range.from) && prev[from] === next[from]) { from++; }
    while (to > cur.range.to && end > from && prev[to - 1] === next[end - 1]) { to--; end--; }
    replace(cur, from, to, next.slice(from, end), kind);
  }

  function bindText(cur) {
    const ta = cur.ta;
    ta.addEventListener('compositionstart', () => { Editor.range(); cur.composing = true; });
    ta.addEventListener('compositionend', () => {
      cur.composing = false;
      if (Editor.cur === cur) { onInput(cur, 'composition'); }
    });
    ta.addEventListener('beforeinput', e => {
      if (cur.composing || e.isComposing) { return; }
      const { from, to } = Editor.range();
      if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
        e.preventDefault();
        replace(cur, from, to, '\n');
      } else if (e.inputType === 'insertText' && e.data && /[\r\n]/.test(e.data)) {
        e.preventDefault();
        replace(cur, from, to, clean(e.data));
      } else if (e.inputType === 'historyUndo' || e.inputType === 'historyRedo') {
        e.preventDefault();
        history(cur, e.inputType === 'historyRedo');
      }
    });
    ta.addEventListener('input', e => {
      if (!cur.composing && !e.isComposing) { onInput(cur, e.inputType); }
    });
    ta.addEventListener('paste', e => {
      e.stopPropagation();
      e.preventDefault();
      const text = clean(e.clipboardData.getData('text/plain'));
      const { from, to } = Editor.range();
      if (text) { replace(cur, from, to, text); }
    });
    // The board owns file drops. Text edits only accept plain text.
    ta.addEventListener('drop', e => { e.preventDefault(); e.stopPropagation(); });
  }

  Editor.start = function (id, field) {
    if (Editor.cur) { Editor.commit(); }
    const o = Store.doc.objects[id];
    if (!o || Store.isLocked(o)) { return; }
    Render.stopAnim();
    const single = o.type === 'card';
    const ta = document.createElement(single ? 'textarea' : 'div');
    ta.className = 'editor';
    ta.spellcheck = false;
    ta.setAttribute('aria-label', single ? 'Card ' + field : (o.type === 'sticky' ? 'Sticky note' : 'Text block'));
    const cur = { id, field, ta, single, before: Store.clone(o), undo: [], redo: [] };
    Editor.cur = cur;
    App.editing = { id, field };
    U.$('#editorLayer').appendChild(ta);
    if (single) {
      const title = field === 'title';
      ta.value = clean(o[field]);
      ta.style.width = Math.max(60, o.w - 36) + 'px';
      ta.style.font = (title ? '600 21.3px/25px' : '400 16px/20px') + " 'Segoe UI', sans-serif";
      ta.style.height = (title ? 28 : 22) + 'px';
      ta.style.color = title ? Theme.T.text : Theme.T.text2;
      ta.style.whiteSpace = 'nowrap';
      Editor.position();
    } else {
      ta.contentEditable = 'plaintext-only';
      ta.setAttribute('role', 'textbox');
      ta.setAttribute('aria-multiline', 'true');
      o.text = clean(o.text);
      cur.range = { from: o.type === 'sticky' ? 0 : o.text.length, to: o.text.length };
      bindText(cur);
      refresh(cur, o);
    }
    ta.addEventListener('keydown', e => {
      e.stopPropagation();
      if (e.isComposing) { return; }
      if (e.repeat && Tools.isHeld(e.code)) { e.preventDefault(); return; }
      const mod = e.ctrlKey || e.metaKey;
      if (mod && !e.altKey && e.code === 'KeyS') {
        e.preventDefault();
        if (e.repeat) { return; }
        App.closePopovers();
        Editor.commit();
        if (e.shiftKey) { Chrome.exportPNG(); } else { Chrome.exportBoard(); }
      } else if (e.key === 'Escape' || (e.key === 'Enter' && (single || mod))) {
        e.preventDefault();
        if (!App.closePopovers()) { Editor.commit(); }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const { from, to } = Editor.range();
        replace(cur, from, to, '\n');
      } else if (!single && mod && !e.altKey) {
        if (e.code === 'KeyZ' || e.code === 'KeyY') {
          e.preventDefault(); history(cur, e.shiftKey || e.code === 'KeyY');
        } else { Chrome.textShortcut(e); }
      }
    });
    ta.addEventListener('pointerdown', e => e.stopPropagation());
    ta.addEventListener('wheel', e => e.stopPropagation());
    ta.addEventListener('contextmenu', e => e.stopPropagation());
    Render.request();
    setTimeout(() => {
      if (Editor.cur !== cur) { return; }
      if (single) { ta.focus(); ta.select(); } else { Editor.refocus(); }
    }, 0);
  };

  Editor.commit = function () {
    const cur = Editor.cur;
    if (!cur) { return; }
    const o = object(), isNew = App.pendingNewId === cur.id;
    if (o && !cur.single && cur.composing) { onInput(cur); }
    Editor.cur = null;
    App.editing = null;
    showRange(null);
    cur.ta.remove();
    if (isNew) { App.pendingNewId = null; }
    if (!o) { Render.request(); return; }
    if (cur.single) { o[cur.field] = clean(cur.ta.value).replace(/\n+/g, ' '); }
    if (isNew && o.type === 'text' && !o.text.trim()) {
      Store.applySnap(cur.id, undefined);
      Store.scheduleSave();
    } else if (isNew || JSON.stringify(cur.before) !== JSON.stringify(o)) {
      const label = isNew ? (o.type === 'sticky' ? 'Add note' : 'Add text') : 'Edit text';
      Store.pushHistory(label, [{ id: cur.id, before: isNew ? undefined : cur.before, after: Store.clone(o) }]);
    }
    App.onDocEdited();
  };

  window.Editor = Editor;
})();
