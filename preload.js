const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  // window chrome
  winMinimize: () => ipcRenderer.invoke('win:minimize'),
  winToggleMax: () => ipcRenderer.invoke('win:toggleMaximize'),
  winClose: () => ipcRenderer.invoke('win:close'),
  winState: () => ipcRenderer.invoke('win:state'),
  onWinState: (cb) => { ipcRenderer.on('win:state', (ev, st) => { try { cb(st); } catch (e) { /* ignore */ } }); },
  // custom file browser
  fsPlaces: () => ipcRenderer.invoke('fs:places'),
  fsList: (dir) => ipcRenderer.invoke('fs:list', dir),
  fsRead: (payload) => ipcRenderer.invoke('fs:read', payload),
  fsWrite: (payload) => ipcRenderer.invoke('fs:write', payload),
  fsExists: (p) => ipcRenderer.invoke('fs:exists', p),
  aiSession: start => ipcRenderer.invoke('ai:session',start),
  aiRequests: cb => ipcRenderer.on('ai:request', (_,message)=>cb(message)),
  aiReply: (id,result) => ipcRenderer.send('ai:reply',id,result),
  projects: (op, arg) => ipcRenderer.sendSync('projects',op,arg)
});
