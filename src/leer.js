// Lectura de apuntes SIN conexión ni IA: texto de PDF y Word, y reconocimiento
// de texto (OCR) en fotos y capturas. Se usa en el modo «Sin IA (gratis)».
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { tipoDeArchivo } = require('./extract');

let dirCache = path.join(os.tmpdir(), 'estudia-cache');
function configurar({ cache }) { if (cache) dirCache = cache; }

function hash(buf) { return crypto.createHash('sha1').update(buf).digest('hex'); }

function cacheGet(clave) {
  try { return fs.readFileSync(path.join(dirCache, clave + '.txt'), 'utf8'); } catch (_) { return null; }
}
function cacheSet(clave, texto) {
  try { fs.mkdirSync(dirCache, { recursive: true }); fs.writeFileSync(path.join(dirCache, clave + '.txt'), texto, 'utf8'); } catch (_) {}
}

// ---- PDF ----
async function textoPDF(buf) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const tarea = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, useSystemFonts: true, verbosity: 0 });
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
  await tarea.destroy();
  return paginas.join('\n\n');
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

async function textoImagen(buf) {
  const w = await workerOCR();
  const { data } = await w.recognize(buf);
  return (data.text || '').trim();
}

async function cerrarOCR() {
  if (workerPromesa) { const w = await workerPromesa; workerPromesa = null; await w.terminate(); }
}

// fuente: { tipo: 'archivo', ruta } | { tipo: 'captura', png } | { tipo: 'texto', texto }
async function textoDeFuente(fuente) {
  if (fuente.tipo === 'texto') return fuente.texto || '';
  let buf; let tipo;
  if (fuente.tipo === 'captura') { buf = Buffer.from(fuente.png, 'base64'); tipo = 'imagen'; } else {
    buf = fs.readFileSync(fuente.ruta); tipo = tipoDeArchivo(fuente.ruta);
  }
  const clave = hash(buf);
  const enCache = cacheGet(clave);
  if (enCache !== null) return enCache;
  let texto = '';
  if (tipo === 'pdf') {
    texto = await textoPDF(buf);
    if (texto.replace(/\s/g, '').length < 40) {
      throw new Error(`"${fuente.nombre}" es un PDF escaneado (solo imágenes). Sin IA no puedo leerlo: sácale fotos a las páginas o usa el modo Con IA.`);
    }
  } else if (tipo === 'docx') {
    const mammoth = require('mammoth');
    texto = (await mammoth.extractRawText({ buffer: buf })).value;
  } else if (tipo === 'txt') {
    texto = buf.toString('utf8');
  } else if (tipo === 'imagen') {
    texto = await textoImagen(buf);
  } else if (tipo === 'doc') {
    throw new Error(`"${fuente.nombre}" es un Word antiguo (.doc). Guárdalo como .docx o PDF.`);
  }
  cacheSet(clave, texto);
  return texto;
}

module.exports = { textoDeFuente, textoPDF, textoImagen, cerrarOCR, configurar };
