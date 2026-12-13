// Descarga la voz gratuita que va dentro del instalador (Piper + voz española «sharvard»).
// Se ejecuta al compilar (GitHub Actions) y deja todo en recursos/voz/ (no se sube al repositorio).
//   node scripts/preparar-voz.js
// Licencias: Piper (MIT, github.com/rhasspy/piper); voz es_ES-sharvard (datos CC BY 3.0, Univ. de Edimburgo).
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const VERSION_PIPER = '2023.11.14-2';
const PIPER = {
  win32: `https://github.com/rhasspy/piper/releases/download/${VERSION_PIPER}/piper_windows_amd64.zip`,
  linux: `https://github.com/rhasspy/piper/releases/download/${VERSION_PIPER}/piper_linux_x86_64.tar.gz`,
};
const VOZ = 'es_ES-sharvard-medium';
const URL_VOZ = `https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-${VOZ}.tar.bz2`;

const destino = path.join(__dirname, '..', 'recursos', 'voz');
const exe = path.join(destino, 'piper', process.platform === 'win32' ? 'piper.exe' : 'piper');
const modelo = path.join(destino, `${VOZ}.onnx`);

// En Windows se usa el tar del sistema (bsdtar), que abre .zip y .tar.bz2.
const TAR = process.platform === 'win32' ? path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe') : 'tar';

function bajar(url, ruta) {
  console.log('Descargando', url);
  execFileSync(process.platform === 'win32' ? 'curl.exe' : 'curl', ['-fsSL', '--retry', '3', '-o', ruta, url], { stdio: 'inherit' });
}

if (fs.existsSync(exe) && fs.existsSync(modelo) && fs.existsSync(`${modelo}.json`) && !process.argv.includes('--forzar')) {
  console.log('La voz ya está preparada en', destino);
  process.exit(0);
}
if (!PIPER[process.platform]) { console.error('Sistema no previsto:', process.platform); process.exit(1); }
fs.rmSync(destino, { recursive: true, force: true });
fs.mkdirSync(destino, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-voz-'));
try {
  // 1) Programa Piper (con sus librerías y los datos de pronunciación de eSpeak).
  const paquete = path.join(tmp, path.basename(PIPER[process.platform]));
  bajar(PIPER[process.platform], paquete);
  execFileSync(TAR, ['-xf', paquete, '-C', destino], { stdio: 'inherit' });
  if (!fs.existsSync(exe)) throw new Error(`No aparece ${exe} tras descomprimir.`);
  if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);

  // 2) Voz española (mujer y hombre; la app usa la de mujer).
  const tarVoz = path.join(tmp, 'voz.tar.bz2');
  bajar(URL_VOZ, tarVoz);
  execFileSync(TAR, ['-xjf', tarVoz, '-C', tmp], { stdio: 'inherit' });
  const dirVoz = path.join(tmp, `vits-piper-${VOZ}`);
  const onnx = fs.readFileSync(path.join(dirVoz, `${VOZ}.onnx`));
  // Esta copia del modelo está marcada con la versión 9 del formato ONNX y el Piper de
  // escritorio admite hasta la 8. El contenido es compatible: solo se cambia esa marca
  // (campo ir_version, que va al principio del archivo).
  if (onnx[0] === 0x08 && onnx[1] > 8) onnx[1] = 8;
  fs.writeFileSync(modelo, onnx);
  fs.copyFileSync(path.join(dirVoz, `${VOZ}.onnx.json`), `${modelo}.json`);
  fs.writeFileSync(path.join(destino, 'LEEME-voz.txt'), [
    'Voz incluida en EstudIA para los vídeos de estudio.',
    `Programa: Piper ${VERSION_PIPER} (licencia MIT) https://github.com/rhasspy/piper`,
    `Voz: ${VOZ}. Datos: Sharvard corpus, Universidad de Edimburgo (CC BY 3.0) https://datashare.ed.ac.uk/handle/10283/574`,
    '', fs.readFileSync(path.join(dirVoz, 'MODEL_CARD'), 'utf8'),
  ].join('\n'));

  // 3) Prueba rápida: que hable.
  const prueba = path.join(tmp, 'prueba.wav');
  execFileSync(exe, ['-m', modelo, '-s', '1', '-q', '-f', prueba], { input: 'Hola, la voz funciona.', cwd: path.dirname(exe) });
  if (!fs.existsSync(prueba) || fs.statSync(prueba).size < 10000) throw new Error('La prueba de la voz no ha generado audio.');
  console.log('Voz preparada y probada en', destino);
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
