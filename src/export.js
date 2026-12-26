// Exportación A4 a PDF (motor de impresión de Chromium) y a Word (.docx).
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Footer, PageBreak,
  Table, TableRow, TableCell, WidthType, BorderStyle, ShadingType, ImageRun,
} = require('docx');
const Render = require('../renderer/render.js');

const A4 = { width: 11906, height: 16838 }; // en twips

async function exportarPDF(BrowserWindow, mat, opciones, destino) {
  const html = Render.documentoImpresion(mat, opciones);
  const tmp = path.join(os.tmpdir(), `estudia-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await win.loadFile(tmp);
    const pdf = await win.webContents.printToPDF({
      pageSize: 'A4', printBackground: true, preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<span></span>',
      footerTemplate: `<div style="font-size:8px;width:100%;text-align:center;color:#777">${Render.SELLO} · <span class="pageNumber"></span>/<span class="totalPages"></span></div>`,
    });
    fs.writeFileSync(destino, pdf);
  } finally {
    win.destroy();
    fs.rmSync(tmp, { force: true });
  }
  return destino;
}

// Abre la ventana de impresión de Windows. Devuelve false si se cancela.
async function imprimir(BrowserWindow, mat, opciones) {
  const tmp = path.join(os.tmpdir(), `estudia-imprimir-${Date.now()}.html`);
  fs.writeFileSync(tmp, Render.documentoImpresion(mat, opciones), 'utf8');
  const win = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
  try {
    await win.loadFile(tmp);
    return await new Promise((ok, mal) => {
      win.webContents.print({ silent: false, printBackground: true, color: opciones.color !== false, pageSize: 'A4' }, (hecho, motivo) => {
        if (hecho) ok(true);
        else if (/cancel/i.test(motivo || '')) ok(false);
        else mal(new Error('No se ha podido imprimir. Comprueba que la impresora está encendida y conectada, o guarda el PDF e imprímelo desde ahí.'));
      });
    });
  } finally {
    win.destroy();
    fs.rmSync(tmp, { force: true });
  }
}

// Markdown (resúmenes y esquemas nuevos) → párrafos y tablas de Word, con
// títulos, negritas, cursivas, listas anidadas, tablas y recuadros «Recuerda».
function markdownADocx(md, { t, AZUL, VERDE, NARANJA, color }) {
  const { marked } = require('marked');
  const fuera = [];
  const inline = (tokens, o = {}) => (tokens || []).flatMap((tk) => {
    switch (tk.type) {
      case 'strong': return inline(tk.tokens, { ...o, bold: true });
      case 'em': return inline(tk.tokens, { ...o, italics: true });
      case 'del': return inline(tk.tokens, { ...o, strike: true });
      case 'codespan': return [t(tk.text, { ...o, font: 'Consolas' })];
      case 'br': return [t('', { ...o, break: 1 })];
      case 'link': return inline(tk.tokens, o);
      case 'text': return tk.tokens ? inline(tk.tokens, o) : [t(decodificar(tk.text), o)];
      case 'escape': return [t(tk.text, o)];
      default: return [t(decodificar(tk.raw || tk.text || ''), o)];
    }
  });
  const tam = { size: 22 };
  const bloque = (tk, nivelLista = 0, dentroCita = false) => {
    const cita = dentroCita ? { shading: color ? { fill: 'FFF6E5', type: ShadingType.CLEAR, color: 'auto' } : undefined, border: { left: { style: BorderStyle.SINGLE, size: 18, color: NARANJA, space: 6 } }, indent: { left: 200 } } : {};
    switch (tk.type) {
      case 'heading': {
        const conf = tk.depth <= 2 ? { heading: HeadingLevel.HEADING_2, size: 28, color: AZUL, before: 240 } : tk.depth === 3 ? { heading: HeadingLevel.HEADING_3, size: 24, color: VERDE, before: 180 } : { heading: HeadingLevel.HEADING_4, size: 22, color: AZUL, before: 120 };
        fuera.push(new Paragraph({ heading: conf.heading, spacing: { before: conf.before, after: 80 }, keepNext: true, children: inline(tk.tokens, { bold: true, size: conf.size, color: conf.color }) }));
        break;
      }
      case 'paragraph': fuera.push(new Paragraph({ spacing: { after: 100 }, ...cita, children: inline(tk.tokens, tam) })); break;
      case 'text': fuera.push(new Paragraph({ spacing: { after: 60 }, ...cita, children: inline(tk.tokens || [{ type: 'text', text: tk.text }], tam) })); break;
      case 'list':
        tk.items.forEach((it, n) => {
          const hijosItem = it.tokens || [];
          const primero = hijosItem.find((x) => x.type === 'text' || x.type === 'paragraph');
          const marca = tk.ordered ? [t(`${(Number(tk.start) || 1) + n}. `, tam)] : [];
          fuera.push(new Paragraph({ ...(tk.ordered ? { indent: { left: 360 * (nivelLista + 1), hanging: 260 } } : { bullet: { level: Math.min(nivelLista, 8) } }), spacing: { after: 40 }, ...cita,
            children: [...marca, ...inline(primero ? (primero.tokens || [{ type: 'text', text: primero.text }]) : [], tam)] }));
          hijosItem.filter((x) => x !== primero).forEach((x) => bloque(x, nivelLista + 1, dentroCita));
        });
        break;
      case 'table': {
        const borde = { style: BorderStyle.SINGLE, size: 6, color: color ? '9FB8EF' : '000000' };
        const bordes = { top: borde, bottom: borde, left: borde, right: borde };
        const celda = (c, cab) => new TableCell({ borders: bordes, margins: { top: 60, bottom: 60, left: 100, right: 100 },
          shading: cab && color ? { fill: 'EEF3FF', type: ShadingType.CLEAR, color: 'auto' } : undefined,
          children: [new Paragraph({ children: inline(c.tokens, { size: 20, bold: cab || undefined }) })] });
        fuera.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: [
          new TableRow({ tableHeader: true, children: tk.header.map((c) => celda(c, true)) }),
          ...tk.rows.map((r) => new TableRow({ children: r.map((c) => celda(c, false)) })),
        ] }), new Paragraph({ spacing: { after: 60 }, children: [] }));
        break;
      }
      case 'blockquote': (tk.tokens || []).forEach((x) => bloque(x, nivelLista, true)); break;
      case 'hr': fuera.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: 'BBBBBB', space: 4 } }, children: [] })); break;
      case 'code': fuera.push(new Paragraph({ children: [t(tk.text, { font: 'Consolas', size: 20 })] })); break;
      case 'space': break;
      default: if (tk.text) fuera.push(new Paragraph({ children: [t(decodificar(tk.text), tam)] }));
    }
  };
  marked.lexer(String(md || '')).forEach((tk) => bloque(tk));
  return fuera;
}
function decodificar(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

function construirDocx(mat, opciones = {}) {
  const d = mat.datos || mat;
  const color = opciones.color !== false;
  const AZUL = color ? '2457C5' : '000000';
  const NARANJA = color ? 'E0731A' : '000000';
  const VERDE = color ? '1B7A4B' : '000000';
  const t = (text, o = {}) => new TextRun({ text: String(text || ''), font: 'Segoe UI', ...o });
  const h = (text) => new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 240, after: 120 }, children: [t(text, { bold: true, size: 28, color: AZUL })] });
  const p = (text, o = {}) => new Paragraph({ spacing: { after: 100 }, children: [t(text, { size: 22, ...o })] });
  const bullet = (text, level = 0, o = {}) => new Paragraph({ bullet: { level }, children: [t(text, { size: 22, ...o })] });
  const parrafos = (txt) => String(txt || '').split(/\n+/).filter((x) => x.trim()).map((x) => p(x.trim()));

  const nombres = { resumen: 'RESUMEN', esquema: 'ESQUEMA', ejercicios: 'HOJA DE EJERCICIOS', examen: 'EXAMEN', test: 'TEST', paginas: 'PÁGINAS DEL LIBRO' };
  const hijos = [
    new Paragraph({ children: [t(`${nombres[mat.tipo] || 'MATERIAL'}${d.materia ? ' · ' + d.materia.toUpperCase() : ''}`, { bold: true, size: 20, color: NARANJA })] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [t(d.titulo || 'Material de estudio', { bold: true, size: 40, color: AZUL })] }),
  ];
  if (opciones.alumno) hijos.push(p(`Alumno/a: ${opciones.alumno}${d.nivel ? '   ·   ' + d.nivel : ''}`, { size: 20 }));
  if (mat.tipo === 'examen' || mat.tipo === 'test') hijos.push(p('Fecha: ______________      Nota: ________', { size: 20 }));
  hijos.push(...parrafos(d.introduccion));
  // Páginas del libro capturadas: una imagen por página, al ancho de la hoja.
  if (mat.tipo === 'paginas') {
    (d.paginas || []).forEach((pg, i) => {
      if (i) hijos.push(new Paragraph({ children: [new PageBreak()] }));
      hijos.push(p(`${i + 1}. ${pg.nombre}`, { size: 18, color: '666666' }));
      const m = String(pg.src || '').match(/^data:image\/(png|jpeg);base64,(.+)$/);
      if (!m) { hijos.push(p('(imagen no disponible)')); return; }
      const ancho = 640; const alto = Math.round(ancho * ((pg.alto || 3) / (pg.ancho || 4)));
      const f = alto > 900 ? 900 / alto : 1;
      hijos.push(new Paragraph({ alignment: AlignmentType.CENTER, children: [new ImageRun({ type: m[1] === 'png' ? 'png' : 'jpg', data: Buffer.from(m[2], 'base64'), transformation: { width: Math.round(ancho * f), height: Math.round(alto * f) } })] }));
    });
  }
  const conPreguntas = mat.tipo === 'examen' || mat.tipo === 'ejercicios' || mat.tipo === 'test';
  if ((d.lo_mas_importante || []).length && (!conPreguntas || (opciones.conSoluciones && mat.tipo !== 'test'))) {
    // Recuadro naranja (tabla de una celda) con lo esencial del tema.
    const borde = { style: BorderStyle.SINGLE, size: 18, color: NARANJA };
    hijos.push(new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [new TableRow({ children: [new TableCell({
        borders: { top: borde, bottom: borde, left: borde, right: borde },
        shading: color ? { fill: 'FFF6E8', type: ShadingType.CLEAR, color: 'auto' } : undefined,
        margins: { top: 100, bottom: 100, left: 160, right: 160 },
        children: [p('★ Lo más importante', { bold: true, color: NARANJA, size: 26 }), ...d.lo_mas_importante.map((x) => bullet(x, 0, { bold: true }))],
      })] })],
    }), new Paragraph({ text: '' }));
  }

  if (d.contenido_markdown) hijos.push(...markdownADocx(d.contenido_markdown, { t, AZUL, VERDE, NARANJA, color }));

  for (const s of d.secciones || []) {
    hijos.push(h(s.titulo), ...parrafos(s.texto));
    if ((s.puntos_clave || []).length) {
      hijos.push(p('Para recordar:', { bold: true, color: NARANJA }));
      s.puntos_clave.forEach((x) => hijos.push(bullet(x)));
    }
  }
  if ((d.esquema || []).length) {
    hijos.push(h('Esquema'));
    for (const e of d.esquema) {
      hijos.push(bullet(e.idea, 0, { bold: true, color: VERDE }));
      (e.subideas || []).forEach((s) => hijos.push(bullet(s, 1)));
    }
  }
  if ((d.vocabulario || []).length) {
    hijos.push(h('Vocabulario'));
    d.vocabulario.forEach((v) => hijos.push(new Paragraph({ children: [t(v.termino + ': ', { bold: true, size: 22 }), t(v.definicion, { size: 22 })] })));
  }
  const preguntas = d.preguntas || [];
  if (preguntas.length) {
    hijos.push(h(mat.tipo === 'mates' ? 'Ahora tú: problemas parecidos' : mat.tipo === 'resumen' ? 'Repaso rápido' : mat.tipo === 'examen' || mat.tipo === 'test' ? 'Preguntas' : 'Ejercicios'));
    preguntas.forEach((q, i) => {
      const enun = q.tipo === 'pronunciacion' ? `Lee en voz alta: "${q.enunciado}"${q.pista ? ' (' + q.pista + ')' : ''}` : q.enunciado;
      hijos.push(new Paragraph({ spacing: { before: 160 }, keepNext: true, children: [t(`${i + 1}. `, { bold: true, size: 22, color: AZUL }), t(enun, { bold: true, size: 22 })] }));
      if (q.tipo === 'opcion_multiple' || q.tipo === 'verdadero_falso') {
        (q.opciones || []).forEach((o, j) => hijos.push(p(`   ☐ ${String.fromCharCode(97 + j)}) ${o}`)));
      } else if (q.tipo === 'unir' && q.pares) {
        const orden = q.ordenDerecha || q.pares.map((_, j) => j);
        const sinBorde = { top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' }, right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' } };
        const celda = (txt, w, o = {}) => new TableCell({ width: { size: w, type: WidthType.PERCENTAGE }, borders: sinBorde, children: [new Paragraph({ children: [t(txt, { size: 22, ...o })] })] });
        hijos.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: q.pares.map((par, j) => new TableRow({ children: [
          celda(`${j + 1}. ${par.izquierda}`, 32, { bold: true }), celda('●', 4, { color: AZUL }), celda('', 14), celda('●', 4, { color: AZUL }),
          celda(`${String.fromCharCode(97 + j)}) ${q.pares[orden[j]].derecha}`, 46),
        ] })) }));
      } else if (q.tipo === 'sopa_letras' && q.cuadricula) {
        const borde = { style: BorderStyle.SINGLE, size: 4, color: color ? 'B9C6E6' : '000000' };
        hijos.push(new Table({ rows: q.cuadricula.map((fila) => new TableRow({ children: [...fila].map((c) => new TableCell({
          width: { size: 420, type: WidthType.DXA }, borders: { top: borde, bottom: borde, left: borde, right: borde },
          children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ text: c, font: 'Consolas', bold: true, size: 24 })] })],
        })) })) }));
        hijos.push(p(`Palabras: ${(q.palabras || []).map((w) => '☐ ' + w).join('   ')}`, { bold: true }));
      } else if (q.tipo === 'completar_palabra' && q.mascara) {
        hijos.push(p(`      ${[...q.mascara].map((c) => (c === '_' ? '__' : c)).join(' ')}`, { size: 32, bold: true }));
      } else if (q.tipo === 'ordenar_frase' && q.desordenadas) {
        hijos.push(p(`   ${q.desordenadas.map((w) => `[ ${w} ]`).join('  ')}`, { bold: true }));
        hijos.push(p('_______________________________________________________________'));
      } else if (q.tipo !== 'pronunciacion') {
        hijos.push(p('_______________________________________________________________'));
      }
    });
    if (opciones.conSoluciones) {
      hijos.push(new Paragraph({ children: [new PageBreak()] }), h('Soluciones'));
      preguntas.forEach((q, i) => hijos.push(new Paragraph({ spacing: { after: 80 }, children: [
        t(`${i + 1}. ${mat.tipo === 'test' ? Render.letraSolucion(q) : ''}${q.respuesta_correcta}`, { bold: true, size: 20 }),
        t(q.explicacion ? ` — ${q.explicacion}` : '', { size: 20 }),
      ] })));
    }
  }
  if (d.consejo_final) hijos.push(new Paragraph({ spacing: { before: 240 }, children: [t('Consejo: ', { bold: true, color: VERDE, size: 22 }), t(d.consejo_final, { size: 22 })] }));
  if (opciones.modoMuestra) hijos.push(p('VERSIÓN DE MUESTRA', { bold: true, size: 32, color: color ? 'C00000' : '000000' }));

  return new Document({
    creator: Render.SELLO,
    title: d.titulo || 'Material de estudio',
    sections: [{
      properties: { page: { size: A4, margin: { top: 900, bottom: 900, left: 850, right: 850 } } },
      footers: { default: new Footer({ children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [t(Render.SELLO, { size: 16, color: '777777' })] })] }) },
      children: hijos,
    }],
  });
}

async function exportarDOCX(mat, opciones, destino) {
  const buf = await Packer.toBuffer(construirDocx(mat, opciones));
  fs.writeFileSync(destino, buf);
  return destino;
}

module.exports = { imprimir, exportarPDF, exportarDOCX, construirDocx, markdownADocx };
