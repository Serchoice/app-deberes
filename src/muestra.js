// Modo muestra: solo un trozo del material (y con marca de agua), sin preguntas.
function recortarMuestra(d) {
  const parte = (arr, min = 1) => (arr || []).slice(0, Math.max(min, Math.ceil((arr || []).length / 3)));
  const secs = parte(d.secciones).map((x) => ({ ...x }));
  if (secs.length) {
    const u = secs[secs.length - 1];
    const t = String(u.texto || '');
    u.texto = t.length > 200 ? `${t.slice(0, Math.ceil(t.length / 2)).replace(/\s+\S*$/, '')}…` : t;
    u.puntos_clave = (u.puntos_clave || []).slice(0, 1);
  }
  return {
    ...d, secciones: secs, esquema: parte(d.esquema), vocabulario: (d.vocabulario || []).slice(0, 2),
    lo_mas_importante: (d.lo_mas_importante || []).slice(0, 2), preguntas: [], consejo_final: '', muestra: true,
  };
}

module.exports = { recortarMuestra };
