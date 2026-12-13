// Guion de ejemplo (todas las clases de escena) para las pruebas de los vídeos.
module.exports = {
  titulo: '¿Cómo se alimentan las plantas?', materia: 'Ciencias de la Naturaleza',
  lo_mas_importante: ['Las plantas fabrican su alimento con la fotosíntesis.'],
  escenas: [
    { tipo: 'portada', titulo: '¿Cómo se alimentan las plantas?', emoji: '🌱', locucion: '¡Hola! Hoy vamos a aprender cómo se alimentan las plantas.', encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' },
    { tipo: 'lista', titulo: 'Fabrican su alimento', emoji: '🌿', locucion: '', encabezados: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '',
      elementos: [
        { texto: 'Son seres autótrofos', emoji: '🌱', lado: '', locucion: 'Las plantas son seres autótrofos: fabrican su propio alimento.' },
        { texto: 'No comen otros seres vivos', emoji: '🚫', lado: '', locucion: 'No necesitan comer a otros seres vivos.' },
        { texto: 'Lo hacen con la fotosíntesis', emoji: '☀️', lado: '', locucion: 'Lo consiguen gracias a la fotosíntesis.' }] },
    { tipo: 'pasos', titulo: 'La fotosíntesis paso a paso', emoji: '🔄', locucion: 'Veamos el proceso paso a paso.', encabezados: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '',
      elementos: [
        { texto: 'La raíz absorbe agua y sales', emoji: '💧', lado: '', locucion: 'La raíz absorbe agua y sales minerales.' },
        { texto: 'La savia bruta sube por el tallo', emoji: '⬆️', lado: '', locucion: 'La savia bruta sube por el tallo.' },
        { texto: 'Las hojas usan luz y dióxido de carbono', emoji: '🍃', lado: '', locucion: 'En las hojas, con la luz del sol y el dióxido de carbono, se fabrica el alimento.' },
        { texto: 'Sale oxígeno al aire', emoji: '🫧', lado: '', locucion: 'Y se expulsa oxígeno.' }] },
    { tipo: 'comparar', titulo: 'Savia bruta y elaborada', emoji: '⚖️', locucion: '', encabezados: ['Savia bruta', 'Savia elaborada'], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '',
      elementos: [
        { texto: 'Agua y sales minerales', emoji: '💧', lado: 'izquierda', locucion: 'La savia bruta es agua con sales minerales.' },
        { texto: 'Sube desde la raíz', emoji: '⬆️', lado: 'izquierda', locucion: 'Sube desde la raíz.' },
        { texto: 'Es el alimento de la planta', emoji: '🍯', lado: 'derecha', locucion: 'La savia elaborada es el alimento.' },
        { texto: 'Se reparte por toda la planta', emoji: '🔀', lado: 'derecha', locucion: 'Y se reparte por toda la planta.' }] },
    { tipo: 'vocabulario', titulo: 'Palabras importantes', emoji: '📖', locucion: '', encabezados: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '',
      elementos: [
        { texto: 'Estomas: agujeritos de las hojas', emoji: '', lado: '', locucion: 'Estomas: los agujeritos de las hojas.' },
        { texto: 'Clorofila: sustancia verde que capta la luz', emoji: '', lado: '', locucion: 'Clorofila: la sustancia verde que capta la luz.' },
        { texto: 'Autótrofo: que fabrica su alimento', emoji: '', lado: '', locucion: 'Autótrofo: que fabrica su alimento.' }] },
    { tipo: 'recuerda', titulo: 'Recuerda', emoji: '⭐', locucion: '', encabezados: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '',
      elementos: [{ texto: 'Agua + sales + CO₂ + luz → alimento + oxígeno', emoji: '', lado: '', locucion: 'Agua, sales, dióxido de carbono y luz se convierten en alimento y oxígeno.' }] },
    { tipo: 'pregunta', titulo: 'Pregunta rápida', emoji: '🧠', locucion: '¿Qué gas expulsan las plantas? ¡Piénsalo!', encabezados: [], elementos: [], pregunta: '¿Qué gas expulsan las plantas al hacer la fotosíntesis?', opciones: ['Dióxido de carbono', 'Oxígeno', 'Nitrógeno'], respuesta: 'Oxígeno', locucion_respuesta: '¡Muy bien! Es el oxígeno.' },
    { tipo: 'final', titulo: '¡Lo has conseguido!', emoji: '🎉', locucion: '¡Genial! Hasta el próximo vídeo.', encabezados: [], elementos: [], pregunta: '', opciones: [], respuesta: '', locucion_respuesta: '' },
  ],
};
