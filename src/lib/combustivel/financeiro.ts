// Vencimentos, somas e resumo do mês.
// @ts-nocheck
import { mediasMensais, mesAtual, mesDe, nomeMes } from '@/lib/combustivel/consumo';
import { NOME_SISTEMA, numero } from '@/lib/combustivel/tipos';

export const semAcento = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const ITENS = ['diesel_s10', 'gasolina', 'etanol', 'arla', 'outros'];

export const INICIO_CONTROLE = '2026-11-01';

let p2 = (n) => String(n).padStart(2, '0');

const ultimoDia = (ano, mes) => new Date(ano, mes, 0).getDate();

export function quinzena(data) {
  const [a, m, d] = data.split('-').map(Number),
    u = ultimoDia(a, m);
  if (d <= 15)
    return {
      ini: `${a}-${p2(m)}-01`,
      fim: `${a}-${p2(m)}-15`,
      venc: `${a}-${p2(m)}-${p2(Math.min(30, u))}`,
    };
  const [a2, m2] = m === 12 ? [a + 1, 1] : [a, m + 1];
  return {
    ini: `${a}-${p2(m)}-16`,
    fim: `${a}-${p2(m)}-${p2(u)}`,
    venc: `${a2}-${p2(m2)}-15`,
  };
}

export const vencDe = (l) =>
  l.sistema_abastecimento === 'ctf' || l.sistema_abastecimento === 'boleto' ? quinzena(l.data).venc : null;

export const hojeLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
};

export const diasAte = (d) => Math.round((Date.parse(d + 'T12:00:00Z') - Date.parse(hojeLocal() + 'T12:00:00Z')) / 864e5);

// O fechamento só abre nos 3 dias que terminam no vencimento (venc. 15: dias 13, 14 e 15).
// Aqui é só para a tela; quem trava de verdade é o banco (comb_marcar_envio, migração 0009).
export const DIAS_ANTES = 2;

export const liberaEm = (venc) => {
  const d = new Date(venc + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - DIAS_ANTES);
  return d.toISOString().slice(0, 10);
};

export const soma = (ls) => Math.round(ls.reduce((s, l) => s + Math.round(l.valor_total * 100), 0)) / 100;

export const plural = (n, um, varios) => `${numero(n)} ${n === 1 ? um : varios}`;

export function porCentro(ls) {
  const m = new Map();
  for (const l of ls) {
    const c = (l.centro_custo ?? 'Sem centro de custo').toUpperCase();
    m.set(c, [...(m.get(c) ?? []), l]);
  }
  return [...m].map(([c, x]) => [c, soma(x)]).sort((a, b) => b[1] - a[1]);
}

export const pct = (v, casas = 0) => `${v > 0 ? '+' : ''}${numero(v, casas)}%`;

const ufDe = (cidade) => (cidade ?? '').match(/ - ([A-Z]{2})$/)?.[1] ?? null;

export function resumoMes(linhas, meses, mes, precos2) {
  const comb = (l) => l.item !== 'arla' && l.item !== 'outros';
  const doMes = linhas.filter((l) => mesDe(l.data) === mes);
  const ant = meses[meses.indexOf(mes) - 1];
  const doAnt = ant ? linhas.filter((l) => mesDe(l.data) === ant) : [];
  const aberto = mes === mesAtual();
  // mes aberto: compara so ate o ultimo dia lancado de cada sistema
  const corte = {};
  for (const l of doMes) corte[l.sistema_abastecimento] = Math.max(corte[l.sistema_abastecimento] ?? 0, Number(l.data.slice(8)));
  const comparar = aberto ? doAnt.filter((l) => Number(l.data.slice(8)) <= (corte[l.sistema_abastecimento] ?? 0)) : doAnt;
  const preco2 = (ls) => {
    const x = ls.filter((l) => l.item === 'diesel_s10'),
      q = x.reduce((s, l) => s + l.litros, 0);
    return q ? soma(x) / q : null;
  };
  const medias = mediasMensais(linhas),
    veic = new Map();
  for (const l of doMes) {
    const x = veic.get(l.placa) ?? {
      placa: l.placa,
      v: 0,
      n: 0,
    };
    x.v += l.valor_total;
    if (comb(l)) x.n++;
    veic.set(l.placa, x);
  }
  const piora = [];
  let poucos = 0;
  for (const x of veic.values()) {
    const mm = medias.get(x.placa),
      m = mm?.get(mes);
    x.media = m?.media != null && !m.suspeita ? m.media : null;
    const outros = meses
      .filter((k) => k < mes)
      .map((k) => mm?.get(k))
      .filter((k) => k?.media != null && !k.suspeita);
    const lt = outros.reduce((s, k) => s + k.litros, 0);
    if (x.media == null || x.n < 3) {
      poucos++;
      continue;
    }
    if (!lt) continue;
    const antes = outros.reduce((s, k) => s + k.km, 0) / lt,
      v = ((x.media - antes) / antes) * 100;
    if (v <= -15)
      piora.push({
        placa: x.placa,
        agora: x.media,
        antes,
        v,
      });
  }
  const dia = (s) => new Date(s + 'T12:00').getTime(),
    postos2 = new Map();
  let semUf = 0;
  const diesel = precos2.filter((p) => p.item === 'diesel_s10');
  const info = new Map(diesel.map((p) => [p.posto, p]));
  for (const l of doMes) {
    if (l.item !== 'diesel_s10') continue;
    const p = info.get(l.fornecedor),
      uf = ufDe(p?.cidade);
    if (!uf) {
      semUf += l.litros;
      continue;
    }
    const pago = l.valor_total / l.litros;
    const menor = diesel
      .filter((x2) => ufDe(x2.cidade) === uf && Math.abs(dia(x2.data) - dia(l.data)) <= 15 * 864e5)
      .reduce((a, b) => (b.preco < a.preco ? b : a), {
        preco: pago,
        posto: l.fornecedor,
      });
    const x = postos2.get(l.fornecedor) ?? {
      posto: l.fornecedor,
      cidade: p.cidade,
      l: 0,
      v: 0,
      ref: 0,
      menorPosto: menor.posto,
    };
    x.l += l.litros;
    x.v += l.valor_total;
    x.ref += menor.preco * l.litros;
    postos2.set(l.fornecedor, x);
  }
  const ps = [...postos2.values()].sort((a, b) => b.v - b.ref - (a.v - a.ref));
  const ult = Object.entries(corte)
    .filter(([k]) => k === 'ctf' || k === 'boleto')
    .map(([k, v]) => `${NOME_SISTEMA[k]} até ${String(v).padStart(2, '0')}/${mes.slice(5)}`);
  return {
    gasto: soma(doMes),
    antes: soma(comparar),
    contra: aberto
      ? `os mesmos dias de ${nomeMes(ant ?? mes)
          .split('/')[0]
          .toLowerCase()}`
      : nomeMes(ant ?? mes)
          .split('/')[0]
          .toLowerCase(),
    diesel: preco2(doMes),
    dieselAntes: preco2(doAnt),
    litros: doMes.filter(comb).reduce((s, l) => s + l.litros, 0),
    qtd: doMes.filter(comb).length,
    aviso: aberto ? `Mês em aberto. Lançado: ${ult.join(' e ') || 'nada em CTF ou Boleto'}.` : 'Mês fechado.',
    porMes: meses.slice(-6).map((m) => ({
      m,
      v: soma(linhas.filter((l) => mesDe(l.data) === m)),
    })),
    veiculos: [...veic.values()].sort((a, b) => b.v - a.v),
    piora: piora.sort((a, b) => a.v - b.v),
    poucos,
    postos: ps.filter((x) => x.v - x.ref >= 1),
    economia: ps.reduce((s, x) => s + x.v - x.ref, 0),
    litrosComp: ps.reduce((s, x) => s + x.l, 0),
    semUf,
  };
}
