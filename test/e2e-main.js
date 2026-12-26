// Prueba de humo: arranca la app real con datos de ejemplo y recorre las pantallas.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'); const os = require('os'); const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudia-e2e'));
app.setPath('userData', dir);
require('./aislar')(dir); // ni el portapapeles ni la carpeta Descargas de verdad
const { Store } = require('../src/store');
const s = new Store(dir); s.setClave('1234'); s.data.apiKey = 'sk-ant-prueba'; s.save();
const p = s.upsertPerfil({ nombre: 'Lucía', edad: 10, premios: [{ minimo: 7, premio: 'Elegir la peli del sábado' }] });
s.fijarSaldo('5', '1'); s.anotarGasto(0.14);
fs.mkdirSync(path.join(dir, 'fuentes'), { recursive: true });
const png = path.join(dir, 'fuentes', 'pag12.png'); const txt = path.join(dir, 'fuentes', 'pag13.txt');
fs.writeFileSync(png, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
fs.writeFileSync(txt, 'Las fracciones equivalentes representan la misma cantidad.');
s.addMaterial({ perfilId: p.id, coste: 0.14, ...require('./fixture'), fuentesGuardadas: [
  { tipo: 'captura-guardada', ruta: png, nombre: 'Matemáticas 5 - página 12' },
  { tipo: 'texto-guardado', ruta: txt, nombre: 'Matemáticas 5 - página 13' },
] });
let ultimaPeticion = null;
const mockListo = require('./mock-api')((b) => { ultimaPeticion = b; }).then((srv) => { process.env.ESTUDIA_API_URL = `http://127.0.0.1:${srv.address().port}`; });
// El diálogo de Windows para elegir archivos no se puede pulsar en las pruebas.
require('electron').dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [global.__archivoPrueba] });
const { shell } = require('electron');
shell.openExternal = async (u) => { global.__abierto = u; }; shell.openPath = async (r) => { global.__abiertoRuta = r; return ''; }; shell.showItemInFolder = (r) => { global.__carpeta = r; };
require('../main.js');
app.on('web-contents-created', (_e, wc) => wc.on('console-message', (ev) => console.log('RENDERER:', ev.message || ev)));
const out = process.env.OUT || os.tmpdir();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function exportarPDFJuegos(m) {
  const { exportarPDF, exportarDOCX } = require('../src/export');
  await exportarPDF(BrowserWindow, m, { color: true, conSoluciones: true, alumno: 'Lucía' }, path.join(out, 'juegos.pdf'));
  await exportarDOCX(m, { color: true }, path.join(out, 'juegos.docx'));
  console.log('PDF JUEGOS OK');
}
app.whenReady().then(async () => {
  await mockListo;
  await wait(1500);
  const win = BrowserWindow.getAllWindows()[0];
  const js = (c) => win.webContents.executeJavaScript(c);
  const shot = async (n) => { try { fs.writeFileSync(path.join(out, n + '.png'), (await win.webContents.capturePage()).toPNG()); } catch (e) { console.log('sin captura', n, e.message); } };
  try {
    await shot('1-acceso');
    await js(`document.getElementById('claveEntrar').value='1234'; document.getElementById('btnEntrar').click();`); await wait(800);
    await shot('2-perfiles');
    await js(`document.querySelector('.perfil[data-id]').click()`); await wait(800);
    await js(`document.querySelector('#listaMateriales li[data-id]').click()`); await wait(500);
    await shot('3-principal');
    // Zona de padres: aunque el programa ya esté abierto, Ajustes pide la clave otra vez
    await js(`document.querySelector('#principal [data-ajustes]').click()`); await wait(400);
    console.log('AJUSTES PIDE CLAVE:', await js(`!!document.getElementById('mClave')`));
    await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(600);
    await shot('3b-ajustes');
    // Descansos: quitar los de Lucía
    await js(`document.getElementById('mDescansos').click()`); await wait(400);
    await js(`document.querySelector('.dAct').click()`);
    await shot('3e-descansos');
    await js(`document.getElementById('mSi').click()`); await wait(400);
    console.log('DESCANSOS:', await js(`JSON.stringify(S.perfil.descanso) + ' | reloj: «' + document.getElementById('relojDescanso').textContent + '»'`));
    console.log('SIN CLAVE NO SE CAMBIA:', await js(`api.descansos.guardar(S.perfil.id, { activo: true }).then(() => 'CAMBIADO', (e) => 'bloqueado')`));
    await js(`document.getElementById('relojDescanso').click()`); await wait(300);
    console.log('RELOJ PIDE CLAVE:', await js(`!!document.getElementById('mClave')`));
    await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(500);
    await js(`document.querySelector('.dAct').click(); document.querySelector('.dEst').value='30'; document.getElementById('mSi').click()`); await wait(400);
    console.log('DESCANSOS 2:', await js(`JSON.stringify(S.perfil.descanso)`));
    // Correo: configurar remitente
    await js(`document.querySelector('#principal [data-ajustes]').click()`); await wait(300);
    await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(500);
    await js(`document.getElementById('mCorreo').click()`); await wait(600);
    await js(`document.getElementById('cModo').value='programa'; document.getElementById('cModo').onchange(); document.getElementById('cNombre').value='Familia'; document.getElementById('cEmail').value='familia@gmail.com'; document.getElementById('cEmail').oninput();`); await wait(300);
    await shot('3f-correo');
    await js(`document.getElementById('mSi').click()`); await wait(400);
    // Mis apuntes: listar, reutilizar y generar un resumen con ellos
    await js(`document.getElementById('btnApuntes').click()`); await wait(500);
    await shot('3d-apuntes');
    // v0.9: abrir y exportar apuntes (tal cual o juntos en un PDF)
    await js(`document.querySelector('[data-abrir]').click()`); await wait(300);
    console.log('V09 ABRIR APUNTE:', global.__abiertoRuta ? require('path').extname(global.__abiertoRuta) : 'NO');
    global.__archivoPrueba = path.join(out, 'apuntes-exportados'); fs.rmSync(global.__archivoPrueba, { recursive: true, force: true }); fs.mkdirSync(global.__archivoPrueba, { recursive: true });
    await js(`document.getElementById('aTodos').click(); document.getElementById('aJuntar').click()`); await wait(2500);
    await js(`document.getElementById('aExportar').click()`); await wait(1500);
    console.log('V09 EXPORTAR APUNTES:', fs.readdirSync(global.__archivoPrueba).join(' | '), '|', await js(`document.getElementById('mErr').innerText`));
    await js(`document.getElementById('aTodos').click()`); await wait(100);
    // v0.9: páginas capturadas en «Mis materiales» (verlas, PDF y Word con las imágenes)
    await js(`[...document.querySelectorAll('input[data-i]')].forEach((x) => { x.checked = /página 12/.test(x.closest('li').innerText); x.onchange(); }); document.getElementById('aMateriales').click()`); await wait(1500);
    console.log('V09 A MIS MATERIALES:', await js(`[S.material && S.material.tipo, S.material && S.material.datos.titulo, 'imágenes ' + document.querySelectorAll('#contenido .pagina-libro img').length, document.querySelector('#listaMateriales li.activo small') && document.querySelector('#listaMateriales li.activo small').innerText].join(' | ')`));
    { const dir = path.join(out, 'paginas-material'); fs.rmSync(dir, { recursive: true, force: true }); global.__archivoPrueba = dir; fs.mkdirSync(dir, { recursive: true });
      await js(`api.descargar({ materialIds: [S.material.id], formato: 'pdf', color: true })`); await js(`api.descargar({ materialIds: [S.material.id], formato: 'docx', color: true })`);
      const html = (await require('mammoth').convertToHtml({ path: path.join(dir, fs.readdirSync(dir).find((f) => f.endsWith('.docx'))) })).value;
      console.log('V09 PAGINAS EXPORTADAS:', fs.readdirSync(dir).join(' | '), '| Word con imagen', /<img/.test(html)); }
    await js(`document.getElementById('btnApuntes').click()`); await wait(500);
    await js(`document.getElementById('aTodos').click(); document.getElementById('aUsar').click()`); await wait(500);
    console.log('FUENTES REUTILIZADAS:', await js(`document.querySelectorAll('#listaFuentes li').length`));
    await js(`elegirPestana('resumen'); document.getElementById('btnGenerar').click()`); await wait(2000);
    console.log('RESUMEN CON APUNTES GUARDADOS:', await js(`document.getElementById('genError').innerText || 'OK'`), '| imagen enviada:', JSON.stringify(ultimaPeticion).includes('"type":"image"'));
    // v0.8: resumen con formato enriquecido, razonamiento alto, «Mejorar» y deshacer
    console.log('V08 PETICION:', JSON.stringify({ effort: ultimaPeticion.output_config && ultimaPeticion.output_config.effort, max: ultimaPeticion.max_tokens, md: JSON.stringify(ultimaPeticion.output_config).includes('contenido_markdown') }));
    console.log('V08 RENDER:', await js(`['tabla ' + document.querySelectorAll('#contenido .doc table').length, 'h2 ' + document.querySelectorAll('#contenido .doc h2').length, 'recuerda ' + document.querySelectorAll('#contenido .doc blockquote').length, 'strong ' + document.querySelectorAll('#contenido .doc strong').length, 'mejorar visible ' + !document.getElementById('btnMejorar').hidden].join(' | ')`));
    await shot('13-resumen-v08');
    await js(`document.getElementById('btnMejorar').click()`); await wait(400);
    await js(`document.querySelector('[data-atajo]').click()`); await shot('14-mejorar');
    await js(`document.getElementById('mSi').click()`); await wait(1500);
    console.log('V08 MEJORAR:', await js(`[document.getElementById('ultimoCoste').innerText, 'ejemplo añadido ' + document.getElementById('contenido').innerText.includes('planta de judías'), 'versiones ' + (S.material.versiones || []).length].join(' | ')`));
    await js(`document.getElementById('btnMejorar').click()`); await wait(400);
    await js(`document.getElementById('mjDeshacer').click()`); await wait(800);
    console.log('V08 DESHACER:', await js(`'ejemplo quitado ' + !document.getElementById('contenido').innerText.includes('planta de judías')`));
    { const { exportarDOCX, exportarPDF } = require('../src/export'); const m = await js(`S.material`);
      await exportarDOCX(m, { color: true, alumno: 'Lucía' }, path.join(out, 'resumen-v08.docx'));
      await exportarPDF(BrowserWindow, m, { color: true, alumno: 'Lucía' }, path.join(out, 'resumen-v08.pdf'));
      const html = (await require('mammoth').convertToHtml({ path: path.join(out, 'resumen-v08.docx') })).value;
      console.log('V08 WORD:', ['tabla ' + (html.match(/<table/g) || []).length, 'negrita ' + html.includes('<strong>célula</strong>'), 'titulo ' + html.includes('Las funciones vitales')].join(' | ')); }
    // Calidad de la IA (zona de padres): razonamiento, consumo, modelo, comparativa
    await js(`void abrirCalidad()`); await wait(300);
    await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(700);
    await js(`document.getElementById('qModelo').click()`); await wait(800);
    console.log('V08 MODELO:', await js(`document.getElementById('qModeloRes').innerText`));
    console.log('V08 CONSUMO filas:', await js(`document.querySelectorAll('.tabla-consumo tr').length - 1`));
    await shot('15-calidad');
    await js(`document.getElementById('qEsf').value='xhigh'; document.getElementById('mSi').click()`); await wait(400);
    console.log('V08 ESFUERZO:', await js(`api.ia.esfuerzo()`));
    await js(`void abrirCalidad()`); await wait(300);
    if (await js(`!!document.getElementById('mClave')`)) { await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(600); }
    await js(`document.getElementById('qEsf').value='high'; document.getElementById('mSi').click()`); await wait(300);
    await js(`void abrirCalidad()`); await wait(300);
    if (await js(`!!document.getElementById('mClave')`)) { await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(600); }
    await js(`document.getElementById('qComparar').click()`); await wait(3000);
    console.log('V08 COMPARAR:', await js(`document.getElementById('modalCaja').innerText.replace(/\s+/g, ' ').slice(0, 400)`));
    await shot('16-comparar');
    await js(`document.getElementById('mNo') && document.getElementById('mNo').click()`); await wait(200);
    await js(`document.getElementById('btnApuntes').click()`); await wait(500);
    await js(`document.querySelector('input[data-i]').click(); document.getElementById('aBorrar').click()`); await wait(300);
    await js(`document.getElementById('mSi').click()`); await wait(600);
    console.log('APUNTES TRAS BORRAR 1:', await js(`document.querySelectorAll('.tabla-apuntes li').length`), '| quedan en disco:', fs.readdirSync(path.join(dir, 'fuentes')).length);
    await js(`document.getElementById('mNo').click()`); await wait(200);
    await js(`document.querySelector('#listaMateriales li[data-id]:last-child').click()`); await wait(300);
    // Modo sin IA: resumen y examen de 12 preguntas desde un archivo de texto
    await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes();
      document.querySelector('#motor [data-motor=local]').click();`);
    await js(`elegirPestana('resumen'); document.getElementById('btnGenerar').click()`); await wait(1500);
    console.log('SIN IA RESUMEN:', await js(`(document.getElementById('genError').innerText || 'OK') + ' | ' + document.getElementById('ultimoCoste').innerText + ' | secciones: ' + document.querySelectorAll('#contenido .seccion').length`));
    await shot('8-sin-ia-resumen');
    // Lo más importante: un PDF con partes en color, resaltadas, en recuadro y en viñetas
    await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'destacados.pdf'))}, nombre: 'plantas.pdf' }]; pintarFuentes();`);
    await js(`elegirPestana('resumen'); document.getElementById('btnGenerar').click()`); await wait(1500);
    console.log('LO MÁS IMPORTANTE:', await js(`(document.getElementById('genError').innerText || 'OK') + ' | ' + [...document.querySelectorAll('#contenido .importante li')].map((x) => x.innerText).join(' / ')`));
    await shot('8b-lo-mas-importante');
    await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes();`);
    await js(`document.getElementById('numPreg').value='15'; document.getElementById('numPreg').onchange(); elegirPestana('examen'); document.getElementById('btnGenerar').click()`); await wait(1500);
    console.log('SIN IA EXAMEN:', await js(`(document.getElementById('genError').innerText || 'OK') + ' | preguntas: ' + document.querySelectorAll('#contenido .pregunta').length`));
    // Examen online sin IA desde ese material
    await js(`document.getElementById('btnExamenOnline').click()`); await wait(400);
    await js(`document.querySelector('#cMotor [data-motor=local]').click(); document.getElementById('cNum').value='20'; document.getElementById('mSi').click()`); await wait(1500);
    console.log('SIN IA ONLINE:', await js(`document.querySelector('#quizCaja .num') ? document.querySelector('#quizCaja .num').innerText : 'ERROR ' + document.getElementById('modalCaja').innerText`));
    await shot('9-sin-ia-quiz');
    await js(`document.getElementById('btnSalirQuiz').click()`); await wait(300);
    // Juegos: examen online sin IA solo con juegos, resuelto bien
    await js(`document.querySelector('#listaMateriales li[data-id]').click()`); await wait(300);
    await js(`document.getElementById('btnExamenOnline').click()`); await wait(400);
    await js(`document.querySelector('#cMotor [data-motor=local]').click(); document.getElementById('cNum').value='5'; document.getElementById('cTipos').value='juegos'; document.getElementById('cDesordenar').checked=false; document.getElementById('mSi').click()`); await wait(1500);
    const vistos = new Set();
    for (let k = 0; k < 6; k++) {
      const tipo = await js(`Q.preguntas[Q.i] && Q.preguntas[Q.i].tipo`);
      if (!tipo) break;
      if (!vistos.has(tipo)) { vistos.add(tipo); }
      await js(`(async () => {
        const p = Q.preguntas[Q.i];
        const click = (el) => el && el.click();
        if (p.tipo === 'unir') { p.pares.forEach((_, j) => { click(document.querySelector('[data-l="' + j + '"]')); click(document.querySelector('[data-r="' + j + '"]')); }); }
        if (p.tipo === 'sopa_letras') { for (const u of p.ubicaciones) { click(document.querySelector('td[data-y="' + u.y + '"][data-x="' + u.x + '"]')); click(document.querySelector('td[data-y="' + (u.y + u.dy * (u.palabra.length - 1)) + '"][data-x="' + (u.x + u.dx * (u.palabra.length - 1)) + '"]')); } }
        if (p.tipo === 'ordenar_frase') { const usados = new Set(); for (const w of p.respuesta_correcta.split(' ')) { const b = [...document.querySelectorAll('#qFichas [data-j]')].find((x) => !usados.has(x.dataset.j) && x.textContent === w); usados.add(b.dataset.j); b.click(); } }
        if (p.tipo === 'completar_palabra') { document.getElementById('qResp').value = p.respuesta_correcta; }
      })()`);
      await wait(300);
      if (!vistos.has('shot-' + tipo)) { vistos.add('shot-' + tipo); await shot('juego-' + tipo); }
      await js(`(document.getElementById('qComprobarJuego') || document.getElementById('qComprobar') || {click(){}}).click()`); await wait(300);
      await js(`document.getElementById('qSiguiente').click()`); await wait(400);
    }
    console.log('JUEGOS:', [...vistos].filter((v) => !v.startsWith('shot')).join(', '), '|', (await js(`document.getElementById('quizCaja').innerText`)).replace(/\s+/g, ' ').slice(0, 40));
    await js(`document.getElementById('qVolver').click()`); await wait(500);
    const fxj = { tipo: 'ejercicios', datos: await js(`S.materiales[0].datos`) };
    await exportarPDFJuegos(fxj);
    // OCR de una captura con texto
    const leer = require('../src/leer');
    const img = (await win.webContents.capturePage({ x: 455, y: 200, width: 780, height: 420 })).toPNG();
    const t0 = Date.now(); const ocr = await leer.textoImagen(img);
    console.log('OCR (' + (Date.now() - t0) + ' ms):', ocr.replace(/\s+/g, ' ').slice(0, 160));
    await js(`document.querySelector('#motor [data-motor=ia]').click()`);
    await js(`document.querySelector('#listaMateriales li[data-id]:last-child').click()`); await wait(300);
    // Fallos de la v0.5: apunte añadido sin generar nada, ejercicios desde un material, quitar y vaciar materiales
    const nuevoTxt = path.join(dir, 'Resumen tema 2 ingles.txt');
    fs.writeFileSync(nuevoTxt, 'My family. My mother is a teacher. My father is a doctor. I have got a brother and a sister. We live in a big house near the park. The house has got a garden.');
    global.__archivoPrueba = nuevoTxt;
    await js(`document.getElementById('btnArchivos').click()`); await wait(500);
    await js(`document.getElementById('btnApuntes').click()`); await wait(500);
    console.log('APUNTE SIN USAR LISTADO:', await js(`[...document.querySelectorAll('.tabla-apuntes b')].map((b) => b.textContent).join(' | ')`));
    await js(`document.getElementById('mNo').click()`); await wait(200);
    await js(`S.fuentes = []; pintarFuentes(); document.querySelector('#motor [data-motor=local]').click(); document.querySelector('#listaMateriales li[data-id]').click()`); await wait(300);
    await js(`elegirPestana('ejercicios'); document.getElementById('btnGenerar').click()`); await wait(1500);
    console.log('V09 PESTAÑA EJERCICIOS ONLINE: empieza en el ordenador', await js(`!document.getElementById('quiz').hidden`), '| opciones visibles', await js(`!document.getElementById('opcionesPreg').hidden`));
    await shot('17-ejercicios-online');
    await js(`document.getElementById('btnSalirQuiz').click()`); await wait(300);
    await js(`elegirPestana('resumen')`); await shot('18-pestana-resumen');
    console.log('V09 PESTAÑA RESUMEN: opciones de preguntas ocultas', await js(`document.getElementById('opcionesPreg').hidden`), '| explicación fácil visible', await js(`!document.getElementById('filaInfantil').hidden`));
    console.log('EJERCICIOS DESDE MATERIAL:', await js(`(document.getElementById('genError').innerText || 'OK') + ' | fuentes: ' + [...document.querySelectorAll('#listaFuentes span')].map((x) => x.textContent).join(', ') + ' | preguntas: ' + document.querySelectorAll('#contenido .pregunta').length`));
    const antes = await js(`S.materiales.length`);
    await js(`document.querySelector('#listaMateriales [data-quitar-mat]').click()`); await wait(300);
    await shot('10-quitar-material');
    await js(`document.getElementById('mSi').click()`); await wait(500);
    console.log('QUITAR 1 MATERIAL:', antes, '->', await js(`S.materiales.length`));
    // Descargar y enviar por correo varios documentos
    global.__archivoPrueba = path.join(out, 'descargas'); fs.mkdirSync(global.__archivoPrueba, { recursive: true });
    await js(`document.getElementById('btnEnviar').click()`); await wait(400);
    await js(`document.querySelectorAll('.lista-enviar input').forEach((i, k) => { if (k < 2) i.checked = true; i.onchange && i.onchange(); }); document.getElementById('ePara').value = 'profe@cole.es, abuela@gmail.com';`); await wait(200);
    await shot('11-enviar');
    await js(`document.getElementById('eBajar').click()`); await wait(4000);
    console.log('DESCARGADOS:', fs.readdirSync(global.__archivoPrueba).join(' | '));
    await js(`document.querySelector('.modal .btn, #modalCaja .btn') && document.querySelector('#modalCaja .btn').click()`); await wait(200);
    await js(`document.getElementById('btnEnviar').click()`); await wait(400);
    await js(`document.querySelectorAll('.lista-enviar input')[0].checked = true; document.getElementById('ePara').value = 'profe@cole.es'; document.getElementById('eEnviar').click()`); await wait(5000);
    console.log('ENVIAR (sin programa de correo en Linux → plan B):', await js(`document.getElementById('modalCaja').innerText.replace(/\\s+/g, ' ').slice(0, 90)`), '| mailto:', String(global.__abierto).slice(0, 60), '| contactos:', (await js(`api.correo.get()`)).contactos.join(','));
    await js(`document.querySelector('#modalCaja .btn').click()`); await wait(200);
    // v0.9: enviar con Gmail en el navegador
    await js(`document.getElementById('btnEnviar').click()`); await wait(400);
    await js(`document.querySelectorAll('.lista-enviar input')[0].checked = true; document.getElementById('ePara').value = 'profe@cole.es'; document.getElementById('eVia').value = 'gmail'; document.getElementById('eVia').onchange();`); await wait(200);
    await shot('19-enviar-gmail');
    await js(`document.getElementById('eEnviar').click()`); await wait(4000);
    console.log('V09 GMAIL:', String(global.__abierto).slice(0, 120), '|', await js(`document.getElementById('modalCaja').innerText.replace(/\\s+/g, ' ').slice(0, 140)`), '| carpeta:', global.__carpeta && require('path').basename(require('path').dirname(global.__carpeta)));
    await js(`document.querySelector('#modalCaja .btn').click()`); await wait(200);
    await js(`document.querySelector('#motor [data-motor=ia]').click(); document.querySelector('#listaMateriales li[data-id]:last-child').click()`); await wait(300);
    // Examen online nuevo con la IA simulada: 15 preguntas, difícil
    await js(`document.getElementById('btnExamenOnline').click()`); await wait(400);
    await js(`document.querySelector('#cMotor [data-motor=ia]').click(); document.getElementById('cNum').value='15'; document.getElementById('cDif').value='dificil';`);
    await shot('3c-config');
    await js(`document.getElementById('mSi').click()`); await wait(2500);
    const n = await js(`document.querySelector('#quizCaja .num').innerText`);
    console.log('EXAMEN IA:', n, '| petición pide 15:', /EXACTAMENTE 15/.test(JSON.stringify(ultimaPeticion)), '| difícil:', /DIFÍCIL/.test(JSON.stringify(ultimaPeticion)), '| pide lo más importante:', /lo_mas_importante/.test(JSON.stringify(ultimaPeticion.system)), '| destacados enviados:', /Partes destacadas/.test(JSON.stringify(ultimaPeticion)));
    console.log('SALDO:', await js(`document.getElementById('saldoTag').innerText`));
    await js(`document.getElementById('btnSalirQuiz').click()`); await wait(300);
    await js(`document.querySelector('#listaMateriales li[data-id]:last-child').click()`); await wait(300);
    // Examen con las preguntas que ya tiene el material, sin desordenar
    await js(`document.getElementById('btnExamenOnline').click()`); await wait(400);
    await js(`document.querySelector('input[name=origen][value=existentes]').checked=true; document.getElementById('cDesordenar').checked=false; document.getElementById('mSi').click()`); await wait(400);
    await js(`document.querySelectorAll('.opcion')[1].click()`); await wait(300);
    await shot('4-quiz-fallo');
    await js(`document.querySelectorAll('.opcion')[0].click()`); await wait(300);
    await js(`document.getElementById('qSiguiente').click()`); await wait(200);
    await js(`document.querySelectorAll('.opcion')[0].click(); document.getElementById('qSiguiente').click()`); await wait(200);
    await js(`document.getElementById('qResp').value='uno'; document.getElementById('qComprobar').click()`); await wait(200);
    await js(`document.getElementById('qSiguiente').click()`); await wait(300);
    await shot('5-pronunciacion');
    await js(`document.getElementById('qAuto').hidden=false; document.getElementById('qSi').click()`); await wait(200);
    await js(`document.getElementById('qSiguiente').click()`); await wait(800);
    await shot('6-nota');
    const txt = await js(`document.getElementById('quizCaja').innerText`);
    console.log('RESULTADO:', txt.replace(/\s+/g, ' '));
    const { exportarPDF } = require('../src/export');
    const fx = require('./fixture');
    await exportarPDF(BrowserWindow, fx, { color: true, conSoluciones: true, alumno: 'Lucía' }, path.join(out, 'color.pdf'));
    await exportarPDF(BrowserWindow, fx, { color: false, alumno: 'Lucía' }, path.join(out, 'bn.pdf'));
    console.log('PDF OK');
    await js(`document.getElementById('btnVaciarMat').click()`); await wait(300);
    await js(`document.getElementById('mSi').click()`); await wait(500);
    console.log('VACIAR LISTA:', await js(`S.materiales.length`), '| apuntes conservados:', (await js(`api.apuntes.list(S.perfil.id)`)).lista.length);
    // Modo muestra: más limitado
    await js(`document.querySelector('#principal [data-salir]').click()`); await wait(600);
    await js(`document.getElementById('btnMuestra').click()`); await wait(800);
    await js(`document.querySelector('.perfil[data-id]').click()`); await wait(800);
    await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes(); document.querySelector('#motor [data-motor=local]').click();`);
    await js(`elegirPestana('resumen'); document.getElementById('btnGenerar').click()`); await wait(1500);
    console.log('MUESTRA:', await js(`[(document.getElementById('genError').innerText || 'OK'), 'secciones ' + document.querySelectorAll('#contenido .seccion').length, 'marca ' + !!document.querySelector('#contenido .marca-agua'),
      'PDF visible ' + !document.getElementById('btnPDF').hidden, 'enviar visible ' + !document.getElementById('btnEnviar').hidden, 'ejercicios online ' + !document.getElementById('btnExamenOnline').disabled,
      'materiales ' + S.materiales.length].join(' | ')`));
    console.log('MUESTRA EXPORTAR:', await js(`api.exportar({ materialId: S.material.id, formato: 'pdf' }).then(() => 'EXPORTADO', (e) => 'bloqueado')`));
    console.log('MUESTRA EJERCICIOS:', await js(`(document.querySelector('#pestanas [data-pestana=ejercicios]').disabled ? 'botón desactivado' : 'ACTIVO')`));
    await shot('12-muestra');
    await js(`api.abrirAulaVirtual()`); await wait(3000);
    const nav = BrowserWindow.getAllWindows().find((w) => w !== win && w.isVisible());
    console.log('NAVEGADOR:', nav ? nav.getTitle() : 'NO');
    if (nav) await nav.webContents.capturePage().then((i) => fs.writeFileSync(path.join(out, '7-aula.png'), i.toPNG())).catch((e) => console.log('sin captura 7-aula', e.message));
    // v0.9: visor de libros: solo la página del libro y varias páginas seguidas
    if (nav) {
      const { webContents } = require('electron');
      const vista = webContents.getAllWebContents().find((w) => w !== nav.webContents && w !== win.webContents && !/index\.html|navegador\.html/.test(w.getURL()));
      // La página real puede estar aún redirigiendo y cortar la carga del visor simulado: se reintenta.
      const visor = path.join(__dirname, 'visor-libro.html');
      for (let i = 0; i < 5; i++) { vista.stop(); await vista.loadFile(visor).catch((e) => console.log('visor, otro intento:', e.message.slice(0, 60))); await wait(800); if (/visor-libro/.test(vista.getURL())) break; }
      const antes = await js(`S.fuentes.length`);
      const r1 = await nav.webContents.executeJavaScript(`window.nav.importar('libro')`); await wait(600);
      const f1 = (await js(`S.fuentes.slice(${antes})`))[0] || {};
      const img1 = f1.ruta ? require('electron').nativeImage.createFromPath(f1.ruta) : require('electron').nativeImage.createFromDataURL('data:image/png;base64,' + (f1.png || ''));
      console.log('V09 ESTA PAGINA:', r1 && r1.nombre, '| tamaño', JSON.stringify(img1.getSize()), '| ventana', JSON.stringify(vista.getOwnerBrowserWindow ? 'x' : ''));
      const r2 = await nav.webContents.executeJavaScript(`window.nav.importarVarias(5)`); await wait(600);
      const nombres = (await js(`S.fuentes.slice(${antes + 1}).map((f) => f.nombre)`));
      console.log('V09 MATERIAL PAGINAS:', JSON.stringify((await js(`api.materiales.list(S.perfil.id)`)).filter((m) => m.tipo === 'paginas').map((m) => [m.datos.titulo, m.datos.paginas.length])));
      console.log('V09 VARIAS:', r2 && r2.nombre, '|', r2 && r2.aviso, '|', nombres.join(' / '));
      if (f1.ruta) fs.copyFileSync(f1.ruta, path.join(out, 'v09-pagina-libro.png'));
    }
    // v0.8: importar la página ENTERA, también lo que está fuera de pantalla dentro de un visor con barra propia
    if (nav) {
      const { webContents } = require('electron');
      const vista = webContents.getAllWebContents().find((w) => w !== nav.webContents && w !== win.webContents && !/index\.html|navegador\.html/.test(w.getURL()));
      const largo = '<html><body style="margin:0;overflow:hidden"><div id="visor" style="height:100vh;overflow-y:auto">' + Array.from({ length: 40 }, (_, i) => `<h2>Apartado ${i + 1}</h2><p>Texto del apartado ${i + 1} con una <b>tabla</b>:</p><table border=1><tr><td>dato ${i + 1}</td></tr></table>`).join('') + '<p id="final">FINAL DE LA PÁGINA</p></div></body></html>';
      await vista.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(largo)); await wait(800);
      const antesN = await js(`S.fuentes.length`);
      const rImg = await nav.webContents.executeJavaScript(`window.nav.importar('imagen')`); await wait(800);
      const nuevas = await js(`S.fuentes.slice(${antesN}).map((f) => f.nombre)`);
      console.log('V08 PAGINA ENTERA IMAGEN:', rImg && rImg.nombre, '| partes:', nuevas.length);
      const rPdf = await nav.webContents.executeJavaScript(`window.nav.importar('pdf')`); await wait(500);
      const fPdf = (await js(`S.fuentes`)).slice(-1)[0];
      const txtPdf = await require('../src/leer').leerFuente(fPdf).then((r) => r.texto).catch((e) => 'ERR ' + e.message);
      console.log('V08 PAGINA ENTERA PDF:', rPdf && rPdf.nombre, '| aviso:', rPdf && rPdf.aviso ? 'sí' : 'no', '| tiene el final:', /FINAL DE LA P/.test(txtPdf), '| apartado 40:', /Apartado 40/.test(txtPdf));
    }
    // v0.10: vídeos de estudio (guion con IA simulada y sin IA, voz incluida, MP4)
    {
      const esperar = async (max = 300) => { for (let i = 0; i < max * 2; i++) { await wait(500); if (await js(`document.getElementById('cargando').hidden`)) return true; } return false; };
      require('electron').dialog.showSaveDialog = async () => ({ canceled: false, filePath: path.join(out, 'v10-video-guardado.mp4') });
      await js(`api.acceso.entrar('1234').then(async () => { S.acceso = await api.acceso.estado(); actualizarModo(); })`); await wait(300);
      await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes(); document.querySelector('#motor [data-motor=ia]').click(); elegirPestana('video'); document.getElementById('durVideo').value = 'corto';`);
      await shot('v10-1-pestana-video');
      console.log('V10 PESTAÑA VIDEO: duración visible', await js(`!document.getElementById('opcionesVideo').hidden`), '| preguntas ocultas', await js(`document.getElementById('opcionesPreg').hidden`), '|', await js(`document.getElementById('notaVozVideo').innerText.slice(0, 60)`));
      ultimaPeticion = null;
      await js(`document.getElementById('btnGenerar').click()`); await wait(1500);
      console.log('V10 PROGRESO:', await js(`document.getElementById('cargandoTexto').innerText`));
      await shot('v10-2-haciendo-video');
      console.log('V10 TERMINA:', await esperar(), '|', await js(`document.getElementById('genError').innerText`) || 'sin error');
      const mv = await js(`S.material`);
      console.log('V10 VIDEO CON IA:', mv.tipo, '|', mv.datos.titulo, '|', mv.datos.video.segundos, 's |', Math.round(mv.datos.video.bytes / 1024), 'KB | voz', mv.datos.video.voz, '| existe', fs.existsSync(mv.datos.video.ruta),
        '| esquema pedido', !!(ultimaPeticion && JSON.stringify(ultimaPeticion.output_config).includes('"escenas"')), '| coste', mv.coste, '|', await js(`document.getElementById('ultimoCoste').innerText`));
      fs.copyFileSync(mv.datos.video.ruta, path.join(out, 'v10-video-con-ia.mp4'));
      await wait(1500);
      console.log('V10 REPRODUCTOR:', await js(`[document.getElementById('videoCaja').hidden, document.getElementById('videoPlayer').readyState, Math.round(document.getElementById('videoPlayer').duration), !document.getElementById('btnMP4').hidden].join(' | ')`));
      console.log('V10 LISTA:', await js(`document.querySelector('#listaMateriales li.activo').innerText.replace(/\s+/g, ' ')`));
      await js(`document.getElementById('videoPlayer').currentTime = 25`); await wait(1000);
      await shot('v10-3-video-en-la-app');
      await js(`document.getElementById('btnMP4').click()`); await wait(1000);
      console.log('V10 GUARDAR MP4:', fs.existsSync(path.join(out, 'v10-video-guardado.mp4')), '| carpeta abierta', path.basename(global.__carpeta || ''));
      // Descargar: el MP4 y su guion en PDF
      global.__archivoPrueba = path.join(out, 'v10-descargas'); fs.rmSync(global.__archivoPrueba, { recursive: true, force: true }); fs.mkdirSync(global.__archivoPrueba, { recursive: true });
      await js(`api.descargar({ materialIds: [S.material.id], formato: 'pdf', color: true, conSoluciones: false })`);
      console.log('V10 DESCARGAR:', fs.readdirSync(global.__archivoPrueba).join(' | '));
      // Sin IA (gratis)
      await js(`document.querySelector('#motor [data-motor=local]').click(); S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes(); elegirPestana('video'); document.getElementById('durVideo').value = 'medio'; document.getElementById('btnGenerar').click()`);
      await wait(1000);
      console.log('V10 SIN IA TERMINA:', await esperar(), '|', await js(`document.getElementById('genError').innerText`) || 'sin error');
      const ms = await js(`S.material`);
      console.log('V10 VIDEO SIN IA:', ms.tipo, '|', ms.datos.titulo, '|', ms.datos.video.segundos, 's | escenas', ms.datos.guion.escenas.map((e) => e.tipo).join(','), '| motor', ms.motor, '|', await js(`document.getElementById('ultimoCoste').innerText`));
      fs.copyFileSync(ms.datos.video.ruta, path.join(out, 'v10-video-sin-ia.mp4'));
      await wait(1200); await shot('v10-4-video-sin-ia');
      // Borrar el material borra también su MP4
      const rutaSinIA = ms.datos.video.ruta;
      await js(`api.materiales.borrarVarios([S.material.id])`);
      console.log('V10 BORRAR: mp4 borrado', !fs.existsSync(rutaSinIA));
      // Ajustes: voz de los vídeos (zona de padres)
      await js(`document.querySelector('#principal [data-ajustes]').click()`); await wait(400);
      if (await js(`!!document.getElementById('mClave')`)) { await js(`document.getElementById('mClave').value='1234'; document.getElementById('mSi').click()`); await wait(600); }
      await js(`document.getElementById('mVoz').click()`); await wait(500);
      await js(`document.querySelector('input[name=vMotor][value=google]').click(); document.querySelector('input[name=vMotor][value=google]').onchange()`); await wait(200);
      await shot('v10-5-ajustes-voz');
      await js(`document.getElementById('mSi').click()`); await wait(400);
      console.log('V10 GOOGLE SIN CLAVE:', await js(`document.getElementById('mErr').innerText`));
      console.log('V10 SIGUE LA VOZ INCLUIDA:', await js(`api.acceso.estado().then((e) => e.vozVideo)`));
      console.log('V10 PROBAR VOZ INCLUIDA:', await js(`api.voz.probar({ motor: 'piper' }).then((r) => r.motor + ' ' + Math.round(atob(r.wav).length / 1024) + ' KB', (e) => 'ERROR ' + e.message)`));
      await js(`document.getElementById('mNo').click()`); await wait(400);
      await js(`cerrarZonaPadres()`);
      console.log('V10 MUESTRA: vídeo fuera del modo muestra', await js(`!S.acceso.tiposMuestra.includes('video')`));
    }
    // v0.11: con mi Claude Pro (copiar y pegar, sin API)
    {
      const { clipboard } = require('electron');
      const esperar = async (max = 300) => { for (let i = 0; i < max * 2; i++) { await wait(500); if (await js(`document.getElementById('cargando').hidden`)) return true; } return false; };
      global.__abierto = null;
      await js(`api.acceso.entrar('1234').then(async () => { S.acceso = await api.acceso.estado(); actualizarModo(); })`); await wait(300);
      await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }, { tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'destacados.pdf'))}, nombre: 'tema.pdf' }]; pintarFuentes();
        document.querySelector('#motor [data-motor=pro]').click(); elegirPestana('resumen'); document.getElementById('btnGenerar').click()`);
      await wait(2500);
      await shot('v11-1-claude-pro');
      const prompt = await js(`api.pro.portapapeles()`);
      console.log('V11 NOTA MOTOR:', await js(`document.getElementById('motorNota').innerText.slice(0, 50)`));
      console.log('V11 INSTRUCCIONES COPIADAS:', prompt.length, 'letras |', /tema\.pdf/.test(prompt), '| texto del txt dentro', /La energía/.test(prompt), '| formato', /## ⭐ Lo más importante/.test(prompt));
      console.log('V11 PASOS:', await js(`document.querySelectorAll('.pasos-pro li').length`), '|', await js(`document.querySelector('.pasos-pro li:nth-child(3) small') ? document.querySelector('.pasos-pro li:nth-child(3) small').innerText : ''`));
      await js(`document.getElementById('pWeb').click()`); await wait(300);
      console.log('V11 ABRIR CLAUDE:', global.__abierto);
      clipboard.writeText('# La energía\n\nMateria: Ciencias de la Naturaleza\n\n## ⭐ Lo más importante\n- La energía produce cambios.\n- No se crea ni se destruye.\n\n## 1. Qué es la energía\n\nLa **energía** es la capacidad de los cuerpos para producir cambios, es decir, para moverse, calentarse o iluminar.\n\n| Forma | Ejemplo |\n|---|---|\n| Eléctrica | bombilla |\n\n> **Recuerda:** se transforma.\n\n## 📖 Vocabulario\n- **Energía**: capacidad de producir cambios.\n\n## 💡 Consejo\nBusca ejemplos en casa.\n\n¿Quieres que te haga un esquema?');
      await js(`document.getElementById('pPegar').click()`); await wait(1500);
      const mr = await js(`S.material`);
      console.log('V11 RESUMEN PRO:', mr.tipo, '|', mr.motor, '|', mr.datos.titulo, '| importante', mr.datos.lo_mas_importante.length, '| vocab', mr.datos.vocabulario.length, '|', await js(`document.getElementById('ultimoCoste').innerText`), '| modal cerrado', await js(`document.getElementById('modal').hidden`));
      console.log('V11 LISTA:', await js(`document.querySelector('#listaMateriales li.activo small').innerText`));
      await shot('v11-2-resumen-pegado');
      // Ejercicios: respuesta en JSON; al pegarla empiezan en el ordenador
      await js(`elegirPestana('ejercicios'); document.getElementById('btnGenerar').click()`); await wait(2000);
      console.log('V11 EJERCICIOS PIDE JSON:', /```json/.test(await js(`api.pro.portapapeles()`)), '| EXACTAMENTE', ((await js(`api.pro.portapapeles()`)).match(/EXACTAMENTE (\d+)/) || [])[1]);
      clipboard.writeText('Claro:\n```json\n' + JSON.stringify({ titulo: 'La energía', materia: 'Ciencias', preguntas: [
        { tipo: 'opcion_multiple', enunciado: '¿Qué es la energía?', opciones: ['Capacidad de producir cambios', 'Un tipo de roca'], respuesta_correcta: 'Capacidad de producir cambios', explicacion: 'Lo dice el tema.' },
        { tipo: 'unir', enunciado: 'Une', pares: [{ izquierda: 'Sol', derecha: 'luminosa' }, { izquierda: 'Pila', derecha: 'eléctrica' }, { izquierda: 'Fuego', derecha: 'térmica' }] },
        { tipo: 'verdadero_falso', enunciado: 'La energía se destruye', respuesta_correcta: 'Falso' }] }) + '\n```');
      await js(`document.getElementById('pTexto').value = 'texto que no vale'; document.getElementById('pUsar').click()`); await wait(800);
      console.log('V11 TEXTO QUE NO VALE:', await js(`document.getElementById('mErr').innerText`));
      await js(`document.getElementById('pPegar').click()`); await wait(1500);
      console.log('V11 EJERCICIOS PRO:', await js(`[S.material.tipo, S.material.motor, S.material.datos.preguntas.length, !document.getElementById('quiz').hidden].join(' | ')`));
      await shot('v11-3-ejercicios-pro');
      await js(`document.getElementById('btnSalirQuiz').click()`); await wait(500);
      if (!(await js(`document.getElementById('modal').hidden`))) { await js(`(document.getElementById('mSi') || document.getElementById('mNo')).click()`); await wait(400); }
      await js(`mostrar('principal')`); await wait(300);
      // Examen nuevo sobre un material (botón «Hacer los ejercicios en el ordenador» → Claude Pro)
      await js(`document.getElementById('btnExamenOnline').click()`); await wait(400);
      await js(`document.querySelector('#cMotor [data-motor=pro]').click(); document.getElementById('cNum').value = '5'; document.getElementById('mSi').click()`); await wait(2000);
      console.log('V11 EXAMEN DESDE MATERIAL:', /EXACTAMENTE 5/.test(await js(`api.pro.portapapeles()`)), '| usa el material', /Material ya preparado/.test(await js(`api.pro.portapapeles()`)));
      clipboard.writeText(JSON.stringify({ titulo: 'Examen energía', preguntas: Array.from({ length: 5 }, (_, i) => ({ tipo: 'verdadero_falso', enunciado: `Afirmación ${i + 1}`, respuesta_correcta: 'Verdadero' })) }));
      await js(`document.getElementById('pPegar').click()`); await wait(1500);
      console.log('V11 EXAMEN PRO:', await js(`[S.material.tipo, S.material.online, S.material.origen ? 'con origen' : 'sin origen', S.material.datos.preguntas.length, !document.getElementById('quiz').hidden].join(' | ')`));
      await js(`document.getElementById('btnSalirQuiz').click()`); await wait(500);
      if (!(await js(`document.getElementById('modal').hidden`))) { await js(`(document.getElementById('mSi') || document.getElementById('mNo')).click()`); await wait(400); }
      await js(`mostrar('principal')`); await wait(300);
      // Vídeo: Claude escribe el guion y la app lo monta
      await js(`S.fuentes = [{ tipo: 'archivo', ruta: ${JSON.stringify(path.join(__dirname, 'texto-ejemplo.txt'))}, nombre: 'energia.txt' }]; pintarFuentes(); elegirPestana('video'); document.getElementById('durVideo').value = 'corto'; document.getElementById('btnGenerar').click()`); await wait(2000);
      console.log('V11 VIDEO PIDE GUION:', /"escenas"/.test(await js(`api.pro.portapapeles()`)));
      clipboard.writeText('```json\n' + JSON.stringify(require('./guion-ejemplo')) + '\n```');
      await js(`document.getElementById('pPegar').click()`); await wait(1000);
      console.log('V11 VIDEO TERMINA:', await esperar());
      console.log('V11 VIDEO PRO:', await js(`[S.material.tipo, S.material.motor, S.material.datos.video.segundos, document.getElementById('ultimoCoste').innerText].join(' | ')`));
      await js(`document.querySelector('#motor [data-motor=ia]').click()`);
    }
  } catch (e) { console.error('E2E FALLO', e); process.exitCode = 1; }
  app.quit();
});
