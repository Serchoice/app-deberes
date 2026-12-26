// Servidor que imita la API de Anthropic (streaming) para las pruebas.
const http = require('http');
module.exports = function arrancar(onBody) {
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (req.method === 'GET' && /\/v1\/models\//.test(req.url)) {
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ type: 'model', id: 'claude-opus-5-5', display_name: 'Claude Opus 5.5', created_at: '2026-05-01T00:00:00Z' }));
        return;
      }
      const b = JSON.parse(body);
      onBody && onBody(b);
      const ultimo = b.messages[0].content.slice(-1)[0].text;
      const n = Number((ultimo.match(/EXACTAMENTE (\d+)/) || [])[1] || 3);
      const datos = {
        titulo: 'Examen simulado', materia: 'Matemáticas', nivel: '5º', introduccion: '', lo_mas_importante: ['Idea clave simulada'], secciones: [], esquema: [], vocabulario: [], consejo_final: '',
        preguntas: Array.from({ length: n }, (_, i) => ({ tipo: 'opcion_multiple', enunciado: `Pregunta ${i + 1}`, opciones: ['a', 'b'], respuesta_correcta: 'a', respuestas_aceptadas: [], pista: '', explicacion: 'Porque sí' })),
      };
      const props = JSON.stringify((b.output_config && b.output_config.format && b.output_config.format.schema) || {});
      let salida = datos;
      if (props.includes('"escenas"')) {
        salida = require('./guion-ejemplo');
      } else if (props.includes('"apartado"')) {
        salida = { titulo: 'Test simulado', materia: 'Ciencias', lo_mas_importante: ['Idea clave'], preguntas: Array.from({ length: n }, (_, i) => ({ enunciado: `¿Pregunta de test ${i + 1}?`, opciones: [`buena ${i + 1}`, 'mala A', 'mala B', 'mala C'], explicacion: `Explicación ${i + 1}`, pista: 'Piensa', apartado: 'Tema' })) };
      } else if (props.includes('"cambios"')) {
        salida = { cambios: [{ accion: 'insertar_despues', buscar: 'Los seres vivos nacen, crecen, se reproducen y mueren.', texto: '\n\n*Ejemplo:* una planta de judías nace de una semilla.' }], contenido_completo: '', lo_mas_importante: [], explicacion: 'He añadido un ejemplo.' };
      } else if (/enseñar a PENSAR los problemas/.test(JSON.stringify(b.system))) {
        salida = { titulo: 'Repartir en cajas', materia: 'Matemáticas', nivel: '5º', lo_mas_importante: ['Primero los datos, luego el plan'], contenido_markdown: '## 1. Entender el problema\n\nHay 96 huevos y cajas de 12.\n\n## 3. Hacer las cuentas\n\n```\n96 | 12\n 0 | 8\n```', vocabulario: [], consejo_final: '',
          preguntas: Array.from({ length: 5 }, (_, i) => ({ tipo: 'respuesta_corta', enunciado: `Reparte ${(i + 2) * 6} entre 6`, opciones: [], respuesta_correcta: String(i + 2), respuestas_aceptadas: [], pista: 'Piensa en grupos', explicacion: 'Se divide', pares: [], palabras: [] })) };
      } else if (props.includes('contenido_markdown')) {
        salida = { titulo: 'Los seres vivos', materia: 'Ciencias', nivel: '5º', lo_mas_importante: ['Los seres vivos realizan las funciones vitales'],
          contenido_markdown: '## 1. Las funciones vitales\n\nLos seres vivos nacen, crecen, se reproducen y mueren.\n\n- **Nutrición**: obtener energía.\n- **Relación**: responder a estímulos.\n\n> **Recuerda:** la **célula** es la unidad más pequeña de vida.\n\n## 2. Clasificación\n\n| Reino | Ejemplo |\n|---|---|\n| Animales | perro |\n| Plantas | pino |\n',
          vocabulario: [{ termino: 'célula', definicion: 'unidad de vida' }], preguntas: [], consejo_final: 'Repasa la tabla.' };
      }
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 20000, output_tokens: 1 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(salida) } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3000 } });
      ev('message_stop', {});
      res.end();
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
};
