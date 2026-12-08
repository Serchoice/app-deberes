module.exports = {
  tipo: 'examen', materia: 'Matemáticas',
  datos: {
    titulo: 'Las fracciones', materia: 'Matemáticas', nivel: '5º de Primaria',
    introduccion: 'Una fracción representa partes iguales de un todo.',
    secciones: [{ titulo: 'Partes de una fracción', texto: 'El numerador indica las partes que tomamos.\nEl denominador, las partes en que se divide.', puntos_clave: ['Numerador arriba', 'Denominador abajo'] }],
    esquema: [{ idea: 'Fracciones', subideas: ['Propias', 'Impropias'] }],
    vocabulario: [{ termino: 'Numerador', definicion: 'Número de arriba' }],
    preguntas: [
      { tipo: 'opcion_multiple', enunciado: '¿Cuál es el numerador de 3/4?', opciones: ['3', '4', '7'], respuesta_correcta: '3', respuestas_aceptadas: [], pista: 'Está arriba', explicacion: 'El numerador es el número de arriba.' },
      { tipo: 'verdadero_falso', enunciado: '1/2 es mayor que 1/4', opciones: ['Verdadero', 'Falso'], respuesta_correcta: 'Verdadero', respuestas_aceptadas: [], pista: '', explicacion: 'Medio es más que un cuarto.' },
      { tipo: 'respuesta_corta', enunciado: '¿Cuánto es 1/2 + 1/2?', opciones: [], respuesta_correcta: '1', respuestas_aceptadas: ['uno'], pista: '', explicacion: 'Dos mitades hacen un entero.' },
      { tipo: 'pronunciacion', enunciado: 'One half', opciones: [], respuesta_correcta: 'One half', respuestas_aceptadas: [], pista: 'Un medio', explicacion: '' },
    ],
    consejo_final: '¡Practica con pizza!',
  },
};
