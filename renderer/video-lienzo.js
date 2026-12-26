// Dibujo de los fotogramas de los vídeos de estudio (se usa en una ventana oculta).
// preparar(datos) recibe el guion y la línea de tiempo; lote(desde, n, fps) devuelve
// n fotogramas en JPEG. Todo depende solo del instante t: el resultado es siempre igual.
/* eslint-disable no-unused-vars */
let G = null; let L = null; let W = 1280; let H = 720; let MARCA = '';
const cv = document.getElementById('lienzo');
const ctx = cv.getContext('2d');
const LETRA = '"Segoe UI", "Nunito", "DejaVu Sans", Arial, sans-serif';
const EMOJI = '"Segoe UI Emoji", "Noto Color Emoji", "Apple Color Emoji", sans-serif';
const PALETAS = [
  { bg: '#FFF4D6', acc: '#2E8B57' }, { bg: '#E3F0FF', acc: '#2166AC' }, { bg: '#FFECEC', acc: '#C84646' },
  { bg: '#E8F7EC', acc: '#1E8A5A' }, { bg: '#FDEBFF', acc: '#A0339A' }, { bg: '#E6FAFA', acc: '#0F7F86' },
];
const FIJAS = { recuerda: { bg: '#FFF6DC', acc: '#D68C00' }, pregunta: { bg: '#F0E8FF', acc: '#6E3CB4' }, ejemplo: { bg: '#E9F6F1', acc: '#137A63' }, error: { bg: '#F7F1EA', acc: '#C84646' }, vocabulario: { bg: '#EAF2FF', acc: '#2457C5' } };

const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;
const rebote = (x) => { x = clamp(x); const c = 1.70158 + 1; return 1 + c * (x - 1) ** 3 + 1.70158 * (x - 1) ** 2; };
function mezcla(c1, c2, k) {
  const a = parseInt(c1.slice(1), 16); const b = parseInt(c2.slice(1), 16);
  const ch = (s) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
  return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
}

function preparar(d) {
  G = d.guion; L = d.linea; W = d.ancho; H = d.alto; MARCA = d.marca || '';
  cv.width = W; cv.height = H;
  let k = 0;
  G.escenas.forEach((e) => { e._pal = FIJAS[e.tipo] || PALETAS[k++ % PALETAS.length]; });
}

function lote(desde, n, fps) {
  const out = [];
  for (let f = desde; f < desde + n; f++) { dibujar(f / fps); out.push(cv.toDataURL('image/jpeg', 0.9)); }
  return out;
}

// ---------- utilidades de dibujo ----------
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function lineas(texto, max, size, peso = 700) {
  ctx.font = `${peso} ${size}px ${LETRA}`;
  const palabras = String(texto || '').split(/\s+/); const out = []; let act = '';
  for (const p of palabras) {
    const prueba = act ? `${act} ${p}` : p;
    if (ctx.measureText(prueba).width > max && act) { out.push(act); act = p; } else act = prueba;
  }
  if (act) out.push(act);
  return out;
}
// Busca el tamaño de letra más grande con el que el texto cabe en «maxLineas».
function ajustar(texto, max, maxLineas, grande, peque, peso = 700) {
  for (let s = grande; s >= peque; s -= 2) { const l = lineas(texto, max, s, peso); if (l.length <= maxLineas) return { s, l }; }
  const l = lineas(texto, max, peque, peso);
  if (l.length > maxLineas) { l.length = maxLineas; l[maxLineas - 1] = `${l[maxLineas - 1].replace(/\s*\S*$/, '')}…`; }
  return { s: peque, l };
}
function texto(lin, x, y, s, color, { peso = 700, alinear = 'left', alto = 1.22, alpha = 1 } = {}) {
  ctx.save(); ctx.globalAlpha *= alpha; ctx.fillStyle = color; ctx.textAlign = alinear; ctx.textBaseline = 'middle';
  ctx.font = `${peso} ${s}px ${LETRA}`;
  const total = (lin.length - 1) * s * alto;
  lin.forEach((l, i) => ctx.fillText(l, x, y - total / 2 + i * s * alto));
  ctx.restore();
}
function emoji(e, x, y, size, { escala = 1, giro = 0, alpha = 1 } = {}) {
  if (!e) return;
  ctx.save(); ctx.globalAlpha *= alpha; ctx.translate(x, y); ctx.rotate(giro); ctx.scale(escala, escala);
  ctx.font = `${size}px ${EMOJI}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(e, 0, size * 0.04);
  ctx.restore();
}
function burbujas(bg, t) {
  for (let k = 0; k < 7; k++) {
    const x = ((k * 233 + t * (10 + k * 2)) % (W + 240)) - 120; const y = 110 + ((k * 137) % (H - 220));
    const r = 36 + (k % 3) * 18;
    ctx.fillStyle = mezcla(bg, '#ffffff', 0.5); ctx.beginPath(); ctx.arc(x, y + Math.sin(t + k) * 10, r, 0, Math.PI * 2); ctx.fill();
  }
}
function barraTitulo(e, lt) {
  const a = ease(lt / 0.6); const y = 28 - 30 * (1 - a);
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = e._pal.acc; rr(40, y, W - 80, 92, 26); ctx.fill();
  emoji(e.emoji, 96, y + 46, 50, { escala: rebote((lt - 0.2) / 0.5) });
  const t = ajustar(e.titulo, W - 260, 1, 46, 30);
  texto(t.l, 140, y + 47, t.s, '#fff');
  ctx.restore();
}
function circuloIcono(x, y, r, color, e, k) {
  ctx.save(); ctx.translate(x, y); ctx.scale(k, k);
  ctx.fillStyle = color; ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  if (e) emoji(e, 0, 0, r * 1.15); else texto(['✓'], 0, 1, r * 1.1, '#fff', { alinear: 'center' });
  ctx.restore();
}
function flecha(x1, y1, x2, y2, color, k) {
  if (k <= 0) return;
  const x = x1 + (x2 - x1) * k; const y = y1 + (y2 - y1) * k;
  ctx.save(); ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x, y); ctx.stroke();
  const ang = Math.atan2(y2 - y1, x2 - x1);
  ctx.beginPath(); ctx.moveTo(x + Math.cos(ang) * 6, y + Math.sin(ang) * 6);
  ctx.lineTo(x - Math.cos(ang - 0.5) * 20, y - Math.sin(ang - 0.5) * 20); ctx.lineTo(x - Math.cos(ang + 0.5) * 20, y - Math.sin(ang + 0.5) * 20); ctx.closePath(); ctx.fill();
  ctx.restore();
}
function confeti(t, desde) {
  const colores = ['#F5B700', '#E8505B', '#2E8B57', '#2166AC', '#A0339A', '#0F7F86'];
  for (let k = 0; k < 70; k++) {
    const lt = t - desde - (k % 10) * 0.08; if (lt < 0) continue;
    const x = ((k * 97) % W) + Math.sin(lt * 2 + k) * 30; const y = -20 + ((lt * (120 + (k % 7) * 25) + (k * 53) % 200) % (H + 40));
    ctx.save(); ctx.translate(x, y); ctx.rotate(lt * 3 + k); ctx.fillStyle = colores[k % colores.length]; ctx.fillRect(-7, -4, 14, 8); ctx.restore();
  }
}
// Elemento actual (el último que ha aparecido) de una escena con lista.
function actual(es, t) { let k = -1; es.marcas.forEach((m, j) => { if (t >= m) k = j; }); return k; }

// ---------- escenas ----------
function portada(e, es, t, lt) {
  burbujas(e._pal.bg, t);
  const a = ease(lt / 0.8);
  const ti = ajustar(e.titulo, W * 0.55, 3, 66, 38);
  texto(ti.l, 80, H * 0.42 - 30 * (1 - a), ti.s, e._pal.acc, { alpha: a });
  if (G.materia) texto([G.materia], 82, H * 0.42 + (ti.l.length * ti.s * 1.22) / 2 + 40, 30, '#555', { peso: 600, alpha: ease((lt - 0.5) / 0.7) });
  emoji(e.emoji, W * 0.77, H * 0.45 + Math.sin(t * 2) * 12, 230, { escala: rebote(lt / 0.9), giro: Math.sin(t * 1.3) * 0.06 });
}

function lista(e, es, t, lt) {
  barraTitulo(e, lt);
  const n = e.elementos.length; const paso = Math.min(120, 440 / Math.max(1, n)); const y0 = 170 + paso / 2 + (440 - paso * n) / 2;
  const k = actual(es, t);
  e.elementos.forEach((el, j) => {
    const m = es.marcas[j]; if (t < m) return;
    const a = ease((t - m) / 0.6); const y = y0 + j * paso; const x = 92 + 60 * (1 - a);
    if (j === k) { ctx.fillStyle = mezcla(e._pal.bg, '#ffffff', 0.85); rr(50, y - paso / 2 + 8, 780, paso - 16, 20); ctx.fill(); }
    circuloIcono(x, y, 30, e._pal.acc, el.emoji, rebote((t - m) / 0.5));
    const tx = ajustar(el.texto, 680, 2, 34, 24);
    texto(tx.l, x + 52, y, tx.s, '#262b36', { alpha: a });
  });
  const e2 = k >= 0 && e.elementos[k].emoji ? e.elementos[k].emoji : e.emoji;
  const desde = k >= 0 ? es.marcas[k] : es.inicio;
  emoji(e2, 1040, 400 + Math.sin(t * 2) * 14, 210, { escala: 0.6 + 0.4 * rebote((t - desde) / 0.6), giro: Math.sin(t * 1.5) * 0.07 });
}

function pasos(e, es, t, lt) {
  barraTitulo(e, lt);
  const n = e.elementos.length; const hueco = 56; const ancho = Math.min(300, (W - 120 - hueco * (n - 1)) / n);
  const x0 = (W - (ancho * n + hueco * (n - 1))) / 2; const yC = 420;
  const k = actual(es, t);
  e.elementos.forEach((el, j) => {
    const m = es.marcas[j]; if (t < m) return;
    const a = ease((t - m) / 0.6); const x = x0 + j * (ancho + hueco); const s = j === k ? 1 + 0.04 * Math.sin(t * 4) : 1;
    ctx.save(); ctx.translate(x + ancho / 2, yC); ctx.scale(s * (0.7 + 0.3 * a), s * (0.7 + 0.3 * a)); ctx.globalAlpha = a;
    ctx.fillStyle = '#fff'; ctx.strokeStyle = j === k ? e._pal.acc : mezcla(e._pal.acc, '#ffffff', 0.55); ctx.lineWidth = j === k ? 6 : 3;
    rr(-ancho / 2, -170, ancho, 340, 26); ctx.fill(); ctx.stroke();
    ctx.fillStyle = e._pal.acc; ctx.beginPath(); ctx.arc(-ancho / 2 + 34, -136, 22, 0, Math.PI * 2); ctx.fill();
    texto([String(j + 1)], -ancho / 2 + 34, -135, 26, '#fff', { alinear: 'center' });
    emoji(el.emoji || e.emoji, 0, -80, 80);
    const tx = ajustar(el.texto, ancho - 30, 4, 28, 18);
    texto(tx.l, 0, 70, tx.s, '#262b36', { alinear: 'center' });
    ctx.restore();
    if (j > 0) flecha(x - hueco + 8, yC, x - 8, yC, e._pal.acc, ease((t - m) / 0.4));
  });
}

function comparar(e, es, t, lt) {
  barraTitulo(e, lt);
  const cols = [{ x: 60, lado: 'izquierda' }, { x: W / 2 + 30, lado: 'derecha' }]; const ancho = W / 2 - 90;
  cols.forEach((c, ci) => {
    const a = ease((lt - 0.3 - ci * 0.3) / 0.6);
    ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = ci ? (e.tipo === 'error' ? '#1E8A5A' : mezcla(e._pal.acc, '#000000', 0.15)) : e._pal.acc; rr(c.x, 150, ancho, 70, 20); ctx.fill(); ctx.restore();
    const tc = ajustar(e.encabezados[ci] || '', ancho - 40, 1, 36, 22);
    texto(tc.l, c.x + ancho / 2, 186, tc.s, '#fff', { alinear: 'center', alpha: a });
    const items = e.elementos.map((el, j) => ({ el, j })).filter(({ el }) => (ci ? el.lado === 'derecha' : el.lado !== 'derecha'));
    items.forEach(({ el, j }, r) => {
      const m = es.marcas[j]; if (t < m) return;
      const b = ease((t - m) / 0.5); const y = 290 + r * 105;
      ctx.save(); ctx.globalAlpha = b; ctx.fillStyle = '#fff'; rr(c.x + (ci ? 30 : -30) * (1 - b), y - 42, ancho, 84, 18); ctx.fill(); ctx.restore();
      if (el.emoji) emoji(el.emoji, c.x + 44, y, 46, { alpha: b });
      const tx = ajustar(el.texto, ancho - (el.emoji ? 100 : 40), 2, 28, 20);
      texto(tx.l, c.x + (el.emoji ? 84 : 24), y, tx.s, '#262b36', { alpha: b });
    });
  });
  if (e.tipo === 'error') return;
  const v = rebote((lt - 0.8) / 0.5);
  circuloIcono(W / 2, 185, 34, '#F5B700', '', v); texto(['VS'], W / 2, 186, 26 * Math.max(0.01, v), '#fff', { alinear: 'center' });
}

// Ejercicio resuelto: enunciado arriba, los pasos uno a uno y el resultado al final.
function ejemplo(e, es, t, lt) {
  barraTitulo(e, lt);
  const a = ease((lt - 0.2) / 0.6);
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#fff'; ctx.strokeStyle = e._pal.acc; ctx.lineWidth = 4; rr(60, 140, W - 120, 118, 22); ctx.fill(); ctx.stroke(); ctx.restore();
  const q = ajustar(e.pregunta, W - 180, 3, 32, 22);
  texto(q.l, W / 2, 200, q.s, '#262b36', { alinear: 'center', alpha: a });
  const n = e.elementos.length; const hayRes = !!e.respuesta;
  const alto = hayRes ? 290 : 380; const paso = Math.min(92, alto / Math.max(1, n)); const k = actual(es, t);
  e.elementos.forEach((el, j) => {
    const m = es.marcas[j]; if (t < m) return;
    const b = ease((t - m) / 0.5); const y = 274 + paso * (j + 0.5);
    if (j === k && !(hayRes && t >= es.respuesta)) { ctx.fillStyle = mezcla(e._pal.bg, '#ffffff', 0.85); rr(60, y - paso / 2 + 4, W - 120, paso - 8, 18); ctx.fill(); }
    ctx.fillStyle = e._pal.acc; ctx.beginPath(); ctx.arc(104, y, 24 * rebote((t - m) / 0.5), 0, Math.PI * 2); ctx.fill();
    texto([String(j + 1)], 104, y + 1, 26, '#fff', { alinear: 'center', alpha: b });
    const tx = ajustar(el.texto, W - 330, 2, 32, 22);
    texto(tx.l, 150, y, tx.s, '#262b36', { alpha: b });
    if (el.emoji) emoji(el.emoji, W - 112, y, 46, { alpha: b });
  });
  if (hayRes && t >= es.respuesta) {
    const b = ease((t - es.respuesta) / 0.4);
    ctx.save(); ctx.globalAlpha = b; ctx.fillStyle = '#2E8B57'; rr(60, 574, W - 120, 84, 22); ctx.fill(); ctx.restore();
    const r = ajustar(`✓ ${e.respuesta}`, W - 180, 2, 38, 22);
    texto(r.l, W / 2, 617, r.s, '#fff', { alinear: 'center', alpha: b });
  }
}

function vocabulario(e, es, t, lt) {
  barraTitulo(e, lt);
  const n = e.elementos.length; const dosCol = n > 2; const ancho = dosCol ? (W - 150) / 2 : W - 160; const alto = 200;
  e.elementos.forEach((el, j) => {
    const m = es.marcas[j]; if (t < m) return;
    const a = ease((t - m) / 0.6); const col = dosCol ? j % 2 : 0; const fila = dosCol ? Math.floor(j / 2) : j;
    const x = 60 + col * (ancho + 30); const y = 160 + fila * (alto + 30);
    const [termino, ...resto] = String(el.texto).split(':');
    ctx.save(); ctx.globalAlpha = a; ctx.translate(x + ancho / 2, y + alto / 2); ctx.scale(1, 0.3 + 0.7 * a); ctx.translate(-(x + ancho / 2), -(y + alto / 2));
    ctx.fillStyle = '#fff'; ctx.strokeStyle = e._pal.acc; ctx.lineWidth = 4; rr(x, y, ancho, alto, 22); ctx.fill(); ctx.stroke();
    ctx.fillStyle = e._pal.acc; rr(x, y, 14, alto, 7); ctx.fill();
    const tt = ajustar(termino.trim(), ancho - 60, 1, 38, 24);
    texto(tt.l, x + 36, y + 48, tt.s, e._pal.acc);
    const td = ajustar(resto.join(':').trim(), ancho - 60, 3, 28, 18, 600);
    texto(td.l, x + 36, y + 128, td.s, '#262b36', { peso: 600 });
    ctx.restore();
  });
}

function recuerda(e, es, t, lt) {
  barraTitulo(e, lt);
  const n = e.elementos.length; const caja = { x: 90, y: 160, w: W - 180, h: 470 };
  const a = ease(lt / 0.6);
  ctx.save(); ctx.globalAlpha = a; ctx.fillStyle = '#fff'; ctx.strokeStyle = e._pal.acc; ctx.lineWidth = 6; rr(caja.x, caja.y, caja.w, caja.h, 30); ctx.fill(); ctx.stroke(); ctx.restore();
  emoji('⭐', caja.x + caja.w - 20, caja.y + 10, 80, { giro: t * 0.8, alpha: a });
  const paso = Math.min(105, (caja.h - 40) / Math.max(1, n));
  e.elementos.forEach((el, j) => {
    const m = es.marcas[j]; if (t < m) return;
    const b = ease((t - m) / 0.5); const y = caja.y + 20 + paso * (j + 0.5) + (caja.h - 40 - paso * n) / 2;
    emoji('⭐', caja.x + 60, y, 40, { escala: rebote((t - m) / 0.5) });
    const tx = ajustar(el.texto, caja.w - 150, 2, 34, 22);
    texto(tx.l, caja.x + 100, y, tx.s, '#262b36', { alpha: b });
  });
}

function pregunta(e, es, t, lt) {
  barraTitulo(e, lt);
  const q = ajustar(e.pregunta, W - 200, 3, 42, 26);
  texto(q.l, W / 2, 215, q.s, '#2b2440', { alinear: 'center', alpha: ease((lt - 0.3) / 0.6) });
  const n = e.opciones.length; const ancho = n > 2 ? (W - 220) / 2 : W - 300; const alto = 86;
  const resp = t >= es.respuesta;
  e.opciones.forEach((o, j) => {
    const a = ease((lt - 0.8 - j * 0.25) / 0.5); if (a <= 0) return;
    const col = n > 2 ? j % 2 : 0; const fila = n > 2 ? Math.floor(j / 2) : j;
    const x = (n > 2 ? 90 : 150) + col * (ancho + 40); const y = 320 + fila * (alto + 24);
    const ok = o === e.respuesta; const k = resp ? ease((t - es.respuesta) / 0.4) : 0;
    const s = ok && resp ? 1 + 0.06 * rebote((t - es.respuesta) / 0.5) - 0.06 : 1;
    ctx.save(); ctx.globalAlpha = a * (resp && !ok ? 1 - 0.55 * k : 1);
    ctx.translate(x + ancho / 2, y + alto / 2); ctx.scale(s, s); ctx.translate(-(x + ancho / 2), -(y + alto / 2));
    ctx.fillStyle = ok && resp ? mezcla('#ffffff', '#3CAA5A', k) : '#fff'; ctx.strokeStyle = ok && resp ? '#2E8B57' : e._pal.acc; ctx.lineWidth = 4;
    rr(x, y, ancho, alto, 24); ctx.fill(); ctx.stroke();
    ctx.fillStyle = e._pal.acc; ctx.beginPath(); ctx.arc(x + 44, y + alto / 2, 24, 0, Math.PI * 2); ctx.fill();
    texto([ok && resp ? '✓' : String.fromCharCode(65 + j)], x + 44, y + alto / 2 + 1, 26, '#fff', { alinear: 'center' });
    const tx = ajustar(o, ancho - 110, 2, 30, 20);
    texto(tx.l, x + 84, y + alto / 2, tx.s, ok && resp ? (k > 0.5 ? '#fff' : '#262b36') : '#262b36');
    ctx.restore();
  });
  if (t >= es.pausa && t < es.respuesta) {
    const queda = es.respuesta - t; const p = 1 - (queda % 1);
    const cx = W - 140; const cy = 620;
    ctx.fillStyle = e._pal.acc; ctx.beginPath(); ctx.arc(cx, cy, 52, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(cx, cy, 42, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * p); ctx.stroke();
    texto([String(Math.ceil(queda))], cx, cy + 2, 46, '#fff', { alinear: 'center' });
    texto(['¡Piénsalo!'], cx - 80, cy, 30, e._pal.acc, { alinear: 'right' });
  }
  if (resp) { confeti(t, es.respuesta); emoji('🎉', W - 140, 620, 90, { escala: rebote((t - es.respuesta) / 0.6) }); }
}

function final(e, es, t, lt) {
  burbujas(e._pal.bg, t); confeti(t, es.inicio + 0.3);
  emoji(e.emoji || '🎉', W / 2, 270 + Math.sin(t * 2.5) * 12, 180, { escala: rebote(lt / 0.8) });
  const ti = ajustar(e.titulo, W - 200, 2, 60, 36);
  texto(ti.l, W / 2, 470, ti.s, e._pal.acc, { alinear: 'center', alpha: ease((lt - 0.3) / 0.6) });
  texto([G.titulo || ''], W / 2, 560, 28, '#555', { alinear: 'center', peso: 600, alpha: ease((lt - 0.8) / 0.6) });
}

const PINTAR = { portada, lista, pasos, comparar, ejemplo, error: comparar, vocabulario, recuerda, pregunta, final };

function dibujar(t) {
  let i = L.escenas.findIndex((es) => t < es.fin); if (i < 0) i = L.escenas.length - 1;
  const e = G.escenas[i]; const es = L.escenas[i]; const lt = t - es.inicio;
  ctx.fillStyle = e._pal.bg; ctx.fillRect(0, 0, W, H);
  if (e.tipo !== 'portada' && e.tipo !== 'final') burbujas(e._pal.bg, t);
  (PINTAR[e.tipo] || lista)(e, es, t, lt);
  // Pie: sello y barra de progreso.
  ctx.fillStyle = 'rgba(255,255,255,0.75)'; rr(24, H - 46, 380, 32, 16); ctx.fill();
  texto([MARCA], 40, H - 30, 18, '#666', { peso: 700 });
  ctx.fillStyle = '#dcdcdc'; rr(430, H - 36, W - 470, 12, 6); ctx.fill();
  ctx.fillStyle = e._pal.acc; rr(430, H - 36, Math.max(12, (W - 470) * clamp(t / L.total)), 12, 6); ctx.fill();
  // Fundido entre escenas.
  const f = Math.max(clamp(1 - (t - (i ? es.inicio - 0.05 : 0)) / 0.3), clamp(1 - (es.fin - t) / 0.3));
  if (f > 0) { ctx.fillStyle = `rgba(255,255,255,${f * 0.9})`; ctx.fillRect(0, 0, W, H); }
}
