// Convierte los archivos que adjunta el alumno en bloques de contenido para Claude.
// PDF e imágenes se envían tal cual (Claude lee texto, tablas y dibujos);
// los Word se convierten a texto con mammoth.
const fs = require('fs');
const path = require('path');

const MAX_BYTES = 30 * 1024 * 1024; // límite de la API por petición ~32 MB

const IMG_TYPES = {
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png',
  '.gif': 'image/gif', '.webp': 'image/webp',
};

function tipoDeArchivo(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.pdf') return 'pdf';
  if (ext === '.docx') return 'docx';
  if (ext === '.doc') return 'doc';
  if (ext === '.txt' || ext === '.md') return 'txt';
  if (IMG_TYPES[ext]) return 'imagen';
  return null;
}

// fuente = { tipo: 'archivo', ruta } | { tipo: 'captura', nombre, png (base64) } | { tipo: 'texto', nombre, texto }
async function fuenteABloques(fuente) {
  if (fuente.tipo === 'captura') {
    return [
      { type: 'text', text: `Página importada: ${fuente.nombre}` },
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data: fuente.png } },
    ];
  }
  if (fuente.tipo === 'texto') {
    return [{ type: 'text', text: `Contenido de "${fuente.nombre}":\n\n${fuente.texto}` }];
  }

  const ruta = fuente.ruta;
  const nombre = path.basename(ruta);
  const tipo = tipoDeArchivo(ruta);
  const size = fs.statSync(ruta).size;
  if (size > MAX_BYTES) throw new Error(`"${nombre}" es demasiado grande (máximo 30 MB). Divídelo en partes.`);

  switch (tipo) {
    case 'pdf':
      return [{
        type: 'document',
        title: nombre,
        source: { type: 'base64', media_type: 'application/pdf', data: fs.readFileSync(ruta).toString('base64') },
      }];
    case 'imagen':
      return [
        { type: 'text', text: `Imagen: ${nombre}` },
        { type: 'image', source: { type: 'base64', media_type: IMG_TYPES[path.extname(ruta).toLowerCase()], data: fs.readFileSync(ruta).toString('base64') } },
      ];
    case 'docx': return docxABloques(ruta, nombre);
    case 'txt':
      return [{ type: 'text', text: `Contenido de "${nombre}":\n\n${fs.readFileSync(ruta, 'utf8')}` }];
    case 'doc':
      throw new Error(`"${nombre}" es un Word antiguo (.doc). Ábrelo en Word y guárdalo como .docx o PDF.`);
    default:
      throw new Error(`No sé leer "${nombre}". Usa PDF, Word (.docx), JPG o PNG.`);
  }
}

// Word: se conserva la estructura (títulos, negritas, listas y TABLAS) pasándolo
// a HTML, y las imágenes del documento se envían aparte para que la IA las vea.
const IMG_MIME = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
async function docxABloques(ruta, nombre, maxImagenes = 20) {
  const mammoth = require('mammoth');
  const imagenes = [];
  const { value } = await mammoth.convertToHtml({ path: ruta }, {
    convertImage: mammoth.images.imgElement(async (img) => {
      const datos = await img.read('base64');
      // Se ignoran iconos y adornos muy pequeños.
      if (IMG_MIME.includes(img.contentType) && datos.length > 6000 && imagenes.length < maxImagenes) {
        imagenes.push({ tipo: img.contentType, datos });
        return { src: '', alt: `[Imagen ${imagenes.length}]` };
      }
      return { src: '', alt: '' };
    }),
  });
  const html = value.replace(/<img [^>]*alt="([^"]*)"[^>]*\/?>/g, (_m, alt) => (alt ? ` ${alt} ` : ''));
  return [
    { type: 'text', text: `Contenido del documento Word "${nombre}" en HTML (se conservan títulos, negritas, listas y tablas; las imágenes van a continuación con su número):\n\n${html}` },
    ...imagenes.flatMap((im, i) => [
      { type: 'text', text: `[Imagen ${i + 1}] del documento "${nombre}":` },
      { type: 'image', source: { type: 'base64', media_type: im.tipo, data: im.datos } },
    ]),
  ];
}

module.exports = { fuenteABloques, tipoDeArchivo, docxABloques };
