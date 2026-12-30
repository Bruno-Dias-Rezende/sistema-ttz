// Linha da visão comb_v_planilha no formato das telas (data e hora de Brasília/Belém, UTC−3).
import type { LinhaPlanilha } from './tipos';

export function linhaPlanilha(l: Record<string, unknown>): LinhaPlanilha {
  const d = new Date(new Date(String(l.quando)).getTime() - 3 * 36e5).toISOString();
  return { ...l, data: d.slice(0, 10), hora: d.slice(11, 16) } as unknown as LinhaPlanilha;
}
