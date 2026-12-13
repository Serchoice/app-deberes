// Guion de los vídeos de estudio: escenas cortas con lo que sale en pantalla y lo
// que dice la voz. Con IA lo escribe Claude; sin IA se monta con el resumen local.
const str = { type: 'string' };
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const TIPOS_ESCENA = ['portada', 'lista', 'pasos', 'comparar', 'vocabulario', 'recuerda', 'pregunta', 'final'];

const ESQUEMA_GUION = obj({
  titulo: str,
  materia: str,
  escenas: arr(obj({
    tipo: { type: 'string', enum: TIPOS_ESCENA },
    titulo: str,
    emoji: str,
    locucion: str,
    encabezados: arr(str),
    elementos: arr(obj({ texto: str, emoji: str, lado: { type: 'string', enum: ['', 'izquierda', 'derecha'] }, locucion: str })),
    pregunta: str,
    opciones: arr(str),
    respuesta: str,
    locucion_respuesta: str,
  })),
  lo_mas_importante: arr(str),
});

const DURACIONES = {
  corto: { minutos: 2, escenas: '5 a 7', palabras: 280 },
  medio: { minutos: 4, escenas: '8 a 11', palabras: 560 },
  largo: { minutos: 7, escenas: '12 a 16', palabras: 980 },
};

function systemPromptGuion(perfil, opciones = {}) {
  const d = DURACIONES[opciones.duracion] || DURACIONES.medio;
  return [
    'Eres un profesor experto de Educación Primaria, ESO y Bachillerato (sistema educativo español, LOMLOE) y un buen guionista de vídeos educativos para niños y jóvenes.',
    `El alumno se llama ${perfil.nombre}, tiene ${perfil.edad} años y cursa aproximadamente ${perfil.curso}.`,
    'Con el material adjunto escribe el GUION de un vídeo para estudiar el tema: diapositivas animadas sencillas y una voz que lo explica.',
    `Duración aproximada: ${d.minutos} minutos, es decir, unas ${d.palabras} palabras de locución en total, repartidas en ${d.escenas} escenas.`,
    'Cubre lo más importante del material en el orden del tema. No inventes contenido que no esté en los apuntes (salvo ejemplos o explicaciones).',
    'Mantén los tecnicismos del temario y explícalos con palabras sencillas en la locución.',
    perfil.edad <= 12 ? 'Tono cercano, alegre y motivador, frases cortas, ejemplos de la vida diaria.' : 'Tono claro y cercano, con rigor.',
    'Escribe en español de España. Si la materia es inglés, la explicación va en español y las palabras o frases en inglés se escriben tal cual.',
    '',
    'TIPOS DE ESCENA (campo "tipo"):',
    '- portada: la primera. "titulo" = título del tema; "locucion" = saludo breve y de qué va el vídeo. Sin elementos.',
    '- lista: un apartado del tema con 2 a 4 elementos (ideas, características, tipos…).',
    '- pasos: un proceso o una secuencia en orden (fases, ciclo, pasos de un método), 3 a 5 elementos.',
    '- comparar: dos cosas comparadas. "encabezados" = los dos nombres; cada elemento lleva "lado" = "izquierda" o "derecha" (2 o 3 por lado).',
    '- vocabulario: 2 a 4 términos difíciles; "texto" = "término: definición corta".',
    '- recuerda: hacia el final, 3 o 4 ideas esenciales para memorizar.',
    '- pregunta: una pregunta rápida de repaso tipo test. "pregunta", 3 "opciones", "respuesta" = el texto exacto de la opción correcta, "locucion" = la pregunta leída y "¡Piénsalo!", "locucion_respuesta" = la respuesta explicada en una o dos frases. Sin elementos. Pon 1 o 2 preguntas en todo el vídeo.',
    '- final: la última. Despedida breve y motivadora con un resumen de una frase.',
    '',
    'REGLAS DE CADA ESCENA:',
    '- "titulo": corto (máximo 40 caracteres).',
    '- "emoji": UN emoji que represente la escena (🌱, ☀️, 💧, 🦴, 🌋, ➗, 🏰…).',
    '- "locucion" (opcional en lista/pasos/comparar/vocabulario/recuerda): frase de entrada a la escena.',
    '- Cada elemento: "texto" = lo que se ve en pantalla, MUY corto (máximo 45 caracteres, estilo telegráfico); "emoji" = un emoji; "locucion" = lo que dice la voz sobre ese elemento (1 a 3 frases que lo explican con más detalle que el texto).',
    '- La LOCUCIÓN se va a leer con una voz sintética: escribe todo como se dice en voz alta. Nada de símbolos, fórmulas, abreviaturas, paréntesis ni emojis: «CO₂» se escribe «dióxido de carbono», «km» se escribe «kilómetros», «3/4» se escribe «tres cuartos», «s. XV» se escribe «siglo quince».',
    '- Deja vacíos ("" o []) los campos que no correspondan al tipo de escena.',
    '- Rellena "lo_mas_importante" con 4 a 6 frases cortas con lo esencial del tema.',
  ].filter((x) => x !== null).join('\n');
}

function peticionGuion(opciones = {}) {
  const partes = ['Escribe el guion del vídeo con el material adjunto.'];
  if (opciones.materia) partes.push(`Materia: ${opciones.materia}.`);
  if (opciones.infantil) partes.push('Explicación fácil para niños: frases muy cortas y comparaciones de la vida diaria, sin quitar los términos del temario (explícalos).');
  if (opciones.indicaciones) partes.push(`Indicaciones del alumno o de sus padres: ${opciones.indicaciones}`);
  return partes.join('\n');
}

// ---------- Limpieza ----------
const EMOJI_RE = /(\p{Extended_Pictographic}|\p{Emoji_Modifier}|‍|️|⃣)/gu;
const sinEmojis = (t) => String(t || '').replace(EMOJI_RE, '').replace(/\s{2,}/g, ' ').trim();
const primerEmoji = (t, def = '') => {
  const m = String(t || '').match(/\p{Extended_Pictographic}(️|‍\p{Extended_Pictographic}️?)*/u);
  return m ? m[0] : def;
};

// Texto para la voz: sin emojis ni símbolos que la voz lee mal.
function textoParaVoz(t) {
  return sinEmojis(t)
    .replace(/\*\*|__|[*_`#>|]/g, '')
    .replace(/CO₂|CO2/g, 'dióxido de carbono').replace(/O₂/g, 'oxígeno').replace(/H₂O/g, 'agua')
    .replace(/\s*→\s*/g, ', ').replace(/\s*=\s*/g, ' es igual a ')
    .replace(/\s*\+\s*/g, ' más ').replace(/\s+%/g, '%').replace(/%/g, ' por ciento')
    .replace(/[()[\]{}]/g, ', ').replace(/\s*,\s*,+/g, ',').replace(/\s+([,.;:!?])/g, '$1')
    .replace(/\s{2,}/g, ' ').trim();
}

function limpiarGuion(g) {
  const escenas = (g.escenas || []).filter((e) => e && TIPOS_ESCENA.includes(e.tipo)).map((e) => {
    const x = {
      tipo: e.tipo, titulo: sinEmojis(e.titulo).slice(0, 70) || '', emoji: primerEmoji(e.emoji, '📘'), locucion: textoParaVoz(e.locucion),
      encabezados: (e.encabezados || []).map(sinEmojis).filter(Boolean).slice(0, 2),
      elementos: (e.elementos || []).map((el) => ({ texto: sinEmojis(el.texto).slice(0, 110), emoji: primerEmoji(el.emoji, ''), lado: el.lado || '', locucion: textoParaVoz(el.locucion) }))
        .filter((el) => el.texto).slice(0, 6),
      pregunta: sinEmojis(e.pregunta), opciones: (e.opciones || []).map(sinEmojis).filter(Boolean).slice(0, 4),
      respuesta: sinEmojis(e.respuesta), locucion_respuesta: textoParaVoz(e.locucion_respuesta),
    };
    if (x.tipo === 'pregunta') {
      if (!x.pregunta || !x.respuesta) return null;
      if (x.opciones.length && !x.opciones.includes(x.respuesta)) {
        const i = x.opciones.findIndex((o) => o.toLowerCase() === x.respuesta.toLowerCase());
        if (i >= 0) x.respuesta = x.opciones[i]; else x.opciones.push(x.respuesta);
      }
      if (!x.locucion) x.locucion = textoParaVoz(`${x.pregunta} ¡Piénsalo!`);
      if (!x.locucion_respuesta) x.locucion_respuesta = textoParaVoz(`La respuesta correcta es: ${x.respuesta}.`);
      x.elementos = [];
    }
    if (x.tipo === 'comparar' && x.encabezados.length < 2) x.tipo = 'lista';
    if (['lista', 'pasos', 'comparar', 'vocabulario', 'recuerda'].includes(x.tipo) && !x.elementos.length) return x.locucion ? { ...x, tipo: 'final' } : null;
    return x;
  }).filter(Boolean);
  if (!escenas.length || escenas[0].tipo !== 'portada') escenas.unshift({ tipo: 'portada', titulo: sinEmojis(g.titulo) || 'Vamos a estudiar', emoji: '📘', locucion: textoParaVoz(`Hola. Hoy vamos a estudiar: ${sinEmojis(g.titulo) || 'un tema nuevo'}.`), encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' });
  if (escenas[escenas.length - 1].tipo !== 'final') escenas.push({ tipo: 'final', titulo: '¡Muy bien!', emoji: '🎉', locucion: '¡Muy bien! Has terminado el vídeo. Repásalo las veces que quieras.', encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' });
  return { titulo: sinEmojis(g.titulo) || escenas[0].titulo, materia: sinEmojis(g.materia), escenas, lo_mas_importante: (g.lo_mas_importante || []).map(sinEmojis).filter(Boolean) };
}

// ---------- Sin IA: guion a partir del resumen local ----------
const EMOJIS_TEMA = [
  [/energ|electric|bombilla|luz\b/i, '⚡'], [/agua|río|rio|mar\b|océano|lluvia|líquid/i, '💧'], [/planta|hoja|flor|semilla|árbol|arbol|fotos/i, '🌱'],
  [/sol\b|solar|estrella|planeta|universo|tierra\b|luna/i, '🌍'], [/animal|vertebrad|mamífer|ave|pez|insect/i, '🐾'], [/cuerpo|hues|músculo|corazón|respira|digest|célula/i, '🫀'],
  [/número|suma|resta|multiplic|divisi|fracci|decimal|cálculo|geometr|ángulo/i, '➗'], [/historia|siglo|rey|guerra|edad media|romano|prehistoria/i, '🏰'],
  [/mapa|relieve|montaña|clima|provincia|comunidad|país|continente/i, '🗺️'], [/palabra|verbo|sustantivo|adjetivo|oración|sílaba|texto|lengua/i, '📝'],
  [/english|inglés|vocabulary|grammar/i, '🇬🇧'], [/música|nota|ritmo/i, '🎵'], [/ahorr|reciclar|planeta|contamina|medio ambiente/i, '♻️'],
  [/calor|temperatura|fuego|térmic/i, '🔥'], [/aire|viento|gas\b|atmósfera/i, '🌬️'], [/roca|mineral|volcán|terremoto/i, '🌋'],
];
function emojiPara(t, def = '📘') {
  for (const [re, e] of EMOJIS_TEMA) if (re.test(String(t || ''))) return e;
  return def;
}
function corto(f, max = 48) {
  const t = String(f || '').replace(/[.…]+$/, '').trim();
  if (t.length <= max) return t;
  const c = t.slice(0, max); const i = c.lastIndexOf(' ');
  return `${c.slice(0, i > 20 ? i : max)}…`;
}

function guionSinIA(datos, preguntas = [], opciones = {}) {
  const maxSecs = { corto: 3, medio: 6, largo: 10 }[opciones.duracion] || 6;
  const escenas = [{ tipo: 'portada', titulo: datos.titulo || 'Vamos a estudiar', emoji: emojiPara(datos.titulo + ' ' + (datos.lo_mas_importante || []).join(' ')),
    locucion: `¡Hola! Hoy vamos a repasar: ${datos.titulo || 'este tema'}. ¿Preparado? ¡Vamos allá!` }];
  for (const s of (datos.secciones || []).slice(0, maxSecs)) {
    const puntos = (s.puntos_clave || []).filter(Boolean).slice(0, 3);
    if (!puntos.length) continue;
    escenas.push({ tipo: 'lista', titulo: corto(s.titulo, 40), emoji: emojiPara(`${s.titulo} ${s.texto}`),
      elementos: puntos.map((p) => ({ texto: corto(p, 80), emoji: emojiPara(p, ''), locucion: String(p).replace(/…$/, '.') })) });
  }
  const voc = (datos.vocabulario || []).slice(0, 4);
  if (voc.length >= 2 && opciones.duracion !== 'corto') {
    escenas.push({ tipo: 'vocabulario', titulo: 'Palabras importantes', emoji: '📖', locucion: 'Vamos con algunas palabras importantes.',
      elementos: voc.map((v) => ({ texto: corto(`${v.termino}: ${v.definicion}`, 110), emoji: '', locucion: `${v.termino}: ${v.definicion}.` })) });
  }
  const imp = (datos.lo_mas_importante || []).slice(0, 4);
  if (imp.length) escenas.push({ tipo: 'recuerda', titulo: 'Recuerda', emoji: '⭐', locucion: 'Ahora, lo más importante. ¡Recuérdalo bien!', elementos: imp.map((x) => ({ texto: corto(x, 85), emoji: '', locucion: x })) });
  const q = preguntas.find((p) => p.tipo === 'opcion_multiple' && (p.opciones || []).length >= 2);
  if (q) escenas.push({ tipo: 'pregunta', titulo: 'Pregunta rápida', emoji: '🧠', pregunta: q.enunciado, opciones: q.opciones.slice(0, 4), respuesta: q.respuesta_correcta,
    locucion: `Pregunta rápida. ${String(q.enunciado).replace(/_{2,}/g, '...')} ¡Piénsalo!`, locucion_respuesta: `¡Muy bien! La respuesta es: ${q.respuesta_correcta}.` });
  escenas.push({ tipo: 'final', titulo: '¡Lo has conseguido!', emoji: '🎉', locucion: `¡Genial! Ya has repasado ${datos.titulo || 'el tema'}. Vuelve a verlo cuando quieras.` });
  return limpiarGuion({ titulo: datos.titulo, materia: datos.materia || opciones.materia || '', escenas, lo_mas_importante: datos.lo_mas_importante || [] });
}

// ---------- Guion → hoja de estudio (para ver, exportar a PDF o Word) ----------
function guionAMarkdown(g) {
  const out = [];
  for (const e of g.escenas) {
    if (e.tipo === 'portada') continue;
    if (e.tipo === 'pregunta') {
      out.push(`## 🧠 ${e.titulo || 'Pregunta rápida'}\n\n**${e.pregunta}**\n\n${e.opciones.map((o) => `- ${o}`).join('\n')}\n\n> **Respuesta:** ${e.respuesta}. ${e.locucion_respuesta}`);
      continue;
    }
    if (e.tipo === 'final') { if (e.locucion) out.push(`---\n\n*${e.locucion}*`); continue; }
    const cab = `## ${e.emoji ? e.emoji + ' ' : ''}${e.titulo}`;
    if (e.tipo === 'comparar') {
      const iz = e.elementos.filter((x) => x.lado !== 'derecha'); const de = e.elementos.filter((x) => x.lado === 'derecha');
      const filas = Array.from({ length: Math.max(iz.length, de.length) }, (_, i) => `| ${iz[i] ? iz[i].texto : ''} | ${de[i] ? de[i].texto : ''} |`);
      out.push(`${cab}\n\n| ${e.encabezados[0]} | ${e.encabezados[1]} |\n|---|---|\n${filas.join('\n')}`);
      continue;
    }
    const lista = e.elementos.map((x, i) => `${e.tipo === 'pasos' ? `${i + 1}.` : '-'} **${x.texto}**${x.locucion && x.locucion !== x.texto ? `: ${x.locucion}` : ''}`).join('\n');
    out.push(e.tipo === 'recuerda' ? `${cab}\n\n${e.elementos.map((x) => `> **Recuerda:** ${x.locucion || x.texto}`).join('\n>\n')}` : `${cab}\n\n${e.locucion ? e.locucion + '\n\n' : ''}${lista}`);
  }
  return out.join('\n\n');
}

module.exports = { ESQUEMA_GUION, TIPOS_ESCENA, DURACIONES, systemPromptGuion, peticionGuion, limpiarGuion, guionSinIA, guionAMarkdown, textoParaVoz, sinEmojis, primerEmoji, emojiPara };
