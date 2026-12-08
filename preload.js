const { contextBridge, ipcRenderer } = require('electron');

const inv = (canal) => (...args) => ipcRenderer.invoke(canal, ...args);

contextBridge.exposeInMainWorld('api', {
  acceso: {
    estado: inv('acceso:estado'), crearClave: inv('acceso:crearClave'), entrar: inv('acceso:entrar'),
    muestra: inv('acceso:muestra'), salir: inv('acceso:salir'), verificar: inv('acceso:verificar'),
  },
  ajustes: { get: inv('ajustes:get'), fijarSaldo: inv('ajustes:fijarSaldo'), sumarRecarga: inv('ajustes:sumarRecarga'), setApiKey: inv('ajustes:setApiKey'), cambiarClave: inv('ajustes:cambiarClave') },
  perfiles: { list: inv('perfiles:list'), guardar: inv('perfiles:guardar'), borrar: inv('perfiles:borrar') },
  materiales: { list: inv('materiales:list'), borrar: inv('materiales:borrar'), borrarVarios: inv('materiales:borrarVarios'), resultado: inv('materiales:resultado') },
  elegirArchivos: inv('archivos:elegir'),
  apuntes: { list: inv('apuntes:list'), borrar: inv('apuntes:borrar'), usar: inv('apuntes:usar'), guardarCopias: inv('apuntes:guardarCopias') },
  perfilActivo: inv('perfil:activo'),
  generar: inv('generar'),
  examenOnline: inv('examenOnline'),
  exportar: inv('exportar'),
  abrirAulaVirtual: inv('nav:abrir'),
  onFuente: (cb) => ipcRenderer.on('fuente:nueva', (_e, f) => cb(f)),
});
