// Voz de los vídeos. Tres motores:
//  - «piper»: voz neuronal gratuita que funciona en el propio PC, sin Internet (va incluida).
//  - «google»: voces de Google Cloud Text-to-Speech (más naturales; necesitan su clave).
//  - «windows»: las voces de Windows, solo como plan B si falla la voz incluida.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const FRECUENCIA = 22050; // muestras por segundo del audio final (mono, 16 bits)

// ---------- WAV ----------
function leerWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') throw new Error('El audio no es un WAV válido.');
  let pos = 12; let fmt = null; let datos = null;
  while (pos + 8 <= buf.length) {
    const id = buf.toString('ascii', pos, pos + 4); let tam = buf.readUInt32LE(pos + 4);
    if (id === 'data' && (tam === 0 || tam === 0xffffffff || pos + 8 + tam > buf.length)) tam = buf.length - pos - 8; // WAV escrito «en streaming»
    if (id === 'fmt ') fmt = { formato: buf.readUInt16LE(pos + 8), canales: buf.readUInt16LE(pos + 10), frecuencia: buf.readUInt32LE(pos + 12), bits: buf.readUInt16LE(pos + 22) };
    if (id === 'data') { datos = buf.subarray(pos + 8, pos + 8 + tam); break; }
    pos += 8 + tam + (tam % 2);
  }
  if (!fmt || !datos) throw new Error('El audio no tiene datos.');
  if (fmt.formato !== 1 || fmt.bits !== 16) throw new Error('Formato de audio no admitido.');
  // A mono y a la frecuencia común.
  const n = Math.floor(datos.length / 2 / fmt.canales);
  let mono = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < fmt.canales; c++) s += datos.readInt16LE((i * fmt.canales + c) * 2);
    mono[i] = Math.round(s / fmt.canales);
  }
  if (fmt.frecuencia !== FRECUENCIA) mono = remuestrear(mono, fmt.frecuencia, FRECUENCIA);
  return mono;
}

function remuestrear(m, de, a) {
  const n = Math.floor((m.length * a) / de); const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * de) / a; const j = Math.floor(x); const f = x - j;
    out[i] = Math.round((m[j] || 0) * (1 - f) + (m[j + 1] !== undefined ? m[j + 1] : m[j] || 0) * f);
  }
  return out;
}

function escribirWav(muestras, ruta) {
  const datos = Buffer.alloc(muestras.length * 2);
  for (let i = 0; i < muestras.length; i++) datos.writeInt16LE(muestras[i], i * 2);
  const cab = Buffer.alloc(44);
  cab.write('RIFF', 0); cab.writeUInt32LE(36 + datos.length, 4); cab.write('WAVE', 8);
  cab.write('fmt ', 12); cab.writeUInt32LE(16, 16); cab.writeUInt16LE(1, 20); cab.writeUInt16LE(1, 22);
  cab.writeUInt32LE(FRECUENCIA, 24); cab.writeUInt32LE(FRECUENCIA * 2, 28); cab.writeUInt16LE(2, 32); cab.writeUInt16LE(16, 34);
  cab.write('data', 36); cab.writeUInt32LE(datos.length, 40);
  fs.writeFileSync(ruta, Buffer.concat([cab, datos]));
}

// Junta los trozos de voz, cada uno en su instante (segundos), en una sola pista.
function mezclar(trozos, total) {
  const pista = new Int16Array(Math.ceil(total * FRECUENCIA));
  for (const t of trozos) {
    const ini = Math.round(t.inicio * FRECUENCIA);
    for (let i = 0; i < t.muestras.length && ini + i < pista.length; i++) {
      pista[ini + i] = Math.max(-32768, Math.min(32767, pista[ini + i] + t.muestras[i]));
    }
  }
  return pista;
}

// ---------- Piper (incluida en la app) ----------
function rutasPiper(dirRecursos) {
  const dir = path.join(dirRecursos, 'voz');
  const exe = path.join(dir, 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper');
  const modelo = path.join(dir, 'es_ES-sharvard-medium.onnx');
  return { dir, exe, modelo, existe: fs.existsSync(exe) && fs.existsSync(modelo) && fs.existsSync(`${modelo}.json`) };
}

// Todas las frases en una sola llamada (el modelo se carga una vez).
function sintetizarPiper(frases, dirSalida, { dirRecursos, hablante = 1, lentitud = 1.08, onFrase } = {}) {
  const P = rutasPiper(dirRecursos);
  if (!P.existe) return Promise.reject(new Error('No encuentro la voz incluida en la app.'));
  const archivos = frases.map((_, i) => path.join(dirSalida, `voz-${String(i).padStart(3, '0')}.wav`));
  return new Promise((resolve, reject) => {
    // Rutas relativas a la carpeta de Piper: con la ruta completa falla si alguna carpeta lleva
    // tildes o eñes (por ejemplo, C:\Users\José).
    const cwd = path.dirname(P.exe);
    const pr = spawn(P.exe, ['-m', path.relative(cwd, P.modelo), '--espeak_data', 'espeak-ng-data', '--json-input', '--length_scale', String(lentitud), '--sentence_silence', '0.25', '-q'], { cwd, windowsHide: true });
    let err = ''; let hechas = 0;
    pr.stderr.on('data', (d) => { err += d; if (err.length > 20000) err = err.slice(-10000); });
    pr.stdout.on('data', (d) => { hechas += String(d).split('\n').filter((l) => l.trim()).length; if (onFrase) onFrase(Math.min(hechas, frases.length), frases.length); });
    pr.on('error', (e) => reject(new Error(`No se ha podido arrancar la voz: ${e.message}`)));
    pr.on('close', (codigo) => {
      const faltan = archivos.filter((a) => !fs.existsSync(a));
      if (codigo !== 0 || faltan.length) return reject(new Error(`La voz ha fallado (código ${codigo}). ${err.split('\n').filter((l) => /error|exception/i.test(l)).slice(-2).join(' ')}`.trim()));
      resolve(archivos);
    });
    for (let i = 0; i < frases.length; i++) pr.stdin.write(`${JSON.stringify({ text: frases[i], output_file: archivos[i], speaker_id: hablante })}\n`);
    pr.stdin.end();
  });
}

// ---------- Google Cloud Text-to-Speech ----------
const VOCES_GOOGLE = [
  { id: 'es-ES-Chirp3-HD-Aoede', nombre: 'Mujer · muy natural (Chirp 3 HD)', precio: 30 },
  { id: 'es-ES-Chirp3-HD-Kore', nombre: 'Mujer 2 · muy natural (Chirp 3 HD)', precio: 30 },
  { id: 'es-ES-Chirp3-HD-Puck', nombre: 'Hombre · muy natural (Chirp 3 HD)', precio: 30 },
  { id: 'es-ES-Neural2-A', nombre: 'Mujer · natural (Neural2)', precio: 16 },
];
const URL_GOOGLE = () => process.env.ESTUDIA_TTS_URL || 'https://texttospeech.googleapis.com';

async function sintetizarGoogle(frases, dirSalida, { clave, voz = VOCES_GOOGLE[0].id, onFrase } = {}) {
  if (!clave) throw new Error('Falta la clave de Google para la voz. Ponla en ⚙ Ajustes → Voz de los vídeos.');
  const archivos = [];
  for (let i = 0; i < frases.length; i++) {
    const body = {
      input: { text: frases[i] },
      voice: { languageCode: voz.slice(0, 5), name: voz },
      audioConfig: { audioEncoding: 'LINEAR16', sampleRateHertz: FRECUENCIA, ...(/Chirp/.test(voz) ? {} : { speakingRate: 0.95 }) },
    };
    let r;
    try {
      r = await fetch(`${URL_GOOGLE()}/v1/text:synthesize`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-goog-api-key': clave }, body: JSON.stringify(body) });
    } catch (e) { throw new Error('No hay conexión con Google para la voz. Revisa Internet o usa la voz gratis incluida.'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const m = (j.error && j.error.message) || `error ${r.status}`;
      if (r.status === 400 && /API key/i.test(m)) throw new Error('La clave de Google no es válida. Revísala en Ajustes.');
      if (r.status === 403) throw new Error(`Google no deja usar la voz con esa clave (¿está activada la API «Cloud Text-to-Speech» en ese proyecto?). Detalle: ${m}`);
      throw new Error(`Google ha dado un error con la voz: ${m}`);
    }
    const ruta = path.join(dirSalida, `voz-${String(i).padStart(3, '0')}.wav`);
    fs.writeFileSync(ruta, Buffer.from(j.audioContent || '', 'base64'));
    archivos.push(ruta);
    if (onFrase) onFrase(i + 1, frases.length);
  }
  return archivos;
}

// ---------- Voces de Windows (plan B) ----------
function sintetizarWindows(frases, dirSalida, { onFrase } = {}) {
  if (process.platform !== 'win32') return Promise.reject(new Error('Las voces de Windows solo están en Windows.'));
  const lista = path.join(dirSalida, 'frases.json');
  const archivos = frases.map((_, i) => path.join(dirSalida, `voz-${String(i).padStart(3, '0')}.wav`));
  fs.writeFileSync(lista, JSON.stringify(frases.map((t, i) => ({ t, f: archivos[i] }))), 'utf8');
  const ps = `Add-Type -AssemblyName System.Speech
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like 'es-*' } | Select-Object -First 1
if ($v) { $s.SelectVoice($v.VoiceInfo.Name) }
$s.Rate = -1
$fmt = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(${FRECUENCIA}, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$items = Get-Content -Raw -Encoding UTF8 '${lista.replace(/'/g, "''")}' | ConvertFrom-Json
foreach ($i in $items) { $s.SetOutputToWaveFile($i.f, $fmt); $s.Speak($i.t); $s.SetOutputToNull(); Write-Output $i.f }`;
  return new Promise((resolve, reject) => {
    const pr = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', '-'], { windowsHide: true });
    let hechas = 0; let err = '';
    pr.stdout.on('data', (d) => { hechas += String(d).split('\n').filter((l) => l.trim()).length; if (onFrase) onFrase(Math.min(hechas, frases.length), frases.length); });
    pr.stderr.on('data', (d) => { err += d; });
    pr.on('error', (e) => reject(e));
    pr.on('close', () => {
      if (archivos.some((a) => !fs.existsSync(a))) return reject(new Error(`Las voces de Windows han fallado. ${err.slice(0, 300)}`));
      resolve(archivos);
    });
    pr.stdin.end(ps);
  });
}

// Pone voz a las frases. Devuelve, para cada una, sus muestras y su duración.
async function ponerVoz(frases, { motor = 'piper', dirRecursos, clave, voz, onFrase } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-voz-'));
  try {
    let archivos; let usado = motor; let aviso = '';
    if (motor === 'google') archivos = await sintetizarGoogle(frases, dir, { clave, voz, onFrase });
    else {
      try { archivos = await sintetizarPiper(frases, dir, { dirRecursos, onFrase }); } catch (e) {
        if (process.platform !== 'win32') throw e;
        archivos = await sintetizarWindows(frases, dir, { onFrase }); usado = 'windows';
        aviso = `La voz incluida ha fallado y he usado la de Windows (${e.message}).`;
      }
    }
    const trozos = archivos.map((a) => { const muestras = leerWav(fs.readFileSync(a)); return { muestras, segundos: muestras.length / FRECUENCIA }; });
    return { trozos, motor: usado, aviso, caracteres: frases.reduce((n, f) => n + f.length, 0) };
  } finally { borrarTemporal(dir); }
}

// En Windows el antivirus puede tener abierto un temporal un momento: se reintenta y, si no
// se deja borrar, no se estropea por eso un vídeo que ya está hecho.
function borrarTemporal(dir) {
  try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (_) { /* lo limpia Windows */ }
}

module.exports = { borrarTemporal, ponerVoz, leerWav, escribirWav, mezclar, remuestrear, rutasPiper, VOCES_GOOGLE, FRECUENCIA, sintetizarGoogle };
