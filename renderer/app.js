/* global Render, Sonidos, Entrenar, Mates, abrirMates, practicarMates, verPasos, explicacionDe */
// Interfaz principal de EstudIA · Sello Sergio Moral.
const $ = (id) => document.getElementById(id);
const esc = Render.esc;

const S = {
  acceso: null, perfil: null, fuentes: [], materiales: [], material: null,
  descanso: { restante: 0, enDescanso: false, timer: null },
};

const msgError = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, '');

const dolares = (n) => `${(Number(n) || 0).toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`;
const costeTxt = (n) => (n > 0 && n < 0.01 ? 'menos de 0,01 $' : dolares(n));

// Saldo estimado de la cuenta de la API (lo anotan los padres en Ajustes).
function pintarSaldo() {
  const sa = S.acceso && S.acceso.saldo;
  const tag = $('saldoTag');
  const configurado = sa && sa.recargado > 0;
  tag.hidden = !configurado;
  $('avisoSaldo').hidden = true;
  if (!configurado) return;
  const bajo = sa.restante <= sa.aviso;
  tag.textContent = `💰 Saldo aprox.: ${dolares(Math.max(0, sa.restante))}`;
  tag.classList.toggle('bajo', bajo);
  tag.title = `Estimación: ${dolares(sa.recargado)} anotados − ${dolares(sa.gastado)} gastados. Puede no coincidir al céntimo con la web de Anthropic.`;
  if (bajo) {
    $('avisoSaldo').hidden = false;
    $('avisoSaldo').textContent = sa.restante <= 0
      ? '⚠️ Según la estimación, el saldo de la IA se ha acabado. Pide a tus padres que lo recarguen.'
      : `⚠️ Queda poco saldo para la IA (unos ${dolares(sa.restante)}). Avisa a tus padres.`;
  }
}

function mostrar(id) {
  document.querySelectorAll('.pantalla').forEach((p) => { p.hidden = p.id !== id; });
}
function tema(t) { document.body.className = t === 'infantil' ? 'infantil' : 'juvenil'; }

// ======================= ACCESO =======================
async function iniciar() {
  S.acceso = await api.acceso.estado();
  tema('juvenil');
  mostrar('acceso');
  $('accesoNuevo').hidden = S.acceso.hayClave;
  $('accesoEntrar').hidden = !S.acceso.hayClave;
  $('accesoError').textContent = '';
  (S.acceso.hayClave ? $('claveEntrar') : $('claveNueva1')).focus();
}

$('btnCrearClave').onclick = async () => {
  const a = $('claveNueva1').value; const b = $('claveNueva2').value;
  if (a !== b) { $('accesoError').textContent = 'Las dos claves no coinciden.'; return; }
  try { await api.acceso.crearClave(a); S.padresHasta = Date.now() + 9 * 60 * 1000; await tras_entrar(); } catch (e) { $('accesoError').textContent = msgError(e); }
};
$('btnEntrar').onclick = async () => {
  try { await api.acceso.entrar($('claveEntrar').value); $('claveEntrar').value = ''; await tras_entrar(); } catch (e) { $('accesoError').textContent = msgError(e); }
};
$('claveEntrar').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('btnEntrar').click(); });
$('btnMuestra').onclick = async () => { await api.acceso.muestra(); await tras_entrar(); };

async function tras_entrar() {
  S.acceso = await api.acceso.estado();
  if (S.acceso.desbloqueado && !S.acceso.hayApiKey) await abrirAjustes(true);
  await pantallaPerfiles();
}

document.querySelectorAll('[data-salir]').forEach((b) => { b.onclick = async () => { pararDescanso(); await api.acceso.salir(); S.perfil = null; iniciar(); }; });
document.querySelectorAll('[data-ajustes]').forEach((b) => { b.onclick = () => abrirAjustes(false); });

// ======================= MODAL =======================
function modal(html) { $('modalCaja').innerHTML = html; $('modal').hidden = false; return $('modalCaja'); }
function cerrarModal() { $('modal').hidden = true; $('modalCaja').innerHTML = ''; }
// Al salir de una ventana de padres se cierra la zona de padres.
function cerrarZonaPadres() { cerrarModal(); S.padresHasta = 0; api.acceso.cerrarPadres(); }

// Zona de padres: SIEMPRE se pide la clave (aunque el programa ya esté abierto),
// para que el alumno no pueda cambiar ajustes, descansos, alumnos ni el correo.
async function pedirClavePadres() {
  if (S.padresHasta && Date.now() < S.padresHasta) return true;
  return new Promise((resolve) => {
    const c = modal(`<h2>Zona de padres</h2><p>Escribe la clave del programa.</p>
      <input type="password" id="mClave"><p class="error" id="mErr"></p>
      <div class="acciones"><button class="btn sec" id="mNo">Cancelar</button><button class="btn" id="mSi">Entrar</button></div>`);
    c.querySelector('#mClave').focus();
    c.querySelector('#mClave').onkeydown = (e) => { if (e.key === 'Enter') c.querySelector('#mSi').click(); };
    c.querySelector('#mNo').onclick = () => { cerrarModal(); resolve(false); };
    c.querySelector('#mSi').onclick = async () => {
      try {
        await api.acceso.padres(c.querySelector('#mClave').value);
        S.padresHasta = Date.now() + 9 * 60 * 1000;
        S.acceso = await api.acceso.estado(); actualizarModo(); cerrarModal(); resolve(true);
      } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
    };
  });
}

async function abrirAjustes(primeraVez) {
  if (!(await pedirClavePadres())) return;
  const aj = await api.ajustes.get();
  S.acceso = await api.acceso.estado();
  const sa = S.acceso.saldo;
  const c = modal(`<h2>⚙ Ajustes (zona de padres)</h2>
    ${primeraVez ? '<p><b>Último paso:</b> para el modo <b>Con IA</b> la app usa Claude y necesita tu clave de la API. Si no tienes, déjalo vacío: el modo <b>Sin IA (gratis)</b> funciona sin clave.</p>' : ''}
    <label>Clave de la API de Claude ${aj.apiKey ? `<small>(guardada: ${esc(aj.apiKey)})</small>` : ''}
      <input type="password" id="mApi" placeholder="sk-ant-..."></label>
    <p class="nota">Se consigue en console.anthropic.com → API Keys. Se guarda solo en este ordenador.</p>
    <hr><h2>💰 Saldo de la IA</h2>
    <div class="caja-saldo">${sa.recargado > 0
    ? `Saldo restante aproximado: <span class="grande">${dolares(Math.max(0, sa.restante))}</span><br><small>Gastado hasta ahora: ${dolares(sa.gastado)}</small>`
    : 'Todavía no has anotado el saldo. Escribe abajo cuánto tienes en la cuenta.'}</div>
    <p class="nota">Es una <b>estimación</b>: la app calcula lo que cuesta cada resumen o examen con los precios públicos de Claude y lo resta. Anthropic no deja ver el saldo real con la clave de la API; para verlo exacto entra en console.anthropic.com → Billing, y si no coincide, corrígelo aquí.</p>
    <div class="fila"><label style="flex:1">Saldo que hay ahora ($)<input id="mSaldo" type="text" inputmode="decimal" placeholder="${sa.recargado > 0 ? 'Solo si quieres corregirlo' : 'Ej.: 5'}"></label>
      <label style="flex:1">He recargado ($)<input id="mRecarga" type="text" inputmode="decimal" placeholder="Ej.: 10"></label>
      <label style="flex:1">Avisar si quedan menos de ($)<input id="mAviso" type="text" inputmode="decimal" value="${String(sa.aviso).replace('.', ',')}"></label></div>
    <hr><h2>⏰ Descansos, ✉ correo y 🧠 calidad</h2>
    <div class="fila"><button class="btn sec" id="mDescansos">⏰ Configurar descansos</button><button class="btn sec" id="mCorreo">✉ Configurar correo</button><button class="btn sec" id="mCalidad">🧠 Calidad de la IA y consumo</button><button class="btn sec" id="mVoz">🎬 Voz de los vídeos</button></div>
    <hr><h2>Cambiar la clave del programa</h2>
    <input type="password" id="mAct" placeholder="Clave actual">
    <input type="password" id="mNue" placeholder="Clave nueva">
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button><button class="btn" id="mSi">Guardar</button></div>
    <p class="nota" style="text-align:center">EstudIA · Sello Sergio Moral</p>`);
  c.querySelector('#mNo').onclick = cerrarZonaPadres;
  c.querySelector('#mDescansos').onclick = () => abrirDescansos();
  c.querySelector('#mCorreo').onclick = () => abrirCorreo();
  c.querySelector('#mCalidad').onclick = () => abrirCalidad();
  c.querySelector('#mVoz').onclick = () => abrirVoz();
  c.querySelector('#mSi').onclick = async () => {
    try {
      const k = c.querySelector('#mApi').value.trim();
      if (k) await api.ajustes.setApiKey(k);
      const vSaldo = c.querySelector('#mSaldo').value.trim();
      const vRec = c.querySelector('#mRecarga').value.trim();
      const vAviso = c.querySelector('#mAviso').value.trim();
      if (vSaldo || vAviso !== String(sa.aviso).replace('.', ',')) await api.ajustes.fijarSaldo(vSaldo || null, vAviso);
      if (vRec) await api.ajustes.sumarRecarga(vRec);
      const act = c.querySelector('#mAct').value; const nue = c.querySelector('#mNue').value;
      if (act || nue) await api.ajustes.cambiarClave(act, nue);
      S.acceso = await api.acceso.estado();
      pintarSaldo();
      cerrarZonaPadres();
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}

// ======================= PERFILES =======================
const AVATARES = ['🦊', '🐼', '🦁', '🐸', '🐯', '🐨', '🦄', '🐙', '🚀', '⚽', '🎸', '🌟'];

async function pantallaPerfiles() {
  tema('juvenil');
  pararDescanso();
  const lista = await api.perfiles.list();
  const cont = $('listaPerfiles');
  cont.innerHTML = lista.map((p, i) => `<div class="perfil" data-id="${p.id}">
      <div class="avatar">${AVATARES[i % AVATARES.length]}</div><b>${esc(p.nombre)}</b>
      <small>${p.edad} años · ${esc(p.curso)}</small><br>
      <button class="btn sec editar" data-editar="${p.id}">Editar</button></div>`).join('')
    + '<div class="perfil nuevo" id="nuevoPerfil"><div class="avatar">➕</div><b>Nuevo alumno</b><small>Necesita la clave</small></div>';
  cont.querySelectorAll('.perfil[data-id]').forEach((el) => {
    el.onclick = (ev) => {
      if (ev.target.dataset.editar) return editarPerfil(lista.find((p) => p.id === ev.target.dataset.editar));
      entrarPerfil(lista.find((p) => p.id === el.dataset.id));
    };
  });
  $('nuevoPerfil').onclick = () => editarPerfil(null);
  mostrar('perfiles');
}

async function editarPerfil(p) {
  if (!(await pedirClavePadres())) return;
  const pr = p || { nombre: '', edad: 10, premios: [{ minimo: 9, premio: '' }], descanso: { activo: true, estudioMin: 25, descansoMin: 5 } };
  const c = modal(`<h2>${p ? 'Editar' : 'Nuevo'} alumno</h2>
    <label>Nombre<input id="pNom" value="${esc(pr.nombre)}"></label>
    <div class="fila"><label style="flex:1">Edad<input id="pEdad" type="number" min="5" max="99" value="${pr.edad}"></label>
      <label style="flex:2">Curso<input id="pCurso" value="${esc(pr.curso || '')}" placeholder="Se calcula con la edad"></label>
      <label style="flex:1">Aspecto<select id="pTema"><option value="">Según edad</option>
        <option value="infantil" ${pr.tema === 'infantil' ? 'selected' : ''}>Infantil</option>
        <option value="juvenil" ${pr.tema === 'juvenil' ? 'selected' : ''}>Juvenil</option></select></label></div>
    <h2>🎁 Premios</h2><p class="nota">Si al terminar un examen saca al menos esa nota (sobre 10), la app le dirá el premio.</p>
    <div id="pPremios"></div><button class="btn sec" id="pMasPremio">+ Añadir premio</button>
    <h2 style="margin-top:14px">⏰ Descansos</h2>
    <label><input type="checkbox" id="pDesc" ${pr.descanso.activo ? 'checked' : ''}> Activar descansos</label>
    <div class="fila"><label style="flex:1">Estudiar (minutos)<input type="number" id="pEst" min="5" max="120" value="${pr.descanso.estudioMin}"></label>
      <label style="flex:1">Descansar (minutos)<input type="number" id="pDes" min="1" max="60" value="${pr.descanso.descansoMin}"></label></div>
    <p class="error" id="mErr"></p>
    <div class="acciones">${p ? '<button class="btn sec rojo" id="pBorrar">Borrar alumno</button>' : ''}<span class="sep"></span>
      <button class="btn sec" id="mNo">Cancelar</button><button class="btn" id="mSi">Guardar</button></div>`);
  const premios = c.querySelector('#pPremios');
  const filaPremio = (x) => {
    const d = document.createElement('div'); d.className = 'premios-fila';
    d.innerHTML = `<input class="min" type="number" min="0" max="10" step="0.5" value="${x.minimo}" title="Nota mínima"> <input class="txt" value="${esc(x.premio)}" placeholder="Ej.: elegir la cena del viernes"> <button class="x" title="Quitar">✖</button>`;
    d.querySelector('.x').onclick = () => d.remove();
    premios.appendChild(d);
  };
  (pr.premios.length ? pr.premios : [{ minimo: 9, premio: '' }]).forEach(filaPremio);
  c.querySelector('#pMasPremio').onclick = () => filaPremio({ minimo: 7, premio: '' });
  c.querySelector('#mNo').onclick = cerrarZonaPadres;
  if (p) c.querySelector('#pBorrar').onclick = async () => { await api.perfiles.borrar(p.id); cerrarZonaPadres(); pantallaPerfiles(); };
  c.querySelector('#mSi').onclick = async () => {
    const nombre = c.querySelector('#pNom').value.trim();
    if (!nombre) { c.querySelector('#mErr').textContent = 'Pon un nombre.'; return; }
    const edad = Number(c.querySelector('#pEdad').value);
    const datos = {
      ...pr, nombre, edad,
      curso: c.querySelector('#pCurso').value.trim() || (p && p.edad === edad ? p.curso : ''),
      tema: c.querySelector('#pTema').value,
      premios: [...premios.querySelectorAll('.premios-fila')].map((f) => ({ minimo: f.querySelector('.min').value, premio: f.querySelector('.txt').value })),
      descanso: { activo: c.querySelector('#pDesc').checked, estudioMin: c.querySelector('#pEst').value, descansoMin: c.querySelector('#pDes').value },
    };
    if (!c.querySelector('#pCurso').value.trim() && p && p.edad !== edad) datos.curso = '';
    try { await api.perfiles.guardar(datos); cerrarZonaPadres(); pantallaPerfiles(); } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}

// ---------- Descansos (zona de padres) ----------
async function abrirDescansos() {
  if (!(await pedirClavePadres())) return;
  const perfiles = await api.perfiles.list();
  const c = modal(`<h2>⏰ Descansos</h2>
    <p class="nota">Cada cuánto tiempo de estudio se para la app para descansar, y cuánto dura el descanso. Si quitas la casilla, ese alumno no tendrá descansos. Solo se puede cambiar con la clave de padres.</p>
    <table class="tabla-descansos"><tr><th>Alumno</th><th>Descansos</th><th>Estudiar (min)</th><th>Descansar (min)</th></tr>
    ${perfiles.map((p) => `<tr data-id="${p.id}"><td>${esc(p.avatar || '')} ${esc(p.nombre)}</td>
      <td><label><input type="checkbox" class="dAct" ${p.descanso.activo ? 'checked' : ''}> Activados</label></td>
      <td><input type="number" class="dEst" min="5" max="180" value="${p.descanso.estudioMin}"></td>
      <td><input type="number" class="dDes" min="1" max="60" value="${p.descanso.descansoMin}"></td></tr>`).join('')}</table>
    ${perfiles.length ? '' : '<p>Todavía no hay alumnos.</p>'}
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button><button class="btn" id="mSi">Guardar</button></div>`);
  const pintar = (tr) => { const on = tr.querySelector('.dAct').checked; tr.querySelectorAll('input[type=number]').forEach((i) => { i.disabled = !on; }); };
  c.querySelectorAll('tr[data-id]').forEach((tr) => { pintar(tr); tr.querySelector('.dAct').onchange = () => pintar(tr); });
  c.querySelector('#mNo').onclick = cerrarZonaPadres;
  c.querySelector('#mSi').onclick = async () => {
    try {
      for (const tr of c.querySelectorAll('tr[data-id]')) {
        const d = await api.descansos.guardar(tr.dataset.id, { activo: tr.querySelector('.dAct').checked, estudioMin: tr.querySelector('.dEst').value, descansoMin: tr.querySelector('.dDes').value });
        if (S.perfil && S.perfil.id === tr.dataset.id) { S.perfil.descanso = d; if (!$('principal').hidden) iniciarDescanso(); }
      }
      cerrarZonaPadres();
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}

// ---------- Correo (zona de padres) ----------
const AYUDA_MODO = {
  auto: 'La app elige: el programa de correo del ordenador si es compatible; si no, el envío directo.',
  programa: 'Se abre tu programa de correo (Outlook de Office, Thunderbird…) con el mensaje escrito y los archivos adjuntos; solo tienes que pulsar Enviar.',
  directo: 'La app envía el correo directamente con tu cuenta. Hace falta la contraseña del correo (en Gmail, una «contraseña de aplicación»).',
};
async function abrirCorreo() {
  if (!(await pedirClavePadres())) return;
  const cf = await api.correo.get();
  const g = cf.gestor || {};
  const c = modal(`<h2>✉ Correo</h2>
    <div class="caja-saldo">Programa de correo de este ordenador: <b>${esc(g.nombre || 'desconocido')}</b><br>
      <small>${g.mapi ? 'Es compatible: la app puede abrirlo con los archivos ya adjuntos.' : 'No deja adjuntar archivos desde otras apps. Usa el envío directo, o la app abrirá un mensaje nuevo y la carpeta con los archivos para que los arrastres.'}</small></div>
    <label>Cómo enviar<select id="cModo">
      <option value="auto">Automático</option><option value="programa">Programa de correo del ordenador</option><option value="directo">Envío directo desde la app</option></select></label>
    <p class="nota" id="cAyudaModo"></p>
    <h2>Remitente</h2>
    <div class="fila"><label style="flex:1">Nombre<input id="cNombre" value="${esc(cf.nombre || '')}" placeholder="Ej.: Familia Moral"></label>
      <label style="flex:1">Correo<input id="cEmail" type="email" value="${esc(cf.email || '')}" placeholder="tucorreo@gmail.com"></label></div>
    <div id="cDirecto">
      <label>Contraseña del correo ${cf.hayClave ? '<small>(guardada; escribe otra solo para cambiarla)</small>' : ''}<input id="cClave" type="password" autocomplete="new-password"></label>
      <p class="nota" id="cAyudaSrv"></p>
      <details><summary>Servidor (avanzado)</summary>
        <div class="fila"><label style="flex:2">Servidor SMTP<input id="cHost" value="${esc((cf.smtp && cf.smtp.host) || '')}" placeholder="Se rellena solo"></label>
          <label style="flex:1">Puerto<input id="cPort" type="number" value="${esc((cf.smtp && cf.smtp.port) || '')}" placeholder="465"></label>
          <label style="flex:2">Usuario<input id="cUsu" value="${esc((cf.smtp && cf.smtp.usuario) || '')}" placeholder="El mismo correo"></label></div>
      </details>
      ${cf.hayClave ? '<label><input type="checkbox" id="cBorrarClave"> Olvidar la contraseña guardada</label>' : ''}
    </div>
    <p class="nota">La contraseña se guarda cifrada en este ordenador y solo se cambia con la clave de padres.</p>
    ${cf.contactos.length ? `<h2>Destinatarios guardados</h2><div class="chips">${cf.contactos.map((x) => `<span class="chip">${esc(x)} <button class="x" data-quitar="${esc(x)}">✖</button></span>`).join('')}</div>` : ''}
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button><button class="btn" id="mSi">Guardar</button></div>`);
  let contactos = cf.contactos.slice();
  c.querySelectorAll('[data-quitar]').forEach((b) => { b.onclick = () => { contactos = contactos.filter((x) => x !== b.dataset.quitar); b.parentElement.remove(); }; });
  const modo = c.querySelector('#cModo'); modo.value = cf.modo || 'auto';
  const pintar = async () => {
    c.querySelector('#cAyudaModo').textContent = AYUDA_MODO[modo.value];
    c.querySelector('#cDirecto').hidden = modo.value === 'programa';
    const srv = await api.correo.servidor(c.querySelector('#cEmail').value.trim());
    c.querySelector('#cAyudaSrv').textContent = srv ? `${srv.nombre}: servidor ${srv.host}. ${srv.ayuda || ''}` : '';
    c.querySelector('#cHost').placeholder = srv ? srv.host : 'Se rellena solo';
    c.querySelector('#cPort').placeholder = srv ? srv.port : '465';
  };
  modo.onchange = pintar; c.querySelector('#cEmail').oninput = pintar; pintar();
  c.querySelector('#mNo').onclick = cerrarZonaPadres;
  c.querySelector('#mSi').onclick = async () => {
    try {
      const host = c.querySelector('#cHost').value.trim();
      await api.correo.guardar({
        modo: modo.value, nombre: c.querySelector('#cNombre').value, email: c.querySelector('#cEmail').value,
        clave: c.querySelector('#cClave').value, borrarClave: !!(c.querySelector('#cBorrarClave') || {}).checked, contactos,
        smtp: host ? { host, port: c.querySelector('#cPort').value || 465, usuario: c.querySelector('#cUsu').value } : null,
      });
      cerrarZonaPadres();
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}

// ---------- Descargar y enviar por correo ----------
async function abrirEnviar(modoInicial) {
  const cf = await api.correo.get();
  const mats = S.materiales || [];
  const c = modal(`<h2>📥 Descargar o ✉ enviar por correo</h2>
    <p class="nota">Marca los documentos (puedes elegir varios).</p>
    <ul class="lista-enviar">${mats.map((m) => `<li><label><input type="checkbox" value="${m.id}" ${S.material && S.material.id === m.id ? 'checked' : ''}>
      ${esc(Render.NOMBRES[m.tipo] || m.tipo)}: ${esc(m.datos.titulo || '')}</label></li>`).join('')}</ul>
    <div class="fila"><label>Formato <select id="eFmt"><option value="pdf">PDF</option><option value="docx">Word</option></select></label>
      <label><input type="checkbox" id="eColor" ${$('expColor').checked ? 'checked' : ''}> Color</label>
      <label><input type="checkbox" id="eSol" ${$('expSol').checked ? 'checked' : ''}> Con soluciones</label></div>
    <div id="eCorreo">
      <label>Para (puedes poner varios, separados por comas)<input id="ePara" list="eContactos" placeholder="profe@colegio.es, abuela@gmail.com"></label>
      <datalist id="eContactos">${cf.contactos.map((x) => `<option value="${esc(x)}">`).join('')}</datalist>
      ${cf.contactos.length ? `<div class="chips">${cf.contactos.slice(0, 8).map((x) => `<button class="chip" data-add="${esc(x)}">+ ${esc(x)}</button>`).join('')}</div>` : ''}
      <label>Asunto<input id="eAsunto"></label>
      <label>Mensaje<textarea id="eMsg" rows="3">Hola:

Te envío el material de estudio de ${esc(S.perfil.nombre)}.

Un saludo${cf.nombre ? ',\n' + esc(cf.nombre) : '.'}</textarea></label>
      <label>Enviar con<select id="eVia">
        <option value="gmail">Gmail (se abre en el navegador)</option>
        <option value="outlook">Outlook.com / Hotmail (se abre en el navegador)</option>
        <option value="yahoo">Yahoo Mail (se abre en el navegador)</option>
        <option value="programa">Programa de correo del ordenador${cf.gestor && cf.gestor.nombre && cf.gestor.nombre !== '?' ? ` (${esc(cf.gestor.nombre)})` : ''}</option>
        ${cf.hayClave ? `<option value="directo">Envío directo desde ${esc(cf.email)} (sin abrir nada)</option>` : ''}
      </select></label>
      <p class="nota" id="eViaNota"></p>
    </div>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button><button class="btn sec" id="eBajar">📥 Descargar</button><button class="btn" id="eEnviar">✉ Enviar</button></div>`);
  const elegidos = () => [...c.querySelectorAll('.lista-enviar input:checked')].map((i) => i.value);
  const asunto = () => { const ids = elegidos(); const m = mats.find((x) => x.id === ids[0]); return m ? `${ids.length > 1 ? 'Materiales de estudio' : Render.NOMBRES[m.tipo] || 'Material'}: ${m.datos.titulo}${ids.length > 1 ? ` y ${ids.length - 1} más` : ''}` : 'Material de estudio'; };
  const eAs = c.querySelector('#eAsunto'); eAs.value = asunto(); let tocado = false;
  eAs.oninput = () => { tocado = true; };
  c.querySelectorAll('.lista-enviar input').forEach((i) => { i.onchange = () => { if (!tocado) eAs.value = asunto(); }; });
  c.querySelectorAll('[data-add]').forEach((b) => { b.onclick = () => { const i = c.querySelector('#ePara'); const v = i.value.split(/[,;\s]+/).filter(Boolean); if (!v.includes(b.dataset.add)) v.push(b.dataset.add); i.value = v.join(', '); }; });
  if (modoInicial === 'bajar') c.querySelector('#eCorreo').hidden = true;
  const eVia = c.querySelector('#eVia');
  const viaDef = cf.ultimaVia || (cf.modo === 'directo' && cf.hayClave ? 'directo' : cf.modo === 'programa' ? 'programa' : cf.webSugerido || 'gmail');
  if ([...eVia.options].some((o) => o.value === viaDef)) eVia.value = viaDef;
  const NOTA_VIA = {
    gmail: 'Se abrirá Gmail en tu navegador con el mensaje ya escrito, y al lado la carpeta con los documentos: arrástralos a la ventana de Gmail para adjuntarlos y pulsa Enviar.',
    outlook: 'Se abrirá Outlook.com en tu navegador con el mensaje ya escrito, y al lado la carpeta con los documentos: arrástralos al mensaje y pulsa Enviar.',
    yahoo: 'Se abrirá Yahoo Mail en tu navegador con el mensaje ya escrito, y al lado la carpeta con los documentos: arrástralos al mensaje y pulsa Enviar.',
    programa: 'Se abre tu programa de correo con los documentos ya adjuntos.',
    directo: 'La app lo envía sola, con los documentos adjuntos.',
  };
  const notaVia = () => { c.querySelector('#eViaNota').textContent = NOTA_VIA[eVia.value]; };
  eVia.onchange = notaVia; notaVia();
  const pedido = () => ({ materialIds: elegidos(), formato: c.querySelector('#eFmt').value, color: c.querySelector('#eColor').checked, conSoluciones: c.querySelector('#eSol').checked });
  const err = (t) => { c.querySelector('#mErr').textContent = t; };
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#eBajar').onclick = async () => {
    if (!elegidos().length) return err('Marca al menos un documento.');
    try { const r = await conCarga('Preparando los documentos…', () => api.descargar(pedido())); if (r) { cerrarModal(); alertaSimple('📥 Descargado', `${r.length} documento${r.length > 1 ? 's' : ''} guardado${r.length > 1 ? 's' : ''}. Se ha abierto la carpeta.`); } } catch (e) { err(msgError(e)); }
  };
  c.querySelector('#eEnviar').onclick = async () => {
    if (c.querySelector('#eCorreo').hidden) { c.querySelector('#eCorreo').hidden = false; return; }
    if (!elegidos().length) return err('Marca al menos un documento.');
    if (!c.querySelector('#ePara').value.trim()) return err('Escribe a quién se envía.');
    try {
      const r = await conCarga('Preparando y enviando…', () => api.correo.enviar({ ...pedido(), via: eVia.value, para: c.querySelector('#ePara').value, asunto: eAs.value, mensaje: c.querySelector('#eMsg').value }));
      cerrarModal();
      if (r.modo === 'directo') alertaSimple('✉ Enviado', `Correo enviado con ${r.enviados} documento${r.enviados > 1 ? 's' : ''}.`);
      else if (r.modo === 'web') alertaSimple(`✉ ${r.servicio} abierto`, `Tienes el mensaje escrito en ${r.servicio}. Arrastra a la ventana del correo ${r.adjuntos.length > 1 ? `los ${r.adjuntos.length} documentos` : 'el documento'} de la carpeta que se ha abierto (${r.adjuntos.join(', ')}) y pulsa Enviar.`);
      else if (r.modo === 'manual') alertaSimple('✉ Casi listo', 'Se ha abierto un mensaje nuevo y la carpeta con los documentos: arrástralos al mensaje para adjuntarlos y pulsa Enviar.');
      else if (r.cancelado) alertaSimple('✉ Cancelado', 'No se ha enviado el correo.');
      else alertaSimple('✉ Listo', 'Tu programa de correo tiene el mensaje con los documentos adjuntos. Si no se ha enviado solo, pulsa Enviar allí.');
    } catch (e) { err(msgError(e)); }
  };
}

// ---------- «Mejorar este resumen» ----------
const ATAJOS_MEJORA = ['Añade más ejemplos', 'Explica más fácil los conceptos difíciles, sin quitarlos', 'Añade una tabla resumen al final',
  'Hazlo un poco más corto sin quitar conceptos', 'Revisa que no falte nada de los apuntes y añádelo'];
function abrirMejorar() {
  const m = S.material;
  const hist = (m.mejoras || []).slice().reverse();
  const c = modal(`<h2>✨ Mejorar este ${m.tipo === 'esquema' ? 'esquema' : 'resumen'}</h2>
    <p class="nota">Pide los cambios como en el chat. Solo se cambia lo que pidas (no se rehace todo) y puedes pedir cambios uno detrás de otro.</p>
    <div class="chips">${ATAJOS_MEJORA.map((a) => `<button class="chip" data-atajo="${esc(a)}">${esc(a)}</button>`).join('')}</div>
    <textarea id="mjTexto" rows="3" placeholder="Ej.: añade los ejemplos del libro sobre los vertebrados y explica qué es la fotosíntesis"></textarea>
    <label><input type="checkbox" id="mjApuntes"> Consultar también los apuntes originales (para añadir información que falte; gasta algo más)</label>
    ${hist.length ? `<h2>Cambios hechos</h2><ul class="historial">${hist.slice(0, 6).map((h) => `<li>${esc(h.instruccion)}${h.explicacion ? ` — <small>${esc(h.explicacion)}</small>` : ''} <small>(${costeTxt(h.coste)})</small></li>`).join('')}</ul>` : ''}
    <p class="error" id="mErr"></p>
    <div class="acciones">${(m.versiones || []).length ? '<button class="btn sec" id="mjDeshacer">↩ Deshacer el último cambio</button>' : ''}<span class="sep"></span>
      <button class="btn sec" id="mNo">Cerrar</button><button class="btn" id="mSi">✨ Aplicar</button></div>`);
  c.querySelectorAll('[data-atajo]').forEach((b) => { b.onclick = () => { const t = c.querySelector('#mjTexto'); t.value = t.value ? `${t.value.trim()}. ${b.dataset.atajo}` : b.dataset.atajo; }; });
  c.querySelector('#mNo').onclick = cerrarModal;
  const d = c.querySelector('#mjDeshacer');
  if (d) d.onclick = async () => { try { const mat = await api.materiales.deshacer(m.id); await cargarMateriales(); verMaterial(S.materiales.find((x) => x.id === mat.id) || mat); cerrarModal(); } catch (e) { c.querySelector('#mErr').textContent = msgError(e); } };
  c.querySelector('#mSi').onclick = async () => {
    const instruccion = c.querySelector('#mjTexto').value.trim();
    if (!instruccion) { c.querySelector('#mErr').textContent = 'Escribe qué quieres cambiar.'; return; }
    try {
      const r = await conCarga('Aplicando los cambios…', () => api.materiales.mejorar({ materialId: m.id, instruccion, conApuntes: c.querySelector('#mjApuntes').checked }));
      cerrarModal();
      await cargarMateriales(); S.acceso = await api.acceso.estado(); pintarSaldo();
      verMaterial(S.materiales.find((x) => x.id === m.id) || r.material);
      $('ultimoCoste').hidden = false;
      $('ultimoCoste').textContent = `✨ ${r.explicacion || 'Cambios aplicados'} · ${costeTxt(r.coste)}`;
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}

// ---------- Calidad de la IA (zona de padres) ----------
const NOMBRE_ESFUERZO = { medium: 'Medio (más barato)', high: 'Alto (recomendado)', xhigh: 'Muy alto (más caro y lento)' };
async function abrirCalidad() {
  if (!(await pedirClavePadres())) return;
  const esfuerzo = await api.ia.esfuerzo();
  const consumo = (await api.ia.consumo()).slice().reverse();
  const media = (filtro) => { const l = consumo.filter(filtro); return l.length ? l.reduce((a, x) => a + (x.coste || 0), 0) / l.length : null; };
  const mNuevo = media((x) => x.accion === 'resumen' && x.esfuerzo && x.maxTokens >= 64000);
  const c = modal(`<h2>🧠 Calidad de la IA</h2>
    <label>Nivel de razonamiento<select id="qEsf">${Object.entries(NOMBRE_ESFUERZO).map(([k, v]) => `<option value="${k}" ${k === esfuerzo ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
    <p class="nota">Cuanto más alto, más piensa la IA antes de escribir (mejor calidad, más tokens y más tiempo).</p>
    <div class="fila"><button class="btn sec" id="qModelo">✔ Comprobar el modelo con Anthropic</button><button class="btn sec" id="qComparar">🔬 Comparar antes / después</button></div>
    <p id="qModeloRes" class="nota"></p>
    <h2>📊 Consumo real</h2>
    <p class="nota">${mNuevo != null ? `Coste medio real por resumen (versión nueva): <b>${costeTxt(mNuevo)}</b>. ` : ''}Datos que devuelve la API en cada llamada.</p>
    <div class="tabla-scroll"><table class="tabla-consumo"><tr><th>Fecha</th><th>Qué</th><th>Modelo</th><th>Razon.</th><th>Entrada</th><th>Salida</th><th>Coste</th><th>Seg.</th></tr>
    ${consumo.slice(0, 40).map((x) => `<tr><td>${new Date(x.fecha).toLocaleString('es-ES', { dateStyle: 'short', timeStyle: 'short' })}</td><td>${esc(x.accion)}</td><td>${esc(x.modelo || '')}</td><td>${esc(x.esfuerzo || '')}</td>
      <td>${(x.tokens && x.tokens.entrada || 0).toLocaleString('es-ES')}</td><td>${(x.tokens && x.tokens.salida || 0).toLocaleString('es-ES')}</td><td>${costeTxt(x.coste || 0)}</td><td>${x.segundos || ''}</td></tr>`).join('') || '<tr><td colspan="8">Todavía no hay datos.</td></tr>'}</table></div>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button><button class="btn" id="mSi">Guardar</button></div>`);
  c.querySelector('#mNo').onclick = cerrarZonaPadres;
  c.querySelector('#mSi').onclick = async () => { try { await api.ia.esfuerzo(c.querySelector('#qEsf').value); cerrarZonaPadres(); } catch (e) { c.querySelector('#mErr').textContent = msgError(e); } };
  c.querySelector('#qModelo').onclick = async () => {
    try { const m = await api.ia.comprobarModelo(); c.querySelector('#qModeloRes').innerHTML = `Anthropic confirma: <b>${esc(m.nombre)}</b> (identificador <code>${esc(m.id)}</code>, publicado el ${new Date(m.creado).toLocaleDateString('es-ES')}).`; } catch (e) { c.querySelector('#qModeloRes').textContent = msgError(e); }
  };
  c.querySelector('#qComparar').onclick = () => compararCalidad();
}

async function compararCalidad() {
  const fuentes = S.fuentes.filter((f) => !f.apagada && f.tipo !== 'material');
  if (!fuentes.length) { alertaSimple('Comparar antes / después', 'Primero marca en el paso 1 los apuntes con los que quieres comparar (los mismos que usarías para un resumen).'); return; }
  const pr = prefsExamen();
  try {
    const r = await conCarga('Haciendo el resumen con la versión anterior y con la nueva… (puede tardar unos minutos)', () => api.ia.comparar({ perfilId: S.perfil.id, fuentes, opciones: { materia: $('materia').value, indicaciones: $('indicaciones').value, infantil: pr.infantil } }));
    await cargarMateriales(); S.acceso = await api.acceso.estado(); pintarSaldo();
    const fila = (n, f) => `<tr><th>${n}</th><td>${f(r.antes)}</td><td>${f(r.despues)}</td></tr>`;
    const ok = (x, f) => (x.ok ? f(x) : `<span class="error">${esc(x.error)}</span>`);
    const c = modal(`<h2>🔬 Comparativa con los mismos apuntes</h2>
      <p class="nota">Apuntes: ${r.fuentes.map(esc).join(', ')}. Se han buscado ${r.conceptos} conceptos de los apuntes (apartados, definiciones, términos y partes destacadas) en cada resumen.</p>
      <table class="tabla-consumo"><tr><th></th><th>Antes (v0.7)</th><th>Ahora (v0.8)</th></tr>
      ${fila('Modelo', (x) => ok(x, (y) => esc(y.medicion.modelo)))}
      ${fila('Razonamiento', (x) => ok(x, (y) => esc(y.medicion.esfuerzo)))}
      ${fila('Conceptos cubiertos', (x) => ok(x, (y) => `<b>${y.cobertura.cubiertos} de ${y.cobertura.total} (${y.cobertura.porcentaje} %)</b>`))}
      ${fila('Palabras', (x) => ok(x, (y) => y.palabras.toLocaleString('es-ES')))}
      ${fila('Tokens entrada / salida', (x) => ok(x, (y) => `${y.tokens.entrada.toLocaleString('es-ES')} / ${y.tokens.salida.toLocaleString('es-ES')}`))}
      ${fila('Coste real', (x) => ok(x, (y) => costeTxt(y.coste)))}
      ${fila('Tiempo', (x) => ok(x, (y) => `${y.medicion.segundos} s`))}
      ${fila('Conceptos que faltan', (x) => ok(x, (y) => (y.cobertura.faltan.length ? y.cobertura.faltan.slice(0, 25).map((f) => esc(f.texto)).join(', ') : '—')))}
      </table>
      <p class="nota">Los dos resúmenes se han guardado en «Mis materiales» para que los compares tú mismo. Esta comparación también queda guardada en el ordenador.</p>
      <div class="acciones"><button class="btn" id="mNo">Cerrar</button></div>`);
    c.querySelector('#mNo').onclick = cerrarZonaPadres;
  } catch (e) { alertaSimple('No se pudo comparar', msgError(e)); }
}

// ======================= PRINCIPAL =======================
async function entrarPerfil(p) {
  S.perfil = p; S.fuentes = []; S.material = null;
  await api.perfilActivo(p.id);
  tema(p.tema);
  $('nombreAlumno').textContent = `${p.tema === 'infantil' ? '¡Hola, ' + p.nombre + '! 👋' : p.nombre} · ${p.curso}`;
  actualizarModo();
  pintarSaldo();
  pintarPrefs();
  elegirPestana(S.pestana || (() => { try { return localStorage.getItem("pestana"); } catch (_) { return null; } })() || "resumen");
  $('ultimoCoste').hidden = true;
  pintarFuentes();
  await cargarMateriales();
  verMaterial(null);
  mostrar('principal');
  iniciarDescanso();
}

function actualizarModo() {
  const muestra = S.acceso && S.acceso.muestra && !S.acceso.desbloqueado;
  $('modoMuestraTag').hidden = !muestra;
  $('notaMuestra').hidden = !muestra;
  if (muestra) $('notaMuestra').textContent = `Modo muestra: solo un trozo del resumen o del esquema, con marca de agua. No se puede descargar, enviar ni hacer ejercicios. Usos con IA hoy: ${S.acceso.usosMuestra} de ${S.acceso.limiteMuestra}.`;
  document.querySelectorAll('#pestanas .pestana').forEach((b) => {
    b.disabled = muestra && !S.acceso.tiposMuestra.includes(b.dataset.pestana);
    b.title = b.disabled ? 'No disponible en el modo muestra' : '';
  });
  if (S.pestana) elegirPestana(muestra && !S.acceso.tiposMuestra.includes(S.pestana) ? 'resumen' : S.pestana);
  $('btnExamenOnline').disabled = muestra;
  // Modo muestra: no se puede sacar ningún documento de la app.
  if (muestra) $('btnMP4').hidden = true;
  ['btnImprimir', 'btnPDF', 'btnWord', 'btnBajar', 'btnEnviar'].forEach((id) => { $(id).hidden = muestra; });
  document.querySelectorAll('.solo-completo').forEach((el) => { el.hidden = muestra; });
}

$('btnCambiarAlumno').onclick = pantallaPerfiles;

$('btnArchivos').onclick = async () => {
  try {
    const nuevos = await api.elegirArchivos();
    for (const f of nuevos) if (!S.fuentes.some((x) => x.ruta === f.ruta)) S.fuentes.push(f);
    pintarFuentes();
  } catch (e) { $('genError').textContent = msgError(e); }
};
$('btnAula').onclick = () => api.abrirAulaVirtual();
$('btnApuntes').onclick = abrirApuntes;

const tamano = (b) => (b >= 1048576 ? `${(b / 1048576).toLocaleString('es-ES', { maximumFractionDigits: 1 })} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

// Gestor de apuntes guardados: reutilizarlos o borrarlos.
async function abrirApuntes() {
  const r = await api.apuntes.list(S.perfil.id);
  const ic = (a) => (!a.copia ? '📎' : a.tipo === 'captura-guardada' ? '🖼️' : '📄');
  const estado = (a) => (!a.existe ? '<small style="color:#c0392b">ya no existe</small>' : !a.copia ? '<small>archivo de tu PC (no ocupa espacio aquí)</small>' : '');
  const c = modal(`<h2>🗂 Mis apuntes guardados</h2>
    <p class="nota">Son las páginas que has importado del Aula Virtual y los archivos que has usado. Sirven para volver a hacer resúmenes o exámenes sin importarlos otra vez. <b>Guardarlos no gasta saldo</b>; solo se gasta al pulsar Resumen, Esquema, Ejercicios o Examen.</p>
    ${r.lista.length ? `<label><input type="checkbox" id="aTodos"> Seleccionar todos</label>
    <ul class="tabla-apuntes">${r.lista.map((a, i) => `<li><input type="checkbox" data-i="${i}"> ${ic(a)}
      <div class="nom"><b title="${esc(a.nombre)}">${esc(a.nombre)}</b><small>${new Date(a.fecha).toLocaleDateString('es-ES')} · ${a.materiales.length ? `usado en: ${esc(a.materiales.join(', '))}` : 'aún sin usar'}</small> ${estado(a)}</div>
      <span class="tam">${a.copia && a.existe ? tamano(a.bytes) : '—'}</span>
      ${a.existe ? `<button class="btn sec peq" data-abrir="${i}" title="Abrir con el visor de fotos o de PDF del ordenador">👁 Abrir</button>` : ''}</li>`).join('')}</ul>`
    : '<p class="vacio" style="padding:20px">No hay apuntes guardados.</p>'}
    <p class="nota">Espacio que ocupan las copias guardadas (todos los alumnos): <b>${tamano(r.totalCopias)}</b> · datos de la app: ${tamano(r.datos)}</p>
    <label><input type="checkbox" id="aGuardar" ${r.guardarApuntes ? 'checked' : ''} ${S.acceso.desbloqueado ? '' : 'disabled'}> Guardar una copia de las páginas que importe a partir de ahora ${S.acceso.desbloqueado ? '' : '<small>(necesita la clave)</small>'}</label>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec rojo" id="aBorrar" disabled>🗑 Borrar seleccionados</button>
      <button class="btn sec solo-completo" id="aExportar" disabled title="Guarda los seleccionados en una carpeta (fotos en PNG, PDF, texto…)">📤 Exportar</button>
      <button class="btn sec solo-completo" id="aJuntar" disabled title="Junta las fotos y textos seleccionados en un solo PDF">📑 Juntar en un PDF</button>
      <button class="btn sec" id="aMateriales" disabled title="Guarda las páginas capturadas seleccionadas en «Mis materiales»">📚 A Mis materiales</button><span class="sep"></span>
      <button class="btn sec" id="mNo">Cerrar</button><button class="btn" id="aUsar" disabled>Usar seleccionados</button></div>`);
  const checks = [...c.querySelectorAll('input[data-i]')];
  const elegidos = () => checks.filter((x) => x.checked).map((x) => r.lista[Number(x.dataset.i)]);
  const refrescar = () => {
    const sel = elegidos();
    c.querySelector('#aBorrar').disabled = !sel.length;
    c.querySelector('#aUsar').disabled = !sel.some((a) => a.existe);
    c.querySelector('#aBorrar').textContent = sel.length ? `🗑 Borrar ${sel.length}` : '🗑 Borrar seleccionados';
    c.querySelector('#aExportar').disabled = !sel.some((a) => a.existe);
    c.querySelector('#aJuntar').disabled = !sel.some((a) => a.existe);
    c.querySelector('#aMateriales').disabled = !sel.some((a) => a.existe && a.tipo === 'captura-guardada');
  };
  c.querySelector('#aMateriales').onclick = async () => {
    try {
      const mat = await api.apuntes.aMateriales(elegidos().filter((a) => a.existe && a.tipo === 'captura-guardada').map((a) => a.ruta));
      await cargarMateriales(); cerrarModal(); verMaterial(S.materiales.find((x) => x.id === mat.id) || mat);
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
  const muestra = S.acceso && S.acceso.muestra && !S.acceso.desbloqueado;
  c.querySelectorAll('.solo-completo').forEach((el) => { el.hidden = muestra; });
  c.querySelectorAll('[data-abrir]').forEach((b) => { b.onclick = async () => { try { await api.apuntes.abrir(r.lista[Number(b.dataset.abrir)].ruta); } catch (e) { c.querySelector('#mErr').textContent = msgError(e); } }; });
  const exportar = async (juntar) => {
    try {
      const hechos = await conCarga(juntar ? 'Juntando en un PDF…' : 'Exportando…', () => api.apuntes.exportar({ rutas: elegidos().filter((a) => a.existe).map((a) => a.ruta), juntar }));
      if (hechos) c.querySelector('#mErr').innerHTML = `<span style="color:#1b7a4b">✔ Guardado${hechos.length > 1 ? `s ${hechos.length} archivos` : ''}: ${esc(hechos.map((h) => h.split(/[\\/]/).pop()).join(', '))}</span>`;
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
  c.querySelector('#aExportar').onclick = () => exportar(false);
  c.querySelector('#aJuntar').onclick = () => exportar(true);
  checks.forEach((x) => { x.onchange = refrescar; });
  if (c.querySelector('#aTodos')) c.querySelector('#aTodos').onchange = (e) => { checks.forEach((x) => { x.checked = e.target.checked; }); refrescar(); };
  c.querySelector('#aGuardar').onchange = (e) => api.apuntes.guardarCopias(e.target.checked);
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#aUsar').onclick = async () => {
    const nuevos = await api.apuntes.usar(elegidos().map((a) => a.ruta));
    for (const f of nuevos) if (!S.fuentes.some((x) => x.ruta === f.ruta)) S.fuentes.push(f);
    pintarFuentes(); cerrarModal();
  };
  c.querySelector('#aBorrar').onclick = async () => {
    const sel = elegidos();
    const copias = sel.filter((a) => a.copia).length;
    const conf = modal(`<h2>¿Borrar ${sel.length} apunte${sel.length > 1 ? 's' : ''}?</h2>
      <p>${copias ? `Se borrarán ${copias} copia${copias > 1 ? 's' : ''} guardada${copias > 1 ? 's' : ''}. ` : ''}Los archivos de tu PC no se tocan. Los resúmenes y exámenes ya hechos se conservan.</p>
      <div class="acciones"><button class="btn sec" id="mNo">Cancelar</button><button class="btn" id="mSi">Sí, borrar</button></div>`);
    conf.querySelector('#mNo').onclick = abrirApuntes;
    conf.querySelector('#mSi').onclick = async () => {
      await api.apuntes.borrar(sel.map((a) => a.ruta), S.perfil.id);
      S.fuentes = S.fuentes.filter((f) => !sel.some((a) => a.ruta === f.ruta)); pintarFuentes();
      abrirApuntes();
    };
  };
}
api.onMateriales(async () => {
  const abierto = S.material && S.material.id;
  await cargarMateriales();
  // Si se está viendo el material de páginas que acaba de crecer, se actualiza.
  const m = abierto && S.materiales.find((x) => x.id === abierto);
  if (m && m.tipo === 'paginas') verMaterial(m);
});
api.onFuente((f) => { if (!f.ruta || !S.fuentes.some((x) => x.ruta === f.ruta)) S.fuentes.push(f); pintarFuentes(); });

function usarMaterialComoApunte(m) {
  if (S.fuentes.some((f) => f.tipo === 'material' && f.materialId === m.id)) return;
  S.fuentes.push({ tipo: 'material', materialId: m.id, nombre: `${Render.NOMBRES[m.tipo] || 'Material'}: ${m.datos.titulo}` });
  pintarFuentes();
}
$('btnUsarMat').onclick = () => usarMaterialComoApunte(S.material);

function pintarFuentes() {
  $('listaFuentes').innerHTML = S.fuentes.map((f, i) => `<li class="${f.apagada ? 'apagada' : ''}"><input type="checkbox" data-usar="${i}" ${f.apagada ? '' : 'checked'} title="Usar este apunte">
    ${f.miniatura ? `<img src="${f.miniatura}">` : iconoFuente(f)}
    <span title="${esc(f.nombre)}">${esc(f.nombre)}</span><button data-quitar="${i}" title="Quitar de la lista">✖</button></li>`).join('');
  $('sinFuentes').hidden = S.fuentes.length > 0;
  $('notaFuentes').hidden = S.fuentes.length < 2;
  $('listaFuentes').querySelectorAll('[data-usar]').forEach((c) => { c.onchange = () => { S.fuentes[Number(c.dataset.usar)].apagada = !c.checked; pintarFuentes(); }; });
  $('listaFuentes').querySelectorAll('[data-quitar]').forEach((b) => { b.onclick = () => { S.fuentes.splice(Number(b.dataset.quitar), 1); pintarFuentes(); }; });
}
function iconoFuente(f) {
  if (f.tipo === 'material') return '📚';
  if (f.tipo === 'texto' || f.tipo === 'texto-guardado') return '📄';
  if (f.tipo === 'captura-guardada') return '🖼️';
  const n = f.nombre.toLowerCase();
  return n.endsWith('.pdf') ? '📕' : n.endsWith('.docx') ? '📘' : n.endsWith('.txt') ? '📄' : '🖼️';
}

// ---------- Pestañas: cada acción con sus propias opciones ----------
const PESTANAS = {
  resumen: { boton: '📘 Hacer el resumen', nota: 'Un resumen completo del tema, con lo más importante destacado.', infantil: true, preg: false },
  esquema: { boton: '🧭 Hacer el esquema', nota: 'Las ideas principales del tema organizadas en un esquema.', infantil: true, preg: false },
  ejercicios: { boton: '🎯 Empezar los ejercicios', nota: 'Ejercicios para hacer en el ordenador, con corrección al momento. También se guardan para imprimir.', infantil: false, preg: true, online: true },
  examen: { boton: '📝 Hacer el examen', nota: 'Un examen para imprimir (con o sin soluciones) o para hacer en el ordenador.', infantil: false, preg: true },
  test: { boton: '✅ Preparar el test', nota: 'Se saca un banco de preguntas de tus apuntes una sola vez. Después puedes entrenar con él las veces que quieras, sin gastar nada más: practicar, hacer un examen o repasar tus fallos. También se puede imprimir.', infantil: false, preg: false, test: true },
  video: { boton: '🎬 Hacer el vídeo', nota: 'Un vídeo que explica el tema: qué es cada cosa, por qué, ejemplos, errores típicos y preguntas para comprobar que lo sabes. Se guarda en MP4 para verlo en el ordenador, la tablet o el móvil.', infantil: true, preg: false, video: true },
};
function elegirPestana(t) {
  if (!PESTANAS[t]) t = 'resumen';
  S.pestana = t;
  const P = PESTANAS[t];
  document.querySelectorAll('#pestanas .pestana').forEach((b) => { b.classList.toggle('activa', b.dataset.pestana === t); b.setAttribute('aria-selected', b.dataset.pestana === t); });
  $('pestanaNota').textContent = P.nota;
  $('filaInfantil').hidden = !P.infantil;
  $('opcionesPreg').hidden = !P.preg;
  $('opcionesTest').hidden = !P.test;
  $('opcionesVideo').hidden = !P.video;
  if (P.video) pintarNotaVoz();
  $('filaDesordenar').hidden = !P.online;
  $('btnGenerar').dataset.tipo = t;
  $('btnGenerar').textContent = P.boton;
  $('btnGenerar').disabled = !!document.querySelector(`#pestanas .pestana[data-pestana=${t}]`).disabled;
  try { localStorage.setItem('pestana', t); } catch (_) {}
}
document.querySelectorAll('#pestanas .pestana').forEach((b) => { b.onclick = () => elegirPestana(b.dataset.pestana); });

[$('btnGenerar')].forEach((b) => {
  b.onclick = async () => {
    $('genError').textContent = '';
    if (!S.fuentes.some((f) => !f.apagada) && S.material) {
      // Sin apuntes en la lista: se usa el material que está abierto a la derecha.
      usarMaterialComoApunte(S.material);
      S.fuentes.forEach((f) => { if (f.tipo === 'material' && f.materialId === S.material.id) f.apagada = false; });
      pintarFuentes();
    }
    const usadas = S.fuentes.filter((f) => !f.apagada);
    if (!usadas.length) { $('genError').textContent = S.fuentes.length ? 'Marca ✔ al menos un apunte de la lista.' : 'Primero añade tus apuntes (paso 1) o abre un material de «Mis materiales».'; return; }
    const tipo = b.dataset.tipo;
    $('cargandoTexto').textContent = { resumen: 'Preparando tu resumen…', esquema: 'Haciendo el esquema…', ejercicios: 'Inventando ejercicios…', examen: 'Preparando el examen…', test: 'Preparando las preguntas del test…', video: 'Preparando el vídeo…' }[tipo]
      + (prefsExamen().motor === 'local' && usadas.some((f) => f.tipo === 'captura' || f.tipo === 'captura-guardada' || /\.(jpe?g|png|webp)$/i.test(f.nombre)) ? ' (leyendo las fotos, tarda un poco)' : '');
    const pedido = {
        perfilId: S.perfil.id, tipo,
        fuentes: usadas.map(({ miniatura, apagada, ...f }) => f),
        opciones: {
          motor: prefsExamen().motor,
          infantil: PESTANAS[tipo] && PESTANAS[tipo].infantil ? $('optInfantil').checked : false,
          juegos: tipo === 'ejercicios' || tipo === 'examen' ? $('optJuegos').checked : false,
          materia: $('materia').value, indicaciones: $('indicaciones').value.trim(),
          ...(tipo === 'video' ? { duracion: $('durVideo').value } : {}),
          ...(tipo === 'test' ? { numPreguntas: Number($('numTest').value), dificultad: $('difTest').value } : {}),
          ...(tipo === 'ejercicios' || tipo === 'examen' ? { numPreguntas: Number($('numPreg').value), dificultad: $('dificultad').value, tiposPregunta: $('tiposPreg').value } : {}),
        },
      };
    if (pedido.opciones.motor === 'pro') { abrirPro(pedido, (mat) => trasGenerar(mat, tipo)); return; }
    $('cargando').hidden = false;
    try {
      const mat = await api.generar(pedido);
      await trasGenerar(mat, tipo);
    } catch (e) {
      $('genError').textContent = msgError(e);
      S.acceso = await api.acceso.estado(); pintarSaldo();
    } finally { $('cargando').hidden = true; }
  };
});

async function trasGenerar(mat, tipo) {
  S.acceso = await api.acceso.estado(); actualizarModo(); pintarSaldo();
  if (mat.motor === 'pro') {
    $('ultimoCoste').hidden = false; $('ultimoCoste').textContent = 'Hecho con tu Claude Pro: sin gastar API.';
  } else if (mat.motor === 'local') {
    $('ultimoCoste').hidden = false; $('ultimoCoste').textContent = 'Hecho sin IA: gratis.';
  } else if (mat.coste != null) {
    $('ultimoCoste').hidden = false;
    $('ultimoCoste').textContent = `Esto ha costado aprox. ${costeTxt(mat.coste)}${S.acceso.saldo.recargado > 0 ? `. Quedan unos ${dolares(Math.max(0, S.acceso.saldo.restante))}.` : '.'}`;
  }
  if (mat.aviso) $('ultimoCoste').textContent += ` ${mat.aviso}`;
  await cargarMateriales();
  verMaterial(mat);
  Sonidos.campana();
  if (tipo === 'test') abrirTest(S.materiales.find((x) => x.id === mat.id) || mat);
  // Ejercicios online: se empiezan directamente en el ordenador.
  if (tipo === 'ejercicios' && (mat.datos.preguntas || []).length && !(S.acceso.muestra && !S.acceso.desbloqueado)) empezarQuiz(mat.datos.preguntas, $('optDesordenar').checked);
}

async function cargarMateriales() {
  S.materiales = await api.materiales.list(S.perfil.id);
  const ic = { resumen: '📘', esquema: '🧭', ejercicios: '✏️', examen: '📝', test: '✅', paginas: '🖼️', video: '🎬', mates: '🧮' };
  $('listaMateriales').innerHTML = S.materiales.length ? S.materiales.map((m) => {
    const ult = (m.resultados || []).slice(-1)[0];
    return `<li data-id="${m.id}" class="${S.material && S.material.id === m.id ? 'activo' : ''}"><span>${ic[m.tipo] || '📄'}</span><div class="info-mat">${esc(m.datos.titulo)}
      ${m.tipo === 'paginas' ? `<small>${(m.datos.paginas || []).length} página${(m.datos.paginas || []).length === 1 ? '' : 's'} capturada${(m.datos.paginas || []).length === 1 ? '' : 's'} · ${new Date(m.creado).toLocaleDateString('es-ES')}</small>` : `<small>${m.online ? 'Examen online' : Render.NOMBRES[m.tipo] || ''}${m.tipo === 'video' && m.datos.video ? ` (${duracionTxt(m.datos.video.segundos)})` : ''}${m.config && m.config.numPreguntas ? ` (${m.datos.preguntas.length} preg., ${{ facil: 'fácil', normal: 'normal', dificil: 'difícil' }[m.config.dificultad] || 'normal'})` : ''} · ${esc(m.materia || m.datos.materia || '')} · ${new Date(m.creado).toLocaleDateString('es-ES')}${ult ? ` · última nota ${ult.nota}` : ''}${m.motor === 'pro' ? ' · <span class="tag-local">Claude Pro</span>' : m.motor === 'local' ? ' · <span class="tag-local">sin IA</span>' : m.coste != null ? ` · ${costeTxt(m.coste)}` : ''}</small>`}</div>
      <button class="x" data-quitar-mat="${m.id}" title="Quitar de la lista">✖</button></li>`;
  }).join('') : '<li class="nota">Aún no hay materiales.</li>';
  $('listaMateriales').querySelectorAll('li[data-id]').forEach((li) => {
    li.onclick = (ev) => {
      if (ev.target.dataset.quitarMat) return confirmarBorrarMateriales([ev.target.dataset.quitarMat]);
      verMaterial(S.materiales.find((m) => m.id === li.dataset.id));
    };
  });
  $('btnVaciarMat').hidden = !S.materiales.length;
}

function verMaterial(m) {
  S.material = m;
  $('visorVacio').hidden = !!m; $('visorLleno').hidden = !m;
  document.querySelectorAll('#listaMateriales li').forEach((li) => li.classList.toggle('activo', !!m && li.dataset.id === m.id));
  if (!m) return;
  $('contenido').innerHTML = Render.materialHTML(m, { alumno: S.perfil.nombre, importante: true });
  $('contenido').scrollTop = 0;
  const hayPreg = (m.datos.preguntas || []).length > 0;
  const muestra = S.acceso && S.acceso.muestra && !S.acceso.desbloqueado;
  $('btnMejorar').hidden = muestra || !(m.tipo === 'resumen' || m.tipo === 'esquema') || m.motor === 'local';
  $('btnExamenOnline').hidden = !hayPreg;
  $('btnExamenOnline').textContent = m.tipo === 'test' ? '✅ Hacer el test' : '🎯 Hacer los ejercicios en el ordenador';
  pintarVideo(m, muestra);
  $('expSol').parentElement.hidden = !hayPreg;
  // Páginas del libro: las imágenes se piden aparte (pueden ser muchas).
  if (m.tipo === 'paginas') {
    api.materiales.imagenes(m.id).then((paginas) => {
      if (S.material !== m) return;
      $('contenido').innerHTML = Render.materialHTML({ ...m, datos: { ...m.datos, paginas } }, { alumno: S.perfil.nombre });
    }).catch(() => {});
  }
}

async function exportar(formato) {
  try {
    await api.exportar({ materialId: S.material.id, formato, color: $('expColor').checked, conSoluciones: $('expSol').checked });
  } catch (e) { alertaSimple('No se pudo exportar', msgError(e)); }
}
$('btnPDF').onclick = () => exportar('pdf');
$('btnImprimir').onclick = () => abrirImprimir(S.material);
$('btnMP4').onclick = async () => {
  try { await api.video.guardar(S.material.id); } catch (e) { alertaSimple('No se pudo guardar el vídeo', msgError(e)); }
};
$('btnMejorar').onclick = () => abrirMejorar();
$('btnBajar').onclick = () => abrirEnviar('bajar');
$('btnEnviar').onclick = () => abrirEnviar('correo');
$('relojDescanso').onclick = () => abrirDescansos();
$('btnWord').onclick = () => exportar('docx');
$('btnBorrarMat').onclick = () => confirmarBorrarMateriales([S.material.id]);
$('btnVaciarMat').onclick = () => confirmarBorrarMateriales(S.materiales.map((m) => m.id));

function confirmarBorrarMateriales(ids) {
  const uno = ids.length === 1 ? S.materiales.find((m) => m.id === ids[0]) : null;
  const c = modal(`<h2>${uno ? `¿Quitar «${esc(uno.datos.titulo)}»?` : `¿Vaciar la lista? (${ids.length} materiales)`}</h2>
    <p>${uno ? 'Se borra este resumen, esquema o examen.' : 'Se borran todos los resúmenes, esquemas y exámenes de este alumno.'} Tus apuntes de «Elegir de mis apuntes» <b>no</b> se borran, así que puedes volver a crearlos.</p>
    <div class="acciones"><button class="btn sec" id="mNo">Cancelar</button><button class="btn" id="mSi">Sí, quitar</button></div>`);
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#mSi').onclick = async () => {
    await api.materiales.borrarVarios(ids);
    S.fuentes = S.fuentes.filter((f) => !(f.tipo === 'material' && ids.includes(f.materialId))); pintarFuentes();
    cerrarModal();
    if (S.material && ids.includes(S.material.id)) verMaterial(null);
    await cargarMateriales();
  };
}
async function conCarga(texto, fn) {
  const modalVisible = !$('modal').hidden;
  $('cargandoTexto').textContent = texto; $('modal').hidden = true; $('cargando').hidden = false;
  try { return await fn(); } finally { $('cargando').hidden = true; if (modalVisible && $('modalCaja').innerHTML) $('modal').hidden = false; }
}

function alertaSimple(titulo, texto) {
  const c = modal(`<h2>${esc(titulo)}</h2><p>${esc(texto)}</p><div class="acciones"><button class="btn" id="mSi">Vale</button></div>`);
  c.querySelector('#mSi').onclick = cerrarModal;
}

// ======================= PREFERENCIAS DE EXAMEN =======================
const PREF_DEF = { numPreguntas: 10, dificultad: 'normal', tiposPregunta: 'mezcla' };
function prefsExamen() {
  const peque = S.perfil && S.perfil.tema === 'infantil';
  // «Explicación fácil para niños» ya no viene marcada: es una opción.
  const def = { ...PREF_DEF, motor: S.acceso && S.acceso.hayApiKey ? 'ia' : 'local', infantil: false, juegos: peque };
  try { return { ...def, ...JSON.parse(localStorage.getItem('examen:' + S.perfil.id) || '{}') }; } catch (_) { return def; }
}
const NOTA_MOTOR = {
  ia: 'La IA analiza a fondo los apuntes (también dibujos y tablas) y lo adapta a la edad. Gasta un poco de saldo.',
  pro: 'Con tu cuenta de Claude Pro, sin gastar API: la app copia las instrucciones, tú las pegas en Claude con tus apuntes y luego pegas aquí su respuesta.',
  local: 'Gratis y sin Internet. Saca las frases importantes y hace preguntas de huecos, test y verdadero/falso. Más sencillo que con IA.',
};
function pintarMotor() {
  const m = prefsExamen().motor;
  document.querySelectorAll('#motor button').forEach((b) => b.classList.toggle('activo', b.dataset.motor === m));
  $('motorNota').textContent = NOTA_MOTOR[m];
}
document.querySelectorAll('#motor button').forEach((b) => { b.onclick = () => { guardarPrefs({ motor: b.dataset.motor }); pintarMotor(); }; });
function guardarPrefs(p) { localStorage.setItem('examen:' + S.perfil.id, JSON.stringify({ ...prefsExamen(), ...p })); }
function pintarPrefs() {
  const p = prefsExamen();
  $('numPreg').value = String(p.numPreguntas); $('dificultad').value = p.dificultad; $('tiposPreg').value = p.tiposPregunta || 'mezcla';
  $('numTest').value = String(p.numTest || 40); $('difTest').value = p.dificultad;
  $('optInfantil').checked = !!p.infantil; $('optJuegos').checked = !!p.juegos;
  pintarMotor();
}
$('numPreg').onchange = () => guardarPrefs({ numPreguntas: Number($('numPreg').value) });
$('numTest').onchange = () => guardarPrefs({ numTest: Number($('numTest').value) });
[$('dificultad'), $('difTest')].forEach((d) => { d.onchange = () => { $('dificultad').value = d.value; $('difTest').value = d.value; guardarPrefs({ dificultad: d.value }); }; });
$('tiposPreg').onchange = () => guardarPrefs({ tiposPregunta: $('tiposPreg').value });
$('optInfantil').onchange = () => guardarPrefs({ infantil: $('optInfantil').checked });
$('optJuegos').onchange = () => guardarPrefs({ juegos: $('optJuegos').checked });

// ======================= DESCANSOS =======================
function iniciarDescanso() {
  pararDescanso();
  const d = S.perfil.descanso;
  if (!d || !d.activo) { $('relojDescanso').textContent = ''; $('relojDescanso2').textContent = ''; return; }
  S.descanso.restante = d.estudioMin * 60; S.descanso.enDescanso = false;
  S.descanso.timer = setInterval(tic, 1000);
  tic();
}
function pararDescanso() { clearInterval(S.descanso.timer); S.descanso.timer = null; $('descanso').hidden = true; }
const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
function tic() {
  const d = S.perfil.descanso;
  S.descanso.restante -= 1;
  if (!S.descanso.enDescanso) {
    const t = `⏰ Descanso en ${mmss(Math.max(0, S.descanso.restante))}`;
    $('relojDescanso').textContent = t; $('relojDescanso2').textContent = t;
    if (S.descanso.restante <= 0) {
      S.descanso.enDescanso = true; S.descanso.restante = d.descansoMin * 60;
      $('descanso').hidden = false; $('btnSaltarDescanso').hidden = true; Sonidos.campana();
    }
  } else {
    $('cuentaDescanso').textContent = mmss(Math.max(0, S.descanso.restante));
    if (S.descanso.restante <= 0) {
      $('cuentaDescanso').textContent = '¡Ya está!'; $('btnSaltarDescanso').hidden = false;
      clearInterval(S.descanso.timer); Sonidos.campana();
    }
  }
}
$('btnSaltarDescanso').onclick = () => { $('descanso').hidden = true; iniciarDescanso(); };

// ======================= EXAMEN ONLINE =======================
// Q.test: { id, modo } cuando es un «Test online»; Q.elegidas: respuestas del modo examen.
const Q = { preguntas: [], i: 0, intento: 0, puntos: 0, detalle: [], test: null, elegidas: [], mates: null };

function normaliza(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[¿?¡!.,;:"'()]/g, '').replace(/\s+/g, ' ').trim()
    .replace(/^(el|la|los|las|un|una|the|a|an) /, '');
}
function esCorrecta(p, resp) {
  const r = normaliza(resp);
  if (!r) return false;
  // Números: se comparan por su valor (3,5 no es 35; 6/8 es lo mismo que 3/4; 1.234 es 1234).
  const unidad = (x) => (String(x).match(/[a-zñ€%°º]+[²³]?$/i) || [''])[0].toLowerCase();
  if (Mates.numero(p.respuesta_correcta) && Mates.numero(resp)) {
    const dadas = [p.respuesta_correcta, ...(p.respuestas_aceptadas || [])]; const u = unidad(resp);
    return dadas.some((v) => Mates.igual(resp, v)) && (!u || !unidad(p.respuesta_correcta) || dadas.some((v) => unidad(v) === u));
  }
  const validas = [p.respuesta_correcta, ...(p.respuestas_aceptadas || [])].map(normaliza);
  if (validas.includes(r)) return true;
  const num = (x) => Number(String(x).replace(',', '.'));
  return !Number.isNaN(num(r)) && validas.some((v) => !Number.isNaN(num(v)) && Math.abs(num(v) - num(r)) < 1e-9);
}

function empezarQuiz(preguntas, desordenar, test = null, mates = null) {
  Q.mates = mates; Q.test = test; Q.elegidas = [];
  Q.preguntas = preguntas.slice();
  if (desordenar) Q.preguntas.sort(() => Math.random() - 0.5);
  Q.i = 0; Q.puntos = 0; Q.detalle = [];
  mostrar('quiz');
  pintarPregunta();
}

// Configuración del examen online antes de empezar.
$('btnExamenOnline').onclick = () => {
  const m = S.material;
  if (m.tipo === 'test') { abrirTest(m); return; }
  const existentes = (m.datos.preguntas || []).length;
  const p = prefsExamen();
  const sel = (id, ops, v) => `<select id="${id}">${ops.map(([k, t]) => `<option value="${k}" ${String(k) === String(v) ? 'selected' : ''}>${t}</option>`).join('')}</select>`;
  const sinSaldo = S.acceso.saldo && S.acceso.saldo.recargado > 0 && S.acceso.saldo.restante <= 0;
  const c = modal(`<h2>🎯 Configurar el examen</h2>
    <p>Tema: <b>${esc(m.datos.titulo)}</b></p>
    <label><input type="radio" name="origen" value="nuevas" checked> Preguntas nuevas</label>
    <label><input type="radio" name="origen" value="existentes" ${existentes ? '' : 'disabled'}> Usar las ${existentes} preguntas que ya tiene este material <small>(gratis)</small></label>
    <div id="cfgNuevas" style="margin-top:10px">
      <div class="motor" id="cMotor"><button data-motor="ia">🤖 Con IA <small>(aprox. 0,05–0,20 $)</small></button><button data-motor="local">🆓 Sin IA (gratis)</button><button data-motor="pro">🤝 Mi Claude Pro</button></div>
      <p class="nota" id="cMotorNota"></p>
      <div class="fila">
        <label style="flex:1">Nº de preguntas${sel('cNum', [5, 10, 15, 20, 25, 30].map((n) => [n, n]), p.numPreguntas)}</label>
        <label style="flex:1">Dificultad${sel('cDif', [['facil', 'Fácil'], ['normal', 'Normal'], ['dificil', 'Difícil']], p.dificultad)}</label>
        <label style="flex:1.4">Tipo de preguntas${sel('cTipos', [['mezcla', 'Mezcla'], ['test', 'Solo tipo test'], ['escribir', 'Solo escribir la respuesta'], ['juegos', 'Solo juegos']], p.tiposPregunta)}</label>
      </div>
      <label><input type="checkbox" id="cJuegos" ${p.juegos ? 'checked' : ''}> 🎲 Incluir juegos (unir, completar palabras, ordenar frases, sopa de letras)</label>
      ${sinSaldo ? '<p class="aviso-saldo">Según la estimación no queda saldo; puede fallar.</p>' : ''}
    </div>
    <label><input type="checkbox" id="cDesordenar" checked> Desordenar las preguntas</label>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cancelar</button><button class="btn verde" id="mSi">¡Empezar!</button></div>`);
  let motor = p.motor;
  const pintaM = () => {
    c.querySelectorAll('#cMotor button').forEach((b) => b.classList.toggle('activo', b.dataset.motor === motor));
    c.querySelector('#cMotorNota').textContent = NOTA_MOTOR[motor];
  };
  c.querySelectorAll('#cMotor button').forEach((b) => { b.onclick = () => { motor = b.dataset.motor; pintaM(); }; });
  pintaM();
  const actualizar = () => { c.querySelector('#cfgNuevas').hidden = c.querySelector('input[name=origen]:checked').value !== 'nuevas'; };
  c.querySelectorAll('input[name=origen]').forEach((r) => { r.onchange = actualizar; });
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#mSi').onclick = async () => {
    const desordenar = c.querySelector('#cDesordenar').checked;
    if (c.querySelector('input[name=origen]:checked').value === 'existentes') { cerrarModal(); empezarQuiz(m.datos.preguntas, desordenar); return; }
    const cfg = { numPreguntas: Number(c.querySelector('#cNum').value), dificultad: c.querySelector('#cDif').value, tiposPregunta: c.querySelector('#cTipos').value, motor, juegos: c.querySelector('#cJuegos').checked };
    guardarPrefs(cfg); pintarPrefs();
    cerrarModal();
    if (motor === 'pro') {
      abrirPro({ perfilId: m.perfilId, tipo: 'examen', fuentes: [{ tipo: 'material', materialId: m.id, nombre: m.datos.titulo }],
        opciones: { ...cfg, materia: m.materia || '', online: true, origen: m.id } }, async (nuevo) => {
        await cargarMateriales(); verMaterial(nuevo); empezarQuiz(nuevo.datos.preguntas, desordenar);
      });
      return;
    }
    $('cargandoTexto').textContent = `Preparando ${cfg.numPreguntas} preguntas…`;
    $('cargando').hidden = false;
    try {
      const nuevo = await api.examenOnline({ materialId: m.id, ...cfg });
      S.acceso = await api.acceso.estado(); pintarSaldo();
      await cargarMateriales();
      verMaterial(nuevo);
      empezarQuiz(nuevo.datos.preguntas, desordenar);
    } catch (e) {
      S.acceso = await api.acceso.estado(); pintarSaldo();
      alertaSimple('No se pudo preparar el examen', msgError(e));
    } finally { $('cargando').hidden = true; }
  };
};
$('btnSalirQuiz').onclick = async () => {
  speechSynthesis.cancel(); if (Q.mates) { abrirMates(); return; }
  mostrar('principal');
  if (Q.test) await refrescarMaterial(Q.test.id);
};

function pintarPregunta() {
  Q.intento = 0; Q.terminada = false;
  if (Q.test && Q.test.modo === 'examen') { pintarPreguntaExamen(); return; }
  const p = Q.preguntas[Q.i];
  $('quizProgreso').firstElementChild.style.width = `${(Q.i / Q.preguntas.length) * 100}%`;
  const caja = $('quizCaja');
  let cuerpo = '';
  if (p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso') {
    cuerpo = p.opciones.map((o, j) => `<button class="opcion" data-op="${j}">${String.fromCharCode(65 + j)}) ${esc(o)}</button>`).join('');
  } else if (p.tipo === 'unir' && p.pares && p.pares.length) {
    const orden = p.ordenDerecha || p.pares.map((_, j) => j);
    cuerpo = `<div class="juego-zona unir-zona" id="qUnir"><svg class="lineas-unir"></svg>
      <div class="col-unir">${p.pares.map((par, j) => `<button class="pieza" data-l="${j}">${esc(par.izquierda)}</button>`).join('')}</div>
      <div class="col-unir">${orden.map((o) => `<button class="pieza" data-r="${o}">${esc(p.pares[o].derecha)}</button>`).join('')}</div></div>
      <button class="btn" id="qComprobarJuego" disabled>Comprobar</button>`;
  } else if (p.tipo === 'sopa_letras' && p.cuadricula) {
    cuerpo = `<div class="juego-zona sopa-zona"><table class="sopa" id="qSopa">${p.cuadricula.map((f, y) => `<tr>${[...f].map((c, x) => `<td data-y="${y}" data-x="${x}">${esc(c)}</td>`).join('')}</tr>`).join('')}</table>
      <div><p class="nota">Pulsa la primera letra y luego la última de cada palabra.</p><ul class="sopa-lista" id="qSopaLista">${p.palabras.map((w) => `<li data-w="${esc(w)}">${esc(w)}</li>`).join('')}</ul>
      <button class="btn sec" id="qRendirse">🏳️ Me rindo</button></div></div>`;
  } else if (p.tipo === 'completar_palabra' && p.mascara) {
    cuerpo = `<div class="mascara grande">${[...p.mascara].map((c) => (c === '_' ? '<span class="letra-hueco">?</span>' : `<span class="letra">${esc(c)}</span>`)).join('')}</div>
      <input class="resp" id="qResp" placeholder="Escribe la palabra completa" autocomplete="off"><button class="btn" id="qComprobar">Comprobar</button>`;
  } else if (p.tipo === 'ordenar_frase' && p.desordenadas) {
    cuerpo = `<div class="juego-zona"><div class="frase-montada" id="qMontada"><span class="nota">Pulsa las palabras en orden…</span></div>
      <div class="fichas-quiz" id="qFichas">${p.desordenadas.map((w, j) => `<button class="pieza" data-j="${j}">${esc(w)}</button>`).join('')}</div></div>
      <button class="btn" id="qComprobarJuego" disabled>Comprobar</button>`;
  } else if (p.tipo === 'pronunciacion') {
    cuerpo = `<div class="frase-en">“${esc(p.enunciado)}”</div><p style="text-align:center" class="pista">${esc(p.pista || '')}</p>
      <div class="fila" style="justify-content:center"><button class="btn" id="qOir">🔊 Escuchar</button>
      <button class="btn" id="qGrabar">🎙️ Grabarme</button><button class="btn sec" id="qMiVoz" disabled>▶ Oír mi voz</button></div>
      <div class="fila" style="justify-content:center;margin-top:14px" id="qAuto" hidden>
      <span>¿Ha sonado igual que el modelo?</span><button class="btn verde" id="qSi">👍 Sí</button><button class="btn sec" id="qNo">🔁 Todavía no</button></div>`;
  } else {
    cuerpo = `<input class="resp" id="qResp" placeholder="Escribe tu respuesta" autocomplete="off"><button class="btn" id="qComprobar">Comprobar</button>`;
  }
  caja.innerHTML = `<div class="num">Pregunta ${Q.i + 1} de ${Q.preguntas.length}</div>
    <div class="enunciado">${p.tipo === 'pronunciacion' ? 'Escucha y repite en voz alta:' : esc(p.enunciado)}</div>
    <div id="qCuerpo">${cuerpo}</div><div id="qFeedback"></div>
    <div class="botones"><button class="btn sec" id="qPista" ${p.pista && p.tipo !== 'pronunciacion' ? '' : 'hidden'}>💡 Pista</button>
    <span class="sep"></span><button class="btn" id="qSiguiente" hidden>Siguiente ➜</button></div>`;

  caja.querySelectorAll('.opcion').forEach((b) => {
    b.onclick = () => { if (!b.disabled) responder(p, p.opciones[Number(b.dataset.op)], b); };
  });
  if ($('qComprobar')) {
    $('qComprobar').onclick = () => responder(p, $('qResp').value);
    $('qResp').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('qComprobar').click(); });
    $('qResp').focus();
  }
  if (p.tipo === 'pronunciacion') prepararPronunciacion(p);
  if (p.tipo === 'unir' && $('qUnir')) prepararUnir(p);
  if (p.tipo === 'sopa_letras' && $('qSopa')) prepararSopa(p);
  if (p.tipo === 'ordenar_frase' && $('qFichas')) prepararOrdenar(p);
  $('qPista').onclick = () => { $('qFeedback').innerHTML = `<div class="feedback info pista">💡 ${esc(p.pista)}</div>`; };
  $('qSiguiente').onclick = () => { Q.i += 1; if (Q.i < Q.preguntas.length) pintarPregunta(); else final(); };
}

function responder(p, resp, boton, ganchos = {}) {
  const fb = $('qFeedback');
  Q.intento += 1;
  const ok = ganchos.ok !== undefined ? ganchos.ok : esCorrecta(p, resp);
  if (Q.test && Q.intento === 1) anotarTest(p, ok); // cuenta el primer intento
  if (ok) {
    Sonidos.acierto();
    const pts = Q.intento === 1 ? 1 : 0.5;
    Q.puntos += pts; Q.detalle.push({ ok: true, intento: Q.intento });
    if (boton) boton.classList.add('bien');
    fb.innerHTML = `<div class="feedback bien">${Q.intento === 1 ? '¡Muy bien! 🎉' : '¡Ahora sí! Bien corregido 👏'}</div>`
      + (p.explicacion ? `<div class="feedback info">${esc(p.explicacion)}</div>` : '');
    terminarPregunta();
  } else if (Q.intento < 2) {
    Sonidos.fallo();
    if (boton) { boton.classList.add('mal'); boton.disabled = true; }
    fb.innerHTML = `<div class="feedback mal">${ganchos.textoFallo || 'Casi…'} ¡Tienes una segunda oportunidad! 💪</div>${p.pista ? `<div class="feedback info pista">💡 ${esc(p.pista)}</div>` : ''}`;
    if ($('qResp')) { $('qResp').select(); }
    if (ganchos.fallo1) ganchos.fallo1();
  } else {
    if (ganchos.fallo2) ganchos.fallo2();
    Sonidos.fallo();
    if (boton) boton.classList.add('mal');
    document.querySelectorAll('.opcion').forEach((b) => { if (p.opciones[Number(b.dataset.op)] === p.respuesta_correcta) b.classList.add('bien'); });
    Q.detalle.push({ ok: false });
    fb.innerHTML = `<div class="feedback mal">${ganchos.textoSolucion || `La respuesta correcta es: <b>${esc(p.respuesta_correcta)}</b>`}</div>
      <div class="feedback info"><b>¿Por qué?</b> ${esc(p.explicacion || '')}</div>`;
    terminarPregunta();
  }
}
function terminarPregunta() {
  document.querySelectorAll('.opcion, .juego-zona button').forEach((b) => { b.disabled = true; });
  if ($('qComprobar')) { $('qComprobar').disabled = true; $('qResp').disabled = true; }
  const p = Q.preguntas[Q.i];
  if (p.mates) {
    $('qFeedback').insertAdjacentHTML('beforeend', '<button class="btn sec" id="qPasos" style="margin-top:12px">👣 Verlo paso a paso</button>');
    $('qPasos').onclick = () => verPasos(explicacionDe(p));
  }
  $('qPista').hidden = true;
  $('qSiguiente').hidden = false;
  $('qSiguiente').textContent = Q.i + 1 < Q.preguntas.length ? 'Siguiente ➜' : 'Ver mi nota 🏁';
  $('qSiguiente').focus();
}

// ---- Juegos ----
const COLORES = ['#e6194b', '#3cb44b', '#4363d8', '#f58231', '#911eb4', '#008080', '#9a6324'];

function prepararUnir(p) {
  const zona = $('qUnir'); const svg = zona.querySelector('svg');
  const uniones = new Map(); // izquierda -> derecha (índice original)
  let sel = null;
  const btnL = (j) => zona.querySelector(`[data-l="${j}"]`);
  const btnR = (o) => zona.querySelector(`[data-r="${o}"]`);
  const dibujar = (estado = {}) => {
    const caja = zona.getBoundingClientRect();
    svg.setAttribute('width', caja.width); svg.setAttribute('height', caja.height);
    svg.innerHTML = [...uniones.entries()].map(([l, r], k) => {
      const a = btnL(l).getBoundingClientRect(); const b = btnR(r).getBoundingClientRect();
      const color = estado[l] === true ? '#1b9a5b' : estado[l] === false ? '#c0392b' : COLORES[l % COLORES.length];
      return `<line x1="${a.right - caja.left}" y1="${a.top + a.height / 2 - caja.top}" x2="${b.left - caja.left}" y2="${b.top + b.height / 2 - caja.top}" stroke="${color}" stroke-width="4" stroke-linecap="round"/>`;
    }).join('');
    zona.querySelectorAll('.pieza').forEach((b) => b.classList.remove('elegida', 'unida'));
    uniones.forEach((r, l) => { btnL(l).classList.add('unida'); btnR(r).classList.add('unida'); });
    if (sel !== null) btnL(sel).classList.add('elegida');
    $('qComprobarJuego').disabled = uniones.size !== p.pares.length;
  };
  zona.querySelectorAll('[data-l]').forEach((b) => { b.onclick = () => { const j = Number(b.dataset.l); if (uniones.has(j)) uniones.delete(j); sel = j; dibujar(); }; });
  zona.querySelectorAll('[data-r]').forEach((b) => {
    b.onclick = () => {
      if (sel === null) return;
      const o = Number(b.dataset.r);
      for (const [l, r] of uniones) if (r === o) uniones.delete(l);
      uniones.set(sel, o); sel = null; dibujar();
    };
  });
  window.addEventListener('resize', () => dibujar(), { once: true });
  dibujar();
  $('qComprobarJuego').onclick = () => {
    const estado = {}; let bien = 0;
    uniones.forEach((r, l) => { estado[l] = r === l; if (r === l) bien++; });
    const ok = bien === p.pares.length;
    responder(p, null, null, {
      ok,
      textoFallo: `Has unido bien ${bien} de ${p.pares.length}.`,
      fallo1: () => { dibujar(estado); setTimeout(() => { uniones.forEach((r, l) => { if (r !== l) uniones.delete(l); }); dibujar(); }, 1300); },
      fallo2: () => { uniones.clear(); p.pares.forEach((_, j) => uniones.set(j, j)); const e = {}; p.pares.forEach((_, j) => { e[j] = true; }); dibujar(e); },
      textoSolucion: 'Así quedan bien unidas 👆',
    });
    if (ok) dibujar(estado);
  };
}

function prepararOrdenar(p) {
  const montada = []; const fichas = $('qFichas'); const zona = $('qMontada');
  const pintar = () => {
    zona.innerHTML = montada.length ? montada.map((j, k) => `<button class="pieza puesta" data-k="${k}">${esc(p.desordenadas[j])}</button>`).join('') : '<span class="nota">Pulsa las palabras en orden…</span>';
    fichas.querySelectorAll('[data-j]').forEach((b) => { b.hidden = montada.includes(Number(b.dataset.j)); });
    zona.querySelectorAll('[data-k]').forEach((b) => { b.onclick = () => { montada.splice(Number(b.dataset.k), 1); pintar(); }; });
    $('qComprobarJuego').disabled = montada.length !== p.desordenadas.length;
  };
  fichas.querySelectorAll('[data-j]').forEach((b) => { b.onclick = () => { montada.push(Number(b.dataset.j)); pintar(); }; });
  $('qComprobarJuego').onclick = () => {
    const frase = montada.map((j) => p.desordenadas[j]).join(' ');
    responder(p, frase, null, {
      textoFallo: 'El orden no es correcto.',
      fallo1: () => { montada.length = 0; pintar(); },
      textoSolucion: `La frase es: <b>${esc(p.respuesta_correcta)}</b>`,
    });
  };
}

function prepararSopa(p) {
  const tabla = $('qSopa'); let inicio = null; const encontradas = new Set();
  const celda = (y, x) => tabla.querySelector(`td[data-y="${y}"][data-x="${x}"]`);
  const marcar = (u, clase) => { for (let i = 0; i < u.palabra.length; i++) { const c = celda(u.y + u.dy * i, u.x + u.dx * i); if (c) c.classList.add(clase); } };
  tabla.querySelectorAll('td').forEach((td) => {
    td.onclick = () => {
      if (Q.terminada) return;
      const y = Number(td.dataset.y); const x = Number(td.dataset.x);
      if (!inicio) { inicio = { y, x }; td.classList.add('inicio'); return; }
      celda(inicio.y, inicio.x).classList.remove('inicio');
      const u = p.ubicaciones.find((v) => !encontradas.has(v.palabra) && (
        (v.y === inicio.y && v.x === inicio.x && v.y + v.dy * (v.palabra.length - 1) === y && v.x + v.dx * (v.palabra.length - 1) === x)
        || (v.y === y && v.x === x && v.y + v.dy * (v.palabra.length - 1) === inicio.y && v.x + v.dx * (v.palabra.length - 1) === inicio.x)));
      inicio = null;
      if (u) {
        encontradas.add(u.palabra); marcar(u, 'hallada'); Sonidos.acierto();
        const li = $('qSopaLista').querySelector(`[data-w="${CSS.escape(u.palabra)}"]`); if (li) li.classList.add('tachada');
        if (encontradas.size === p.ubicaciones.length) { Q.terminada = true; Q.intento = 0; responder(p, null, null, { ok: true }); }
      } else { Sonidos.fallo(); }
    };
  });
  $('qRendirse').onclick = () => {
    Q.terminada = true; Q.intento = 1;
    p.ubicaciones.filter((u) => !encontradas.has(u.palabra)).forEach((u) => marcar(u, 'solucion'));
    responder(p, null, null, { ok: false, textoSolucion: `Te faltaban ${p.ubicaciones.length - encontradas.size} palabras: están marcadas en naranja.` });
  };
}

// ---- Pronunciación (inglés) ----
function vozInglesa() {
  const voces = speechSynthesis.getVoices();
  return voces.find((v) => /en[-_]GB/i.test(v.lang)) || voces.find((v) => /^en/i.test(v.lang));
}
function decir(texto, lento) {
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(texto);
  const v = vozInglesa(); if (v) u.voice = v;
  u.lang = v ? v.lang : 'en-GB';
  u.rate = lento ? 0.7 : 0.9;
  speechSynthesis.speak(u);
}
function prepararPronunciacion(p) {
  let veces = 0; let url = null;
  $('qOir').onclick = () => { decir(p.enunciado, veces++ % 2 === 1); };
  $('qGrabar').onclick = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream); const trozos = [];
      rec.ondataavailable = (e) => trozos.push(e.data);
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        if (url) URL.revokeObjectURL(url);
        url = URL.createObjectURL(new Blob(trozos, { type: rec.mimeType }));
        $('qMiVoz').disabled = false; $('qAuto').hidden = false;
        $('qGrabar').textContent = '🎙️ Grabarme otra vez'; $('qGrabar').disabled = false;
        new Audio(url).play();
      };
      const segundos = Math.min(8, 2 + Math.ceil(p.enunciado.split(/\s+/).length * 0.6));
      $('qGrabar').textContent = `🔴 Grabando… (${segundos} s)`; $('qGrabar').disabled = true;
      rec.start(); setTimeout(() => rec.state === 'recording' && rec.stop(), segundos * 1000);
    } catch (e) {
      $('qFeedback').innerHTML = '<div class="feedback mal">No puedo usar el micrófono. Revisa que esté conectado y permitido en Windows.</div>';
      $('qAuto').hidden = false;
    }
  };
  $('qMiVoz').onclick = () => url && new Audio(url).play();
  $('qSi').onclick = () => { $('qAuto').hidden = true; $('qGrabar').disabled = true; responder(p, p.respuesta_correcta); };
  $('qNo').onclick = () => {
    Q.intento += 1;
    if (Q.intento < 2) {
      Sonidos.fallo();
      $('qFeedback').innerHTML = '<div class="feedback mal">¡Otra vez! Escucha despacio y repite 💪</div>';
      decir(p.enunciado, true);
    } else {
      Sonidos.fallo(); Q.detalle.push({ ok: false });
      $('qAuto').hidden = true; $('qGrabar').disabled = true;
      $('qFeedback').innerHTML = `<div class="feedback info">Escúchala despacio: se dice así 👇 ${p.explicacion ? '<br>' + esc(p.explicacion) : ''}</div>`;
      decir(p.enunciado, true);
      terminarPregunta();
    }
  };
}

async function final() {
  const total = Q.preguntas.length;
  const nota = Math.round((Q.puntos / total) * 100) / 10;
  const aciertos = Q.detalle.filter((d) => d.ok).length;
  $('quizProgreso').firstElementChild.style.width = '100%';
  const bien = nota >= 5;
  if (bien) Sonidos.bloqueBien(); else Sonidos.bloqueMal();
  const premios = (S.perfil.premios || []).filter((x) => nota >= x.minimo).sort((a, b) => b.minimo - a.minimo);
  const premio = premios[0];
  const sig = (S.perfil.premios || []).filter((x) => nota < x.minimo).sort((a, b) => a.minimo - b.minimo)[0];
  if (Q.mates) await api.mates.anotar({ perfilId: S.perfil.id, ...Q.mates, bien: Q.detalle.filter((d) => d.ok && d.intento === 1).length, total });
  else await api.materiales.resultado(Q.test ? Q.test.id : S.material.id, { nota, aciertos, total });
  $('quizCaja').innerHTML = `<div class="final">
    <div class="grande-emoji">${nota >= 9 ? '🏆' : nota >= 7 ? '🌟' : nota >= 5 ? '👍' : '💪'}</div>
    <div class="nota-final">${nota.toString().replace('.', ',')}</div>
    <p><b>${aciertos} de ${total}</b> bien. ${nota >= 9 ? '¡Espectacular!' : nota >= 7 ? '¡Muy buen trabajo!' : nota >= 5 ? '¡Aprobado! Sigue así.' : `No pasa nada: ${Q.mates ? 'mira cómo se hace paso a paso' : 'repasa el resumen'} y vuelve a intentarlo.`}</p>
    ${premio ? `<div class="premio">🎁 ¡Has conseguido un premio!<br><b>${esc(premio.premio)}</b><br><small>Enséñaselo a tus padres.</small></div>`
    : sig ? `<div class="premio">🎯 Con un <b>${sig.minimo}</b> conseguirías: <b>${esc(sig.premio)}</b>. ¡Inténtalo otra vez!</div>` : ''}
    ${Q.test ? revisionTest() : ''}
    <div class="botones" style="justify-content:center"><button class="btn sec" id="qRepetir">${Q.test ? '✅ Otro test' : Q.mates ? '🔁 Otros ejercicios' : '🔁 Repetir'}</button><button class="btn" id="qVolver">Volver</button></div></div>`;
  $('qRepetir').onclick = async () => {
    if (Q.mates) { practicarMates(Q.mates.tema, Q.mates.nivel, Q.mates.cuantos); return; }
    if (!Q.test) { empezarQuiz(Q.preguntas, true); return; }
    const id = Q.test.id; await refrescarMaterial(id); mostrar('principal');
    abrirTest(S.materiales.find((x) => x.id === id));
  };
  $('qVolver').onclick = async () => { if (Q.mates) { abrirMates(); return; } if (Q.test) await refrescarMaterial(Q.test.id); else await cargarMateriales(); mostrar('principal'); };
}

speechSynthesis.getVoices();
iniciar();

// ======================= VÍDEOS DE ESTUDIO =======================
const duracionTxt = (s) => `${Math.floor((s || 0) / 60)}:${String(Math.round((s || 0) % 60)).padStart(2, '0')}`;
const NOMBRE_VOZ = { piper: 'la voz gratis incluida en la app (funciona sin Internet)', google: 'una voz de Google (más natural; usa su clave)' };
function pintarNotaVoz() {
  const motor = (S.acceso && S.acceso.vozVideo) || 'piper';
  $('notaVozVideo').textContent = `Voz: ${NOMBRE_VOZ[motor] || NOMBRE_VOZ.piper}. Los padres la pueden cambiar en ⚙ Ajustes → Voz de los vídeos. Hacer el vídeo tarda uno o dos minutos.`;
}
api.onVideoProgreso((p) => { if (p && p.texto && !$('cargando').hidden) $('cargandoTexto').textContent = `🎬 ${p.texto}`; });

async function pintarVideo(m, muestra) {
  const esVideo = !!m && m.tipo === 'video';
  $('videoCaja').hidden = !esVideo; $('btnMP4').hidden = !esVideo || muestra; $('videoIndice').hidden = true;
  const pl = $('videoPlayer');
  if (!esVideo) { pl.pause(); pl.removeAttribute('src'); pl.removeAttribute('poster'); pl.load(); return; }
  const v = await api.materiales.video(m.id).catch(() => null);
  if (S.material !== m) return;
  if (!v) { $('videoCaja').hidden = true; $('btnMP4').hidden = true; return; }
  if (v.portada) pl.poster = v.portada; else pl.removeAttribute('poster');
  pl.src = v.url;
  const caps = (m.datos.video && m.datos.video.capitulos) || []; // los vídeos de antes no lo tienen
  $('videoIndice').hidden = !caps.length;
  const ol = $('videoIndice').querySelector('ol');
  ol.innerHTML = caps.map((c) => `<li><button data-t="${Number(c.t)}"><b>${duracionTxt(c.t)}</b> ${esc(c.titulo)}</button></li>`).join('');
  ol.querySelectorAll('button').forEach((b) => { b.onclick = () => { pl.currentTime = Number(b.dataset.t) + 0.3; pl.play().catch(() => {}); }; });
}

async function abrirVoz() {
  const v = await api.voz.get();
  const c = modal(`<h2>🎬 Voz de los vídeos</h2>
    <label class="voz-opcion"><input type="radio" name="vMotor" value="piper" ${v.motor !== 'google' ? 'checked' : ''}> <b>Voz incluida (gratis, sin Internet)</b> ${v.incluida ? '' : '<small class="error">— no se encuentra en esta instalación</small>'}<br>
      <small>Voz de mujer en español de España. Se entiende bien, aunque suena algo menos natural.</small></label>
    <label class="voz-opcion"><input type="radio" name="vMotor" value="google" ${v.motor === 'google' ? 'checked' : ''}> <b>Voz de Google (más natural)</b><br>
      <small>Necesita Internet y una clave de Google Cloud con la API «Cloud Text-to-Speech» activada. Google regala 1 millón de letras al mes (un vídeo de 6 minutos usa unas 5.000). Después cuesta unos 30 $ por millón de letras (Chirp 3 HD) o 16 $ (Neural2).</small></label>
    <div id="vGoogle">
      <label>Voz<select id="vVoz">${v.voces.map((x) => `<option value="${esc(x.id)}" ${x.id === v.vozGoogle ? 'selected' : ''}>${esc(x.nombre)}</option>`).join('')}</select></label>
      <label>Clave de Google ${v.hayClave ? '<small>(guardada)</small>' : ''}<input type="password" id="vClave" placeholder="${v.hayClave ? 'Solo si quieres cambiarla' : 'AIza...'}"></label>
      <p class="nota">Se consigue en console.cloud.google.com → APIs y servicios → Credenciales → Crear clave de API (activa antes «Cloud Text-to-Speech API»). Se guarda cifrada en este ordenador.
      Letras usadas este mes con Google: <b>${Number(v.usoMes || 0).toLocaleString('es-ES')}</b>.</p>
    </div>
    <div class="fila"><button class="btn sec" id="vProbar">▶ Probar la voz</button> <span class="nota" id="vEstado"></span></div>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Volver</button><button class="btn" id="mSi">Guardar</button></div>`);
  const motor = () => c.querySelector('input[name=vMotor]:checked').value;
  const pintar = () => { c.querySelector('#vGoogle').hidden = motor() !== 'google'; };
  c.querySelectorAll('input[name=vMotor]').forEach((r) => { r.onchange = pintar; }); pintar();
  c.querySelector('#mNo').onclick = () => abrirAjustes();
  c.querySelector('#vProbar').onclick = async () => {
    c.querySelector('#mErr').textContent = ''; c.querySelector('#vEstado').textContent = 'Preparando…';
    try {
      const r = await api.voz.probar({ motor: motor(), vozGoogle: c.querySelector('#vVoz').value, clave: c.querySelector('#vClave').value });
      const bytes = Uint8Array.from(atob(r.wav), (ch) => ch.charCodeAt(0));
      const audio = new Audio(URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' })));
      await audio.play();
      c.querySelector('#vEstado').textContent = r.aviso || '🔊 ¿Se oye bien?';
    } catch (e) { c.querySelector('#vEstado').textContent = ''; c.querySelector('#mErr').textContent = msgError(e); }
  };
  c.querySelector('#mSi').onclick = async () => {
    try {
      await api.voz.guardar({ motor: motor(), vozGoogle: c.querySelector('#vVoz').value, clave: c.querySelector('#vClave').value });
      S.acceso = await api.acceso.estado();
      if (S.pestana === 'video') pintarNotaVoz();
      abrirAjustes();
    } catch (e) { c.querySelector('#mErr').textContent = msgError(e); }
  };
}

// ======================= CON MI CLAUDE PRO (copiar y pegar, sin API) =======================
// La app no toca la app de Claude: copia las instrucciones, abre Claude y la carpeta de
// los apuntes; la persona pega, envía y copia la respuesta, que aquí se convierte en material.
async function abrirPro(pedido, alTerminar) {
  $('genError').textContent = '';
  let p;
  $('cargandoTexto').textContent = 'Preparando las instrucciones para Claude…'; $('cargando').hidden = false;
  try { p = await api.pro.preparar(pedido); } catch (e) { $('genError').textContent = msgError(e); return; } finally { $('cargando').hidden = true; }
  const n = p.archivos.length;
  const auto = ['test', 'examen', 'ejercicios', 'video', 'mates'].includes(pedido.tipo);
  const c = modal(`<h2>🤝 Con tu Claude Pro</h2>
    <ol class="pasos-pro">
      <li><b>✅ Ya he copiado las instrucciones</b> (${p.letras.toLocaleString('es-ES')} letras). <button class="btn sec peq" id="pCopiar">📋 Copiar otra vez</button></li>
      <li>Abre Claude: <button class="btn peq" id="pApp">🖥 App de Claude</button> <button class="btn sec peq" id="pWeb">🌐 claude.ai</button><br>
        <small>Empieza un chat nuevo y pulsa <b>Ctrl+V</b> para pegar las instrucciones.</small></li>
      <li>${n ? `Arrastra al chat ${n === 1 ? 'este archivo' : `estos ${n} archivos`}: <button class="btn sec peq" id="pCarpeta">📂 Abrir la carpeta</button><br><small>${p.archivos.map(esc).join(' · ')}</small>` : 'No hay archivos que adjuntar: los apuntes ya van dentro de las instrucciones.'}</li>
      <li>Pulsa <b>Enviar</b> y espera a que Claude termine. Después pulsa el botón <b>Copiar</b> que aparece debajo de su respuesta.</li>
      <li>${auto ? 'Vuelve a EstudIA: la respuesta entra sola. Si no, pulsa ' : ''}<button class="btn verde" id="pPegar">📋 Pegar la respuesta de Claude</button>
        <details id="pManual"><summary>o pégala aquí a mano</summary><textarea id="pTexto" rows="6" placeholder="Pega aquí la respuesta de Claude (Ctrl+V)"></textarea>
        <button class="btn sec peq" id="pUsar">Usar este texto</button></details></li>
    </ol>
    <p class="nota">No gasta saldo de la API: cuenta en el uso de tu plan de Claude.</p>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cerrar</button></div>`);
  const err = (e) => { c.querySelector('#mErr').textContent = msgError(e); };
  c.querySelector('#pCopiar').onclick = () => api.pro.copiar(p.id).then(() => { c.querySelector('#pCopiar').textContent = '✅ Copiado'; }, err);
  c.querySelector('#pApp').onclick = () => api.pro.abrirClaude('app').catch(err);
  c.querySelector('#pWeb').onclick = () => api.pro.abrirClaude('web').catch(err);
  if (c.querySelector('#pCarpeta')) c.querySelector('#pCarpeta').onclick = () => api.pro.carpeta(p.id).catch(err);
  c.querySelector('#mNo').onclick = cerrarModal;
  let importando = false;
  const importar = async (texto) => {
    if (importando) return;
    importando = true;
    c.querySelector('#mErr').textContent = '';
    if (pedido.tipo === 'video') { $('cargandoTexto').textContent = '🎬 Montando el vídeo…'; $('cargando').hidden = false; $('modal').hidden = true; }
    try {
      const mat = await api.pro.importar({ id: p.id, texto });
      cerrarModal();
      await alTerminar(mat);
    } catch (e) { $('modal').hidden = false; err(e); } finally { importando = false; $('cargando').hidden = true; }
  };
  // Al volver de Claude con la respuesta copiada, se usa sin tener que pulsar nada.
  const boton = c.querySelector('#pPegar');
  const alVolver = async () => {
    if (!boton.isConnected) { window.removeEventListener('focus', alVolver); return; }
    if (!importando && await api.pro.hayRespuesta(p.id)) importar(await api.pro.portapapeles());
  };
  if (auto) window.addEventListener('focus', alVolver);
  c.querySelector('#pPegar').onclick = async () => importar(await api.pro.portapapeles());
  c.querySelector('#pUsar').onclick = () => importar(c.querySelector('#pTexto').value);
}

// ======================= TEST ONLINE =======================
// Un banco de preguntas por tema: el alumno entrena solo y la app recuerda qué falla.
async function refrescarMaterial(id) {
  await cargarMateriales();
  const m = S.materiales.find((x) => x.id === id);
  if (m && S.material && S.material.id === id) S.material = m;
}

function abrirTest(m) {
  const preguntas = m.datos.preguntas || [];
  const r = Entrenar.resumen(preguntas, m.progreso);
  const pc = (n) => `${(n / r.total) * 100}%`;
  const cant = [10, 20, 30].filter((n) => n < r.total);
  const c = modal(`<h2>✅ ${esc(m.datos.titulo)}</h2>
    <div class="avance"><i class="dominada" style="width:${pc(r.dominada)}"></i><i class="casi" style="width:${pc(r.casi)}"></i><i class="fallada" style="width:${pc(r.fallada)}"></i></div>
    <p class="leyenda"><span class="dominada">${r.dominada} sabidas</span> <span class="casi">${r.casi} casi</span> <span class="fallada">${r.fallada} por repasar</span> <span class="nueva">${r.nueva} sin hacer</span></p>
    <label class="modo-test"><input type="radio" name="tModo" value="practicar" checked> <b>💪 Practicar</b><small>Te corrige al momento y te explica cada fallo. Salen primero las que fallaste y las nuevas.</small></label>
    <label class="modo-test"><input type="radio" name="tModo" value="examen"> <b>📝 Examen</b><small>Sin ayudas. La nota y las explicaciones salen al final.</small></label>
    <label class="modo-test"><input type="radio" name="tModo" value="fallos" ${r.fallada ? '' : 'disabled'}> <b>🔁 Repasar mis fallos</b><small>${r.fallada ? `Solo las ${r.fallada} que tienes por repasar.` : 'Ahora mismo no tienes ninguna por repasar.'}</small></label>
    <label>Cuántas preguntas<select id="tNum">${cant.map((n) => `<option value="${n}">${n}</option>`).join('')}<option value="0">Todas (${r.total})</option></select></label>
    <div class="acciones"><button class="btn sec" id="tImprimir">🖨 Imprimir</button><span class="sep"></span>
      <button class="btn sec" id="mNo">Cerrar</button><button class="btn verde" id="mSi">¡Empezar!</button></div>`);
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#tImprimir').onclick = () => abrirImprimir(m);
  c.querySelector('#mSi').onclick = () => {
    const modo = c.querySelector('input[name=tModo]:checked').value;
    const idx = Entrenar.elegir(preguntas, m.progreso, { modo, cuantas: Number(c.querySelector('#tNum').value) });
    cerrarModal();
    empezarQuiz(idx.map((i) => ({ ...Entrenar.conOpcionesMezcladas(preguntas[i]), indice: i })), false, { id: m.id, modo });
  };
}

function anotarTest(p, ok) { api.materiales.respuesta(Q.test.id, p.indice, ok).catch(() => {}); }

// Modo examen: se puede ir atrás y cambiar la respuesta; se corrige al entregar.
function pintarPreguntaExamen() {
  const p = Q.preguntas[Q.i]; const ultima = Q.i + 1 === Q.preguntas.length;
  const hechas = () => Q.preguntas.filter((_, i) => Q.elegidas[i] != null).length;
  const barra = () => { $('quizProgreso').firstElementChild.style.width = `${(hechas() / Q.preguntas.length) * 100}%`; };
  barra();
  $('quizCaja').innerHTML = `<div class="num">Pregunta ${Q.i + 1} de ${Q.preguntas.length}</div>
    <div class="enunciado">${esc(p.enunciado)}</div>
    ${p.opciones.map((o, j) => `<button class="opcion ${Q.elegidas[Q.i] === o ? 'elegida' : ''}" data-op="${j}">${String.fromCharCode(65 + j)}) ${esc(o)}</button>`).join('')}
    <div id="qFeedback"></div>
    <div class="botones"><button class="btn sec" id="qAnterior" ${Q.i ? '' : 'disabled'}>⬅ Anterior</button><span class="sep"></span>
      <button class="btn ${ultima ? 'verde' : ''}" id="qSiguiente">${ultima ? 'Entregar 🏁' : 'Siguiente ➜'}</button></div>`;
  $('quizCaja').querySelectorAll('.opcion').forEach((b) => {
    b.onclick = () => {
      Q.elegidas[Q.i] = p.opciones[Number(b.dataset.op)]; barra();
      $('quizCaja').querySelectorAll('.opcion').forEach((x) => x.classList.toggle('elegida', x === b));
    };
  });
  $('qAnterior').onclick = () => { Q.i -= 1; pintarPregunta(); };
  let avisado = false;
  $('qSiguiente').onclick = () => {
    if (!ultima) { Q.i += 1; pintarPregunta(); return; }
    const faltan = Q.preguntas.length - hechas();
    if (faltan && !avisado) {
      avisado = true;
      $('qFeedback').innerHTML = `<div class="feedback info">Te ${faltan === 1 ? 'queda 1 pregunta' : `quedan ${faltan} preguntas`} sin contestar. Puedes volver atrás o pulsar otra vez «Entregar».</div>`;
      return;
    }
    entregarExamen();
  };
}

function entregarExamen() {
  Q.puntos = 0;
  Q.detalle = Q.preguntas.map((p, i) => {
    const ok = Q.elegidas[i] === p.respuesta_correcta;
    if (ok) Q.puntos += 1;
    anotarTest(p, ok);
    return { ok };
  });
  final();
}

// Al terminar: las falladas, con la respuesta buena y su explicación.
function revisionTest() {
  const malas = Q.preguntas.map((p, i) => ({ p, i })).filter(({ i }) => !Q.detalle[i].ok);
  if (!malas.length) return '';
  const examen = Q.test.modo === 'examen';
  return `<div class="revision"><h2>Repasa ${malas.length === 1 ? 'esta pregunta' : `estas ${malas.length} preguntas`}</h2>${malas.map(({ p, i }) => `<div class="fallo"><b>${esc(p.enunciado)}</b>
    ${examen ? `<div class="mala">✖ ${Q.elegidas[i] == null ? 'Sin contestar' : esc(Q.elegidas[i])}</div>` : ''}<div class="buena">✔ ${esc(p.respuesta_correcta)}</div>
    ${p.explicacion ? `<small>${esc(p.explicacion)}</small>` : ''}</div>`).join('')}</div>`;
}

// ---------- Imprimir ----------
function abrirImprimir(m) {
  const preguntas = m.datos.preguntas || [];
  const esTest = m.tipo === 'test';
  const fallos = esTest ? Entrenar.resumen(preguntas, m.progreso).fallada : 0;
  const cant = esTest ? [10, 20, 30].filter((n) => n < preguntas.length) : [];
  const c = modal(`<h2>🖨 Imprimir</h2><p><b>${esc(m.datos.titulo)}</b></p>
    ${esTest ? `<label>Qué preguntas<select id="iCuales">${cant.map((n) => `<option value="${n}">${n} al azar</option>`).join('')}<option value="0">Todas (${preguntas.length})</option>${fallos ? `<option value="fallos">Solo las que tengo por repasar (${fallos})</option>` : ''}</select></label>
    <label class="opcion-check"><input type="checkbox" id="iDos" checked> Dos columnas <small>(ahorra papel)</small></label>` : ''}
    ${preguntas.length ? `<label class="opcion-check"><input type="checkbox" id="iSol" ${$('expSol').checked ? 'checked' : ''}> Con las soluciones <small>(en una hoja aparte, al final)</small></label>` : ''}
    <label class="opcion-check"><input type="checkbox" id="iColor" ${$('expColor').checked ? 'checked' : ''}> En color</label>
    <p class="error" id="mErr"></p>
    <div class="acciones"><button class="btn sec" id="mNo">Cancelar</button><button class="btn sec" id="iPDF">⬇ Guardar en PDF</button><button class="btn" id="mSi">🖨 Imprimir</button></div>`);
  const marcado = (id) => !!(c.querySelector(id) || {}).checked;
  const pedido = () => {
    const v = esTest ? c.querySelector('#iCuales').value : '0';
    const indices = v === '0' ? null : Entrenar.elegir(preguntas, m.progreso, v === 'fallos' ? { modo: 'fallos', cuantas: 0 } : { modo: 'examen', cuantas: Number(v) });
    return { materialId: m.id, color: marcado('#iColor'), conSoluciones: marcado('#iSol'), dosColumnas: marcado('#iDos'), indices };
  };
  const hacer = async (fn) => { try { if (await fn()) cerrarModal(); } catch (e) { c.querySelector('#mErr').textContent = msgError(e); } };
  c.querySelector('#mNo').onclick = cerrarModal;
  c.querySelector('#mSi').onclick = () => hacer(() => api.imprimir(pedido()));
  c.querySelector('#iPDF').onclick = () => hacer(() => api.exportar({ ...pedido(), formato: 'pdf' }));
}
