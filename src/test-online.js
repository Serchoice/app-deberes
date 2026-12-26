// «Test online»: un banco de preguntas tipo test que se pide UNA vez a la IA (o se saca sin IA)
// y con el que el alumno entrena después todas las veces que quiera, sin gastar nada más.
// Para que la respuesta sea corta se pide un formato compacto: la primera opción es
// siempre la correcta y la app las mezcla.
const { barajar } = require('../renderer/entrenar');

const MIN = 10; const MAX = 60;
const numBanco = (n) => Math.max(MIN, Math.min(MAX, Math.round(Number(n)) || 40));

const REGLAS = [
  'CÓMO HACER EL BANCO DE PREGUNTAS TIPO TEST (el alumno estudiará solo con él, sin nadie que le explique):',
  '1. Antes de escribir, haz un inventario de todos los apartados, conceptos, definiciones, clasificaciones, datos y ejemplos del material. Reparte las preguntas para cubrirlos TODOS, con más peso en lo que el material destaca.',
  '2. Cada pregunta trata una sola idea, se entiende sin tener los apuntes delante (nada de «según el texto» ni «en la página 3») y tiene UNA única respuesta correcta, sin dudas.',
  '3. "opciones": 4 opciones (o 3 si no hay más que sean creíbles). LA PRIMERA ES SIEMPRE LA CORRECTA: la app las mezcla después. Las falsas tienen que ser creíbles y parecidas en longitud y estilo a la correcta: errores típicos de los alumnos, no disparates.',
  '4. Como mucho una de cada cinco preguntas puede ser de verdadero o falso: el enunciado es la afirmación y "opciones" es ["Verdadero","Falso"] si es verdadera o ["Falso","Verdadero"] si es falsa.',
  '5. No uses «todas las anteriores», «ninguna de las anteriores», «A y B» ni letras delante de las opciones, porque el orden cambia.',
  '6. Varía lo que se pregunta: definiciones, reconocer ejemplos, comparar, ordenar pasos, aplicar a un caso y resolver (si es Matemáticas, comprueba cada cálculo). No repitas la misma pregunta con otras palabras.',
  '7. "explicacion": una o dos frases que enseñen POR QUÉ es esa la respuesta, como a un alumno que ha fallado. "pista": una ayuda corta que no regale la respuesta.',
  '8. "apartado": el apartado del material al que pertenece, con el mismo nombre en todas sus preguntas.',
];

const EJEMPLO = {
  titulo: 'Título del tema', materia: 'Asignatura', lo_mas_importante: ['Frase con lo esencial'],
  preguntas: [{ enunciado: '¿…?', opciones: ['la correcta', 'falsa', 'falsa', 'falsa'], explicacion: '…', pista: '…', apartado: '…' }],
};

const clave = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9ñ+\-*/=<>.,%]+/g, ' ').trim();
const sinLetra = (s) => String(s == null ? '' : s).trim();

// Formato compacto (o el normal de los exámenes) → preguntas de la app.
function aPreguntas(lista, azar = Math.random) {
  const vistas = new Set(); const out = [];
  for (const p of lista || []) {
    const enunciado = sinLetra(p && p.enunciado);
    const opciones = [...new Map(((p && p.opciones) || []).map(sinLetra).filter(Boolean).map((o) => [o, o])).values()];
    if (!enunciado || opciones.length < 2) continue;
    const correcta = p.respuesta_correcta != null && p.respuesta_correcta !== '' ? opciones.find((o) => clave(o) === clave(p.respuesta_correcta)) : opciones[0];
    if (!correcta) continue; // sin respuesta segura, fuera
    const vf = opciones.length === 2 && opciones.every((o) => /^(verdadero|falso)$/i.test(o));
    const k = `${clave(enunciado)}|${clave(correcta)}`;
    if (vistas.has(k)) continue;
    vistas.add(k);
    out.push({
      tipo: vf ? 'verdadero_falso' : 'opcion_multiple', enunciado,
      opciones: vf ? ['Verdadero', 'Falso'] : barajar(opciones, azar),
      respuesta_correcta: vf ? (/^v/i.test(correcta) ? 'Verdadero' : 'Falso') : correcta,
      respuestas_aceptadas: [], pista: sinLetra(p.pista), explicacion: sinLetra(p.explicacion), apartado: sinLetra(p.apartado), pares: [], palabras: [],
    });
  }
  return out;
}

function aDatos(d, azar) {
  const preguntas = aPreguntas(d && d.preguntas, azar);
  if (!preguntas.length) throw new Error('Las preguntas del test han llegado incompletas. Vuelve a intentarlo.');
  return { titulo: d.titulo || 'Test', materia: d.materia || '', nivel: d.nivel || '', introduccion: '', lo_mas_importante: d.lo_mas_importante || [],
    secciones: [], esquema: [], vocabulario: [], preguntas, consejo_final: '' };
}

module.exports = { REGLAS, EJEMPLO, numBanco, aPreguntas, aDatos, MIN, MAX };
