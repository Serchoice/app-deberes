// Prepara una captura de pantalla de un libro digital para leerla sin IA:
// localiza la zona del libro (quitando barras, botones y márgenes del visor)
// y, si es una doble página, la parte en dos para no mezclar columnas.
// Trabaja con el mapa de píxeles { ancho, alto, datos, orden: 'bgra'|'rgba' }.

function pixel(bm, x, y) {
  const i = (y * bm.ancho + x) * 4; const d = bm.datos;
  return bm.orden === 'bgra' ? [d[i + 2], d[i + 1], d[i]] : [d[i], d[i + 1], d[i + 2]];
}
const distinto = (a, b, tol = 28) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]) > tol;

// Color de fondo del visor: el más frecuente en el marco exterior de la imagen.
function colorFondo(bm) {
  const cuenta = new Map(); const paso = Math.max(1, Math.floor(Math.min(bm.ancho, bm.alto) / 150));
  const mirar = (x, y) => { const p = pixel(bm, x, y).map((v) => v >> 3); const k = p.join(','); cuenta.set(k, (cuenta.get(k) || 0) + 1); };
  const bx = Math.max(2, Math.floor(bm.ancho * 0.03)); const by = Math.max(2, Math.floor(bm.alto * 0.12));
  for (let y = 0; y < bm.alto; y += paso) { for (let x = 0; x < bx; x += paso) { mirar(x, y); mirar(bm.ancho - 1 - x, y); } }
  for (let x = 0; x < bm.ancho; x += paso) for (let y = Math.floor(bm.alto * 0.06); y < by; y += paso) mirar(x, y);
  let mejor = null; let n = 0;
  for (const [k, v] of cuenta) if (v > n) { n = v; mejor = k; }
  return mejor.split(',').map((v) => (Number(v) << 3) + 4);
}

// Tramo continuo más largo donde la proporción supera el umbral.
function tramoMasLargo(perfil, umbral) {
  let mejor = [0, -1]; let ini = -1;
  for (let i = 0; i <= perfil.length; i++) {
    if (i < perfil.length && perfil[i] >= umbral) { if (ini < 0) ini = i; } else if (ini >= 0) {
      if (i - 1 - ini > mejor[1] - mejor[0]) mejor = [ini, i - 1];
      ini = -1;
    }
  }
  return mejor;
}

// Rectángulo del libro dentro de la captura, o null si no se distingue (foto normal).
function zonaLibro(bm) {
  if (!bm || bm.ancho < 200 || bm.alto < 200) return null;
  const fondo = colorFondo(bm);
  const pasoX = Math.max(1, Math.floor(bm.ancho / 400)); const pasoY = Math.max(1, Math.floor(bm.alto / 400));
  const columnas = []; const nFilas = Math.ceil(bm.alto / pasoY);
  for (let x = 0; x < bm.ancho; x += pasoX) {
    let c = 0; for (let y = 0; y < bm.alto; y += pasoY) if (distinto(pixel(bm, x, y), fondo)) c++;
    columnas.push(c / nFilas);
  }
  const [c0, c1] = tramoMasLargo(columnas, 0.45);
  if (c1 < c0) return null;
  const x0 = c0 * pasoX; const x1 = Math.min(bm.ancho - 1, c1 * pasoX + pasoX - 1);
  const filas = []; const nCols = Math.ceil((x1 - x0 + 1) / pasoX);
  for (let y = 0; y < bm.alto; y += pasoY) {
    let c = 0; for (let x = x0; x <= x1; x += pasoX) if (distinto(pixel(bm, x, y), fondo)) c++;
    filas.push(c / nCols);
  }
  const [f0, f1] = tramoMasLargo(filas, 0.45);
  if (f1 < f0) return null;
  const y0 = f0 * pasoY; const y1 = Math.min(bm.alto - 1, f1 * pasoY + pasoY - 1);
  const r = { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  // Si casi toda la imagen es «libro», no hay visor que quitar.
  if (r.w * r.h > bm.ancho * bm.alto * 0.92 || r.w < bm.ancho * 0.3 || r.h < bm.alto * 0.3) return null;
  return r;
}

// Una doble página (más ancha que alta) se lee mitad a mitad.
function partes(r) {
  if (r.w / r.h < 1.2) return [r];
  const m = Math.floor(r.w / 2);
  return [{ x: r.x, y: r.y, w: m, h: r.h }, { x: r.x + m, y: r.y, w: r.w - m, h: r.h }];
}

module.exports = { zonaLibro, partes, colorFondo };
