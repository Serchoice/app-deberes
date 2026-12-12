// Resumen SIN IA para libros de inglés (p. ej. GO FAR!). Un libro de idiomas no
// se resume eligiendo frases: se hace una ficha de la unidad con de qué trata,
// las lecciones, la gramática (explicada en castellano), el vocabulario, frases
// modelo y preguntas para practicar. Todo sale del texto leído de las páginas.

const STOP_EN = new Set('the a an and or but to of in on at for with from by is are was were be been am i you he she it we they my your his her its our their me him us them this that these those there here what which who whose when where why how do does did have has had not no yes can will would should could so as if then than too very all some any'.split(' '));
const STOP_ES = new Set('el la los las un una unos unas de del al y o que en es son por para con no se su sus lo le les como más pero muy ya este esta estos estas ese esa hay ser está están'.split(' '));
const INSTRUCCION = /^(?:then,?\s*)?(listen|read|look|watch|copy|guess|talk|answer|think|classify|play in|match|say|find|discuss|write|work|ask|choose|complete|draw|sing|point|repeat|check|correct|circle|tick|number|order|look at|before you|after you|share)\b/i;
const VERBOS = 'do go play meet visit walk practise practice read watch have make ride help listen get eat cook clean wash tidy take ski swim skate dance sing paint draw write ride fly drive learn study'.split(' ');

const DUDOSA = '\u2061';
const limpio = (t) => String(t || '').split(DUDOSA).join('');
const tokens = (s) => String(s).toLowerCase().match(/[a-záéíóúñü']+/g) || [];

// ¿El texto está en inglés? (por las palabras más corrientes de cada idioma)
function esIngles(texto) {
  const ws = tokens(texto);
  let en = 0; let es = 0;
  for (const w of ws) { if (STOP_EN.has(w)) en++; if (STOP_ES.has(w)) es++; }
  return ws.length >= 20 && en > es * 1.5 && en / ws.length > 0.08;
}

// Limpieza de una línea leída por OCR: numeración, símbolos sueltos y basura al final.
function limpiarLinea(l) {
  // «| never get up», «1do it»: el OCR lee la «I» como | o 1.
  let t = String(l).replace(/(^|\s)[|1](\s*)(?=[a-z]{2,})/g, (m, a) => `${a}I `);
  t = t.replace(/[|»«•·+=~_{}\[\]<>\\/]+/g, ' ').replace(/\s+/g, ' ').trim();
  t = t.replace(/^(\d{1,2}[.)]?\s+)+/, '');
  // fuera fichas sueltas sin letras o de una letra (salvo I / a)
  const ws = t.split(' ').filter((w) => /[A-Za-z]{2,}|^(I|a|A)[.,!?]?$/.test(w) || /^\d{1,2}[:.]\d{2}$/.test(w));
  return ws.join(' ').trim();
}
const palabraReal = (w) => /^[A-Za-z][A-Za-z'’-]*[.,!?:;]?$/.test(w) && (w.replace(/[^A-Za-z]/g, '').length >= 2 || /^(I|a|A)$/.test(w.replace(/[.,!?]/g, '')));
function calidad(s) { const ws = s.split(/\s+/).filter(Boolean); return ws.length ? ws.filter(palabraReal).length / ws.length : 0; }

// Frases completas y bien leídas. Las que tienen alguna palabra dudosa del OCR se descartan.
const INICIO_PREGUNTA = /\b(What|Where|Why|How|Who|When|Which|Whose|Can|Could|Do|Does|Did|Is|Are|Was|Were|Have|Has|Will|Would|Should)\b/g;
function frasesIngles(texto, { conDudosas = false, estricto = true } = {}) {
  const out = [];
  for (const par of String(texto).split(/\n\s*\n/)) {
    // Cada línea numerada («1 Alfie usually...») es una frase aparte.
    const trozos = []; let actual = [];
    for (const l of par.split('\n')) {
      if (/^\s*\d{1,2}[.)]?\s+[^A-Za-z]*[A-Z]/.test(limpio(l)) && actual.length) { trozos.push(actual); actual = []; }
      actual.push(l);
    }
    if (actual.length) trozos.push(actual);
    for (const t of trozos) {
      const unido = t.map(limpiarLinea).filter(Boolean).join(' ');
      for (const f0 of unido.split(/(?<=[.!?])\s+/)) {
        let f = f0.trim();
        if (/\?$/.test(f)) { // pregunta: desde su primera palabra interrogativa
          const ms = [...f.matchAll(INICIO_PREGUNTA)]; const m = ms[ms.length - 1];
          if (m && m.index > 0 && ms.length) { const prev = ms.filter((x) => x.index < m.index); f = f.slice((prev.length && m.index - prev[prev.length - 1].index < 25 ? prev[prev.length - 1] : m).index); }
        }
        if (!conDudosas && f.includes(DUDOSA)) continue;
        f = limpio(f);
        const ws = f.split(/\s+/); const n = ws.length;
        if (n < 3 || n > 20 || !/^[A-Z¿"“']/.test(f) || !/[.!?]$/.test(f) || calidad(f) < 0.92) continue;
        if (ws.filter((w) => w.length >= 2 && w === w.toUpperCase() && /[A-Z]/.test(w) && w !== 'TV').length >= 2) continue;
        if (/^student\b/i.test(f)) continue;
        if (!estricto) { out.push(f); continue; }
        // Palabra repetida («Ellen Ellen») o un sujeto que aparece de golpe («for three she rides»): columnas mezcladas.
        if (/\b(\w+),? \1\b/i.test(f) || /\b(\w+ \w+) \1\b/i.test(f)) continue;
        if (/\b(?!and|but|because|when|then|so|that|if|or|where|while|what|who|how|why|after|before)[a-z]+ (he|she|they|we)\b/.test(f)) continue;
        // Dos columnas mezcladas: una palabra corriente con mayúscula a mitad de frase («In the After work»).
        const dic = require('./corrector').diccionario();
        const NOMBRES = /^(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)$/;
        if (ws.slice(1).some((w, i) => /^[A-Z][a-z]+/.test(w) && !NOMBRES.test(w.replace(/[^A-Za-z]/g, '')) && dic.has(w.replace(/[^A-Za-z']/g, '').toLowerCase()) && !/[.,:;!?]$/.test(ws[i]) && !/^(I|I'm|I've|I'll|I'd|Mr|Mrs|Ms|TV|English)$/.test(w.replace(/[.,!?]/g, '')))) continue;
        // Palabras que no existen (OCR) y no parecen nombres propios.
        if (ws.some((w) => { const k = w.replace(/[^A-Za-z']/g, ''); return k.length >= 3 && /^[a-z]/.test(k) && !dic.has(k.toLowerCase()); })) continue;
        if (/\?$/.test(f) && !/^(What|Where|Why|How|Who|When|Which|Whose|Can|Could|Do|Does|Did|Is|Are|Was|Were|Have|Has|Will|Would|Should)\b/.test(f)) continue;
        out.push(f);
      }
    }
  }
  return [...new Set(out)];
}
function palabrasDudosas(marcado) {
  const dud = new Set(); const buenas = new Set();
  for (const w of String(marcado).split(/\s+/)) {
    const t = limpio(w).toLowerCase().replace(/[^a-z']/g, '');
    if (!t) continue;
    if (w.startsWith(DUDOSA)) dud.add(t); else buenas.add(t);
  }
  return new Set([...dud].filter((w) => !buenas.has(w)));
}

// Gramática habitual en 5º-6º de Primaria, con su explicación en castellano.
const GRAMATICA = [
  { id: 'frecuencia', re: /\b(always|usually|often|sometimes|hardly ever|never)\b/gi, min: 4,
    titulo: 'Adverbios de frecuencia (Adverbs of frequency)',
    explica: 'Dicen **con qué frecuencia** hacemos algo. Van **delante del verbo** (*I usually get up at eight*), pero **detrás de *be*** (*She is always happy*).',
    tabla: [['always', 'siempre'], ['usually', 'normalmente'], ['often', 'a menudo'], ['sometimes', 'a veces'], ['hardly ever', 'casi nunca'], ['never', 'nunca']] },
  { id: 'presente', re: /\b(he|she|it)\s+(\w+s)\b|\b(does|doesn't)\b/gi, min: 5,
    titulo: 'Presente simple (Present simple)',
    explica: 'Sirve para **rutinas y costumbres**. Con *he, she, it* el verbo lleva **-s** (*she plays, he watches*). Para negar y preguntar se usa ***do / does*** (*Does he play? He doesn\'t play*).' },
  { id: 'continuo', re: /\b(am|is|are|'m|'s|'re)\s+\w+ing\b/gi, min: 3,
    titulo: 'Presente continuo (Present continuous)',
    explica: 'Para lo que está pasando **ahora mismo**: ***am / is / are* + verbo con -ing** (*She is playing the guitar*).' },
  { id: 'pasado', re: /\b(was|were|wasn't|weren't|did|didn't|\w{3,}ed)\b/gi, min: 6,
    titulo: 'Pasado simple (Past simple)',
    explica: 'Para cosas **terminadas en el pasado**. Los verbos regulares añaden **-ed** (*played*); *be* pasa a ***was / were***; para negar y preguntar, ***did*** (*Did you go? I didn\'t go*).' },
  { id: 'comparativos', re: /\b\w+er than\b|\bmore \w+ than\b|\bthe \w+est\b|\bthe most \w+/gi, min: 2,
    titulo: 'Comparativos y superlativos',
    explica: 'Para comparar: **-er than** o **more ... than** (*taller than, more interesting than*). Para «el que más»: **the -est** o **the most ...** (*the tallest, the most beautiful*).' },
  { id: 'can', re: /\b(can|can't|cannot)\b/gi, min: 3,
    titulo: 'Can / can\'t',
    explica: '***can*** = poder o saber hacer algo; ***can\'t*** = no poder. El verbo que sigue va sin *to* (*I can swim*).' },
  { id: 'haygot', re: /\b(there is|there are|there's|have got|has got|haven't got|hasn't got)\b/gi, min: 3,
    titulo: 'There is / there are · have got',
    explica: '***There is*** (singular) / ***there are*** (plural) = hay. ***Have got / has got*** = tener (*She has got a dog*).' },
  { id: 'futuro', re: /\b(going to|will|won't)\b/gi, min: 3,
    titulo: 'Futuro (going to / will)',
    explica: '***be going to*** para planes (*I\'m going to visit my granny*). ***will*** para predicciones o decisiones del momento (*It will rain*).' },
  { id: 'obligacion', re: /\b(must|mustn't|should|shouldn't|have to|has to)\b/gi, min: 3,
    titulo: 'Obligación y consejo',
    explica: '***must / have to*** = tener que; ***mustn\'t*** = no se debe; ***should*** = deberías (consejo).' },
  { id: 'cantidad', re: /\b(some|any|much|many|a lot of|how much|how many)\b/gi, min: 4,
    titulo: 'Cantidades (some, any, much, many)',
    explica: '***some*** en frases afirmativas, ***any*** en negativas y preguntas. ***many*** con cosas que se cuentan, ***much*** con las que no.' },
];

function gramatica(texto, frases) {
  const out = [];
  for (const g of GRAMATICA) {
    const n = (String(texto).match(g.re) || []).length;
    if (n < g.min) continue;
    g.re.lastIndex = 0;
    const ejemplos = frases.filter((f) => { g.re.lastIndex = 0; return g.re.test(f) && !INSTRUCCION.test(f) && !/\?$/.test(f); }).slice(0, 4);
    g.re.lastIndex = 0;
    if (!ejemplos.length && !g.tabla) continue; // sin ejemplos claros, no se afirma que el tema trate de esto
    out.push({ ...g, veces: n, ejemplos });
  }
  return out.sort((a, b) => b.veces - a.veces).slice(0, 3);
}

// Lecciones: el pie de página dice «Lesson 1 · Weekend activities vocabulary».
function lecciones(texto) {
  const vistas = new Map();
  for (const l of String(texto).split('\n')) {
    const m = l.match(/lesson\s*(\d+)/i);
    if (!m) continue;
    const tema = limpiarLinea(l.replace(/lesson\s*\d+/i, ' ').replace(/\b\d{1,3}\b/g, ' ')).replace(/\s*[.:,;-]+\s*$/, '');
    const partes = tema.split(/\s{2,}|\s(?=[A-Z][a-z]+ [a-z]+.*:)/).filter((p) => calidad(p) >= 0.8 && p.split(' ').length >= 2);
    if (partes.length && !vistas.has(m[1])) vistas.set(m[1], partes[0]);
  }
  return [...vistas.entries()].sort((a, b) => a[0] - b[0]).map(([n, tema]) => ({ n: Number(n), tema }));
}

// Vocabulario: lo que el libro resalta (las «etiquetas» de colores) partido en expresiones.
function vocabulario(destacados, texto, dudosas = new Set()) {
  const items = [];
  const add = (x, suelta = false) => {
    const t = x.replace(/[^A-Za-z' -]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    const ws = t.split(' ');
    if (!t || ws.length > 4 || calidad(t) < 1 || ws.some((w) => dudosas.has(w))) return;
    if (ws.length === 1 && !suelta) return; // una palabra suelta resaltada suele ser un trozo
    if (STOP_EN.has(ws[0]) || STOP_EN.has(ws[ws.length - 1]) || /^(but|and|or|after|before|then|so)$/.test(ws[0]) || INSTRUCCION.test(t)) return;
    if (ws.length === 1 && (t.length < 4 || STOP_EN.has(t))) return;
    if (GRAMATICA[0].re.test(t)) { GRAMATICA[0].re.lastIndex = 0; return; }
    GRAMATICA[0].re.lastIndex = 0;
    if (!items.includes(t)) items.push(t);
  };
  for (const d of destacados || []) {
    if (!(d.motivos || []).some((m) => ['resaltado', 'color', 'negrita', 'recuadro'].includes(m))) continue;
    if (INSTRUCCION.test(d.texto.trim()) || /[.!?]$/.test(d.texto.trim()) && d.texto.split(' ').length > 3) continue;
    // «do the shopping go to training meet friends» → do the shopping / go to training / meet friends
    const ws = d.texto.split(/\s+/); let actual = [];
    for (const w of ws) {
      if (VERBOS.includes(w.toLowerCase()) && actual.length) { add(actual.join(' ')); actual = []; }
      actual.push(w);
    }
    if (actual.length) add(actual.join(' '));
  }
  // Si el libro no resalta nada, las palabras que más se repiten.
  if (items.length < 5) {
    const fr = new Map();
    for (const w of tokens(texto)) if (w.length >= 4 && !STOP_EN.has(w)) fr.set(w, (fr.get(w) || 0) + 1);
    [...fr.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 15).forEach(([w]) => add(w, true));
  }
  return items.slice(0, 24);
}

function fichaIngles(textosMarcados, destacados = [], { titulo: tituloDef = '' } = {}) {
  const marcado = require('./corrector').corregirTexto(textosMarcados.join('\n\n'));
  const texto = limpio(marcado);
  const frases = frasesIngles(marcado);
  const temaTodas = frasesIngles(marcado, { conDudosas: true, estricto: false });
  const tema = temaTodas.filter((f) => /\b(this unit|this lesson|we learn|we use|we talk about)\b/i.test(f) && !/\?$/.test(f)).slice(0, 2);
  const lecs = lecciones(texto);
  const gram = gramatica(texto, frases);
  const C = require('./corrector');
  const vocab = vocabulario((destacados || []).map((d) => ({ ...d, texto: limpio(C.corregirTexto(d.texto)) })), texto, palabrasDudosas(marcado));
  const preguntas = frases.filter((f) => /\?$/.test(f) && !INSTRUCCION.test(f)).slice(0, 10);
  const actividades = [...new Set(frases.filter((f) => INSTRUCCION.test(f) && f.split(' ').length <= 9).map((f) => f.replace(/^then,?\s*/i, '')).map((f) => f.charAt(0).toUpperCase() + f.slice(1)))].slice(0, 8);
  const usadas = new Set([...tema, ...preguntas, ...gram.flatMap((g) => g.ejemplos)]);
  const modelo = frases.filter((f) => !usadas.has(f) && !INSTRUCCION.test(f) && !/\?$/.test(f) && f.split(' ').length >= 4).slice(0, 12);
  if (!tema.length && !lecs.length && !gram.length && vocab.length < 4 && frases.length < 4) return null;

  const md = [];
  if (tema.length) md.push('## De qué trata la unidad', '', ...tema.map((f) => `> ${f}`), '');
  if (lecs.length >= 2) md.push('## Lecciones', '', '| Lección | Tema |', '|---|---|', ...lecs.map((l) => `| ${l.n} | ${l.tema} |`), '');
  for (const g of gram) {
    md.push(`## Gramática: ${g.titulo}`, '', g.explica, '');
    if (g.tabla) md.push('| Inglés | Español |', '|---|---|', ...g.tabla.map(([a, b]) => `| **${a}** | ${b} |`), '');
    if (g.ejemplos.length) md.push('*Ejemplos del libro:*', '', ...g.ejemplos.map((f) => `- ${f}`), '');
  }
  if (vocab.length) md.push('## Vocabulario de la unidad', '', vocab.map((v) => `**${v}**`).join(' · '), '', '> **Recuerda:** busca en el diccionario las palabras que no sepas y escríbelas en tu cuaderno con su traducción.', '');
  if (modelo.length) md.push('## Frases modelo', '', ...modelo.map((f) => `- ${f}`), '');
  if (preguntas.length) md.push('## Preguntas del libro para practicar', '', 'Contéstalas en voz alta o en tu cuaderno, en inglés:', '', ...preguntas.map((f) => `- ${f}`), '');
  if (actividades.length) md.push('## Actividades que hace el libro', '', ...actividades.map((f) => `- ${f}`), '');

  const importante = [
    ...tema.slice(0, 1),
    ...gram.map((g) => `${g.titulo}${g.tabla ? `: ${g.tabla.map(([a, b]) => `${a} (${b})`).join(', ')}` : ''}.`),
    ...(vocab.length ? [`Vocabulario: ${vocab.slice(0, 8).join(', ')}.`] : []),
  ].slice(0, 6);
  const sobre = (tema.join(' ').match(/learn about ([^.]+)/i) || [])[1];
  const tituloU = sobre ? `Inglés: ${sobre.trim()}` : lecs.length ? `Inglés: ${lecs[0].tema.replace(/\s*vocabulary$/i, '')}` : tituloDef || 'Inglés: ficha de la unidad';
  const esquema = [
    ...(lecs.length >= 2 ? [{ idea: 'Lecciones', subideas: lecs.map((l) => `Lesson ${l.n}: ${l.tema}`) }] : []),
    ...gram.map((g) => ({ idea: g.titulo, subideas: g.tabla ? g.tabla.map(([a, b]) => `${a} = ${b}`) : g.ejemplos.slice(0, 3) })),
    ...(vocab.length ? [{ idea: 'Vocabulario', subideas: vocab.slice(0, 12) }] : []),
  ];
  return { titulo: tituloU, contenido_markdown: md.join('\n').trim(), lo_mas_importante: importante, esquema, vocabulario: (gram[0] && gram[0].tabla ? gram[0].tabla : []).map(([a, b]) => ({ termino: a, definicion: b })), frases };
}

module.exports = { palabrasDudosas, esIngles, fichaIngles, frasesIngles, limpiarLinea, lecciones, vocabulario, gramatica };
