// Run in a hidden Electron window with in-memory storage and file dialogs.
const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const root = process.env.IDEAS_TEST_ROOT || path.join(__dirname, '..');
app.commandLine.appendSwitch('lang','en-US');
app.disableHardwareAcceleration();

const { vault } = require(path.join(root,'vault.js'));
const dir = fs.mkdtempSync(path.join(require('os').tmpdir(),'ideas-library-'));
const io = vault(dir);
ipcMain.on('projects',(e,op,arg)=>{ e.returnValue=io(op,arg); });
let file;
ipcMain.handle('win:state', () => ({}));
ipcMain.handle('fs:places', () => ({ places: [] }));
ipcMain.handle('fs:list', () => ({ ok: true, path: 'C:/test', entries: [] }));
ipcMain.handle('fs:exists', () => !!file);
ipcMain.handle('fs:write', (_, data) => {
  if (file && file.path === data.path && !data.overwrite) { return { ok: false, exists: true }; }
  file = data;
  return { ok: true };
});
ipcMain.handle('fs:read', () => ({ ok: true, data: file.data }));

async function exercise() {
  const $ = (s) => document.querySelector(s);
  const check = (v, msg) => { if (!v) { throw Error(msg); } };
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const key = (code, options = {}, type = 'keydown') => {
    document.activeElement.dispatchEvent(new KeyboardEvent(type, {
      bubbles: true, cancelable: true, code, key: code.replace('Key', '').toLowerCase(), ...options
    }));
  };
  const up = (code) => key(code, {}, 'keyup');
  const ctrl = (code, char, shiftKey = false) => key(code, { ctrlKey: true, key: char, shiftKey });
  const click = (s) => $(s).click();
  const objects = () => Object.values(Store.doc.objects);
  const pointer = (type, x, y = 340) => $('#board').dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId: 7, clientX: x, clientY: y, button: 0, buttons: type === 'pointerup' ? 0 : 1
  }));
  const tool = (id) => check(Tools.tool === id && $('#rail .active').dataset.tool === id, 'Expected ' + id + ', got ' + Tools.tool);
  const escape = async () => { key('Escape', {key: 'Escape'}); await wait(200); };
  check(!objects().length && !$('#avatars, #shareBtn'), 'Clean first launch');
  click('#boardMenuBtn');
  check(!/demo|versions/i.test($('#boardMenu').textContent), 'Clean menu');
  click('#boardMenuBtn');
  click('[data-tool="pen"].tool');
  click('#pillColors [data-i="3"]');
  click('#pillWidths [data-w="0"]');
  key('KeyM', {key: 'ь'});
  tool('marker');
  click('#pillColors [data-i="4"]');
  click('#pillWidths [data-w="2"]');
  $('#opacityRange').value = '60';
  $('#opacityRange').dispatchEvent(new Event('input'));
  $('#opacityRange').dispatchEvent(new Event('change'));
  key('KeyE'); key('KeyM', { repeat: true }); tool('eraser');
  up('KeyE'); tool('marker');
  Store.saveNow();
  check(Tabs.projectIO('load').data.boards[0].doc.ui.tool === 'pen', 'Transient tool persisted');
  pointer('pointerdown', 320); pointer('pointermove', 450);
  up('KeyM'); tool('pen');
  pointer('pointerup', 450);
  const mark = objects()[0];
  check(mark.kind === 'marker' && mark.width === 12 && mark.color === 'pal:4' && mark.opacity === 60, 'Stroke changed on release');
  check(Tools.style().widthIdx === 0 && Tools.style().colorIdx === 3 && $('#opacityRange').value === '100', 'Pen settings lost');
  ctrl('KeyZ', 'я'); check(!objects().length, 'Undo');
  await wait(420);
  check(!Object.keys(Tabs.projectIO('load').data.boards[0].doc.objects).length, 'Undo autosave');
  ctrl('KeyY', 'н'); check(objects().length === 1, 'Redo');
  key('KeyE'); pointer('pointerdown', 370); pointer('pointerup', 370); up('KeyE'); tool('pen');
  check(!objects().length, 'Temporary eraser');
  ctrl('KeyZ', 'z'); ctrl('KeyZ', 'Я', true); check(!objects().length, 'Shift redo');
  ctrl('KeyZ', 'я');
  key('KeyH'); window.dispatchEvent(new Event('blur')); tool('pen');
  key('KeyH'); click('#rail [data-tool="pen"]'); up('KeyH'); tool('pen');
  key('KeyT'); pointer('pointerdown', 485); await wait(40); up('KeyT'); tool('pen');
  check(!!Editor.cur, 'Text editing');
  document.execCommand('insertText', false, 'Привет'); key('KeyE'); tool('pen'); up('KeyE');
  await escape();
  ctrl('KeyB', 'и'); ctrl('KeyI', 'ш'); ctrl('KeyU', 'г');
  const title = objects().find(o => o.type === 'text');
  check(title && title.bold && title.italic && title.underline, 'Text shortcuts');
  ctrl('KeyF', 'а'); key('KeyM'); tool('pen'); up('KeyM'); await escape();
  ctrl('KeyS', 'ы'); await wait(90);
  check($('#fbName').value.endsWith('.ideas.json'), 'Save dialog');
  click('#fbOk'); await wait(210);
  ctrl('KeyS', 's'); await wait(80); click('#fbOk'); await wait(100);
  check($('#fbOk').textContent === 'Replace', 'No overwrite warning');
  await escape();
  ctrl('KeyO', 'щ'); await wait(80);
  $('#fbName').value = 'copy.ideas.json'; click('#fbOk'); await wait(220);
  check(Tabs.boards.length === 2 && objects().length === 2, 'Import into new tab');
  ctrl('KeyW', 'ц'); check(!!$('#cancelClose'), 'Close guard'); await escape();
  check(Tabs.boards.length === 2, 'Cancel close');
  ctrl('KeyW', 'ц'); click('#removeBoard'); await wait(180);
  check(Tabs.boards.length === 1 && objects().length === 2, 'Original board retained');
  ctrl('KeyS', 'Ы', true); await wait(90);
  check($('#fbName').value.endsWith('.png'), 'PNG export shortcut');
  await escape();
  key('KeyR'); pointer('pointerdown', 320, 420); pointer('pointermove', 450, 490);
  up('KeyR'); pointer('pointerup', 450, 490); tool('pen');
  check(objects().some(o => o.type === 'shape'), 'Hold shape and release before pointer up');
  ctrl('KeyZ', 'z');
  key('KeyM'); ctrl('KeyT', 'е'); up('KeyM'); tool('select');
  ctrl('KeyW', 'w'); tool('pen');
  key('F1', {key:'F1'});
  const marker = document.querySelectorAll('.key-bind')[2];
  marker.click(); key('KeyP', {key: 'з'}); up('KeyP');
  check(marker.textContent === 'P' && $('#rail [data-tool="pen"]').dataset.keys === 'M', 'Remap and swap');
  await wait(340);
  check(marker.getBoundingClientRect().width > 0 && !$('#modalLayer').classList.contains('hidden'), 'Shortcuts visible');
}

async function afterReload() {
  const $ = (s) => document.querySelector(s);
  const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));
  const check = (v, msg) => { if (!v) { throw Error(msg); } };
  window.dispatchEvent(new KeyboardEvent('keydown', {code:'KeyP',key:'з'}));
  check(Tools.tool === 'marker' && Tools.style().opacity === 60, 'Reload key and brush');
  window.dispatchEvent(new KeyboardEvent('keyup', {code:'KeyP'}));
  check(Tools.tool === 'pen' && Object.keys(Store.doc.objects).length === 2, 'Reload board');
  const hover = (tool, type) => $('#rail [data-tool="' + tool + '"]').dispatchEvent(new PointerEvent(type, {bubbles:true, pointerType:'mouse'}));
  const visible = () => $('#tooltip').getAttribute('aria-hidden') === 'false';
  hover('pen', 'pointerover'); await wait(400); hover('pen', 'pointerout'); await wait(950);
  check(!visible(), 'Tooltip after leaving');
  hover('pen', 'pointerover'); await wait(900); check(!visible(), 'Tooltip too soon');
  await wait(440); check(visible(), 'Tooltip missing');
  hover('pen', 'pointerout'); hover('marker', 'pointerover'); await wait(230);
  check(!visible(), 'Tooltip changed instantly');
  await wait(1110); check(visible() && $('#tooltip').textContent.includes('Marker'), 'Second tooltip missing');
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1100, height: 680, useContentSize: true,
    webPreferences: { offscreen: true, partition: 'ideas-tests', backgroundThrottling: false, preload: path.join(root, 'preload.js') } });
  const wc = win.webContents;
  const errors = [];
  wc.on('console-message', e => { if (e.level === 'error') { errors.push(e.message); console.error(e.message); } });
  const run = fn => wc.executeJavaScript('(' + fn.toString() + ')()');
  const capture = async (name) => {
    const dir = process.env.IDEAS_TEST_CAPTURE;
    if (!dir) { return; }
    fs.mkdirSync(dir, {recursive:true});
    wc.invalidate();
    await new Promise(resolve => setTimeout(resolve, 160));
    fs.writeFileSync(path.join(dir, name + '.png'), (await wc.capturePage()).toPNG());
  };
  const page = path.join(root, 'renderer', 'index.html');
  await win.loadFile(page);
  await run(exercise);
  await capture('keyboard');
  await win.loadFile(page);
  await run(afterReload);
  await capture('board');
  await require('./drawing')(win, page, capture);
  await require('./typography')(win, page, capture, () => file);
  if (errors.length) { throw new Error(errors.join('\n')); }
  console.log('PASS: toolbar, brush profiles, shortcuts, editing, board files, autosave, reload, tooltips');
  app.exit(0);
}).catch(err => { console.error(err); app.exit(1); });
