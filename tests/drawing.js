// Isolated Electron renderer. Exercise pointer sequences, real hold timers and key releases.
module.exports = async function drawing(win, page, capture) {
  const wc = win.webContents;
  const run = script => wc.executeJavaScript(script);
  await run('Tabs.newBoard(); true');
  async function gestures() {
    const $ = s => document.querySelector(s);
    const check = (v, msg) => { if (!v) { throw Error(msg); } };
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    const last = () => Object.values(Store.doc.objects).at(-1);
    const pick = tool => $('#rail [data-tool="' + tool + '"]').click();
    const key = type => window.dispatchEvent(new KeyboardEvent(type, {code:'KeyA', key:'ф'}));
    const pointer = (type, x, y, options = {}) => $('#board').dispatchEvent(new PointerEvent('pointer' + type, {
      bubbles:true, pointerId:3, clientX:x, clientY:y, button:0, buttons:type === 'up' ? 0 : 1, ...options
    }));
    const at = (point,x,y) => {
      const expected = Render.toWorld(x,y);
      return Math.hypot(point[0]-expected.x,point[1]-expected.y)<0.02;
    };
    check($('#rail').getBoundingClientRect().bottom + 8 < $('#minimap').getBoundingClientRect().top, 'Tools overlap minimap');
    $('#snapToggle').click();
    pick('pen');
    pointer('down',250,180);
    await wait(550);
    check(!App.draft.held, 'Pausing before a stroke should not lock the first mark');
    pointer('move',280,174); pointer('move',293,198); pointer('move',316,180); pointer('up',316,180);
    check(!last().straight && last().points.length > 2, 'Quick free drawing');
    Store.undo();
    for (const [i,tool] of ['pen','marker','highlighter'].entries()) {
      const y = 180 + i*82;
      pick(tool);
      pointer('down',250,y); pointer('move',310,y-12); pointer('move',375,y+7);
      await wait(560);
      check(App.draft.held, 'Hold failed ' + tool);
      pointer('move',399,y+122); pointer('move',500,y+42);
      check(App.draft.held && at(App.draft.p1,500,y+42), 'Line unlocked ' + tool);
      pointer('up',522,y+36);
      check(last().straight && last().points.length === 2 && at(last().points[0],250,y) &&
        at(last().points[1],522,y+36), 'Wrong locked stroke ' + tool);
      check($('#hint').classList.contains('hidden'), 'Stale hold hint');
    }
    pick('select');
    pointer('down',250,344); pointer('up',250,344);
    pointer('down',522,380); pointer('move',599,360); pointer('up',599,360);
    check(at(last().points[1],599,360), 'Straight stroke endpoint');
    Store.undo();
    check(at(last().points[1],522,380), 'Undo adjusting endpoint');
    pick('pen'); key('keydown');
    check(Tools.tool === 'arrow','Hold A in Cyrillic layout');
    pointer('down',600,250); pointer('move',714,284,{shiftKey:true}); key('keyup'); pointer('up',714,284,{shiftKey:true});
    check(last().shape === 'arrow' && last().y1 === last().y2 && Tools.tool === 'pen', 'Temporary arrow with angle lock');
    const previous = last();
    const before = JSON.stringify(previous);
    pick('arrow');
    $('#pillColors [data-i="0"]').click();
    $('#pillWidths [data-w="2"]').click();
    $('#opacityRange').value = '75';
    $('#opacityRange').dispatchEvent(new Event('input'));
    $('#opacityRange').dispatchEvent(new Event('change'));
    check(JSON.stringify(previous) === before, 'Arrow style changed the previous selection');
    pointer('down',310,480); pointer('move',650,410); pointer('up',650,410);
    const arrow = last();
    check(arrow.width === 8 && arrow.opacity === 75 && arrow.stroke === 'pal:0', 'Arrow style');
    check(arrow.shape === 'arrow' && Tools.tool === 'select' && at([arrow.x1,arrow.y1],310,480), 'Toolbar arrow');
    pointer('down',650,410); pointer('move',725,395); pointer('up',725,395);
    check(at([arrow.x2,arrow.y2],725,395),'Arrow tip edit');
    Store.undo(); check(at([last().x2,last().y2],650,410), 'Undo arrow edit');
    Store.redo(); check(at([last().x2,last().y2],725,395), 'Redo arrow edit');
    pick('shape'); pointer('down',570,160,{altKey:true}); pointer('move',748,185); pointer('up',748,185);
    check(last().shape === 'arrow', 'Legacy Alt arrow');
    Store.saveNow();
    const keys = Object.fromEntries([...document.querySelectorAll('#rail .tool')].map(b=>[b.dataset.tool,b.dataset.keys]));
    delete keys.arrow;
    keys.pen = 'A';
    localStorage.setItem('ideas.toolKeys.v1', JSON.stringify(keys));
  }
  await run('(' + gestures.toString() + ')()');
  await wc.loadFile(page);
  const assert = require('node:assert/strict');
  assert.equal(await run('document.querySelector("#rail [data-tool=pen]").dataset.keys'), 'A');
  assert.equal(await run('document.querySelector("#rail [data-tool=arrow]").dataset.keys'), 'B');
  assert.equal(await run('Object.values(Store.doc.objects).filter(o=>o.straight).length'), 3);
  assert.equal(await run('Object.values(Store.doc.objects).filter(o=>o.shape==="arrow").length'), 3);
  await run('App.bindTool(); Tools.setTool("arrow"); true');
  await capture('drawing');

  // Use native input as well so this covers pointer capture and the toolbar hit area.
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const mouse = (type, x, y) => wc.sendInputEvent({
    type, x, y, button:'left', clickCount:1, modifiers:type === 'mouseMove' ? ['leftButtonDown'] : []
  });
  await run('Tools.setTool("select"); true');
  const pos = await run('document.querySelector("#rail [data-tool=arrow]").getBoundingClientRect().toJSON()');
  const x = Math.round(pos.x + pos.width / 2), y = Math.round(pos.y + pos.height / 2);
  mouse('mouseDown', x, y); mouse('mouseUp', x, y);
  await wait(60);
  assert.equal(await run('Tools.tool'), 'arrow');
  mouse('mouseDown', 365, 530); mouse('mouseMove', 640, 470); mouse('mouseUp', 640, 470);
  await wait(60);
  assert.equal(await run('Object.values(Store.doc.objects).at(-1).shape'), 'arrow');
  assert.equal(await run('Tools.tool'), 'select');
  mouse('mouseDown', 640, 470);
  wc.sendInputEvent({type:'mouseMove',x:664,y:518,button:'left',modifiers:['leftButtonDown','shift']});
  mouse('mouseUp', 664, 518);
  await wait(60);
  assert.equal(await run('Object.values(Store.doc.objects).at(-1).y1 === Object.values(Store.doc.objects).at(-1).y2'), true);
  await run('Tools.setTool("pen"); true');
  mouse('mouseDown', 225, 125); mouse('mouseMove', 324, 144); mouse('mouseMove', 420, 125);
  await wait(600);
  assert.equal(await run('App.draft.held'), true);
  mouse('mouseMove', 420, 268); mouse('mouseMove', 417, 359);
  await wait(70);
  assert.equal(await run('App.draft.held'), true);
  mouse('mouseUp', 417, 359);
  await wait(70);
  assert.deepEqual(await run('Object.values(Store.doc.objects).at(-1).points.map(p=>Render.toScreen(...p))'),
    [{x:225,y:125},{x:417,y:359}]);
  console.log('PASS: locked endpoints, three brushes, arrow tool, angle, undo, legacy bindings and reload');
};
