// Comparativa antes (v0.7) / después (v0.8) desde la línea de comandos, con apuntes reales.
// Uso:  set ANTHROPIC_API_KEY=sk-ant-...   (o ant auth login)
//       node scripts/comparar.js apuntes1.pdf [apuntes2.docx ...] [--esfuerzo high] [--edad 10]
// Escribe comparativa-<fecha>.json y los dos resúmenes en Markdown junto al primer archivo.
const fs = require('fs'); const path = require('path');
const { fuenteABloques } = require('../src/extract');
const leer = require('../src/leer');
const Cob = require('../src/cobertura');
const AI = require('../src/ai'); const AIv07 = require('../src/ai-v07');

(async () => {
  const args = process.argv.slice(2); const op = (n, d) => { const i = args.indexOf(n); if (i < 0) return d; const v = args[i + 1]; args.splice(i, 2); return v; };
  const esfuerzo = op('--esfuerzo', 'high'); const edad = Number(op('--edad', 10));
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || !args.length) { console.error('Uso: ANTHROPIC_API_KEY=... node scripts/comparar.js archivo.pdf [...]'); process.exit(1); }
  const fuentes = args.map((r) => ({ tipo: 'archivo', ruta: path.resolve(r), nombre: path.basename(r) }));
  const bloques = []; const textos = []; let destacados = [];
  for (const f of fuentes) {
    bloques.push(...await fuenteABloques(f));
    const r = await leer.leerFuente(f); textos.push(r.texto); destacados = destacados.concat(r.destacados);
  }
  const conceptos = Cob.conceptosDe(textos, destacados);
  const perfil = { nombre: 'Alumna', edad };
  const medir = async (etq, fn) => {
    const t = Date.now();
    try {
      const r = await fn();
      const texto = Cob.textoMaterial(r.datos);
      return { etq, ok: true, coste: r.coste, tokens: r.tokens, medicion: r.medicion, segundos: (Date.now() - t) / 1000, palabras: Cob.contarPalabras(texto), cobertura: Cob.cobertura(conceptos, texto), datos: r.datos };
    } catch (e) { return { etq, ok: false, error: e.message }; }
  };
  console.log(`Conceptos detectados en los apuntes: ${conceptos.length}`);
  const antes = await medir('v0.7', () => AIv07.generarMaterial({ apiKey, perfil, tipo: 'resumen', bloques, opciones: {} }));
  const despues = await medir('v0.8', () => AI.generarMaterial({ apiKey, perfil, tipo: 'resumen', bloques, opciones: { esfuerzo } }));
  for (const x of [antes, despues]) {
    if (!x.ok) { console.log(`${x.etq}: ERROR ${x.error}`); continue; }
    console.log(`${x.etq}: modelo ${(x.medicion && x.medicion.modelo) || AIv07.MODELO} · ${x.cobertura.cubiertos}/${x.cobertura.total} conceptos (${x.cobertura.porcentaje} %) · ${x.palabras} palabras · entrada ${x.tokens.entrada} / salida ${x.tokens.salida} tokens · ${x.coste.toFixed(4)} $ · ${x.segundos.toFixed(0)} s`);
    if (x.cobertura.faltan.length) console.log(`   faltan: ${x.cobertura.faltan.map((f) => f.texto).join(', ')}`);
  }
  const dir = path.dirname(fuentes[0].ruta); const sello = Date.now();
  fs.writeFileSync(path.join(dir, `comparativa-${sello}.json`), JSON.stringify({ fuentes: fuentes.map((f) => f.nombre), conceptos, antes, despues }, null, 2));
  if (despues.ok) fs.writeFileSync(path.join(dir, `resumen-v08-${sello}.md`), `# ${despues.datos.titulo}\n\n${despues.datos.contenido_markdown}`);
  console.log(`Guardado en ${dir}`);
})();
