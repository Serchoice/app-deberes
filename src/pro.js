// Modo «Con mi Claude Pro»: sin API. La app prepara las instrucciones (las mismas que
// usa con la API), la familia las pega en su Claude (app de escritorio o claude.ai) con
// los apuntes adjuntos, pulsa Enviar, copia la respuesta y la pega en EstudIA.
// Nada se automatiza: es la persona quien usa Claude, como pide Anthropic en las
// condiciones de las cuentas Pro.
const AI = require('./ai');
const VG = require('./video-guion');
const T = require('./test-online');

const esDoc = (tipo) => tipo === 'resumen' || tipo === 'esquema';
const NOMBRE = { resumen: 'un resumen', esquema: 'un esquema', ejercicios: 'una hoja de ejercicios', examen: 'un examen', test: 'un banco de preguntas tipo test', video: 'el guion de un vídeo', mates: 'que me expliques un problema de matemáticas' };

const FORMATO_DOC = (tipo) => [
  'FORMATO DE LA RESPUESTA (muy importante: la app EstudIA lee tu respuesta automáticamente):',
  'Responde SOLO con el documento en Markdown, sin frases antes ni después (nada de «Aquí tienes…» ni «¿Quieres que…?»), con estas partes y en este orden:',
  '# <título del tema>',
  'Materia: <asignatura>',
  '## ⭐ Lo más importante',
  '- <4 a 8 frases cortas con lo esencial>',
  `<el ${tipo} completo, con "## " para cada apartado y "### " para los subapartados>`,
  '## 📖 Vocabulario',
  '- **<término>**: <explicación sencilla>',
  '## 💡 Consejo',
  '<un consejo breve para estudiar este tema>',
].join('\n');

const EJEMPLO_PREGUNTAS = {
  titulo: 'Título del tema', materia: 'Asignatura', nivel: 'Curso', introduccion: '', lo_mas_importante: ['Frase con lo esencial'],
  secciones: [], esquema: [], vocabulario: [],
  preguntas: [{ tipo: 'opcion_multiple', enunciado: '¿…?', opciones: ['…', '…', '…'], respuesta_correcta: '…', respuestas_aceptadas: [], pista: '…', explicacion: '…', pares: [], palabras: [] }],
  consejo_final: '…',
};
const FORMATO_JSON = (ejemplo, extra = '') => [
  'FORMATO DE LA RESPUESTA (muy importante: la app EstudIA lee tu respuesta automáticamente):',
  'Responde SOLO con UN bloque de código ```json con un objeto JSON válido y completo, sin texto antes ni después. Usa exactamente estos campos (este es un ejemplo de la forma, no del contenido):',
  '```json', JSON.stringify(ejemplo, null, 1), '```',
  'Todos los campos deben estar presentes: los que no correspondan van como "" o []. Comillas dobles rectas, sin comas sobrantes.',
  extra,
].filter(Boolean).join('\n');

const EJEMPLO_GUION = {
  titulo: 'Título del tema', materia: 'Asignatura', conceptos: ['…'], lo_mas_importante: ['…'],
  escenas: [
    { tipo: 'portada', titulo: '…', emoji: '🌱', locucion: '…', encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' },
    { tipo: 'lista', titulo: '…', emoji: '💧', locucion: '', encabezados: [], elementos: [{ texto: '…', emoji: '☀️', lado: '', locucion: '…' }], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' },
  ],
};

const EJEMPLO_MATES = {
  titulo: 'De qué trata', materia: 'Matemáticas', nivel: 'Curso', contenido_markdown: '## 1. Entender el problema\n\n…', lo_mas_importante: ['…'], vocabulario: [{ termino: '…', definicion: '…' }],
  preguntas: [{ tipo: 'respuesta_corta', enunciado: '…', opciones: [], respuesta_correcta: '12', respuestas_aceptadas: ['12 €'], pista: '…', explicacion: '…', pares: [], palabras: [] }],
  consejo_final: '…',
};

// Texto completo que se copia al portapapeles para pegarlo en Claude.
function construirPrompt({ tipo, perfil, opciones = {}, archivos = [], textos = [] }) {
  let instrucciones; let pedido; let formato;
  if (tipo === 'video') {
    instrucciones = VG.systemPromptGuion(perfil, opciones);
    pedido = VG.peticionGuion(opciones);
    formato = FORMATO_JSON(EJEMPLO_GUION, 'Escribe el guion ENTERO en una sola respuesta, con todas las escenas, sin parar a medias ni resumir.');
  } else if (tipo === 'mates') {
    instrucciones = AI.systemPromptMates(perfil);
    pedido = AI.peticionMates(opciones);
    formato = FORMATO_JSON(EJEMPLO_MATES, 'En "contenido_markdown" escribe los saltos de línea como \\n.');
  } else if (tipo === 'test') {
    instrucciones = AI.systemPromptTest(perfil);
    pedido = AI.peticionTest(opciones);
    formato = FORMATO_JSON(T.EJEMPLO, 'Escribe el banco ENTERO en una sola respuesta, sin parar a medias ni resumir. Recuerda: la primera opción es siempre la correcta.');
  } else if (esDoc(tipo)) {
    instrucciones = AI.systemPromptDoc(perfil, tipo).replace(/\nFormato de la respuesta:[^\n]*$/, '').replace(/ \(campo "contenido_markdown"\)/g, '');
    pedido = AI.peticion(tipo, perfil, opciones).replace(/ en Markdown en "contenido_markdown"\./, ' en Markdown.');
    formato = FORMATO_DOC(tipo);
  } else {
    instrucciones = AI.systemPrompt(perfil);
    pedido = AI.peticion(tipo, perfil, opciones);
    formato = FORMATO_JSON(EJEMPLO_PREGUNTAS, '"preguntas" es la lista de preguntas; deja "secciones", "esquema" y "vocabulario" vacías.');
  }
  return [
    `Hola, Claude. Preparo material de estudio con la app EstudIA y necesito ${NOMBRE[tipo] || 'material de estudio'} con mis apuntes.`,
    archivos.length ? `Los apuntes van en ${archivos.length === 1 ? 'el archivo adjunto' : `los ${archivos.length} archivos adjuntos`} (${archivos.join(', ')})${textos.length ? ' y en el texto del final' : ''}. Léelos enteros, también las imágenes, tablas y esquemas.` : 'Los apuntes van en el texto del final.',
    '', '=== CÓMO TIENES QUE TRABAJAR ===', instrucciones,
    '', '=== LO QUE TE PIDO ===', pedido,
    '', formato,
    ...(textos.length ? ['', '=== APUNTES EN TEXTO ===', ...textos] : []),
  ].join('\n');
}

// ---------- Leer la respuesta pegada ----------
function quitarEnvoltorio(t) {
  return String(t || '').replace(/\r\n?/g, '\n').replace(/^\uFEFF/, '').trim();
}

function extraerJSON(texto) {
  const t = quitarEnvoltorio(texto);
  const bloque = t.match(/```(?:json|JSON)?\s*\n([\s\S]*?)\n```/);
  let cand = bloque ? bloque[1] : t;
  const i = cand.indexOf('{'); const j = cand.lastIndexOf('}');
  if (i < 0) return null;
  if (j <= i) throw new Error('La respuesta de Claude está incompleta o cortada. En Claude escribe «Repite solo el bloque JSON completo», cópialo y vuelve a pegarlo.');
  cand = cand.slice(i, j + 1);
  for (const intento of [cand, cand.replace(/,\s*([}\]])/g, '$1'), cand.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, '$1')]) {
    try { return JSON.parse(intento); } catch (_) { /* siguiente arreglo */ }
  }
  throw new Error('La respuesta de Claude está incompleta o cortada. En Claude escribe «Repite solo el bloque JSON completo», cópialo y vuelve a pegarlo.');
}

const sinMarcas = (s) => String(s || '').replace(/^\s*(?:[-*•+]|\d+[.)])\s+/, '').replace(/\*\*|__/g, '').trim();
const esLista = (l) => /^\s*(?:[-*•+]|\d+[.)])\s+/.test(l);

function parsearDoc(texto, tipo) {
  const t = quitarEnvoltorio(texto);
  // Si Claude ha contestado con JSON (como la API), también vale.
  if (/^\s*(```(json)?\s*)?\{/.test(t)) {
    const d = extraerJSON(t);
    if (d && d.contenido_markdown) return completarDoc(d);
  }
  let md = t.replace(/^```(?:markdown|md)?\s*\n/, '').replace(/\n```\s*$/, '');
  let titulo = ''; let materia = '';
  md = md.replace(/^\s*#\s+(.+)\n?/m, (_, x) => { titulo = sinMarcas(x); return ''; });
  md = md.replace(/^\s*\**Materia\**\s*:\s*\**\s*(.+?)\**\s*$/im, (_, x) => { materia = x.trim(); return ''; });
  const partes = md.split(/^(?=##\s)/m);
  const cuerpo = []; let importante = []; const vocabulario = []; let consejo = '';
  for (const p of partes) {
    const cab = (p.match(/^##\s+(.+)/) || [])[1] || '';
    const resto = p.replace(/^##\s+.+\n?/, '');
    if (/lo m[aá]s importante/i.test(cab)) {
      importante = resto.split('\n').filter(esLista).map(sinMarcas).filter(Boolean);
    } else if (/vocabulario|glosario|palabras (clave|importantes)/i.test(cab)) {
      for (const l of resto.split('\n')) {
        const fila = l.match(/^\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*$/);
        if (fila && !/^[-:\s]+$/.test(fila[1]) && !/^t[ée]rmino$/i.test(fila[1].replace(/\*/g, ''))) { vocabulario.push({ termino: sinMarcas(fila[1]), definicion: sinMarcas(fila[2]) }); continue; }
        if (!esLista(l)) continue;
        const m = sinMarcas(l).match(/^(.+?)\s*[:—–-]\s+(.+)$/);
        if (m) vocabulario.push({ termino: m[1].trim(), definicion: m[2].trim() });
      }
    } else if (/^\W*consejo/i.test(cab)) {
      consejo = resto.trim().split(/\n\s*\n/)[0].replace(/^\s*[-*]\s+/, '').replace(/\n+/g, ' ').trim();
    } else cuerpo.push(p);
  }
  // Frases de cortesía al final («¿Quieres que…?»).
  let contenido = cuerpo.join('').trim().replace(/\n+(?:---\s*\n+)?(?:¿Quieres[^\n]*|Si quieres[^\n]*|Espero que[^\n]*)\s*$/i, '').trim();
  contenido = contenido.replace(/\n---\s*$/, '').trim();
  if (contenido.replace(/\s+/g, ' ').length < 80) throw new Error(`Esto no parece ${NOMBRE[tipo] || 'la respuesta'} de Claude. Copia la respuesta entera con su botón «Copiar» y vuelve a pegarla.`);
  if (!titulo) titulo = (contenido.match(/^##\s+(.+)/m) || [])[1] || 'Material de estudio';
  return completarDoc({ titulo, materia, nivel: '', contenido_markdown: contenido, lo_mas_importante: importante, vocabulario, preguntas: [], consejo_final: consejo });
}

function completarDoc(d) {
  return { titulo: d.titulo || 'Material de estudio', materia: d.materia || '', nivel: d.nivel || '', contenido_markdown: d.contenido_markdown || '',
    lo_mas_importante: d.lo_mas_importante || [], vocabulario: d.vocabulario || [], preguntas: (d.preguntas || []).map(completarPregunta), consejo_final: d.consejo_final || '',
    secciones: [], esquema: [], introduccion: '' };
}

function completarPregunta(p) {
  return { tipo: p.tipo || 'respuesta_corta', enunciado: p.enunciado || '', opciones: p.opciones || [], respuesta_correcta: p.respuesta_correcta == null ? '' : String(p.respuesta_correcta),
    respuestas_aceptadas: p.respuestas_aceptadas || [], pista: p.pista || '', explicacion: p.explicacion || '', pares: p.pares || [], palabras: p.palabras || [] };
}

function parsearPreguntas(texto) {
  const d = extraerJSON(texto);
  if (!d || !Array.isArray(d.preguntas)) throw new Error('En la respuesta no encuentro las preguntas. Comprueba que has copiado la respuesta entera de Claude.');
  const datos = AI.limpiar({ titulo: d.titulo || 'Ejercicios', materia: d.materia || '', nivel: d.nivel || '', introduccion: d.introduccion || '', lo_mas_importante: d.lo_mas_importante || [],
    secciones: [], esquema: [], vocabulario: d.vocabulario || [], preguntas: d.preguntas.map(completarPregunta), consejo_final: d.consejo_final || '' });
  if (!datos.preguntas.length) throw new Error('Las preguntas de la respuesta no están completas (falta la respuesta correcta). Pide a Claude que lo repita.');
  return datos;
}

function parsearGuion(texto) {
  const g = extraerJSON(texto);
  if (!g || !Array.isArray(g.escenas) || !g.escenas.length) throw new Error('En la respuesta no encuentro las escenas del vídeo. Comprueba que has copiado la respuesta entera de Claude.');
  return VG.limpiarGuion(g);
}

function parsearMates(texto) {
  const d = extraerJSON(texto);
  if (!d || !d.contenido_markdown) throw new Error('En la respuesta no encuentro la explicación del problema. Comprueba que has copiado la respuesta entera de Claude.');
  return AI.limpiar(completarDoc(d));
}

function parsearTest(texto) {
  const d = extraerJSON(texto);
  if (!d || !Array.isArray(d.preguntas)) throw new Error('En la respuesta no encuentro las preguntas. Comprueba que has copiado la respuesta entera de Claude.');
  return T.aDatos(d);
}

// Devuelve los datos del material (o el guion, si es un vídeo).
function parsearRespuesta(tipo, texto) {
  if (!String(texto || '').trim()) throw new Error('No hay nada pegado. En Claude pulsa el botón «Copiar» de la respuesta y vuelve a intentarlo.');
  if (tipo === 'video') return parsearGuion(texto);
  if (tipo === 'test') return parsearTest(texto);
  if (tipo === 'mates') return parsearMates(texto);
  if (esDoc(tipo)) return parsearDoc(texto, tipo);
  return parsearPreguntas(texto);
}

module.exports = { construirPrompt, parsearRespuesta, parsearDoc, parsearPreguntas, parsearGuion, extraerJSON };
