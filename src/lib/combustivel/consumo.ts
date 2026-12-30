// Cálculo de consumo (km/l). Usado nas telas e na rota do celular do motorista: uma conta só.
// @ts-nocheck

const MESES = [
  'Janeiro',
  'Fevereiro',
  'Março',
  'Abril',
  'Maio',
  'Junho',
  'Julho',
  'Agosto',
  'Setembro',
  'Outubro',
  'Novembro',
  'Dezembro',
];

export const mesDe = (data) => data.slice(0, 7);

export const nomeMes = (m) => `${MESES[Number(m.slice(5, 7)) - 1]}/${m.slice(2, 4)}`;

export const mesAtual = () => {
  const d = new Date(Date.now() - 3 * 36e5);
  return d.toISOString().slice(0, 7);
};

export const competencia = (data) => MESES[Number(data.slice(5, 7)) - 1].toUpperCase();

export const dataBr = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

const KM_INICIAL = {};

export function mediasMensais(linhas) {
  const porVeiculo = new Map();
  for (const l of linhas) {
    if (l.item === 'arla' || l.item === 'outros' || l.status === 'recusado' || l.km_duvida || l.fora_consumo) continue;
    (porVeiculo.get(l.placa) ?? porVeiculo.set(l.placa, []).get(l.placa)).push(l);
  }
  const res = new Map();
  for (const [placa, ls] of porVeiculo) {
    ls.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
    const meses = new Map();
    for (const l of ls) {
      const m = meses.get(mesDe(l.data)) ?? {
        ultimoKm: null,
        litros: 0,
      };
      m.litros += l.litros;
      if (l.km) m.ultimoKm = l.km;
      meses.set(mesDe(l.data), m);
    }
    const ordem = [...meses.keys()].sort();
    const out = new Map();
    let kmAnterior = KM_INICIAL[placa] ?? null;
    for (const m of ordem) {
      const x = meses.get(m);
      const km = kmAnterior != null && x.ultimoKm != null ? x.ultimoKm - kmAnterior : 0;
      const media = kmAnterior != null && x.ultimoKm != null && x.litros > 0 ? km / x.litros : null;
      out.set(m, {
        km,
        litros: x.litros,
        media,
        suspeita: media != null && (media <= 0.3 || media > 30),
      });
      if (x.ultimoKm != null) kmAnterior = x.ultimoKm;
    }
    res.set(placa, out);
  }
  return res;
}

export // ---------- consumo: trecho a trecho ----------
// Cada abastecimento repoe o que foi gasto desde o abastecimento anterior da mesma placa.
// trecho = KM deste abastecimento - KM do anterior. O trecho fica com o motorista que abasteceu.
function calcularTrechos(linhas, partidas) {
  const inicial = partidas ? Object.fromEntries(partidas.filter((p) => p.km != null).map((p) => [p.placa, p.km])) : KM_INICIAL;
  const porPlaca = new Map();
  for (const l of linhas) {
    if (l.item === 'arla' || l.item === 'outros' || l.status === 'recusado' || l.km_duvida || l.fora_consumo) continue;
    (porPlaca.get(l.placa) ?? porPlaca.set(l.placa, []).get(l.placa)).push(l);
  }
  const out = [];
  for (const [placa, ls] of porPlaca) {
    ls.sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
    let ant = inicial[placa] ?? null;
    const ts = ls.map((l) => {
      // sem KM anterior: e so o ponto de partida. Sem KM digitado: litros contam e o KM entra no proximo
      const rodou = ant == null ? null : l.km == null ? 0 : l.km - ant;
      const t = {
        l,
        placa,
        porte: l.porte,
        estimado: l === ls[0] && KM_CHUTE.has(placa),
        motorista: l.motorista,
        data: l.data,
        kmAnt: ant,
        km: l.km,
        rodou,
        litros: l.litros,
        estranho: false,
      };
      if (l.km != null) ant = l.km;
      return t;
    });
    const g = somarTrechos(ts);
    for (const t of ts)
      if (g.media != null && t.rodou != null) {
        const r = t.rodou / t.litros / g.media;
        t.estranho = t.rodou <= 0 || r < 0.4 || r > 2.5;
      }
    out.push(...ts);
  }
  return out;
}

export function somarTrechos(ts) {
  let km = 0,
    litros = 0,
    n = 0,
    estranhos = 0;
  for (const t of ts) {
    if (t.rodou == null) continue;
    km += t.rodou;
    litros += t.litros;
    n++;
    if (t.estranho) estranhos++;
  }
  const media = km > 0 && litros > 0 ? km / litros : null;
  return {
    km,
    litros,
    n,
    estranhos,
    media: media != null && media <= 30 ? media : null,
  };
}

export const KM_CHUTE = new Set();
// ultimo abastecimento antes do inicio do controle, por placa: so ponto de partida do KM

export // ultimo abastecimento antes do inicio do controle, por placa: so ponto de partida do KM
function definirPartidas(partidas) {
  for (const p of partidas) {
    if (p.km != null) KM_INICIAL[p.placa] = p.km;
    if (p.chute) KM_CHUTE.add(p.placa);
  }
}

export const PORTES = [
  ['grande', 'Grande porte'],
  ['pequeno', 'Pequeno porte'],
];

export const nomePorte = (p) => (p === 'pequeno' ? 'Pequeno' : 'Grande');

export const somaMes = (m, n) => {
  const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
};

export const nomePeriodo = (ini, n) => (n === 1 ? nomeMes(ini) : `${nomeMes(ini)} a ${nomeMes(somaMes(ini, n - 1))}`);

export const noPeriodo = (data, ini, n) => mesDe(data) >= ini && mesDe(data) <= somaMes(ini, n - 1);

export const agrupar = (ts, k) => {
  const m = new Map();
  for (const t of ts) (m.get(t[k]) ?? m.set(t[k], []).get(t[k])).push(t);
  return m;
};
// motorista: soma todos os km e todos os litros, de todos os veiculos (media ponderada)

export // motorista: soma todos os km e todos os litros, de todos os veiculos (media ponderada)
function consumoMotorista(ts, nome) {
  const meus = ts.filter((t) => t.motorista === nome);
  const placas = [...agrupar(meus, 'placa')].map(([placa, x]) => ({
    placa,
    ...somarTrechos(x),
    todos: somarTrechos(ts.filter((t) => t.placa === placa)).media,
  }));
  const comMedia = placas.filter((p) => p.todos != null && p.n > 0);
  const km = comMedia.reduce((s, p) => s + p.km, 0),
    lt = comMedia.reduce((s, p) => s + p.litros, 0);
  // quantos litros a media geral de cada veiculo gastaria nos mesmos km
  const esperado = comMedia.reduce((s, p) => s + p.km / p.todos, 0);
  const media = km > 0 && lt > 0 && km / lt <= 30 ? km / lt : null;
  const ref = media != null && esperado > 0 ? km / esperado : null;
  return {
    nome,
    km,
    litros: lt,
    media,
    ref,
    dif: ref ? ((media - ref) / ref) * 100 : null,
    estranhos: comMedia.reduce((s, p) => s + p.estranhos, 0),
    n: comMedia.reduce((s, p) => s + p.n, 0),
    placas: placas.sort((a, b) => b.km - a.km),
    fora: placas.filter((p) => p.todos == null || !p.n),
    trechos: meus,
  };
}
