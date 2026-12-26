const { contextBridge, ipcRenderer } = require('electron');

const inv = (canal) => (...args) => ipcRenderer.invoke(canal, ...args);

contextBridge.exposeInMainWorld('api', {
  acceso: {
    estado: inv('acceso:estado'), crearClave: inv('acceso:crearClave'), entrar: inv('acceso:entrar'),
    muestra: inv('acceso:muestra'), salir: inv('acceso:salir'), verificar: inv('acceso:verificar'),
    padres: inv('acceso:padres'), cerrarPadres: inv('acceso:cerrarPadres'),
  },
  ajustes: { get: inv('ajustes:get'), fijarSaldo: inv('ajustes:fijarSaldo'), sumarRecarga: inv('ajustes:sumarRecarga'), setApiKey: inv('ajustes:setApiKey'), cambiarClave: inv('ajustes:cambiarClave') },
  descansos: { guardar: inv('descansos:guardar') },
  correo: { get: inv('correo:get'), guardar: inv('correo:guardar'), enviar: inv('correo:enviar'), servidor: inv('correo:servidor') },
  descargar: inv('archivos:descargar'),
  video: { guardar: inv('video:guardar') },
  pro: { preparar: inv('pro:preparar'), copiar: inv('pro:copiar'), carpeta: inv('pro:carpeta'), portapapeles: inv('pro:portapapeles'), abrirClaude: inv('pro:abrirClaude'), importar: inv('pro:importar'), hayRespuesta: inv('pro:hayRespuesta') },
  voz: { get: inv('voz:get'), guardar: inv('voz:guardar'), probar: inv('voz:probar') },
  ia: { esfuerzo: inv('ia:esfuerzo'), consumo: inv('ia:consumo'), comprobarModelo: inv('ia:comprobarModelo'), comparar: inv('ia:comparar') },
  perfiles: { list: inv('perfiles:list'), guardar: inv('perfiles:guardar'), borrar: inv('perfiles:borrar') },
  materiales: { video: inv('materiales:video'), imagenes: inv('materiales:imagenes'), mejorar: inv('materiales:mejorar'), deshacer: inv('materiales:deshacer'), list: inv('materiales:list'), borrar: inv('materiales:borrar'), borrarVarios: inv('materiales:borrarVarios'), resultado: inv('materiales:resultado'), respuesta: inv('materiales:respuesta') },
  elegirArchivos: inv('archivos:elegir'),
  apuntes: { aMateriales: inv('apuntes:aMateriales'), abrir: inv('apuntes:abrir'), exportar: inv('apuntes:exportar'), list: inv('apuntes:list'), borrar: inv('apuntes:borrar'), usar: inv('apuntes:usar'), guardarCopias: inv('apuntes:guardarCopias') },
  perfilActivo: inv('perfil:activo'),
  generar: inv('generar'),
  examenOnline: inv('examenOnline'),
  exportar: inv('exportar'),
  imprimir: inv('imprimir'),
  mates: { progreso: inv('mates:progreso'), anotar: inv('mates:anotar'), ficha: inv('mates:ficha') },
  abrirAulaVirtual: inv('nav:abrir'),
  onFuente: (cb) => ipcRenderer.on('fuente:nueva', (_e, f) => cb(f)),
  onVideoProgreso: (cb) => ipcRenderer.on('video:progreso', (_e, p) => cb(p)),
  onMateriales: (cb) => ipcRenderer.on('materiales:cambiados', () => cb()),
});
