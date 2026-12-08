// Servidor que imita la API de Anthropic (streaming) para las pruebas.
const http = require('http');
module.exports = function arrancar(onBody) {
  const srv = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const b = JSON.parse(body);
      onBody && onBody(b);
      const ultimo = b.messages[0].content.slice(-1)[0].text;
      const n = Number((ultimo.match(/EXACTAMENTE (\d+)/) || [])[1] || 3);
      const datos = {
        titulo: 'Examen simulado', materia: 'Matemáticas', nivel: '5º', introduccion: '', lo_mas_importante: ['Idea clave simulada'], secciones: [], esquema: [], vocabulario: [], consejo_final: '',
        preguntas: Array.from({ length: n }, (_, i) => ({ tipo: 'opcion_multiple', enunciado: `Pregunta ${i + 1}`, opciones: ['a', 'b'], respuesta_correcta: 'a', respuestas_aceptadas: [], pista: '', explicacion: 'Porque sí' })),
      };
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      ev('message_start', { message: { id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, usage: { input_tokens: 20000, output_tokens: 1 } } });
      ev('content_block_start', { index: 0, content_block: { type: 'text', text: '' } });
      ev('content_block_delta', { index: 0, delta: { type: 'text_delta', text: JSON.stringify(datos) } });
      ev('content_block_stop', { index: 0 });
      ev('message_delta', { delta: { stop_reason: 'end_turn' }, usage: { output_tokens: 3000 } });
      ev('message_stop', {});
      res.end();
    });
  });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r(srv)));
};
