// Lectura de apuntes SIN conexión ni IA: texto de PDF y Word, y reconocimiento
// de texto (OCR) en fotos y capturas. Se usa en el modo «Sin IA (gratis)».
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { tipoDeArchivo } = require('./extract');
const D = require('./destacados');

let dirCache = path.join(os.tmpdir(), 'estudia-cache');
// decodificar(buf) → { ancho, alto, datos, orden } : lo pone main.js con las
// herramientas de imagen de Electron, para ver los colores de las fotos.
let decodificar = null;
function configurar({ cache, decodificarImagen }) { if (cache) dirCache = cache; if (decodificarImagen) decodificar = decodificarImagen; }

function hash(buf) { return crypto.createHash('sha1').update(buf).digest('hex'); }

const VERSION_CACHE = 'v2';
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

let workerPromesa = null;
function workerOCR() {
  if (!workerPromesa) {
    const { createWorker } = require('tesseract.js');
    const langPath = carpetaIdiomas();
    workerPromesa = createWorker(['spa', 'eng'], 1, { langPath, cachePath: langPath, gzip: true, logger: () => {} });
  }
  return workerPromesa;
}

async function textoImagen(buf) { return (await leerImagen(buf)).texto; }

// OCR con la posición de cada palabra, para mirar de qué color es (texto en
// color, fondos resaltados o recuadros de color).
async function leerImagen(buf) {
  const w = await workerOCR();
  const { data } = await w.recognize(buf, {}, { text: true, blocks: !!decodificar });
  const texto = (data.text || '').trim();
  let destacados = [];
  if (decodificar && data.blocks) {
    try {
      const bm = decodificar(buf);
      const lineas = data.blocks.flatMap((b) => (b.paragraphs || []).flatMap((p) => p.lines || []))
        .map((ln) => ({ palabras: (ln.words || []).filter((x) => x.confidence > 40).map((x) => ({ text: x.text, bbox: x.bbox })) }));
      if (bm && bm.ancho) destacados = D.destacadosImagen(bm, lineas);
    } catch (_) { /* sin colores */ }
  }
  return { texto, destacados };
}

async function cerrarOCR() {
  if (workerPromesa) { const w = await workerPromesa; workerPromesa = null; await w.terminate(); }
}

// fuente: { tipo: 'archivo', ruta } | { tipo: 'captura', png } | { tipo: 'texto', texto }
async function textoDeFuente(fuente) { return (await leerFuente(fuente)).texto; }

// Lee una fuente y localiza lo más importante: { texto, destacados }.
// Con ocr:false las fotos no se leen (la IA ya las ve) y solo se usan los
// destacados que vinieran con ellas (p. ej. de la página del Aula Virtual).
async function leerFuente(fuente, { ocr = true } = {}) {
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
  const clave = hash(buf);
  let r = cacheGet(clave);
  if (!r) { r = await leerBuffer(buf, tipo, fuente); cacheSet(clave, r); }
  return { texto: r.texto, destacados: D.unir(deFuente, r.destacados, D.destacadosDeTexto(r.texto)) };
}

async function leerBuffer(buf, tipo, fuente) {
  let texto = ''; let destacados = [];
  if (tipo === 'pdf') {
    ({ texto, destacados } = await leerPDF(buf));
    if (texto.replace(/\s/g, '').length < 40) {
      throw new Error(`"${fuente.nombre}" es un PDF escaneado (solo imágenes). Sin IA no puedo leerlo: sácale fotos a las páginas o usa el modo Con IA.`);
    }
  } else if (tipo === 'docx') {
    const mammoth = require('mammoth');
    texto = (await mammoth.extractRawText({ buffer: buf })).value;
    try { destacados = await D.destacadosDOCX(buf); } catch (_) { /* sin destacados */ }
  } else if (tipo === 'txt') {
    texto = buf.toString('utf8');
  } else if (tipo === 'imagen') {
    ({ texto, destacados } = await leerImagen(buf));
  } else if (tipo === 'doc') {
    throw new Error(`"${fuente.nombre}" es un Word antiguo (.doc). Guárdalo como .docx o PDF.`);
  }
  return { texto, destacados };
}

module.exports = { textoDeFuente, leerFuente, textoPDF, leerPDF, textoImagen, leerImagen, cerrarOCR, configurar };
