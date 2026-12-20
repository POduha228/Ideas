/* Text stays plain for search, clipboard and older boards. Optional runs override
   just the changed properties on [from, to), using DOM/JS UTF-16 offsets. */
(function () {
  const keys = ['size', 'font', 'bold', 'italic', 'underline', 'strike', 'color'];
  const FAMILY = "'Segoe UI', sans-serif";
  const isText = o => o && (o.type === 'text' || o.type === 'sticky');
  const size = n => U.clamp(Math.round(Number(n) || 32), 8, 200);
  const alignment = value => ['center', 'right'].includes(value) ? value : 'left';
  const validColor = v => typeof v === 'string' && /^(text2?|pal:[0-4]|#[0-9a-fA-F]{6})$/.test(v);
  const validFont = v => typeof v === 'string' && v.length > 0 && v.length < 200 && CSS.supports('font-family', v);

  function base(o) {
    const sticky = o.type === 'sticky';
    const defaultSize = sticky ? U.clamp(o.w / 10, 13, 19) : 32;
    return {
      size: o.size > 0 ? U.clamp(+o.size, 8, 200) : defaultSize,
      font: validFont(o.font) ? o.font : FAMILY,
      bold: o.bold == null ? sticky : !!o.bold,
      italic: !!o.italic, underline: !!o.underline, strike: !!o.strike,
      color: validColor(o.color) ? o.color : (sticky ? (validColor(o.ink) ? o.ink : '#8A3355') : 'pal:0')
    };
  }

  function defaults(ui) {
    return {
      size: size(ui.textSize), font: validFont(ui.font) ? ui.font : FAMILY,
      color: validColor(ui.textColorRef) ? ui.textColorRef : 'pal:0',
      bold: !!ui.textBold, italic: !!ui.textItalic, underline: !!ui.textUnderline,
      strike: !!ui.textStrike, align: alignment(ui.textAlign)
    };
  }

  // Expand sparse styles into consecutive spans, filling gaps from the block.
  function spans(o) {
    const initial = base(o), length = (o.text || '').length;
    const out = [];
    let pos = 0;
    for (const run of Array.isArray(o.runs) ? o.runs : []) {
      if (!run || !Number.isInteger(run.from) || !Number.isInteger(run.to)) { continue; }
      const from = Math.max(pos, run.from), to = Math.min(length, run.to);
      if (from >= to) { continue; }
      if (from > pos) { out.push({ from: pos, to: from, style: initial }); }
      const style = { ...initial };
      for (const k of keys) {
        if (typeof run[k] !== typeof initial[k]) { continue; }
        if (k === 'color' && !validColor(run[k])) { continue; }
        if (k === 'font' && !validFont(run[k])) { continue; }
        style[k] = k === 'size' ? size(run[k]) : run[k];
      }
      out.push({ from, to, style });
      pos = to;
    }
    if (pos < length || !out.length) { out.push({ from: pos, to: length, style: initial }); }
    return out;
  }

  function compact(o, parts) {
    const initial = base(o), runs = [];
    for (const { from, to, style } of parts) {
      if (from >= to) { continue; }
      const run = { from, to };
      for (const k of keys) { if (style[k] !== initial[k]) { run[k] = style[k]; } }
      if (Object.keys(run).length === 2) { continue; }
      const last = runs[runs.length - 1];
      if (last && last.to === from && keys.every(k => last[k] === run[k])) { last.to = to; }
      else { runs.push(run); }
    }
    if (runs.length) { o.runs = runs; } else { delete o.runs; }
  }

  function selected(o, range) {
    const all = spans(o);
    if (!range || range.from === range.to) { return all; }
    return all.filter(r => r.to > range.from && r.from < range.to);
  }

  function read(objects, range) {
    let common;
    for (const o of objects) {
      for (const { style } of selected(o, range)) {
        const values = { ...style, align: alignment(o.align) };
        if (!common) { common = values; continue; }
        for (const k in common) { if (common[k] !== values[k]) { common[k] = null; } }
      }
    }
    return common;
  }

  function apply(o, key, value, range) {
    if (key === 'align') { o.align = alignment(value); return; }
    if (!keys.includes(key)) { return; }
    const change = old => {
      const result = typeof value === 'function' ? value(old) : value;
      return key === 'size' ? size(result) : result;
    };
    const full = !range || range.from === range.to || (range.from === 0 && range.to === o.text.length);
    const from = full ? 0 : range.from, to = full ? o.text.length : range.to;
    const parts = [];
    for (const r of spans(o)) {
      if (r.from < from) { parts.push({ ...r, to: Math.min(from, r.to) }); }
      if (r.to > from && r.from < to) {
        parts.push({ from: Math.max(from, r.from), to: Math.min(to, r.to),
          style: { ...r.style, [key]: change(r.style[key]) } });
      }
      if (r.to > to) { parts.push({ ...r, from: Math.max(to, r.from) }); }
    }
    if (full) { o[key] = change(base(o)[key]); }
    compact(o, parts);
  }

  // Insertions inherit the character on the left, replacements the first selected character.
  function replace(o, from, to, inserted) {
    const parts = [], delta = inserted.length - (to - from);
    const prior = spans(o);
    const sample = from === to && from > 0 ? from - 1 : from;
    const inherited = prior.find(r => r.from <= sample && r.to > sample) || prior[0];
    for (const r of prior) {
      if (r.from < from) { parts.push({ ...r, to: Math.min(r.to, from) }); }
    }
    if (inserted) { parts.push({ from, to: from + inserted.length, style: inherited.style }); }
    for (const r of prior) {
      if (r.to > to) { parts.push({ from: Math.max(to, r.from) + delta, to: r.to + delta, style: r.style }); }
    }
    o.text = o.text.slice(0, from) + inserted + o.text.slice(to);
    compact(o, parts);
  }

  const ctx = document.createElement('canvas').getContext('2d');
  const cache = new WeakMap();
  const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
  const lineHeight = (style, sticky) => Math.round(style.size * (sticky ? 1.44 : 1.33));

  // Canvas, PNG and selection handles must use the same line breaks and baselines.
  function layout(o) {
    const sticky = o.type === 'sticky';
    const limit = sticky ? Math.max(1, o.w - 32) : (o.width || Infinity);
    const old = cache.get(o);
    if (old && old.text === o.text && old.limit === limit && old.runs === o.runs &&
        old.ink === o.ink && keys.every(k => old[k] === o[k])) { return old.box; }
    const text = o.text || '';
    const parts = spans(o);
    for (const r of parts) { r.font = U.fontStr(r.style); }
    const rows = [];
    let index = 0, top = 0, width = 0, segments;
    function line(from, to) {
      while (index < parts.length - 1 && parts[index].to <= from) { index++; }
      const fragments = [];
      // A hanging space or line break still sets the line height in the editor.
      let extent = to;
      while (text[extent] === ' ') { extent++; }
      if (text[extent] === '\n') { extent++; }
      let x = 0, up = 0, down = 0;
      for (let j = index; j < parts.length; j++) {
        const r = parts[j];
        const start = Math.max(r.from, from), end = Math.min(to, r.to);
        ctx.font = r.font;
        const metrics = ctx.measureText(text.slice(start, end));
        const height = lineHeight(r.style, sticky);
        const ascent = Math.round((height + metrics.fontBoundingBoxAscent - metrics.fontBoundingBoxDescent) / 2);
        up = Math.max(up, ascent);
        down = Math.max(down, height - ascent);
        if (start < end) {
          fragments.push({ start, end, x, style: r.style, font: r.font, width: metrics.width, ascent, height });
        }
        x += metrics.width;
        if (r.to >= extent) { break; }
      }
      rows.push({ fragments, width: x, baseline: top + up });
      top += up + down;
      width = Math.max(x, width);
    }

    // Only fixed-width text needs word wrapping. Preserve offsets for search matches.
    function wrap(start, end) {
      if (limit === Infinity || start === end) { line(start, end); return; }
      let pos = start, j = index;
      while (pos < end) {
        let fit = pos, available = limit;
        while (j < parts.length - 1 && parts[j].to <= pos) { j++; }
        for (let i = j; i < parts.length && fit < end; i++) {
          const r = parts[i], bound = Math.min(end, r.to);
          ctx.font = r.font;
          const measure = stop => ctx.measureText(text.slice(fit, stop)).width;
          // Exponential probe bounds work even for long pasted paragraphs.
          let lo = fit, hi = Math.min(bound, fit + 16);
          while (hi < bound && measure(hi) <= available) {
            lo = hi; hi = Math.min(bound, fit + (hi - fit) * 2);
          }
          if (measure(hi) <= available) { available -= measure(hi); fit = hi; continue; }
          while (lo + 1 < hi) {
            const mid = Math.floor((lo + hi) / 2);
            if (measure(mid) <= available) { lo = mid; } else { hi = mid; }
          }
          fit = lo;
          break;
        }
        if (fit < end) {
          const space = pos + text.slice(pos, fit + 1).lastIndexOf(' ');
          if (space > pos) { fit = space; }
          else {
            // Don't split a surrogate pair, combining mark or joined emoji.
            segments ||= graphemes.segment(text);
            const segment = segments.containing(fit);
            fit = segment.index > pos ? segment.index : segment.index + segment.segment.length;
          }
        }
        line(pos, fit);
        pos = fit;
        while (pos < end && text[pos] === ' ') { pos++; }
      }
    }
    let from = 0;
    for (const paragraph of text.split('\n')) {
      wrap(from, from + paragraph.length);
      from += paragraph.length + 1;
    }
    const box = { rows, width, height: top };
    const memo = { text, limit, runs: o.runs, ink: o.ink, box };
    for (const k of keys) { memo[k] = o[k]; }
    cache.set(o, memo);
    return box;
  }

  function fit(o) {
    if (!isText(o)) { return; }
    let box = layout(o);
    if (o.type === 'sticky') {
      if (box.width > o.w - 32) {
        o.w = Math.ceil(box.width) + 32;
        box = layout(o);
      }
      o.h = Math.max(o.h, box.height + 24);
    } else {
      if (o.width && box.width > o.width) {
        o.width = Math.ceil(box.width);
        box = layout(o);
      }
      o.w = o.width || Math.max(20, Math.ceil(box.width) + 4);
      o.h = box.height;
    }
    return box;
  }

  window.Typography = { isText, size, base, defaults, spans, read, apply, replace, lineHeight, layout, fit };
})();
