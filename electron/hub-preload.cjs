const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('hubApi', {
  getState: () => ipcRenderer.invoke('hub:state'),
  activateTab: (tabId) => ipcRenderer.send('hub:activate', tabId),
  closeTab: (tabId) => ipcRenderer.send('hub:close', tabId),
  navAction: (action) => ipcRenderer.send('hub:nav', action),
  onStateChange: (cb) => ipcRenderer.on('hub:update', (_e, data) => cb(data))
});
