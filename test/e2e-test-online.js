// Recorrido del «Test online» en la app real: API simulada, sin IA y Claude Pro; entrenar, examen e imprimir.
//   electron test/e2e-test-online.js        (OUT=carpeta para las capturas)
const { app, BrowserWindow, dialog, shell, clipboard } = require('electron');
const assert = require('assert'); const fs = require('fs'); const os = require('os'); const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-test')); app.setPath('userData', dir);
require('./aislar')(dir);
const { Store } = require('../src/store');
const s = new Store(dir); s.setClave('1234'); s.data.apiKey = 'sk-ant-prueba'; s.save();
s.upsertPerfil({ nombre: 'Lucía', edad: 10, premios: [{ minimo: 7, premio: 'Elegir la peli' }], descanso: { activo: false } });
const out = process.env.OUT || dir; fs.mkdirSync(out, { recursive: true });
const pdf = path.join(out, 'test-dos-columnas.pdf');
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
    const shot = async (n) => { await wait(400); try { fs.writeFileSync(path.join(out, `${n}.png`), (await win.webContents.capturePage()).toPNG()); } catch (e) { console.log('sin captura', n, e.message); } };
    const hasta = async (c, que) => { for (let i = 0; i < 150; i++) { if (await js(`!!(${c})`)) return; await wait(100); } await shot('fallo'); throw new Error(`No llega: ${que || c}`); };
    const clic = (sel) => js(`document.querySelector(${JSON.stringify(sel)}).click()`);
    const quizVisible = `!document.getElementById('quiz').hidden`;
    const contestar = (bien) => js(`(() => { const p = Q.preguntas[Q.i]; const b = [...document.querySelectorAll('.opcion')].find((x) => !x.disabled && (p.opciones[x.dataset.op] === p.respuesta_correcta) === ${bien}); b.click(); })()`);
    const ok = (t) => console.log('OK', t);

    await js(`document.getElementById('claveEntrar').value='1234'; document.getElementById('btnEntrar').click()`); await hasta(`document.querySelector('.perfil[data-id]')`);
    await clic('.perfil[data-id]'); await hasta(`!document.getElementById('principal').hidden`);
    await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes(); document.querySelector('#motor [data-motor=ia]').click(); elegirPestana('test')`);
    await js(`document.getElementById('btnGenerar').scrollIntoView({ block: 'end' })`); await shot('1-pestana'); await js(`scrollTo(0, 0)`);

    // Con IA: 40 preguntas y panel de entrenamiento
    await clic('#btnGenerar'); await hasta(`document.querySelector('input[name=tModo]')`, 'panel del test');
    assert.deepEqual(await js(`[S.material.tipo, S.material.datos.preguntas.length, document.querySelector('input[value=fallos]').disabled]`), ['test', 40, true]);
    await shot('2-panel'); ok('banco con IA');

    // Practicar 10: tres falladas del todo, el resto bien
    await clic('#mSi'); await hasta(quizVisible);
    for (let i = 0; i < 10; i++) {
      if (i < 3) { await contestar(false); await contestar(false); if (i === 0) await shot('3-practicar'); } else await contestar(true);
      await clic('#qSiguiente'); await wait(30);
    }
    await hasta(`document.querySelector('.nota-final')`);
    assert.deepEqual(await js(`[document.querySelector('.nota-final').innerText, document.querySelectorAll('.revision .fallo').length]`), ['7', 3]);
    await shot('4-final'); ok('practicar');

    // «Otro test» → repasar fallos: solo esas tres
    await clic('#qRepetir'); await hasta(`document.querySelector('input[name=tModo]')`);
    assert.equal(await js(`document.querySelector('.leyenda').innerText.replace(/\\s+/g, ' ').trim()`), '0 sabidas 7 casi 3 por repasar 30 sin hacer');
    await shot('5-panel-con-avance');
    await js(`document.querySelector('input[value=fallos]').click(); document.getElementById('mSi').click()`); await hasta(quizVisible);
    assert.equal(await js(`Q.preguntas.length`), 3);
    await contestar(true); await clic('#btnSalirQuiz'); // salir a medias: lo contestado cuenta
    await hasta(`Entrenar.resumen(S.material.datos.preguntas, S.material.progreso).fallada === 2`); ok('repasar fallos y salir a medias');

    // Examen: sin corrección hasta entregar, se puede volver atrás, avisa de las que faltan
    await clic('#btnExamenOnline'); await js(`document.querySelector('input[value=examen]').click(); document.getElementById('mSi').click()`); await hasta(quizVisible);
    await contestar(false); assert.equal(await js(`document.querySelectorAll('.opcion.bien, .opcion.mal').length`), 0);
    await clic('#qSiguiente'); await clic('#qAnterior'); assert.equal(await js(`document.querySelectorAll('.opcion.elegida').length`), 1);
    await shot('6-examen');
    for (let i = 0; i < 9; i++) { await contestar(true); await clic('#qSiguiente'); }
    await clic('#qSiguiente'); assert.match(await js(`document.getElementById('qFeedback').innerText`), /queda 1 pregunta/);
    await clic('#qSiguiente'); await hasta(`document.querySelector('.nota-final')`);
    assert.deepEqual(await js(`[document.querySelector('.nota-final').innerText, document.querySelector('.revision .mala').innerText]`), ['9', '✖ Sin contestar']);
    await shot('7-examen-final'); await clic('#qVolver'); await wait(300);
    assert.equal(await js(`S.material.resultados.length`), 2); ok('examen');

    // Imprimir: 10 al azar en dos columnas con soluciones; cancelar no es un error, fallar sí
    await clic('#btnImprimir'); await shot('8-imprimir');
    await js(`document.getElementById('iSol').checked = true; document.getElementById('mSi').click()`); await hasta(`document.getElementById('modal').hidden`);
    assert.equal(impresos.length, 1); assert.equal(impresos[0].op.pageSize, 'A4'); assert.equal(impresos[0].op.silent, false);
    respuestaImpresora = [false, 'Print job canceled']; await clic('#btnImprimir'); await clic('#mSi'); await wait(1000);
    assert.equal(await js(`document.getElementById('mErr').innerText`), '');
    respuestaImpresora = [false, 'Print job failed']; await clic('#mSi'); await hasta(`/impresora/.test(document.getElementById('mErr').innerText)`);
    await js(`document.getElementById('iSol').checked = true; document.getElementById('iPDF').click()`); await hasta(`document.getElementById('modal').hidden`);
    const { textoPDF } = { textoPDF: async (f) => { const pj = await import('pdfjs-dist/legacy/build/pdf.mjs'); const d = await pj.getDocument({ data: new Uint8Array(fs.readFileSync(f)) }).promise; let t = ''; for (let i = 1; i <= d.numPages; i++) t += (await (await d.getPage(i)).getTextContent()).items.map((x) => x.str).join(' '); return { t, n: d.numPages }; } };
    const doc = await textoPDF(pdf);
    assert.equal(new Set(doc.t.match(/Pregunta de test \d+/gi)).size, 10); assert.match(doc.t, /Soluciones/); assert.equal(doc.n, 2); ok('imprimir y PDF');
    await js(`api.imprimir({ materialId: 'no' })`).then(() => assert.fail('debía fallar'), () => {});

    // Sin IA
    await js(`document.querySelector('#motor [data-motor=local]').click(); document.getElementById('btnGenerar').click()`); await hasta(`document.querySelector('input[name=tModo]') && S.material.motor === 'local'`);
    assert.ok(await js(`S.material.datos.preguntas.every((p) => p.opciones.length >= 2)`));
    console.log('SIN IA:', await js(`S.material.datos.preguntas.length + ' | ' + document.getElementById('ultimoCoste').innerText`)); await js(`cerrarModal()`);

    // Claude Pro: al volver con la respuesta copiada entra sola; con otra cosa copiada no pasa nada
    await js(`document.querySelector('#motor [data-motor=pro]').click(); document.getElementById('btnGenerar').click()`); await hasta(`document.getElementById('pPegar')`);
    assert.match(clipboard.readText(), /EXACTAMENTE 40/); await shot('9-claude-pro');
    await js(`window.dispatchEvent(new Event('focus'))`); await wait(300); assert.ok(await js(`!!document.getElementById('pPegar')`), 'las instrucciones no son la respuesta');
    clipboard.writeText('la lista de la compra'); await js(`window.dispatchEvent(new Event('focus'))`); await wait(300); assert.ok(await js(`!!document.getElementById('pPegar')`));
    clipboard.writeText('```json\n' + JSON.stringify({ titulo: 'De Claude Pro', materia: 'Ciencias', lo_mas_importante: [], preguntas: Array.from({ length: 40 }, (_, i) => ({ enunciado: `¿P${i}?`, opciones: ['sí', 'no', 'quizá'], explicacion: 'e', pista: '', apartado: '' })) }) + '\n```');
    await js(`window.dispatchEvent(new Event('focus')); window.dispatchEvent(new Event('focus'))`); await hasta(`document.querySelector('input[name=tModo]')`);
    assert.deepEqual(await js(`[S.material.datos.titulo, S.material.motor, S.materiales.filter((m) => m.datos.titulo === 'De Claude Pro').length]`), ['De Claude Pro', 'pro', 1]); ok('Claude Pro');
    await js(`cerrarModal()`);

    // Modo muestra: ni test ni imprimir
    await js(`api.acceso.muestra().then(async () => { S.acceso = await api.acceso.estado(); actualizarModo(); })`); await wait(300);
    assert.deepEqual(await js(`[document.querySelector('[data-pestana=test]').disabled, document.getElementById('btnImprimir').hidden]`), [true, true]);
    await js(`api.imprimir({ materialId: S.material.id })`).then(() => assert.fail('la muestra no imprime'), () => {}); ok('modo muestra');
    console.log('E2E TEST ONLINE: TODO BIEN');
  } catch (e) { console.error('E2E FALLO', e); process.exitCode = 1; }
  app.exit(process.exitCode || 0);
});
