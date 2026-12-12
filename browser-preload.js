// Barra de herramientas del navegador del Aula Virtual.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nav', {
  ir: (accion, url) => ipcRenderer.invoke('nav:ir', accion, url),
  importar: (modo) => ipcRenderer.invoke('nav:importar', modo),
  importarVarias: (n) => ipcRenderer.invoke('nav:importarVarias', n),
  cancelar: () => ipcRenderer.invoke('nav:cancelar'),
  onProgreso: (cb) => ipcRenderer.on('nav:progreso', (_e, t) => cb(t)),
  cerrarSesion: () => ipcRenderer.invoke('nav:cerrarSesion'),
  onEstado: (cb) => ipcRenderer.on('nav:estado', (_e, s) => cb(s)),
});
