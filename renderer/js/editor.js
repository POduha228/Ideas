/* ============================================================
   editor.js — inline text editing overlay for cards, stickies, text
   ============================================================ */
(function () {
  const Editor = { cur: null };

  Editor.isEditing = function (id) { return Editor.cur && Editor.cur.id === id; };

  function normVal(v) { return String(v == null ? '' : v).replace(/\r\n/g, '\n'); }
  function cleanVal(v, single) {
    let s = normVal(v);
    if (single) { s = s.replace(/\n+/g, ' '); }
    return s;
  }

  Editor.start = function (id, field) {
    if (Editor.cur) { Editor.commit(); }
    const o = Store.doc.objects[id];
    if (!o || Store.isLocked(o)) { return; }
    const T = Theme.T;
    const z = Store.doc.camera.zoom;
    const ta = document.createElement('textarea');
    ta.className = 'editor';
    ta.spellcheck = false;
    ta.value = normVal(o[field] == null ? '' : o[field]);
    const p = Render.toScreen(o.x, o.y);
    let single = false;
    if (o.type === 'card') {
      const isTitle = field !== 'sub';
      single = true;
      const fs = (isTitle ? 21.3 : 16) * z;
      ta.style.left = (p.x + 20 * z) + 'px';
      ta.style.top = (p.y + (isTitle ? 15 : 45) * z) + 'px';
      ta.style.width = Math.max(60, (o.w - 36) * z) + 'px';
      ta.style.fontFamily = "'Segoe UI', sans-serif";
      ta.style.fontWeight = isTitle ? '600' : '400';
      ta.style.fontSize = fs + 'px';
      ta.style.lineHeight = (isTitle ? 25 : 20) * z + 'px';
      ta.style.height = (isTitle ? 28 : 22) * z + 'px';
      ta.style.color = isTitle ? T.text : T.text2;
      ta.style.whiteSpace = 'nowrap';
      ta.style.overflow = 'hidden';
    } else if (o.type === 'sticky') {
      const fs = Math.max(13, Math.min(19, o.w * 0.1));
      const padX = 16, padY = 12;
      ta.style.left = (p.x + padX * z) + 'px';
      ta.style.top = (p.y + padY * z) + 'px';
      ta.style.width = Math.max(40, (o.w - padX * 2) * z) + 'px';
      ta.style.height = Math.max(24, (o.h - padY * 2) * z) + 'px';
      ta.style.fontFamily = "'Segoe UI', sans-serif";
      ta.style.fontWeight = '600';
      ta.style.fontSize = (fs * z) + 'px';
      ta.style.lineHeight = (Math.round(fs * 1.44) * z) + 'px';
      ta.style.color = o.ink || '#8A3355';
      ta.style.background = U.rgba(o.fill || '#F0A6BC', 0.95);
      ta.style.borderRadius = Math.max(2, 6 * z) + 'px';
      ta.style.textAlign = 'left';
    } else {
      const size = o.size || 32;
      ta.style.left = (p.x - 2 * z) + 'px';
      ta.style.top = (p.y - 1 * z) + 'px';
      ta.style.width = Math.max(180, ((o.width || o.w || 160) + 70)) * z + 'px';
      ta.style.fontFamily = o.font || "'Segoe UI', sans-serif";
      ta.style.fontWeight = o.bold ? '600' : '400';
      ta.style.fontStyle = o.italic ? 'italic' : 'normal';
      ta.style.textDecoration = o.underline ? 'underline' : 'none';
      ta.style.fontSize = (size * z) + 'px';
      ta.style.lineHeight = (Math.round(size * 1.33) * z) + 'px';
      ta.style.color = Store.resolveColor(o.color || 'pal:0');
      ta.style.height = Math.max(40, (o.h || Math.round(size * 1.33)) * z + 8) + 'px';
    }
    U.$('#editorLayer').appendChild(ta);
    Editor.cur = { id: id, field: field, ta: ta, single: single, before: Store.clone(o) };
    App.editing = { id: id, field: field };
    Render.request();

    ta.addEventListener('input', () => { App.autosizeEditor && App.autosizeEditor(); });
    ta.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); Editor.commit(); }
      else if (e.key === 'Enter' && (Editor.cur && (Editor.cur.single || e.ctrlKey || e.metaKey))) { e.preventDefault(); Editor.commit(); }
    });
    ta.addEventListener('blur', () => { if (Editor.cur && Editor.cur.ta === ta) { Editor.commit(); } });
    ta.addEventListener('pointerdown', (e) => e.stopPropagation());
    ta.addEventListener('wheel', (e) => e.stopPropagation());
    ta.addEventListener('contextmenu', (e) => e.stopPropagation());

    setTimeout(() => {
      if (!Editor.cur || Editor.cur.ta !== ta) { return; }
      ta.focus();
      if (o.type === 'card' || (o.type === 'sticky' && ta.value)) { ta.select(); }
      else if (o.type === 'text' && ta.value && App.pendingNewId !== id) { const n = ta.value.length; ta.setSelectionRange(n, n); }
      App.autosizeEditor && App.autosizeEditor();
    }, 0);
  };

  Editor.commit = function () {
    const cur = Editor.cur;
    if (!cur) { return; }
    Editor.cur = null;
    App.editing = null;
    const ta = cur.ta;
    const val = cleanVal(ta.value, cur.single);
    try { ta.remove(); } catch (e) { /* ignore */ }
    const o = Store.doc.objects[cur.id];
    if (!o) { Render.request(); return; }
    const before = cur.before;
    const prev = before[cur.field] == null ? '' : before[cur.field];
    const isNew = App.pendingNewId === cur.id;

    if (val === prev) {
      if (isNew) {
        App.pendingNewId = null;
        if (o.type === 'sticky') {
          // empty sticky notes are valid — keep the note and record its creation
          Store.pushHistory('Add note', [{ id: cur.id, before: undefined, after: Store.clone(o) }]);
        } else if (o.type === 'text' && val.trim() === '') {
          Store.applySnap(cur.id, undefined);
        } else {
          Store.pushHistory('Add text', [{ id: cur.id, before: undefined, after: Store.clone(o) }]);
        }
      }
      App.onDocEdited && App.onDocEdited();
      return;
    }

    if (isNew && val.trim() === '' && o.type !== 'sticky') {
      // brand-new empty text object: drop it silently
      Store.applySnap(cur.id, undefined);
      App.pendingNewId = null;
      App.onDocEdited && App.onDocEdited();
      return;
    }

    o[cur.field] = val;
    if (o.type === 'text') { Store.ensureTextDims(o); Store.reindex(o); }
    if (isNew) {
      App.pendingNewId = null;
      const label = o.type === 'sticky' ? 'Add note' : (o.type === 'card' ? 'Add card' : 'Add text');
      Store.pushHistory(label, [{ id: cur.id, before: undefined, after: Store.clone(o) }]);
    } else {
      Store.pushHistory('Edit text', [{ id: cur.id, before: before, after: Store.clone(o) }]);
    }
    App.onDocEdited && App.onDocEdited();
  };

  window.Editor = Editor;
})();
