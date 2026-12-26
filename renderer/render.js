// Convierte un material (JSON de la IA) en HTML. Se usa en la pantalla y para
// exportar a PDF A4. Funciona en el navegador (window.Render) y en Node.
(function (root) {
  const SELLO = 'EstudIA · Sello Sergio Moral';

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  function parrafos(t) {
    return String(t || '').split(/\n{1,}/).map((p) => p.trim()).filter(Boolean)
      .map((p) => `<p>${esc(p)}</p>`).join('');
  }

  // Markdown (resúmenes y esquemas nuevos) → HTML. El HTML que venga dentro se
  // muestra como texto (nunca se ejecuta) y los enlaces se quedan en texto.
  let mdInst = null;
  function mdAHtml(texto) {
    if (!mdInst) {
      const lib = (typeof window !== 'undefined' && window.marked) || (typeof require === 'function' ? require('marked') : null);
      const { Marked } = lib;
      mdInst = new Marked({ gfm: true, breaks: false });
      mdInst.use({ renderer: {
        html(t) { return esc(t.text || t.raw || ''); },
        link(t) { return this.parser.parseInline(t.tokens); },
        image(t) { return esc(t.text || ''); },
      } });
    }
    return mdInst.parse(String(texto || ''));
  }

  const NOMBRES = { resumen: 'Resumen', esquema: 'Esquema', ejercicios: 'Hoja de ejercicios', examen: 'Examen', test: 'Test', paginas: 'Páginas del libro', video: 'Vídeo para estudiar', mates: 'Problema explicado' };

  const ETIQ_JUEGO = { unir: '🔗 Unir', sopa_letras: '🔎 Sopa de letras', completar_palabra: '🔤 Completa la palabra', ordenar_frase: '🧩 Ordena la frase' };

  function juegoHTML(p) {
    if (p.tipo === 'unir') {
      const orden = p.ordenDerecha || p.pares.map((_, j) => j);
      return `<table class="unir">${p.pares.map((par, j) => `<tr><td class="izq">${j + 1}. ${esc(par.izquierda)}</td><td class="punto">●</td><td class="hueco-unir"></td>
        <td class="punto">●</td><td class="der">${String.fromCharCode(97 + j)}) ${esc(p.pares[orden[j]].derecha)}</td></tr>`).join('')}</table>`;
    }
    if (p.tipo === 'sopa_letras' && p.cuadricula) {
      return `<div class="sopa-caja"><table class="sopa">${p.cuadricula.map((f) => `<tr>${[...f].map((c) => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</table>
        <ul class="sopa-lista">${(p.palabras || []).map((w) => `<li><span class="casilla"></span> ${esc(w)}</li>`).join('')}</ul></div>`;
    }
    if (p.tipo === 'completar_palabra' && p.mascara) {
      return `<div class="mascara">${[...p.mascara].map((c) => (c === '_' ? '<span class="letra-hueco"></span>' : `<span class="letra">${esc(c)}</span>`)).join('')}</div>`;
    }
    if (p.tipo === 'ordenar_frase' && p.desordenadas) {
      return `<div class="fichas">${p.desordenadas.map((w) => `<span class="ficha">${esc(w)}</span>`).join('')}</div><div class="lineas"><div></div></div>`;
    }
    return '';
  }

  function preguntaHTML(p, i, conHueco) {
    let cuerpo = '';
    if (ETIQ_JUEGO[p.tipo]) {
      return `<li class="pregunta juego"><div class="enun"><span class="etiq-juego">${ETIQ_JUEGO[p.tipo]}</span> ${esc(p.enunciado)}</div>${juegoHTML(p)}</li>`;
    }
    if (p.tipo === 'opcion_multiple' || p.tipo === 'verdadero_falso') {
      cuerpo = `<ul class="opciones">${(p.opciones || []).map((o, j) =>
        `<li><span class="casilla"></span> ${String.fromCharCode(97 + j)}) ${esc(o)}</li>`).join('')}</ul>`;
    } else if (p.tipo === 'pronunciacion') {
      cuerpo = `<p class="pron">🔊 Lee en voz alta: <b>${esc(p.enunciado)}</b>${p.pista ? ` <i>(${esc(p.pista)})</i>` : ''}</p>`;
    } else if (p.mates) {
      cuerpo = '<div class="hueco-cuenta"></div>'; // espacio en blanco para hacer la cuenta
    } else if (conHueco) {
      cuerpo = '<div class="lineas"><div></div><div></div></div>';
    }
    const enun = p.tipo === 'pronunciacion' ? 'Pronunciación' : esc(p.enunciado);
    return `<li class="pregunta"><div class="enun">${enun}</div>${cuerpo}</li>`;
  }

  // En los tests la solución lleva también la letra de la opción.
  function letraSolucion(p) {
    const j = (p.opciones || []).indexOf(p.respuesta_correcta);
    return j >= 0 ? `${String.fromCharCode(97 + j)}) ` : '';
  }

  function solucionesHTML(preguntas, conLetra) {
    return `<section class="soluciones"><h2>Soluciones</h2><ol>${preguntas.map((p) =>
      `<li><b>${conLetra ? letraSolucion(p) : ''}${esc(p.respuesta_correcta)}</b>${p.explicacion ? ` — ${esc(p.explicacion)}` : ''}</li>`).join('')}</ol></section>`;
  }

  // opciones: { conSoluciones, alumno, modoMuestra }
  function materialHTML(mat, opciones = {}) {
    const d = mat.datos || mat;
    const tipo = mat.tipo || 'resumen';
    const partes = [];
    partes.push(`<header class="cab"><div><div class="tipo">${esc(NOMBRES[tipo] || 'Material')}${d.materia ? ' · ' + esc(d.materia) : ''}</div>
      <h1>${esc(d.titulo || 'Material de estudio')}</h1></div>
      <div class="datos">${opciones.alumno ? `Alumno/a: <b>${esc(opciones.alumno)}</b><br>` : ''}${d.nivel ? esc(d.nivel) + '<br>' : ''}
      ${tipo === 'examen' || tipo === 'test' ? 'Fecha: ____________<br>Nota: ______' : ''}</div></header>`);

    if (d.introduccion) partes.push(`<div class="intro">${parrafos(d.introduccion)}</div>`);

    // «Lo más importante»: en los exámenes y hojas de ejercicios impresas solo va
    // en la versión con soluciones (para no chivar respuestas).
    const conPreguntas = tipo === 'examen' || tipo === 'ejercicios' || tipo === 'test';
    if ((d.lo_mas_importante || []).length && (!conPreguntas || (opciones.conSoluciones && tipo !== 'test') || opciones.importante)) {
      partes.push(`<section class="importante"><h3>⭐ Lo más importante</h3><ul>${d.lo_mas_importante.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></section>`);
    }

    if (tipo === 'paginas') {
      partes.push(`<section class="paginas">${(d.paginas || []).map((p, i) => `<figure class="pagina-libro"><figcaption>${i + 1}. ${esc(p.nombre)}</figcaption>${p.src ? `<img src="${p.src}" alt="${esc(p.nombre)}">` : '<div class="sin-img">Cargando la imagen…</div>'}</figure>`).join('')}</section>`);
    }
    if (d.contenido_markdown) partes.push(`<section class="doc doc-${esc(tipo)}">${mdAHtml(d.contenido_markdown)}</section>`);

    for (const s of d.secciones || []) {
      partes.push(`<section class="seccion"><h2>${esc(s.titulo)}</h2>${parrafos(s.texto)}
        ${(s.puntos_clave || []).length ? `<div class="clave"><b>Para recordar</b><ul>${s.puntos_clave.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>` : ''}</section>`);
    }

    if ((d.esquema || []).length) {
      partes.push(`<section class="esquema"><h2>Esquema</h2><ul class="arbol">${d.esquema.map((e) =>
        `<li><span class="idea">${esc(e.idea)}</span>${(e.subideas || []).length ? `<ul>${e.subideas.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>` : ''}</li>`).join('')}</ul></section>`);
    }

    if ((d.vocabulario || []).length) {
      partes.push(`<section class="vocab"><h2>Vocabulario</h2><dl>${d.vocabulario.map((v) =>
        `<dt>${esc(v.termino)}</dt><dd>${esc(v.definicion)}</dd>`).join('')}</dl></section>`);
    }

    const preguntas = d.preguntas || [];
    if (preguntas.length) {
      const titulo = tipo === 'mates' ? 'Ahora tú: problemas parecidos' : tipo === 'resumen' ? 'Repaso rápido' : tipo === 'examen' || tipo === 'test' ? 'Preguntas' : 'Ejercicios';
      partes.push(`<section class="preguntas${opciones.dosColumnas || (preguntas.every((p) => p.mates && p.mates.expr)) ? ' dos-col' : ''}"><h2>${titulo}</h2><ol>${preguntas.map((p, i) => preguntaHTML(p, i, true)).join('')}</ol></section>`);
      if (opciones.conSoluciones) partes.push(solucionesHTML(preguntas, tipo === 'test'));
    }

    if (d.consejo_final) partes.push(`<div class="consejo">💡 ${esc(d.consejo_final)}</div>`);
    if (d.muestra) {
      partes.push('<div class="bloqueado">🔒 Esto es solo una parte del material (versión de muestra). Para verlo completo, descargarlo, enviarlo o hacer ejercicios, entra con la clave del programa.</div>');
      partes.unshift(`<div class="marca-agua" aria-hidden="true" style="background-image:url('${MARCA}')"></div>`);
    }
    if (opciones.modoMuestra || d.muestra) partes.push('<div class="muestra">VERSIÓN DE MUESTRA</div>');
    return partes.join('\n');
  }

  // Marca de agua repetida para el modo muestra.
  const MARCA = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="220"><text x="20" y="140" transform="rotate(-25 180 110)" font-family="Arial" font-size="30" font-weight="700" fill="rgba(200,0,0,0.13)">MUESTRA · EstudIA</text></svg>');
  const CSS_IMPRESION = `
    .hueco-cuenta { height: 34mm; }
    .pagina-libro { margin: 0 0 6mm; page-break-inside: avoid; break-inside: avoid; }
    .pagina-libro + .pagina-libro { page-break-before: always; break-before: page; }
    .pagina-libro figcaption { font-size: 9pt; color: #666; margin-bottom: 2mm; }
    .pagina-libro img { display: block; max-width: 100%; max-height: 250mm; margin: 0 auto; }
    @page { size: A4; margin: 16mm 15mm 18mm 15mm; }
    * { box-sizing: border-box; }
    body { font-family: "Segoe UI", Arial, sans-serif; font-size: 11.5pt; color: #1d2433; line-height: 1.45; margin: 0; }
    h1 { font-size: 20pt; margin: 2px 0 0; color: #2457c5; }
    h2 { font-size: 14pt; color: #2457c5; border-bottom: 2px solid #9fb8ef; padding-bottom: 2px; margin: 16px 0 8px; page-break-after: avoid; }
    .cab { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #2457c5; padding-bottom: 6px; margin-bottom: 10px; }
    .tipo { font-size: 10pt; text-transform: uppercase; letter-spacing: 1px; color: #e0731a; font-weight: 700; }
    .datos { font-size: 9.5pt; text-align: right; }
    .intro { background: #eef3ff; border-radius: 6px; padding: 6px 12px; }
    .doc h2 { font-size: 14pt; } .doc h3 { font-size: 12pt; color: #1b7a4b; margin: 12px 0 4px; page-break-after: avoid; } .doc h4 { font-size: 11pt; margin: 8px 0 2px; }
    .doc table { border-collapse: collapse; width: 100%; margin: 8px 0; font-size: 10.5pt; page-break-inside: avoid; }
    .doc th, .doc td { border: 1px solid #9fb8ef; padding: 4px 7px; vertical-align: top; text-align: left; }
    .doc th { background: #eef3ff; }
    .doc blockquote { margin: 8px 0; padding: 4px 12px; background: #fff6e5; border-left: 4px solid #e0a01a; page-break-inside: avoid; }
    .doc strong { color: #14306f; } .doc ul, .doc ol { margin: 4px 0 6px; padding-left: 22px; } .doc li { margin-bottom: 2px; }
    .doc-esquema > ul > li { font-weight: 600; } .doc-esquema ul ul li { font-weight: normal; }
    .clave { background: #fff6e5; border-left: 4px solid #e0a01a; padding: 4px 10px; margin: 6px 0; page-break-inside: avoid; }
    .clave ul { margin: 2px 0; }
    .arbol > li { margin-bottom: 6px; page-break-inside: avoid; }
    .idea { font-weight: 700; color: #1b7a4b; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 3px 12px; }
    dt { font-weight: 700; }
    dd { margin: 0; }
    .pregunta { margin-bottom: 10px; page-break-inside: avoid; }
    .enun { font-weight: 600; }
    .dos-col ol { columns: 2; column-gap: 9mm; margin-top: 0; padding-left: 20px; font-size: 10.5pt; } .dos-col .pregunta { break-inside: avoid; }
    .opciones { list-style: none; padding-left: 8px; margin: 4px 0; }
    .casilla { display: inline-block; width: 11px; height: 11px; border: 1.5px solid #333; border-radius: 2px; margin-right: 4px; vertical-align: -1px; }
    .lineas { width: 95%; } .lineas div { border-bottom: 1px dotted #777; height: 22px; }
    .soluciones { page-break-before: always; font-size: 10.5pt; }
    .etiq-juego { display: inline-block; background: #fff0d9; color: #b45a00; border-radius: 4px; padding: 0 5px; font-size: 9pt; margin-right: 4px; }
    table.unir { border-collapse: collapse; margin: 6px 0 4px 8px; width: 96%; }
    table.unir td { padding: 5px 4px; vertical-align: middle; }
    table.unir .izq { width: 32%; font-weight: 600; } table.unir .der { width: 48%; }
    table.unir .punto { width: 12px; color: #2457c5; font-size: 13pt; } table.unir .hueco-unir { width: 12%; }
    .sopa-caja { display: flex; gap: 18px; align-items: flex-start; margin: 6px 0 0 8px; }
    table.sopa { border-collapse: collapse; font-family: Consolas, "Courier New", monospace; font-size: 13pt; font-weight: 700; }
    table.sopa td { width: 22px; height: 22px; text-align: center; border: 1px solid #b9c6e6; }
    .sopa-lista { list-style: none; padding: 0; margin: 0; columns: 1; font-weight: 600; }
    .sopa-lista li { margin-bottom: 4px; }
    .mascara { margin: 8px 0 0 10px; display: flex; gap: 5px; }
    .mascara .letra, .mascara .letra-hueco { display: inline-block; width: 22px; height: 28px; text-align: center; font-size: 15pt; font-weight: 700; border-bottom: 2px solid #2457c5; }
    .fichas { display: flex; flex-wrap: wrap; gap: 6px; margin: 6px 0 4px 8px; }
    .ficha { border: 1.5px solid #2457c5; border-radius: 6px; padding: 2px 8px; font-weight: 600; }
    .importante { border: 2.5px solid #e0731a; background: #fff6e8; border-radius: 10px; padding: 6px 14px 4px; margin: 12px 0; page-break-inside: avoid; }
    .importante h3 { margin: 2px 0 4px; font-size: 13pt; color: #c25a00; }
    .importante ul { margin: 0 0 4px; padding-left: 20px; } .importante li { margin-bottom: 3px; font-weight: 600; }
    .marca-agua { position: fixed; inset: 0; pointer-events: none; }
    .bloqueado { margin-top: 14px; padding: 10px 14px; border: 2px solid #c0392b; border-radius: 8px; color: #c0392b; font-weight: 700; }
    .consejo { margin-top: 14px; padding: 8px 12px; border: 2px dashed #1b7a4b; border-radius: 8px; }
    .muestra { position: fixed; top: 45%; left: 10%; font-size: 60pt; color: rgba(200,0,0,.15); transform: rotate(-30deg); }
    .pie { position: fixed; bottom: -10mm; left: 0; right: 0; font-size: 8pt; color: #777; text-align: center; }
    body.bn, body.bn * { color: #000 !important; background: #fff !important; border-color: #000 !important; }
    body.bn .muestra { color: rgba(0,0,0,.15) !important; background: transparent !important; }
  `;

  function documentoImpresion(mat, opciones = {}) {
    return `<!DOCTYPE html><html lang="es"><head><meta charset="utf-8"><meta name="author" content="${SELLO}"><title>${esc((mat.datos || mat).titulo || 'Material')}</title>
      <style>${CSS_IMPRESION}</style></head>
      <body class="${opciones.color === false ? 'bn' : ''}">${materialHTML(mat, opciones)}</body></html>`;
  }

  const api = { mdAHtml, MARCA, materialHTML, documentoImpresion, letraSolucion, esc, SELLO, NOMBRES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Render = api;
})(this);
