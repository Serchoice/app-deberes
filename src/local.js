// Generador de material SIN IA (gratis y sin conexión).
// Usa técnicas clásicas: frecuencia de palabras para elegir las frases más
// importantes, títulos del texto para el esquema, patrones «X es…» para el
// vocabulario, y preguntas de huecos, verdadero/falso y tipo test hechas a
// partir de las frases del propio texto. Devuelve el mismo formato que la IA.

const STOP = new Set(`a al algo algun alguna algunas alguno algunos ante antes aquel aquella aquellas aquello aquellos aqui asi aun aunque bajo bien cada casi como con contra cual cuales cuando cuanto de del desde donde dos e el ella ellas ello ellos en entre era eran es esa esas ese eso esos esta estaba estan estar estas este esto estos fue fueron ha habia han hasta hay la las le les lo los mas me mi mientras muy nada ni no nos nosotros o otra otras otro otros para pero poco por porque que quien quienes se sea segun ser si sido sin sobre son su sus tambien tan tanto te tiene tienen todo todos tu tus un una unas uno unos y ya yo puede pueden hace hacen asi cual cuales mismo misma mismos mismas dentro fuera tras vez veces cosas cosa parte partes forma formas tipo tipos ejemplo ejemplos actividad actividades pagina unidad tema
the of and to in is are was were be been a an that this these those it its for on with as by at from or not but have has had do does did can will would should could which who whom what when where why how all any some more most other such no nor only own same so than too very just also into out up down over under again then once there here their they them he she his her we our you your i me my`.split(/\s+/));

const quitaTildes = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const norm = (s) => quitaTildes(String(s).toLowerCase());

// Generador pseudoaleatorio con semilla, para que un mismo material dé siempre
// el mismo resultado salvo que se pida otra variante.
const Ingles = require('./ingles');

function rng(semilla) {
  let x = semilla >>> 0 || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
function barajar(arr, r) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

// ---------------- Análisis del texto ----------------
function limpiarTexto(t) {
  return String(t || '')
    .replace(/\r/g, '')
    .replace(/[ \t ]+/g, ' ')
    .replace(/(\w)-\n(\w)/g, '$1$2') // palabras cortadas con guion al final de línea
    .replace(/[•▪●■◦·]\s*/g, '\n• ')
    .split('\n').map((l) => l.trim()).join('\n');
}

function esTitulo(l, siguiente) {
  if (!l || l.length > 70 || l.length < 3) return false;
  if (/[.,;:]$/.test(l)) return false;
  if (/^•/.test(l)) return false;
  const palabras = l.split(/\s+/);
  if (palabras.length > 9) return false;
  if (/^(\d+(\.\d+)*[.)]?|[IVX]+\.|tema|unidad|lecci[oó]n|cap[ií]tulo)\s/i.test(l)) return true;
  if (l === l.toUpperCase() && /[A-ZÁÉÍÓÚÑ]{3}/.test(l)) return true;
  // línea corta en mayúscula inicial seguida de un párrafo largo
  return /^[A-ZÁÉÍÓÚÑ¿¡]/.test(l) && !!siguiente && siguiente.length > 60 && palabras.length <= 6;
}

function aTitulo(l) {
  let t = l.replace(/^(\d+(\.\d+)*[.)]?|[IVX]+\.)\s*/, '').trim();
  if (t === t.toUpperCase()) t = (t.charAt(0) + t.slice(1).toLowerCase()).replace(/([.:] )(\p{Ll})/gu, (m, a, b) => a + b.toUpperCase());
  return t;
}

// Separa en secciones { titulo, parrafos: [texto] }
function secciones(texto) {
  const lineas = limpiarTexto(texto).split('\n');
  const out = []; let actual = { titulo: '', parrafos: [] }; let par = '';
  const cerrarPar = () => { if (par.trim()) actual.parrafos.push(par.trim()); par = ''; };
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i];
    if (!l) { cerrarPar(); continue; }
    if (esTitulo(l, lineas[i + 1] || lineas[i + 2])) {
      cerrarPar();
      if (actual.titulo || actual.parrafos.length) out.push(actual);
      actual = { titulo: aTitulo(l), parrafos: [] };
      continue;
    }
    if (/^•/.test(l)) { cerrarPar(); par = l.replace(/^•\s*/, ''); cerrarPar(); continue; }
    par += (par ? ' ' : '') + l;
    if (/[.!?]$/.test(l) && par.length > 400) cerrarPar();
  }
  cerrarPar();
  if (actual.titulo || actual.parrafos.length) out.push(actual);
  const res = out.filter((s) => s.parrafos.join(' ').length > 20);
  res.primerTitulo = (out.find((s) => s.titulo) || {}).titulo || '';
  return res;
}

function frases(parrafo) {
  return (parrafo.match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) || [])
    .map((f) => f.trim())
    .filter((f) => f.split(/\s+/).length >= 4);
}

function palabras(f) {
  return (f.match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ0-9]+/g) || []);
}

function frecuencias(todas) {
  const fr = new Map();
  for (const f of todas) {
    for (const w of palabras(f)) {
      const n = norm(w);
      if (n.length < 4 || STOP.has(n) || /^\d+$/.test(n)) continue;
      fr.set(n, (fr.get(n) || 0) + 1);
    }
  }
  return fr;
}

function puntuar(f, fr, posicion) {
  const ws = palabras(f).map(norm).filter((w) => w.length >= 4 && !STOP.has(w));
  if (!ws.length) return 0;
  const s = ws.reduce((a, w) => a + (fr.get(w) || 0), 0) / Math.sqrt(ws.length + 2);
  const bonus = posicion === 0 ? 1.3 : 1;
  const def = /\b(es|son|se llama|se denomina|consiste|significa|sirve para)\b/i.test(f) ? 1.25 : 1;
  return s * bonus * def;
}

// Términos clave: palabras frecuentes y nombres propios (en su forma original).
const DETERMINANTES = new Set(['el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'del', 'al', 'su', 'sus', 'este', 'esta', 'estos', 'estas', 'the', 'a', 'an', 'my', 'your']);

function terminosClave(todas, fr, max = 40) {
  const formas = new Map(); const sustantivos = new Set(); const generos = new Map();
  for (const f of todas) {
    const ws = palabras(f);
    ws.forEach((w, i) => {
      if (i > 0 && DETERMINANTES.has(norm(ws[i - 1]))) {
        sustantivos.add(norm(w));
        const d = norm(ws[i - 1]);
        if (/^(la|las|una|unas)$/.test(d)) generos.set(norm(w), 'f'); else if (/^(el|los|un|unos|del|al)$/.test(d)) generos.set(norm(w), 'm');
      }
    });
    for (const w of ws) {
      const n = norm(w);
      if (!fr.has(n)) continue;
      if (!formas.has(n)) formas.set(n, new Map());
      const m = formas.get(n); m.set(w, (m.get(w) || 0) + 1);
    }
  }
  return [...fr.entries()].filter(([, c]) => c >= 1).sort((a, b) => b[1] - a[1]).slice(0, max)
    .map(([n, c]) => {
      const variantes = [...formas.get(n).entries()].sort((a, b) => b[1] - a[1]);
      const minus = variantes.find(([w]) => w === w.toLowerCase());
      return { norma: n, forma: (minus || variantes[0])[0], veces: c, sustantivo: sustantivos.has(n), genero: generos.get(n) || null };
    });
}

function definiciones(todas) {
  const out = []; const vistos = new Set();
  const re = /^(?:(?:el|la|los|las|un|una)\s+)?([A-Za-zÁÉÍÓÚÜÑáéíóúüñ][\wÁÉÍÓÚÜÑáéíóúüñ ]{1,40}?)\s+(es|son|se llama|se llaman|se denomina|se denominan|consiste en|significa)\s+(.{8,180}?)[.!?]?$/i;
  for (const f of todas) {
    const m = f.match(re);
    if (!m) continue;
    const termino = m[1].trim();
    if (termino.split(/\s+/).length > 4 || STOP.has(norm(termino))) continue;
    const k = norm(termino);
    if (vistos.has(k)) continue;
    vistos.add(k);
    let def = m[3].trim();
    if (/^se /i.test(m[2])) def = `Se llama así a: ${def}`;
    out.push({ termino: termino.charAt(0).toUpperCase() + termino.slice(1), definicion: def.charAt(0).toUpperCase() + def.slice(1), frase: f });
  }
  return out;
}

function acortar(f, max = 130) {
  if (f.length <= max) return f;
  const corte = f.slice(0, max);
  const i = Math.max(corte.lastIndexOf(','), corte.lastIndexOf(';'), corte.lastIndexOf(' y '));
  return (i > 50 ? corte.slice(0, i) : corte.slice(0, corte.lastIndexOf(' '))) + '…';
}

// ---------------- Lo destacado (color, recuadros, «Recuerda»…) ----------------
const PESO_DEST = { aviso: 1, recuadro: 0.9, resaltado: 0.9, color: 0.8, negrita: 0.5, ejemplo: 0.5, vineta: 0.4, repetido: 0.3, ejercicio: 0 };
const AVISO = /^(recuerda|importante|muy importante|f[ií]jate|atenci[oó]n|ten en cuenta|ojo|no olvides|aprende|para recordar|remember|important|note)\s*[:!.,]\s*/i;
const contenido = (t) => palabras(t).map(norm).filter((w) => w.length >= 3 && !STOP.has(w));

function prepararDestacados(destacados) {
  const frasesD = []; const terminos = new Set();
  for (const d of destacados || []) {
    const motivos = d.motivos || [d.motivo];
    if (motivos.length === 1 && motivos[0] === 'ejercicio') continue;
    const ws = contenido(d.texto);
    if (!ws.length) continue;
    const peso = Math.min(1.6, motivos.reduce((a, m) => a + (PESO_DEST[m] || 0.3), 0));
    if (palabras(d.texto).length <= 3) ws.filter((w) => w.length >= 4).forEach((w) => terminos.add(w));
    else frasesD.push({ ws: new Set(ws), peso, d });
  }
  return { frasesD, terminos };
}

// ¿Cuánto coincide una frase del texto con una parte destacada? (0 a 1)
function coincidencia(wsFrase, wsDest) {
  if (!wsFrase.length || !wsDest.size) return 0;
  const comunes = wsFrase.filter((w) => wsDest.has(w)).length;
  return Math.max(comunes / wsFrase.length, comunes / wsDest.size * (wsDest.size <= wsFrase.length ? 1 : 0.8));
}

function analizar(texto, destacados = []) {
  const secs = secciones(texto);
  const todas = secs.flatMap((s) => s.parrafos.flatMap(frases));
  const { frasesD, terminos: claves } = prepararDestacados(destacados);
  const fr = frecuencias(todas);
  // Las palabras destacadas (negrita, color…) cuentan como más importantes.
  for (const w of claves) if (fr.has(w)) fr.set(w, fr.get(w) + 3);
  const terminos = terminosClave(todas, fr);
  const puntuadas = [];
  secs.forEach((s, si) => s.parrafos.forEach((p) => frases(p).forEach((f0, fi) => {
    // «Recuerda: X» → «X» (el aviso ya hace que la frase cuente más).
    const aviso = AVISO.test(f0) && f0.replace(AVISO, '').split(/\s+/).length >= 4;
    const f = aviso ? capital(f0.replace(AVISO, '')) : f0;
    let score = puntuar(f, fr, fi) * (aviso ? 1.8 : 1);
    const ws = contenido(f);
    // Frase destacada por el libro: vale mucho más.
    let mejor = 0; let peso = 0;
    for (const fd of frasesD) { const c = coincidencia(ws, fd.ws); if (c > mejor) { mejor = c; peso = fd.peso; } }
    const destacada = mejor >= 0.6 || aviso;
    if (destacada) score *= 1.6 + peso;
    const nClaves = ws.filter((w) => claves.has(w)).length;
    if (nClaves) score *= Math.min(1.6, 1 + nClaves * 0.2);
    puntuadas.push({ f, si, score, orden: puntuadas.length, destacada });
  })));
  return { secs, todas, fr, terminos, puntuadas, defs: definiciones(todas), claves, frasesD, destacados: destacados || [] };
}

// Lista «Lo más importante»: lo que el libro destaca (o, si no hay nada
// destacado, las frases con más peso del texto).
function loMasImportante(A, { infantil = false, max = 7 } = {}) {
  const out = []; const vistas = new Set();
  const add = (t) => {
    const k = norm(t).replace(/[^a-z0-9ñ ]/g, '').trim();
    if (!k || vistas.has(k) || out.length >= max) return;
    vistas.add(k); out.push(infantil ? simplificar(t) : t);
  };
  const destacadas = A.puntuadas.filter((p) => p.destacada).sort((a, b) => b.score - a.score);
  destacadas.slice(0, max - 1).sort((a, b) => a.orden - b.orden).forEach((p) => add(acortar(p.f, 170)));
  // Partes destacadas que no están como frase en el texto (p. ej. de un recuadro).
  for (const fd of A.frasesD.slice().sort((a, b) => b.peso - a.peso)) {
    if (out.length >= max - 1) break;
    const n = palabras(fd.d.texto).length;
    if (n < 4 || n > 40) continue;
    if (A.puntuadas.some((p) => p.destacada && coincidencia(contenido(p.f), fd.ws) >= 0.6)) continue;
    add(acortar(fd.d.texto.replace(/\s*[.;:]?$/, '.'), 170));
  }
  const ejercicio = A.destacados.find((d) => (d.motivos || []).includes('ejercicio'));
  if (ejercicio) add(`Practica bien este tipo de ejercicio, que se repite mucho: «${ejercicio.texto}».`);
  if (out.length < 4) {
    A.puntuadas.slice().sort((a, b) => b.score - a.score).slice(0, 8).sort((a, b) => a.orden - b.orden)
      .forEach((p) => { if (out.length < 5) add(acortar(p.f, 170)); });
  }
  return out;
}

// ---------------- Lenguaje fácil (modo infantil) ----------------
const FACIL = [
  [/\bse denomina\b/gi, 'se llama'], [/\bse denominan\b/gi, 'se llaman'], [/\bconstituye\b/gi, 'es'], [/\bconstituyen\b/gi, 'son'],
  [/\bposee\b/gi, 'tiene'], [/\bposeen\b/gi, 'tienen'], [/\brealizar\b/gi, 'hacer'], [/\befectuar\b/gi, 'hacer'],
  [/\bobtener\b/gi, 'conseguir'], [/\butilizar\b/gi, 'usar'], [/\butilizan\b/gi, 'usan'], [/\butiliza\b/gi, 'usa'],
  [/\bmediante\b/gi, 'con'], [/\bdebido a\b/gi, 'por'], [/\bsin embargo\b/gi, 'pero'], [/\bno obstante\b/gi, 'pero'],
  [/\basimismo\b/gi, 'también'], [/\bpor consiguiente\b/gi, 'por eso'], [/\baproximadamente\b/gi, 'más o menos'],
  [/\bse manifiesta\b/gi, 'se nota'], [/\bpresentarse\b/gi, 'aparecer'], [/\bfinalidad\b/gi, 'objetivo'],
];
function capital(f) { return f.charAt(0).toUpperCase() + f.slice(1); }
function simplificar(f) {
  let t = f.replace(/\s*\([^)]*\)/g, '');
  for (const [re, nuevo] of FACIL) t = t.replace(re, (m) => (m[0] === m[0].toUpperCase() ? capital(nuevo) : nuevo));
  // Frases largas: se cortan en dos por una coma o un punto y coma.
  const ws = t.split(/\s+/);
  if (ws.length > 15) {
    const m = t.slice(30).match(/[,;]\s+/);
    if (m) {
      const i = 30 + m.index;
      const a = t.slice(0, i).trim(); let b = t.slice(i + m[0].length).trim();
      b = b.replace(/^(y|que|pero)\s+/i, (x) => (/^y/i.test(x) ? 'Además, ' : /^pero/i.test(x) ? 'Pero ' : ''));
      const subordinada = /^(como|cuando|donde|aunque|porque|si|mientras|para|sobre|entre|desde|hasta|el|la|los|las|un|una|de|del|en|a)\b/i.test(b);
      if (!subordinada && a.split(/\s+/).length >= 4 && b.split(/\s+/).length >= 4) return `${a}. ${capital(b)}`;
    }
  }
  return t;
}

// ---------------- Resumen y esquema ----------------
function resumir(A, perfil, infantil, detalle = false) {
  const pequeño = infantil || (perfil.edad || 12) <= 10;
  const maxPorSec = detalle ? 8 : infantil ? 5 : pequeño ? 3 : 4;
  const secs = A.secs.length ? A.secs : [{ titulo: '', parrafos: [A.todas.join(' ')] }];
  // Si no hay títulos y el texto es largo, se divide en partes de igual tamaño.
  let grupos = secs.map((s, i) => ({ titulo: s.titulo, idx: [i] }));
  if (secs.length === 1 && A.puntuadas.length > 14) {
    const partes = Math.min(5, Math.ceil(A.puntuadas.length / 10));
    grupos = Array.from({ length: partes }, (_, i) => ({ titulo: '', rango: [Math.floor((i * A.puntuadas.length) / partes), Math.floor(((i + 1) * A.puntuadas.length) / partes)] }));
  }
  return grupos.map((g, gi) => {
    const cand = g.rango ? A.puntuadas.slice(g.rango[0], g.rango[1]) : A.puntuadas.filter((p) => g.idx.includes(p.si));
    let n = cand.length <= 2 ? cand.length : Math.max(2, Math.min(maxPorSec, Math.ceil(cand.length * (detalle ? 0.9 : infantil ? 0.7 : 0.5))));
    // Lo que el libro destaca entra siempre (con un tope para no copiar el tema entero).
    n = Math.max(n, Math.min(cand.filter((p) => p.destacada).length, maxPorSec + 2));
    const elegidas = cand.slice().sort((a, b) => b.score - a.score).slice(0, n).sort((a, b) => a.orden - b.orden);
    const clave = elegidas.slice().sort((a, b) => (b.destacada - a.destacada) || (b.score - a.score)).slice(0, 2).map((p) => acortar(p.f, 110));
    let titulo = g.titulo;
    if (!titulo) {
      const ws = cand.flatMap((p) => palabras(p.f).map(norm)).filter((w) => A.fr.has(w));
      const top = A.terminos.find((t) => ws.includes(t.norma));
      titulo = top ? `${gi + 1}. ${top.forma.charAt(0).toUpperCase() + top.forma.slice(1)}` : `Parte ${gi + 1}`;
    }
    const textoSec = infantil ? elegidas.map((p) => simplificar(p.f)).join('\n') : elegidas.map((p) => p.f).join(' ');
    return { titulo, texto: textoSec, puntos_clave: infantil ? clave.map(simplificar) : clave };
  }).filter((s) => s.texto);
}

function esquematizar(A) {
  if (A.secs.length >= 2 && A.secs.some((s) => s.titulo)) {
    return A.secs.filter((s) => s.titulo).map((s, si) => {
      const cand = A.puntuadas.filter((p) => A.secs.indexOf(s) === p.si).sort((a, b) => b.score - a.score).slice(0, 3)
        .sort((a, b) => a.orden - b.orden);
      return { idea: s.titulo, subideas: cand.map((p) => acortar(p.f, 90)) };
    });
  }
  // Sin títulos: las ideas son los términos más importantes.
  const usadas = new Set();
  return A.terminos.slice(0, 6).map((t) => {
    const p = A.puntuadas.filter((x) => !usadas.has(x.orden) && palabras(x.f).map(norm).includes(t.norma)).sort((a, b) => b.score - a.score).slice(0, 2);
    p.forEach((x) => usadas.add(x.orden));
    return { idea: t.forma.charAt(0).toUpperCase() + t.forma.slice(1), subideas: p.map((x) => acortar(x.f, 90)) };
  }).filter((e) => e.subideas.length);
}

// ---------------- Preguntas ----------------
function pistaDe(resp) {
  const r = String(resp);
  if (/^\d/.test(r)) return 'Es un número que aparece en el tema.';
  return `Empieza por «${r.charAt(0).toUpperCase()}» y tiene ${r.replace(/\s/g, '').length} letras.`;
}

function variantesAceptadas(resp) {
  const r = String(resp); const out = new Set([quitaTildes(r)]);
  if (/s$/i.test(r)) out.add(r.replace(/e?s$/i, '')); else out.add(r + 's');
  return [...out].filter((x) => x !== r);
}

function huecoEn(f, termino) {
  const re = new RegExp(`(^|[^\\wÁÉÍÓÚÜÑáéíóúüñ])(${termino.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})(?=[^\\wÁÉÍÓÚÜÑáéíóúüñ]|$)`, 'i');
  const m = f.match(re);
  if (!m) return null;
  const real = m[2];
  return { texto: f.replace(re, `$1____`), real };
}

function numerosEn(f) { return (f.match(/\b\d{1,7}(?:[.,]\d+)?\b/g) || []).filter((n) => !/^0$/.test(n)); }

function distractoresNumero(n, r) {
  const v = Number(n.replace(',', '.'));
  const set = new Set();
  const cands = [v + 1, v - 1, v * 2, Math.round(v / 2), v + 10, v - 10, v + 100, v * 10].filter((x) => x > 0 && x !== v);
  for (const c of barajar(cands, r)) { set.add(String(Number.isInteger(c) ? c : c.toFixed(1)).replace('.', n.includes(',') ? ',' : '.')); if (set.size === 3) break; }
  return [...set];
}

// Género de cada sustantivo según el artículo con el que aparece en el texto.
const FEM = new Set(['la', 'las', 'una', 'unas']); const MASC = new Set(['el', 'los', 'un', 'unos', 'del', 'al']);
function articuloAntes(f, palabra) {
  const ws = palabras(f); const i = ws.findIndex((w) => w === palabra);
  return i > 0 ? norm(ws[i - 1]) : '';
}

function distractoresTermino(t, A, r, dificultad, articulo = '') {
  const plural = /s$/i.test(t);
  let pool = A.terminos.filter((x) => x.sustantivo && x.norma !== norm(t) && !norm(t).includes(x.norma) && !x.norma.includes(norm(t)));
  const mismoNumero = pool.filter((x) => /s$/.test(x.norma) === plural);
  if (mismoNumero.length >= 3) pool = mismoNumero;
  // En difícil se eligen palabras de longitud parecida (más confusas).
  let orden = dificultad === 'dificil'
    ? pool.slice().sort((a, b) => Math.abs(a.forma.length - t.length) - Math.abs(b.forma.length - t.length))
    : barajar(pool, r);
  // Primero las que concuerdan con el artículo («las ____» → femenina), para no dar pistas.
  const g = FEM.has(articulo) ? 'f' : MASC.has(articulo) ? 'm' : null;
  if (g) orden = [...orden.filter((x) => x.genero === g), ...orden.filter((x) => !x.genero), ...orden.filter((x) => x.genero && x.genero !== g)];
  const mayus = /^[A-ZÁÉÍÓÚÑ]/.test(t);
  return orden.slice(0, 3).map((x) => (mayus ? x.forma.charAt(0).toUpperCase() + x.forma.slice(1) : x.forma));
}

const CONTRARIOS = [
  ['no renovables', 'renovables'], ['no se agotan', 'se agotan'], ['más', 'menos'], ['mayor', 'menor'], ['mayores', 'menores'],
  ['aumentan', 'disminuyen'], ['aumenta', 'disminuye'], ['siempre', 'nunca'], ['antes', 'después'], ['norte', 'sur'], ['este', 'oeste'],
  ['grande', 'pequeño'], ['grandes', 'pequeños'], ['caliente', 'frío'], ['positivo', 'negativo'], ['vertebrados', 'invertebrados'],
  ['los animales', 'las plantas'], ['unos animales', 'unas plantas'], ['sólido', 'líquido'], ['primero', 'último'], ['puede', 'no puede'], ['pueden', 'no pueden'],
];

// Crea una versión FALSA de una frase cambiando un dato. Si no se puede hacer
// de forma limpia devuelve null (y la pregunta será verdadera).
function falsear(f, A, r) {
  const nums = numerosEn(f);
  if (nums.length) { const otro = distractoresNumero(nums[0], r)[0]; if (otro) return f.replace(nums[0], otro); }
  // Si la frase es una definición, se le pone la definición de otro término.
  const d = A.defs.find((x) => x.frase === f);
  if (d) {
    const otra = barajar(A.defs.filter((x) => x !== d), r)[0];
    if (otra) {
      const m = f.match(/\s(es|son|se llama|se llaman|se denomina|se denominan|consiste en|significa)\s/i);
      const resto = otra.frase.split(/\s(?:es|son|se llama|se llaman|se denomina|se denominan|consiste en|significa)\s/i)[1];
      if (m && resto) return f.slice(0, m.index + m[0].length) + resto;
    }
  }
  // Palabras contrarias (más/menos, renovables/no renovables...).
  for (const [a, b] of barajar(CONTRARIOS, r)) {
    for (const [x, y] of [[a, b], [b, a]]) {
      const re = new RegExp(`(^|[^\\wáéíóúñ])${x}(?=[^\\wáéíóúñ]|$)`, 'i');
      if (re.test(f) && !(x === 'renovables' && /no renovables/i.test(f)) && !(x === 'se agotan' && /no se agotan/i.test(f))) {
        return capital(f.replace(re, `$1${y}`));
      }
    }
  }
  // Cambiar un sustantivo clave por otro.
  const ws = palabras(f);
  const clave = A.terminos.filter((t) => t.sustantivo && ws.some((w) => norm(w) === t.norma));
  if (clave.length) {
    const t = clave[Math.floor(r() * clave.length)];
    const real = ws.find((w) => norm(w) === t.norma);
    const otro = distractoresTermino(real, A, r, 'normal', articuloAntes(f, real))[0];
    const h = huecoEn(f, real);
    if (otro && h) return h.texto.replace('____', otro);
  }
  return null;
}

function crearJuegos(A, r, cuantos, edad) {
  const juegos = [];
  const defs = barajar(A.defs, r);
  const defsCortas = defs.filter((d) => d.termino.split(/\s+/).length <= 3);
  // Unir: términos con su significado (grupos de 4 o 5).
  for (let i = 0; i + 3 <= defsCortas.length && juegos.length < cuantos; i += 5) {
    const grupo = defsCortas.slice(i, i + 5);
    if (grupo.length < 3) break;
    juegos.push({ tipo: 'unir', enunciado: 'Une cada palabra con lo que significa.', opciones: [], respuesta_correcta: '', respuestas_aceptadas: [], pista: 'Empieza por las que tengas más claras.',
      explicacion: grupo.map((d) => `${d.termino}: ${d.definicion}`).join(' · '), pares: grupo.map((d) => ({ izquierda: d.termino, derecha: acortar(d.definicion.replace(/^Se llama así a: /, ''), 70) })), palabras: [] });
  }
  // Sopa de letras: sustantivos importantes de una palabra.
  const sopa = A.terminos.filter((t) => t.sustantivo && t.forma.length >= 4 && t.forma.length <= 10).slice(0, edad <= 10 ? 6 : 8).map((t) => t.forma);
  if (sopa.length >= 4 && juegos.length < cuantos) {
    juegos.push({ tipo: 'sopa_letras', enunciado: `Busca en la sopa de letras estas ${sopa.length} palabras del tema.`, opciones: [], respuesta_correcta: sopa.join(', '), respuestas_aceptadas: [], pista: 'Pueden ir en horizontal, en vertical o en diagonal.', explicacion: 'Son palabras clave del tema.', pares: [], palabras: sopa });
  }
  // Completar palabra (con su definición como pista) y ordenar frase.
  const unaPalabra = defs.filter((d) => !/\s/.test(d.termino) && d.termino.length >= 4);
  const cortas = barajar(A.puntuadas.filter((p) => { const n = p.f.split(/\s+/).length; return n >= 4 && n <= 9; }), r);
  let k = 0;
  while (juegos.length < cuantos && (unaPalabra.length || cortas.length) && k < cuantos * 3) {
    if (k % 2 === 0 && unaPalabra.length) {
      const d = unaPalabra.shift();
      juegos.push({ tipo: 'completar_palabra', enunciado: `Completa la palabra. Pista: ${d.definicion.replace(/^Se llama así a: /, '')}`, opciones: [], respuesta_correcta: d.termino, respuestas_aceptadas: [], pista: pistaDe(d.termino), explicacion: `El texto dice: «${d.frase}»`, pares: [], palabras: [] });
    } else if (cortas.length) {
      const p = cortas.shift();
      juegos.push({ tipo: 'ordenar_frase', enunciado: 'Ordena las palabras para formar la frase.', opciones: [], respuesta_correcta: p.f.replace(/[.!?]+$/, ''), respuestas_aceptadas: [], pista: `Empieza por «${p.f.split(/\s+/)[0]}».`, explicacion: `La frase es: «${p.f}»`, pares: [], palabras: [] });
    }
    k++;
  }
  return juegos;
}

function generarPreguntas(A, { numPreguntas = 10, dificultad = 'normal', tiposPregunta = 'mezcla', ingles = false, semilla = 1, edad = 12, juegos = false }) {
  const r = rng(semilla);
  if (tiposPregunta === 'juegos') return crearJuegos(A, r, numPreguntas, edad).slice(0, numPreguntas);
  const nJuegos = juegos && tiposPregunta === 'mezcla' ? Math.max(1, Math.round(numPreguntas / 3)) : 0;
  const listaJuegos = nJuegos ? crearJuegos(A, r, nJuegos, edad) : [];
  numPreguntas -= listaJuegos.length;
  const maxPal = edad <= 10 ? 28 : 40;
  let cand = A.puntuadas.filter((p) => { const n = p.f.split(/\s+/).length; return n >= 5 && n <= maxPal; });
  if (cand.length < numPreguntas) cand = A.puntuadas.slice();
  // Fácil: las frases más importantes. Difícil: también detalles.
  cand.sort((a, b) => b.score - a.score);
  if (dificultad === 'facil') cand = cand.slice(0, Math.max(numPreguntas * 2, 8));
  // Lo que el libro destaca va primero (en difícil se mezcla con los detalles).
  const dest = barajar(cand.filter((p) => p.destacada), r);
  const resto = barajar(cand.filter((p) => !p.destacada), r);
  if (dificultad === 'dificil') {
    cand = [];
    for (let i = 0; i < Math.max(dest.length, resto.length); i++) { if (dest[i]) cand.push(dest[i]); if (resto[i]) cand.push(resto[i]); }
  } else cand = [...dest, ...resto];

  let tipos;
  if (tiposPregunta === 'test') tipos = ['opcion_multiple', 'verdadero_falso'];
  else if (tiposPregunta === 'escribir') tipos = ['rellenar_hueco', 'respuesta_corta'];
  else tipos = dificultad === 'facil' ? ['opcion_multiple', 'verdadero_falso', 'opcion_multiple', 'rellenar_hueco']
    : dificultad === 'dificil' ? ['rellenar_hueco', 'opcion_multiple', 'respuesta_corta', 'verdadero_falso', 'rellenar_hueco']
      : ['opcion_multiple', 'rellenar_hueco', 'verdadero_falso', 'respuesta_corta'];

  const out = []; const usadas = new Set(); const respuestas = new Map();
  const defsUsadas = new Set(listaJuegos.flatMap((j) => [...(j.pares || []).map((x) => x.izquierda), ...(j.tipo === 'completar_palabra' ? [j.respuesta_correcta] : [])]));
  const tryHueco = (p) => {
    const ws = palabras(p.f);
    const nums = numerosEn(p.f);
    // Se prefieren sustantivos, y que la misma respuesta no se repita mucho.
    const claves = A.claves || new Set();
    const terms = A.terminos.filter((t) => t.sustantivo && ws.some((w) => norm(w) === t.norma))
      .sort((a, b) => (respuestas.get(a.norma) || 0) - (respuestas.get(b.norma) || 0) || (claves.has(b.norma) - claves.has(a.norma))
        || (dificultad === 'dificil' ? a.veces - b.veces : b.veces - a.veces));
    const lista = terms.filter((t) => (respuestas.get(t.norma) || 0) < 2);
    if (nums.length && (r() < 0.4 || !lista.length)) return { real: nums[0], texto: p.f.replace(nums[0], '____'), numero: true };
    for (const t of lista) {
      const real = ws.find((w) => norm(w) === t.norma);
      const h = huecoEn(p.f, real);
      if (h) { respuestas.set(t.norma, (respuestas.get(t.norma) || 0) + 1); return h; }
    }
    // Frase destacada sin términos frecuentes: se oculta un sustantivo (palabra tras un artículo).
    if (p.destacada) {
      const cands = ws.filter((w, i) => i > 0 && DETERMINANTES.has(norm(ws[i - 1])) && w.length >= 4 && !STOP.has(norm(w)) && !respuestas.has(norm(w)));
      const real = cands.sort((a, b) => b.length - a.length)[0];
      const h = real && huecoEn(p.f, real);
      if (h) { respuestas.set(norm(real), 1); return h; }
    }
    return null;
  };

  let intentos = 0;
  while (out.length < numPreguntas && intentos < numPreguntas * 12) {
    const tipo = tipos[(out.length + intentos) % tipos.length];
    intentos++;
    if (tipo === 'respuesta_corta') {
      const d = A.defs.find((x) => !defsUsadas.has(x.termino));
      if (!d) continue;
      defsUsadas.add(d.termino);
      out.push({ tipo, enunciado: `¿Cómo se llama? → ${d.definicion.replace(/^Se llama así a: /, '')}`, opciones: [], respuesta_correcta: d.termino,
        respuestas_aceptadas: variantesAceptadas(d.termino), pista: pistaDe(d.termino), explicacion: `El texto dice: «${d.frase}»` });
      continue;
    }
    const p = cand.find((x) => !usadas.has(x.orden));
    if (!p) { usadas.clear(); if (intentos > numPreguntas * 6) break; continue; }
    usadas.add(p.orden);
    if (tipo === 'verdadero_falso') {
      const falsa = r() < 0.55 ? falsear(p.f, A, r) : null;
      out.push({ tipo, enunciado: `¿Verdadero o falso? ${falsa || p.f}`, opciones: ['Verdadero', 'Falso'], respuesta_correcta: falsa ? 'Falso' : 'Verdadero',
        respuestas_aceptadas: [], pista: 'Fíjate bien en cada palabra y en los números.',
        explicacion: falsa ? `Es falso. Lo correcto, según el texto, es: «${p.f}»` : `Es verdadero: el texto dice exactamente eso.` });
      continue;
    }
    const h = tryHueco(p);
    if (!h) continue;
    if (tipo === 'opcion_multiple') {
      const dis = h.numero ? distractoresNumero(h.real, r) : distractoresTermino(h.real, A, r, dificultad, articuloAntes(p.f, h.real));
      if (dis.length < 2) { out.push({ tipo: 'rellenar_hueco', enunciado: `Completa: ${h.texto}`, opciones: [], respuesta_correcta: h.real, respuestas_aceptadas: variantesAceptadas(h.real), pista: pistaDe(h.real), explicacion: `La frase completa es: «${p.f}»` }); continue; }
      out.push({ tipo, enunciado: `¿Qué palabra falta? ${h.texto}`, opciones: barajar([h.real, ...dis], r), respuesta_correcta: h.real,
        respuestas_aceptadas: [], pista: pistaDe(h.real), explicacion: `La frase completa es: «${p.f}»` });
    } else {
      out.push({ tipo: 'rellenar_hueco', enunciado: `Completa: ${h.texto}`, opciones: [], respuesta_correcta: h.real,
        respuestas_aceptadas: variantesAceptadas(h.real), pista: pistaDe(h.real), explicacion: `La frase completa es: «${p.f}»` });
    }
  }

  if (ingles) {
    const en = A.todas.filter((f) => { const ws = palabras(f).map((w) => w.toLowerCase()); const ingl = ws.filter((w) => /^(the|is|are|a|an|and|to|of|in|my|it|i|you|he|she|we|they|this|that|have|has|can|do|does)$/.test(w)).length; return ws.length >= 2 && ws.length <= 10 && ingl / ws.length > 0.2; });
    barajar(en, r).slice(0, Math.min(3, Math.ceil(numPreguntas / 4))).forEach((f) => {
      const pos = Math.floor(r() * (out.length + 1));
      out.splice(pos, 0, { tipo: 'pronunciacion', enunciado: f.replace(/[.!?]+$/, ''), opciones: [], respuesta_correcta: f.replace(/[.!?]+$/, ''), respuestas_aceptadas: [], pista: '', explicacion: '' });
    });
    if (out.length > numPreguntas) out.length = numPreguntas;
  }
  // Los juegos se reparten entre las preguntas.
  listaJuegos.forEach((j, i) => { out.splice(Math.min(out.length, Math.round(((i + 1) * out.length) / (listaJuegos.length + 1)) + i), 0, j); });
  return out;
}

// ---------------- Punto de entrada ----------------
const CONSEJOS = {
  peque: 'Lee el resumen en voz alta y explícaselo a alguien de casa con tus palabras. ¡Así se aprende mejor!',
  mayor: 'Repasa el esquema, tapa las respuestas e intenta recordarlas. Después haz los ejercicios sin mirar.',
};

function generarLocal({ textos, tipo, perfil = {}, opciones = {} }) {
  const texto = textos.map((t) => t.texto).join('\n\n');
  // Libros de inglés: ficha de la unidad (gramática explicada, vocabulario, frases modelo...).
  const enIngles = /ingl|english/i.test(opciones.materia || '') || (!opciones.materia && Ingles.esIngles(texto));
  if (enIngles && (tipo === 'resumen' || tipo === 'esquema')) {
    const f = Ingles.fichaIngles(textos.map((t) => t.marcado || t.texto), textos.flatMap((t) => t.destacados || []));
    if (f) {
      const base = { titulo: f.titulo, materia: opciones.materia || 'Inglés', nivel: perfil.curso || '', introduccion: '', lo_mas_importante: f.lo_mas_importante,
        secciones: [], esquema: [], vocabulario: [], preguntas: [], consejo_final: '', generadoSinIA: true };
      if (tipo === 'esquema') return { ...base, esquema: f.esquema };
      let preguntas = [];
      try { preguntas = generarPreguntas(analizar(f.frases.join('\n'), []), { numPreguntas: 3, dificultad: 'facil', tiposPregunta: 'test', ingles: true, semilla: opciones.semilla || (Date.now() & 0xffff), edad: perfil.edad }); } catch (_) {}
      return { ...base, contenido_markdown: f.contenido_markdown, vocabulario: f.vocabulario, preguntas,
        introduccion: 'Ficha de la unidad hecha sin IA a partir de las páginas del libro: de qué trata, la gramática explicada, el vocabulario y frases para practicar.',
        consejo_final: 'Lee las frases modelo en voz alta y cambia una palabra cada vez para inventar las tuyas.' };
    }
  }
  const A = analizar(texto, textos.flatMap((t) => t.destacados || []));
  if (A.todas.length < 3) throw new Error('No he encontrado suficiente texto en los apuntes. Si son fotos, que se vean nítidas y derechas; o usa el modo Con IA.');
  const tituloOK = A.secs.primerTitulo && (A.secs.primerTitulo.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]{3,}/g) || []).length >= 1 && !/[|=~<>{}\[\]]/.test(A.secs.primerTitulo);
  const titulo = tituloOK ? A.secs.primerTitulo : (textos[0] && textos[0].nombre ? textos[0].nombre.replace(/\.[a-z]+$/i, '') : 'Material de estudio');
  const ingles = /ingl|english/i.test(opciones.materia || '');
  const datos = {
    titulo, materia: opciones.materia || '', nivel: perfil.curso || '',
    introduccion: '', lo_mas_importante: [], secciones: [], esquema: [], vocabulario: [], preguntas: [], consejo_final: '',
    generadoSinIA: true,
  };
  datos.lo_mas_importante = loMasImportante(A, { infantil: !!opciones.infantil });
  const semilla = opciones.semilla || (Date.now() & 0xffff);
  const n = Math.max(3, Math.min(tipo === 'test' ? 60 : 30, Number(opciones.numPreguntas) || (tipo === 'examen' ? 10 : 12)));
  if (tipo === 'resumen') {
    datos.introduccion = opciones.infantil
      ? '¡Vamos a aprender! Aquí tienes lo más importante del tema, contado de forma sencilla. Léelo despacio.'
      : 'Resumen hecho automáticamente con las frases más importantes de tus apuntes.';
    datos.secciones = resumir(A, perfil, opciones.infantil, opciones.detalle);
    datos.vocabulario = A.defs.slice(0, 10).map(({ termino, definicion }) => ({ termino, definicion }));
    datos.preguntas = generarPreguntas(A, { numPreguntas: 3, dificultad: 'facil', tiposPregunta: 'test', semilla, edad: perfil.edad });
    datos.consejo_final = (perfil.edad || 12) <= 10 ? CONSEJOS.peque : CONSEJOS.mayor;
  } else if (tipo === 'esquema') {
    datos.esquema = esquematizar(A);
    datos.vocabulario = A.defs.slice(0, 8).map(({ termino, definicion }) => ({ termino, definicion }));
  } else {
    datos.preguntas = generarPreguntas(A, { numPreguntas: n, dificultad: opciones.dificultad, tiposPregunta: opciones.tiposPregunta, ingles, semilla, edad: perfil.edad, juegos: !!opciones.juegos });
    if (tipo === 'test') { // solo preguntas con opciones y sin repetir
      const vistas = new Set();
      datos.preguntas = datos.preguntas.filter((p) => p.opciones.length >= 2 && !vistas.has(p.enunciado) && vistas.add(p.enunciado));
    }
    if (!datos.preguntas.length) throw new Error('No he podido sacar preguntas de este texto. Prueba con más páginas o con el modo Con IA.');
  }
  return datos;
}

module.exports = { loMasImportante, simplificar, crearJuegos, generarLocal, analizar, secciones, frases, generarPreguntas, resumir, esquematizar, definiciones };
