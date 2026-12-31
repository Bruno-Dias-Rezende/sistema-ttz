// Histórico de fechamentos: junta os eventos (fechou, complemento, desfez) por vencimento e por mês do abastecimento.
import { mesDe } from './consumo';
import { INICIO_CONTROLE, quinzena } from './financeiro';
import type { Fechamento, LinhaPlanilha } from './tipos';

type Sis = Fechamento['sistema'];
export interface Lote {
  chave: string; sistema: Sis; venc: string; ini: string; fim: string; mes: string;
  eventos: Fechamento[]; validos: Fechamento[];          // validos = o que vale depois do último "desfez"
  valor: number; qtd: number; centros: [string, number][];
  falta: number; faltaQtd: number; pendentes: number;    // aprovado sem fechar e aguardando conferência
  hoje: number | null;                                   // soma atual dos mesmos lançamentos (null = alguma linha sumiu)
}
const cent = (n: number) => Math.round(Number(n) * 100);
const somar = (v: number[]) => v.reduce((s, x) => s + cent(x), 0) / 100;

export function somaCentros(ls: Lote[]): [string, number][] {
  const m = new Map<string, number>();
  for (const l of ls) for (const [c, v] of l.centros) m.set(c, (m.get(c) ?? 0) + cent(v));
  return [...m].map(([c, v]) => [c, v / 100] as [string, number]).sort((a, b) => b[1] - a[1]);
}

export function lotesDoHistorico(eventos: Fechamento[], linhas: LinhaPlanilha[]): Lote[] {
  const m = new Map<string, Lote>();
  const pega = (sistema: Sis, q: { ini: string; fim: string; venc: string }) => {
    const chave = `${sistema}|${q.venc}`;
    if (!m.has(chave)) m.set(chave, { chave, sistema, ...q, mes: mesDe(q.ini), eventos: [], validos: [], valor: 0, qtd: 0, centros: [], falta: 0, faltaQtd: 0, pendentes: 0, hoje: null });
    return m.get(chave)!;
  };
  for (const e of [...eventos].sort((a, b) => a.id - b.id)) {
    const x = pega(e.sistema, { ini: e.ini, fim: e.fim, venc: e.venc });
    x.eventos.push(e);
    if (e.acao === 'desfez') x.validos = []; else x.validos.push(e);
  }
  const valorDe = new Map(linhas.map((l) => [l.id, l.valor_total]));
  for (const x of m.values()) {
    x.valor = somar(x.validos.map((e) => e.valor));
    x.qtd = x.validos.reduce((s, e) => s + e.qtd, 0);
    x.centros = somaCentros(x.validos.map((e) => ({ centros: e.centros }) as Lote));
    const ids = x.validos.flatMap((e) => e.ids);
    x.hoje = ids.length && ids.every((i) => valorDe.has(i)) ? somar(ids.map((i) => valorDe.get(i)!)) : null;
  }
  const fechados = new Set([...m.values()].flatMap((x) => x.validos.flatMap((e) => e.ids)));
  for (const l of linhas) {
    const s = l.sistema_abastecimento as Sis | 'pix' | null;
    if ((s !== 'ctf' && s !== 'boleto') || l.data < INICIO_CONTROLE || fechados.has(l.id)) continue;
    const x = pega(s, quinzena(l.data));
    if (l.status === 'aprovado') { x.falta = (cent(x.falta) + cent(l.valor_total)) / 100; x.faltaQtd++; } else x.pendentes++;
  }
  return [...m.values()].sort((a, b) => b.venc.localeCompare(a.venc) || b.sistema.localeCompare(a.sistema));
}
