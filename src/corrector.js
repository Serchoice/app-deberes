// Corrector de los errores típicos del OCR en textos en inglés («moming» → morning,
// «fnends» → friends, «alwoys» → always). Solo cambia una palabra si no existe en
// el diccionario y hay UNA corrección clara; si no, la marca como dudosa.
// Diccionario: listas SCOWL (paquete wordlist-english), palabras comunes (niveles 10-50).

let DIC = null; let RANGO = null;
function diccionario() {
  if (DIC) return DIC;
  DIC = new Set(); RANGO = new Map();
  for (const nivel of [10, 20, 35, 40, 50]) {
    for (const v of ['english', 'british']) {
      let lista = [];
      try { lista = require(`wordlist-english/${v}-words-${nivel}.json`); } catch (_) { lista = []; }
      for (const w of lista) { const k = w.toLowerCase(); if (!DIC.has(k)) { DIC.add(k); RANGO.set(k, nivel); } }
    }
  }
  const extra = 'monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december english spanish spain britain london tv ok mr mrs ms o\'clock i\'m you\'re he\'s she\'s it\'s we\'re they\'re i\'ve you\'ve we\'ve they\'ve i\'ll you\'ll he\'ll she\'ll we\'ll they\'ll i\'d you\'d don\'t doesn\'t didn\'t isn\'t aren\'t wasn\'t weren\'t haven\'t hasn\'t hadn\'t can\'t couldn\'t won\'t wouldn\'t shouldn\'t mustn\'t let\'s what\'s where\'s who\'s how\'s that\'s there\'s here\'s'.split(' ');
  for (const w of extra) { DIC.add(w); RANGO.set(w, 10); }
  return DIC;
}

// Confusiones típicas del OCR (en los dos sentidos).
// [letras que se confunden, coste]: cuanto más habitual la confusión, menor el coste.
const GRUPOS = [['aoe', 1], ['ce', 1], ['uy', 1], ['ao', 1], ['ou', 1.3], ['eu', 1.3], ['ft', 1.2], ['il', 1.3], ['nh', 1.3], ['vy', 1.3], ['gq', 1.5], ['it', 1.6], ['lt', 1.6], ['nr', 1.6], ['bh', 1.6], ['ij', 1.8], ['co', 1.2], ['ea', 1]];
const PARES = [['rn', 'm', 1], ['ri', 'n', 1], ['cl', 'd', 1], ['li', 'h', 1.3], ['vv', 'w', 1.2], ['ii', 'u', 1.3], ['in', 'm', 1.4], ['ni', 'm', 1.4], ['fi', 'h', 1.5]];
// Mapa palabra-vecina → coste mínimo.
function vecinos(w) {
  const out = new Map();
  const pon = (x, c) => { if (x !== w && (!out.has(x) || out.get(x) > c)) out.set(x, c); };
  for (const [g, coste] of GRUPOS) {
    for (let i = 0; i < w.length; i++) {
      if (!g.includes(w[i])) continue;
      for (const c of g) if (c !== w[i]) pon(w.slice(0, i) + c + w.slice(i + 1), coste);
    }
  }
  for (const [a, b, coste] of PARES) {
    for (const [x, y] of [[a, b], [b, a]]) {
      let i = w.indexOf(x);
      while (i >= 0) { pon(w.slice(0, i) + y + w.slice(i + x.length), coste); i = w.indexOf(x, i + 1); }
    }
  }
  return out;
}

// Mejor corrección o null. «enTexto»: palabras que ya salen bien escritas en el mismo texto.
function corregirPalabra(w, enTexto) {
  const dic = diccionario();
  const ok = (x) => dic.has(x) || enTexto.has(x);
  const cand = new Map();
  for (const [x, c] of vecinos(w)) if (ok(x)) cand.set(x, c);
  if (!cand.size && w.length >= 5) { // dos confusiones (p. ej. «sundeu» → sunday)
    for (const [v, c1] of vecinos(w)) for (const [x, c2] of vecinos(v)) if (ok(x) && x !== w && (!cand.has(x) || cand.get(x) > c1 + c2)) cand.set(x, c1 + c2);
  }
  if (!cand.size) return null;
  // Puntos: sale bien escrita en el mismo texto, es una palabra frecuente, la confusión es habitual.
  const puntua = (x) => (enTexto.has(x) ? 30 + Math.min(10, enTexto.get(x)) : 0) + (60 - (RANGO.get(x) || 60)) / 2 - cand.get(x) * 20;
  const lista = [...cand.keys()].sort((a, b) => puntua(b) - puntua(a));
  if (lista.length > 1 && puntua(lista[0]) - puntua(lista[1]) < 4) return null; // no está claro: no se adivina
  return lista[0];
}

const DUDOSA = '\u2061';
const CALENDARIO = new Set('monday tuesday wednesday thursday friday saturday sunday january february march april may june july august september october november december'.split(' '));
// Corrige un texto (puede traer marcas de palabra dudosa del OCR). Devuelve el texto
// corregido; las palabras que siguen sin existir quedan marcadas como dudosas.
function corregirTexto(texto) {
  const dic = diccionario();
  const limpio = String(texto).split(DUDOSA).join('');
  // Palabras bien escritas del propio texto (también nombres propios que se repiten).
  const enTexto = new Map();
  for (const m of limpio.matchAll(/[A-Za-z][a-z']+/g)) {
    const k = m[0].toLowerCase();
    if (dic.has(k) || /^[A-Z]/.test(m[0])) enTexto.set(k, (enTexto.get(k) || 0) + 1);
  }
  for (const [k, n] of [...enTexto]) if (!dic.has(k) && n < 2) enTexto.delete(k); // nombre visto una sola vez: no sirve de modelo
  return String(texto).replace(/(⁡?)([A-Za-z£€][A-Za-z']*)/g, (todo, marca, w0) => {
    const w = w0.replace(/^[£€]/, 'E');
    const k = w.toLowerCase();
    if (k.length < 2 && k !== 'i' && k !== 'a') return marca + w0;
    if (dic.has(k) || enTexto.has(k)) return w; // existe: se deja (y se quita la marca)
    const c = corregirPalabra(k, enTexto);
    // Una palabra con mayúscula leída con seguridad puede ser un nombre (Ellen, Carl):
    // solo se corrige si la corrección sale en el propio texto o es un día o un mes.
    const nombre = /^[A-Z][a-z]+$/.test(w) && !marca;
    if (c && nombre && !enTexto.has(c) && !CALENDARIO.has(c)) return w0;
    if (c) return /^[A-Z]/.test(w) ? c.charAt(0).toUpperCase() + c.slice(1) : c;
    // Sin corrección clara: si el OCR la leyó con seguridad (p. ej. un nombre o «classwork»), se deja.
    return marca ? DUDOSA + w0 : w0;
  });
}

module.exports = { corregirTexto, corregirPalabra, diccionario };
