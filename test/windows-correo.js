// Solo en Windows (CI): comprueba que el puente con el programa de correo compila
// y que se detecta el programa de correo predeterminado.
const C = require('../src/correo');
(async () => {
  console.log('Programa de correo:', JSON.stringify(await C.detectarGestor()));
  const r = await C.enviarConPrograma({ para: ['a@b.es'], asunto: 'x', cuerpo: 'y', adjuntos: [{ ruta: __filename, nombre: 'a.js' }], probar: true });
  if (!r.probado) throw new Error('El puente MAPI no compiló');
  console.log('MAPI compila OK');
})().catch((e) => { console.error(e); process.exit(1); });
