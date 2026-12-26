/* global Mates, Sonidos, S, Q, $, esc, api, modal, cerrarModal, mostrar, msgError, empezarQuiz, abrirPro, trasGenerar, prefsExamen, cargarMateriales, verMaterial, pintarSaldo */
// Pantalla «Matemáticas»: explicar operaciones, resolver problemas y practicar.

// ---------- Reproductor de pasos ----------
// guiado = el alumno contesta cada paso antes de verlo.
function pasoAPaso(caja, x, guiado) {
  let i = 0; let fallos = 0;
  const pintar = () => {
    const vistos = x.pasos.slice(0, i); const sig = x.pasos[i]; const pregunta = guiado && sig && sig.q;
    const cuenta = [...vistos].reverse().find((p) => p.r); const fin = i >= x.pasos.length;
    caja.innerHTML = `${x.enunciado ? `<div class="mates-enunciado">${esc(x.enunciado)}</div>` : `<h2>${esc(x.titulo)}</h2>`}
      <div class="mates-paso-a-paso">
        <ol class="mates-pasos">${vistos.map((p, k) => `<li class="${k === i - 1 ? 'actual' : ''}">${esc(p.t)}${p.cuenta ? ` <button class="btn sec peq" data-cuenta="${esc(p.cuenta)}">👣 Ver esta cuenta</button>` : ''}</li>`).join('')}</ol>
        ${cuenta ? `<pre class="mates-cuenta" aria-label="Cómo va la cuenta">${esc(cuenta.r.join('\n'))}</pre>` : ''}
      </div>
      ${pregunta ? `<div class="mates-pregunta"><b>${esc(sig.q.p)}</b>${sig.q.ops ? `<div class="fila">${sig.q.ops.map((o) => `<button class="btn sec" data-op="${esc(o)}">${esc(o)}</button>`).join('')}</div>`
    : '<div class="fila"><input class="resp" id="mpResp" autocomplete="off" aria-label="Tu respuesta"><button class="btn" id="mpOk">Comprobar</button></div>'}<p class="error" id="mpErr" role="status"></p></div>` : ''}
      ${fin ? `<div class="mates-resultado">✅ Resultado: <b>${esc(x.resultado)}</b></div>` : ''}
      <div class="fila mates-mandos">
        <button class="btn sec" id="mpAtras" ${i <= 1 ? 'disabled' : ''}>⬅ Atrás</button>
        ${fin ? '' : pregunta ? '<button class="btn sec" id="mpVer">No lo sé, enséñamelo</button>' : `<button class="btn" id="mpSig">Siguiente paso ➜</button>`}
        ${fin || guiado ? '' : '<button class="btn sec" id="mpTodo">Ver todos los pasos</button>'}
        <button class="btn sec" id="mpVoz" title="Leer el último paso en voz alta">🔊 Leer</button><span class="sep"></span><small>${Math.min(i, x.pasos.length)} de ${x.pasos.length}</small>
      </div>`;
    const sigue = () => { i += 1; fallos = 0; pintar(); };
    const q = (sel) => caja.querySelector(sel);
    const comprobar = (r) => {
      if (sig.q.ops ? r === sig.q.ok : Mates.igual(r, sig.q.ok)) { Sonidos.acierto(); sigue(); return; }
      Sonidos.fallo(); fallos += 1;
      if (fallos >= 2) { sigue(); return; }
      q('#mpErr').textContent = 'Casi. Piénsalo otra vez: tienes otro intento.'; if (q('#mpResp')) q('#mpResp').select();
    };
    if (q('#mpSig')) q('#mpSig').onclick = sigue;
    if (q('#mpVer')) q('#mpVer').onclick = sigue;
    if (q('#mpTodo')) q('#mpTodo').onclick = () => { i = x.pasos.length; pintar(); };
    q('#mpAtras').onclick = () => { i -= 1; fallos = 0; pintar(); };
    if (q('#mpOk')) { q('#mpOk').onclick = () => { if (q('#mpResp').value.trim()) comprobar(q('#mpResp').value); }; q('#mpResp').onkeydown = (e) => { if (e.key === 'Enter') q('#mpOk').click(); }; }
    caja.querySelectorAll('[data-op]').forEach((b) => { b.onclick = () => comprobar(b.dataset.op); });
    caja.querySelectorAll('[data-cuenta]').forEach((b) => { b.onclick = () => verPasos(Mates.explicar(b.dataset.cuenta)); });
    q('#mpVoz').onclick = () => {
      speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance((fin ? `El resultado es ${x.resultado}` : vistos.length ? vistos[vistos.length - 1].t : x.titulo).replace(/×/g, ' por ').replace(/(\d)\s*:\s*(?=\d)/g, '$1 entre ').replace(/−/g, ' menos ').replace(/(\d)\/(\d)/g, '$1 partido por $2'));
      u.lang = 'es-ES'; u.rate = 0.95; speechSynthesis.speak(u);
    };
    const foco = q('#mpResp') || q('#mpSig'); if (foco) foco.focus({ preventScroll: true });
    const ult = q('.mates-pasos .actual'); if (ult) ult.scrollIntoView({ block: 'nearest' });
  };
  i = 1; pintar();
}
// La explicación en una ventana (desde un ejercicio o desde un problema).
function verPasos(x) {
  const c = modal('<div id="vpCaja"></div><div class="acciones"><button class="btn" id="mNo">Cerrar</button></div>');
  c.querySelector('#mNo').onclick = () => { speechSynthesis.cancel(); cerrarModal(); };
  pasoAPaso(c.querySelector('#vpCaja'), x, false);
}
const explicacionDe = (p) => (p.mates.problema ? Mates.explicarProblema(p.mates.problema) : Mates.explicar(p.mates.expr));

// ---------- Pantalla ----------
const NIVELES = { 1: 'Fácil', 2: 'Normal', 3: 'Difícil' };
async function abrirMates() {
  mostrar('mates'); $('mtError').textContent = ''; $('mtProbError').textContent = '';
  await pintarTemas();
}
async function pintarTemas() {
  const prog = await api.mates.progreso(S.perfil.id); S.mates = prog;
  const edad = S.perfil.edad || 10; const nivel = Number($('mtNivel').value) || 1;
  $('mtTemas').innerHTML = Mates.TEMAS.map((t) => {
    const r = (prog[t.id] || {})[nivel]; const pct = r && r.total ? Math.round((r.bien / r.total) * 100) : null;
    return `<button class="mates-tema${t.edad > edad ? ' avanzado' : ''}" data-tema="${t.id}"><span aria-hidden="true">${t.emoji}</span><b>${esc(t.nombre)}</b>
      <small>${pct === null ? (t.edad > edad ? 'Más adelante' : 'Sin empezar') : `${pct}% bien de ${r.total}`}${pct >= 80 && r.total >= 10 ? (nivel < 3 ? ' · ¡sube de nivel!' : ' · 🏆') : ''}</small></button>`;
  }).join('');
  $('mtTemas').querySelectorAll('button').forEach((b) => { b.onclick = () => abrirTema(b.dataset.tema); });
}
function abrirTema(id) {
  const t = Mates.TEMAS.find((x) => x.id === id); const nivel = Number($('mtNivel').value) || 1;
  const c = modal(`<h2>${t.emoji} ${esc(t.nombre)} · ${NIVELES[nivel]}</h2>
    <div class="fila"><label style="flex:1">Cuántos ejercicios<select id="tCuantos"><option>5</option><option selected>10</option><option>20</option></select></label></div>
    <div class="mates-acciones"><button class="btn verde" id="tOnline">🎯 Practicar en el ordenador</button>
      <button class="btn sec" id="tComo">👣 Enséñame cómo se hace</button><button class="btn sec" id="tJuntos">✍️ Hacer uno juntos</button><button class="btn sec" id="tFicha">🖨 Ficha para imprimir</button></div>
    <p class="nota">Todo esto es gratis y no necesita Internet. La ficha se guarda en «Mis materiales», con sus soluciones.</p><p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button></div>`);
  const n = () => Number(c.querySelector('#tCuantos').value);
  const uno = (guiado) => { const p = Mates.ejercicio(id, nivel); cerrarModal(); mostrarExplicacion(explicacionDe(p), guiado); };
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#tComo').onclick = () => uno(false);
  c.querySelector('#tJuntos').onclick = () => uno(true);
  c.querySelector('#tOnline').onclick = () => { const k = n(); cerrarModal(); practicarMates(id, nivel, k); };
  c.querySelector('#tFicha').onclick = async () => {
    try {
      const mat = await api.mates.ficha({ perfilId: S.perfil.id, titulo: `${t.nombre} (${NIVELES[nivel].toLowerCase()})`, preguntas: Mates.tanda(id, nivel, n()).map((p) => (p.mates.expr ? { ...p, explicacion: '' } : p)) });
      cerrarModal(); await cargarMateriales(); mostrar('principal'); verMaterial(mat);
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}
function practicarMates(tema, nivel, cuantos) {
  empezarQuiz(Mates.tanda(tema, nivel, cuantos), false, null, { tema, nivel, cuantos });
}
function mostrarExplicacion(x, guiado) {
  $('mtExplica').hidden = false; pasoAPaso($('mtExplica'), x, guiado); $('mtExplica').scrollIntoView({ block: 'start', behavior: 'smooth' });
}
function explicarOperacion(guiado) {
  $('mtError').textContent = '';
  const txt = $('mtOperacion').value.trim(); if (!txt) { $('mtError').textContent = 'Escribe una operación, por ejemplo 845 : 7.'; $('mtOperacion').focus(); return; }
  try {
    const x = Mates.explicar(txt, { decimales: $('mtDecimales').checked });
    if (!x) { $('mtExplica').hidden = true; $('mtError').textContent = 'No entiendo esa operación. Prueba a escribirla como en los ejemplos. Si es un problema con palabras, ponlo más abajo, en «Explícame este problema».'; return; }
    mostrarExplicacion(x, guiado);
  } catch (e) { $('mtExplica').hidden = true; $('mtError').textContent = msgError(e); }
}

// Problema propio: lo explica Claude (con la API o copiando y pegando con Claude Pro).
async function explicarMiProblema(motor) {
  $('mtProbError').textContent = '';
  const enunciado = $('mtProblema').value.trim(); const marcados = $('mtApuntes').checked ? S.fuentes.filter((f) => !f.apagada) : [];
  if (enunciado.length < 8 && !marcados.length) { $('mtProbError').textContent = 'Escribe el enunciado del problema, o marca la casilla para usar una foto que ya tengas en tus apuntes.'; return; }
  const pedido = { perfilId: S.perfil.id, tipo: 'mates',
    fuentes: [...(enunciado ? [{ tipo: 'texto', nombre: `Problema: ${enunciado.slice(0, 40)}`, texto: enunciado }] : []), ...marcados.map(({ miniatura, apagada, ...f }) => f)],
    opciones: { motor, materia: 'Matemáticas', indicaciones: '' } };
  const listo = async (mat) => { mostrar('principal'); await trasGenerar(mat, 'mates'); };
  if (motor === 'pro') { await abrirPro(pedido, listo); $('mtProbError').textContent = $('genError').textContent; return; }
  $('cargandoTexto').textContent = 'Pensando cómo explicarte el problema…'; $('cargando').hidden = false;
  try { await listo(await api.generar(pedido)); } catch (e) { $('mtProbError').textContent = msgError(e); S.acceso = await api.acceso.estado(); pintarSaldo(); } finally { $('cargando').hidden = true; }
}

$('btnMates').onclick = abrirMates;
$('btnSalirMates').onclick = async () => { speechSynthesis.cancel(); mostrar('principal'); };
$('mtNivel').onchange = pintarTemas;
$('mtVer').onclick = () => explicarOperacion(false);
$('mtJuntos').onclick = () => explicarOperacion(true);
$('mtOperacion').onkeydown = (e) => { if (e.key === 'Enter') explicarOperacion(false); };
document.querySelectorAll('#mtEjemplos button').forEach((b) => { b.onclick = () => { $('mtOperacion').value = b.textContent; explicarOperacion(false); }; });
$('mtGuiado').onclick = () => mostrarExplicacion(Mates.explicarProblema(Mates.problema(Number($('mtNivel').value) || 1)), true);
$('mtIA').onclick = () => explicarMiProblema('ia');
$('mtPro').onclick = () => explicarMiProblema('pro');
