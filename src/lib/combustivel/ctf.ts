// Leitura e cruzamento do relatório do CTF (Abastecimentos > Por veículo, analítico).
// @ts-nocheck
import { dataBr } from '@/lib/combustivel/consumo';
import { semAcento, soma, vencDe } from '@/lib/combustivel/financeiro';
import { NOME_SISTEMA, numero } from '@/lib/combustivel/tipos';

// ---------- precos: subiu ou caiu ----------
// ---------- conferencia com o relatorio do CTF (Abastecimentos > Por veiculo, analitico) ----------
let xlsxP = null;

const carregarXlsx = () =>
  (xlsxP ??= new Promise((ok, erro) => {
    if (window.XLSX) return ok(window.XLSX);
    const s = document.createElement('script');
    s.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
    s.onload = () => ok(window.XLSX);
    s.onerror = () => {
      xlsxP = null;
      erro(new Error('Sem internet para ler o arquivo. Tente de novo.'));
    };
    document.head.appendChild(s);
  }));

const ITEM_CTF = (c) =>
  c === 'AR' ? 'arla' : /^(D|S)/.test(c) ? 'diesel_s10' : /^G/.test(c) ? 'gasolina' : /^(A|E)/.test(c) ? 'etanol' : 'outros';

const numBr = (x) =>
  typeof x === 'number'
    ? x
    : Number(
        String(x ?? '')
          .trim()
          .replace(/\.(?=\d{3}(\D|$))/g, '')
          .replace(',', '.'),
      );

const dataXl = (n) => new Date(Math.round((n - 25569) * 86400) * 1e3).toISOString();

export async function lerCtf(arquivo) {
  const X = await carregarXlsx();
  let linhas;
  try {
    const wb = X.read(await arquivo.arrayBuffer(), {
      type: 'array',
    });
    linhas = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], {
      header: 1,
      raw: true,
      defval: null,
    });
  } catch {
    throw new Error('Não consegui abrir este arquivo. Use o Excel como o portal do CTF gerou.');
  }
  const texto = linhas
    .slice(0, 14)
    .flat()
    .filter((x) => typeof x === 'string')
    .join(' | ');
  if (/consolidado/i.test(texto))
    throw new Error(
      'Este é o relatório Consolidado, com uma linha por placa. Tire o “Por veículo” (analítico), que traz um abastecimento por linha.',
    );
  const out = [];
  let placa = null,
    iPlaca = null,
    col = null;
  for (const r of linhas) {
    if (r[0] === 'ID' && r.includes('Placa')) {
      iPlaca = r.indexOf('Placa');
      col = null;
      continue;
    }
    if (iPlaca != null) {
      placa = String(r[iPlaca] ?? '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '');
      iPlaca = null;
      continue;
    }
    if (r[0] === 'Data/Hora') {
      col = Object.fromEntries(r.map((x, i) => [x, i]).filter(([x]) => x));
      continue;
    }
    // linha de subtotal ou resumo: acabou a lista desta placa
    if (typeof r[0] === 'string' && r[0].trim()) col = null;
    if (!col || typeof r[0] !== 'number' || r[0] < 36526 || r[col.Valor] == null) continue;
    const iso = dataXl(r[0]);
    out.push({
      id: `c${out.length}`,
      placa,
      data: iso.slice(0, 10),
      hora: iso.slice(11, 16),
      posto: String(r[col.Fantasia] ?? '').trim(),
      motorista: String(r[col.Apelido] ?? '').trim(),
      km: r[col['Odo/Hor']],
      item: ITEM_CTF(String(r[col.Comb] ?? '').trim()),
      litros: numBr(r[col.Vol]),
      preco: numBr(r[col['Valor/L']]),
      valor: numBr(r[col.Valor]),
      venc: typeof r[col['Débito']] === 'number' ? dataXl(r[col['Débito']]).slice(0, 10) : null,
    });
  }
  if (!out.length)
    throw new Error('Não achei abastecimentos neste arquivo. Tire no CTF: Relatórios → Abastecimentos → Por veículo.');
  const p = texto.match(/Per[ií]odo:\s*(\d\d)\/(\d\d)\/(\d{4})\s*-\s*(\d\d)\/(\d\d)\/(\d{4})/);
  const ds = out.map((x) => x.data).sort();
  return {
    linhas: out,
    ini: p ? `${p[3]}-${p[2]}-${p[1]}` : ds[0],
    fim: p ? `${p[6]}-${p[5]}-${p[4]}` : ds.at(-1),
  };
}

const tk = (s) =>
  semAcento(String(s))
    .toLowerCase()
    .split(/[^a-z]+/)
    .filter((x) => x.length > 2);
// KM do CTF aceita ate 6 numeros e as vezes traz a casa decimal junto: nao e diferenca

// KM do CTF aceita ate 6 numeros e as vezes traz a casa decimal junto: nao e diferenca
const kmIgual = (nosso, ctf) =>
  nosso == null || ctf == null
    ? nosso == null && ctf == null
    : Math.abs(nosso - ctf) < 1 ||
      Math.floor(ctf / 10) === Math.floor(nosso) ||
      (nosso > 999999 && Math.floor(nosso) % 1e6 === ctf);

export function cruzarCtf(rel, linhas) {
  const min = (x) => Date.parse(`${x.data}T${x.hora || '12:00'}:00Z`) / 6e4;
  const sis = linhas.filter((l) => l.status !== 'recusado' && l.data >= rel.ini && l.data <= rel.fim);
  const usados = new Set(),
    par = new Map();
  const casar = (lista, teste) => {
    for (const c of rel.linhas) {
      if (par.has(c.id)) continue;
      const op = lista
        .filter((l) => !usados.has(l.id) && l.placa === c.placa && (l.item === 'arla') === (c.item === 'arla') && teste(l, c))
        .sort(
          (a, b) =>
            Math.abs(a.valor_total - c.valor) - Math.abs(b.valor_total - c.valor) ||
            Math.abs(min(a) - min(c)) - Math.abs(min(b) - min(c)),
        )[0];
      if (op) {
        usados.add(op.id);
        par.set(c.id, op);
      }
    }
  };
  const ctf = sis.filter((l) => l.sistema_abastecimento === 'ctf'),
    outros = sis.filter((l) => l.sistema_abastecimento !== 'ctf');
  const igual = (l, c) => Math.abs(l.valor_total - c.valor) < 0.011;
  const perto = (n) => (l, c) => Math.abs(min(l) - min(c)) <= n;
  casar(ctf, (l, c) => igual(l, c) && perto(30)(l, c));
  casar(ctf, perto(30));
  casar(ctf, (l, c) => igual(l, c) && perto(4320)(l, c));
  casar(ctf, (l, c) => perto(180)(l, c) && Math.abs(l.valor_total - c.valor) < c.valor * 0.2);
  casar(outros, (l, c) => igual(l, c) && perto(4320)(l, c));
  const valor = [],
    detalhe = [];
  for (const c of rel.linhas) {
    const l = par.get(c.id);
    if (!l) continue;
    const dv = +(l.valor_total - c.valor).toFixed(2),
      dl = +(l.litros - c.litros).toFixed(2),
      d = [];
    if (Math.abs(dv) >= 0.01 || Math.abs(dl) >= 0.01)
      valor.push({
        c,
        l,
        dv,
        dl,
      });
    if (l.sistema_abastecimento !== 'ctf') d.push(['Sistema', NOME_SISTEMA[l.sistema_abastecimento] ?? 'não informado', 'CTF']);
    if (!perto(30)(l, c)) d.push(['Data e hora', `${dataBr(l.data)} ${l.hora}`, `${dataBr(c.data)} ${c.hora}`]);
    if (c.item !== 'arla' && !kmIgual(l.km, c.km))
      d.push(['KM', l.km == null ? 'sem KM' : numero(l.km), c.km == null ? 'sem KM' : numero(c.km)]);
    const a = tk(c.motorista),
      b = tk(l.motorista);
    if (a.length && !a.every((x) => b.includes(x))) d.push(['Motorista', l.motorista, c.motorista]);
    for (const [campo, nosso, deles] of d)
      detalhe.push({
        campo,
        nosso,
        deles,
        c,
        l,
      });
  }
  const rep = rel.linhas.filter(
    (c, i) =>
      rel.linhas.findIndex(
        (x) => x.placa === c.placa && x.item === c.item && x.valor === c.valor && x.data === c.data && x.litros === c.litros,
      ) !== i,
  );
  const vencs = [...new Set(rel.linhas.map((c) => c.venc).filter(Boolean))].sort().map((v) => ({
    v,
    c: rel.linhas.filter((x) => x.venc === v).reduce((s, x) => s + Math.round(x.valor * 100), 0) / 100,
    s: soma(ctf.filter((l) => vencDe(l) === v)),
  }));
  return {
    faltaSis: rel.linhas.filter((c) => !par.has(c.id)),
    faltaCtf: ctf.filter((l) => !usados.has(l.id)),
    valor,
    detalhe,
    rep,
    vencs,
    nCtf: rel.linhas.length,
    nSis: ctf.length,
    bateu: par.size - valor.length,
    totCtf: rel.linhas.reduce((s, c) => s + Math.round(c.valor * 100), 0) / 100,
    totSis: soma(ctf),
    pend: ctf.filter((l) => l.status === 'pendente').length,
  };
}
