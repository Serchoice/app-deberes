// Prepara los juegos (unir, sopa de letras, completar palabra, ordenar frase):
// se calcula aquí una sola vez su disposición (orden de columnas, cuadrícula,
// letras ocultas...) para que en pantalla y en papel salga exactamente igual.

function rng(semilla) {
  let x = (semilla >>> 0) || 1;
  return () => { x ^= x << 13; x >>>= 0; x ^= x >> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
}
function barajar(arr, r) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const sinTildes = (s) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');

// ---------- Sopa de letras ----------
const DIRS = [[0, 1], [1, 0], [1, 1], [-1, 1]]; // →, ↓, ↘, ↗ (sin palabras al revés: más fácil)
const LETRAS = 'ABCDEFGHIJLMNOPRSTUVAEIOUAEOS';

function palabraSopa(w) {
  // Mayúsculas sin tildes; la Ñ se conserva.
  return sinTildes(String(w).toUpperCase().replace(/Ñ/g, '\u0001')).replace(/\u0001/g, 'Ñ').replace(/[^A-ZÑ]/g, '');
}

function crearSopa(palabras, r, tam) {
  const lista = [...new Set(palabras.map(palabraSopa).filter((w) => w.length >= 3 && w.length <= 12))]
    .sort((a, b) => b.length - a.length).slice(0, 10);
  const n = Math.max(tam || 0, 8, ...lista.map((w) => w.length + 1));
  for (let intento = 0; intento < 30; intento++) {
    const g = Array.from({ length: n }, () => Array(n).fill(''));
    const ubic = [];
    let ok = true;
    for (const w of lista) {
      let puesto = false;
      for (let k = 0; k < 200 && !puesto; k++) {
        const [dy, dx] = DIRS[Math.floor(r() * DIRS.length)];
        const y0 = Math.floor(r() * n); const x0 = Math.floor(r() * n);
        const y1 = y0 + dy * (w.length - 1); const x1 = x0 + dx * (w.length - 1);
        if (y1 < 0 || y1 >= n || x1 < 0 || x1 >= n) continue;
        let cabe = true;
        for (let i = 0; i < w.length; i++) { const c = g[y0 + dy * i][x0 + dx * i]; if (c && c !== w[i]) { cabe = false; break; } }
        if (!cabe) continue;
        for (let i = 0; i < w.length; i++) g[y0 + dy * i][x0 + dx * i] = w[i];
        ubic.push({ palabra: w, y: y0, x: x0, dy, dx });
        puesto = true;
      }
      if (!puesto) { ok = false; break; }
    }
    if (!ok) continue;
    for (const fila of g) for (let x = 0; x < n; x++) if (!fila[x]) fila[x] = LETRAS[Math.floor(r() * LETRAS.length)];
    return { cuadricula: g.map((f) => f.join('')), ubicaciones: ubic, palabras: lista };
  }
  return null;
}

// ---------- Completar palabra ----------
function mascara(palabra, r, dificultad) {
  const letras = [...palabra];
  const idx = letras.map((c, i) => i).filter((i) => /[A-Za-zÁÉÍÓÚÜÑáéíóúüñ]/.test(letras[i]) && i > 0);
  const prop = dificultad === 'dificil' ? 0.6 : dificultad === 'facil' ? 0.3 : 0.45;
  const ocultar = new Set(barajar(idx, r).slice(0, Math.max(1, Math.round(idx.length * prop))));
  return letras.map((c, i) => (ocultar.has(i) ? '_' : c)).join('');
}

// Prepara todas las preguntas-juego de una lista. Las que no se pueden preparar se quitan.
function prepararJuegos(preguntas, { semilla = 1, dificultad = 'normal' } = {}) {
  const r = rng(semilla);
  return (preguntas || []).map((p) => {
    const q = { ...p };
    q.pares = Array.isArray(q.pares) ? q.pares.filter((x) => x && x.izquierda && x.derecha) : [];
    q.palabras = Array.isArray(q.palabras) ? q.palabras.filter(Boolean) : [];
    if (q.tipo === 'unir') {
      if (q.pares.length < 3) return null;
      q.pares = q.pares.slice(0, 7);
      q.ordenDerecha = barajar(q.pares.map((_, i) => i), r);
      if (q.ordenDerecha.every((v, i) => v === i)) q.ordenDerecha.reverse();
      q.respuesta_correcta = q.respuesta_correcta || q.pares.map((x) => `${x.izquierda} → ${x.derecha}`).join('; ');
    } else if (q.tipo === 'sopa_letras') {
      const sopa = crearSopa(q.palabras.length ? q.palabras : String(q.respuesta_correcta || '').split(/[,;]\s*/), r);
      if (!sopa || sopa.palabras.length < 3) return null;
      Object.assign(q, sopa);
      q.respuesta_correcta = sopa.palabras.join(', ');
    } else if (q.tipo === 'completar_palabra') {
      const w = String(q.respuesta_correcta || '').trim();
      if (!w || /\s/.test(w) || w.length < 4) return null;
      q.mascara = q.mascara && q.mascara.length === w.length ? q.mascara : mascara(w, r, dificultad);
    } else if (q.tipo === 'ordenar_frase') {
      const f = String(q.respuesta_correcta || '').trim().replace(/\s+/g, ' ');
      const ws = f.split(' ');
      if (ws.length < 3 || ws.length > 14) return null;
      q.respuesta_correcta = f;
      let d = barajar(ws, r);
      if (d.join(' ') === f) d = d.reverse();
      q.desordenadas = d;
    }
    return q;
  }).filter(Boolean);
}

module.exports = { prepararJuegos, crearSopa, palabraSopa, mascara };
