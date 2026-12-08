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
test('exporta Word', async () => {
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
