// «Lo más importante» de unos apuntes: lo que el libro o el profesor destacan.
// Se detecta por la forma (texto en color, resaltado, en negrita, dentro de un
// recuadro, en viñetas) y por el contenido (avisos como «Recuerda» o
// «Importante», ejemplos, ejercicios que se repiten y palabras que salen mucho).
// Cada destacado es { texto, motivos: ['color', 'negrita', ...] }.

const MOTIVOS = {
  color: 'en color', resaltado: 'resaltado', negrita: 'en negrita', recuadro: 'en un recuadro', vineta: 'en viñetas',
  aviso: 'aviso del libro', ejemplo: 'ejemplo', repetido: 'se repite', ejercicio: 'ejercicio que se repite',
};
// Peso de cada motivo para ordenar (los avisos y recuadros pesan más).
const PESO = { aviso: 3, recuadro: 2.5, resaltado: 2.5, color: 2, ejercicio: 2, negrita: 1.5, ejemplo: 1.5, vineta: 1.2, repetido: 1 };

const quitaTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');
const clave = (s) => quitaTildes(String(s).toLowerCase()).replace(/[^a-z0-9ñ]+/g, ' ').trim();
const limpia = (s) => String(s || '').replace(/\s+/g, ' ').replace(/^[\s•▪●■◦·\-–*►▶✓✔➤→:]+/, '').replace(/\s+([.,;:!?)])/g, '$1').trim();

// ---------------- Colores ----------------
function hexARgb(h) {
  const m = String(h || '').replace('#', '').match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? { r: parseInt(m[1], 16), g: parseInt(m[2], 16), b: parseInt(m[3], 16) } : null;
}
const saturacion = (c) => Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b);
// Texto en color: con bastante color (no negro ni gris).
const esColorTexto = (c) => !!c && saturacion(c) >= 60 && Math.max(c.r, c.g, c.b) >= 70;
// Fondo marcado: cualquier fondo que no sea blanco (también gris o crema).
const esFondo = (c) => !!c && !(c.r >= 238 && c.g >= 238 && c.b >= 238);
const distancia = (a, b) => Math.abs(a.r - b.r) + Math.abs(a.g - b.g) + Math.abs(a.b - b.b);

// ---------------- Lista de destacados ----------------
class Lista {
  constructor() { this.items = new Map(); }
  add(texto, motivo) {
    const t = limpia(texto);
    if (t.length < 3 || t.length > 450 || !/[a-záéíóúñ]{2}/i.test(t)) return;
    const k = clave(t);
    if (!k) return;
    const previo = this.items.get(k);
    if (previo) { if (!previo.motivos.includes(motivo)) previo.motivos.push(motivo); return; }
    this.items.set(k, { texto: t, motivos: [motivo] });
  }
  merge(otros) { for (const d of otros || []) for (const m of d.motivos || [d.motivo]) this.add(d.texto, m); return this; }
  lista(max = 80) {
    // Si una parte está dentro de otra casi igual («Recuerda: X» y «X»), se juntan.
    const todos = [...this.items.entries()].sort((a, b) => b[0].length - a[0].length);
    const fuera = new Set();
    for (let i = 0; i < todos.length; i++) {
      if (fuera.has(i)) continue;
      for (let j = i + 1; j < todos.length; j++) {
        if (fuera.has(j)) continue;
        const [ka, a] = todos[i]; const [kb, b] = todos[j];
        if (kb.length >= ka.length * 0.6 && ka.includes(kb)) {
          b.motivos.forEach((m) => { if (!a.motivos.includes(m)) a.motivos.push(m); });
          fuera.add(j);
        }
      }
    }
    return ordenar(todos.filter((_, i) => !fuera.has(i)).map(([, d]) => d)).slice(0, max);
  }
}

function puntos(d) {
  const palabras = d.texto.split(/\s+/).length;
  // Las frases completas valen algo más que una palabra suelta.
  return d.motivos.reduce((a, m) => a + (PESO[m] || 1), 0) + Math.min(palabras, 12) / 12;
}
function ordenar(lista) { return lista.slice().sort((a, b) => puntos(b) - puntos(a)); }

function unir(...listas) {
  const l = new Lista();
  for (const x of listas) l.merge(x);
  return l.lista();
}

// ---------------- Pistas en el propio texto (sirve para todo) ----------------
const AVISOS = /^(recuerda|recordad|importante|muy importante|f[ií]jate|atenci[oó]n|ten en cuenta|tened en cuenta|ojo|no olvides|debes saber|aprende|aprendo|lo m[aá]s importante|para recordar|en resumen|resumen|conclusi[oó]n|nota|clave|sab[ií]as que|remember|important|note|look|tip|key)\b\s*[:!.¡]*\s*/i;
const EJEMPLO = /^(ejemplos?|por ejemplo|ej\.|example|for example|e\.g\.)\s*[:.]?\s*/i;
const VINETA = /^\s*([•▪●■◦·►▶✓✔➤→]|[-–*]\s)/;
const VERBOS_EJERCICIO = ['calcula', 'completa', 'escribe', 'resuelve', 'ordena', 'une', 'relaciona', 'explica', 'clasifica', 'rodea', 'copia', 'responde', 'contesta',
  'observa', 'identifica', 'subraya', 'busca', 'indica', 'dibuja', 'compara', 'define', 'colorea', 'redondea', 'descompon', 'expresa', 'representa', 'lee', 'analiza',
  'look', 'read', 'write', 'listen', 'match', 'complete', 'answer', 'circle', 'say', 'order', 'choose'];
const STOP = new Set('de la que el en y a los se del las un por con no una su para es al lo como mas o pero sus le ha me si sin sobre este ya entre cuando todo esta ser son dos tambien fue habia era muy hasta desde estan cada the of and to in is are a an it for on with this that'.split(' '));

function destacadosDeTexto(texto) {
  const l = new Lista();
  const lineas = String(texto || '').replace(/\r/g, '').split('\n').map((x) => x.trim());
  for (let i = 0; i < lineas.length; i++) {
    const x = lineas[i];
    if (!x) continue;
    const siguiente = () => { for (let j = i + 1; j < Math.min(lineas.length, i + 4); j++) if (lineas[j]) return lineas[j]; return ''; };
    if (AVISOS.test(x)) {
      const resto = x.replace(AVISOS, '');
      // «RECUERDA» suele ir solo en una línea y lo importante debajo.
      l.add(resto.length >= 10 ? resto : `${resto} ${siguiente()}`, 'aviso');
    } else if (EJEMPLO.test(x)) {
      const resto = x.replace(EJEMPLO, '');
      l.add(resto.length >= 10 ? resto : `${resto} ${siguiente()}`, 'ejemplo');
    } else if (VINETA.test(x)) {
      l.add(x, 'vineta');
    }
  }
  // Ejercicios del mismo tipo que se repiten (Calcula…, Completa…).
  const ejercicios = new Map();
  for (const x of lineas) {
    const m = x.replace(/^\s*\d{1,2}\s*[.)-]?\s*/, '').match(/^([A-Za-zÁÉÍÓÚáéíóúñ]+)\b(.{0,90})/);
    if (!m) continue;
    const v = quitaTildes(m[1].toLowerCase());
    if (!VERBOS_EJERCICIO.includes(v)) continue;
    if (!ejercicios.has(v)) ejercicios.set(v, []);
    ejercicios.get(v).push(limpia(m[0]));
  }
  for (const [, lista] of ejercicios) {
    if (lista.length >= 2) l.add(`${lista[0].replace(/[.:]$/, '')} (aparece ${lista.length} veces)`, 'ejercicio');
  }
  // Expresiones de 2 o 3 palabras que se repiten mucho (p. ej. «energía solar»).
  const ws = (String(texto).match(/[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]+/g) || []);
  const cuenta = new Map();
  for (let n = 2; n <= 3; n++) {
    for (let i = 0; i + n <= ws.length; i++) {
      const g = ws.slice(i, i + n);
      const k = g.map((w) => quitaTildes(w.toLowerCase()));
      if (STOP.has(k[0]) || STOP.has(k[n - 1]) || k.some((w) => w.length < 3 && !STOP.has(w))) continue;
      if (k.filter((w) => !STOP.has(w)).length < 2) continue;
      const kk = k.join(' ');
      if (!cuenta.has(kk)) cuenta.set(kk, { veces: 0, forma: g.join(' ') });
      cuenta.get(kk).veces++;
    }
  }
  [...cuenta.values()].filter((c) => c.veces >= 3).sort((a, b) => b.veces - a.veces).slice(0, 8)
    .forEach((c) => l.add(c.forma.toLowerCase(), 'repetido'));
  return l.lista();
}

// ---------------- Word (.docx) ----------------
const ent = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const textoXml = (x) => ent((x.match(/<w:t(?:\s[^>]*)?>[^<]*<\/w:t>|<w:tab\/>|<w:br\/>|<\/w:p>/g) || [])
  .map((t) => (t.startsWith('<w:t') && !t.startsWith('<w:tab') ? t.replace(/<[^>]+>/g, '') : ' ')).join(''));
const atributo = (xml, etiqueta, attr = 'w:val') => {
  const m = xml.match(new RegExp(`<${etiqueta}\\b[^>]*\\s${attr}="([^"]*)"`));
  return m ? m[1] : null;
};
const activo = (xml, etiqueta) => {
  const m = xml.match(new RegExp(`<${etiqueta}(\\s[^>]*)?/?>`));
  if (!m) return false;
  const v = (m[1] || '').match(/w:val="([^"]*)"/);
  return !v || !/^(0|false|none)$/i.test(v[1]);
};

async function destacadosDOCX(buf) {
  const JSZip = require('jszip');
  const zip = await JSZip.loadAsync(buf);
  const f = zip.file('word/document.xml');
  if (!f) return [];
  let xml = await f.async('string');
  const l = new Lista();
  // Cuadros de texto: casi siempre son recuadros con lo importante.
  for (const m of xml.match(/<w:txbxContent>[\s\S]*?<\/w:txbxContent>/g) || []) l.add(textoXml(m), 'recuadro');
  xml = xml.replace(/<mc:Fallback>[\s\S]*?<\/mc:Fallback>/g, ''); // copia repetida de los cuadros de texto
  // Tablas de una sola celda = recuadro; celdas con fondo de color = resaltado.
  for (const tabla of xml.match(/<w:tbl>[\s\S]*?<\/w:tbl>/g) || []) {
    const celdas = tabla.match(/<w:tc>[\s\S]*?<\/w:tc>/g) || [];
    if (celdas.length === 1) l.add(textoXml(celdas[0]), 'recuadro');
    for (const c of celdas) {
      const fill = atributo(c.match(/<w:tcPr>[\s\S]*?<\/w:tcPr>/)?.[0] || '', 'w:shd', 'w:fill');
      if (fill && esFondo(hexARgb(fill))) l.add(textoXml(c), 'resaltado');
    }
  }
  for (const p of xml.match(/<w:p\b[\s\S]*?<\/w:p>/g) || []) {
    const pPr = (p.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    const estilo = atributo(pPr, 'w:pStyle') || '';
    if (/^(heading|t[ií]tulo|title)/i.test(estilo) || /^Ttulo/i.test(estilo)) continue; // los títulos no cuentan
    const textoP = textoXml(p.replace(/<w:pPr>[\s\S]*?<\/w:pPr>/, ''));
    if (!textoP.trim()) continue;
    if (/<w:pBdr>/.test(pPr)) l.add(textoP, 'recuadro');
    const fillP = atributo(pPr.replace(/<w:rPr>[\s\S]*?<\/w:rPr>/, ''), 'w:shd', 'w:fill');
    if (fillP && esFondo(hexARgb(fillP))) l.add(textoP, 'resaltado');
    if (/<w:numPr>/.test(pPr) || /^(List|Prrafodelista|ListParagraph)/i.test(estilo)) l.add(textoP, 'vineta');
    // Trozos seguidos con el mismo formato (negrita, color, resaltado).
    const runs = (p.match(/<w:r\b[\s\S]*?<\/w:r>/g) || []).map((r) => {
      const rPr = (r.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
      const color = atributo(rPr, 'w:color');
      const hl = atributo(rPr, 'w:highlight');
      const shd = atributo(rPr, 'w:shd', 'w:fill');
      const marcas = [];
      if (activo(rPr, 'w:b')) marcas.push('negrita');
      if (color && color !== 'auto' && esColorTexto(hexARgb(color))) marcas.push('color');
      if ((hl && hl !== 'none') || (shd && esFondo(hexARgb(shd)))) marcas.push('resaltado');
      if (activo(rPr, 'w:u')) marcas.push('negrita'); // el subrayado cuenta como negrita
      return { texto: textoXml(r), marcas };
    });
    const todoNegrita = runs.filter((r) => r.texto.trim()).every((r) => r.marcas.includes('negrita'));
    // Un párrafo corto entero en negrita suele ser un título: no cuenta.
    const esTitulo = todoNegrita && textoP.trim().split(/\s+/).length <= 8 && !/[.:;]$/.test(textoP.trim());
    for (const motivo of ['negrita', 'color', 'resaltado']) {
      if (motivo === 'negrita' && esTitulo) continue;
      let actual = '';
      const cerrar = () => { if (actual.trim()) l.add(actual, motivo); actual = ''; };
      for (const r of runs) { if (r.marcas.includes(motivo)) actual += r.texto; else if (r.texto.trim()) cerrar(); else actual += r.texto; }
      cerrar();
    }
  }
  return l.lista();
}

// ---------------- PDF ----------------
// Recorre las órdenes de dibujo de cada página: color del texto, tipo de letra
// (negrita), rectángulos de color detrás del texto (resaltado) y marcos (recuadros).
function mult(m, n) {
  return [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
    m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
}
const aplicar = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

async function destacadosPaginaPDF(page, OPS) {
  const ol = await page.getOperatorList();
  const fuentes = new Map();
  const nombreFuente = (id) => {
    if (!fuentes.has(id)) { let n = ''; try { const o = page.commonObjs.get(id); n = `${o.name || ''} ${o.loadedName || ''}`; if (o.bold || o.black) n += ' bold'; } catch (_) {} fuentes.set(id, n); }
    return fuentes.get(id);
  };
  let ctm = [1, 0, 0, 1, 0, 0]; const pila = [];
  let fill = { r: 0, g: 0, b: 0 }; let fuente = ''; let tamFuente = 12;
  let tm = [1, 0, 0, 1, 0, 0]; let lm = tm;
  const runs = []; const fondos = []; const marcos = []; const puntos = [];
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i]; const a = ol.argsArray[i];
    switch (fn) {
      case OPS.save: pila.push({ ctm, fill }); break;
      case OPS.restore: { const s = pila.pop(); if (s) { ctm = s.ctm; fill = s.fill; } break; }
      case OPS.transform: ctm = mult(a, ctm); break;
      case OPS.setFillRGBColor: fill = hexARgb(a[0]) || fill; break;
      case OPS.setFont: fuente = nombreFuente(a[0]); tamFuente = a[1]; break;
      case OPS.beginText: tm = [1, 0, 0, 1, 0, 0]; lm = tm; break;
      case OPS.setTextMatrix: tm = Array.from(a[0] || a); lm = tm; break;
      case OPS.moveText: case OPS.setLeadingMoveText: lm = [lm[0], lm[1], lm[2], lm[3], lm[4] + a[0] * lm[0] + a[1] * lm[2], lm[5] + a[0] * lm[1] + a[1] * lm[3]]; tm = lm; break;
      case OPS.nextLine: break;
      case OPS.showText: case OPS.showSpacedText: case OPS.nextLineShowText: case OPS.nextLineSetSpacingShowText: {
        const glifos = a[a.length - 1];
        const texto = Array.isArray(glifos) ? glifos.map((g) => (g && typeof g === 'object' ? (g.unicode || '') : (typeof g === 'number' && g < -200 ? ' ' : ''))).join('') : '';
        if (!texto.trim()) break;
        const m = mult(tm, ctm);
        const [x, y] = aplicar(m, 0, 0);
        const tam = Math.abs(tamFuente * Math.hypot(m[2], m[3]));
        runs.push({ texto, x, y, tam, color: fill, negrita: /bold|black|heavy|semibold|demi|negrita/i.test(fuente) });
        break;
      }
      case OPS.constructPath: {
        const pintura = a[0];
        const mm = a[2];
        if (!mm || mm.length < 4) break;
        const esquinas = [aplicar(ctm, mm[0], mm[1]), aplicar(ctm, mm[2], mm[3])];
        const r = { x0: Math.min(esquinas[0][0], esquinas[1][0]), x1: Math.max(esquinas[0][0], esquinas[1][0]),
          y0: Math.min(esquinas[0][1], esquinas[1][1]), y1: Math.max(esquinas[0][1], esquinas[1][1]) };
        const w = r.x1 - r.x0; const h = r.y1 - r.y0;
        const relleno = [OPS.fill, OPS.eoFill, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(pintura);
        const trazo = [OPS.stroke, OPS.closeStroke, OPS.fillStroke, OPS.eoFillStroke, OPS.closeFillStroke, OPS.closeEOFillStroke].includes(pintura);
        if (relleno && w > 0 && w < 14 && h > 0 && h < 14) puntos.push({ ...r }); // viñeta dibujada
        else if (relleno && esFondo(fill) && w > 15 && h > 4) fondos.push(r);
        if (trazo && w > 40 && h > 15) marcos.push(r);
        break;
      }
      default: break;
    }
  }
  if (!runs.length) return [];
  const tams = runs.map((r) => r.tam).sort((x, y) => x - y);
  const normal = tams[Math.floor(tams.length / 2)];
  const dentro = (r, c) => r.x >= c.x0 - 2 && r.x <= c.x1 && r.y >= c.y0 - 2 && r.y <= c.y1 + 2;
  // Fondos que tapan casi toda la página (el fondo del papel) no cuentan.
  const vista = page.view; const areaPag = Math.abs((vista[2] - vista[0]) * (vista[3] - vista[1])) || 1;
  const fondosOk = fondos.filter((f) => (f.x1 - f.x0) * (f.y1 - f.y0) < areaPag * 0.5);
  const marcosOk = marcos.filter((f) => (f.x1 - f.x0) * (f.y1 - f.y0) < areaPag * 0.5);
  const juntar = (rs) => rs.reduce((acc, r, i) => acc + (i && Math.abs(rs[i - 1].y - r.y) > r.tam * 0.6 && !/\s$/.test(acc) ? ' ' : '') + r.texto, '');
  const l = new Lista();
  const grupos = (prueba, motivo) => {
    let actual = ''; let ultimo = null;
    const cerrar = () => { if (actual.trim()) l.add(actual, motivo); actual = ''; };
    runs.forEach((r) => {
      if (r.tam > normal * 1.3) { cerrar(); return; } // títulos
      if (prueba(r)) {
        const salto = ultimo && Math.abs(ultimo.y - r.y) > r.tam * 0.6;
        actual += (salto && !/\s$/.test(actual) ? ' ' : '') + r.texto; ultimo = r;
      } else if (r.texto.trim()) { cerrar(); ultimo = null; }
    });
    cerrar();
  };
  grupos((r) => esColorTexto(r.color), 'color');
  grupos((r) => r.negrita, 'negrita');
  grupos((r) => fondosOk.some((f) => dentro(r, f)), 'resaltado');
  for (const m of marcosOk) {
    const texto = juntar(runs.filter((r) => dentro(r, m) && r.tam <= normal * 1.3));
    if (texto.length > 8 && texto.length < 900) l.add(texto, 'recuadro');
  }
  // Viñetas dibujadas: la línea de texto que va justo a la derecha del punto.
  for (const p of puntos) {
    const cy = (p.y0 + p.y1) / 2;
    const linea = runs.filter((r) => Math.abs(r.y - cy) < r.tam * 0.7 && r.x > p.x1 - 1 && r.x < p.x1 + r.tam * 3)
      .sort((a, b) => Math.abs(a.y - cy) - Math.abs(b.y - cy));
    if (linea.length) {
      const y = linea[0].y;
      l.add(runs.filter((r) => Math.abs(r.y - y) < 1 && r.x >= linea[0].x).map((r) => r.texto).join(''), 'vineta');
    }
  }
  return l.lista(200);
}

async function destacadosPDF(doc, OPS, maxPaginas = 40) {
  const l = new Lista();
  for (let i = 1; i <= Math.min(doc.numPages, maxPaginas); i++) {
    try { l.merge(await destacadosPaginaPDF(await doc.getPage(i), OPS)); } catch (_) { /* página rara: se sigue */ }
  }
  return l.lista(120);
}

// ---------------- Fotos y capturas (OCR) ----------------
// bitmap: { ancho, alto, datos (BGRA o RGBA), orden: 'bgra'|'rgba' }
// lineas: [{ palabras: [{ text, bbox:{x0,y0,x1,y1} }] }] (salida de tesseract)
function pixel(bm, x, y) {
  const i = (Math.min(bm.alto - 1, Math.max(0, y)) * bm.ancho + Math.min(bm.ancho - 1, Math.max(0, x))) * 4;
  const d = bm.datos;
  return bm.orden === 'bgra' ? { r: d[i + 2], g: d[i + 1], b: d[i] } : { r: d[i], g: d[i + 1], b: d[i + 2] };
}
// Color sin brillo: se escala para que el canal más alto valga 255.
const tono = (c) => { const m = Math.max(c.r, c.g, c.b, 1); return { r: (c.r * 255) / m, g: (c.g * 255) / m, b: (c.b * 255) / m }; };
const lum = (c) => 0.299 * c.r + 0.587 * c.g + 0.114 * c.b;

function coloresPalabra(bm, b) {
  // Fondo: el color más repetido dentro de la caja de la palabra (las letras
  // ocupan poco). Tinta: los píxeles que más se alejan de ese fondo.
  const dentro = [];
  const pasoX = Math.max(1, Math.round((b.x1 - b.x0) / 30)); const pasoY = Math.max(1, Math.round((b.y1 - b.y0) / 14));
  // Solo la franja central: la caja de una palabra resaltada a veces incluye
  // un poco de papel blanco por arriba y por abajo.
  const alto = b.y1 - b.y0; const ya = b.y0 + Math.round(alto * 0.2); const yb = b.y1 - Math.round(alto * 0.2);
  for (let y = ya; y <= yb; y += pasoY) for (let x = b.x0; x <= b.x1; x += pasoX) dentro.push(pixel(bm, x, y));
  const media = (arr) => arr.reduce((a, c) => ({ r: a.r + c.r / arr.length, g: a.g + c.g / arr.length, b: a.b + c.b / arr.length }), { r: 0, g: 0, b: 0 });
  // Fondo = el color más repetido (las letras ocupan menos que el fondo).
  const cubos = new Map();
  for (const c of dentro) {
    const k = `${c.r >> 4},${c.g >> 4},${c.b >> 4}`;
    if (!cubos.has(k)) cubos.set(k, []);
    cubos.get(k).push(c);
  }
  const fondo = media([...cubos.values()].sort((a, b2) => b2.length - a.length)[0] || [{ r: 255, g: 255, b: 255 }]);
  dentro.sort((p, q) => distancia(q, fondo) - distancia(p, fondo));
  const tinta = media(dentro.slice(0, Math.max(3, Math.round(dentro.length * 0.12))));
  return { fondo, tinta };
}

function destacadosImagen(bm, lineas) {
  const l = new Lista();
  const todas = lineas.flatMap((ln) => ln.palabras.filter((w) => w.text && w.text.trim()).map((w) => ({ ...w, ...coloresPalabra(bm, w.bbox), alto: w.bbox.y1 - w.bbox.y0 })));
  if (!todas.length) return [];
  const mediana = (arr) => arr.slice().sort((a, b) => a - b)[Math.floor(arr.length / 2)];
  const altoNormal = mediana(todas.map((w) => w.alto));
  // El color del papel (en fotos no es blanco puro): el fondo más habitual.
  const papel = { r: mediana(todas.map((w) => w.fondo.r)), g: mediana(todas.map((w) => w.fondo.g)), b: mediana(todas.map((w) => w.fondo.b)) };
  const tintaNormal = { r: mediana(todas.map((w) => w.tinta.r)), g: mediana(todas.map((w) => w.tinta.g)), b: mediana(todas.map((w) => w.tinta.b)) };
  for (const ln of lineas) {
    const ws = ln.palabras.filter((w) => w.text && w.text.trim()).map((w) => todas.find((t) => t.bbox === w.bbox) || w);
    if (!ws.length) continue;
    const conFondo = ws.filter((w) => distancia(tono(w.fondo), tono(papel)) >= 70).length > ws.length / 2;
    if (!conFondo && mediana(ws.map((w) => w.alto)) > altoNormal * 1.45) continue; // títulos (letra grande)
    for (const [motivo, prueba] of [
      // Letra de otro color que la tinta normal de la página.
      ['color', (w) => saturacion(w.tinta) >= 30 && lum(w.tinta) < lum(w.fondo) - 40 && distancia(tono(w.tinta), tono(tintaNormal)) >= 110],
      // Fondo de otro color que el papel (se compara el tono, no el brillo, porque
      // en las fotos la luz cambia de un lado a otro de la página).
      ['resaltado', (w) => distancia(tono(w.fondo), tono(papel)) >= 70 && lum(w.fondo) > 150 && lum(w.fondo) - lum(w.tinta) > 70],
    ]) {
      let actual = [];
      // Una palabra suelta y corta puede ser un error de la foto: no cuenta.
      const cerrar = () => { if (actual.length >= 2 || (actual[0] || '').replace(/[^\p{L}]/gu, '').length >= 5) l.add(actual.join(' '), motivo); actual = []; };
      for (const w of ws) { if (prueba(w)) actual.push(w.text); else cerrar(); }
      cerrar();
    }
  }
  return l.lista(120);
}

// ---------------- Para la IA ----------------
function textoParaIA(nombre, destacados, max = 60) {
  if (!destacados || !destacados.length) return '';
  const lista = destacados.slice(0, max).map((d) => `- ${d.texto.slice(0, 300)} [${d.motivos.map((m) => MOTIVOS[m] || m).join(', ')}]`);
  return `Partes destacadas detectadas automáticamente en «${nombre}» (lo que el libro marca en color, resaltado, negrita, recuadros, viñetas, avisos, ejemplos o lo que se repite; puede tener algún error de lectura):\n${lista.join('\n')}`;
}

module.exports = {
  MOTIVOS, destacadosDeTexto, destacadosDOCX, destacadosPDF, destacadosPaginaPDF, destacadosImagen, textoParaIA, unir, ordenar,
  esColorTexto, esFondo, hexARgb, clave,
};
