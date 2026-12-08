// EstudIA · Sello Sergio Moral — proceso principal de Electron.
const { app, BrowserWindow, WebContentsView, ipcMain, dialog, session, shell, Menu } = require('electron');
const path = require('path');
const { Store } = require('./src/store');
const { fuenteABloques, tipoDeArchivo } = require('./src/extract');
const { generarMaterial } = require('./src/ai');
const { exportarPDF, exportarDOCX } = require('./src/export');

const NOMBRE_APP = 'EstudIA · Sello Sergio Moral';
const LIMITE_MUESTRA = 2; // generaciones al día en modo muestra
const TIPOS_MUESTRA = ['resumen', 'esquema'];
const AULA_VIRTUAL = 'https://av.santillana.es/av/login/choice';

let store;
let ventana;
let navegador;
let estado = { desbloqueado: false, muestra: false };

function crearVentana() {
  ventana = new BrowserWindow({
    width: 1280, height: 860, minWidth: 900, minHeight: 640,
    title: NOMBRE_APP,
    backgroundColor: '#f4f7ff',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true },
  });
  ventana.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  ventana.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// ---------- Navegador del Aula Virtual (el alumno entra con SU cuenta) ----------
function abrirNavegador(url) {
  if (navegador && !navegador.isDestroyed()) { navegador.focus(); return; }
  const BARRA = 56;
  navegador = new BrowserWindow({
    width: 1200, height: 850, title: 'Aula Virtual · importar páginas — ' + NOMBRE_APP, parent: ventana,
    webPreferences: { preload: path.join(__dirname, 'browser-preload.js'), contextIsolation: true, sandbox: true },
  });
  navegador.setMenuBarVisibility(false);
  navegador.loadFile(path.join(__dirname, 'renderer', 'navegador.html'));

  // Sesión propia y persistente: las cookies del inicio de sesión quedan en el
  // equipo (como en cualquier navegador). La app nunca lee ni guarda la clave.
  const vista = new WebContentsView({ webPreferences: { partition: 'persist:aulavirtual', sandbox: true, contextIsolation: true } });
  navegador.contentView.addChildView(vista);
  const ajustar = () => {
    const [w, h] = navegador.getContentSize();
    vista.setBounds({ x: 0, y: BARRA, width: w, height: Math.max(0, h - BARRA) });
  };
  ajustar();
  navegador.on('resize', ajustar);
  vista.webContents.setWindowOpenHandler(({ url: u }) => { vista.webContents.loadURL(u); return { action: 'deny' }; });
  const avisar = () => {
    if (navegador.isDestroyed()) return;
    navegador.webContents.send('nav:estado', {
      url: vista.webContents.getURL(),
      titulo: vista.webContents.getTitle(),
      atras: vista.webContents.navigationHistory.canGoBack(),
      adelante: vista.webContents.navigationHistory.canGoForward(),
    });
  };
  vista.webContents.on('did-navigate', avisar);
  vista.webContents.on('did-navigate-in-page', avisar);
  vista.webContents.on('page-title-updated', avisar);
  vista.webContents.loadURL(url || AULA_VIRTUAL);
  navegador.vista = vista;
  navegador.on('closed', () => { navegador = null; });
}

ipcMain.handle('nav:abrir', (_e, url) => abrirNavegador(url));
ipcMain.handle('nav:ir', (_e, accion, url) => {
  if (!navegador) return;
  const wc = navegador.vista.webContents;
  if (accion === 'atras' && wc.navigationHistory.canGoBack()) wc.navigationHistory.goBack();
  if (accion === 'adelante' && wc.navigationHistory.canGoForward()) wc.navigationHistory.goForward();
  if (accion === 'recargar') wc.reload();
  if (accion === 'inicio') wc.loadURL(AULA_VIRTUAL);
  if (accion === 'url' && url) wc.loadURL(/^https?:\/\//.test(url) ? url : 'https://' + url);
});
// Importa la página que se está viendo (una a una, nada de descargas masivas).
ipcMain.handle('nav:importar', async (_e, modo) => {
  if (!navegador) return null;
  const wc = navegador.vista.webContents;
  const nombre = (wc.getTitle() || 'Página del Aula Virtual').slice(0, 80);
  let fuente;
  if (modo === 'texto') {
    const texto = await wc.executeJavaScript('document.body ? document.body.innerText : ""', true);
    if (!texto || texto.trim().length < 20) throw new Error('Esta página no tiene texto que se pueda copiar. Usa "Importar como imagen".');
    fuente = { tipo: 'texto', nombre, texto: texto.slice(0, 200000) };
  } else {
    const img = await wc.capturePage();
    fuente = { tipo: 'captura', nombre, png: img.toPNG().toString('base64'), miniatura: img.resize({ width: 220 }).toDataURL() };
  }
  ventana.webContents.send('fuente:nueva', fuente);
  return { ok: true, nombre };
});
ipcMain.handle('nav:cerrarSesion', async () => {
  await session.fromPartition('persist:aulavirtual').clearStorageData();
  if (navegador) navegador.vista.webContents.loadURL(AULA_VIRTUAL);
});

// ---------- Acceso con clave ----------
ipcMain.handle('acceso:estado', () => ({
  hayClave: store.hasClave(), ...estado, hayApiKey: !!store.data.apiKey,
  saldo: store.getSaldo(),
  usosMuestra: store.demoUsosRestantes(LIMITE_MUESTRA), limiteMuestra: LIMITE_MUESTRA, tiposMuestra: TIPOS_MUESTRA,
}));
ipcMain.handle('acceso:crearClave', (_e, clave) => {
  if (store.hasClave() && !estado.desbloqueado) throw new Error('Ya hay una clave. Entra con ella para cambiarla.');
  store.setClave(clave);
  estado = { desbloqueado: true, muestra: false };
  return estado;
});
ipcMain.handle('acceso:entrar', (_e, clave) => {
  if (!store.checkClave(clave)) throw new Error('Clave incorrecta.');
  estado = { desbloqueado: true, muestra: false };
  return estado;
});
ipcMain.handle('acceso:muestra', () => { estado = { desbloqueado: false, muestra: true }; return estado; });
ipcMain.handle('acceso:salir', () => { estado = { desbloqueado: false, muestra: false }; return estado; });
ipcMain.handle('acceso:verificar', (_e, clave) => store.checkClave(clave));

function exigeCompleto() {
  if (!estado.desbloqueado) throw new Error('Esta función necesita la clave del programa.');
}
function exigeEntrada() {
  if (!estado.desbloqueado && !estado.muestra) throw new Error('Primero hay que entrar en el programa.');
}

// ---------- Ajustes ----------
ipcMain.handle('ajustes:get', () => { exigeCompleto(); return { apiKey: store.data.apiKey ? '••••' + store.data.apiKey.slice(-4) : '' }; });
ipcMain.handle('ajustes:fijarSaldo', (_e, restante, aviso) => { exigeCompleto(); return store.fijarSaldo(restante, aviso); });
ipcMain.handle('ajustes:sumarRecarga', (_e, d) => { exigeCompleto(); return store.sumarRecarga(d); });
ipcMain.handle('ajustes:setApiKey', (_e, key) => { exigeCompleto(); store.data.apiKey = String(key || '').trim(); store.save(); return true; });
ipcMain.handle('ajustes:cambiarClave', (_e, actual, nueva) => {
  exigeCompleto();
  if (!store.checkClave(actual)) throw new Error('La clave actual no es correcta.');
  store.setClave(nueva);
  return true;
});

// ---------- Perfiles ----------
ipcMain.handle('perfiles:list', () => { exigeEntrada(); return store.listPerfiles(); });
ipcMain.handle('perfiles:guardar', (_e, p) => { exigeCompleto(); return store.upsertPerfil(p); });
ipcMain.handle('perfiles:borrar', (_e, id) => { exigeCompleto(); store.deletePerfil(id); return true; });

// ---------- Materiales ----------
ipcMain.handle('materiales:list', (_e, perfilId) => { exigeEntrada(); return store.listMateriales(perfilId); });
ipcMain.handle('materiales:borrar', (_e, id) => { exigeEntrada(); store.deleteMaterial(id); return true; });
ipcMain.handle('materiales:resultado', (_e, id, r) => { exigeEntrada(); store.addResultado(id, r); return true; });

ipcMain.handle('archivos:elegir', async () => {
  exigeEntrada();
  const r = await dialog.showOpenDialog(ventana, {
    title: 'Elige los apuntes o páginas del libro',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: 'Apuntes (PDF, Word, imágenes)', extensions: ['pdf', 'docx', 'jpg', 'jpeg', 'png', 'webp', 'txt'] },
    ],
  });
  if (r.canceled) return [];
  return r.filePaths.filter(tipoDeArchivo).map((ruta) => ({ tipo: 'archivo', ruta, nombre: path.basename(ruta) }));
});

ipcMain.handle('generar', async (_e, { perfilId, tipo, fuentes, opciones }) => {
  exigeEntrada();
  if (estado.muestra) {
    if (!TIPOS_MUESTRA.includes(tipo)) throw new Error('En el modo muestra solo se pueden hacer resúmenes y esquemas. Entra con la clave para usarlo todo.');
    if (store.demoUsosRestantes(LIMITE_MUESTRA) <= 0) throw new Error('Has gastado los usos de hoy del modo muestra. Entra con la clave para seguir.');
  }
  const perfil = store.listPerfiles().find((p) => p.id === perfilId);
  if (!perfil) throw new Error('Elige primero un alumno.');
  if (!fuentes || !fuentes.length) throw new Error('Añade al menos un archivo o página.');
  const bloques = [];
  for (const f of fuentes) bloques.push(...await fuenteABloques(f));
  let r;
  try {
    r = await generarMaterial({ apiKey: store.data.apiKey, perfil, tipo, bloques, opciones });
  } catch (e) {
    if (e && e.coste) store.anotarGasto(e.coste); // también se paga una respuesta fallida
    throw e;
  }
  const { datos, coste, tokens } = r;
  store.anotarGasto(coste);
  if (estado.muestra) store.demoGastarUso();
  return store.addMaterial({
    perfilId, tipo, datos, coste, tokens, materia: opciones.materia || datos.materia || '',
    fuentes: fuentes.map((f) => f.nombre),
  });
});

ipcMain.handle('exportar', async (_e, { materialId, formato, color, conSoluciones }) => {
  exigeEntrada();
  const mat = store.getMaterial(materialId);
  if (!mat) throw new Error('No encuentro ese material.');
  const perfil = store.listPerfiles().find((p) => p.id === mat.perfilId);
  const ext = formato === 'docx' ? 'docx' : 'pdf';
  const base = `${(mat.datos.titulo || 'material').replace(/[\\/:*?"<>|]/g, '').slice(0, 60)} - ${mat.tipo}${color ? '' : ' (BN)'}.${ext}`;
  const r = await dialog.showSaveDialog(ventana, {
    title: 'Guardar para imprimir (A4)', defaultPath: path.join(app.getPath('documents'), base),
    filters: [ext === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Word', extensions: ['docx'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const op = { color, conSoluciones, alumno: perfil && perfil.nombre, modoMuestra: estado.muestra };
  if (ext === 'pdf') await exportarPDF(BrowserWindow, mat, op, r.filePath);
  else await exportarDOCX(mat, op, r.filePath);
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

// ---------- Arranque ----------
app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  // Micrófono permitido solo para la propia app (ejercicios de pronunciación).
  session.defaultSession.setPermissionRequestHandler((wc, permiso, cb) => {
    cb(permiso === 'media' && ventana && wc.id === ventana.webContents.id);
  });
  Menu.setApplicationMenu(null);
  crearVentana();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) crearVentana(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
