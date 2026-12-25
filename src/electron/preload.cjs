const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('onestage', {
  getBootContext: () => ipcRenderer.invoke('onestage:boot-context'),
  acquireWindowStreamId: (hwnd) => ipcRenderer.invoke('onestage:acquire-stream-id', hwnd),
  dispatch: (command) => ipcRenderer.invoke('onestage:dispatch', command),
  pickFile: (kind, bucket) => ipcRenderer.invoke('onestage:pick-file', kind, bucket),
  getPathForFile: (file) => {
    try {
      return webUtils?.getPathForFile?.(file) || file?.path || '';
    } catch {
      return file?.path || '';
    }
  },
  pushBlackboxSegment: (arrayBuffer, meta) => {
    ipcRenderer.send('onestage:blackbox-segment', new Uint8Array(arrayBuffer), meta);
  },
  sendLaserMove: (pos) => ipcRenderer.send('onestage:laser-move', pos),
  onLaserMove: (callback) => {
    const handler = (_event, pos) => callback(pos);
    ipcRenderer.on('onestage:laser-move', handler);
    return () => ipcRenderer.removeListener('onestage:laser-move', handler);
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
  },
  popoutOpen: (panelId) => ipcRenderer.invoke('onestage:popout-open', panelId),
  popoutClose: (panelId) => ipcRenderer.invoke('onestage:popout-close', panelId),
  popoutCloseAll: () => ipcRenderer.invoke('onestage:popout-close-all'),
  popoutSetPin: (panelId, pinned) => ipcRenderer.invoke('onestage:popout-pin', panelId, pinned),
  popoutList: () => ipcRenderer.invoke('onestage:popout-list'),
  onPopoutState: (callback) => {
    const handler = (_event, ids) => callback(Array.isArray(ids) ? ids : []);
    ipcRenderer.on('onestage:popout-state', handler);
    return () => ipcRenderer.removeListener('onestage:popout-state', handler);
  },
  openWebLogin: (url) => ipcRenderer.invoke('onestage:open-web-login', url),
  openLibraryFile: (libraryId) => ipcRenderer.invoke('onestage:open-library-file', libraryId),
  openLibraryFolder: () => ipcRenderer.invoke('onestage:open-library-folder'),
  getCloudAdminStatus: () => ipcRenderer.invoke('onestage:cloud-admin-status'),
  saveCloudAdminToken: (payload) => ipcRenderer.invoke('onestage:cloud-admin-save-token', payload),
  setCloudAdminSelected: (ids) => ipcRenderer.invoke('onestage:cloud-admin-set-selected', ids)
});
