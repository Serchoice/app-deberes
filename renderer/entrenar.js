// Test online: qué preguntas del banco tocan en cada sesión y cómo va el alumno.
// Funciona en el navegador (window.Entrenar) y en Node (pruebas).
// progreso: { [índice de la pregunta]: { v: veces, f: fallos, r: aciertos seguidos, t: última vez } }
(function (root) {
  const DOMINADA = 2; // aciertos seguidos para darla por sabida

  function estadoDe(p) {
    if (!p || !p.v) return 'nueva';
    if (!p.r) return 'fallada';
    return p.r >= DOMINADA ? 'dominada' : 'casi';
  }

  function resumen(preguntas, progreso = {}) {
    const n = { total: preguntas.length, nueva: 0, fallada: 0, casi: 0, dominada: 0 };
    preguntas.forEach((_, i) => { n[estadoDe(progreso[i])] += 1; });
    return n;
  }

  function anotar(progreso, i, ok, ahora = Date.now()) {
    const p = (progreso && progreso[i]) || { v: 0, f: 0, r: 0 };
    return { ...progreso, [i]: { v: p.v + 1, f: p.f + (ok ? 0 : 1), r: ok ? p.r + 1 : 0, t: ahora } };
  }

  function barajar(lista, azar = Math.random) {
    const a = lista.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(azar() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  // practicar: primero las falladas, luego las nuevas, las casi sabidas y las sabidas
  // (de estas, las que hace más tiempo que no salen). examen: al azar. fallos: solo falladas.
  function elegir(preguntas, progreso = {}, { modo = 'practicar', cuantas = 10, azar = Math.random } = {}) {
    let idx = barajar(preguntas.map((_, i) => i), azar);
    if (modo === 'fallos') idx = idx.filter((i) => estadoDe(progreso[i]) === 'fallada');
    if (modo === 'practicar') {
      const orden = { fallada: 0, nueva: 1, casi: 2, dominada: 3 };
      const t = (i) => (progreso[i] && progreso[i].t) || 0;
      idx.sort((a, b) => orden[estadoDe(progreso[a])] - orden[estadoDe(progreso[b])] || t(a) - t(b));
    }
    return barajar(cuantas > 0 ? idx.slice(0, cuantas) : idx, azar);
  }

  // Copia de la pregunta con las opciones en otro orden (Verdadero/Falso se queda igual).
  function conOpcionesMezcladas(p, azar = Math.random) {
    return p.tipo === 'opcion_multiple' ? { ...p, opciones: barajar(p.opciones, azar) } : { ...p };
  }

  const api = { estadoDe, resumen, anotar, barajar, elegir, conOpcionesMezcladas };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Entrenar = api;
})(this);
