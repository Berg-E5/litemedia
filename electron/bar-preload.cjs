const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('barApi', {
  getInitData: () => ipcRenderer.invoke('bar:init'),
  goBack: () => ipcRenderer.send('bar:action', 'back'),
  goForward: () => ipcRenderer.send('bar:action', 'forward'),
  reload: () => ipcRenderer.send('bar:action', 'reload'),
  goHome: () => ipcRenderer.send('bar:action', 'home'),
  copyUrl: () => ipcRenderer.send('bar:action', 'copy-url'),
  zoomIn: () => ipcRenderer.send('bar:action', 'zoom-in'),
  zoomOut: () => ipcRenderer.send('bar:action', 'zoom-out'),
  zoomReset: () => ipcRenderer.send('bar:action', 'zoom-reset'),
  confirmLogin: () => ipcRenderer.send('bar:action', 'confirm-login'),
  onStateChange: (cb) => ipcRenderer.on('bar:state', (_e, data) => cb(data))
});
