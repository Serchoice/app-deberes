// Exportación A4 a PDF (motor de impresión de Chromium) y a Word (.docx).
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  Document, Packer, Paragraph, TextRun, HeadingLevel, AlignmentType, Footer, PageBreak,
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

  const nombres = { resumen: 'RESUMEN', esquema: 'ESQUEMA', ejercicios: 'HOJA DE EJERCICIOS', examen: 'EXAMEN' };
  const hijos = [
    new Paragraph({ children: [t(`${nombres[mat.tipo] || 'MATERIAL'}${d.materia ? ' · ' + d.materia.toUpperCase() : ''}`, { bold: true, size: 20, color: NARANJA })] }),
    new Paragraph({ heading: HeadingLevel.HEADING_1, children: [t(d.titulo || 'Material de estudio', { bold: true, size: 40, color: AZUL })] }),
  ];
  if (opciones.alumno) hijos.push(p(`Alumno/a: ${opciones.alumno}${d.nivel ? '   ·   ' + d.nivel : ''}`, { size: 20 }));
  if (mat.tipo === 'examen') hijos.push(p('Fecha: ______________      Nota: ________', { size: 20 }));
  hijos.push(...parrafos(d.introduccion));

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
    hijos.push(h(mat.tipo === 'resumen' ? 'Repaso rápido' : mat.tipo === 'examen' ? 'Preguntas' : 'Ejercicios'));
    preguntas.forEach((q, i) => {
      const enun = q.tipo === 'pronunciacion' ? `Lee en voz alta: "${q.enunciado}"${q.pista ? ' (' + q.pista + ')' : ''}` : q.enunciado;
      hijos.push(new Paragraph({ spacing: { before: 160 }, keepNext: true, children: [t(`${i + 1}. `, { bold: true, size: 22, color: AZUL }), t(enun, { bold: true, size: 22 })] }));
      if (q.tipo === 'opcion_multiple' || q.tipo === 'verdadero_falso') {
        (q.opciones || []).forEach((o, j) => hijos.push(p(`   ☐ ${String.fromCharCode(97 + j)}) ${o}`)));
      } else if (q.tipo !== 'pronunciacion') {
        hijos.push(p('_______________________________________________________________'));
      }
    });
    if (opciones.conSoluciones) {
      hijos.push(new Paragraph({ children: [new PageBreak()] }), h('Soluciones'));
      preguntas.forEach((q, i) => hijos.push(new Paragraph({ spacing: { after: 80 }, children: [
        t(`${i + 1}. ${q.respuesta_correcta}`, { bold: true, size: 20 }),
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

module.exports = { exportarPDF, exportarDOCX, construirDocx };
