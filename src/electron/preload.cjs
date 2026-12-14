const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('onestage', {
  getBootContext: () => ipcRenderer.invoke('onestage:boot-context'),
  acquireWindowStreamId: (hwnd) => ipcRenderer.invoke('onestage:acquire-stream-id', hwnd),
  dispatch: (command) => ipcRenderer.invoke('onestage:dispatch', command),
  pickFile: (kind) => ipcRenderer.invoke('onestage:pick-file', kind),
  pushBlackboxSegment: (arrayBuffer, meta) => {
    ipcRenderer.send('onestage:blackbox-segment', new Uint8Array(arrayBuffer), meta);
  },
  onFlushBlackbox: (callback) => {
    const handler = () => callback();
    ipcRenderer.on('onestage:flush-blackbox', handler);
    return () => ipcRenderer.removeListener('onestage:flush-blackbox', handler);
  },
  onStateChange: (callback) => {
    const handler = (_event, state, reason) => callback(state, reason);
    ipcRenderer.on('onestage:state', handler);
    return () => ipcRenderer.removeListener('onestage:state', handler);
  }
});
