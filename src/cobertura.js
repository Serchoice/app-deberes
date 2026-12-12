// Comprueba qué conceptos de los apuntes aparecen en un resumen. Sirve para el
// comparador «antes / después» y para detectar información perdida.
// Los conceptos salen de los apuntes: títulos de los apartados, términos que se
// definen, palabras importantes que se repiten y lo que el libro destaca.
const { analizar } = require('./local');

const STOP = new Set('de la que el en y a los se del las un por con no una su para es al lo como mas o pero sus le ha me si sin sobre este ya entre cuando todo esta ser son dos tambien fue habia era muy hasta desde estan cada tema unidad pagina actividad actividades ejercicio ejercicios the of and to in is are a an it for on with this that'.split(' '));
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const palabras = (s) => (norm(s).match(/[a-z0-9ñ]+/g) || []);
const contenido = (s) => palabras(s).filter((w) => w.length >= 3 && !STOP.has(w));

function conceptosDe(textos, destacados = []) {
  const A = analizar(textos.join('\n\n'), destacados);
  const lista = []; const vistos = new Set();
  const add = (texto, origen) => {
    const ws = contenido(texto);
    if (!ws.length || ws.length > 6) return;
    const k = ws.join(' ');
    if (vistos.has(k)) return;
    vistos.add(k); lista.push({ texto: String(texto).trim(), origen });
  };
  A.secs.forEach((s) => s.titulo && add(s.titulo.replace(/^\d+[.)]?\s*/, ''), 'apartado'));
  A.defs.forEach((d) => add(d.termino, 'definición'));
  (destacados || []).filter((d) => d.texto.split(/\s+/).length <= 6 && !(d.motivos || []).includes('ejercicio')).forEach((d) => add(d.texto, 'destacado'));
  A.terminos.filter((t) => t.sustantivo && t.veces >= 2).slice(0, 25).forEach((t) => add(t.forma, 'término'));
  return lista.slice(0, 80);
}

// ¿Aparece el concepto en el texto? Se aceptan plurales y pequeñas variaciones.
function aparece(concepto, textoNorm) {
  const ws = contenido(concepto);
  if (!ws.length) return true;
  const ok = ws.filter((w) => {
    const raiz = w.length <= 4 ? w : w.slice(0, Math.max(4, w.length - 2));
    return new RegExp(`(^|[^a-z0-9ñ])${raiz.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(textoNorm);
  }).length;
  return ok >= Math.ceil(ws.length * 0.75);
}

function cobertura(conceptos, texto) {
  const t = norm(texto);
  const faltan = conceptos.filter((c) => !aparece(c.texto, t));
  const total = conceptos.length || 1;
  return { total: conceptos.length, cubiertos: conceptos.length - faltan.length, porcentaje: Math.round(((conceptos.length - faltan.length) / total) * 100), faltan };
}

// Texto completo de un material (formato antiguo o nuevo) para medir.
function textoMaterial(d) {
  return [
    d.contenido_markdown || '', d.introduccion || '',
    ...(d.secciones || []).map((s) => `${s.titulo}\n${s.texto}\n${(s.puntos_clave || []).join('\n')}`),
    ...(d.esquema || []).map((e) => `${e.idea}\n${(e.subideas || []).join('\n')}`),
    ...(d.lo_mas_importante || []), ...(d.vocabulario || []).map((v) => `${v.termino}: ${v.definicion}`),
  ].join('\n');
}

function contarPalabras(t) { return (String(t).match(/\S+/g) || []).length; }

module.exports = { conceptosDe, cobertura, aparece, textoMaterial, contarPalabras };
