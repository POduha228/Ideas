const { app, BrowserWindow, ipcMain, dialog, screen } = require('electron');
const path = require('path');
const fs = require('fs');

const SNAP_OUT = process.env.IDEAS_SNAP || '';
const SNAP_SCENE = process.env.IDEAS_SCENE || '';
const SNAP_DELAY = parseInt(process.env.IDEAS_SNAP_DELAY || '2600', 10);
if (SNAP_OUT) { try { app.disableHardwareAcceleration(); } catch (e) {} }

let win = null;

function createWindow() {
  // The 1600x1000 canvas is kept pixel-identical only for design snapshots.
  // A normal launch fits the window inside the current display's work area.
  let cw = 1600, ch = 1000;
  if (!SNAP_OUT) {
    try {
      const wa = screen.getPrimaryDisplay().workAreaSize;
      cw = Math.max(1100, Math.min(1600, wa.width - 24));
      ch = Math.max(680, Math.min(1000, wa.height - 56));
    } catch (e) { /* fall back to the design size */ }
  }
  win = new BrowserWindow({
    width: cw,
    height: ch,
    useContentSize: true,
    minWidth: 1100,
    minHeight: 680,
    backgroundColor: '#F7F5EF',
    title: 'Ideas — Infinite Canvas',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false,
      backgroundThrottling: false
    }
  });
  win.setMenuBarVisibility(false);
  if (SNAP_OUT) { win.setContentSize(1600, 1000); }
  win.center();
  const query = {};
  if (SNAP_SCENE) { query.scene = SNAP_SCENE; }
  const opts = { query };
  if (SNAP_OUT) { opts.hash = 'snap'; }
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'), opts);

  if (SNAP_OUT) {
    win.webContents.once('did-finish-load', () => {
      setTimeout(async () => {
        try {
          const img = await win.webContents.capturePage();
          fs.writeFileSync(SNAP_OUT, img.toPNG());
          console.log('SNAP SAVED ' + SNAP_OUT);
        } catch (e) {
          console.error('SNAP FAILED', e);
        }
        app.quit();
      }, SNAP_DELAY);
    });
    win.webContents.on('console-message', (e) => {
      const msg = (e && typeof e.message === 'string') ? e.message : '';
      console.log('[renderer] ' + msg);
    });
  }
}

app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) { createWindow(); }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') { app.quit(); }
});

ipcMain.handle('file:save', async (ev, payload) => {
  const res = await dialog.showSaveDialog(win, {
    defaultPath: payload.defaultName || 'ideas',
    filters: payload.filters || [{ name: 'All files', extensions: ['*'] }]
  });
  if (res.canceled || !res.filePath) { return { ok: false, canceled: true }; }
  try {
    if (payload.encoding === 'base64') {
      const b64 = String(payload.data || '').replace(/^data:[^,]+,/, '');
      fs.writeFileSync(res.filePath, Buffer.from(b64, 'base64'));
    } else {
      fs.writeFileSync(res.filePath, String(payload.data || ''), 'utf8');
    }
    return { ok: true, path: res.filePath };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('file:open', async (ev, payload) => {
  const res = await dialog.showOpenDialog(win, {
    properties: ['openFile'],
    filters: payload && payload.filters ? payload.filters : [{ name: 'All files', extensions: ['*'] }]
  });
  if (res.canceled || !res.filePaths || !res.filePaths.length) { return { ok: false, canceled: true }; }
  try {
    const p = res.filePaths[0];
    const data = fs.readFileSync(p, 'utf8');
    return { ok: true, path: p, name: path.basename(p), data };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});
