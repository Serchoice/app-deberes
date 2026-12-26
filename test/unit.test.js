const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs'); const os = require('os'); const path = require('path');
const { Store, cursoPorEdad } = require('../src/store');
const Render = require('../renderer/render');
const { exportarDOCX } = require('../src/export');
const { ESQUEMA, limpiar, peticion } = require('../src/ai');
const fx = require('./fixture');

test('curso por edad', () => {
  assert.equal(cursoPorEdad(10), '5º de Primaria');
  assert.equal(cursoPorEdad(13), '2º de ESO');
});
test('clave y modo muestra', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st'));
  const s = new Store(dir);
  assert.equal(s.hasClave(), false);
  s.setClave('1234');
  assert.ok(s.checkClave('1234')); assert.ok(!s.checkClave('nope'));
  assert.equal(s.demoUsosRestantes(2), 2); s.demoGastarUso(); assert.equal(s.demoUsosRestantes(2), 1);
  const p = s.upsertPerfil({ nombre: 'Lucía', edad: 10 });
  assert.equal(p.tema, 'infantil');
  const again = new Store(dir); assert.equal(again.listPerfiles().length, 1);
  assert.ok(!JSON.stringify(again.data).includes('1234'));
});
test('render escapa HTML y lleva sello', () => {
  const h = Render.documentoImpresion({ tipo: 'resumen', datos: { titulo: '<script>x</script>' } }, { color: false });
  assert.ok(!h.includes('<script>x')); assert.ok(h.includes('Sergio Moral')); assert.ok(h.includes('class="bn"'));
});
test('esquema JSON estricto', () => {
  const walk = (o) => { if (o.type === 'object') { assert.equal(o.additionalProperties, false); assert.deepEqual(o.required.sort(), Object.keys(o.properties).sort()); Object.values(o.properties).forEach(walk); } if (o.type === 'array') walk(o.items); };
  walk(ESQUEMA);
});
test('limpiar corrige opción correcta', () => {
  const d = limpiar({ preguntas: [{ tipo: 'opcion_multiple', enunciado: 'x', opciones: ['Árbol', 'b'], respuesta_correcta: 'arbol' }] });
  assert.equal(d.preguntas[0].respuesta_correcta, 'Árbol');
  assert.match(peticion('ejercicios', {}, { materia: 'Inglés' }), /pronunciacion/);
});
test('exporta Word (con juegos)', async () => {
  const { prepararJuegos } = require('../src/juegos');
  fx.datos.preguntas = fx.datos.preguntas.concat(prepararJuegos([{ tipo: 'sopa_letras', enunciado: 'Busca', palabras: ['sol', 'agua', 'viento'] }, { tipo: 'unir', enunciado: 'Une', pares: [{ izquierda: 'a', derecha: '1' }, { izquierda: 'b', derecha: '2' }, { izquierda: 'c', derecha: '3' }] }]));
  const f = path.join(os.tmpdir(), 'x.docx');
  await exportarDOCX(fx, { color: true, conSoluciones: true, alumno: 'Lucía' }, f);
  assert.ok(fs.statSync(f).size > 3000);
});
test('coste y saldo', () => {
  const { costeDeUso } = require('../src/ai');
  // 20.000 tokens de entrada y 3.000 de salida en Opus 5.5: 0,08 + 0,06 = 0,14 $
  assert.equal(costeDeUso({ input_tokens: 20000, output_tokens: 3000 }, 'claude-opus-5-5'), 0.14);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'st'));
  const s = new Store(dir);
  s.anotarGasto(0.5);
  assert.equal(s.fijarSaldo('5', '1').restante, 5);
  s.anotarGasto(0.14);
  assert.equal(s.getSaldo().restante, 4.86);
  assert.equal(s.sumarRecarga('10').restante, 14.86);
  assert.equal(s.fijarSaldo(null, '2').restante, 14.86);
  assert.equal(new Store(dir).getSaldo().aviso, 2);
});
test('peticion respeta nº de preguntas, dificultad y tipos', () => {
  const { peticion, numPreguntas } = require('../src/ai');
  const t = peticion('examen', {}, { numPreguntas: 20, dificultad: 'dificil', tiposPregunta: 'test', online: true });
  assert.match(t, /EXACTAMENTE 20 preguntas/);
  assert.match(t, /DIFÍCIL/);
  assert.match(t, /SOLO preguntas de tipo "opcion_multiple"/);
  assert.equal(numPreguntas(100), 30);
  assert.equal(numPreguntas(undefined), 0);
  assert.doesNotMatch(peticion('resumen', {}, { numPreguntas: 20 }), /EXACTAMENTE/);
});
test('modo sin IA: resumen, esquema y examen', () => {
  const { generarLocal } = require('../src/local');
  const texto = fs.readFileSync(path.join(__dirname, 'texto-ejemplo.txt'), 'utf8');
  const textos = [{ nombre: 'energia.txt', texto }];
  const perfil = { edad: 10, curso: '5º de Primaria' };
  const r = generarLocal({ textos, tipo: 'resumen', perfil, opciones: { semilla: 7 } });
  assert.ok(r.secciones.length >= 3, 'secciones');
  assert.ok(r.vocabulario.some((v) => /energ/i.test(v.termino)), 'vocabulario');
  const e = generarLocal({ textos, tipo: 'esquema', perfil, opciones: { semilla: 7 } });
  assert.ok(e.esquema.length >= 3);
  for (const [tp, dif] of [['mezcla', 'normal'], ['test', 'facil'], ['escribir', 'dificil']]) {
    const x = generarLocal({ textos, tipo: 'examen', perfil, opciones: { numPreguntas: 12, dificultad: dif, tiposPregunta: tp, semilla: 3 } });
    assert.equal(x.preguntas.length, 12, `${tp}: nº preguntas`);
    for (const q of x.preguntas) {
      assert.ok(q.enunciado && q.respuesta_correcta, 'pregunta completa');
      if (q.tipo === 'opcion_multiple') assert.ok(q.opciones.includes(q.respuesta_correcta));
      if (tp === 'test') assert.ok(['opcion_multiple', 'verdadero_falso'].includes(q.tipo));
      if (tp === 'escribir') assert.ok(['rellenar_hueco', 'respuesta_corta'].includes(q.tipo));
    }
  }
});
test('lee texto de un PDF sin IA', async () => {
  const { textoPDF } = require('../src/leer');
  // PDF mínimo con el texto "Hola fracciones"
  const pdf = Buffer.from('JVBERi0xLjQKMSAwIG9iajw8L1R5cGUvQ2F0YWxvZy9QYWdlcyAyIDAgUj4+ZW5kb2JqCjIgMCBvYmo8PC9UeXBlL1BhZ2VzL0tpZHNbMyAwIFJdL0NvdW50IDE+PmVuZG9iagozIDAgb2JqPDwvVHlwZS9QYWdlL1BhcmVudCAyIDAgUi9NZWRpYUJveFswIDAgMzAwIDE0NF0vQ29udGVudHMgNCAwIFIvUmVzb3VyY2VzPDwvRm9udDw8L0YxIDUgMCBSPj4+Pj4+ZW5kb2JqCjQgMCBvYmo8PC9MZW5ndGggNDQ+PnN0cmVhbQpCVCAvRjEgMTggVGYgMjAgNzAgVGQgKEhvbGEgZnJhY2Npb25lcykgVGogRVQKZW5kc3RyZWFtCmVuZG9iago1IDAgb2JqPDwvVHlwZS9Gb250L1N1YnR5cGUvVHlwZTEvQmFzZUZvbnQvSGVsdmV0aWNhPj5lbmRvYmoKdHJhaWxlcjw8L1Jvb3QgMSAwIFI+Pgo=', 'base64');
  assert.match(await textoPDF(pdf), /Hola fracciones/);
});
test('juegos: sopa de letras, unir, completar y ordenar', () => {
  const { prepararJuegos } = require('../src/juegos');
  const qs = prepararJuegos([
    { tipo: 'sopa_letras', enunciado: 'Busca', palabras: ['energía', 'Sol', 'viento', 'agua', 'carbón'], respuesta_correcta: '' },
    { tipo: 'unir', enunciado: 'Une', pares: [{ izquierda: 'a', derecha: '1' }, { izquierda: 'b', derecha: '2' }, { izquierda: 'c', derecha: '3' }], respuesta_correcta: '' },
    { tipo: 'completar_palabra', enunciado: 'x', respuesta_correcta: 'renovable' },
    { tipo: 'ordenar_frase', enunciado: 'x', respuesta_correcta: 'El Sol da luz y calor' },
    { tipo: 'unir', enunciado: 'mal', pares: [{ izquierda: 'a', derecha: '1' }], respuesta_correcta: '' },
  ], { semilla: 9 });
  assert.equal(qs.length, 4, 'el unir con 1 pareja se descarta');
  const sopa = qs[0];
  assert.deepEqual(sopa.palabras.sort(), ['AGUA', 'CARBON', 'ENERGIA', 'SOL', 'VIENTO']);
  for (const u of sopa.ubicaciones) {
    const leida = [...u.palabra].map((_, i) => sopa.cuadricula[u.y + u.dy * i][u.x + u.dx * i]).join('');
    assert.equal(leida, u.palabra);
  }
  assert.notDeepEqual(qs[1].ordenDerecha, [0, 1, 2]);
  assert.equal(qs[2].mascara.length, 9); assert.ok(qs[2].mascara.includes('_')); assert.equal(qs[2].mascara[0], 'r');
  assert.notEqual(qs[3].desordenadas.join(' '), qs[3].respuesta_correcta);
  const html = Render.materialHTML({ tipo: 'ejercicios', datos: { titulo: 't', preguntas: qs } }, { conSoluciones: true });
  assert.match(html, /table class="sopa"/); assert.match(html, /table class="unir"/); assert.match(html, /letra-hueco/); assert.match(html, /class="ficha"/);
});
test('modo sin IA con juegos y explicación infantil', () => {
  const { generarLocal, simplificar } = require('../src/local');
  const texto = fs.readFileSync(path.join(__dirname, 'texto-ejemplo.txt'), 'utf8');
  const x = generarLocal({ textos: [{ nombre: 'e', texto }], tipo: 'ejercicios', perfil: { edad: 10 }, opciones: { numPreguntas: 12, juegos: true, semilla: 4 } });
  const tipos = new Set(x.preguntas.map((q) => q.tipo));
  assert.ok(['unir', 'sopa_letras', 'completar_palabra', 'ordenar_frase'].some((t) => tipos.has(t)));
  assert.equal(x.preguntas.length, 12);
  const solo = generarLocal({ textos: [{ nombre: 'e', texto }], tipo: 'examen', perfil: { edad: 10 }, opciones: { numPreguntas: 5, tiposPregunta: 'juegos', semilla: 4 } });
  assert.ok(solo.preguntas.every((q) => ['unir', 'sopa_letras', 'completar_palabra', 'ordenar_frase'].includes(q.tipo)));
  assert.equal(simplificar('La materia se denomina sólida.'), 'La materia se llama sólida.');
});

// ---------- Lo más importante (lo que el libro destaca) ----------
test('destacados en el texto: avisos, ejemplos, viñetas, ejercicios y repeticiones', () => {
  const D = require('../src/destacados');
  const t = ['RECUERDA', 'Los mamíferos tienen pelo y maman de pequeños.', 'Ejemplo: el perro y la ballena son mamíferos.',
    '• Las aves tienen plumas.', '1. Calcula 3 x 4.', '2. Calcula 5 x 6.', 'La energía solar es limpia. La energía solar no se agota. Usamos la energía solar.'].join('\n');
  const d = D.destacadosDeTexto(t);
  const de = (m) => d.filter((x) => x.motivos.includes(m)).map((x) => x.texto);
  assert.deepEqual(de('aviso'), ['Los mamíferos tienen pelo y maman de pequeños.']);
  assert.ok(de('ejemplo')[0].startsWith('el perro y la ballena'));
  assert.deepEqual(de('vineta'), ['Las aves tienen plumas.']);
  assert.match(de('ejercicio')[0], /Calcula 3 x 4 \(aparece 2 veces\)/);
  assert.ok(de('repetido').includes('energía solar'));
  // Los avisos van antes que lo demás.
  assert.ok(d[0].motivos.includes('aviso'));
});

test('destacados en Word: negrita, color, resaltado, recuadro y viñetas', async () => {
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, HeadingLevel } = require('docx');
  const doc = new Document({ sections: [{ children: [
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun({ text: 'Los animales', bold: true })] }),
    new Paragraph({ children: [new TextRun('Los animales vertebrados tienen '), new TextRun({ text: 'esqueleto interno', bold: true }), new TextRun('.')] }),
    new Paragraph({ children: [new TextRun({ text: 'Los invertebrados no tienen huesos.', color: 'D62828' })] }),
    new Paragraph({ children: [new TextRun({ text: 'Los peces respiran por branquias.', highlight: 'yellow' })] }),
    new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('Recuerda: los anfibios viven en el agua y en la tierra.')] })] })] }),
    new Paragraph({ text: 'Los reptiles tienen escamas.', bullet: { level: 0 } }),
  ] }] });
  const buf = await Packer.toBuffer(doc);
  const d = await require('../src/destacados').destacadosDOCX(buf);
  const motivo = (txt) => (d.find((x) => x.texto === txt) || {}).motivos || [];
  assert.ok(motivo('esqueleto interno').includes('negrita'));
  assert.ok(motivo('Los invertebrados no tienen huesos.').includes('color'));
  assert.ok(motivo('Los peces respiran por branquias.').includes('resaltado'));
  assert.ok(motivo('Recuerda: los anfibios viven en el agua y en la tierra.').includes('recuadro'));
  assert.ok(motivo('Los reptiles tienen escamas.').includes('vineta'));
  assert.ok(!d.some((x) => x.texto === 'Los animales'), 'los títulos no cuentan');
});

test('destacados en PDF: color, fondo, recuadro, negrita y viñetas', async () => {
  const leer = require('../src/leer');
  leer.configurar({ cache: fs.mkdtempSync(path.join(os.tmpdir(), 'cache-')) });
  const { destacados } = await leer.leerFuente({ tipo: 'archivo', ruta: path.join(__dirname, 'destacados.pdf'), nombre: 'p.pdf' });
  const motivo = (inicio) => (destacados.find((x) => x.texto.startsWith(inicio)) || {}).motivos || [];
  assert.ok(motivo('La fotosíntesis es').includes('color'));
  assert.ok(motivo('Las flores son los órganos').includes('resaltado'));
  assert.ok(motivo('Recuerda: las plantas').includes('recuadro'));
  assert.ok(motivo('Recuerda: las plantas').includes('aviso'));
  assert.ok(motivo('clorofila').includes('negrita'));
  assert.ok(motivo('Las plantas sin flores').includes('vineta'));
  assert.ok(!destacados.some((x) => x.texto === 'Las plantas'), 'el título no cuenta');
});

test('sin IA: lo destacado va primero en el resumen, en «Lo más importante» y en las preguntas', () => {
  const { generarLocal } = require('../src/local');
  const texto = fs.readFileSync(path.join(__dirname, 'texto-ejemplo.txt'), 'utf8');
  const frasesTexto = texto.split(/(?<=[.!?])\s+/).filter((f) => f.split(/\s+/).length >= 6);
  const elegida = frasesTexto[frasesTexto.length - 2].trim();
  const destacados = [{ texto: elegida, motivos: ['recuadro'] }];
  const sin = generarLocal({ textos: [{ nombre: 'e', texto }], tipo: 'resumen', perfil: { edad: 10 }, opciones: { semilla: 2 } });
  const con = generarLocal({ textos: [{ nombre: 'e', texto, destacados }], tipo: 'resumen', perfil: { edad: 10 }, opciones: { semilla: 2 } });
  assert.ok(con.lo_mas_importante.length >= 4 && sin.lo_mas_importante.length >= 4);
  assert.equal(con.lo_mas_importante.some((x) => x.startsWith(elegida.slice(0, 40))), true);
  assert.ok(con.secciones.some((s) => s.texto.includes(elegida.slice(0, 40))));
  const ex = generarLocal({ textos: [{ nombre: 'e', texto, destacados }], tipo: 'examen', perfil: { edad: 10 }, opciones: { numPreguntas: 6, semilla: 2 } });
  const clave = elegida.split(/\s+/).slice(-4).join(' ').replace(/[.!?]$/, '');
  assert.ok(JSON.stringify(ex.preguntas.slice(0, 2)).includes(clave.split(' ').slice(-1)[0].replace(/[.!?]$/, '')), 'la primera pregunta es sobre lo destacado');
});

test('con IA: se pide «lo más importante» y se pinta el recuadro', () => {
  const { systemPrompt } = require('../src/ai');
  assert.ok(ESQUEMA.properties.lo_mas_importante && ESQUEMA.required.includes('lo_mas_importante'));
  assert.match(systemPrompt({ nombre: 'D', edad: 10, curso: '5º' }), /recuadros/);
  const D = require('../src/destacados');
  assert.match(D.textoParaIA('tema.pdf', [{ texto: 'Las aves tienen plumas.', motivos: ['color', 'recuadro'] }]), /Las aves tienen plumas\. \[en color, en un recuadro\]/);
  const mat = { tipo: 'resumen', datos: { titulo: 't', lo_mas_importante: ['Uno', 'Dos'], secciones: [] } };
  assert.match(Render.materialHTML(mat), /class="importante"[\s\S]*Uno/);
  const exam = { tipo: 'examen', datos: { titulo: 't', lo_mas_importante: ['Uno'], preguntas: [] } };
  assert.doesNotMatch(Render.materialHTML(exam), /class="importante"/, 'en el examen no se chiva');
  assert.match(Render.materialHTML(exam, { conSoluciones: true }), /class="importante"/);
});

// ---------- Descansos, correo y modo muestra ----------
test('descansos: se guardan por alumno, se pueden quitar y tienen límites', () => {
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'st-')));
  const p = st.upsertPerfil({ nombre: 'Dani', edad: 10 });
  assert.deepEqual(st.setDescanso(p.id, { activo: false, estudioMin: '40', descansoMin: '10' }), { activo: false, estudioMin: 40, descansoMin: 10 });
  assert.deepEqual(st.setDescanso(p.id, { activo: true, estudioMin: 1, descansoMin: 500 }), { activo: true, estudioMin: 5, descansoMin: 60 });
  assert.equal(st.listPerfiles()[0].descanso.activo, true);
});

test('correo: servidores, direcciones, programa de correo y contactos', () => {
  const C = require('../src/correo');
  assert.equal(C.servidorPara('ana@gmail.com').host, 'smtp.gmail.com');
  assert.equal(C.servidorPara('ana@hotmail.es').noDirecto, true);
  assert.equal(C.servidorPara('ana@colegio.es').host, 'smtp.colegio.es');
  assert.deepEqual(C.separarCorreos('a@b.es, c@d.com; a@b.es'), ['a@b.es', 'c@d.com']);
  assert.throws(() => C.separarCorreos('a@b.es, nada'), /nada/);
  assert.equal(C.nombreDeProgId('Thunderbird.Url.mailto').mapi, true);
  assert.equal(C.nombreDeProgId('Outlook.URL.mailto.15').mapi, true);
  assert.equal(C.nombreDeProgId('ChromeHTML').mapi, false);
  assert.match(C.mailto({ para: ['a@b.es'], asunto: 'Hola y adiós', cuerpo: 'x' }), /^mailto:a%40b\.es\?subject=Hola%20y%20adi%C3%B3s&body=x$/);
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'st-')));
  st.setCorreo({ email: 'yo@gmail.com' }); st.addContactos(['Profe@Cole.es']); st.addContactos(['profe@cole.es', 'abu@gmail.com']);
  assert.deepEqual(st.getCorreo().contactos, ['profe@cole.es', 'abu@gmail.com']);
  assert.equal(st.getCorreo().email, 'yo@gmail.com');
});

test('modo muestra: solo un trozo, sin preguntas y con marca de agua', () => {
  const { recortarMuestra } = require('../src/muestra');
  const d = recortarMuestra({ titulo: 't', secciones: [1, 2, 3, 4, 5, 6].map((i) => ({ titulo: `S${i}`, texto: 'palabra '.repeat(60), puntos_clave: ['a', 'b'] })),
    lo_mas_importante: ['1', '2', '3', '4'], vocabulario: [1, 2, 3, 4].map((i) => ({ termino: `t${i}`, definicion: 'd' })), preguntas: [{ tipo: 'opcion_multiple' }], esquema: [] });
  assert.equal(d.secciones.length, 2); assert.ok(d.secciones[1].texto.endsWith('…')); assert.ok(d.secciones[1].texto.length < 300);
  assert.equal(d.preguntas.length, 0); assert.equal(d.lo_mas_importante.length, 2); assert.equal(d.muestra, true);
  const html = Render.materialHTML({ tipo: 'resumen', datos: d });
  assert.match(html, /class="marca-agua"/); assert.match(html, /class="bloqueado"/);
});

// ---------- v0.8: calidad de los resúmenes ----------
const MD = '## 1. Las funciones vitales\n\nLos seres vivos **nacen**, crecen y mueren.\n\n- **Nutrición**: obtener energía.\n  - de los alimentos\n\n> **Recuerda:** la célula es la unidad de vida.\n\n| Reino | Ejemplo |\n|---|---|\n| Animales | perro |\n\n## 2. Clasificación\n\nTexto.\n\n## 3. Más\n\nOtro.\n\n<script>alert(1)</script>';
test('v0.8 resumen en Markdown se ve con formato y sin HTML peligroso', () => {
  global.marked = require('marked');
  const html = Render.mdAHtml(MD);
  assert.match(html, /<h2[^>]*>1\. Las funciones vitales<\/h2>/);
  assert.match(html, /<table>/); assert.match(html, /<blockquote>/); assert.match(html, /<strong>nacen<\/strong>/);
  assert.ok(!html.includes('<script>'));
  const doc = Render.materialHTML({ tipo: 'resumen', datos: { titulo: 'T', contenido_markdown: MD, lo_mas_importante: ['La célula'] } }, { importante: true });
  assert.match(doc, /class="doc doc-resumen"/);
  // los materiales antiguos se siguen viendo igual
  assert.match(Render.materialHTML(fx, {}), /seccion|pregunta/);
});
test('v0.8 Word con títulos, negritas, tablas y «Recuerda»', async () => {
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dx')), 'r.docx');
  await exportarDOCX({ tipo: 'resumen', datos: { titulo: 'T', contenido_markdown: MD, lo_mas_importante: ['La célula'], vocabulario: [] } }, { color: true }, f);
  const html = (await require('mammoth').convertToHtml({ path: f })).value;
  assert.match(html, /<h2>(<strong>)?1\. Las funciones vitales/); assert.match(html, /<strong>nacen<\/strong>/);
  assert.match(html, /<td><p>perro<\/p><\/td>/); assert.match(html, /Recuerda/);
});
test('v0.8 «Mejorar»: cambios puntuales sin rehacer todo', () => {
  const { aplicarCambios } = require('../src/ai');
  const r = aplicarCambios(MD, [
    { accion: 'insertar_despues', buscar: 'crecen y mueren.', texto: ' *Ejemplo:* una planta.' },
    { accion: 'reemplazar', buscar: 'Texto.', texto: 'Texto nuevo.' },
    { accion: 'borrar', buscar: 'no existe', texto: '' },
  ]);
  assert.match(r.texto, /mueren\. \*Ejemplo:\* una planta\./); assert.match(r.texto, /Texto nuevo\./);
  assert.equal(r.fallidos.length, 1);
  assert.equal(aplicarCambios('a a', [{ accion: 'reemplazar', buscar: 'a', texto: 'b' }]).fallidos.length, 1); // ambiguo: no se toca
});
test('v0.8 comprobación de contenido perdido', () => {
  const Cob = require('../src/cobertura');
  const c = Cob.conceptosDe([fs.readFileSync(path.join(__dirname, 'texto-ejemplo.txt'), 'utf8')], []);
  assert.ok(c.length >= 5);
  const todo = Cob.cobertura(c, c.map((x) => x.texto).join('. '));
  assert.equal(todo.porcentaje, 100);
  const medio = Cob.cobertura(c, 'Formas de energía y fuentes renovables');
  assert.ok(medio.porcentaje < 100 && medio.faltan.length > 0);
});
test('v0.8 modo muestra también recorta el resumen nuevo', () => {
  const { recortarMuestra } = require('../src/muestra');
  const d = recortarMuestra({ titulo: 'T', contenido_markdown: MD, lo_mas_importante: [] });
  assert.ok(d.contenido_markdown.length < MD.length); assert.ok(!d.contenido_markdown.includes('## 3.'));
});
test('v0.8 Word importado conserva tablas', async () => {
  const { Document, Packer, Paragraph, Table, TableRow, TableCell } = require('docx');
  const doc = new Document({ sections: [{ children: [new Paragraph('Tema 1'), new Table({ rows: [new TableRow({ children: [new TableCell({ children: [new Paragraph('Reino')] }), new TableCell({ children: [new Paragraph('Ejemplo')] })] })] })] }] });
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dw')), 'a.docx'); fs.writeFileSync(f, await Packer.toBuffer(doc));
  const { docxABloques } = require('../src/extract');
  const b = await docxABloques(f, 'a.docx');
  assert.ok(b.some((x) => x.type === 'text' && /<table>/.test(x.text) && /Reino/.test(x.text)));
});

// ---------- v0.9: resumen sin IA con sentido ----------
test('v0.9 corrector de errores típicos del OCR en inglés', () => {
  const { corregirTexto } = require('../src/corrector');
  const t = corregirTexto('My friends play in the park. He meets fnends on Sunday moming. She alwoys walks the dog with her ded. Ellen plays. Ellen is here.');
  assert.match(t, /meets friends on Sunday morning/); assert.match(t, /always walks the dog with her dad/);
  assert.match(t, /Ellen plays/); // los nombres no se «corrigen»
});
test('v0.9 ficha de inglés sin IA: tema, gramática explicada, vocabulario y frases', () => {
  const { fichaIngles, esIngles } = require('../src/ingles');
  const texto = ['In this unit we learn about free time activities at the weekend.', '1 Tom usually plays football on Saturday.', '2 She sometimes meets her friends in the park.',
    '3 We never watch TV in the morning.', '4 He always walks the dog after school.', 'Where are your friends?', 'Listen and repeat.', 'Minimizar X Cerrar'].join('\n');
  assert.ok(esIngles(texto)); assert.ok(!esIngles('La energía es la capacidad que tienen los cuerpos para producir cambios y que se transforma.'));
  const f = fichaIngles([texto], [{ texto: 'play football go to the cinema', motivos: ['resaltado'] }]);
  assert.match(f.titulo, /free time activities/);
  assert.match(f.contenido_markdown, /Adverbios de frecuencia/); assert.match(f.contenido_markdown, /\| \*\*sometimes\*\* \| a veces \|/);
  assert.match(f.contenido_markdown, /Tom usually plays football on Saturday\./);
  assert.match(f.contenido_markdown, /\*\*play football\*\*/); assert.match(f.contenido_markdown, /Where are your friends\?/);
  assert.ok(!/Minimizar/.test(f.contenido_markdown));
});
test('v0.9 el resumen sin IA de un libro de inglés sale como ficha', () => {
  const { generarLocal } = require('../src/local');
  const texto = 'In this unit we learn about daily routines. I usually get up at seven. She always has breakfast at eight. He sometimes goes to school by bus. They never play football on Monday. We often read books in the evening.';
  const d = generarLocal({ textos: [{ nombre: 'unit 2', texto }], tipo: 'resumen', perfil: { edad: 10 }, opciones: {} });
  assert.match(d.titulo, /Inglés: daily routines/); assert.ok(d.contenido_markdown.includes('## Gramática'));
});
test('v0.9 localiza el libro dentro de la captura del visor', () => {
  const P = require('../src/pagina');
  const ancho = 400; const alto = 300; const datos = Buffer.alloc(ancho * alto * 4);
  for (let y = 0; y < alto; y++) for (let x = 0; x < ancho; x++) {
    const i = (y * ancho + x) * 4; const libro = x >= 60 && x < 340 && y >= 50 && y < 280;
    const v = libro ? (((x * 7 + y * 3) % 50) + 200) : 205; datos[i] = libro ? v : 220; datos[i + 1] = libro ? v - 60 : 212; datos[i + 2] = libro ? 255 : 204; datos[i + 3] = 255;
  }
  const r = P.zonaLibro({ ancho, alto, datos, orden: 'bgra' });
  assert.ok(r && Math.abs(r.x - 60) <= 3 && Math.abs(r.w - 280) <= 4 && Math.abs(r.y - 50) <= 3, JSON.stringify(r));
  assert.equal(P.partes({ x: 0, y: 0, w: 300, h: 200 }).length, 2); assert.equal(P.partes({ x: 0, y: 0, w: 200, h: 300 }).length, 1);
});
test('v0.9 OCR: fuera las líneas poco fiables y los avisos legales', () => {
  const { lineaFiable } = require('../src/leer');
  const w = (text, confidence) => ({ text, confidence });
  assert.ok(lineaFiable({ words: [w('She', 92), w('usually', 90), w('plays', 88)] }));
  assert.equal(lineaFiable({ words: [w('Y', 30), w('Minimizar', 90), w('X', 40), w('Cerrar', 90)] }), null);
  assert.equal(lineaFiable({ words: [w('TR', 40), w('Ty', 35), w('Petr', 50), w('7%', 30)] }), null);
  assert.equal(lineaFiable({ words: [w('Los', 95), w('materiales', 95), w('están', 95), w('protegidos', 95), w('por', 95), w('derechos', 95), w('de', 95), w('autor', 95)] }), null);
});

// ---------- v0.10: vídeos de estudio ----------
const VG = require('../src/video-guion');
const Voz = require('../src/voz');
const Video = require('../src/video');

test('vídeo: el guion se limpia y siempre tiene portada y final', () => {
  const g = VG.limpiarGuion({ titulo: '🌱 Las plantas', materia: 'Ciencias', lo_mas_importante: ['Fabrican su alimento'], escenas: [
    { tipo: 'lista', titulo: 'Ideas 🌿', emoji: '🌿 hoja', locucion: '', encabezados: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '',
      elementos: [{ texto: 'Son autótrofas ✅', emoji: '🌱', lado: '', locucion: 'Fabrican su alimento con CO₂ y luz (fotosíntesis).' }] },
    { tipo: 'pregunta', titulo: 'Pregunta', emoji: '🧠', locucion: '', encabezados: [], elementos: [], pregunta: '¿Qué gas sueltan?', opciones: ['Nitrógeno', 'Hidrógeno'], respuesta: 'oxígeno', locucion_respuesta: '' },
    { tipo: 'pregunta', titulo: 'Sin respuesta', emoji: '', locucion: '', encabezados: [], elementos: [], pregunta: '¿?', opciones: [], respuesta: '', locucion_respuesta: '' },
    { tipo: 'comparar', titulo: 'Sin encabezados', emoji: '', locucion: '', encabezados: ['Solo uno'], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '', elementos: [{ texto: 'a', emoji: '', lado: 'izquierda', locucion: 'a' }] },
  ] });
  assert.equal(g.titulo, 'Las plantas');
  assert.equal(g.escenas[0].tipo, 'portada');
  assert.equal(g.escenas[g.escenas.length - 1].tipo, 'final');
  const lista = g.escenas.find((e) => e.tipo === 'lista' && e.titulo === 'Ideas');
  assert.equal(lista.emoji, '🌿');
  assert.equal(lista.elementos[0].texto, 'Son autótrofas');
  assert.match(lista.elementos[0].locucion, /dióxido de carbono/);
  assert.doesNotMatch(lista.elementos[0].locucion, /[()]/);
  const q = g.escenas.find((e) => e.tipo === 'pregunta');
  assert.ok(q.opciones.includes(q.respuesta), 'la respuesta está entre las opciones');
  assert.ok(q.locucion && q.locucion_respuesta);
  assert.equal(g.escenas.filter((e) => e.tipo === 'pregunta').length, 1, 'se quita la pregunta sin respuesta');
  assert.equal(g.escenas.find((e) => e.titulo === 'Sin encabezados').tipo, 'lista', 'comparar sin dos encabezados pasa a lista');
});

test('vídeo: texto para la voz sin símbolos ni emojis', () => {
  assert.equal(VG.textoParaVoz('Agua + luz → alimento 🌱'), 'Agua más luz, alimento');
  assert.equal(VG.textoParaVoz('El 50 % del H₂O'), 'El 50 por ciento del agua');
  assert.equal(VG.textoParaVoz('**Clorofila** (verde)'), 'Clorofila, verde,');
});

test('vídeo: guion sin IA a partir del resumen local, y hoja de estudio', () => {
  const datos = { titulo: 'La energía', materia: '', lo_mas_importante: ['La energía produce cambios.', 'No se crea ni se destruye.'],
    secciones: [{ titulo: 'Qué es la energía', texto: 'x', puntos_clave: ['La energía es la capacidad que tienen los cuerpos para producir cambios.', 'Se transforma.'] },
      { titulo: 'Fuentes', texto: 'y', puntos_clave: ['Las fuentes renovables no se agotan, como el sol y el viento, y las no renovables sí.'] }],
    vocabulario: [{ termino: 'Energía', definicion: 'capacidad de producir cambios' }, { termino: 'Fuente', definicion: 'recurso del que sale energía' }] };
  const preg = [{ tipo: 'opcion_multiple', enunciado: '¿Qué es la energía?', opciones: ['Una fuerza', 'La capacidad de producir cambios'], respuesta_correcta: 'La capacidad de producir cambios' }];
  const g = VG.guionSinIA(datos, preg, { duracion: 'medio' });
  assert.deepEqual(g.escenas.map((e) => e.tipo), ['portada', 'lista', 'lista', 'vocabulario', 'recuerda', 'pregunta', 'final']);
  assert.equal(g.escenas[0].emoji, '⚡');
  assert.ok(g.escenas.every((e) => e.tipo === 'pregunta' || e.tipo === 'portada' || e.tipo === 'final' || e.elementos.every((x) => x.texto.length <= 111)));
  assert.equal(VG.guionSinIA(datos, [], { duracion: 'corto' }).escenas.some((e) => e.tipo === 'vocabulario'), false);
  const md = VG.guionAMarkdown(g);
  assert.match(md, /## ⚡ Qué es la energía/);
  assert.match(md, /> \*\*Recuerda:\*\* La energía produce cambios\./);
  assert.match(md, /\*\*Respuesta:\*\* La capacidad de producir cambios/);
  // Con el esquema de la IA: los campos coinciden con lo que se limpia.
  assert.deepEqual(VG.ESQUEMA_GUION.properties.escenas.items.required.sort(), Object.keys(g.escenas[1]).sort());
});

test('vídeo: ejemplos resueltos, errores típicos y contenido sin IA', () => {
  const { generarLocal } = require('../src/local');
  const g = VG.limpiarGuion(require('./guion-ejemplo'));
  assert.deepEqual(g.conceptos.length, 3);
  const ie = g.escenas.findIndex((e) => e.tipo === 'ejemplo'); const er = g.escenas.find((e) => e.tipo === 'error');
  assert.deepEqual(er.encabezados, ['Error frecuente', 'Lo correcto']);
  const frases = Video.frasesDe(g); const L = Video.lineaDeTiempo(g, frases, frases.map(() => 2));
  assert.ok(L.escenas[ie].respuesta >= L.escenas[ie].marcas[2] + 2, 'el resultado sale después del último paso');
  assert.match(VG.guionAMarkdown(g), /\*\*Resultado:\*\* Se debilita/);
  assert.equal(VG.limpiarGuion({ titulo: 'x', escenas: [{ tipo: 'ejemplo', titulo: 'Sin enunciado', elementos: [{ texto: 'a' }] }] }).escenas[1].tipo, 'lista');
  // La guía pide contenido y la misma guía va a Claude Pro.
  const pro = Pro.construirPrompt({ tipo: 'video', perfil: { nombre: 'A', edad: 11, curso: '6º' }, opciones: { duracion: 'largo' }, textos: ['x'] });
  assert.match(JSON.stringify(pro), /conceptos/); assert.match(JSON.stringify(pro), /1400 palabras/);
  // Sin IA: frases enteras en la voz (nada de «…») y preguntas intercaladas.
  const textos = [{ nombre: 'energia.txt', texto: fs.readFileSync(path.join(__dirname, 'texto-ejemplo.txt'), 'utf8') }];
  const datos = generarLocal({ textos, tipo: 'resumen', perfil: { edad: 11 }, opciones: { detalle: true, semilla: 3 } });
  const ej = generarLocal({ textos, tipo: 'ejercicios', perfil: { edad: 11 }, opciones: { numPreguntas: 12, tiposPregunta: 'test', semilla: 3 } });
  const s = VG.guionSinIA(datos, ej.preguntas, { duracion: 'largo' });
  const voz = s.escenas.flatMap((e) => e.elementos.map((x) => x.locucion));
  assert.ok(voz.every((x) => !/…/.test(x)), 'la voz no lee frases cortadas');
  assert.ok(voz.some((x) => /millones de años en formarse, como el petróleo, el carbón y el gas natural/.test(x)));
  const tipos = s.escenas.map((e) => e.tipo);
  assert.ok(tipos.filter((x) => x === 'pregunta').length >= 3);
  assert.ok(tipos.indexOf('pregunta') < tipos.lastIndexOf('lista'), 'hay preguntas entre apartados');
});

test('vídeo: WAV, remuestreo y mezcla de la voz', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'voz'));
  const tono = Int16Array.from({ length: 22050 }, (_, i) => Math.round(Math.sin(i / 10) * 8000));
  Voz.escribirWav(tono, path.join(dir, 'a.wav'));
  const leido = Voz.leerWav(fs.readFileSync(path.join(dir, 'a.wav')));
  assert.equal(leido.length, 22050); assert.equal(leido[100], tono[100]);
  assert.equal(Voz.remuestrear(new Int16Array(24000), 24000, 22050).length, 22050);
  const pista = Voz.mezclar([{ inicio: 0.5, muestras: Int16Array.from([1000, 1000]) }, { inicio: 0.5, muestras: Int16Array.from([32000]) }], 1);
  assert.equal(pista.length, 22050); assert.equal(pista[11025], 32767); assert.equal(pista[11026], 1000);
  assert.throws(() => Voz.leerWav(Buffer.from('no es un wav')), /WAV/);
});

test('vídeo: línea de tiempo (cada frase en su sitio, cuenta atrás en la pregunta)', () => {
  const g = VG.limpiarGuion(require('./guion-ejemplo'));
  const frases = Video.frasesDe(g);
  assert.ok(frases.length >= 15);
  const L = Video.lineaDeTiempo(g, frases, frases.map(() => 2));
  assert.equal(L.escenas.length, g.escenas.length);
  assert.equal(L.audio.length, frases.length);
  for (let i = 1; i < L.audio.length; i++) assert.ok(L.audio[i].inicio >= L.audio[i - 1].inicio + 2, 'las frases no se pisan');
  const iq = g.escenas.findIndex((e) => e.tipo === 'pregunta');
  assert.ok(L.escenas[iq].respuesta - L.escenas[iq].pausa >= 4);
  const lista = L.escenas[1];
  assert.equal(lista.marcas.length, g.escenas[1].elementos.length);
  assert.ok(L.total > L.escenas[L.escenas.length - 1].fin);
});

test('vídeo: voz de Google (servidor simulado) y sus errores', async () => {
  const http = require('http');
  const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'g')), 'x.wav');
  Voz.escribirWav(new Int16Array(2205), wav);
  let pedido = null;
  const srv = http.createServer((req, res) => {
    let b = ''; req.on('data', (c) => { b += c; });
    req.on('end', () => {
      pedido = { body: JSON.parse(b), clave: req.headers['x-goog-api-key'] };
      if (pedido.clave !== 'buena') { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message: 'API key not valid. Please pass a valid API key.' } })); return; }
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ audioContent: fs.readFileSync(wav).toString('base64') }));
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  process.env.ESTUDIA_TTS_URL = `http://127.0.0.1:${srv.address().port}`;
  try {
    const r = await Voz.ponerVoz(['Hola'], { motor: 'google', clave: 'buena', voz: 'es-ES-Chirp3-HD-Aoede' });
    assert.equal(r.motor, 'google'); assert.equal(r.caracteres, 4);
    assert.ok(Math.abs(r.trozos[0].segundos - 0.1) < 0.001);
    assert.equal(pedido.body.voice.name, 'es-ES-Chirp3-HD-Aoede'); assert.equal(pedido.body.voice.languageCode, 'es-ES');
    assert.equal(pedido.body.audioConfig.audioEncoding, 'LINEAR16');
    await assert.rejects(Voz.ponerVoz(['Hola'], { motor: 'google', clave: 'mala' }), /clave de Google no es válida/);
    await assert.rejects(Voz.ponerVoz(['Hola'], { motor: 'google' }), /Falta la clave de Google/);
  } finally { delete process.env.ESTUDIA_TTS_URL; srv.close(); }
});

test('vídeo: la voz incluida (Piper) habla, si está preparada', { skip: !Voz.rutasPiper(path.join(__dirname, '..', 'recursos')).existe }, async () => {
  const r = await Voz.ponerVoz(['Hola, soy la voz de EstudIA.', 'Segunda frase.'], { motor: 'piper', dirRecursos: path.join(__dirname, '..', 'recursos') });
  assert.equal(r.motor, 'piper'); assert.equal(r.trozos.length, 2);
  assert.ok(r.trozos[0].segundos > 1 && r.trozos[0].segundos < 6, `duración ${r.trozos[0].segundos}`);
});

// ---------- v0.11: con mi Claude Pro (copiar y pegar, sin API) ----------
const Pro = require('../src/pro');
const perfilPro = { nombre: 'Daniela', edad: 10, curso: '5º de Primaria' };

test('Claude Pro: las instrucciones son las mismas que con la API y piden un formato que la app sabe leer', () => {
  const r = Pro.construirPrompt({ tipo: 'resumen', perfil: perfilPro, opciones: { materia: 'Ciencias', infantil: true }, archivos: ['tema3.pdf'], textos: ['--- Material ---\nTexto'] });
  assert.match(r, /tema3\.pdf/); assert.match(r, /cubrir TODO|cubre TODO/); assert.match(r, /MODO EXPLICACIÓN FÁCIL/); assert.match(r, /## ⭐ Lo más importante/);
  assert.match(r, /=== APUNTES EN TEXTO ===\n--- Material ---/); assert.doesNotMatch(r, /contenido_markdown/);
  const e = Pro.construirPrompt({ tipo: 'examen', perfil: perfilPro, opciones: { numPreguntas: 12, juegos: true }, archivos: ['a.png', 'b.png'] });
  assert.match(e, /EXACTAMENTE 12 preguntas/); assert.match(e, /```json/); assert.match(e, /los 2 archivos adjuntos/); assert.match(e, /sopa_letras/);
  const v = Pro.construirPrompt({ tipo: 'video', perfil: perfilPro, opciones: { duracion: 'corto' }, textos: ['x'] });
  assert.match(v, /GUION de un vídeo/); assert.match(v, /"escenas"/); assert.match(v, /Los apuntes van en el texto del final/);
});

test('Claude Pro: leer un resumen en Markdown tal como lo copia Claude', () => {
  const resp = `# La fotosíntesis\n\n**Materia:** Ciencias de la Naturaleza\n\n## ⭐ Lo más importante\n- Las plantas fabrican su alimento.\n- **Expulsan** oxígeno.\n\n## 1. Qué es\n\nLas plantas son **autótrofas**, es decir, fabrican su alimento con la luz del sol, el agua y el dióxido de carbono del aire.\n\n| Entra | Sale |\n|---|---|\n| Agua | Oxígeno |\n\n> **Recuerda:** sin luz no hay fotosíntesis.\n\n## 📖 Vocabulario\n- **Clorofila**: sustancia verde.\n- Estomas — agujeritos de las hojas.\n\n## 💡 Consejo\nHaz un dibujo del proceso.\n\n¿Quieres que te prepare también un esquema?`;
  const d = Pro.parsearRespuesta('resumen', resp);
  assert.equal(d.titulo, 'La fotosíntesis'); assert.equal(d.materia, 'Ciencias de la Naturaleza');
  assert.deepEqual(d.lo_mas_importante, ['Las plantas fabrican su alimento.', 'Expulsan oxígeno.']);
  assert.match(d.contenido_markdown, /^## 1\. Qué es/); assert.match(d.contenido_markdown, /\| Agua \| Oxígeno \|/);
  assert.doesNotMatch(d.contenido_markdown, /Vocabulario|Consejo|Quieres/);
  assert.deepEqual(d.vocabulario, [{ termino: 'Clorofila', definicion: 'sustancia verde.' }, { termino: 'Estomas', definicion: 'agujeritos de las hojas.' }]);
  assert.equal(d.consejo_final, 'Haz un dibujo del proceso.');
  // Tabla de vocabulario y respuesta en JSON (como la API) también valen.
  const t = Pro.parsearRespuesta('esquema', '# Tema\n## Ideas\n- Una idea larga con suficiente texto para ser un esquema de verdad y no un saludo.\n## Vocabulario\n| Término | Definición |\n|---|---|\n| Célula | unidad de vida |');
  assert.deepEqual(t.vocabulario, [{ termino: 'Célula', definicion: 'unidad de vida' }]);
  const j = Pro.parsearRespuesta('resumen', '```json\n{"titulo":"T","materia":"M","contenido_markdown":"## A\\n\\ntexto","lo_mas_importante":["x"]}\n```');
  assert.equal(j.contenido_markdown, '## A\n\ntexto');
  assert.throws(() => Pro.parsearRespuesta('resumen', 'Claro, aquí tienes.'), /no parece/);
  assert.throws(() => Pro.parsearRespuesta('resumen', '  '), /No hay nada pegado/);
});

test('Claude Pro: leer ejercicios y guion de vídeo en JSON, también con pequeños fallos', () => {
  const json = `Aquí tienes:\n\`\`\`json\n{ "titulo": "Fracciones", "materia": "Matemáticas", "preguntas": [
    { "tipo": "opcion_multiple", "enunciado": "¿1/2 es igual a…?", "opciones": ["2/4", "1/3"], "respuesta_correcta": "2/4", "explicacion": "Porque sí", },
    { "tipo": "verdadero_falso", "enunciado": "3/3 es 1", "respuesta_correcta": "Verdadero" },
    { "tipo": "respuesta_corta", "enunciado": "Sin respuesta" },
  ], }\n\`\`\``;
  const d = Pro.parsearRespuesta('ejercicios', json);
  assert.equal(d.titulo, 'Fracciones'); assert.equal(d.preguntas.length, 2, 'se quita la pregunta sin respuesta');
  assert.deepEqual(d.preguntas[1].opciones, ['Verdadero', 'Falso']); assert.deepEqual(d.preguntas[0].pares, []);
  assert.throws(() => Pro.parsearRespuesta('examen', '```json\n{"titulo":"x","preguntas":[{"tipo":"opcion'), /incompleta o cortada/);
  assert.throws(() => Pro.parsearRespuesta('examen', '{"titulo":"x"}'), /no encuentro las preguntas/);
  const g = Pro.parsearRespuesta('video', JSON.stringify(require('./guion-ejemplo')));
  assert.equal(g.escenas[0].tipo, 'portada'); assert.ok(g.escenas.some((e) => e.tipo === 'pregunta'));
});

// ---------- v0.12: test online (banco de preguntas para entrenar) ----------
const T = require('../src/test-online');
const Entrenar = require('../renderer/entrenar');
const R12 = require('../renderer/render');
const bancoCompacto = { titulo: 'La energía', materia: 'Ciencias', lo_mas_importante: ['Produce cambios'], preguntas: [
  { enunciado: '¿Qué es la energía?', opciones: ['Capacidad de producir cambios', 'Un tipo de roca', 'Un planeta', 'Un animal'], explicacion: 'Lo dice el tema.', pista: 'Cambios', apartado: 'Qué es' },
  { enunciado: 'La energía se destruye.', opciones: ['Falso', 'Verdadero'], explicacion: 'Se transforma.', pista: '', apartado: 'Qué es' },
  { enunciado: '¿Qué es la energía?', opciones: ['Capacidad de producir cambios', 'Otra cosa'], explicacion: '', pista: '', apartado: '' },
  { enunciado: 'Sin opciones', opciones: ['una'], explicacion: '', pista: '', apartado: '' },
] };

test('test online: el formato compacto se convierte en preguntas y la correcta no queda siempre la primera', () => {
  const p = T.aPreguntas(bancoCompacto.preguntas);
  assert.equal(p.length, 2, 'fuera la repetida y la que no tiene opciones');
  assert.equal(p[0].respuesta_correcta, 'Capacidad de producir cambios'); assert.ok(p[0].opciones.includes(p[0].respuesta_correcta));
  assert.equal(p[1].tipo, 'verdadero_falso'); assert.deepEqual(p[1].opciones, ['Verdadero', 'Falso']); assert.equal(p[1].respuesta_correcta, 'Falso');
  const pos = new Set(); for (let i = 0; i < 60; i++) pos.add(T.aPreguntas(bancoCompacto.preguntas)[0].opciones.indexOf('Capacidad de producir cambios'));
  assert.equal(pos.size, 4);
  // Si llega con "respuesta_correcta" (formato de los exámenes) también vale; signos y decimales no se confunden.
  assert.equal(T.aPreguntas([{ enunciado: '2-5', opciones: ['3', '-3'], respuesta_correcta: '-3' }])[0].respuesta_correcta, '-3');
  assert.throws(() => T.aDatos({ preguntas: [] }), /incompletas/);
});

test('test online: con Claude Pro pide el banco entero y lee la respuesta', () => {
  const r = Pro.construirPrompt({ tipo: 'test', perfil: perfilPro, opciones: { numPreguntas: 40, dificultad: 'dificil' }, archivos: ['tema.pdf'] });
  assert.match(r, /EXACTAMENTE 40 preguntas/); assert.match(r, /LA PRIMERA ES SIEMPRE LA CORRECTA/); assert.match(r, /DIFÍCIL/); assert.doesNotMatch(r, /sopa_letras/);
  const d = Pro.parsearRespuesta('test', '```json\n' + JSON.stringify(bancoCompacto) + '\n```');
  assert.equal(d.titulo, 'La energía'); assert.equal(d.preguntas.length, 2);
  assert.throws(() => Pro.parsearRespuesta('test', '```json\n{"titulo":"x","preguntas":[{"enun'), /incompleta o cortada/);
});

test('test online: sin IA solo salen preguntas con opciones y sin repetir', () => {
  const texto = fs.readFileSync(path.join(__dirname, 'texto-ejemplo.txt'), 'utf8');
  const { generarLocal } = require('../src/local');
  const d = generarLocal({ textos: [{ nombre: 'x', texto }], tipo: 'test', perfil: { edad: 10 }, opciones: { numPreguntas: 40, tiposPregunta: 'test', semilla: 7 } });
  assert.ok(d.preguntas.length >= 5, `${d.preguntas.length}`);
  assert.ok(d.preguntas.every((p) => ['opcion_multiple', 'verdadero_falso'].includes(p.tipo) && p.opciones.includes(p.respuesta_correcta)));
  assert.equal(new Set(d.preguntas.map((p) => p.enunciado)).size, d.preguntas.length);
});

test('test online: primero las falladas y las nuevas, y se da por sabida con dos aciertos seguidos', () => {
  const banco = Array.from({ length: 10 }, (_, i) => ({ enunciado: `P${i}` }));
  let g = {};
  g = Entrenar.anotar(g, 0, false, 1);
  for (const i of [1, 2, 3]) { g = Entrenar.anotar(g, i, true, 2); g = Entrenar.anotar(g, i, true, 3); }
  g = Entrenar.anotar(g, 4, true, 4);
  assert.deepEqual(Entrenar.resumen(banco, g), { total: 10, nueva: 5, fallada: 1, casi: 1, dominada: 3 });
  assert.deepEqual(Entrenar.elegir(banco, g, { cuantas: 6 }).sort(), [0, 5, 6, 7, 8, 9]);
  assert.deepEqual(Entrenar.elegir(banco, g, { modo: 'fallos', cuantas: 0 }), [0]);
  assert.equal(new Set(Entrenar.elegir(banco, g, { modo: 'examen', cuantas: 0 })).size, 10);
  g = Entrenar.anotar(g, 1, false, 5);
  assert.equal(Entrenar.estadoDe(g[1]), 'fallada');
});

test('test online: el progreso se guarda, y las soluciones impresas llevan la letra', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'test12')); const st = new Store(dir);
  const m = st.addMaterial({ perfilId: 'a', tipo: 'test', datos: T.aDatos(bancoCompacto) });
  st.anotarRespuesta(m.id, 0, true); assert.equal(st.anotarRespuesta(m.id, 99, true), null);
  assert.equal(new Store(dir).getMaterial(m.id).progreso[0].r, 1);
  const p = m.datos.preguntas[0]; const letra = 'abcd'[p.opciones.indexOf(p.respuesta_correcta)];
  const con = R12.documentoImpresion(m, { conSoluciones: true, dosColumnas: true });
  assert.doesNotMatch(con, /Produce cambios/, 'la hoja de preguntas no da pistas');
  assert.match(con, new RegExp(`<b>${letra}\\) Capacidad de producir cambios</b>`));
  const sin = R12.documentoImpresion(m, {});
  assert.doesNotMatch(sin, /Soluciones|Produce cambios/); assert.match(sin, /Nota: ______/);
});

const Mates = require('../renderer/mates');
test('matemáticas: cuentas exactas y pasos que cuadran', () => {
  const r = (x, o) => Mates.explicar(x, o).resultado;
  assert.equal(r('845:7'), 'cociente 120 y resto 5'); assert.equal(r('845 : 7', { decimales: true }), '120,714… (aproximado)');
  assert.equal(r('8,4 : 0,24'), '35'); assert.equal(r('347 x 26'), '9022'); assert.equal(r('0.1 + 0.2'), '0,3'); assert.equal(r('1.234 + 5'), '1239');
  assert.equal(r('1000 - 387'), '613'); assert.equal(r('5 - 12'), '-7'); assert.equal(r('12,5 × 0,4'), '5');
  assert.equal(r('3/4 + 5/6'), '19/12'); assert.equal(r('3/4 : 2'), '3/8'); assert.equal(r('simplifica 6/8'), '3/4'); assert.equal(r('3/4 de 60'), '45');
  assert.equal(r('(3+5)·2-4'), '12'); assert.equal(r('2 + 3 × 4'), '14'); assert.equal(r('8 : 4 : 2 + 1'), '2'); assert.equal(r('((2+3)×2)^2'), '100');
  assert.equal(r('2(x-3)=x+5'), 'x = 11'); assert.equal(r('2x = 2x + 1'), 'no tiene solución'); assert.equal(r('mcm 12, 18'), '36'); assert.equal(r('mcd de 12 y 18'), '6'); assert.equal(r('25% de 80'), '20');
  assert.throws(() => Mates.explicar('7:0'), /entre 0/); assert.equal(Mates.explicar('hola'), null); assert.equal(Mates.explicar('3 + × 2'), null);
  assert.deepEqual(Mates.explicar('845:7').pasos.filter((p) => p.r).pop().r, ['845 │ 7', '14  ├─────', ' 05 │ 120', '  5']);
  // Al azar: el resultado coincide con el del ordenador, y la última pregunta de la suma, la resta y la multiplicación también.
  for (let i = 0; i < 1500; i++) {
    const a = Math.floor(Math.random() * 10 ** (1 + i % 6)); const b = 1 + Math.floor(Math.random() * 10 ** (1 + i % 4));
    assert.equal(r(`${a}+${b}`), String(a + b)); assert.equal(r(`${a}-${b}`), String(a - b)); assert.equal(r(`${a}×${b}`), String(a * b));
    const q = Math.floor(a / b); assert.equal(r(`${a}:${b}`), a % b ? `cociente ${q} y resto ${a % b}` : String(q));
    const fin = (x) => Mates.explicar(x).pasos.filter((p) => p.r).pop().r.pop().replace(/\s/g, '');
    assert.equal(Number(fin(`${a}+${b}`)), a + b); assert.equal(Number(fin(`${a}×${b}`)), a * b); if (a >= b) assert.equal(Number(fin(`${a}-${b}`)), a - b);
  }
});

test('matemáticas: ejercicios, problemas y corrección', () => {
  for (const t of Mates.TEMAS) for (const n of [1, 2, 3]) for (const p of Mates.tanda(t.id, n, 20)) {
    assert.ok(Mates.numero(p.respuesta_correcta), `${t.id} ${n}: ${p.respuesta_correcta}`); assert.ok(p.pista && p.explicacion);
    const x = p.mates.problema ? Mates.explicarProblema(p.mates.problema) : Mates.explicar(p.mates.expr);
    assert.ok(x.pasos.length >= 2); assert.doesNotMatch(x.pasos.map((s) => s.t).join(' ') + p.enunciado, /undefined|NaN|null/);
    x.pasos.filter((s) => s.q).forEach((s) => assert.ok(s.q.ops ? s.q.ops.includes(s.q.ok) : Mates.numero(s.q.ok), s.q.p));
  }
  assert.ok(Mates.igual('3,50', '3,5')); assert.ok(!Mates.igual('35', '3,5')); assert.ok(Mates.igual('6/8', '3/4')); assert.ok(Mates.igual('1.234', '1234')); assert.ok(Mates.igual('12 €', '12'));
});

test('matemáticas: progreso guardado, y problema propio con Claude Pro', () => {
  const st = new Store(fs.mkdtempSync(path.join(os.tmpdir(), 'mates'))); const pf = st.upsertPerfil({ nombre: 'A', edad: 9 });
  st.anotarMates(pf.id, 'suma', 1, 8, 10); st.anotarMates(pf.id, 'suma', 1, 10, 10); st.anotarMates(pf.id, '__proto__', 1, 1, 1);
  assert.deepEqual(st.progresoMates(pf.id), { suma: { 1: { bien: 18, total: 20 } } });
  st.deletePerfil(pf.id); assert.deepEqual(st.progresoMates(pf.id), {});
  const t = Pro.construirPrompt({ tipo: 'mates', perfil: { nombre: 'A', edad: 9, curso: '4º' }, textos: ['Tengo 96 huevos'] });
  assert.match(t, /PENSAR los problemas/); assert.match(t, /Tengo 96 huevos/);
  const d = Pro.parsearRespuesta('mates', '```json\n' + JSON.stringify({ titulo: 'Cajas', contenido_markdown: '## 1. Entender\n\nHay 96', preguntas: [{ enunciado: '¿?', respuesta_correcta: 8 }] }) + '\n```');
  assert.equal(d.preguntas[0].respuesta_correcta, '8'); assert.match(d.contenido_markdown, /96/);
  assert.throws(() => Pro.parsearRespuesta('mates', '{"preguntas":[]}'), /explicación/);
});
