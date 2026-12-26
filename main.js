// EstudIA · Sello Sergio Moral — proceso principal de Electron.
const { app, BrowserWindow, WebContentsView, ipcMain, dialog, session, shell, Menu, nativeImage, clipboard } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { Store } = require('./src/store');
const { fuenteABloques, tipoDeArchivo } = require('./src/extract');
const { generarMaterial, generarGuion, mejorarMaterial, comprobarModelo, limpiar, ESFUERZOS } = require('./src/ai');
const AIv07 = require('./src/ai-v07');
const Cob = require('./src/cobertura');
const { generarLocal } = require('./src/local');
const { prepararJuegos } = require('./src/juegos');
const conJuegos = (datos, opciones) => ({ ...datos, preguntas: prepararJuegos(datos.preguntas, { semilla: Date.now() & 0xffff, dificultad: opciones.dificultad }) });
const leer = require('./src/leer');
const { exportarPDF, exportarDOCX, imprimir } = require('./src/export');
const D = require('./src/destacados');
const Correo = require('./src/correo');
const { recortarMuestra } = require('./src/muestra');
const VG = require('./src/video-guion');
const Video = require('./src/video');
const Voz = require('./src/voz');
const Pro = require('./src/pro');

const NOMBRE_APP = 'EstudIA · Sello Sergio Moral';
const LIMITE_MUESTRA = 2; // generaciones al día en modo muestra
const TIPOS_MUESTRA = ['resumen', 'esquema'];
const AULA_VIRTUAL = 'https://av.santillana.es/av/login/choice';

let store;
let ventana;
let navegador;
let estado = { desbloqueado: false, muestra: false };
let perfilActivo = null; // alumno que está usando la app ahora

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
  navegador.on('closed', () => { navegador = null; sesionPaginas = null; });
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
// Se ejecuta dentro de la página del libro: busca lo que está en color, con
// fondo resaltado, en negrita, en recuadros o en listas de viñetas.
const SCRIPT_DESTACADOS = `(() => {
  const out = []; const vistos = new Set();
  const rgb = (c) => { const m = String(c).match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const v = m[1].split(',').map(Number); return { r: v[0], g: v[1], b: v[2], a: v.length > 3 ? v[3] : 1 }; };
  const sat = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
  const texto = (el) => (el.innerText || '').replace(/\\s+/g, ' ').trim();
  const add = (el, motivo, max = 450) => { const t = texto(el); if (t.length < 3 || t.length > max) return; const k = motivo + '|' + t; if (vistos.has(k)) return; vistos.add(k); out.push({ texto: t, motivos: [motivo] }); };
  const docs = [document];
  for (const f of document.querySelectorAll('iframe')) { try { if (f.contentDocument && f.contentDocument.body) docs.push(f.contentDocument); } catch (e) {} }
  for (const doc of docs) {
    const win = doc.defaultView || window;
    for (const el of doc.body.querySelectorAll('*')) {
      if (out.length > 400) break;
      const tag = el.tagName;
      if (/^(SCRIPT|STYLE|NOSCRIPT|SVG|BUTTON|NAV|HEADER|FOOTER|INPUT|SELECT|TEXTAREA|H1|H2|H3)$/i.test(tag)) continue;
      if (!el.getClientRects().length) continue;
      const st = win.getComputedStyle(el);
      if (st.visibility === 'hidden' || st.display === 'none') continue;
      const propio = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      if (propio) {
        if (tag === 'MARK') add(el, 'resaltado');
        if (parseInt(st.fontWeight, 10) >= 600 || tag === 'B' || tag === 'STRONG') add(el, 'negrita', 200);
        const c = rgb(st.color); if (c && sat(c) >= 60 && Math.max(c.r, c.g, c.b) >= 70) add(el, 'color');
        if (/underline/.test(st.textDecorationLine || '')) add(el, 'negrita', 200);
      }
      const bg = rgb(st.backgroundColor);
      if (bg && bg.a > 0.25 && !(bg.r >= 238 && bg.g >= 238 && bg.b >= 238) && el.children.length < 25) add(el, /^(inline|inline-block)$/.test(st.display) ? 'resaltado' : 'recuadro', 700);
      const lados = ['Top', 'Right', 'Bottom', 'Left'].filter((l) => parseFloat(st['border' + l + 'Width']) > 0 && st['border' + l + 'Style'] !== 'none');
      if (lados.length >= 3 && !/^inline/.test(st.display)) add(el, 'recuadro', 700);
      if (tag === 'LI') add(el, 'vineta', 300);
    }
  }
  return out;
})()`;

async function destacadosDePagina(wc) {
  try { return D.unir(await wc.executeJavaScript(SCRIPT_DESTACADOS, true)); } catch (_) { return []; }
}

// Página entera como imágenes: se va bajando por la página (o por el visor del
// libro si tiene su propia barra de desplazamiento) y se hace una captura por tramo.
const SCRIPT_DESPLAZAR = (accion, pos) => `(() => {
  const docs = [document];
  for (const f of document.querySelectorAll('iframe')) { try { if (f.contentDocument && f.contentDocument.body) docs.push(f.contentDocument); } catch (e) {} }
  let el = document.querySelector('[data-estudia-scroll]');
  if (!el) {
    const raiz = document.scrollingElement || document.documentElement;
    if (raiz.scrollHeight > innerHeight + 60) el = raiz;
    else {
      let mejor = null; let area = 0;
      for (const d of docs) for (const e of d.querySelectorAll('*')) {
        if (e.scrollHeight <= e.clientHeight + 60 || e.clientHeight < innerHeight * 0.35) continue;
        const oy = (d.defaultView || window).getComputedStyle(e).overflowY;
        if (!/(auto|scroll|overlay)/.test(oy)) continue;
        const a = e.clientHeight * e.clientWidth; if (a > area) { area = a; mejor = e; }
      }
      el = mejor;
    }
    if (el && el.setAttribute) el.setAttribute('data-estudia-scroll', '1');
  }
  if (!el) return { total: 0, vista: innerHeight, pos: 0, interno: false };
  if (${JSON.stringify(accion)} === 'ir') el.scrollTop = ${Number(pos) || 0};
  if (${JSON.stringify(accion)} === 'fin') el.removeAttribute('data-estudia-scroll');
  const raiz = el === (document.scrollingElement || document.documentElement);
  return { total: el.scrollHeight, vista: raiz ? innerHeight : el.clientHeight, pos: el.scrollTop, interno: !raiz };
})()`;

// Para el PDF: si el contenido está dentro de un visor con barra propia, se «despliega»
// un momento (altura automática, sin barra) para que se imprima entero, y luego se deja como estaba.
const SCRIPT_DESPLEGAR = (desplegar) => `(() => {
  if (!${desplegar}) {
    for (const e of document.querySelectorAll('[data-estudia-estilo]')) { e.setAttribute('style', e.getAttribute('data-estudia-estilo')); e.removeAttribute('data-estudia-estilo'); }
    for (const e of document.querySelectorAll('[data-estudia-sinestilo]')) { e.removeAttribute('style'); e.removeAttribute('data-estudia-sinestilo'); }
    return true;
  }
  const el = document.querySelector('[data-estudia-scroll]');
  if (!el || el === document.scrollingElement || el === document.documentElement || el.ownerDocument !== document) return false;
  for (let e = el; e && e.nodeType === 1; e = e.parentElement) {
    if (e.hasAttribute('style')) e.setAttribute('data-estudia-estilo', e.getAttribute('style')); else e.setAttribute('data-estudia-sinestilo', '1');
    e.style.setProperty('height', 'auto', 'important'); e.style.setProperty('max-height', 'none', 'important');
    e.style.setProperty('overflow', 'visible', 'important');
  }
  return true;
})()`;

async function capturarEntera(wc, maxTramos = 12) {
  const info = await wc.executeJavaScript(SCRIPT_DESPLAZAR('info'), true);
  if (!info.total || info.total <= info.vista + 10) return { imagenes: [await wc.capturePage()], interno: info.interno };
  const inicio = info.pos; const paso = Math.max(200, Math.floor(info.vista * 0.9));
  const imagenes = [];
  for (let pos = 0, k = 0; k < maxTramos; k++, pos += paso) {
    const r = await wc.executeJavaScript(SCRIPT_DESPLAZAR('ir', pos), true);
    await new Promise((res) => setTimeout(res, 450)); // deja cargar imágenes que aparecen al bajar
    imagenes.push(await wc.capturePage());
    if (r.pos + r.vista >= r.total - 5) break;
  }
  await wc.executeJavaScript(SCRIPT_DESPLAZAR('ir', inicio), true);
  await wc.executeJavaScript(SCRIPT_DESPLAZAR('fin'), true);
  return { imagenes, interno: info.interno, cortado: imagenes.length >= maxTramos };
}

// ---------- Visor de libros: solo la página del libro, nítida, y varias páginas seguidas ----------
// Busca la página del libro en el visor (la imagen o el lienzo más grande, y su
// pareja si es una doble página) y el número de página que muestra el visor.
const SCRIPT_LIBRO = `(() => {
  const vis = (r) => r.width > 40 && r.height > 40 && r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
  const cands = [];
  const mirar = (doc, dx, dy) => {
    for (const e of doc.querySelectorAll('img, canvas, svg, div, section')) {
      const tag = e.tagName.toLowerCase();
      if ((tag === 'div' || tag === 'section') && !/url\\(/.test(getComputedStyle(e).backgroundImage)) continue;
      const r = e.getBoundingClientRect();
      if (!vis(r)) continue;
      cands.push({ e, x: r.left + dx, y: r.top + dy, w: r.width, h: r.height, a: r.width * r.height });
    }
    for (const f of doc.querySelectorAll('iframe')) {
      try { const r = f.getBoundingClientRect(); if (f.contentDocument) mirar(f.contentDocument, dx + r.left, dy + r.top); } catch (e) {}
    }
  };
  mirar(document, 0, 0);
  cands.sort((a, b) => b.a - a.a);
  const g = cands[0];
  let caja = null; let nitida = null;
  if (g && g.a > innerWidth * innerHeight * 0.12) {
    const juntas = cands.filter((c) => c.a > g.a * 0.4 && c.a < g.a * 1.6 && Math.abs(c.y - g.y) < g.h * 0.2 && Math.abs(c.h - g.h) < g.h * 0.2);
    const x0 = Math.max(0, Math.min(...juntas.map((c) => c.x))); const y0 = Math.max(0, Math.min(...juntas.map((c) => c.y)));
    const x1 = Math.min(innerWidth, Math.max(...juntas.map((c) => c.x + c.w))); const y1 = Math.min(innerHeight, Math.max(...juntas.map((c) => c.y + c.h)));
    caja = { x: Math.round(x0), y: Math.round(y0), width: Math.round(x1 - x0), height: Math.round(y1 - y0) };
    // Una sola imagen con más resolución de la que se ve: se copia tal cual (se lee mejor).
    if (juntas.length === 1 && g.e.tagName === 'IMG' && g.e.naturalWidth > g.w * 1.25 && g.e.complete) {
      try { const c = document.createElement('canvas'); c.width = g.e.naturalWidth; c.height = g.e.naturalHeight; c.getContext('2d').drawImage(g.e, 0, 0); nitida = c.toDataURL('image/png'); } catch (e) { nitida = null; }
    }
  }
  // Número de página del visor («18 - 19»).
  let pagina = '';
  for (const e of document.querySelectorAll('input, span, div, p')) {
    const t = (e.tagName === 'INPUT' ? e.value : (e.children.length ? '' : e.textContent)) || '';
    if (/^\\s*\\d{1,3}(\\s*[-–]\\s*\\d{1,3})?\\s*$/.test(t)) { const r = e.getBoundingClientRect(); if (vis({ ...r.toJSON(), width: Math.max(r.width, 41), height: Math.max(r.height, 41) }) && r.top > innerHeight * 0.6) { pagina = t.trim().replace(/\\s+/g, ' '); break; } }
  }
  return { caja, nitida, pagina, firma: (g && g.e.currentSrc) || '' };
})()`;

// Pasa a la página siguiente del visor: su botón «siguiente» si se encuentra; si no, la flecha derecha.
const SCRIPT_SIGUIENTE = `(() => {
  const els = [...document.querySelectorAll('button, a, [role=button], [onclick], div, span, i, svg')];
  let mejor = null; let pts = 0;
  for (const e of els) {
    const r = e.getBoundingClientRect();
    if (r.width < 12 || r.height < 12 || r.width > 160 || r.height > 160 || r.right < 0 || r.left > innerWidth) continue;
    const txt = [e.getAttribute('aria-label'), e.getAttribute('title'), e.className && e.className.baseVal !== undefined ? e.className.baseVal : e.className, e.id, e.textContent].join(' ').toLowerCase();
    let p = 0;
    if (/siguiente|next|avanzar|forward|right|derech/.test(txt)) p += 3;
    if (/^\\s*(›|>|»|→|❯)\\s*$/.test(e.textContent || '')) p += 3;
    if (/anterior|prev|back|left|izquier/.test(txt)) p -= 5;
    if (r.left > innerWidth * 0.85 && r.top > innerHeight * 0.3) p += 2;
    if (getComputedStyle(e).cursor === 'pointer') p += 1;
    if (p > pts) { pts = p; mejor = e; }
  }
  if (mejor && pts >= 4) { mejor.click(); return 'boton'; }
  return 'tecla';
})()`;

async function capturaDelLibro(wc) {
  const info = await wc.executeJavaScript(SCRIPT_LIBRO, true).catch(() => ({}));
  if (info.nitida) return { img: nativeImage.createFromDataURL(info.nitida), info };
  // Para que la letra salga más grande, se agranda la vista un momento (el visor
  // vuelve a dibujar el libro a más tamaño), se captura solo el libro y se deja como estaba.
  let img = null;
  const vista = navegador && navegador.vista;
  const antes = vista ? vista.getBounds() : null;
  try {
    if (antes && antes.width < 2200) {
      const f = Math.min(2, 2400 / antes.width);
      vista.setBounds({ x: antes.x, y: antes.y, width: Math.round(antes.width * f), height: Math.round(antes.height * f) });
      await new Promise((r) => setTimeout(r, 1500));
      const grande = await wc.executeJavaScript(SCRIPT_LIBRO, true).catch(() => ({}));
      if (grande.caja && grande.caja.width > (info.caja ? info.caja.width * 1.3 : 0)) img = await wc.capturePage(grande.caja);
    }
  } catch (_) { img = null; } finally { if (antes) { vista.setBounds(antes); await new Promise((r) => setTimeout(r, 400)); } }
  if (!img || img.isEmpty()) img = info.caja ? await wc.capturePage(info.caja) : await wc.capturePage();
  return { img, info };
}

let importandoVarias = null;
ipcMain.handle('nav:cancelar', () => { if (importandoVarias) importandoVarias.cancelar = true; });
ipcMain.handle('nav:importarVarias', async (_e, cuantas) => {
  if (!navegador) return null;
  const wc = navegador.vista.webContents;
  const n = Math.max(1, Math.min(20, Number(cuantas) || 1)); // 20 pantallas = 40 páginas como mucho
  const nombreBase = (wc.getTitle() || 'Libro').slice(0, 60);
  importandoVarias = { cancelar: false };
  const progreso = (t) => { if (navegador && !navegador.isDestroyed()) navegador.webContents.send('nav:progreso', t); };
  let hechas = 0; let fin = '';
  try {
    for (let i = 0; i < n; i++) {
      if (importandoVarias.cancelar) { fin = 'Cancelado.'; break; }
      progreso(`Importando ${i + 1} de ${n}…`);
      const { img, info } = await capturaDelLibro(wc);
      const destacados = await destacadosDePagina(wc);
      const nombre = `${nombreBase}${info.pagina ? ` · pág. ${info.pagina}` : ` · ${i + 1}`}`;
      await enviarFuenteImportada({ tipo: 'captura', nombre, png: img.toPNG().toString('base64'), miniatura: img.resize({ width: 220 }).toDataURL(), destacados }, nombreBase);
      hechas++;
      if (i === n - 1) break;
      // Página siguiente; se espera a que cambie la imagen o el número de página.
      const ref = await wc.executeJavaScript(SCRIPT_LIBRO, true).catch(() => ({}));
      const huella = async (caja) => (await wc.capturePage(caja || undefined)).resize({ width: 64, height: 40 }).toBitmap().toString('base64');
      const antes = { pagina: ref.pagina, firma: ref.firma, huella: await huella(ref.caja) };
      const como = await wc.executeJavaScript(SCRIPT_SIGUIENTE, true).catch(() => 'tecla');
      if (como === 'tecla') { wc.sendInputEvent({ type: 'keyDown', keyCode: 'Right' }); wc.sendInputEvent({ type: 'keyUp', keyCode: 'Right' }); }
      let cambio = false;
      for (let t = 0; t < 16 && !cambio; t++) {
        await new Promise((r) => setTimeout(r, 400));
        const ahora = await wc.executeJavaScript(SCRIPT_LIBRO, true).catch(() => ({}));
        if ((ahora.pagina && ahora.pagina !== antes.pagina) || (ahora.firma && ahora.firma !== antes.firma)) cambio = true;
        else if (t >= 3 && !antes.pagina) cambio = (await huella(ahora.caja)) !== antes.huella; // visor sin número de página: se compara la imagen
      }
      if (!cambio) { fin = 'No he podido pasar de página (puede que sea la última). Pasa tú a la siguiente y vuelve a pulsar.'; break; }
      await new Promise((r) => setTimeout(r, 900)); // que termine de cargar la página nueva
    }
  } finally { importandoVarias = null; progreso(''); }
  return { ok: true, nombre: `${hechas} ${hechas === 1 ? 'pantalla' : 'pantallas'} de «${nombreBase}»`, aviso: fin };
});

// Las páginas capturadas del libro se guardan también en «Mis materiales» (un material
// «Páginas del libro» por libro y sesión, al que se van añadiendo), para verlas,
// exportarlas, descargarlas o enviarlas.
let sesionPaginas = null;
function anadirPaginaAMateriales(g, libro) {
  if (!perfilActivo || !g || g.tipo !== 'captura-guardada') return null;
  let mat = sesionPaginas && sesionPaginas.libro === libro ? store.getMaterial(sesionPaginas.materialId) : null;
  if (!mat) {
    mat = store.addMaterial({ muestra: estado.muestra || undefined, perfilId: perfilActivo, tipo: 'paginas', coste: 0, motor: 'local', materia: '',
      datos: { titulo: `${libro} (${new Date().toLocaleDateString('es-ES')})`, paginas: [] }, fuentes: [], fuentesGuardadas: [] });
    sesionPaginas = { libro, materialId: mat.id };
  }
  mat.datos.paginas.push({ nombre: g.nombre, ruta: g.ruta });
  mat.fuentesGuardadas = [...(mat.fuentesGuardadas || []), { tipo: g.tipo, ruta: g.ruta, nombre: g.nombre }];
  mat.fuentes = mat.fuentesGuardadas.map((f) => f.nombre);
  store.save();
  return mat;
}

async function enviarFuenteImportada(fuente, libro) {
  // Las capturas se copian siempre (hacen falta para «Mis materiales»); a la lista de
  // «Mis apuntes» solo van si está activada la opción de guardar copias.
  const esCaptura = fuente.tipo === 'captura';
  if ((store.data.guardarApuntes || esCaptura) && perfilActivo) {
    const [g] = persistirFuentes([fuente]);
    if (g) {
      if (store.data.guardarApuntes) store.addApunte(perfilActivo, g);
      fuente = { ...g, miniatura: fuente.miniatura };
      if (esCaptura && anadirPaginaAMateriales(g, libro || 'Páginas del libro')) ventana.webContents.send('materiales:cambiados');
    }
  }
  ventana.webContents.send('fuente:nueva', fuente);
}

// Copia de un material «Páginas del libro» con sus imágenes dentro (para verlo o exportarlo).
function conImagenes(mat, anchoMax = 2000) {
  if (!mat || mat.tipo !== 'paginas') return mat;
  const paginas = (mat.datos.paginas || []).map((p) => {
    try {
      let img = nativeImage.createFromPath(p.ruta);
      if (img.isEmpty()) return { ...p };
      if (img.getSize().width > anchoMax) img = img.resize({ width: anchoMax, quality: 'best' });
      const { width, height } = img.getSize();
      return { ...p, src: `data:image/jpeg;base64,${img.toJPEG(90).toString('base64')}`, ancho: width, alto: height };
    } catch (_) { return { ...p }; }
  });
  return { ...mat, datos: { ...mat.datos, paginas } };
}
ipcMain.handle('materiales:imagenes', (_e, id) => { exigeEntrada(); const m = store.getMaterial(id); return m ? conImagenes(m, 1600).datos.paginas : []; });

ipcMain.handle('nav:importar', async (_e, modo) => {
  if (!navegador) return null;
  const wc = navegador.vista.webContents;
  const nombre = (wc.getTitle() || 'Página del Aula Virtual').slice(0, 80);
  let fuentes; let aviso = '';
  const destacados = await destacadosDePagina(wc);
  if (modo === 'texto') {
    const texto = await wc.executeJavaScript('document.body ? document.body.innerText : ""', true);
    if (!texto || texto.trim().length < 20) throw new Error('Esta página no tiene texto que se pueda copiar. Usa "Importar como imagen".');
    fuentes = [{ tipo: 'texto', nombre, texto: texto.slice(0, 200000), destacados }];
  } else if (modo === 'pdf') {
    // Página completa en PDF: texto, tablas e imágenes, también lo que no se ve en pantalla.
    const info = await wc.executeJavaScript(SCRIPT_DESPLAZAR('info'), true).catch(() => ({}));
    const desplegado = info.interno ? await wc.executeJavaScript(SCRIPT_DESPLEGAR(true), true).catch(() => false) : false;
    let pdf;
    try { pdf = await wc.printToPDF({ printBackground: true, pageSize: 'A4', margins: { marginType: 'default' } }); } finally {
      if (desplegado) await wc.executeJavaScript(SCRIPT_DESPLEGAR(false), true).catch(() => {});
      await wc.executeJavaScript(SCRIPT_DESPLAZAR('fin'), true).catch(() => {});
    }
    const dir = store.data.guardarApuntes ? dirFuentes() : fs.mkdtempSync(path.join(app.getPath('temp'), 'estudia-pagina-'));
    fs.mkdirSync(dir, { recursive: true });
    const ruta = path.join(dir, `${crypto.randomUUID()}.pdf`);
    fs.writeFileSync(ruta, pdf);
    guardarDestacados(ruta, destacados);
    fuentes = [{ tipo: 'archivo', ruta, nombre: `${nombre.replace(/[\\/:*?"<>|]/g, '')}.pdf`, destacados }];
    if (info.interno && !desplegado) aviso = 'Esta página tiene un visor con su propia barra: si en el PDF falta algo, usa también «Importar como imagen».';
  } else if (modo === 'libro') {
    const { img, info } = await capturaDelLibro(wc);
    fuentes = [{ tipo: 'captura', nombre: info.pagina ? `${nombre} · pág. ${info.pagina}` : nombre, png: img.toPNG().toString('base64'), miniatura: img.resize({ width: 220 }).toDataURL(), destacados }];
    if (!info.caja && !info.nitida) aviso = 'No he distinguido la página del libro: he capturado la pantalla entera.';
  } else {
    const { imagenes, cortado } = await capturarEntera(wc);
    const n = imagenes.length;
    fuentes = imagenes.map((img, i) => ({ tipo: 'captura', nombre: n > 1 ? `${nombre} (parte ${i + 1} de ${n})` : nombre,
      png: img.toPNG().toString('base64'), miniatura: img.resize({ width: 220 }).toDataURL(), destacados: i === 0 ? destacados : [] }));
    if (cortado) aviso = 'La página es muy larga: he importado las primeras 12 pantallas.';
  }
  // Se guarda ya en «Mis apuntes» (si está activada la opción de guardar copias).
  for (const fuente of fuentes) await enviarFuenteImportada(fuente, nombre.slice(0, 60));
  return { ok: true, nombre: fuentes.length > 1 ? `${nombre} (${fuentes.length} partes)` : fuentes[0].nombre, aviso };
});
ipcMain.handle('nav:cerrarSesion', async () => {
  await session.fromPartition('persist:aulavirtual').clearStorageData();
  if (navegador) navegador.vista.webContents.loadURL(AULA_VIRTUAL);
});

// ---------- Mis apuntes (copias guardadas de páginas importadas y archivos usados) ----------
function listarApuntes(perfilId) {
  const usos = new Map();
  for (const m of store.data.materiales) {
    if (perfilId && m.perfilId !== perfilId) continue;
    for (const f of m.fuentesGuardadas || []) {
      if (!usos.has(f.ruta)) usos.set(f.ruta, []);
      usos.get(f.ruta).push(m.datos.titulo);
    }
  }
  return store.bibliotecaApuntes().filter((a) => !perfilId || a.perfilId === perfilId).map((a) => {
    let bytes = 0; let existe = false;
    try { bytes = fs.statSync(a.ruta).size; existe = true; } catch (_) {}
    return { ...a, materiales: [...new Set(usos.get(a.ruta) || [])], existe, bytes, copia: a.tipo !== 'archivo' };
  }).sort((x, y) => (y.fecha || '').localeCompare(x.fecha || ''));
}

ipcMain.handle('apuntes:list', (_e, perfilId) => {
  exigeEntrada();
  const lista = listarApuntes(perfilId);
  let totalCopias = 0;
  try { for (const f of fs.readdirSync(dirFuentes())) totalCopias += fs.statSync(path.join(dirFuentes(), f)).size; } catch (_) {}
  let datos = 0;
  try { datos = fs.statSync(store.file).size; } catch (_) {}
  return { lista, totalCopias, datos, guardarApuntes: store.data.guardarApuntes };
});

// Borra apuntes: las copias se eliminan del disco; de los archivos del alumno solo se
// olvida la referencia (el archivo original no se toca).
ipcMain.handle('apuntes:borrar', (_e, rutas, perfilId) => {
  exigeEntrada();
  store.quitarApuntes(perfilId || perfilActivo, rutas || []);
  const dir = path.resolve(dirFuentes());
  for (const r of rutas || []) {
    if (path.resolve(r).startsWith(dir + path.sep) && !store.rutaEnUso(r)) borrarCopia(r);
  }
  return true;
});

ipcMain.handle('apuntes:usar', (_e, rutas) => {
  exigeEntrada();
  const todos = listarApuntes(null);
  return (rutas || []).map((r) => todos.find((a) => a.ruta === r)).filter((a) => a && a.existe).map((a) => {
    const f = { tipo: a.tipo, ruta: a.ruta, nombre: a.nombre };
    if (a.tipo === 'captura-guardada') {
      const { nativeImage } = require('electron');
      f.miniatura = nativeImage.createFromPath(a.ruta).resize({ width: 220 }).toDataURL();
    }
    return f;
  });
});

// Abrir un apunte con el programa del PC (visor de fotos, de PDF...).
ipcMain.handle('apuntes:abrir', async (_e, ruta) => {
  exigeEntrada();
  const a = listarApuntes(null).find((x) => x.ruta === ruta);
  if (!a || !a.existe) throw new Error('Ese apunte ya no existe.');
  const err = await shell.openPath(a.ruta);
  if (err) throw new Error(`Windows no ha podido abrirlo: ${err}`);
  return true;
});

const nombreApunte = (n) => String(n || 'apunte').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90) || 'apunte';
function rutaLibre(dir, base, ext) {
  let r = path.join(dir, `${base}${ext}`); let k = 2;
  while (fs.existsSync(r)) r = path.join(dir, `${base} (${k++})${ext}`);
  return r;
}

// Exportar apuntes a una carpeta: tal cual (PNG, PDF, TXT...) o juntos en un solo PDF.
ipcMain.handle('apuntes:exportar', async (_e, { rutas, juntar }) => {
  exigeCompleto(); // como los demás documentos, no en el modo muestra
  const todos = listarApuntes(null);
  const sel = (rutas || []).map((r) => todos.find((a) => a.ruta === r)).filter((a) => a && a.existe);
  if (!sel.length) throw new Error('Elige algún apunte que exista.');
  const r = await dialog.showOpenDialog(ventana, { title: 'Carpeta donde guardar los apuntes', defaultPath: app.getPath('documents'), properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths[0]) return null;
  const dir = r.filePaths[0]; const hechos = []; const sueltos = [];
  if (juntar) {
    // Fotos y textos van al PDF; los PDF y Word se copian al lado (no se pueden meter dentro).
    const paginas = [];
    for (const a of sel) {
      const ext = path.extname(a.ruta).toLowerCase();
      if (/\.(png|jpe?g|webp|gif|bmp)$/.test(ext)) {
        const img = nativeImage.createFromPath(a.ruta); const { width, height } = img.getSize();
        paginas.push({ nombre: a.nombre, img: `data:image/png;base64,${img.toPNG().toString('base64')}`, apaisada: width > height });
      } else if (ext === '.txt') paginas.push({ nombre: a.nombre, texto: fs.readFileSync(a.ruta, 'utf8') });
      else sueltos.push(a);
    }
    if (paginas.length) {
      const e = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
      const apaisado = paginas.filter((p) => p.apaisada).length > paginas.length / 2;
      const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
        @page { size: A4 ${apaisado ? 'landscape' : 'portrait'}; margin: 10mm; }
        body { margin: 0; font-family: Arial, sans-serif; }
        .p { page-break-after: always; height: ${apaisado ? '186mm' : '273mm'}; display: flex; flex-direction: column; }
        .p:last-child { page-break-after: auto; }
        h1 { font-size: 11pt; color: #555; margin: 0 0 4mm; font-weight: normal; }
        .img { flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center; }
        img { max-width: 100%; max-height: 100%; object-fit: contain; }
        pre { white-space: pre-wrap; font: 11pt/1.45 Arial, sans-serif; }
      </style></head><body>${paginas.map((p) => `<div class="p"><h1>${e(p.nombre)}</h1>${p.img ? `<div class="img"><img src="${p.img}"></div>` : `<pre>${e(p.texto)}</pre>`}</div>`).join('')}</body></html>`;
      const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
      try {
        const tmp = path.join(app.getPath('temp'), `estudia-apuntes-${Date.now()}.html`);
        fs.writeFileSync(tmp, html, 'utf8');
        await w.loadFile(tmp);
        const pdf = await w.webContents.printToPDF({ pageSize: 'A4', landscape: apaisado, printBackground: true, margins: { marginType: 'none' } });
        fs.unlinkSync(tmp);
        const destino = rutaLibre(dir, `Apuntes ${new Date().toLocaleDateString('es-ES').replace(/\//g, '-')}`, '.pdf');
        fs.writeFileSync(destino, pdf); hechos.push(destino);
      } finally { w.destroy(); }
    }
  } else sueltos.push(...sel);
  for (const a of sueltos) {
    const ext = path.extname(a.ruta) || '';
    const base = nombreApunte(a.nombre).replace(new RegExp(`${ext.replace('.', '\\.')}$`, 'i'), '');
    const destino = rutaLibre(dir, base, ext);
    fs.copyFileSync(a.ruta, destino); hechos.push(destino);
  }
  if (hechos.length) shell.showItemInFolder(hechos[0]);
  return hechos;
});

// Páginas capturadas que ya estaban en «Mis apuntes» → un material «Páginas del libro».
ipcMain.handle('apuntes:aMateriales', (_e, rutas) => {
  exigeEntrada();
  if (!perfilActivo) throw new Error('Elige primero un alumno.');
  const todos = listarApuntes(null);
  const sel = (rutas || []).map((r) => todos.find((a) => a.ruta === r)).filter((a) => a && a.existe && a.tipo === 'captura-guardada');
  if (!sel.length) throw new Error('Elige alguna página capturada.');
  const guardadas = sel.map((a) => ({ tipo: a.tipo, ruta: a.ruta, nombre: a.nombre }));
  const libro = (sel[0].nombre || 'Páginas del libro').replace(/\s*·\s*(pág\..*|\d+)$/i, '').replace(/\s*\(parte \d+ de \d+\)$/i, '').slice(0, 60);
  return store.addMaterial({ muestra: estado.muestra || undefined, perfilId: perfilActivo, tipo: 'paginas', coste: 0, motor: 'local', materia: '',
    datos: { titulo: `${libro} (${new Date().toLocaleDateString('es-ES')})`, paginas: guardadas.map((g) => ({ nombre: g.nombre, ruta: g.ruta })) },
    fuentes: guardadas.map((g) => g.nombre), fuentesGuardadas: guardadas });
});

ipcMain.handle('apuntes:guardarCopias', (_e, v) => { exigeCompleto(); store.data.guardarApuntes = !!v; store.save(); return true; });

ipcMain.handle('perfil:activo', (_e, id) => { exigeEntrada(); perfilActivo = id || null; return true; });

// ---------- Acceso con clave ----------
ipcMain.handle('acceso:estado', () => ({
  hayClave: store.hasClave(), ...estado, hayApiKey: !!store.data.apiKey, vozVideo: cfgVoz().motor,
  saldo: store.getSaldo(),
  usosMuestra: store.demoUsosRestantes(LIMITE_MUESTRA), limiteMuestra: LIMITE_MUESTRA, tiposMuestra: TIPOS_MUESTRA,
}));
ipcMain.handle('acceso:crearClave', (_e, clave) => {
  if (store.hasClave() && !estado.desbloqueado) throw new Error('Ya hay una clave. Entra con ella para cambiarla.');
  store.setClave(clave);
  estado = { desbloqueado: true, muestra: false };
  abrirZonaPadres(); // primera configuración
  return estado;
});
ipcMain.handle('acceso:entrar', (_e, clave) => {
  if (!store.checkClave(clave)) throw new Error('Clave incorrecta.');
  estado = { desbloqueado: true, muestra: false };
  return estado;
});
ipcMain.handle('acceso:muestra', () => { estado = { desbloqueado: false, muestra: true }; return estado; });
ipcMain.handle('acceso:salir', () => { estado = { desbloqueado: false, muestra: false }; padresHasta = 0; return estado; });
// Zona de padres: aunque el programa esté abierto, para cambiar ajustes, alumnos,
// descansos o el correo hay que volver a escribir la clave (vale 10 minutos o
// hasta cerrar la ventana de ajustes).
let padresHasta = 0;
function abrirZonaPadres() { padresHasta = Date.now() + 10 * 60 * 1000; }
ipcMain.handle('acceso:padres', (_e, clave) => {
  if (!store.checkClave(clave)) throw new Error('Clave incorrecta.');
  estado = { desbloqueado: true, muestra: false };
  abrirZonaPadres();
  return true;
});
ipcMain.handle('acceso:cerrarPadres', () => { padresHasta = 0; return true; });
function exigePadres() {
  exigeCompleto();
  if (Date.now() > padresHasta) throw new Error('Para cambiar esto hace falta la clave de padres.');
}
ipcMain.handle('acceso:verificar', (_e, clave) => store.checkClave(clave));

function exigeCompleto() {
  if (!estado.desbloqueado) throw new Error('Esta función necesita la clave del programa.');
}
function exigeEntrada() {
  if (!estado.desbloqueado && !estado.muestra) throw new Error('Primero hay que entrar en el programa.');
}

// ---------- Ajustes ----------
ipcMain.handle('ajustes:get', () => { exigePadres(); return { apiKey: store.data.apiKey ? '••••' + store.data.apiKey.slice(-4) : '' }; });
ipcMain.handle('ajustes:fijarSaldo', (_e, restante, aviso) => { exigePadres(); return store.fijarSaldo(restante, aviso); });
ipcMain.handle('ajustes:sumarRecarga', (_e, d) => { exigePadres(); return store.sumarRecarga(d); });
ipcMain.handle('ajustes:setApiKey', (_e, key) => { exigePadres(); store.data.apiKey = String(key || '').trim(); store.save(); return true; });
ipcMain.handle('ajustes:cambiarClave', (_e, actual, nueva) => {
  exigeCompleto();
  if (!store.checkClave(actual)) throw new Error('La clave actual no es correcta.');
  store.setClave(nueva);
  return true;
});

// ---------- Perfiles ----------
ipcMain.handle('perfiles:list', () => { exigeEntrada(); return store.listPerfiles(); });
ipcMain.handle('perfiles:guardar', (_e, p) => { exigePadres(); return store.upsertPerfil(p); });
ipcMain.handle('perfiles:borrar', (_e, id) => { exigePadres(); store.deletePerfil(id); return true; });
ipcMain.handle('descansos:guardar', (_e, perfilId, d) => { exigePadres(); return store.setDescanso(perfilId, d); });

// ---------- Materiales ----------
// En el modo muestra solo se ven los materiales hechos en modo muestra.
ipcMain.handle('materiales:list', (_e, perfilId) => { exigeEntrada(); return store.listMateriales(perfilId).filter((m) => !estado.muestra || m.muestra); });
ipcMain.handle('materiales:borrar', (_e, id) => {
  exigeEntrada();
  borrarMateriales([id]);
  return true;
});
// Quita varios materiales (o todos los de un alumno). Los apuntes no se tocan.
ipcMain.handle('materiales:borrarVarios', (_e, ids) => { exigeEntrada(); borrarMateriales(ids || []); return true; });
function borrarMateriales(ids) {
  const mats = ids.map((id) => store.getMaterial(id)).filter(Boolean);
  ids.forEach((id) => store.deleteMaterial(id));
  for (const m of mats) if (m.tipo === 'video' && m.datos.video && m.datos.video.ruta) { fs.rmSync(m.datos.video.ruta, { force: true }); fs.rmSync(`${m.datos.video.ruta}.jpg`, { force: true }); }
  for (const f of mats.flatMap((m) => m.fuentesGuardadas || [])) {
    if (f.tipo !== 'archivo' && !store.rutaEnUso(f.ruta)) borrarCopia(f.ruta);
  }
}
ipcMain.handle('materiales:resultado', (_e, id, r) => { exigeEntrada(); store.addResultado(id, r); return true; });

// Test online: se anota cada respuesta al momento (aunque el alumno salga a medias).
ipcMain.handle('materiales:respuesta', (_e, id, i, ok) => { exigeCompleto(); return store.anotarRespuesta(id, i, ok); });

// Matemáticas: las cuentas se hacen en la pantalla (renderer/mates.js); aquí solo se guardan.
ipcMain.handle('mates:progreso', (_e, perfilId) => { exigeCompleto(); return store.progresoMates(perfilId); });
ipcMain.handle('mates:anotar', (_e, { perfilId, tema, nivel, bien, total }) => { exigeCompleto(); return store.anotarMates(perfilId, tema, nivel, bien, total); });
ipcMain.handle('mates:ficha', (_e, { perfilId, titulo, preguntas }) => {
  exigeCompleto();
  const perfil = store.listPerfiles().find((p) => p.id === perfilId);
  if (!perfil) throw new Error('Elige primero un alumno.');
  const datos = limpiar({ titulo: String(titulo).slice(0, 80), materia: 'Matemáticas', nivel: perfil.curso || '', introduccion: '', lo_mas_importante: [], preguntas: (preguntas || []).slice(0, 30), consejo_final: '' });
  return store.addMaterial({ perfilId: perfil.id, tipo: 'ejercicios', datos, coste: 0, motor: 'local', materia: 'Matemáticas', config: { numPreguntas: datos.preguntas.length } });
});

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
  const lista = r.filePaths.filter(tipoDeArchivo).map((ruta) => ({ tipo: 'archivo', ruta, nombre: path.basename(ruta) }));
  if (perfilActivo) lista.forEach((f) => store.addApunte(perfilActivo, f));
  return lista;
});

// Guarda una copia de las páginas importadas (capturas y textos) para poder
// hacer más adelante exámenes nuevos del mismo tema. Los archivos del alumno
// se recuerdan por su ruta.
const dirFuentes = () => path.join(app.getPath('userData'), 'fuentes');

// Lo destacado de cada página importada se guarda al lado, en un .dest.json.
const rutaDestacados = (ruta) => `${ruta}.dest.json`;
function borrarCopia(ruta) {
  fs.rmSync(ruta, { force: true });
  fs.rmSync(rutaDestacados(ruta), { force: true });
}
function guardarDestacados(ruta, destacados) {
  if (destacados && destacados.length) { try { fs.writeFileSync(rutaDestacados(ruta), JSON.stringify(destacados), 'utf8'); } catch (_) {} }
}
function leerDestacados(ruta) {
  try { return JSON.parse(fs.readFileSync(rutaDestacados(ruta), 'utf8')); } catch (_) { return []; }
}

function persistirFuentes(fuentes) {
  const dir = dirFuentes();
  fs.mkdirSync(dir, { recursive: true });
  return fuentes.map((f) => {
    if (f.tipo === 'archivo') return { tipo: 'archivo', ruta: f.ruta, nombre: f.nombre };
    if (f.tipo === 'captura-guardada' || f.tipo === 'texto-guardado') return { tipo: f.tipo, ruta: f.ruta, nombre: f.nombre };
    if (!store.data.guardarApuntes) return null;
    const id = crypto.randomUUID();
    if (f.tipo === 'captura') {
      const ruta = path.join(dir, id + '.png');
      fs.writeFileSync(ruta, Buffer.from(f.png, 'base64'));
      guardarDestacados(ruta, f.destacados);
      return { tipo: 'captura-guardada', ruta, nombre: f.nombre };
    }
    const ruta = path.join(dir, id + '.txt');
    fs.writeFileSync(ruta, f.texto || '', 'utf8');
    guardarDestacados(ruta, f.destacados);
    return { tipo: 'texto-guardado', ruta, nombre: f.nombre };
  }).filter(Boolean);
}

function recuperarFuente(f) {
  if (!f || !f.ruta || !fs.existsSync(f.ruta)) return null;
  if (f.tipo === 'captura-guardada') return { tipo: 'captura', nombre: f.nombre, png: fs.readFileSync(f.ruta).toString('base64'), destacados: leerDestacados(f.ruta) };
  if (f.tipo === 'texto-guardado') return { tipo: 'texto', nombre: f.nombre, texto: fs.readFileSync(f.ruta, 'utf8'), destacados: leerDestacados(f.ruta) };
  const destacados = leerDestacados(f.ruta);
  return { tipo: 'archivo', ruta: f.ruta, nombre: f.nombre, ...(destacados.length ? { destacados } : {}) };
}

// Test online: siempre preguntas con opciones, sin juegos. Si salen menos de las pedidas, se avisa.
const opcionesDe = (tipo, opciones) => (tipo === 'test' ? { ...opciones, tiposPregunta: 'test', juegos: false } : opciones);
function avisoTest(tipo, datos, opciones) {
  const n = (datos.preguntas || []).length;
  return tipo === 'test' && opciones.numPreguntas && n < opciones.numPreguntas ? { aviso: `De estos apuntes han salido ${n} preguntas distintas.` } : {};
}

async function generarYGuardar({ perfil, tipo, bloques, opciones, extra }) {
  let r;
  try {
    r = await generarMaterial({ apiKey: store.data.apiKey, perfil, tipo, bloques, opciones: { esfuerzo: store.data.esfuerzo, ...opciones } });
  } catch (e) {
    if (e && e.coste) store.anotarGasto(e.coste); // también se paga una respuesta fallida
    throw e;
  }
  const { coste, tokens, medicion } = r;
  store.anotarConsumo({ accion: tipo, coste, tokens, ...medicion });
  let datos = conJuegos(r.datos, opciones);
  if (estado.muestra) datos = recortarMuestra(datos);
  store.anotarGasto(coste);
  return store.addMaterial({
    muestra: estado.muestra || undefined,
    perfilId: perfil.id, tipo, datos, coste, tokens, medicion, modelo: medicion.modelo, materia: opciones.materia || datos.materia || '',
    config: { numPreguntas: opciones.numPreguntas || null, dificultad: opciones.dificultad || null, tiposPregunta: opciones.tiposPregunta || null },
    ...avisoTest(tipo, datos, opciones),
    ...extra,
  });
}

// Modo «Sin IA (gratis)»: lee los apuntes en el propio ordenador y genera el material.
async function textosDe(reales, materia = '') {
  const textos = [];
  for (const f of reales) { const r = await leer.leerFuente(f, { materia }); textos.push({ nombre: f.nombre, texto: r.texto, marcado: r.marcado, destacados: r.destacados }); }
  return textos;
}

// Para la IA: lista de lo que cada apunte destaca (color, recuadros...). Las fotos
// no se leen aquí (la IA ya las ve), pero sí lo detectado en el Aula Virtual.
async function bloquesDestacados(reales) {
  const bloques = [];
  for (const f of reales) {
    try {
      const { destacados } = await leer.leerFuente(f, { ocr: false });
      const t = D.textoParaIA(f.nombre || 'apuntes', destacados);
      if (t) bloques.push({ type: 'text', text: t });
    } catch (_) { /* no impide generar */ }
  }
  return bloques;
}

function destacadosDeMaterial(d) {
  return (d.lo_mas_importante || []).map((texto) => ({ texto, motivos: ['aviso'] }));
}

// Markdown → texto plano (para el modo sin IA y para buscar conceptos).
function mdATexto(md) {
  return String(md || '').replace(/^#{1,6}\s+/gm, '').replace(/\*\*|__|\*|`/g, '').replace(/^>\s?/gm, '')
    .replace(/^\s*[-+]\s+/gm, '• ').replace(/^\|?\s*:?-{3,}.*$/gm, '').replace(/\|/g, ' · ');
}

function textoDeMaterial(d) {
  return [
    d.titulo,
    mdATexto(d.contenido_markdown),
    ...(d.lo_mas_importante || []).map((x) => `Recuerda: ${x}`),
    ...(d.secciones || []).map((s) => `${s.titulo}\n${s.texto}\n${(s.puntos_clave || []).join('. ')}.`),
    ...(d.vocabulario || []).map((v) => `${v.termino} es ${String(v.definicion).replace(/^[A-ZÁÉÍÓÚ]/, (c) => c.toLowerCase())}.`),
    ...(d.esquema || []).map((e) => `${e.idea}\n${(e.subideas || []).join('. ')}.`),
    ...(d.preguntas || []).map((q) => String(q.explicacion || '').replace(/^(La frase completa es|El texto dice|Es falso\. Lo correcto, según el texto, es): «|»$/g, '')),
  ].filter(Boolean).join('\n\n');
}

async function generarSinIA({ perfil, tipo, reales, opciones, extra, textosExtra = [] }) {
  const textos = [...await textosDe(reales, opciones.materia), ...textosExtra];
  let datos = conJuegos(limpiar(generarLocal({ textos, tipo, perfil, opciones })), opciones);
  if (estado.muestra) datos = recortarMuestra(datos);
  return store.addMaterial({ muestra: estado.muestra || undefined,
    perfilId: perfil.id, tipo, datos, coste: 0, motor: 'local', materia: opciones.materia || '',
    ...avisoTest(tipo, datos, opciones),
    config: { numPreguntas: opciones.numPreguntas || null, dificultad: opciones.dificultad || null, tiposPregunta: opciones.tiposPregunta || null, infantil: !!opciones.infantil, juegos: !!opciones.juegos },
    ...extra,
  });
}

ipcMain.handle('generar', async (_e, { perfilId, tipo, fuentes, opciones }) => {
  exigeEntrada();
  opciones = opcionesDe(tipo, opciones);
  if (estado.muestra) {
    if (!TIPOS_MUESTRA.includes(tipo)) throw new Error('En el modo muestra solo se pueden hacer resúmenes y esquemas. Entra con la clave para usarlo todo.');
    if (opciones.motor !== 'local' && store.demoUsosRestantes(LIMITE_MUESTRA) <= 0) throw new Error('Has gastado los usos con IA de hoy del modo muestra. Usa «Sin IA» o entra con la clave.');
  }
  const perfil = store.listPerfiles().find((p) => p.id === perfilId);
  if (!perfil) throw new Error('Elige primero un alumno.');
  if (!fuentes || !fuentes.length) throw new Error('Añade al menos un archivo o página.');
  // Un material ya hecho también puede servir de apuntes: se usan sus apuntes
  // originales (si siguen guardados) y su propio contenido.
  const deMateriales = fuentes.filter((f) => f.tipo === 'material').map((f) => store.getMaterial(f.materialId)).filter(Boolean);
  const normales = fuentes.filter((f) => f.tipo !== 'material');
  const heredadas = deMateriales.flatMap((m) => m.fuentesGuardadas || []).filter((f) => !normales.some((n) => n.ruta === f.ruta));
  const reales = [...normales, ...heredadas].map((f) => {
    const real = ['captura-guardada', 'texto-guardado', 'archivo'].includes(f.tipo) ? recuperarFuente(f) : f;
    if (!real && heredadas.includes(f)) return null;
    if (!real) throw new Error(`"${f.nombre}" ya no está guardado. Quítalo de la lista.`);
    return real;
  }).filter(Boolean);
  const textosMat = deMateriales.map((m) => ({ nombre: m.datos.titulo, texto: textoDeMaterial(m.datos), destacados: destacadosDeMaterial(m.datos) }));
  const guardadas = persistirFuentes(normales);
  guardadas.forEach((g) => store.addApunte(perfil.id, g));
  const extra = { fuentes: fuentes.map((f) => f.nombre), fuentesGuardadas: [...guardadas, ...heredadas] };
  if (tipo === 'video') return generarVideo({ perfil, reales, heredadas, opciones, extra, textosMat });
  if (tipo === 'mates' && opciones.motor === 'local') throw new Error('Para explicar un problema escrito hace falta Con IA o Claude Pro.');
  if (opciones.motor === 'local') return generarSinIA({ perfil, tipo, reales, opciones, extra, textosExtra: textosMat });
  const bloques = [];
  for (const real of reales) {
    try { bloques.push(...await fuenteABloques(real)); } catch (e) { if (!heredadas.some((h) => h.ruta === real.ruta)) throw e; }
  }
  bloques.push(...await bloquesDestacados(reales));
  for (const t of textosMat) bloques.push({ type: 'text', text: `Material de estudio ya preparado «${t.nombre}» (úsalo como apuntes):\n${t.texto}` });
  const mat = await generarYGuardar({ perfil, tipo, bloques, opciones, extra });
  if (estado.muestra) store.demoGastarUso();
  return mat;
});

// ---------- Vídeos de estudio (guion + voz + animaciones → MP4) ----------
const dirRecursos = () => (app.isPackaged ? path.join(process.resourcesPath, 'recursos') : path.join(__dirname, 'recursos'));
const dirVideos = () => path.join(app.getPath('userData'), 'videos');
const VOZ_DEF = { motor: 'piper', vozGoogle: Voz.VOCES_GOOGLE[0].id, claveCifrada: '' };
const cfgVoz = () => ({ ...VOZ_DEF, ...(store.data.voz || {}) });
function opcionesVoz(cambios = {}) {
  const c = { ...cfgVoz(), ...cambios };
  return { motor: c.motor === 'google' ? 'google' : 'piper', dirRecursos: dirRecursos(), clave: cambios.clave || descifrar(c.claveCifrada), voz: c.vozGoogle };
}
function anotarVozGoogle(caracteres) {
  const mes = new Date().toISOString().slice(0, 7);
  const u = store.data.vozUso && store.data.vozUso.mes === mes ? store.data.vozUso : { mes, caracteres: 0 };
  store.data.vozUso = { mes, caracteres: u.caracteres + caracteres };
  store.save();
}

let videoEnCurso = false;
async function generarVideo({ perfil, reales, heredadas, opciones, extra, textosMat, guionDado }) {
  if (videoEnCurso) throw new Error('Ya se está haciendo un vídeo. Espera a que termine.');
  videoEnCurso = true;
  const avisar = (p) => { if (ventana && !ventana.isDestroyed()) ventana.webContents.send('video:progreso', p); };
  try {
    let guion; let coste = 0; let tokens; let medicion;
    if (guionDado) guion = guionDado;
    else if (opciones.motor === 'local') {
      avisar({ texto: 'Leyendo tus apuntes…' });
      const textos = [...await textosDe(reales, opciones.materia), ...textosMat];
      const datos = limpiar(generarLocal({ textos, tipo: 'resumen', perfil, opciones: { ...opciones, detalle: opciones.duracion !== 'corto' } }));
      const ej = generarLocal({ textos, tipo: 'ejercicios', perfil, opciones: { ...opciones, numPreguntas: 12, tiposPregunta: 'test', semilla: Date.now() & 0xffff } });
      guion = VG.guionSinIA(datos, ej.preguntas || [], opciones);
    } else {
      avisar({ texto: 'Escribiendo el guion del vídeo…' });
      const bloques = [];
      for (const real of reales) {
        try { bloques.push(...await fuenteABloques(real)); } catch (e) { if (!heredadas.some((h) => h.ruta === real.ruta)) throw e; }
      }
      bloques.push(...await bloquesDestacados(reales));
      for (const t of textosMat) bloques.push({ type: 'text', text: `Material de estudio ya preparado «${t.nombre}» (úsalo como apuntes):\n${t.texto}` });
      let r;
      try {
        r = await generarGuion({ apiKey: store.data.apiKey, perfil, bloques, opciones: { esfuerzo: store.data.esfuerzo, ...opciones } });
      } catch (e) {
        if (e && e.coste) store.anotarGasto(e.coste);
        throw e;
      }
      ({ guion, coste, tokens, medicion } = r);
      store.anotarGasto(coste);
      store.anotarConsumo({ accion: 'video', coste, tokens, ...medicion });
    }
    const salida = path.join(dirVideos(), `${crypto.randomUUID()}.mp4`);
    const v = await Video.crearVideo({ BrowserWindow, guion, salida, voz: opcionesVoz(), marca: NOMBRE_APP, onProgreso: avisar });
    if (v.motorVoz === 'google') anotarVozGoogle(v.caracteres);
    const datos = {
      titulo: guion.titulo, materia: guion.materia || opciones.materia || '', nivel: perfil.curso || '',
      contenido_markdown: VG.guionAMarkdown(guion), lo_mas_importante: guion.lo_mas_importante, vocabulario: [], preguntas: [], consejo_final: '',
      guion, video: { ruta: salida, segundos: v.segundos, bytes: v.bytes, voz: v.motorVoz, capitulos: v.capitulos },
    };
    return store.addMaterial({
      perfilId: perfil.id, tipo: 'video', datos, coste, ...(tokens ? { tokens, medicion, modelo: medicion.modelo } : { motor: guionDado ? 'pro' : 'local' }),
      materia: datos.materia, config: { duracion: opciones.duracion || 'medio', infantil: !!opciones.infantil }, aviso: v.aviso || undefined, ...extra,
    });
  } finally { videoEnCurso = false; avisar(null); }
}

ipcMain.handle('materiales:video', (_e, id) => {
  exigeEntrada();
  const m = store.getMaterial(id);
  const ruta = m && m.datos.video && m.datos.video.ruta;
  if (!ruta || !fs.existsSync(ruta)) return null;
  const { pathToFileURL } = require('url');
  return { url: pathToFileURL(ruta).href, portada: fs.existsSync(`${ruta}.jpg`) ? pathToFileURL(`${ruta}.jpg`).href : '' };
});
ipcMain.handle('video:guardar', async (_e, id) => {
  exigeCompleto();
  const m = store.getMaterial(id);
  const ruta = m && m.datos.video && m.datos.video.ruta;
  if (!ruta || !fs.existsSync(ruta)) throw new Error('No encuentro el archivo de este vídeo.');
  const r = await dialog.showSaveDialog(ventana, { title: 'Guardar el vídeo (MP4)', defaultPath: path.join(app.getPath('videos'), nombreArchivo(m)), filters: [{ name: 'Vídeo MP4', extensions: ['mp4'] }] });
  if (r.canceled || !r.filePath) return null;
  fs.copyFileSync(ruta, r.filePath);
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});
ipcMain.handle('voz:get', () => {
  exigePadres();
  const c = cfgVoz(); const mes = new Date().toISOString().slice(0, 7);
  return { motor: c.motor, vozGoogle: c.vozGoogle, hayClave: !!c.claveCifrada, voces: Voz.VOCES_GOOGLE, incluida: Voz.rutasPiper(dirRecursos()).existe,
    usoMes: store.data.vozUso && store.data.vozUso.mes === mes ? store.data.vozUso.caracteres : 0 };
});
ipcMain.handle('voz:guardar', (_e, c) => {
  exigePadres();
  const v = cfgVoz();
  const nueva = { motor: c.motor === 'google' ? 'google' : 'piper', vozGoogle: Voz.VOCES_GOOGLE.some((x) => x.id === c.vozGoogle) ? c.vozGoogle : v.vozGoogle,
    claveCifrada: c.borrarClave ? '' : c.clave ? cifrar(String(c.clave).trim()) : v.claveCifrada };
  if (nueva.motor === 'google' && !nueva.claveCifrada) throw new Error('Para usar las voces de Google hace falta su clave.');
  store.data.voz = nueva;
  store.save();
  return true;
});
// Prueba de voz: una frase corta con la voz elegida (sin guardar nada).
ipcMain.handle('voz:probar', async (_e, c = {}) => {
  exigePadres();
  const op = opcionesVoz({ ...(c.motor ? { motor: c.motor } : {}), ...(c.vozGoogle ? { vozGoogle: c.vozGoogle } : {}), ...(c.clave ? { clave: String(c.clave).trim() } : {}) });
  const frase = '¡Hola! Así sonará la voz de tus vídeos de estudio.';
  const r = await Voz.ponerVoz([frase], op);
  if (r.motor === 'google') anotarVozGoogle(r.caracteres);
  const tmp = path.join(app.getPath('temp'), `estudia-prueba-voz-${Date.now()}.wav`);
  Voz.escribirWav(r.trozos[0].muestras, tmp);
  const b64 = fs.readFileSync(tmp).toString('base64'); fs.rmSync(tmp, { force: true });
  return { wav: b64, motor: r.motor, aviso: r.aviso };
});

// ---------- Modo «Con mi Claude Pro» (copiar y pegar, sin API) ----------
// La app NO maneja la app de Claude: prepara las instrucciones y los archivos, y la
// persona los pega en su Claude, pulsa Enviar y copia la respuesta de vuelta.
const pedidosPro = new Map();
const TIPOS_PRO = ['resumen', 'esquema', 'ejercicios', 'examen', 'test', 'video', 'mates'];
const MAX_ADJUNTOS = 20; // claude.ai admite 20 archivos por mensaje

// Las fotos y capturas se juntan en un PDF si hay demasiados archivos.
async function imagenesAPDF(imagenes, destino) {
  const e = (t) => String(t).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>@page { size: A4; margin: 8mm; } body { margin: 0; font-family: Arial, sans-serif; }
    .p { page-break-after: always; height: 279mm; display: flex; flex-direction: column; } .p:last-child { page-break-after: auto; }
    .n { font-size: 9pt; color: #555; margin-bottom: 2mm; } .p img { flex: 1; min-height: 0; object-fit: contain; width: 100%; }</style></head><body>
    ${imagenes.map((im) => `<div class="p"><div class="n">${e(im.nombre)}</div><img src="${im.src}"></div>`).join('')}</body></html>`;
  const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true, javascript: false } });
  const tmp = path.join(app.getPath('temp'), `estudia-pro-${Date.now()}.html`);
  try {
    fs.writeFileSync(tmp, html, 'utf8');
    await w.loadFile(tmp);
    fs.writeFileSync(destino, await w.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'none' } }));
  } finally { w.destroy(); fs.rmSync(tmp, { force: true }); }
}

ipcMain.handle('pro:preparar', async (_e, { perfilId, tipo, fuentes, opciones = {} }) => {
  exigeEntrada();
  opciones = opcionesDe(tipo, opciones);
  if (!TIPOS_PRO.includes(tipo)) throw new Error('Esto no se puede hacer con Claude Pro.');
  if (estado.muestra && !TIPOS_MUESTRA.includes(tipo)) throw new Error('En el modo muestra solo se pueden hacer resúmenes y esquemas. Entra con la clave para usarlo todo.');
  const perfil = store.listPerfiles().find((p) => p.id === perfilId);
  if (!perfil) throw new Error('Elige primero un alumno.');
  if (!fuentes || !fuentes.length) throw new Error('Añade al menos un archivo o página.');
  const deMateriales = fuentes.filter((f) => f.tipo === 'material').map((f) => store.getMaterial(f.materialId)).filter(Boolean);
  const normales = fuentes.filter((f) => f.tipo !== 'material');
  const heredadas = deMateriales.flatMap((m) => m.fuentesGuardadas || []).filter((f) => !normales.some((n) => n.ruta === f.ruta));
  const reales = [...normales, ...heredadas].map((f) => {
    const real = ['captura-guardada', 'texto-guardado', 'archivo'].includes(f.tipo) ? recuperarFuente(f) : f;
    if (!real && heredadas.includes(f)) return null;
    if (!real) throw new Error(`"${f.nombre}" ya no está guardado. Quítalo de la lista.`);
    return real;
  }).filter(Boolean);
  const guardadas = persistirFuentes(normales);
  guardadas.forEach((g) => store.addApunte(perfil.id, g));
  // Carpeta con los apuntes, para arrastrarlos al chat de Claude.
  const carpeta = path.join(app.getPath('downloads'), 'EstudIA para Claude', new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'));
  fs.mkdirSync(carpeta, { recursive: true });
  const archivos = []; const imagenes = []; const textos = [];
  for (const f of reales) {
    const base = nombreApunte(f.nombre).replace(/\.(pdf|docx|jpe?g|png|webp|txt)$/i, '');
    if (f.tipo === 'captura') imagenes.push({ nombre: f.nombre, src: `data:image/png;base64,${f.png}`, base, png: f.png });
    else if (f.tipo === 'texto') textos.push(`--- ${f.nombre} ---\n${f.texto}`);
    else if (f.tipo === 'archivo' && fs.existsSync(f.ruta)) {
      const ext = path.extname(f.ruta).toLowerCase();
      if (/\.(jpe?g|png|webp)$/.test(ext)) imagenes.push({ nombre: f.nombre, src: `data:image/${ext === '.png' ? 'png' : ext === '.webp' ? 'webp' : 'jpeg'};base64,${fs.readFileSync(f.ruta).toString('base64')}`, base, ruta: f.ruta, ext });
      else if (ext === '.txt') textos.push(`--- ${f.nombre} ---\n${fs.readFileSync(f.ruta, 'utf8')}`);
      else { const d = rutaLibre(carpeta, base, ext); fs.copyFileSync(f.ruta, d); archivos.push(path.basename(d)); }
    }
  }
  if (imagenes.length && archivos.length + imagenes.length > MAX_ADJUNTOS) {
    const d = rutaLibre(carpeta, 'Páginas de los apuntes', '.pdf');
    await imagenesAPDF(imagenes, d); archivos.push(path.basename(d));
  } else {
    for (const im of imagenes) {
      const d = rutaLibre(carpeta, im.base, im.png ? '.png' : im.ext);
      if (im.png) fs.writeFileSync(d, Buffer.from(im.png, 'base64')); else fs.copyFileSync(im.ruta, d);
      archivos.push(path.basename(d));
    }
  }
  for (const m of deMateriales) textos.push(`--- Material ya preparado: «${m.datos.titulo}» ---\n${textoDeMaterial(m.datos)}`);
  for (const b of await bloquesDestacados(reales)) textos.push(b.text);
  if (!archivos.length && !textos.length) throw new Error('No he podido leer esos apuntes.');
  const prompt = Pro.construirPrompt({ tipo, perfil, opciones, archivos, textos });
  clipboard.writeText(prompt);
  const id = crypto.randomUUID();
  const base = opciones.origen ? store.getMaterial(opciones.origen) : null;
  pedidosPro.set(id, { perfilId: perfil.id, tipo, opciones, prompt, carpeta,
    extra: base ? { fuentes: base.fuentes || [], fuentesGuardadas: base.fuentesGuardadas || [], online: true, origen: base.id }
      : { fuentes: fuentes.map((f) => f.nombre), fuentesGuardadas: [...guardadas, ...heredadas], ...(opciones.online ? { online: true } : {}) } });
  return { id, carpeta, archivos, letras: prompt.length };
});
ipcMain.handle('pro:copiar', (_e, id) => { const p = pedidosPro.get(id); if (!p) throw new Error('Vuelve a empezar.'); clipboard.writeText(p.prompt); return true; });
ipcMain.handle('pro:carpeta', (_e, id) => { const p = pedidosPro.get(id); if (p) shell.openPath(p.carpeta); return true; });
ipcMain.handle('pro:portapapeles', () => { exigeEntrada(); return clipboard.readText(); });
// ¿Lo que hay copiado es ya la respuesta de Claude a este pedido? Se mira al volver a EstudIA,
// para no tener que pulsar «Pegar». Solo con preguntas y guiones: su formato no se confunde con otro texto.
ipcMain.handle('pro:hayRespuesta', (_e, id) => {
  exigeEntrada();
  const p = pedidosPro.get(id);
  if (!p || !['test', 'examen', 'ejercicios', 'video', 'mates'].includes(p.tipo)) return false;
  const texto = clipboard.readText();
  if (!texto || texto.includes('=== CÓMO TIENES QUE TRABAJAR ===') || !(p.tipo === 'video' ? /"escenas"\s*:/ : /"preguntas"\s*:/).test(texto)) return false;
  try { const r = Pro.parsearRespuesta(p.tipo, texto); return !!(r.escenas || r.preguntas).length; } catch (_) { return false; }
});
ipcMain.handle('pro:abrirClaude', async (_e, donde) => {
  if (donde === 'app') {
    try { await shell.openExternal('claude://claude.ai/new'); return 'app'; } catch (_) { /* sin la app de escritorio: se abre en el navegador */ }
  }
  await shell.openExternal('https://claude.ai/new');
  return 'web';
});
ipcMain.handle('pro:importar', async (_e, { id, texto }) => {
  exigeEntrada();
  const p = pedidosPro.get(id);
  if (!p) throw new Error('Este pedido ya no existe. Vuelve a pulsar el botón para empezar.');
  const perfil = store.listPerfiles().find((x) => x.id === p.perfilId);
  const resultado = Pro.parsearRespuesta(p.tipo, texto);
  let mat;
  if (p.tipo === 'video') mat = await generarVideo({ perfil, reales: [], heredadas: [], opciones: p.opciones, extra: p.extra, textosMat: [], guionDado: resultado });
  else {
    let datos = conJuegos(limpiar(resultado), p.opciones);
    if (estado.muestra) datos = recortarMuestra(datos);
    mat = store.addMaterial({ muestra: estado.muestra || undefined, perfilId: perfil.id, tipo: p.tipo, datos, coste: 0, motor: 'pro', materia: p.opciones.materia || datos.materia || '',
      ...avisoTest(p.tipo, datos, p.opciones),
      config: { numPreguntas: p.opciones.numPreguntas || null, dificultad: p.opciones.dificultad || null, tiposPregunta: p.opciones.tiposPregunta || null, infantil: !!p.opciones.infantil, juegos: !!p.opciones.juegos },
      ...p.extra });
  }
  pedidosPro.delete(id);
  return mat;
});

// ---------- «Mejorar este resumen» (cambios sucesivos, con deshacer) ----------
// Los materiales antiguos (por secciones) se pasan a Markdown la primera vez.
function aMarkdown(d) {
  if (d.contenido_markdown) return d.contenido_markdown;
  const partes = [];
  if (d.introduccion) partes.push(d.introduccion);
  for (const s of d.secciones || []) {
    partes.push(`## ${s.titulo}\n\n${s.texto}`);
    if ((s.puntos_clave || []).length) partes.push(`> **Para recordar:**\n${s.puntos_clave.map((x) => `> - ${x}`).join('\n')}`);
  }
  if ((d.esquema || []).length) partes.push(d.esquema.map((e) => `- **${e.idea}**\n${(e.subideas || []).map((x) => `  - ${x}`).join('\n')}`).join('\n'));
  return partes.join('\n\n');
}

async function bloquesDeApuntes(mat) {
  const bloques = [];
  const guardadas = (mat.fuentesGuardadas || []).map(recuperarFuente).filter(Boolean);
  for (const f of guardadas) { try { bloques.push(...await fuenteABloques(f)); } catch (_) { /* archivo movido o borrado */ } }
  bloques.push(...await bloquesDestacados(guardadas));
  return bloques;
}

ipcMain.handle('materiales:mejorar', async (_e, { materialId, instruccion, conApuntes }) => {
  exigeCompleto();
  const mat = store.getMaterial(materialId);
  if (!mat) throw new Error('No encuentro ese material.');
  if (!String(instruccion || '').trim()) throw new Error('Escribe qué quieres cambiar.');
  const perfil = store.listPerfiles().find((p) => p.id === mat.perfilId);
  const datos = { ...mat.datos, contenido_markdown: aMarkdown(mat.datos) };
  let r;
  try {
    r = await mejorarMaterial({ apiKey: store.data.apiKey, perfil, tipo: mat.tipo, datos, instruccion: String(instruccion).slice(0, 2000),
      bloques: conApuntes ? await bloquesDeApuntes(mat) : [], esfuerzo: store.data.esfuerzo });
  } catch (e) {
    if (e && e.coste) store.anotarGasto(e.coste);
    throw e;
  }
  store.anotarGasto(r.coste);
  store.anotarConsumo({ accion: 'mejorar', coste: r.coste, tokens: r.tokens, ...r.medicion, conApuntes: !!conApuntes });
  mat.versiones = [...(mat.versiones || []), { fecha: new Date().toISOString(), datos: mat.datos, instruccion: null }].slice(-15);
  mat.datos = {
    ...mat.datos, contenido_markdown: r.contenido_markdown,
    ...(r.lo_mas_importante.length ? { lo_mas_importante: r.lo_mas_importante } : {}),
    ...(mat.datos.contenido_markdown ? {} : { secciones: [], esquema: [], introduccion: '' }),
  };
  mat.mejoras = [...(mat.mejoras || []), { fecha: new Date().toISOString(), instruccion, explicacion: r.explicacion, coste: r.coste, parcial: r.parcial }];
  mat.coste = Math.round(((mat.coste || 0) + r.coste) * 10000) / 10000;
  store.save();
  return { material: mat, explicacion: r.explicacion, coste: r.coste, parcial: r.parcial };
});

ipcMain.handle('materiales:deshacer', (_e, materialId) => {
  exigeCompleto();
  const mat = store.getMaterial(materialId);
  if (!mat || !(mat.versiones || []).length) throw new Error('No hay cambios que deshacer.');
  mat.datos = mat.versiones.pop().datos;
  if (mat.mejoras) mat.mejoras.pop();
  store.save();
  return mat;
});

// ---------- Calidad de la IA: razonamiento, consumo real, modelo y comparador ----------
ipcMain.handle('ia:esfuerzo', (_e, v) => {
  if (v === undefined) { exigeCompleto(); return store.data.esfuerzo || 'high'; }
  exigePadres();
  if (!ESFUERZOS.includes(v)) throw new Error('Nivel no válido.');
  store.data.esfuerzo = v; store.save(); return v;
});
ipcMain.handle('ia:consumo', () => { exigeCompleto(); return store.data.consumo || []; });
ipcMain.handle('ia:comprobarModelo', async () => {
  exigeCompleto();
  if (!store.data.apiKey) throw new Error('Falta la clave de la API.');
  return comprobarModelo(store.data.apiKey);
});

// Comparador: el mismo resumen con la versión anterior (v0.7) y con la nueva,
// midiendo tokens, coste, tiempo y qué conceptos de los apuntes faltan en cada uno.
ipcMain.handle('ia:comparar', async (_e, { perfilId, fuentes, opciones = {} }) => {
  exigePadres();
  const perfil = store.listPerfiles().find((p) => p.id === perfilId);
  if (!perfil) throw new Error('Elige primero un alumno.');
  const reales = (fuentes || []).filter((f) => f.tipo !== 'material').map((f) => (f.tipo === 'captura-guardada' || f.tipo === 'texto-guardado' ? recuperarFuente(f) : f)).filter(Boolean);
  if (!reales.length) throw new Error('Marca en el paso 1 los apuntes con los que comparar.');
  const bloques = [];
  for (const f of reales) bloques.push(...await fuenteABloques(f));
  const bloquesNuevos = [...bloques, ...await bloquesDestacados(reales)];
  // Conceptos de los apuntes (las fotos se leen con OCR).
  const textos = []; let destacados = [];
  for (const f of reales) { try { const r = await leer.leerFuente(f); textos.push(r.texto); destacados = destacados.concat(r.destacados); } catch (_) {} }
  const conceptos = Cob.conceptosDe(textos, destacados);
  const op = { materia: opciones.materia || '', indicaciones: opciones.indicaciones || '', infantil: !!opciones.infantil };
  const extra = { fuentes: reales.map((f) => f.nombre), fuentesGuardadas: persistirFuentes((fuentes || []).filter((f) => f.tipo !== 'material')) };
  const ejecutar = async (etiqueta, fn) => {
    try {
      const r = await fn();
      store.anotarGasto(r.coste);
      const med = r.medicion || { modelo: '?', esfuerzo: 'medium', maxTokens: 32000 };
      store.anotarConsumo({ accion: `comparar-${etiqueta}`, coste: r.coste, tokens: r.tokens, ...med });
      const datos = { ...r.datos, titulo: `${r.datos.titulo} (${etiqueta === 'antes' ? 'prueba v0.7' : 'prueba v0.8'})` };
      const mat = store.addMaterial({ perfilId: perfil.id, tipo: 'resumen', datos, coste: r.coste, tokens: r.tokens, medicion: med, modelo: med.modelo, materia: op.materia, prueba: etiqueta, ...extra });
      const texto = Cob.textoMaterial(datos);
      return { ok: true, materialId: mat.id, coste: r.coste, tokens: r.tokens, medicion: med, palabras: Cob.contarPalabras(texto), cobertura: Cob.cobertura(conceptos, texto) };
    } catch (e) {
      if (e && e.coste) store.anotarGasto(e.coste);
      return { ok: false, error: e.message };
    }
  };
  const t0 = Date.now();
  const antes = await ejecutar('antes', async () => {
    const t = Date.now();
    const r = await AIv07.generarMaterial({ apiKey: store.data.apiKey, perfil, tipo: 'resumen', bloques, opciones: op });
    return { ...r, medicion: { modelo: AIv07.MODELO, pedido: AIv07.MODELO, esfuerzo: 'medium', maxTokens: 32000, segundos: Math.round((Date.now() - t) / 100) / 10 } };
  });
  const despues = await ejecutar('despues', () => generarMaterial({ apiKey: store.data.apiKey, perfil, tipo: 'resumen', bloques: bloquesNuevos, opciones: { ...op, esfuerzo: store.data.esfuerzo } }));
  const informe = { fecha: new Date().toISOString(), fuentes: reales.map((f) => f.nombre), conceptos: conceptos.length, antes, despues, segundos: Math.round((Date.now() - t0) / 1000) };
  try {
    const dir = path.join(app.getPath('userData'), 'comparativas'); fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `comparativa-${Date.now()}.json`), JSON.stringify(informe, null, 2));
  } catch (_) {}
  return informe;
});

// Examen online nuevo, configurado, sobre el mismo tema que un material ya hecho.
ipcMain.handle('examenOnline', async (_e, { materialId, numPreguntas, dificultad, tiposPregunta, motor, juegos }) => {
  exigeCompleto(); // el modo muestra no incluye exámenes
  const base = store.getMaterial(materialId);
  if (!base) throw new Error('No encuentro ese material.');
  const perfil = store.listPerfiles().find((p) => p.id === base.perfilId);
  if (motor === 'local') {
    const reales = (base.fuentesGuardadas || []).map(recuperarFuente).filter(Boolean);
    return generarSinIA({
      perfil, tipo: 'examen', reales,
      opciones: { materia: base.materia, numPreguntas, dificultad, tiposPregunta, juegos, semilla: Date.now() & 0xffff },
      textosExtra: reales.length ? [] : [{ nombre: base.datos.titulo, texto: textoDeMaterial(base.datos), destacados: destacadosDeMaterial(base.datos) }],
      extra: { fuentes: base.fuentes || [], fuentesGuardadas: base.fuentesGuardadas || [], online: true, origen: base.id },
    });
  }
  const bloques = [];
  const guardadas = (base.fuentesGuardadas || []).map(recuperarFuente).filter(Boolean);
  for (const f of guardadas) {
    try { bloques.push(...await fuenteABloques(f)); } catch (_) { /* archivo movido o borrado */ }
  }
  bloques.push(...await bloquesDestacados(guardadas));
  bloques.push({ type: 'text', text: `Material de estudio ya preparado sobre este tema (úsalo como guía del temario):\n${JSON.stringify(base.datos)}` });
  const opciones = { materia: base.materia, numPreguntas, dificultad, tiposPregunta, juegos, online: true };
  const mat = await generarYGuardar({
    perfil, tipo: 'examen', bloques, opciones,
    extra: { fuentes: base.fuentes || [], fuentesGuardadas: base.fuentesGuardadas || [], online: true, origen: base.id },
  });
  return mat;
});

// ---------- Descargar varios y enviar por correo ----------
function nombreArchivo(mat, formato, color) {
  const base = (mat.datos.titulo || 'material').replace(/[\\/:*?"<>|]/g, '').slice(0, 60);
  if (mat.tipo === 'video' && !formato) return `${base} - vídeo.mp4`;
  return `${base} - ${mat.tipo === 'video' ? 'guion del vídeo' : mat.tipo}${color ? '' : ' (BN)'}.${formato === 'docx' ? 'docx' : 'pdf'}`;
}
async function crearArchivos({ materialIds, formato, color, conSoluciones }, dir) {
  const mats = (materialIds || []).map((id) => store.getMaterial(id)).filter(Boolean);
  if (!mats.length) throw new Error('Elige al menos un material.');
  fs.mkdirSync(dir, { recursive: true });
  const usados = new Set(); const out = [];
  for (const mat of mats) {
    const perfil = store.listPerfiles().find((p) => p.id === mat.perfilId);
    let nombre = nombreArchivo(mat, formato, color);
    for (let i = 2; usados.has(nombre.toLowerCase()); i++) nombre = nombre.replace(/( \(\d+\))?(\.\w+)$/, ` (${i})$2`);
    usados.add(nombre.toLowerCase());
    const ruta = path.join(dir, nombre);
    // Los vídeos se descargan y se envían como MP4 (y su guion en el formato elegido).
    if (mat.tipo === 'video' && mat.datos.video && fs.existsSync(mat.datos.video.ruta)) {
      let mp4 = nombreArchivo(mat);
      for (let i = 2; usados.has(mp4.toLowerCase()); i++) mp4 = mp4.replace(/( \(\d+\))?(\.\w+)$/, ` (${i})$2`);
      usados.add(mp4.toLowerCase());
      fs.copyFileSync(mat.datos.video.ruta, path.join(dir, mp4));
      out.push({ ruta: path.join(dir, mp4), nombre: mp4 });
    }
    const op = { color, conSoluciones, alumno: perfil && perfil.nombre };
    if (formato === 'docx') await exportarDOCX(conImagenes(mat), op, ruta); else await exportarPDF(BrowserWindow, conImagenes(mat), op, ruta);
    out.push({ ruta, nombre });
  }
  return out;
}

ipcMain.handle('archivos:descargar', async (_e, pedido) => {
  exigeCompleto();
  const r = await dialog.showOpenDialog(ventana, {
    title: 'Carpeta donde guardar los documentos', defaultPath: app.getPath('downloads'), properties: ['openDirectory', 'createDirectory'],
  });
  if (r.canceled || !r.filePaths[0]) return null;
  const archivos = await crearArchivos(pedido, r.filePaths[0]);
  shell.showItemInFolder(archivos[0].ruta);
  return archivos.map((a) => a.ruta);
});

function cifrar(t) {
  const { safeStorage } = require('electron');
  if (!t) return '';
  return safeStorage.isEncryptionAvailable() ? 'ss:' + safeStorage.encryptString(t).toString('base64') : 'b64:' + Buffer.from(t).toString('base64');
}
function descifrar(t) {
  const { safeStorage } = require('electron');
  if (!t) return '';
  try {
    if (t.startsWith('ss:')) return safeStorage.decryptString(Buffer.from(t.slice(3), 'base64'));
    if (t.startsWith('b64:')) return Buffer.from(t.slice(4), 'base64').toString();
  } catch (_) {}
  return '';
}
function correoPublico() {
  const c = store.getCorreo();
  return { modo: c.modo, nombre: c.nombre, email: c.email, smtp: c.smtp, hayClave: !!c.claveCifrada, contactos: c.contactos, ultimaVia: c.ultimaVia || null, webSugerido: Correo.webPara(c.email) };
}
ipcMain.handle('correo:get', async () => { exigeCompleto(); return { ...correoPublico(), gestor: await Correo.detectarGestor().catch(() => ({ nombre: '?', mapi: false })) }; });
ipcMain.handle('correo:servidor', (_e, email) => Correo.servidorPara(email));
ipcMain.handle('correo:guardar', (_e, c) => {
  exigePadres();
  const cambios = { modo: ['auto', 'programa', 'directo'].includes(c.modo) ? c.modo : 'auto', nombre: String(c.nombre || '').slice(0, 80), email: String(c.email || '').trim() };
  if (cambios.email) Correo.separarCorreos(cambios.email);
  if (c.smtp && c.smtp.host) cambios.smtp = { host: String(c.smtp.host).trim(), port: Number(c.smtp.port) || 465, secure: Number(c.smtp.port) === 465, usuario: String(c.smtp.usuario || '').trim() };
  else cambios.smtp = null;
  if (c.clave) cambios.claveCifrada = cifrar(String(c.clave));
  if (c.borrarClave) cambios.claveCifrada = '';
  if (Array.isArray(c.contactos)) cambios.contactos = c.contactos;
  store.setCorreo(cambios);
  return correoPublico();
});

ipcMain.handle('correo:enviar', async (_e, pedido) => {
  exigeCompleto();
  const para = Correo.separarCorreos(pedido.para);
  if (!para.length) throw new Error('Escribe al menos un destinatario.');
  const c = store.getCorreo();
  let modo = c.modo;
  if (modo === 'auto') modo = (await Correo.detectarGestor()).recomendado === 'programa' || !c.claveCifrada ? 'programa' : 'directo';
  // Lo que se elige en la ventana de enviar manda sobre lo configurado (y se recuerda).
  const via = ['programa', 'directo', 'gmail', 'outlook', 'yahoo'].includes(pedido.via) ? pedido.via : null;
  if (via) { modo = via; store.setCorreo({ ultimaVia: via }); }
  if (modo === 'directo' && !c.claveCifrada) throw new Error('El envío directo no está configurado. Los padres lo pueden configurar en ⚙ Ajustes → Correo, o elige otra forma de enviar.');
  const asunto = String(pedido.asunto || 'Material de estudio').slice(0, 200);
  const cuerpo = `${String(pedido.mensaje || '').trim()}\n\n—\nEnviado con ${require('./renderer/render').SELLO}`.trim();
  if (Correo.WEB[modo]) {
    // Gmail, Outlook.com o Yahoo en el navegador: mensaje escrito + carpeta con los documentos.
    const dir = path.join(app.getPath('downloads'), 'EstudIA para enviar', new Date().toISOString().slice(0, 16).replace(/[T:]/g, '-'));
    const adjuntos = await crearArchivos(pedido, dir);
    store.addContactos(para);
    await shell.openExternal(Correo.urlCorreoWeb(modo, { para, asunto, cuerpo, cuenta: c.email }));
    shell.showItemInFolder(adjuntos[0].ruta);
    return { ok: true, modo: 'web', servicio: Correo.WEB[modo].nombre, carpeta: dir, adjuntos: adjuntos.map((a) => a.nombre) };
  }
  const dir = fs.mkdtempSync(path.join(app.getPath('temp'), 'estudia-correo-'));
  const adjuntos = await crearArchivos(pedido, dir);
  store.addContactos(para);
  if (modo === 'directo') {
    await Correo.enviarDirecto({ cuenta: c, clave: descifrar(c.claveCifrada), para, asunto, cuerpo, adjuntos });
    fs.rmSync(dir, { recursive: true, force: true });
    return { ok: true, modo, enviados: adjuntos.length };
  }
  try {
    const r = await Correo.enviarConPrograma({ para, asunto, cuerpo, adjuntos });
    // El programa de correo puede seguir leyendo los adjuntos un rato: se borran luego.
    setTimeout(() => fs.rmSync(dir, { recursive: true, force: true }), 30 * 60 * 1000);
    return { ...r, modo };
  } catch (e) {
    // Plan B: mensaje nuevo (sin adjuntos) y carpeta con los archivos para arrastrarlos.
    await shell.openExternal(Correo.mailto({ para, asunto, cuerpo }));
    shell.showItemInFolder(adjuntos[0].ruta);
    return { ok: true, modo: 'manual', carpeta: dir, aviso: e.message };
  }
});

// Para imprimir solo una parte del banco de un test.
function soloPreguntas(mat, indices) {
  if (!Array.isArray(indices) || !indices.length) return mat;
  return { ...mat, datos: { ...mat.datos, preguntas: indices.map((i) => mat.datos.preguntas[i]).filter(Boolean) } };
}

// Imprimir directamente: se abre la ventana de impresión de Windows.
ipcMain.handle('imprimir', async (_e, { materialId, color, conSoluciones, dosColumnas, indices }) => {
  exigeCompleto(); // el modo muestra no deja sacar documentos
  const mat = store.getMaterial(materialId);
  if (!mat) throw new Error('No encuentro ese material.');
  const perfil = store.listPerfiles().find((p) => p.id === mat.perfilId);
  return imprimir(BrowserWindow, soloPreguntas(conImagenes(mat), indices), { color, conSoluciones, dosColumnas, alumno: perfil && perfil.nombre });
});

ipcMain.handle('exportar', async (_e, { materialId, formato, color, conSoluciones, dosColumnas, indices }) => {
  exigeCompleto(); // el modo muestra no deja sacar documentos
  const mat = store.getMaterial(materialId);
  if (!mat) throw new Error('No encuentro ese material.');
  const perfil = store.listPerfiles().find((p) => p.id === mat.perfilId);
  const ext = formato === 'docx' ? 'docx' : 'pdf';
  const base = `${(mat.datos.titulo || 'material').replace(/[\\/:*?"<>|]/g, '').slice(0, 60)} - ${mat.tipo === 'video' ? 'guion del vídeo' : mat.tipo}${color ? '' : ' (BN)'}.${ext}`;
  const r = await dialog.showSaveDialog(ventana, {
    title: 'Guardar para imprimir (A4)', defaultPath: path.join(app.getPath('documents'), base),
    filters: [ext === 'pdf' ? { name: 'PDF', extensions: ['pdf'] } : { name: 'Word', extensions: ['docx'] }],
  });
  if (r.canceled || !r.filePath) return null;
  const op = { color, conSoluciones, dosColumnas, alumno: perfil && perfil.nombre, modoMuestra: estado.muestra };
  const doc = soloPreguntas(conImagenes(mat), indices);
  if (ext === 'pdf') await exportarPDF(BrowserWindow, doc, op, r.filePath);
  else await exportarDOCX(doc, op, r.filePath);
  shell.showItemInFolder(r.filePath);
  return r.filePath;
});

// ---------- Arranque ----------
app.whenReady().then(() => {
  store = new Store(app.getPath('userData'));
  leer.configurar({
    cache: path.join(app.getPath('userData'), 'cache'),
    // Píxeles de una foto (para ver qué partes están en color o resaltadas).
    decodificarImagen: (buf) => {
      const { nativeImage } = require('electron');
      const img = nativeImage.createFromBuffer(buf);
      if (img.isEmpty()) return null;
      const { width, height } = img.getSize();
      return { ancho: width, alto: height, datos: img.toBitmap(), orden: 'bgra' };
    },
    // Recorta una zona de la foto y la amplía (la letra pequeña se lee mejor).
    recortarImagen: (buf, z, escala = 1) => {
      let img = nativeImage.createFromBuffer(buf).crop({ x: z.x, y: z.y, width: z.w, height: z.h });
      if (escala > 1.05) img = img.resize({ width: Math.round(z.w * escala), quality: 'best' });
      return img.toPNG();
    },
    // Píxeles RGBA (fotos dentro de un PDF) → PNG.
    codificarImagen: ({ ancho, alto, datos }) => {
      const b = Buffer.alloc(datos.length);
      for (let i = 0; i < datos.length; i += 4) { b[i] = datos[i + 2]; b[i + 1] = datos[i + 1]; b[i + 2] = datos[i]; b[i + 3] = datos[i + 3]; }
      return nativeImage.createFromBitmap(b, { width: ancho, height: alto }).toPNG();
    },
  });
  // Micrófono permitido solo para la propia app (ejercicios de pronunciación).
  session.defaultSession.setPermissionRequestHandler((wc, permiso, cb) => {
    cb(permiso === 'media' && ventana && wc.id === ventana.webContents.id);
  });
  Menu.setApplicationMenu(null);
  // Comprobación del lector sin IA en la app ya instalada (solo para pruebas).
  if (process.env.ESTUDIA_AUTOTEST_OCR) {
    const ruta = process.env.ESTUDIA_AUTOTEST_OCR;
    const lista = (ds) => ds.map((d) => `${d.motivos.join('+')}: ${d.texto.slice(0, 70)}`).join(' || ');
    // Con una página .html se prueba lo que se detecta en las páginas del Aula Virtual.
    const prueba = /\.html?$/i.test(ruta)
      ? (async () => { const w = new BrowserWindow({ show: false }); await w.loadFile(ruta); const ds = await destacadosDePagina(w.webContents); return `DESTACADOS: ${lista(ds)}`; })()
      : leer.leerFuente({ tipo: 'archivo', ruta, nombre: 'prueba' }).then((r) => `${r.texto.replace(/\s+/g, ' ').slice(0, 120)} DESTACADOS: ${lista(r.destacados)}`);
    prueba
      .then((t) => { console.log('AUTOTEST OCR OK:', t); })
      .catch((e) => { console.log('AUTOTEST OCR FALLO:', e.message); process.exitCode = 1; })
      .finally(() => app.quit());
    return;
  }
  crearVentana();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) crearVentana(); });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('will-quit', () => { leer.cerrarOCR().catch(() => {}); });
