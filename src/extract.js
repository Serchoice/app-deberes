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
    case 'docx': {
      const mammoth = require('mammoth');
      const { value } = await mammoth.extractRawText({ path: ruta });
      return [{ type: 'text', text: `Contenido del documento Word "${nombre}":\n\n${value}` }];
    }
    case 'txt':
      return [{ type: 'text', text: `Contenido de "${nombre}":\n\n${fs.readFileSync(ruta, 'utf8')}` }];
    case 'doc':
      throw new Error(`"${nombre}" es un Word antiguo (.doc). Ábrelo en Word y guárdalo como .docx o PDF.`);
    default:
      throw new Error(`No sé leer "${nombre}". Usa PDF, Word (.docx), JPG o PNG.`);
  }
}

module.exports = { fuenteABloques, tipoDeArchivo };
