// Guion de los vídeos de estudio: escenas cortas con lo que sale en pantalla y lo
// que dice la voz. Con IA lo escribe Claude; sin IA se monta con el resumen local.
const str = { type: 'string' };
const arr = (items) => ({ type: 'array', items });
const obj = (properties) => ({ type: 'object', properties, required: Object.keys(properties), additionalProperties: false });

const TIPOS_ESCENA = ['portada', 'lista', 'pasos', 'comparar', 'ejemplo', 'error', 'vocabulario', 'recuerda', 'pregunta', 'final'];

const ESQUEMA_GUION = obj({
  titulo: str,
  materia: str,
  conceptos: arr(str), // va antes que las escenas: primero se decide qué hay que enseñar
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
  corto: { minutos: 3, escenas: '7 a 9', palabras: 420, preguntas: 2 },
  medio: { minutos: 6, escenas: '12 a 16', palabras: 850, preguntas: 3 },
  largo: { minutos: 10, escenas: '20 a 25', palabras: 1400, preguntas: 5 },
};

function systemPromptGuion(perfil, opciones = {}) {
  const d = DURACIONES[opciones.duracion] || DURACIONES.medio;
  return [
    'Eres un profesor experto de Educación Primaria, ESO y Bachillerato (sistema educativo español, LOMLOE) y un buen guionista de vídeos educativos.',
    `El alumno se llama ${perfil.nombre}, tiene ${perfil.edad} años y cursa aproximadamente ${perfil.curso}.`,
    'Con el material adjunto escribe el GUION de un vídeo para ESTUDIAR el tema: diapositivas animadas sencillas y una voz que lo explica.',
    'OBJETIVO: que el alumno, solo con ver el vídeo, entienda el tema y pueda contestar bien un examen sobre estos apuntes. Lo que importa es la calidad de la explicación, no que sea vistoso.',
    `Duración: unos ${d.minutos} minutos, es decir, unas ${d.palabras} palabras de locución en total, repartidas en ${d.escenas} escenas. Aprovéchalas para explicar, no para adornar.`,
    '',
    'ANTES DE ESCRIBIR LAS ESCENAS:',
    '- Lee TODO el material (también tablas, dibujos, pies de foto y recuadros) y rellena "conceptos" con todo lo que entraría en un examen: definiciones, clasificaciones, causas, procesos, datos, fechas, fórmulas y reglas.',
    `- Todos los conceptos de esa lista tienen que quedar EXPLICADOS en alguna escena. ${opciones.duracion === 'corto' ? 'Como el vídeo es corto, pon en la lista solo los imprescindibles y explícalos bien: mejor pocos y claros que muchos nombrados de pasada.' : 'Si no caben todos con detalle, da más tiempo a los difíciles y a los que el material destaca.'}`,
    '- No inventes datos que no estén en los apuntes. Sí puedes (y debes) añadir explicaciones, comparaciones y ejemplos correctos.',
    '',
    'CÓMO EXPLICAR CADA CONCEPTO:',
    '- Primero qué es, con el término exacto del temario y palabras sencillas. Después por qué ocurre o para qué sirve. Después un ejemplo concreto.',
    '- Relaciona cada idea con la anterior («por eso…», «en cambio…»). No sueltes una lista de datos sin conexión.',
    '- La voz NO lee la pantalla: explica lo que hay en ella y añade lo que falta para entenderlo.',
    '- Nada de relleno: fuera frases como «esto es muy interesante» o «es muy importante saberlo» si no dicen por qué.',
    '- Si es una materia de cálculo, gramática o problemas, enseña el MÉTODO y resuelve ejemplos completos (escena "ejemplo"). Comprueba dos veces cada operación y cada resultado.',
    `- Después de cada bloque de contenido pon una "pregunta" sobre lo que se acaba de explicar (unas ${d.preguntas} en todo el vídeo, repartidas). Que hagan pensar, con opciones falsas creíbles.`,
    '',
    perfil.edad <= 12 ? 'Tono cercano y motivador, frases cortas, ejemplos de la vida diaria.' : 'Tono claro y cercano, con rigor y con el nivel que se le pedirá en el examen.',
    'Escribe en español de España. Si la materia es inglés, la explicación va en español y las palabras o frases en inglés se escriben tal cual.',
    '',
    'TIPOS DE ESCENA (campo "tipo"):',
    '- portada: la primera. "titulo" = título del tema; "locucion" = saludo de una frase y qué va a saber hacer el alumno al terminar. Sin elementos.',
    '- lista: un apartado del tema con 2 a 4 elementos (ideas, características, tipos, causas…).',
    '- pasos: un proceso o una secuencia en orden (fases, ciclo, cronología, pasos de un método), 3 a 5 elementos. Di qué hace que se pase de uno a otro.',
    '- comparar: dos cosas que se parecen o se confunden. "encabezados" = los dos nombres; cada elemento lleva "lado" = "izquierda" o "derecha" (2 o 3 por lado, y en el mismo orden para que se correspondan).',
    '- ejemplo: un ejercicio o caso resuelto paso a paso. "pregunta" = el enunciado con todos los datos; 2 a 4 "elementos" = los pasos (qué se hace y por qué); "respuesta" = el resultado; "locucion" = el enunciado leído; "locucion_respuesta" = el resultado y cómo comprobarlo.',
    '- error: fallos típicos de los alumnos en este tema. Por cada fallo, dos elementos seguidos: uno con "lado" = "izquierda" (lo que se suele poner mal) y otro con "lado" = "derecha" (lo correcto); la locución explica por qué. 1 a 3 fallos.',
    '- vocabulario: 2 a 4 términos difíciles; "texto" = "término: definición corta".',
    '- pregunta: pregunta de repaso tipo test. "pregunta", 3 "opciones", "respuesta" = el texto exacto de la opción correcta, "locucion" = la pregunta leída y "¡Piénsalo!", "locucion_respuesta" = por qué es esa y por qué no las otras, en una a tres frases. Sin elementos.',
    '- recuerda: hacia el final, 3 o 4 ideas esenciales para memorizar, redactadas como se contestarían en el examen.',
    '- final: la última. Un resumen del tema en una o dos frases y una despedida breve.',
    'Usa los tipos que pida el tema; no hace falta que salgan todos.',
    '',
    'REGLAS DE CADA ESCENA:',
    '- "titulo": máximo 40 caracteres, y que diga de qué trata («Por qué sube el agua», no «Más cosas»).',
    '- "emoji": UN emoji que represente la escena (🌱, ☀️, 💧, 🦴, 🌋, ➗, 🏰…).',
    '- "locucion" (opcional en lista, pasos, comparar, error, vocabulario y recuerda): frase de entrada que enlaza con lo anterior.',
    '- Cada elemento: "texto" = lo que se ve en pantalla, con el dato o la idea que hay que aprender (máximo 70 caracteres; en pasos, comparar y error, máximo 50); "emoji" = un emoji; "locucion" = lo que dice la voz sobre ese elemento (2 a 4 frases: qué es, por qué y un ejemplo).',
    '- En pantalla sí puedes escribir números, fórmulas y símbolos (3/4, CO₂, 25 %). La LOCUCIÓN, en cambio, se lee con una voz sintética: escribe todo como se dice en voz alta, sin símbolos, fórmulas, abreviaturas, paréntesis ni emojis: «CO₂» se escribe «dióxido de carbono», «km» «kilómetros», «3/4» «tres cuartos», «s. XV» «siglo quince».',
    '- Deja vacíos ("" o []) los campos que no correspondan al tipo de escena.',
    '- Rellena "lo_mas_importante" con 4 a 8 frases completas con lo esencial del tema.',
    '',
    'ANTES DE RESPONDER, repasa: que cada concepto de la lista esté explicado, que no haya ningún dato que contradiga los apuntes y que cada pregunta se pueda contestar con lo que ya se ha explicado en el vídeo.',
  ].join('\n');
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
    if (x.tipo === 'error') {
      if (x.encabezados.length < 2) x.encabezados = ['Error frecuente', 'Lo correcto'];
      const lados = x.elementos.map((el) => el.lado);
      if (!lados.includes('izquierda') || !lados.includes('derecha')) x.tipo = 'lista';
    }
    if (x.tipo === 'ejemplo') {
      if (!x.pregunta || !x.elementos.length) x.tipo = 'lista';
      else {
        x.elementos = x.elementos.slice(0, 4);
        if (!x.locucion) x.locucion = textoParaVoz(x.pregunta);
        if (x.respuesta && !x.locucion_respuesta) x.locucion_respuesta = textoParaVoz(`El resultado es: ${x.respuesta}.`);
      }
    }
    if (x.tipo === 'comparar' && x.encabezados.length < 2) x.tipo = 'lista';
    if (['lista', 'pasos', 'comparar', 'ejemplo', 'error', 'vocabulario', 'recuerda'].includes(x.tipo) && !x.elementos.length) return x.locucion ? { ...x, tipo: 'final' } : null;
    return x;
  }).filter(Boolean);
  if (!escenas.length || escenas[0].tipo !== 'portada') escenas.unshift({ tipo: 'portada', titulo: sinEmojis(g.titulo) || 'Vamos a estudiar', emoji: '📘', locucion: textoParaVoz(`Hola. Hoy vamos a estudiar: ${sinEmojis(g.titulo) || 'un tema nuevo'}.`), encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' });
  if (escenas[escenas.length - 1].tipo !== 'final') escenas.push({ tipo: 'final', titulo: '¡Muy bien!', emoji: '🎉', locucion: '¡Muy bien! Has terminado el vídeo. Repásalo las veces que quieras.', encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' });
  return { titulo: sinEmojis(g.titulo) || escenas[0].titulo, materia: sinEmojis(g.materia), conceptos: (g.conceptos || []).map(sinEmojis).filter(Boolean), escenas, lo_mas_importante: (g.lo_mas_importante || []).map(sinEmojis).filter(Boolean) };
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

// Frases enteras del apartado (los puntos clave del resumen pueden venir recortados).
function frasesDeSeccion(sec) {
  const f = String(sec.texto || '').split(/\n+|(?<=[.!?])\s+(?=[¿¡"«A-ZÁÉÍÓÚÑ0-9])/).map((x) => x.trim()).filter((x) => x.length > 15);
  return f.length ? f : (sec.puntos_clave || []).filter(Boolean);
}

function guionSinIA(datos, preguntas = [], opciones = {}) {
  const lim = { corto: { secs: 4, frases: 2, preguntas: 2 }, medio: { secs: 8, frases: 4, preguntas: 3 }, largo: { secs: 14, frases: 8, preguntas: 5 } }[opciones.duracion] || { secs: 8, frases: 4, preguntas: 3 };
  const secs = (datos.secciones || []).slice(0, lim.secs).filter((s) => frasesDeSeccion(s).length);
  const temas = secs.map((s) => sinEmojis(s.titulo).replace(/^\d+[.)]\s*/, '')).filter((t) => t && !/^Parte \d+$/.test(t)).slice(0, 4);
  const escenas = [{ tipo: 'portada', titulo: datos.titulo || 'Vamos a estudiar', emoji: emojiPara(datos.titulo + ' ' + (datos.lo_mas_importante || []).join(' ')),
    locucion: `¡Hola! Hoy vamos a repasar: ${datos.titulo || 'este tema'}.${temas.length > 1 ? ` Veremos estos apartados: ${temas.join('; ')}.` : ''} ¡Vamos allá!` }];
  const test = preguntas.filter((p) => p.tipo === 'opcion_multiple' && (p.opciones || []).length >= 2).slice(0, 20);
  const escenaPregunta = (q) => ({ tipo: 'pregunta', titulo: 'Pregunta rápida', emoji: '🧠', pregunta: q.enunciado, opciones: q.opciones.slice(0, 4), respuesta: q.respuesta_correcta,
    locucion: `Pregunta rápida. ${String(q.enunciado).replace(/_{2,}/g, '...')} ¡Piénsalo!`, locucion_respuesta: `La respuesta es: ${q.respuesta_correcta}.${q.explicacion ? ` ${q.explicacion}` : ''}` });
  let puestas = 0; let visto = '';
  secs.forEach((s, n) => {
    const fr = frasesDeSeccion(s).slice(0, lim.frases);
    // Como mucho tres frases por pantalla, repartidas para que ninguna se quede casi vacía.
    const partes = Math.ceil(fr.length / 3);
    for (let k = 0; k < partes; k++) {
      const trozo = fr.slice(Math.floor((k * fr.length) / partes), Math.floor(((k + 1) * fr.length) / partes));
      escenas.push({ tipo: 'lista', titulo: corto(s.titulo, 40), emoji: emojiPara(`${s.titulo} ${s.texto}`),
        elementos: trozo.map((p) => ({ texto: corto(p, 105), emoji: emojiPara(p, ''), locucion: String(p).replace(/…$/, '.') })) });
    }
    visto += ` ${s.texto} ${(s.puntos_clave || []).join(' ')}`;
    // Cada dos apartados, una pregunta sobre algo que ya se ha contado.
    if (n % 2 === 1 && n < secs.length - 1 && puestas < lim.preguntas - 1) {
      const i = test.findIndex((q) => q.respuesta_correcta && visto.toLowerCase().includes(String(q.respuesta_correcta).toLowerCase()));
      if (i >= 0) { escenas.push(escenaPregunta(test.splice(i, 1)[0])); puestas++; }
    }
  });
  const voc = (datos.vocabulario || []).slice(0, 4);
  if (voc.length >= 2 && opciones.duracion !== 'corto') {
    escenas.push({ tipo: 'vocabulario', titulo: 'Palabras importantes', emoji: '📖', locucion: 'Vamos con algunas palabras importantes.',
      elementos: voc.map((v) => ({ texto: corto(`${v.termino}: ${v.definicion}`, 110), emoji: '', locucion: `${v.termino}: ${v.definicion}.` })) });
  }
  const imp = (datos.lo_mas_importante || []).slice(0, 4);
  if (imp.length) escenas.push({ tipo: 'recuerda', titulo: 'Recuerda', emoji: '⭐', locucion: 'Ahora, lo más importante. ¡Recuérdalo bien!', elementos: imp.map((x) => ({ texto: corto(x, 105), emoji: '', locucion: x })) });
  for (const q of test.slice(0, lim.preguntas - puestas)) escenas.push(escenaPregunta(q));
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
    if (e.tipo === 'ejemplo') {
      out.push(`${cab}\n\n**${e.pregunta}**\n\n${e.elementos.map((x, i) => `${i + 1}. **${x.texto}**${x.locucion && x.locucion !== x.texto ? `: ${x.locucion}` : ''}`).join('\n')}${e.respuesta ? `\n\n> **Resultado:** ${e.respuesta}. ${e.locucion_respuesta}` : ''}`);
      continue;
    }
    if (e.tipo === 'comparar' || e.tipo === 'error') {
      const iz = e.elementos.filter((x) => x.lado !== 'derecha'); const de = e.elementos.filter((x) => x.lado === 'derecha');
      const filas = Array.from({ length: Math.max(iz.length, de.length) }, (_, i) => `| ${iz[i] ? iz[i].texto : ''} | ${de[i] ? de[i].texto : ''} |`);
      out.push(`${cab}\n\n| ${e.encabezados[0]} | ${e.encabezados[1]} |\n|---|---|\n${filas.join('\n')}\n\n${e.elementos.filter((x) => x.locucion && x.locucion !== x.texto).map((x) => `- ${x.locucion}`).join('\n')}`);
      continue;
    }
    const lista = e.elementos.map((x, i) => `${e.tipo === 'pasos' ? `${i + 1}.` : '-'} **${x.texto}**${x.locucion && x.locucion !== x.texto ? `: ${x.locucion}` : ''}`).join('\n');
    out.push(e.tipo === 'recuerda' ? `${cab}\n\n${e.elementos.map((x) => `> **Recuerda:** ${x.locucion || x.texto}`).join('\n>\n')}` : `${cab}\n\n${e.locucion ? e.locucion + '\n\n' : ''}${lista}`);
  }
  return out.join('\n\n');
}

module.exports = { ESQUEMA_GUION, TIPOS_ESCENA, DURACIONES, systemPromptGuion, peticionGuion, limpiarGuion, guionSinIA, guionAMarkdown, textoParaVoz, sinEmojis, primerEmoji, emojiPara };
