// Real renderer input, using the isolated offscreen window and in-memory file
// bridge from shortcuts.js. No system clipboard or personal boards are used.
const assert = require('node:assert/strict');

module.exports = async function typographyTests(win, page, capture, lastFile) {
  const wc = win.webContents;
  win.show(); // offscreen, enables native focus / blur events
  win.focus();
  wc.focus();
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const run = script => wc.executeJavaScript(script);
  const state = () => run('Object.values(Store.doc.objects)');
  const first = async () => (await state())[0];
  const selection = () => run('getSelection().toString()');
  async function key(keyCode, ...modifiers) {
    wc.sendInputEvent({ type: 'keyDown', keyCode, modifiers });
    wc.sendInputEvent({ type: 'keyUp', keyCode, modifiers });
    await wait(28);
  }
  async function clickAt(x, y, clickCount = 1) {
    x = Math.round(x); y = Math.round(y);
    wc.sendInputEvent({ type: 'mouseMove', x, y });
    wc.sendInputEvent({ type: 'mouseDown', button: 'left', x, y, clickCount });
    wc.sendInputEvent({ type: 'mouseUp', button: 'left', x, y, clickCount });
    await wait(35);
  }
  async function click(selector, clickCount = 1) {
    const [x, y] = await run('(() => {const r=document.querySelector(' + JSON.stringify(selector) +
      ').getBoundingClientRect();return [r.left + r.width / 2,r.top + r.height / 2];})()');
    await clickAt(x, y, clickCount);
  }
  async function drag(x, y, endX, endY) {
    x = Math.round(x); y = Math.round(y);
    endX = Math.round(endX); endY = Math.round(endY);
    wc.sendInputEvent({ type: 'mouseMove', x, y });
    wc.sendInputEvent({ type: 'mouseDown', button: 'left', x, y, clickCount: 1 });
    wc.sendInputEvent({ type: 'mouseMove', button: 'left', x: endX, y: endY, modifiers: ['leftButtonDown'] });
    wc.sendInputEvent({ type: 'mouseUp', button: 'left', x: endX, y: endY, clickCount: 1 });
    await wait(45);
  }
  async function editSize(n, finish = 'Enter') {
    await click('#fontSize');
    await wc.insertText(String(n));
    await key(finish);
  }
  const rect = () => run('Render.screenRect(Store.bbox(Object.values(Store.doc.objects)[0]))');

  await run('Tabs.newBoard(); true');
  assert.equal(await run('document.querySelectorAll("#rail .tool[aria-label] svg").length'), 10);
  const layerName = '#layerList .active .layer-name';
  await click(layerName, 2);
  await wc.insertText('Наброски');
  await key('Enter');
  await click(layerName, 2);
  await wc.insertText('Отменить');
  await key('Escape');
  assert.equal(await run('Store.layer(Store.doc.activeLayer).name'), 'Наброски');
  await click('#rail [data-tool="text"]');
  await clickAt(330, 268);
  await wc.insertText('Мысли вслух');
  const end = await run('(() => {const r=Editor.cur.ta.getBoundingClientRect();return [r.right-35,r.top+r.height/2]})()');
  await clickAt(...end, 2);
  assert.equal(await selection(), 'вслух');
  assert.equal(await run('document.querySelector("#fillRow").offsetWidth'), 0, 'Unused fill row for plain text');
  await click('#fontSize');
  await wc.insertText('54');
  assert.equal(await run('[...CSS.highlights.get("editing-range")][0].toString()'), 'вслух');
  await key('Enter');
  assert.equal(await run('CSS.highlights.has("editing-range")'), false);
  assert.equal(await selection(), 'вслух', 'Size field lost the text selection');
  assert.deepEqual((await first()).runs, [{ from: 6, to: 11, size: 54 }]);
  await editSize(78, 'Escape');
  assert.equal((await first()).runs[0].size, 54);
  await key('.', 'control', 'shift');
  assert.equal((await first()).runs[0].size, 55);
  await click('#sizeDown');
  await key('B', 'control');
  await click('#pillColors [data-i="4"]');
  assert.equal((await first()).runs[0].color, 'pal:4');
  assert.equal((await first()).color, 'pal:0');
  assert.equal(await selection(), 'вслух', 'Bottom palette lost range');
  await click('#textColorRow .wheel');
  await wait(70);
  await wc.insertText('#305FC8');
  await key('Enter');
  const styled = await first();
  assert.equal(styled.size, 32);
  assert.deepEqual(styled.runs, [{ from: 6, to: 11, size: 54, bold: true, color: '#305FC8' }]);
  assert.equal(await selection(), 'вслух');
  await key('X', 'control', 'shift');
  assert.equal((await first()).runs[0].strike, true);
  await key('Z', 'control');
  assert.deepEqual(await first(), styled);
  await click('#sizeMenu');
  await wait(260);
  assert.equal(await run('document.querySelectorAll("#contextMenu[data-kind=size] .menu-item").length'), 21);
  assert.equal(await run('document.querySelector("#contextMenu").getBoundingClientRect().bottom < document.querySelector("#pill").getBoundingClientRect().top'), true);
  await click('#contextMenu .menu-item:nth-child(13)');
  assert.equal((await first()).runs[0].size, 48);
  await click('#fontSelect');
  await key('Down'); await key('Enter');
  assert.match((await first()).runs[0].font, /Trebuchet/);
  await wc.insertText('сегодня');
  assert.equal((await first()).text, 'Мысли сегодня');
  assert.equal((await first()).runs[0].to, 13);
  await key('Enter');
  assert.ok(await run('Editor.cur.ta.querySelector("br").getBoundingClientRect().height > 0'), 'Missing caret on styled trailing newline');
  await wc.insertText('Новая строка');
  assert.equal((await first()).text, 'Мысли сегодня\nНовая строка');
  for (let i = 0; i < 5; i++) { await key('Z', 'control'); }
  assert.deepEqual(await first(), styled, 'Undo within edit');
  await key('Escape');
  await capture('text-selection');
  await key('Z', 'control'); assert.equal((await state()).length, 0);
  await key('Y', 'control'); assert.deepEqual(await first(), styled);
  await run('Search.open("сли вс"); Render.draw()');
  assert.equal(await run('Search.results.length'), 1, 'Search across style boundary');
  await run('Search.close(true); Render.stopAnim(); Object.assign(Store.doc.camera,{x:0,y:0,zoom:1}); Render.request()');
  await wait(50);
  let b = await rect();
  await clickAt(b.x + 15, b.y + 20);
  await drag(b.x + b.w, b.y + b.h, b.x + b.w * 1.5, b.y + b.h * 1.5);
  assert.equal((await first()).size, 48);
  assert.equal((await first()).runs[0].size, 81);
  await key('Z', 'control');
  await editSize(42);
  assert.equal((await first()).size, 42);
  assert.equal((await first()).runs[0].size, undefined, 'Full block overrides partial size');
  assert.equal((await first()).runs[0].bold, true);
  b = await rect();
  await drag(b.x + b.w, b.y + b.h / 2, b.x + 164, b.y + b.h / 2);
  assert.ok((await first()).h > b.h && (await first()).width === 164, 'Reflow without scaling');
  await click('[data-align="center"]');
  assert.equal((await first()).align, 'center');
  b = await rect();
  await clickAt(b.x + b.w, b.y + b.h / 2, 2);
  assert.equal((await first()).width, null);
  await editSize(999); assert.equal((await first()).size, 200);
  await editSize(1); assert.equal((await first()).size, 8);
  b = await rect();
  await drag(b.x + b.w + 16, b.y + b.h / 2, b.x + 48, b.y + b.h / 2);
  assert.ok((await first()).width && (await first()).h > b.h, 'Reflow at minimum font size');
  await key('Z', 'control');
  await editSize(32);
  await click('#rail [data-tool="note"]');
  await clickAt(600, 435);
  assert.ok(await run('document.querySelector("#fillRow").offsetWidth'), 'Sticky background control missing');
  await wc.insertText('Эскиз для новой идеи');
  await key('Home', 'control');
  await key('Right', 'control', 'shift');
  await editSize(36);
  await key('Escape');
  const sticky = (await state())[1];
  assert.equal(sticky.runs[0].size, 36);
  assert.ok(sticky.h >= await run('Typography.layout(Object.values(Store.doc.objects)[1]).height'));
  await key('A', 'control');
  await editSize(24);
  assert.ok((await state()).every(o => o.size === 24));
  await key('Z', 'control');
  assert.deepEqual((await state())[1], sticky);
  const expected = await state();
  await key('S', 'control', 'shift');
  await wait(270); await click('#fbOk'); await wait(230);
  assert.match(lastFile().data, /^data:image\/png;base64,iVBOR/);
  await key('S', 'control');
  await wait(270); await click('#fbOk'); await wait(230);
  assert.deepEqual(Object.values(JSON.parse(lastFile().data).objects), expected);
  await run('Chrome.importBoardData(' + JSON.stringify(lastFile().data) + ')');
  assert.deepEqual(await state(), expected, 'Board JSON round trip');
  await wc.loadFile(page);
  assert.deepEqual(await state(), expected, 'Rich text survives reload');
  assert.equal(await run('Store.layer(Store.doc.activeLayer).name'), 'Наброски');
  await run('Tools.editObject(Object.keys(Store.doc.objects)[0], "text")');
  await wait(80);
  await click('#layerList .active .lock');
  assert.equal(await run('Store.isLocked(Object.values(Store.doc.objects)[0])'), true, 'Layer click lost on commit');
  await run('Store.sel = new Set(Object.keys(Store.doc.objects)); Chrome.sync()');
  await click('#sizeUp');
  assert.deepEqual(await state(), expected, 'Locked text was edited');
  await run('Tabs.newBoard(); true');
  await click('#rail [data-tool="text"]');
  await clickAt(330, 268);
  await wc.insertText('Семь\nсемь\nсемь');
  await run('getSelection().setBaseAndExtent(Editor.cur.ta.firstChild, 9, Editor.cur.ta.firstChild, 4)');
  await editSize(50);
  assert.equal(await selection(), '\nсемь', 'Backwards selection');
  assert.equal(await run('Editor.cur.ta.offsetHeight'), (await first()).h, 'Line heights differ in the editor');
  const pending = await state();
  await key('S', 'control');
  await wait(230);
  assert.equal(await run('Editor.cur'), null, 'Save while editing');
  await click('#fbOk'); await wait(220);
  if (await run('document.querySelector("#fbOk")?.textContent === "Replace"')) { await click('#fbOk'); await wait(220); }
  assert.deepEqual(Object.values(JSON.parse(lastFile().data).objects), pending);
  console.log('PASS: SVG rail, layers, range styles, keyboard, resize, reflow, stickies, undo, search, PNG and JSON');
};
