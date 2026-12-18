const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktop', {
  isDesktop: true,
  saveFile: (payload) => ipcRenderer.invoke('file:save', payload),
  openFile: (payload) => ipcRenderer.invoke('file:open', payload)
});
