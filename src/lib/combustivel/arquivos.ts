// PDF do financeiro e planilhas .xlsx geradas no navegador.
// @ts-nocheck
import { dataBr } from '@/lib/combustivel/consumo';
import { plural, porCentro, soma } from '@/lib/combustivel/financeiro';
import { NOME_SISTEMA, reais } from '@/lib/combustivel/tipos';
import { MARCA } from '@/lib/marca';

export async function salvarArquivo(filename, blob) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
}

let pdfP = null;

export const carregarPdf = () =>
  (pdfP ??= new Promise((ok, erro) => {
    if (window.jspdf) return ok(window.jspdf.jsPDF);
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js';
    s.onload = () => ok(window.jspdf.jsPDF);
    s.onerror = () => {
      pdfP = null;
      erro(new Error('Sem internet para gerar o PDF. Tente de novo.'));
    };
    document.head.appendChild(s);
  }));

export async function pdfConsolidado({ sistema, q, linhas, complemento, em = null as string | null }) {
  const JsPDF = await carregarPdf();
  const doc = new JsPDF({
    unit: 'mm',
    format: 'a4',
  });
  const azul = [39, 76, 135],
    x = 20,
    w = 170,
    col = 112;
  try {
    const p = doc.getImageProperties(MARCA.logo);
    const h = 16;
    doc.addImage(MARCA.logo, 'PNG', x, 14, (h * p.width) / p.height, h);
  } catch {}
  doc
    .setFont('helvetica', 'bold')
    .setFontSize(16)
    .setTextColor(...azul)
    .text(`Consolidado de abastecimento - ${NOME_SISTEMA[sistema]}`, x, 44);
  doc
    .setFont('helvetica', 'normal')
    .setFontSize(10.5)
    .setTextColor(90)
    .text(
      complemento ? 'Complemento: somente lançamentos aprovados depois do primeiro envio' : 'Para pagamento pelo financeiro',
      x,
      50.5,
    );
  let y = 60;
  const linha = (a, b, o = {}) => {
    if (o.fundo) doc.setFillColor(221, 235, 247).rect(x, y, w, 9, 'F');
    doc
      .setDrawColor(190)
      .setLineWidth(0.2)
      .rect(x, y, col, 9)
      .rect(x + col, y, w - col, 9);
    doc
      .setFont('helvetica', o.forte ? 'bold' : 'normal')
      .setFontSize(11.5)
      .setTextColor(25)
      .text(a, x + 3, y + 6.1);
    doc.text(b, o.dir ? x + w - 3 : x + col + 3, y + 6.1, {
      align: o.dir ? 'right' : 'left',
    });
    y += 9;
  };
  linha('Sistema de abastecimento', NOME_SISTEMA[sistema], {
    fundo: true,
  });
  linha('Vencimento', dataBr(q.venc), {
    fundo: true,
    forte: true,
  });
  linha('Abastecimentos', `${dataBr(q.ini)} a ${dataBr(q.fim)}`, {
    fundo: true,
  });
  linha('Faturamento', [...new Set(linhas.map((l) => l.faturamento).filter(Boolean))].join(', ') || '-', {
    fundo: true,
  });
  y += 7;
  linha('CENTRO DE CUSTO', 'Soma de VALOR TOTAL', {
    fundo: true,
    forte: true,
  });
  for (const [c, t] of porCentro(linhas))
    linha(c, reais(t).replace(/\u00a0/g, ' '), {
      dir: true,
    });
  linha('Total Geral', reais(soma(linhas)).replace(/\u00a0/g, ' '), {
    fundo: true,
    forte: true,
    dir: true,
  });
  doc
    .setFont('helvetica', 'normal')
    .setFontSize(9)
    .setTextColor(110)
    .text(
      `${plural(linhas.length, 'lançamento aprovado', 'lançamentos aprovados')}. Gerado em ${(em ? new Date(em) : new Date()).toLocaleString('pt-BR').slice(0, 17)} pelo ${MARCA.sistema}.`,
      x,
      y + 8,
    );
  return doc.output('blob');
}

export // ---------- excel (.xlsx) sem biblioteca ----------
function gerarXlsx(abas) {
  const enc = new TextEncoder(),
    arqs = [];
  const esc = (t) =>
    String(t)
      .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  const col = (i) => (i > 25 ? String.fromCharCode(64 + Math.floor(i / 26)) : '') + String.fromCharCode(65 + (i % 26));
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
    NS = 'http://schemas.openxmlformats.org/';
  const cel = (v, ref, est) =>
    v == null || v === ''
      ? ''
      : v instanceof Date
        ? `<c r="${ref}" s="2"><v>${Math.round(v.getTime() / 864e5) + 25569}</v></c>`
        : typeof v === 'number'
          ? `<c r="${ref}"${est ? ` s="${est}"` : ''}><v>${v}</v></c>`
          : `<c r="${ref}" t="inlineStr"${est === 1 ? ' s="1"' : ''}><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
  abas.forEach((a, n) => {
    const larg = a.colunas.map((c, i) =>
      Math.min(48, Math.max(c.length, ...a.linhas.map((l) => (l[i] instanceof Date ? 10 : String(l[i] ?? '').length))) + 3),
    );
    const linha = (l, i, est) =>
      `<row r="${i}">${l.map((v, j) => cel(v, col(j) + i, est ?? (a.moeda?.includes(j) ? 3 : 0))).join('')}</row>`;
    arqs.push([
      `xl/worksheets/sheet${n + 1}.xml`,
      `${X}<worksheet xmlns="${NS}spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${larg.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${linha(a.colunas, 1, 1)}${a.linhas.map((l, i) => linha(l, i + 2)).join('')}</sheetData><autoFilter ref="A1:${col(a.colunas.length - 1)}${a.linhas.length + 1}"/></worksheet>`,
    ]);
  });
  arqs.unshift(
    [
      '[Content_Types].xml',
      `${X}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${abas.map((_, n) => `<Override PartName="/xl/worksheets/sheet${n + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`,
    ],
    [
      '_rels/.rels',
      `${X}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `${X}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${abas.map((a, n) => `<sheet name="${esc(a.nome)}" sheetId="${n + 1}" r:id="rId${n + 1}"/>`).join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `${X}<Relationships xmlns="${NS}package/2006/relationships">${abas.map((_, n) => `<Relationship Id="rId${n + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${n + 1}.xml"/>`).join('')}<Relationship Id="rId${abas.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      'xl/styles.xml',
      `${X}<styleSheet xmlns="${NS}spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/><numFmt numFmtId="165" formatCode="&quot;R$&quot;\\ #,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF274C87"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="4"><xf xfId="0"/><xf xfId="0" fontId="1" fillId="2" applyFont="1" applyFill="1"/><xf xfId="0" numFmtId="164" applyNumberFormat="1"/><xf xfId="0" numFmtId="165" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`,
    ],
  );
  const tab = Array.from(
    {
      length: 256,
    },
    (_, n) => {
      for (let k = 0; k < 8; k++) n = n & 1 ? 3988292384 ^ (n >>> 1) : n >>> 1;
      return n >>> 0;
    },
  );
  const crc = (b) => {
    let c = 4294967295;
    for (const x of b) c = tab[(c ^ x) & 255] ^ (c >>> 8);
    return (c ^ 4294967295) >>> 0;
  };
  const num = (...p) => {
    const b = new Uint8Array(p.reduce((s, [t]) => s + t, 0)),
      d = new DataView(b.buffer);
    let o = 0;
    for (const [t, v] of p) {
      t === 4 ? d.setUint32(o, v, true) : d.setUint16(o, v, true);
      o += t;
    }
    return b;
  };
  const partes = [],
    central = [];
  let pos = 0;
  for (const [nome, txt] of arqs) {
    const n = enc.encode(nome),
      b = enc.encode(txt),
      c = crc(b),
      meio = [
        [2, 20],
        [2, 2048],
        [2, 0],
        [2, 0],
        [2, 23713],
        [4, c],
        [4, b.length],
        [4, b.length],
        [2, n.length],
        [2, 0],
      ];
    const cab = num([4, 67324752], ...meio);
    partes.push(cab, n, b);
    central.push(num([4, 33639248], [2, 20], ...meio, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]), n);
    pos += cab.length + n.length + b.length;
  }
  const tam = central.reduce((s, x) => s + x.length, 0);
  return new Blob(
    [...partes, ...central, num([4, 101010256], [2, 0], [2, 0], [2, arqs.length], [2, arqs.length], [4, tam], [4, pos], [2, 0])],
    {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  );
}

export const diaXl = (d) => (d ? new Date(d.slice(0, 10) + 'T00:00:00Z') : null);
