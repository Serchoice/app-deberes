// Generación de material de estudio con Claude (API de Anthropic).
// Se pide una salida JSON con esquema fijo, para poder mostrarla, exportarla
// a PDF/Word y convertirla en examen online.
const SDK = require('@anthropic-ai/sdk');
const Anthropic = SDK.default || SDK.Anthropic || SDK;

const T = require('./test-online');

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

// Resúmenes y esquemas: texto libre en Markdown (títulos, negritas, tablas…),
// como escribe Claude en el chat, más los extras que usa la app.
const PREGUNTA = ESQUEMA.properties.preguntas.items;
const ESQUEMA_DOC = obj({
  titulo: str,
  materia: str,
  nivel: str,
  contenido_markdown: str,
  lo_mas_importante: arr(str),
  vocabulario: arr(obj({ termino: str, definicion: str })),
  preguntas: arr(PREGUNTA),
  consejo_final: str,
});

// «Mejorar este resumen»: cambios concretos sobre el texto actual (o el texto
// completo nuevo, si el cambio afecta a casi todo).
const ESQUEMA_MEJORA = obj({
  cambios: arr(obj({
    accion: { type: 'string', enum: ['reemplazar', 'insertar_despues', 'insertar_antes', 'borrar'] },
    buscar: str,
    texto: str,
  })),
  contenido_completo: str,
  lo_mas_importante: arr(str),
  explicacion: str,
});

// Test online: banco de preguntas en formato compacto (ver src/test-online.js).
const ESQUEMA_TEST = obj({
  titulo: str,
  materia: str,
  lo_mas_importante: arr(str),
  preguntas: arr(obj({ enunciado: str, opciones: arr(str), explicacion: str, pista: str, apartado: str })),
});

// Nivel de razonamiento («effort»). Opus 5.5 siempre razona; esto regula cuánto.
const ESFUERZOS = ['medium', 'high', 'xhigh'];
const ESFUERZO_DEF = 'high';
const MAX_TOKENS = 64000;

const esDoc = (tipo) => tipo === 'resumen' || tipo === 'esquema';

function lenguaje(perfil) {
  return [
    `El alumno se llama ${perfil.nombre}, tiene ${perfil.edad} años y cursa aproximadamente ${perfil.curso}.`,
    'Escribe con un lenguaje adecuado para su edad: frases claras, buen orden, ejemplos cercanos.',
    'PERO no elimines tecnicismos ni conceptos necesarios del temario: si aparece un término o concepto difícil, CONSÉRVALO y explícalo con claridad justo ahí (entre paréntesis, con «es decir…» o con un ejemplo). Es mejor explicar que suprimir.',
    perfil.edad <= 9 ? 'Es un niño pequeño: tono cariñoso y motivador, frases cortas.' : '',
  ].filter(Boolean).join('\n');
}

const BASE = [
  'Eres un profesor experto en todas las materias de Educación Primaria, ESO y Bachillerato del sistema educativo español (LOMLOE):',
  'matemáticas, lengua castellana y literatura, inglés, ciencias de la naturaleza, ciencias sociales, geografía e historia, física y química, biología, valenciano/catalán/gallego/euskera cuando proceda, música, plástica, religión/valores, tecnología, etc.',
  'Tu trabajo es analizar a fondo el material que te da el alumno (texto, tablas, imágenes, esquemas y ejercicios) y convertirlo en material de estudio fiel a ese contenido.',
  'Escribe en español de España. Si la materia es inglés, las explicaciones van en español y el contenido de práctica en inglés.',
  'No inventes contenidos que no estén en el material salvo para dar ejemplos o explicaciones; si algo no se lee bien, ignóralo.',
];

const IMPORTANTE = [
  'LO MÁS IMPORTANTE DEL TEMA: localiza lo que el propio libro o apunte destaca, porque es lo que el profesor considera esencial:',
  '- el texto en colores, resaltado con rotulador, subrayado o en negrita;',
  '- lo que va dentro de recuadros o cuadros de color, y los apartados «Recuerda», «Importante», «Fíjate», «Aprende», «Ten en cuenta» o similares;',
  '- las listas de viñetas, las definiciones y los ejemplos resueltos;',
  '- las ideas, ejemplos y tipos de ejercicio que se repiten varias veces.',
  'Si junto a los apuntes llega una lista de «Partes destacadas detectadas automáticamente», úsala como guía (es una lectura automática y puede tener algún error; los recuadros y avisos pesan más que una palabra suelta en negrita).',
  'Rellena SIEMPRE "lo_mas_importante" con 4 a 8 frases cortas y claras con lo esencial del tema.',
];

const REGLAS_DOC = {
  resumen: [
    'CÓMO HACER EL RESUMEN (campo "contenido_markdown"):',
    '1. Antes de escribir, repasa el material entero y haz mentalmente un inventario de TODO su contenido: apartados y subapartados, conceptos, definiciones, clasificaciones, características, fechas, datos, fórmulas, reglas, tablas, ejemplos y ejercicios resueltos, y lo que explican las imágenes y esquemas.',
    '2. El resumen tiene que cubrir TODO ese contenido importante. No omitas ningún concepto para que quede más corto. Si dudas entre quitar algo o dejarlo, déjalo.',
    '3. La extensión es proporcional a la cantidad y complejidad del material: no hay longitud fija. Un tema largo o denso da un resumen largo; una página sencilla, uno corto. Resumir es quitar paja y repeticiones, no conceptos.',
    '4. Sigue la estructura y el orden de los apartados del material: "## " para cada apartado y "### " para los subapartados. No pongas el título general (la app ya lo muestra).',
    '5. Usa Markdown con formato rico: **negrita** para los términos clave; definiciones como "**Término**: definición"; tablas Markdown para clasificaciones, comparaciones, tipos y datos (y para las tablas que tenga el material); listas para enumeraciones y pasos; ejemplos señalados con "*Ejemplo:*"; los avisos del libro con "> **Recuerda:** …".',
    '6. Si una imagen, mapa o esquema aporta información, explícala con palabras.',
    '7. No uses HTML. Emojis, como mucho alguno suelto en los títulos.',
    'Además rellena "vocabulario" con los términos técnicos y su explicación sencilla, "preguntas" con 3 preguntas rápidas de repaso (tipos opcion_multiple, verdadero_falso o respuesta_corta) y "consejo_final" con un consejo breve para estudiar este tema.',
  ],
  esquema: [
    'CÓMO HACER EL ESQUEMA (campo "contenido_markdown"):',
    '1. Antes de escribir, repasa el material entero y haz un inventario de todos sus apartados, conceptos, clasificaciones, definiciones y ejemplos.',
    '2. El esquema debe recoger TODOS los conceptos importantes, jerarquizados: "## " para los bloques principales y listas anidadas ("- " con sangría de 2 espacios) para las ideas y subideas. Frases cortas, de estilo telegráfico, con los **términos clave en negrita**.',
    '3. Usa tablas Markdown para clasificaciones y comparaciones. La extensión depende del material: no hay longitud fija.',
    '4. No pongas el título general (la app ya lo muestra). No uses HTML.',
    'Además rellena "vocabulario" con los términos clave y su definición breve. Deja "preguntas" vacía y "consejo_final" con un consejo breve.',
  ],
};

function systemPromptDoc(perfil, tipo) {
  return [...BASE, lenguaje(perfil), ...IMPORTANTE, ...REGLAS_DOC[tipo],
    'Formato de la respuesta: rellena el JSON del esquema; el resumen o esquema completo va en "contenido_markdown".'].join('\n');
}

function systemPromptTest(perfil) {
  return [...BASE, lenguaje(perfil), ...IMPORTANTE, ...T.REGLAS].join('\n');
}

function peticionTest(opciones) {
  const n = T.numBanco(opciones.numPreguntas);
  return [
    `Con el material adjunto, prepara un BANCO DE ${n} PREGUNTAS TIPO TEST para que el alumno entrene en el ordenador.`,
    opciones.materia ? `Materia: ${opciones.materia}.` : '',
    opciones.indicaciones ? `Indicaciones del alumno o de sus padres: ${opciones.indicaciones}` : '',
    `Tiene que haber EXACTAMENTE ${n} preguntas distintas en "preguntas". Si el material es corto, pregunta por detalles, ejemplos y aplicaciones, sin inventar contenido.`,
    DIFICULTAD[opciones.dificultad] || DIFICULTAD.normal,
  ].filter(Boolean).join('\n');
}

// Un problema de matemáticas del alumno, explicado para que aprenda a hacerlo solo.
function systemPromptMates(perfil) {
  return [
    'Eres un profesor experto en matemáticas de Educación Primaria, ESO y Bachillerato (sistema educativo español, LOMLOE). Tu especialidad es enseñar a PENSAR los problemas, no dar solo la solución.',
    lenguaje(perfil),
    'Usa solo métodos que el alumno conozca a su edad. Si hay varios, elige el que se enseña en su curso.',
    'Si el material trae varios problemas u operaciones, explícalos todos, cada uno con su título.',
    'Si al enunciado le falta un dato o se puede entender de dos formas, dilo y explica cómo lo interpretas. Si una foto no se lee bien, di qué parte no se lee; no te inventes números.',
    '',
    'CÓMO EXPLICAR CADA PROBLEMA (campo "contenido_markdown", en Markdown):',
    '## 1. Entender el problema: cuéntalo con otras palabras; lista de datos con sus unidades y qué se pide. Di si sobra algún dato.',
    '## 2. Pensar un plan: qué operación u operaciones hacen falta, en qué orden y, sobre todo, POR QUÉ esas (qué palabras o qué situación lo indican). Si ayuda, un dibujo hecho con texto o una tabla.',
    '## 3. Hacer las cuentas: paso a paso, una operación en cada paso, explicando cada una (lo que se lleva, el resto, el denominador común…). Las cuentas en columna van en un bloque de código para que cuadren.',
    '## 4. Responder y comprobar: la respuesta en una frase con sus unidades, y una comprobación (operación inversa, estimación o sustituir el valor).',
    '## ⚠️ Errores típicos: 1 a 3 fallos frecuentes en este tipo de problema y cómo evitarlos.',
    'Escribe las operaciones como en clase en España: × para multiplicar, : para dividir y coma decimal. No uses LaTeX ni signos $ para fórmulas: 3/4, x², √16.',
    '',
    'EXACTITUD: resuelve el problema entero antes de escribir y vuelve a calcularlo por otro camino. Si no coinciden, busca el error. Haz lo mismo con cada problema de práctica.',
    '',
    'PRÁCTICA (campo "preguntas"): EXACTAMENTE 5 problemas nuevos del mismo tipo, de más fácil a más difícil, para hacerlos en el ordenador:',
    '- "tipo" = "respuesta_corta"; el enunciado termina diciendo en qué unidad se responde;',
    '- "respuesta_correcta" = solo el número (con coma decimal si hace falta, o una fracción como 3/4); "respuestas_aceptadas" = el mismo resultado con su unidad;',
    '- "pista" = una ayuda para pensar el plan, sin dar la operación; "explicacion" = la solución completa con sus cuentas.',
    '"lo_mas_importante" = 3 a 5 frases con el método para resolver este tipo de problemas. "titulo" = de qué trata, corto. "materia" = "Matemáticas". "vocabulario" = palabras matemáticas que salgan. Deja "opciones", "pares" y "palabras" vacías.',
  ].join('\n');
}
function peticionMates(opciones) {
  return ['Explícame paso a paso cómo se resuelve lo que hay en el material adjunto y prepárame la práctica.', opciones.indicaciones ? `Indicaciones del alumno o de sus padres: ${opciones.indicaciones}` : ''].filter(Boolean).join('\n');
}

function systemPrompt(perfil) {
  return [
    'Eres un profesor experto en todas las materias de Educación Primaria, ESO y Bachillerato del sistema educativo español (LOMLOE):',
    'matemáticas, lengua castellana y literatura, inglés, ciencias de la naturaleza, ciencias sociales, geografía e historia, física y química, biología, valenciano/catalán/gallego/euskera cuando proceda, música, plástica, religión/valores, tecnología, etc.',
    'Tu trabajo es analizar a fondo el material que te da el alumno y convertirlo en material de estudio fiel a ese contenido.',
    `El alumno se llama ${perfil.nombre}, tiene ${perfil.edad} años y cursa aproximadamente ${perfil.curso}.`,
    'Adapta SIEMPRE el vocabulario, la longitud de las frases, los ejemplos y la dificultad a esa edad, sin quitar los conceptos y tecnicismos del temario (explícalos si son difíciles).',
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
  '- Explica como a un niño de 8 a 10 años: frases cortas, palabras de todos los días, ejemplos de la vida diaria, comparaciones y alguna pregunta para pensar.',
  '- NO quites conceptos ni tecnicismos del temario: mantén cada término técnico y explícalo justo después con palabras sencillas («…, es decir, …»).',
  '- Puede ocupar más: es mejor largo y claro que corto y enrevesado. Todo el contenido importante tiene que seguir estando.',
  '- Añade en "vocabulario" las palabras difíciles con su explicación sencilla.',
].join('\n');

function peticion(tipo, perfil, opciones) {
  const n = numPreguntas(opciones.numPreguntas);
  const conPreguntas = tipo === 'ejercicios' || tipo === 'examen';
  const que = conPreguntas && n
    ? (tipo === 'examen' ? `un EXAMEN de ${n} preguntas` : `una HOJA DE EJERCICIOS de ${n} preguntas, de menos a más dificultad`)
    : (TIPOS[tipo] || TIPOS.resumen);
  const partes = [esDoc(tipo) ? `Con el material adjunto, prepara ${tipo === 'resumen' ? 'un RESUMEN COMPLETO PARA ESTUDIAR' : 'un ESQUEMA COMPLETO para estudiar'}.` : `Con el material adjunto, prepara ${que}.`];
  if (opciones.online) partes.push('Es para hacerlo en el ordenador: cada pregunta debe poder corregirse sola, con una única respuesta correcta clara. No repitas literalmente las preguntas que ya traiga el material.');
  if (opciones.materia) partes.push(`Materia: ${opciones.materia}.`);
  if (opciones.infantil) partes.push(INFANTIL);
  if (opciones.indicaciones) partes.push(`Indicaciones del alumno o de sus padres: ${opciones.indicaciones}`);
  if (esDoc(tipo)) partes.push(`Recuerda: cubre TODO el contenido importante del material, con la extensión que necesite, en Markdown en "contenido_markdown".`);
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
  const effort = ESFUERZOS.includes(opciones.esfuerzo) ? opciones.esfuerzo : ESFUERZO_DEF;
  const doc = esDoc(tipo);
  const test = tipo === 'test'; const mates = tipo === 'mates';
  const body = {
    model: MODELO,
    max_tokens: MAX_TOKENS,
    system: mates ? systemPromptMates(perfil) : doc ? systemPromptDoc(perfil, tipo) : test ? systemPromptTest(perfil) : systemPrompt(perfil),
    output_config: { effort, format: { type: 'json_schema', schema: doc || mates ? ESQUEMA_DOC : test ? ESQUEMA_TEST : ESQUEMA } },
    messages: [{ role: 'user', content: [...bloques, { type: 'text', text: mates ? peticionMates(opciones) : test ? peticionTest(opciones) : peticion(tipo, perfil, opciones) }] }],
  };
  const r = await pedirJSON(client, body);
  if (test) {
    let datos;
    try { datos = T.aDatos({ ...r.datos, nivel: perfil.curso }); } catch (e) { throw Object.assign(e, { coste: r.coste }); }
    return { ...r, datos: limpiar(datos) };
  }
  return { ...r, datos: limpiar(r.datos) };
}

// Llamada con salida JSON: devuelve datos, coste y la medición real de la API
// (modelo que ha respondido, tokens, razonamiento y tiempo).
async function pedirJSON(client, body) {
  const t0 = Date.now();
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
  const u = msg.usage || {};
  return {
    datos, coste,
    tokens: { entrada: u.input_tokens || 0, salida: u.output_tokens || 0, cacheLeida: u.cache_read_input_tokens || 0, cacheEscrita: u.cache_creation_input_tokens || 0 },
    medicion: { modelo: msg.model, pedido: body.model, esfuerzo: body.output_config.effort, maxTokens: body.max_tokens, segundos: Math.round((Date.now() - t0) / 100) / 10 },
  };
}

// ---------- «Mejorar este resumen» ----------
function aplicarCambios(md, cambios) {
  let texto = String(md || ''); const fallidos = [];
  for (const c of cambios || []) {
    const buscar = String(c.buscar || '');
    const i = buscar ? texto.indexOf(buscar) : -1;
    if (i < 0 || texto.indexOf(buscar, i + 1) >= 0) { fallidos.push(c); continue; } // no está o no es único
    const fin = i + buscar.length; const nuevo = String(c.texto || '');
    if (c.accion === 'reemplazar') texto = texto.slice(0, i) + nuevo + texto.slice(fin);
    else if (c.accion === 'borrar') texto = texto.slice(0, i) + texto.slice(fin);
    else if (c.accion === 'insertar_despues') texto = texto.slice(0, fin) + nuevo + texto.slice(fin);
    else if (c.accion === 'insertar_antes') texto = texto.slice(0, i) + nuevo + texto.slice(i);
    else fallidos.push(c);
  }
  return { texto: texto.replace(/\n{3,}/g, '\n\n'), fallidos };
}

async function mejorarMaterial({ apiKey, perfil, tipo, datos, instruccion, bloques = [], esfuerzo }) {
  const client = crearCliente(apiKey);
  const effort = ESFUERZOS.includes(esfuerzo) ? esfuerzo : ESFUERZO_DEF;
  const md = datos.contenido_markdown || '';
  const pedir = (completo) => pedirJSON(client, {
    model: MODELO,
    max_tokens: MAX_TOKENS,
    system: [systemPromptDoc(perfil, esDoc(tipo) ? tipo : 'resumen'),
      'AHORA NO HACES UN MATERIAL NUEVO: corriges el que ya existe según lo que pide la familia.',
      completo
        ? 'Devuelve el texto COMPLETO ya corregido en "contenido_completo" y deja "cambios" vacía.'
        : 'Si el cambio afecta a partes concretas, devuélvelo en "cambios": cada cambio lleva en "buscar" un trozo COPIADO LITERALMENTE del texto actual (único y lo bastante largo para no repetirse) y en "texto" lo nuevo. Deja "contenido_completo" vacío. Solo si hay que rehacer casi todo, deja "cambios" vacía y pon el texto completo en "contenido_completo".',
      'Conserva todo lo que no se pida cambiar. "lo_mas_importante": la lista nueva si cambia; si no, vacía. "explicacion": una frase con lo que has cambiado.'].join('\n'),
    output_config: { effort, format: { type: 'json_schema', schema: ESQUEMA_MEJORA } },
    messages: [{ role: 'user', content: [
      ...(bloques.length ? [{ type: 'text', text: 'Apuntes originales (consúltalos si hace falta añadir información):' }, ...bloques] : []),
      { type: 'text', text: `Texto actual del ${tipo} (Markdown):\n<actual>\n${md}\n</actual>` },
      { type: 'text', text: `Lo que pide la familia: ${instruccion}` },
    ] }],
  });
  let r = await pedir(false);
  let total = { coste: r.coste, entrada: r.tokens.entrada, salida: r.tokens.salida };
  let nuevo; let fallidos = [];
  if (r.datos.contenido_completo && r.datos.contenido_completo.trim()) nuevo = r.datos.contenido_completo;
  else {
    ({ texto: nuevo, fallidos } = aplicarCambios(md, r.datos.cambios));
    if (fallidos.length) { // algún trozo no se encontró: se pide el texto entero
      const r2 = await pedir(true);
      total = { coste: total.coste + r2.coste, entrada: total.entrada + r2.tokens.entrada, salida: total.salida + r2.tokens.salida };
      r = r2; nuevo = r2.datos.contenido_completo || nuevo; fallidos = [];
    }
  }
  const coste = Math.round(total.coste * 10000) / 10000;
  return {
    contenido_markdown: nuevo, lo_mas_importante: (r.datos.lo_mas_importante || []).filter(Boolean),
    explicacion: r.datos.explicacion || '', coste, tokens: { entrada: total.entrada, salida: total.salida }, medicion: r.medicion,
    parcial: !(r.datos.contenido_completo && r.datos.contenido_completo.trim()),
  };
}

// ---------- Vídeos de estudio: guion por escenas ----------
async function generarGuion({ apiKey, perfil, bloques, opciones = {} }) {
  const G = require('./video-guion');
  const client = crearCliente(apiKey);
  const effort = ESFUERZOS.includes(opciones.esfuerzo) ? opciones.esfuerzo : ESFUERZO_DEF;
  const r = await pedirJSON(client, {
    model: MODELO,
    max_tokens: MAX_TOKENS,
    system: G.systemPromptGuion(perfil, opciones),
    output_config: { effort, format: { type: 'json_schema', schema: G.ESQUEMA_GUION } },
    messages: [{ role: 'user', content: [...bloques, { type: 'text', text: G.peticionGuion(opciones) }] }],
  });
  return { ...r, guion: G.limpiarGuion(r.datos) };
}

// Comprueba con Anthropic qué modelo es el identificador que usa la app.
async function comprobarModelo(apiKey) {
  const client = crearCliente(apiKey);
  const m = await client.models.retrieve(MODELO);
  return { id: m.id, nombre: m.display_name, creado: m.created_at };
}

function limpiar(d) {
  if (typeof d.contenido_markdown === 'string') d.contenido_markdown = d.contenido_markdown.replace(/^\s*#\s+[^\n]*\n+/, '').trim();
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

module.exports = {
  systemPromptMates, peticionMates, numPreguntas, generarMaterial, generarGuion, mejorarMaterial, aplicarCambios, comprobarModelo, costeDeUso, PRECIOS, ESQUEMA, ESQUEMA_DOC, ESQUEMA_MEJORA,
  systemPrompt, systemPromptDoc, systemPromptTest, peticion, peticionTest, ESQUEMA_TEST, normaliza, limpiar, MODELO, ESFUERZOS, ESFUERZO_DEF, MAX_TOKENS,
};
