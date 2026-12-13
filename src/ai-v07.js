// COPIA CONGELADA de src/ai.js de la v0.7.0 (commit fa76151). Solo se usa en el
// comparador de calidad «antes / después». No cambiar.
// Generación de material de estudio con Claude (API de Anthropic).
// Se pide una salida JSON con esquema fijo, para poder mostrarla, exportarla
// a PDF/Word y convertirla en examen online.
const SDK = require('@anthropic-ai/sdk');
const Anthropic = SDK.default || SDK.Anthropic || SDK;

const MODELO = 'claude-opus-5-5';

// Precios en dólares por millón de tokens (tarifa pública de Anthropic, dic. 2026).
// Si la respuesta la da un modelo de respaldo se usa su precio.
const PRECIOS = {
  'claude-opus-5-5': { entrada: 4, salida: 20 },
  'claude-opus-5': { entrada: 5, salida: 25 },
  'claude-opus-4-8': { entrada: 5, salida: 25 },
  'claude-sonnet-5-5': { entrada: 2, salida: 10 },
  'claude-fable-5-2': { entrada: 8, salida: 40 },
};

// Coste estimado de una respuesta a partir de los tokens que informa la API.
function costeDeUso(usage, modelo) {
  if (!usage) return 0;
  const clave = Object.keys(PRECIOS).find((k) => String(modelo || '').startsWith(k)) || MODELO;
  const p = PRECIOS[clave];
  const entrada = (usage.input_tokens || 0) * p.entrada
    + (usage.cache_creation_input_tokens || 0) * p.entrada * 1.25
    + (usage.cache_read_input_tokens || 0) * p.entrada * 0.1;
  const salida = (usage.output_tokens || 0) * p.salida;
  return Math.round(((entrada + salida) / 1e6) * 10000) / 10000;
}

const TIPOS = {
  resumen: 'un RESUMEN PARA ESTUDIAR, dividido en secciones claras con las ideas clave, definiciones y ejemplos',
  esquema: 'un ESQUEMA para estudiar: ideas principales y sus subideas, jerarquizado y fácil de memorizar',
  ejercicios: 'una HOJA DE EJERCICIOS variada (entre 10 y 15 preguntas) para practicar el contenido, de menos a más dificultad',
  examen: 'un EXAMEN tipo prueba de clase (entre 8 y 12 preguntas) que evalúe los objetivos del tema',
};

const str = { type: 'string' };
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({
  type: 'object', properties, required: Object.keys(properties), additionalProperties: false,
});

const ESQUEMA = obj({
  titulo: str,
  materia: str,
  nivel: str,
  introduccion: str,
  lo_mas_importante: arr(str),
  secciones: arr(obj({ titulo: str, texto: str, puntos_clave: arr(str) })),
  esquema: arr(obj({ idea: str, subideas: arr(str) })),
  vocabulario: arr(obj({ termino: str, definicion: str })),
  preguntas: arr(obj({
    tipo: { type: 'string', enum: ['opcion_multiple', 'verdadero_falso', 'respuesta_corta', 'rellenar_hueco', 'pronunciacion', 'unir', 'completar_palabra', 'ordenar_frase', 'sopa_letras'] },
    enunciado: str,
    opciones: arr(str),
    respuesta_correcta: str,
    respuestas_aceptadas: arr(str),
    pista: str,
    explicacion: str,
    pares: arr(obj({ izquierda: str, derecha: str })),
    palabras: arr(str),
  })),
  consejo_final: str,
});

function systemPrompt(perfil) {
  return [
    'Eres un profesor experto en todas las materias de Educación Primaria, ESO y Bachillerato del sistema educativo español (LOMLOE):',
    'matemáticas, lengua castellana y literatura, inglés, ciencias de la naturaleza, ciencias sociales, geografía e historia, física y química, biología, valenciano/catalán/gallego/euskera cuando proceda, música, plástica, religión/valores, tecnología, etc.',
    'Tu trabajo es analizar a fondo el material que te da el alumno y convertirlo en material de estudio fiel a ese contenido.',
    `El alumno se llama ${perfil.nombre}, tiene ${perfil.edad} años y cursa aproximadamente ${perfil.curso}.`,
    'Adapta SIEMPRE el vocabulario, la longitud de las frases, los ejemplos y la dificultad a esa edad.',
    perfil.edad <= 9
      ? 'Es un niño pequeño: frases muy cortas, palabras sencillas, ejemplos de la vida diaria, tono cariñoso y motivador.'
      : perfil.edad <= 12
        ? 'Usa frases claras y ejemplos cercanos; introduce el vocabulario técnico explicándolo.'
        : 'Puedes usar vocabulario técnico de la materia, con rigor, pero de forma clara.',
    'Escribe en español de España. Si la materia es inglés, los enunciados y explicaciones van en español y el contenido de práctica en inglés.',
    'No inventes contenidos que no estén en el material salvo para dar ejemplos o explicaciones; si algo no se lee bien, ignóralo.',
    'LO MÁS IMPORTANTE DEL TEMA: antes de escribir, localiza lo que el propio libro o apunte destaca, porque es lo que el profesor considera esencial:',
    '- el texto en colores, resaltado con rotulador, subrayado o en negrita;',
    '- lo que va dentro de recuadros o cuadros de color, y los apartados «Recuerda», «Importante», «Fíjate», «Aprende», «Ten en cuenta» o similares;',
    '- las listas de viñetas, las definiciones y los ejemplos resueltos;',
    '- las ideas, ejemplos y tipos de ejercicio que se repiten varias veces.',
    'Si junto a los apuntes llega una lista de «Partes destacadas detectadas automáticamente», úsala como guía (es una lectura automática y puede tener algún error; los recuadros y avisos pesan más que una palabra suelta en negrita).',
    'Da prioridad a esas partes: que estén TODAS en el resumen o el esquema, que la mayoría de las preguntas sean sobre ellas, y que los ejercicios imiten los ejercicios y ejemplos que más se repiten en el material. Lo secundario puede aparecer, pero con menos peso.',
    'Rellena SIEMPRE "lo_mas_importante" (en cualquier tipo de material) con 4 a 8 frases cortas y claras con lo esencial del tema, adaptadas a la edad.',
    'Formato de la respuesta: rellena el JSON del esquema. Rellena solo los campos que correspondan al tipo pedido y deja el resto como lista vacía o texto vacío.',
    'Reglas de las preguntas:',
    '- opcion_multiple: 3 o 4 opciones en "opciones"; "respuesta_correcta" es el texto exacto de la opción correcta.',
    '- verdadero_falso: opciones ["Verdadero","Falso"]; respuesta_correcta es "Verdadero" o "Falso".',
    '- respuesta_corta y rellenar_hueco: respuesta breve (una palabra, número o frase corta); en "respuestas_aceptadas" pon variantes válidas (sin tilde, con/sin artículo, número en cifra y en letra...). En rellenar_hueco marca el hueco con "____".',
    '- pronunciacion: SOLO en inglés. "enunciado" es la frase o palabra en inglés que el alumno debe repetir en voz alta, "respuesta_correcta" esa misma frase, y "pista" su traducción al español.',
    'Juegos (solo si se piden):',
    '- unir: "enunciado" = instrucción (p. ej. "Une cada palabra con su significado"); "pares" = 4 a 6 parejas {izquierda, derecha} cortas (término ↔ definición, operación ↔ resultado, palabra en inglés ↔ traducción...).',
    '- completar_palabra: "enunciado" = definición o pista de la palabra; "respuesta_correcta" = UNA sola palabra importante del tema (sin espacios). La app oculta algunas letras.',
    '- ordenar_frase: "enunciado" = "Ordena las palabras para formar la frase"; "respuesta_correcta" = una frase clave del tema de 4 a 10 palabras. La app desordena las palabras.',
    '- sopa_letras: "enunciado" = "Busca en la sopa de letras…" con la pista de qué buscar; "palabras" = 5 a 8 palabras del tema de una sola palabra, de 3 a 10 letras. La app hace la cuadrícula. Como mucho UNA sopa de letras por hoja.',
    '- En los juegos deja "opciones" vacía; "pares" y "palabras" van vacías en las preguntas que no son juegos.',
    '- "explicacion": explica de forma sencilla POR QUÉ esa es la respuesta correcta, como se lo explicarías a un alumno que no lo ha entendido.',
    '- "pista": una ayuda que no regale la respuesta.',
  ].join('\n');
}

const DIFICULTAD = {
  facil: 'Dificultad FÁCIL: preguntas de repaso y refuerzo, directas, sobre lo más importante del tema.',
  normal: 'Dificultad NORMAL: la de un examen típico de clase para su curso.',
  dificil: 'Dificultad DIFÍCIL: preguntas de ampliación que obliguen a razonar, relacionar ideas y aplicar lo aprendido (sin salirse del temario).',
};
const TIPOS_PREGUNTA = {
  mezcla: 'mezclando tipos de pregunta adecuados a la materia y a la edad',
  test: 'usando SOLO preguntas de tipo "opcion_multiple" y "verdadero_falso"',
  escribir: 'usando SOLO preguntas de tipo "respuesta_corta" y "rellenar_hueco"',
  juegos: 'usando SOLO juegos: "unir", "completar_palabra", "ordenar_frase" y como mucho UNA "sopa_letras"',
};

function numPreguntas(n) {
  const v = Math.round(Number(n));
  return v ? Math.max(3, Math.min(30, v)) : 0;
}

const INFANTIL = [
  'MODO EXPLICACIÓN FÁCIL PARA NIÑOS:',
  '- Explica como a un niño de 8 a 10 años: frases cortas (máximo 15 palabras), palabras de todos los días.',
  '- Evita los tecnicismos. Si una palabra técnica es imprescindible, explícala justo después con palabras sencillas («…, es decir, …»).',
  '- Usa ejemplos de la vida diaria, comparaciones y alguna pregunta para pensar. Puede ocupar más líneas: es mejor largo y claro que corto y enrevesado.',
  '- Añade en "vocabulario" las palabras difíciles con su explicación sencilla.',
].join('\n');

function peticion(tipo, perfil, opciones) {
  const n = numPreguntas(opciones.numPreguntas);
  const conPreguntas = tipo === 'ejercicios' || tipo === 'examen';
  const que = conPreguntas && n
    ? (tipo === 'examen' ? `un EXAMEN de ${n} preguntas` : `una HOJA DE EJERCICIOS de ${n} preguntas, de menos a más dificultad`)
    : (TIPOS[tipo] || TIPOS.resumen);
  const partes = [`Con el material adjunto, prepara ${que}.`];
  if (opciones.online) partes.push('Es para hacerlo en el ordenador: cada pregunta debe poder corregirse sola, con una única respuesta correcta clara. No repitas literalmente las preguntas que ya traiga el material.');
  if (opciones.materia) partes.push(`Materia: ${opciones.materia}.`);
  if (opciones.infantil) partes.push(INFANTIL);
  if (opciones.indicaciones) partes.push(`Indicaciones del alumno o de sus padres: ${opciones.indicaciones}`);
  if (tipo === 'resumen') partes.push('Rellena "introduccion", "secciones", "vocabulario" y "consejo_final". Añade además 3 preguntas rápidas de repaso en "preguntas".');
  if (tipo === 'esquema') partes.push('Rellena "esquema" (y "vocabulario" si hay términos clave).');
  if (tipo === 'ejercicios' || tipo === 'examen') {
    partes.push(`Rellena "preguntas" ${TIPOS_PREGUNTA[opciones.tiposPregunta] || TIPOS_PREGUNTA.mezcla}.`);
    if (n) partes.push(`Tiene que haber EXACTAMENTE ${n} preguntas en "preguntas", ni una más ni una menos. Si el material es corto, pregunta por detalles, ejemplos y aplicaciones.`);
    partes.push(DIFICULTAD[opciones.dificultad] || DIFICULTAD.normal);
    const mezcla = !opciones.tiposPregunta || opciones.tiposPregunta === 'mezcla';
    if (mezcla && opciones.juegos && !opciones.online) partes.push('Para que sea más ameno, incluye juegos dentro de ese número de preguntas: alrededor de un tercio serán de tipo "unir", "completar_palabra" y "ordenar_frase", y como mucho UNA "sopa_letras".');
    if (mezcla && opciones.juegos && opciones.online) partes.push('Incluye algunos juegos dentro de ese número de preguntas: "unir", "completar_palabra", "ordenar_frase" y como mucho UNA "sopa_letras".');
    if (/ingl|english/i.test(opciones.materia || '') && opciones.tiposPregunta !== 'test' && opciones.tiposPregunta !== 'escribir') partes.push('Como es inglés, incluye 2 o 3 preguntas de tipo "pronunciacion" con frases del tema.');
  }
  return partes.join('\n');
}

function crearCliente(apiKey) {
  if (!apiKey) throw new Error('Falta la clave de la API de Claude. Ve a Ajustes (zona de padres) y pégala.');
  // ESTUDIA_API_URL solo se usa en las pruebas automáticas (servidor simulado).
  return new Anthropic({ apiKey, maxRetries: 3, timeout: 10 * 60 * 1000, ...(process.env.ESTUDIA_API_URL ? { baseURL: process.env.ESTUDIA_API_URL } : {}) });
}

async function llamar(client, body, conFallback) {
  const params = conFallback
    ? { ...body, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }
    : body;
  const stream = client.beta.messages.stream(params);
  return stream.finalMessage();
}

async function generarMaterial({ apiKey, perfil, tipo, bloques, opciones = {} }) {
  const client = crearCliente(apiKey);
  const body = {
    model: MODELO,
    max_tokens: 32000,
    system: systemPrompt(perfil),
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: ESQUEMA } },
    messages: [{ role: 'user', content: [...bloques, { type: 'text', text: peticion(tipo, perfil, opciones) }] }],
  };

  let msg;
  try {
    msg = await llamar(client, body, true);
  } catch (e) {
    // Si la cuenta no admite el modelo de respaldo, se repite sin él.
    if (e && e.status === 400 && /fallback/i.test(String(e.message))) msg = await llamar(client, body, false);
    else throw traducirError(e);
  }

  const coste = costeDeUso(msg.usage, msg.model);
  const fallo = (texto) => Object.assign(new Error(texto), { coste });
  if (msg.stop_reason === 'refusal') throw fallo('La IA no ha podido procesar este material. Prueba con otras páginas.');
  if (msg.stop_reason === 'max_tokens') throw fallo('El material es demasiado largo para hacerlo de una vez. Prueba con menos páginas.');
  const texto = msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  let datos;
  try { datos = JSON.parse(texto); } catch (_) { throw fallo('La respuesta de la IA llegó incompleta. Vuelve a intentarlo.'); }
  return { datos: limpiar(datos), coste, tokens: { entrada: msg.usage.input_tokens, salida: msg.usage.output_tokens } };
}

function limpiar(d) {
  d.lo_mas_importante = (d.lo_mas_importante || []).filter((x) => x && String(x).trim());
  d.secciones = d.secciones || [];
  d.esquema = d.esquema || [];
  d.vocabulario = d.vocabulario || [];
  const JUEGOS = ['unir', 'sopa_letras'];
  d.preguntas = (d.preguntas || []).filter((p) => p.enunciado && (p.respuesta_correcta || p.tipo === 'pronunciacion' || JUEGOS.includes(p.tipo)));
  for (const p of d.preguntas) {
    if (p.tipo === 'verdadero_falso' && (!p.opciones || p.opciones.length < 2)) p.opciones = ['Verdadero', 'Falso'];
    if (p.tipo === 'opcion_multiple' && p.opciones && !p.opciones.includes(p.respuesta_correcta)) {
      const i = p.opciones.findIndex((o) => normaliza(o) === normaliza(p.respuesta_correcta));
      if (i >= 0) p.respuesta_correcta = p.opciones[i]; else p.opciones.push(p.respuesta_correcta);
    }
  }
  return d;
}

function normaliza(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[¿?¡!.,;:"'()]/g, '').replace(/\s+/g, ' ').trim();
}

function traducirError(e) {
  const s = e && e.status;
  if (s === 401) return new Error('La clave de la API no es válida. Revísala en Ajustes.');
  if (s === 429) return new Error('Demasiadas peticiones seguidas. Espera un minuto y repite.');
  if (s === 413) return new Error('Los archivos son demasiado grandes. Usa menos páginas.');
  if (e && e.name === 'APIConnectionError') return new Error('No hay conexión a Internet.');
  return e instanceof Error ? e : new Error(String(e));
}

module.exports = { numPreguntas, generarMaterial, costeDeUso, PRECIOS, ESQUEMA, systemPrompt, peticion, normaliza, limpiar, MODELO };
