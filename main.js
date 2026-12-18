const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const os = require('os');
const { execFile } = require('child_process');

const SNAP_OUT = process.env.IDEAS_SNAP || '';
const SNAP_SCENE = process.env.IDEAS_SCENE || '';
const SNAP_DELAY = parseInt(process.env.IDEAS_SNAP_DELAY || '2600', 10);
if (SNAP_OUT) { try { app.disableHardwareAcceleration(); } catch (e) {} }

let win = null;

function appState() {
  if (!win || win.isDestroyed()) { return { maximized: false, fullscreen: false }; }
  return { maximized: win.isMaximized(), fullscreen: win.isFullScreen() };
}
function sendState() {
  if (!win || win.isDestroyed()) { return; }
  try { win.webContents.send('win:state', appState()); } catch (e) { /* ignore */ }
}

function createWindow() {
  // 1600x1000 is kept pixel-identical only for design snapshots. A normal
  // launch opens a compact window that comfortably fits the current display.
  let cw = 1600, ch = 1000;
  if (!SNAP_OUT) {
    try {
      const wa = screen.getPrimaryDisplay().workAreaSize;
      cw = Math.max(1100, Math.min(1480, wa.width - 32));
      ch = Math.max(680, Math.min(920, wa.height - 64));
    } catch (e) { /* fall back to the design size */ }
  }
  win = new BrowserWindow({
    width: cw,
    height: ch,
    useContentSize: true,
    minWidth: 1100,
    minHeight: 680,
    frame: false,
    show: false,
    backgroundColor: '#F7F5EF',
    title: 'Ideas — Infinite Canvas',
    autoHideMenuBar: true,
    icon: path.join(__dirname, 'renderer', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: false
    }
  });
  win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => { if (win && !win.isDestroyed()) { win.show(); } });
  ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'restore'].forEach((ev) => {
    win.on(ev, sendState);
  });
  win.webContents.on('did-finish-load', sendState);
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

/* ============================================================
   Window controls (custom title bar)
   ============================================================ */
ipcMain.handle('win:minimize', () => { if (win && !win.isDestroyed()) { win.minimize(); } return true; });
ipcMain.handle('win:toggleMaximize', () => {
  if (!win || win.isDestroyed()) { return false; }
  if (win.isFullScreen()) { win.setFullScreen(false); return true; }
  if (win.isMaximized()) { win.unmaximize(); } else { win.maximize(); }
  return true;
});
ipcMain.handle('win:close', () => { if (win && !win.isDestroyed()) { win.close(); } return true; });
ipcMain.handle('win:state', () => appState());

/* ============================================================
   Custom file browser backend (no native OS file dialogs)
   ============================================================ */
function safePath(p) {
  const s = String(p == null ? '' : p).trim();
  if (!s) { return os.homedir(); }
  return path.resolve(s);
}

ipcMain.handle('fs:places', () => {
  const places = [];
  const seen = new Set();
  const add = (name, p) => {
    try {
      if (!p) { return; }
      const r = path.resolve(p);
      if (seen.has(r.toLowerCase()) || !fs.existsSync(r)) { return; }
      seen.add(r.toLowerCase());
      places.push({ name: name, path: r });
    } catch (e) { /* ignore */ }
  };
  const home = os.homedir();
  add('Home', home);
  add('Desktop', path.join(home, 'Desktop'));
  add('Documents', path.join(home, 'Documents'));
  add('Downloads', path.join(home, 'Downloads'));
  add('Pictures', path.join(home, 'Pictures'));
  for (const L of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
    const d = L + ':\\';
    try { if (fs.existsSync(d)) { add('Drive ' + L + ':', d); } } catch (e) { /* ignore */ }
  }
  return { places: places, home: home };
});

ipcMain.handle('fs:list', async (ev, dirPath) => {
  try {
    let p = safePath(dirPath);
    let st;
    try { st = await fsp.stat(p); } catch (e) { p = os.homedir(); st = await fsp.stat(p); }
    if (!st.isDirectory()) { p = path.dirname(p); st = await fsp.stat(p); }
    const dirents = await fsp.readdir(p, { withFileTypes: true });
    const entries = [];
    for (const d of dirents) {
      if (!d.name || d.name[0] === '.' || d.name[0] === '$') { continue; }
      const full = path.join(p, d.name);
      let isDir = d.isDirectory(), size = 0, mtime = 0;
      try {
        const s = await fsp.stat(full);
        isDir = s.isDirectory(); size = s.size; mtime = s.mtimeMs;
      } catch (e) { /* skip unreadable details */ }
      const ext = isDir ? '' : path.extname(d.name).slice(1).toLowerCase();
      entries.push({ name: d.name, path: full, isDir: isDir, size: size, mtime: mtime, ext: ext });
    }
    entries.sort((a, b) => {
      if (a.isDir !== b.isDir) { return a.isDir ? -1 : 1; }
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });
    const parent = path.dirname(p);
    return { ok: true, path: p, parent: parent === p ? null : parent, entries: entries };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

const MIME = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', svg: 'image/svg+xml'
};

ipcMain.handle('fs:read', async (ev, payload) => {
  try {
    const p = safePath(payload && payload.path);
    const st = await fsp.stat(p);
    if (!st.isFile()) { return { ok: false, error: 'Not a file' }; }
    const mode = (payload && payload.mode) || 'text';
    const max = mode === 'dataurl' ? 30 * 1024 * 1024 : 60 * 1024 * 1024;
    if (st.size > max) { return { ok: false, error: 'File is too large' }; }
    if (mode === 'dataurl') {
      const ext = path.extname(p).slice(1).toLowerCase();
      const mime = MIME[ext] || 'application/octet-stream';
      const buf = await fsp.readFile(p);
      return { ok: true, path: p, name: path.basename(p), dataUrl: 'data:' + mime + ';base64,' + buf.toString('base64') };
    }
    const data = await fsp.readFile(p, 'utf8');
    return { ok: true, path: p, name: path.basename(p), data: data };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('fs:write', async (ev, payload) => {
  try {
    const p = safePath(payload && payload.path);
    const enc = (payload && payload.encoding) || 'utf8';
    let body;
    if (enc === 'base64') {
      const b64 = String(payload && payload.data || '').replace(/^data:[^,]*,/, '');
      body = Buffer.from(b64, 'base64');
    } else {
      body = String(payload && payload.data || '');
    }
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.writeFile(p, body);
    return { ok: true, path: p, name: path.basename(p) };
  } catch (e) {
    return { ok: false, error: String(e && e.message || e) };
  }
});

ipcMain.handle('fs:exists', async (ev, p) => {
  try { await fsp.access(safePath(p)); return true; } catch (e) { return false; }
});

/* ============================================================
   In-app version control (git) — checkpoints and one-click restore
   ============================================================ */
function runGit(args, extraEnv) {
  return new Promise((resolve) => {
    execFile('git', args, {
      cwd: __dirname,
      windowsHide: true,
      maxBuffer: 4 * 1024 * 1024,
      env: Object.assign({}, process.env, extraEnv || {})
    }, (err, stdout, stderr) => {
      resolve({
        code: err && typeof err.code === 'number' ? err.code : (err ? 1 : 0),
        ok: !err,
        out: String(stdout || ''),
        err: String(stderr || ''),
        error: err ? String(stderr || err.message || err) : ''
      });
    });
  });
}

ipcMain.handle('git:info', async () => {
  const inside = await runGit(['rev-parse', '--is-inside-work-tree']);
  if (!inside.ok || inside.out.trim() !== 'true') {
    return { ok: false, error: 'Git repository is not available', commits: [], changes: 0 };
  }
  const branch = await runGit(['rev-parse', '--abbrev-ref', 'HEAD']);
  const log = await runGit(['log', '-n', '40', '--pretty=format:%H%x1f%h%x1f%s%x1f%cI%x1f%an']);
  const commits = [];
  if (log.ok && log.out.trim()) {
    for (const line of log.out.split(/\r?\n/)) {
      const parts = line.split('\x1f');
      if (parts.length >= 5) {
        commits.push({ hash: parts[0], short: parts[1], subject: parts[2], date: parts[3], author: parts[4] });
      }
    }
  }
  const status = await runGit(['status', '--porcelain']);
  const changes = status.ok ? status.out.split(/\r?\n/).filter((l) => l.trim().length).length : 0;
  return { ok: true, branch: branch.ok ? branch.out.trim() : '', commits: commits, changes: changes };
});

ipcMain.handle('git:checkpoint', async (ev, payload) => {
  const message = String(payload && payload.message || '').trim().slice(0, 140);
  if (!message) { return { ok: false, error: 'Checkpoint message is empty' }; }
  const add = await runGit(['add', '-A']);
  if (!add.ok) { return { ok: false, error: add.error || 'git add failed' }; }
  const diff = await runGit(['diff', '--cached', '--quiet']);
  if (diff.code === 0) { return { ok: false, noChanges: true }; }
  const commit = await runGit([
    '-c', 'user.name=Ideas Dev', '-c', 'user.email=dev@ideas.local',
    'commit', '-m', message
  ]);
  if (!commit.ok) { return { ok: false, error: commit.error || 'git commit failed' }; }
  return { ok: true, output: commit.out };
});

ipcMain.handle('git:restore', async (ev, payload) => {
  const hash = String(payload && payload.hash || '').trim();
  if (!/^[0-9a-fA-F]{7,40}$/.test(hash)) { return { ok: false, error: 'Invalid version id' }; }
  const verify = await runGit(['cat-file', '-e', hash + '^{commit}']);
  if (!verify.ok) { return { ok: false, error: 'Version not found' }; }
  const reset = await runGit(['reset', '--hard', hash]);
  if (!reset.ok) { return { ok: false, error: reset.error || 'git reset failed' }; }
  if (!SNAP_OUT) {
    setTimeout(() => {
      try { app.relaunch(); } catch (e) { /* ignore */ }
      app.exit(0);
    }, 500);
  }
  return { ok: true, restarting: !SNAP_OUT };
});
