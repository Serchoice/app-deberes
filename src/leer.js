// Lectura de apuntes SIN conexión ni IA: texto de PDF y Word, y reconocimiento
// de texto (OCR) en fotos y capturas. Se usa en el modo «Sin IA (gratis)».
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { tipoDeArchivo } = require('./extract');
const D = require('./destacados');
const Pag = require('./pagina');

let dirCache = path.join(os.tmpdir(), 'estudia-cache');
// decodificar(buf) → { ancho, alto, datos, orden } : lo pone main.js con las
// herramientas de imagen de Electron, para ver los colores de las fotos.
let decodificar = null;
// recortar(buf, { x, y, w, h }, escala) → PNG: recorta y amplía (también lo pone main.js).
let recortar = null;
// codificar({ ancho, alto, datos RGBA }) → PNG, para las fotos que vienen dentro de un PDF.
let codificar = null;
function configurar({ cache, decodificarImagen, recortarImagen, codificarImagen }) {
  if (cache) dirCache = cache; if (decodificarImagen) decodificar = decodificarImagen;
  if (recortarImagen) recortar = recortarImagen; if (codificarImagen) codificar = codificarImagen;
}

function hash(buf) { return crypto.createHash('sha1').update(buf).digest('hex'); }

const VERSION_CACHE = 'v3';
function cacheGet(clave) {
  try { return JSON.parse(fs.readFileSync(path.join(dirCache, `${clave}.${VERSION_CACHE}.json`), 'utf8')); } catch (_) { return null; }
}
function cacheSet(clave, valor) {
  try { fs.mkdirSync(dirCache, { recursive: true }); fs.writeFileSync(path.join(dirCache, `${clave}.${VERSION_CACHE}.json`), JSON.stringify(valor), 'utf8'); } catch (_) {}
}

// ---- PDF ----
async function textoPDF(buf) { return (await leerPDF(buf, false)).texto; }

async function leerPDF(buf, conDestacados = true) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const tarea = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, verbosity: 0, fontExtraProperties: true });
  const doc = await tarea.promise;
  const paginas = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let linea = ''; const lineas = [];
    for (const it of tc.items) {
      linea += it.str;
      if (it.hasEOL) { lineas.push(linea); linea = ''; }
    }
    if (linea) lineas.push(linea);
    paginas.push(lineas.join('\n'));
  }
  let destacados = [];
  if (conDestacados) { try { destacados = await D.destacadosPDF(doc, pdfjs.OPS); } catch (_) { /* sin destacados */ } }
  await tarea.destroy();
  return { texto: paginas.join('\n\n'), destacados };
}

// ---- OCR (fotos y capturas) ----
// Los datos de idioma vienen con la app; se copian a una carpeta normal porque
// el OCR corre en un hilo aparte que no puede leer dentro del paquete .asar.
function carpetaIdiomas() {
  const dest = path.join(dirCache, 'tessdata');
  fs.mkdirSync(dest, { recursive: true });
  for (const l of ['spa', 'eng']) {
    const f = path.join(dest, `${l}.traineddata.gz`);
    if (!fs.existsSync(f)) {
      const origen = path.join(path.dirname(require.resolve(`@tesseract.js-data/${l}/package.json`)), '4.0.0_best_int', `${l}.traineddata.gz`);
      fs.writeFileSync(f, fs.readFileSync(origen));
    }
  }
  return dest;
}

// Un lector por idioma: 'eng' para Inglés (lee mucho mejor el inglés) y 'spa+eng' para lo demás.
const workers = new Map();
function workerOCR(idioma = 'spa+eng') {
  if (!workers.has(idioma)) {
    const { createWorker } = require('tesseract.js');
    const langPath = carpetaIdiomas();
    workers.set(idioma, createWorker(idioma.split('+'), 1, { langPath, cachePath: langPath, gzip: true, logger: () => {} }));
  }
  return workers.get(idioma);
}
function idiomaDe(materia) { return /ingl|english/i.test(materia || '') ? 'eng' : 'spa+eng'; }

async function textoImagen(buf) { return sinMarcas((await leerImagen(buf)).texto); }

// Lo que no es del libro: botones del visor y avisos legales de la plataforma.
const RUIDO = /\b(minimizar|cerrar|maximizar|pantalla completa|derechos de autor|confidencial|propiedad intelectual|todos los derechos reservados|copyright|aula virtual)\b|©/i;
// Palabras leídas con poca seguridad: se marcan para no usarlas como «frase modelo».
const DUDA = 65; const DUDOSA = '\u2061';
const sinMarcas = (t) => String(t || '').split(DUDOSA).join('');
const LETRAS = /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/g;

// Se quedan solo las líneas que el OCR ha leído con seguridad. Las demás son
// casi siempre dibujos, fotos o letras decorativas leídas como texto.
function lineaFiable(ln) {
  const ws = (ln.words || []).filter((w) => (w.text || '').trim());
  if (!ws.length) return null;
  const reales = ws.filter((w) => (w.text.match(LETRAS) || []).length >= 2);
  const buenas = reales.filter((w) => w.confidence >= 70);
  const media = ws.reduce((a, w) => a + w.confidence, 0) / ws.length;
  const texto = ws.filter((w) => w.confidence >= 45).map((w) => (w.confidence < DUDA ? DUDOSA : '') + w.text).join(' ').trim();
  if (RUIDO.test(texto)) return null;
  const letras = (texto.match(LETRAS) || []).length;
  if (letras < 3 || letras / Math.max(1, texto.replace(/\s/g, '').length) < 0.6) return null;
  if (buenas.length === 1 && ws.length === 1 && ws[0].confidence >= 85 && letras >= 4) return texto; // título de una palabra
  if (buenas.length < 2 || buenas.length / ws.length < 0.6 || media < 62) return null;
  return texto;
}

function textoFiable(data) {
  const pars = [];
  for (const b of data.blocks || []) {
    for (const p of b.paragraphs || []) {
      const ls = (p.lines || []).map(lineaFiable).filter(Boolean);
      if (ls.length) pars.push(ls.join('\n'));
    }
  }
  return pars.join('\n\n');
}

// OCR de una zona: se amplía si la letra es pequeña (las capturas de pantalla).
async function ocrZona(buf, bm, zona, idioma) {
  let img = buf; let mapa = bm;
  if (recortar && zona) {
    const escala = Math.max(1, Math.min(3, 1800 / zona.w));
    img = recortar(buf, zona, escala);
    mapa = decodificar ? decodificar(img) : null;
  }
  const w = await workerOCR(idioma);
  const { data } = await w.recognize(img, {}, { text: true, blocks: true });
  const texto = data.blocks ? textoFiable(data) : (data.text || '').trim();
  let destacados = [];
  if (mapa && mapa.ancho && data.blocks) {
    try {
      const lineas = data.blocks.flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []))
        .filter((ln) => lineaFiable(ln))
        .map((ln) => ({ palabras: (ln.words || []).filter((x) => x.confidence > 60).map((x) => ({ text: x.text, bbox: x.bbox })) }));
      destacados = D.destacadosImagen(mapa, lineas).filter((d) => !RUIDO.test(d.texto));
    } catch (_) { /* sin colores */ }
  }
  return { texto, destacados };
}

// Foto o captura: se quita el visor (barras, botones, márgenes) y las dobles
// páginas se leen mitad a mitad para no mezclar las columnas.
async function leerImagen(buf, { idioma = 'spa+eng' } = {}) {
  let bm = null;
  try { bm = decodificar ? decodificar(buf) : null; } catch (_) { bm = null; }
  let zonas = [null];
  if (bm && bm.ancho && recortar) {
    const libro = Pag.zonaLibro(bm);
    const todo = { x: 0, y: 0, w: bm.ancho, h: bm.alto };
    zonas = libro ? Pag.partes(libro) : (bm.ancho / bm.alto > 1.45 ? Pag.partes(todo) : [todo]);
  }
  const textos = []; let destacados = [];
  for (const z of zonas) {
    const r = await ocrZona(buf, bm, z, idioma);
    if (r.texto) textos.push(r.texto);
    destacados = destacados.concat(r.destacados);
  }
  return { texto: textos.join('\n\n'), destacados: destacados.map((d) => ({ ...d, texto: sinMarcas(d.texto) })) };
}

async function cerrarOCR() {
  const ws = [...workers.values()]; workers.clear();
  for (const p of ws) { try { await (await p).terminate(); } catch (_) {} }
}

// fuente: { tipo: 'archivo', ruta } | { tipo: 'captura', png } | { tipo: 'texto', texto }
async function textoDeFuente(fuente) { return (await leerFuente(fuente)).texto; }

// Lee una fuente y localiza lo más importante: { texto, destacados }.
// Con ocr:false las fotos no se leen (la IA ya las ve) y solo se usan los
// destacados que vinieran con ellas (p. ej. de la página del Aula Virtual).
async function leerFuente(fuente, { ocr = true, materia = '' } = {}) {
  const idioma = idiomaDe(materia);
  const deFuente = fuente.destacados || [];
  if (fuente.tipo === 'texto') {
    const texto = fuente.texto || '';
    return { texto, destacados: D.unir(deFuente, D.destacadosDeTexto(texto)) };
  }
  let buf; let tipo;
  if (fuente.tipo === 'captura') { buf = Buffer.from(fuente.png, 'base64'); tipo = 'imagen'; } else {
    buf = fs.readFileSync(fuente.ruta); tipo = tipoDeArchivo(fuente.ruta);
  }
  if (tipo === 'imagen' && !ocr) return { texto: '', destacados: D.unir(deFuente) };
  const leerCon = async (idi) => {
    const clave = `${hash(buf)}.${idi.replace('+', '-')}`;
    let x = cacheGet(clave);
    if (!x) { x = await leerBuffer(buf, tipo, fuente, idi); cacheSet(clave, x); }
    return x;
  };
  let r = await leerCon(idioma);
  // Asignatura sin elegir y fotos en inglés: se vuelven a leer con el lector de inglés, que acierta más.
  if (!materia && idioma !== 'eng' && (tipo === 'imagen' || tipo === 'pdf') && r.ocr && require('./ingles').esIngles(sinMarcas(r.texto))) r = await leerCon('eng');
  // texto: limpio; marcado: con las palabras dudosas señaladas (para la ficha de inglés).
  const texto = sinMarcas(r.texto);
  return { texto, marcado: r.texto, destacados: D.unir(deFuente.filter((d) => !RUIDO.test(d.texto)), r.destacados, D.destacadosDeTexto(texto)) };
}

async function leerBuffer(buf, tipo, fuente, idioma) {
  let texto = ''; let destacados = [];
  if (tipo === 'pdf') {
    ({ texto, destacados } = await leerPDF(buf));
    if (texto.replace(/\s/g, '').length < 40) {
      // PDF escaneado o hecho con capturas: se leen sus imágenes con OCR.
      const fotos = codificar ? await imagenesPDF(buf) : [];
      if (!fotos.length) throw new Error(`"${fuente.nombre}" es un PDF escaneado (solo imágenes) y no he podido sacar sus fotos. Sácale fotos a las páginas o usa el modo Con IA.`);
      const textos = [];
      for (const f of fotos) { const r = await leerImagen(f, { idioma }); textos.push(r.texto); destacados = destacados.concat(r.destacados); }
      texto = textos.filter(Boolean).join('\n\n');
      return { texto, destacados, ocr: true };
    }
  } else if (tipo === 'docx') {
    const mammoth = require('mammoth');
    texto = (await mammoth.extractRawText({ buffer: buf })).value;
    try { destacados = await D.destacadosDOCX(buf); } catch (_) { /* sin destacados */ }
  } else if (tipo === 'txt') {
    texto = buf.toString('utf8');
  } else if (tipo === 'imagen') {
    ({ texto, destacados } = await leerImagen(buf, { idioma }));
    return { texto, destacados, ocr: true };
  } else if (tipo === 'doc') {
    throw new Error(`"${fuente.nombre}" es un Word antiguo (.doc). Guárdalo como .docx o PDF.`);
  }
  return { texto, destacados };
}

// Imagen más grande de cada página de un PDF (para PDFs escaneados o hechos con capturas).
async function imagenesPDF(buf, maxPaginas = 40) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const tarea = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, verbosity: 0 });
  const doc = await tarea.promise; const fotos = [];
  try {
    for (let i = 1; i <= Math.min(doc.numPages, maxPaginas); i++) {
      const page = await doc.getPage(i);
      const ops = await page.getOperatorList();
      let mejor = null;
      for (let k = 0; k < ops.fnArray.length; k++) {
        if (ops.fnArray[k] !== pdfjs.OPS.paintImageXObject) continue;
        const nombre = ops.argsArray[k][0];
        const img = await new Promise((res) => { try { (nombre.startsWith('g_') ? page.commonObjs : page.objs).get(nombre, res); } catch (_) { res(null); } });
        if (img && img.width * img.height > (mejor ? mejor.width * mejor.height : 0)) mejor = img;
      }
      const png = mejor ? aPNG(mejor) : null;
      if (png) fotos.push(png);
    }
  } finally { await tarea.destroy(); }
  return fotos;
}
function aPNG(img) {
  const n = img.width * img.height; const rgba = Buffer.alloc(n * 4);
  let src = img.data;
  if (!src && img.bitmap) return null; // ImageBitmap: no accesible fuera del navegador
  if (src.length === n * 4) Buffer.from(src.buffer, src.byteOffset, src.length).copy(rgba);
  else if (src.length === n * 3) { for (let i = 0; i < n; i++) { rgba[i * 4] = src[i * 3]; rgba[i * 4 + 1] = src[i * 3 + 1]; rgba[i * 4 + 2] = src[i * 3 + 2]; rgba[i * 4 + 3] = 255; } } else return null;
  return codificar({ ancho: img.width, alto: img.height, datos: rgba });
}

module.exports = { textoDeFuente, leerFuente, textoPDF, leerPDF, textoImagen, leerImagen, cerrarOCR, configurar, idiomaDe, lineaFiable, RUIDO, DUDOSA, sinMarcas };
