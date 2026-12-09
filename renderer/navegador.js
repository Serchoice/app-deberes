const $ = (id) => document.getElementById(id);
const aviso = (t, error) => {
  const a = $('aviso');
  a.textContent = t; a.style.background = error ? '#c0392b' : '#1b7a4b'; a.style.display = 'block';
  clearTimeout(aviso.t); aviso.t = setTimeout(() => { a.style.display = 'none'; }, 6000);
};
['atras', 'adelante', 'recargar', 'inicio'].forEach((id) => { $(id).onclick = () => window.nav.ir(id); });
$('url').addEventListener('keydown', (e) => { if (e.key === 'Enter') window.nav.ir('url', $('url').value); });
async function importar(modo) {
  try {
    document.querySelectorAll('button.imp, #txtBtn').forEach((b) => { b.disabled = true; });
    aviso(modo === 'imagen' ? 'Capturando la página entera…' : 'Importando…');
    const r = await window.nav.importar(modo);
    if (r) aviso(`Añadida: ${r.nombre}. ${r.aviso || 'Pasa a la página siguiente y vuelve a importar si quieres más.'}`);
  } catch (e) { aviso(String(e.message || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, ''), true); }
  document.querySelectorAll('button.imp, #txtBtn').forEach((b) => { b.disabled = false; });
}
$('pdfBtn').onclick = () => importar('pdf');
$('imgBtn').onclick = () => importar('imagen');
$('txtBtn').onclick = () => importar('texto');
$('salirBtn').onclick = async () => { await window.nav.cerrarSesion(); aviso('Sesión cerrada en este equipo.'); };
window.nav.onEstado((s) => {
  $('url').value = s.url; $('atras').disabled = !s.atras; $('adelante').disabled = !s.adelante;
});
