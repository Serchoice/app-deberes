// Recorrido de «Matemáticas» en la app real: explicar, hacer juntos, practicar, ficha y problema propio (API simulada y Claude Pro).
//   electron test/e2e-mates.js        (OUT=carpeta para las capturas)
const { app, BrowserWindow, dialog, shell, clipboard } = require('electron');
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-test')); app.setPath('userData', dir);
require('./aislar')(dir);
const { Store } = require('../src/store');
const s = new Store(dir); s.setClave('1234'); s.data.apiKey = 'sk-ant-prueba'; s.save();
s.upsertPerfil({ nombre: 'Lucía', edad: 10, premios: [{ minimo: 7, premio: 'Elegir la peli' }], descanso: { activo: false } });
const out = process.env.OUT || dir; fs.mkdirSync(out, { recursive: true });
const pdf = path.join(out, 'ficha-mates.pdf');
dialog.showSaveDialog = async () => ({ canceled: false, filePath: pdf });
shell.openExternal = async () => {}; shell.openPath = async () => ''; shell.showItemInFolder = () => {};
// La ventana de impresión de Windows no se puede pulsar aquí: se comprueba lo que se le manda.
const impresos = []; let respuestaImpresora = [true, ''];
app.on('web-contents-created', (_e, wc) => {
  wc.print = (op, cb) => { impresos.push({ op, url: wc.getURL() }); setTimeout(() => cb(...respuestaImpresora), 50); };
  wc.on('console-message', (ev) => { if (ev.level === 'error') console.log('RENDERER:', ev.message); });
});
const mock = require('./mock-api')().then((srv) => { process.env.ESTUDIA_API_URL = `http://127.0.0.1:${srv.address().port}`; });
require('../main.js');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  try {
    await mock; await wait(1200);
    const win = BrowserWindow.getAllWindows()[0];
    const js = (c) => win.webContents.executeJavaScript(c);
    const shot = async (n) => { await wait(300); await win.webContents.capturePage().catch(() => {}); await wait(300); try { fs.writeFileSync(path.join(out, `${n}.png`), (await win.webContents.capturePage()).toPNG()); } catch (e) { console.log('sin captura', n, e.message); } };
    const hasta = async (c, que) => { for (let i = 0; i < 150; i++) { if (await js(`!!(${c})`)) return; await wait(100); } await shot('fallo'); throw new Error(`No llega: ${que || c}`); };
    const clic = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const quizVisible = `!document.getElementById('quiz').hidden`;
    const contestar = (bien) => js(`(() => { const p = Q.preguntas[Q.i]; const b = [...document.querySelectorAll('.opcion')].find((x) => !x.disabled && (p.opciones[x.dataset.op] === p.respuesta_correcta) === ${bien}); b.click(); })()`);
    const ok = (t) => console.log('OK', t);

    await js(`document.getElementById('claveEntrar').value='1234'; document.getElementById('btnEntrar').click()`); await hasta(`document.querySelector('.perfil[data-id]')`);
    await clic('.perfil[data-id]'); await hasta(`!document.getElementById('principal').hidden`);
    const pon = (id, v) => js(`document.getElementById('${id}').value = ${JSON.stringify(v)}`);
    const texto = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).innerText`);
    await clic('#btnMates'); await hasta(`!document.getElementById('mates').hidden && document.querySelectorAll('.mates-tema').length === 11`); await shot('m1-pantalla');

    // Explicar una división, todos los pasos
    await pon('mtOperacion', '845 : 7'); await clic('#mtVer'); await clic('#mpSig'); await clic('#mpTodo');
    assert.match(await texto('.mates-resultado'), /cociente 120 y resto 5/); await js(`document.getElementById('mtExplica').scrollIntoView()`); await shot('m2-division'); ok('explicar');
    await pon('mtOperacion', 'hola'); await clic('#mtVer'); assert.match(await texto('#mtError'), /No entiendo/);

    // Hacerla juntos: un fallo, corregirlo y terminar
    await pon('mtOperacion', '347 x 6'); await clic('#mtJuntos'); await pon('mpResp', '41'); await clic('#mpOk'); assert.match(await texto('#mpErr'), /otro intento/);
    for (const v of ['42', '28', '20']) { await pon('mpResp', v); await clic('#mpOk'); }
    assert.match(await texto('.mates-resultado'), /2082/); ok('hacerla juntos');

    // Problema guiado
    await clic('#mtGuiado');
    for (let i = 0; i < 25 && !(await js(`!!document.querySelector('#mtExplica .mates-resultado')`)); i++) { if (i === 3) await shot('m3-problema'); await js(`(document.getElementById('mpSig') || document.getElementById('mpVer')).click()`); }
    await js(`document.getElementById('mtExplica').scrollIntoView()`); await shot('m4-problema-final'); ok('problema guiado');

    // Practicar decimales (difícil): se corrige por el valor, no por el texto
    await js(`document.getElementById('mtNivel').value = '3'; document.getElementById('mtNivel').onchange()`); await wait(200);
    await clic('[data-tema=decimales]'); await shot('m5-tema'); await js(`document.getElementById('tCuantos').value = '5'`); await clic('#tOnline'); await hasta(quizVisible);
    assert.equal(await js(`esCorrecta({ respuesta_correcta: '3,5' }, '35') || !esCorrecta({ respuesta_correcta: '3,5' }, '3.5') || !esCorrecta({ respuesta_correcta: 'Oxígeno' }, 'el oxigeno') || esCorrecta({ respuesta_correcta: '5 km' }, '5 m')`), false);
    for (let i = 0; i < 5; i++) {
      if (i === 0) { for (const v of ['1', '1']) { await pon('qResp', v); await clic('#qComprobar'); } await clic('#qPasos'); await hasta(`document.querySelector('#vpCaja .mates-pasos')`); await clic('#mpTodo'); await shot('m6-ver-pasos'); await clic('#mNo'); } else { await js(`document.getElementById('qResp').value = Q.preguntas[Q.i].respuesta_correcta`); await clic('#qComprobar'); }
      await clic('#qSiguiente'); await wait(30);
    }
    await hasta(`document.querySelector('.nota-final')`); assert.equal(await texto('.nota-final'), '8');
    await clic('#qVolver'); await hasta(`/80% bien de 5/.test(document.querySelector('[data-tema=decimales]').innerText)`); ok('practicar');

    // Ficha para imprimir y su PDF
    await clic('[data-tema=multiplicacion]'); await clic('#tFicha'); await hasta(`!document.getElementById('principal').hidden && S.material && /Multiplicaciones/.test(S.material.datos.titulo)`);
    await js(`document.getElementById('expSol').checked = true; document.getElementById('btnPDF').click()`);
    for (let i = 0; i < 80 && !fs.existsSync(pdf); i++) await wait(100); assert.ok(fs.statSync(pdf).size > 5000); ok('ficha');

    // Problema propio con IA (simulada) y con Claude Pro
    await clic('#btnMates'); await hasta(`!document.getElementById('mates').hidden`); await clic('#mtIA'); assert.match(await texto('#mtProbError'), /Escribe el enunciado/);
    await pon('mtProblema', 'Tengo 96 huevos y los pongo en cajas de 12. ¿Cuántas cajas lleno?'); await clic('#mtIA');
    await hasta(`S.material && S.material.tipo === 'mates' && document.getElementById('cargando').hidden`); assert.equal(await js(`S.material.datos.preguntas.length`), 5); await shot('m7-explicado'); ok('problema con IA');
    await clic('#btnMates'); await clic('#mtPro'); await hasta(`document.getElementById('pPegar')`);
    assert.match(clipboard.readText(), /96 huevos/);
    clipboard.writeText('```json\n' + JSON.stringify({ titulo: 'Con Pro', materia: 'Matemáticas', contenido_markdown: '## 1. Entender el problema\n\nCajas de 12.', lo_mas_importante: ['Dividir'], preguntas: [{ tipo: 'respuesta_corta', enunciado: '24 : 12', respuesta_correcta: '2', explicacion: 'x' }] }) + '\n```');
    await js(`window.dispatchEvent(new Event('focus'))`); await hasta(`S.material.datos.titulo === 'Con Pro' && !document.getElementById('principal').hidden`); ok('problema con Claude Pro');
    console.log('E2E MATES: TODO BIEN');
  } catch (e) { console.error('E2E FALLO', e); process.exitCode = 1; }
  app.exit(process.exitCode || 0);
});
