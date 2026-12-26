// Montaje de los vídeos de estudio: guion → voz → línea de tiempo → fotogramas → MP4.
// Los fotogramas se dibujan en una ventana oculta (renderer/video-lienzo.html) y
// ffmpeg (incluido en la app) los junta con la voz en un MP4 H.264 + AAC.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const Voz = require('./voz');

const ANCHO = 1280; const ALTO = 720; const FPS = 25;
const PAUSA = 0.45; // silencio entre frases
const CUENTA_ATRAS = 4; // segundos para pensar la respuesta

// Frases que hay que poner en voz, en orden, con su sitio en el guion.
function frasesDe(guion) {
  const out = [];
  guion.escenas.forEach((e, i) => {
    if (e.locucion) out.push({ escena: i, clave: 'intro', texto: e.locucion });
    (e.elementos || []).forEach((el, j) => { if (el.locucion) out.push({ escena: i, clave: `el${j}`, texto: el.locucion }); });
    if ((e.tipo === 'pregunta' || e.tipo === 'ejemplo') && e.locucion_respuesta) out.push({ escena: i, clave: 'resp', texto: e.locucion_respuesta });
  });
  return out;
}

// Calcula cuándo empieza cada escena, cada elemento y cada frase de voz.
function lineaDeTiempo(guion, frases, segundos) {
  const dur = new Map(frases.map((f, k) => [`${f.escena}|${f.clave}`, segundos[k]]));
  const audio = []; const escenas = [];
  let t = 0.6;
  const decir = (i, clave) => {
    const d = dur.get(`${i}|${clave}`);
    if (d === undefined) return 0;
    audio.push({ indice: frases.findIndex((f) => f.escena === i && f.clave === clave), inicio: t });
    return d;
  };
  guion.escenas.forEach((e, i) => {
    const inicio = t; const marcas = [];
    let pausa = null; let respuesta = null;
    if (e.tipo === 'pregunta') {
      t += decir(i, 'intro') + 0.3;
      pausa = t; t += CUENTA_ATRAS; respuesta = t;
      t += decir(i, 'resp') + 0.8;
    } else {
      const dIntro = decir(i, 'intro');
      t += dIntro ? dIntro + PAUSA : 0.6;
      (e.elementos || []).forEach((el, j) => {
        marcas.push(t);
        const d = decir(i, `el${j}`);
        t += d ? d + PAUSA : 1.4;
      });
      if (e.tipo === 'ejemplo' && e.respuesta) { respuesta = t; t += (decir(i, 'resp') || 2) + 0.8; }
    }
    const minimo = e.tipo === 'portada' || e.tipo === 'final' ? 3.5 : 2.5;
    if (t - inicio < minimo) t = inicio + minimo;
    t += 0.7;
    escenas.push({ inicio, fin: t, marcas, pausa, respuesta });
  });
  return { escenas, audio, total: t + 0.6 };
}

function rutaFfmpeg() {
  let r = require('ffmpeg-static');
  if (r && r.includes('app.asar') && !r.includes('app.asar.unpacked')) r = r.replace('app.asar', 'app.asar.unpacked');
  if (!r || !fs.existsSync(r)) throw new Error('No encuentro el programa para montar vídeos (ffmpeg).');
  return r;
}

// Dibuja todos los fotogramas en una ventana oculta y los pasa a ffmpeg.
async function codificar({ BrowserWindow, guion, linea, wav, salida, marca, onProgreso }) {
  const win = new BrowserWindow({ show: false, width: ANCHO, height: ALTO, webPreferences: { sandbox: true, contextIsolation: true, backgroundThrottling: false, offscreen: false } });
  const ff = spawn(rutaFfmpeg(), ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-', '-i', wav,
    '-map', '0:v', '-map', '1:a', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-r', String(FPS),
    '-c:a', 'aac', '-b:a', '128k', '-shortest', '-movflags', '+faststart', salida], { windowsHide: true });
  let errFf = ''; ff.stderr.on('data', (d) => { errFf += d; });
  const terminado = new Promise((res) => ff.on('close', res));
  ff.stdin.on('error', () => {});
  const escribir = (buf) => new Promise((res) => { if (ff.stdin.write(buf)) res(); else ff.stdin.once('drain', res); });
  try {
    await win.loadFile(path.join(__dirname, '..', 'renderer', 'video-lienzo.html'));
    await win.webContents.executeJavaScript(`preparar(${JSON.stringify({ guion, linea, ancho: ANCHO, alto: ALTO, marca })}); true`);
    const total = Math.ceil(linea.total * FPS); const LOTE = 20;
    for (let f = 0; f < total; f += LOTE) {
      if (ff.exitCode !== null) break;
      const imgs = await win.webContents.executeJavaScript(`lote(${f}, ${Math.min(LOTE, total - f)}, ${FPS})`);
      for (const d of imgs) await escribir(Buffer.from(d.slice(d.indexOf(',') + 1), 'base64'));
      if (onProgreso) onProgreso(Math.min(1, (f + LOTE) / total));
    }
  } finally {
    ff.stdin.end();
    if (!win.isDestroyed()) win.destroy();
  }
  const codigo = await terminado;
  if (codigo !== 0 || !fs.existsSync(salida)) throw new Error(`No se ha podido montar el vídeo. ${errFf.slice(-300)}`);
}

// Vídeo completo a partir del guion.
async function crearVideo({ BrowserWindow, guion, salida, voz = {}, marca = 'EstudIA · Sello Sergio Moral', onProgreso = () => {} }) {
  const frases = frasesDe(guion);
  if (!frases.length) throw new Error('El guion no tiene nada que decir.');
  onProgreso({ fase: 'voz', texto: 'Poniendo la voz…', pct: 0 });
  const v = await Voz.ponerVoz(frases.map((f) => f.texto), { ...voz, onFrase: (n, de) => onProgreso({ fase: 'voz', texto: `Poniendo la voz… (${n} de ${de})`, pct: n / de }) });
  const linea = lineaDeTiempo(guion, frases, v.trozos.map((t) => t.segundos));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-video-'));
  try {
    const wav = path.join(dir, 'voz.wav');
    Voz.escribirWav(Voz.mezclar(linea.audio.map((a) => ({ inicio: a.inicio, muestras: v.trozos[a.indice].muestras })), linea.total), wav);
    fs.mkdirSync(path.dirname(salida), { recursive: true });
    await codificar({ BrowserWindow, guion, linea, wav, salida, marca,
      onProgreso: (p) => onProgreso({ fase: 'imagen', texto: `Montando el vídeo… ${Math.round(p * 100)} %`, pct: p }) });
  } finally { Voz.borrarTemporal(dir); }
  // Imagen de portada para el reproductor (un fotograma con el título ya dibujado).
  await new Promise((res) => {
    const p = spawn(rutaFfmpeg(), ['-y', '-loglevel', 'error', '-ss', '2', '-i', salida, '-frames:v', '1', '-q:v', '4', `${salida}.jpg`], { windowsHide: true });
    p.on('close', res); p.on('error', res);
  });
  // Índice del vídeo, para saltar a un apartado al repasar.
  const capitulos = [];
  guion.escenas.forEach((e, i) => {
    const titulo = e.tipo === 'pregunta' ? `🧠 ${e.pregunta}` : `${e.emoji ? `${e.emoji} ` : ''}${e.titulo}`;
    if (!capitulos.length || capitulos[capitulos.length - 1].titulo !== titulo) capitulos.push({ t: Math.round(linea.escenas[i].inicio * 10) / 10, titulo });
  });
  return { capitulos, segundos: Math.round(linea.total * 10) / 10, bytes: fs.statSync(salida).size, motorVoz: v.motor, aviso: v.aviso, caracteres: v.caracteres };
}

module.exports = { crearVideo, frasesDe, lineaDeTiempo, rutaFfmpeg, ANCHO, ALTO, FPS };
