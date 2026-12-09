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
  let md = d.contenido_markdown;
  if (md) {
    // Formato nuevo (Markdown): solo el primer tercio de los apartados, y el último a medias.
    const bloques = md.split(/\n(?=## )/);
    const n = Math.max(1, Math.ceil(bloques.length / 3));
    const ult = bloques[n - 1]; const lineas = ult.split('\n');
    bloques[n - 1] = lineas.length > 4 ? `${lineas.slice(0, Math.ceil(lineas.length / 2)).join('\n')}\n\n…` : ult;
    md = bloques.slice(0, n).join('\n');
  }
  return {
    ...d, ...(md ? { contenido_markdown: md } : {}), secciones: secs, esquema: parte(d.esquema), vocabulario: (d.vocabulario || []).slice(0, 2),
    lo_mas_importante: (d.lo_mas_importante || []).slice(0, 2), preguntas: [], consejo_final: '', muestra: true,
  };
}

module.exports = { recortarMuestra };
