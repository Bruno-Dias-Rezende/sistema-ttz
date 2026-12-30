// @ts-nocheck
'use client';
import * as React from 'react';
import { BotaoExcel, useLinhas } from '@/components/combustivel/comum';
import { diaXl } from '@/lib/combustivel/arquivos';
import {
  KM_CHUTE,
  PORTES,
  agrupar,
  calcularTrechos,
  consumoMotorista,
  dataBr,
  mesAtual,
  mesDe,
  noPeriodo,
  nomeMes,
  nomePeriodo,
  nomePorte,
  somaMes,
  somarTrechos,
} from '@/lib/combustivel/consumo';
import { pct, plural } from '@/lib/combustivel/financeiro';
import { numero, placaFmt, primeiroNome, reais } from '@/lib/combustivel/tipos';

const AVISO_TRECHO = 'Trecho fora do normal: KM para conferir, tanque parcial ou abastecimento que faltou lançar';

function Memoria({ ts, comPlaca, partida }) {
  let km = 0,
    lt = 0;
  const num = (v, c = 0) => <td className="num">{v == null ? '—' : numero(v, c)}</td>;
  return (
    <div className="c-tabela-wrap">
      <table className="c-tabela md-mem">
        <thead>
          <tr>
            <th>Data</th>
            {comPlaca ? <th>Placa</th> : <th>Motorista</th>}
            {['KM anterior', 'KM', 'Rodou', 'Litros', 'Km/l do trecho', 'Km somados', 'Litros somados', 'Média até aqui'].map(
              (t) => (
                <th key={t} className="num">
                  {t}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody>
          {partida && (
            <tr className="md-part">
              <td>
                {dataBr(partida.data).slice(0, 5)} {partida.hora}
              </td>
              <td>{partida.motorista}</td>
              <td className="num">—</td>
              {num(partida.km)}
              <td colSpan={6}>
                {partida.tipo === 'ficticio'
                  ? 'Ponto de partida (fictício)'
                  : 'Ponto de partida, outubro. Os litros não entram na conta'}
              </td>
            </tr>
          )}
          {ts.map((t) => {
            if (t.rodou != null) {
              km += t.rodou;
              lt += t.litros;
            }
            return (
              <tr key={t.l.id} className={t.estranho ? 'md-est' : ''}>
                <td>
                  {dataBr(t.data).slice(0, 5)} {t.l.hora}
                </td>
                <td>{comPlaca ? placaFmt(t.placa) : t.motorista}</td>
                {num(t.kmAnt)}
                {num(t.km)}
                {num(t.rodou)}
                {num(t.litros, 2)}
                <td className="num" title={t.estranho ? AVISO_TRECHO : ''}>
                  {t.rodou == null
                    ? 'início'
                    : (t.estranho ? '⚠ ' : '') + numero(t.rodou / t.litros, 2) + (t.estimado ? ' (chute)' : '')}
                </td>
                {num(km)}
                {num(lt, 2)}
                <td className="num">
                  <b>{km > 0 && lt > 0 ? numero(km / lt, 2) : '—'}</b>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export function Medias({ api }) {
  const { linhas, partidas, erro } = useLinhas(api);
  const [por, setPor] = React.useState('veiculo');
  const [n, setN] = React.useState(1);
  const [iniSel, setIni] = React.useState(null);
  const [aberto, setAberto] = React.useState(null);
  const [busca, setBusca] = React.useState('');
  const todos = React.useMemo(() => calcularTrechos(linhas ?? []), [linhas]);
  if (!linhas)
    return (
      <div className="c-pagina">
        <p className="c-muted">Carregando…</p>
      </div>
    );
  const datas = linhas.map((l) => mesDe(l.data)).sort();
  const primeiro = datas[0] ?? mesAtual(),
    ultimo = datas.at(-1) ?? mesAtual();
  const inicios = [];
  for (let m = somaMes(primeiro, -2); m <= somaMes(mesAtual(), 2); m = somaMes(m, 1)) inicios.push(m);
  const ini = iniSel ?? (n === 1 ? ultimo : somaMes(ultimo, -2) < primeiro ? primeiro : somaMes(ultimo, -2));
  const ts = todos.filter((t) => noPeriodo(t.data, ini, n));
  const comDados = [...new Set(ts.map((t) => mesDe(t.data)))].sort();
  const custo = new Map();
  for (const l of linhas)
    if (noPeriodo(l.data, ini, n) && l.item !== 'outros' && !l.fora_consumo)
      custo.set(l.placa, (custo.get(l.placa) ?? 0) + l.valor_total);
  const info = new Map(linhas.map((l) => [l.placa, l.centro_custo]));
  const b = busca.trim().toLowerCase();
  const veics = [...agrupar(ts, 'placa')]
    .map(([placa, x]) => ({
      placa,
      porte: x[0].porte,
      ts: x,
      ...somarTrechos(x),
      motoristas: [...new Set(x.map((t) => t.motorista))],
    }))
    .filter((x) => !b || (x.placa + ' ' + x.motoristas.join(' ')).toLowerCase().includes(b.replace('-', '')))
    .sort((a, c) => a.placa.localeCompare(c.placa));
  const doPorte = (p) => {
    const tp = ts.filter((t) => t.porte === p);
    return [...agrupar(tp, 'motorista').keys()]
      .map((m) => ({
        ...consumoMotorista(tp, m),
        porte: p,
        chave: p + m,
      }))
      .filter((x) => !b || (x.nome + ' ' + x.placas.map((q) => q.placa).join(' ')).toLowerCase().includes(b.replace('-', '')))
      .sort((a, c) => a.nome.localeCompare(c.nome));
  };
  const grupos = PORTES.map(([p, t]) => [p, t, doPorte(p)]).filter((g) => g[2].length);
  const mots = grupos.flatMap((g) => g[2]);
  const partidaDe = (placa) => (ini === primeiro ? partidas.find((p) => p.placa === placa) : null);
  const chute = (placas) =>
    placas.some((p) => KM_CHUTE.has(p) && ts.some((t) => t.placa === p && t.estimado)) ? (
      <span className="md-aviso" title="O KM de partida de outubro foi chutado">
        {' chute'}
      </span>
    ) : null;
  const mudar = (k) => {
    setPor(k);
    setAberto(null);
    setN(k === 'motorista' ? 3 : 1);
    setIni(null);
  };
  const seg = (ops, v, f, rot) => (
    <div className="c-seg" role="group" aria-label={rot}>
      {ops.map(([k, t]) => (
        <button key={k} className={v === k ? 'ativo' : ''} aria-pressed={v === k} onClick={() => f(k)}>
          {t}
        </button>
      ))}
    </div>
  );
  const aviso = (e) =>
    e ? <span className="md-aviso" title={AVISO_TRECHO}>{`⚠ ${plural(e, 'trecho', 'trechos')}`}</span> : null;
  const botao = (k, t) => (
    <button className="c-link" aria-expanded={aberto === k} onClick={() => setAberto(aberto === k ? null : k)}>
      {aberto === k ? 'Fechar' : t}
    </button>
  );
  const calcXl = (l) =>
    l.map((t) => [
      diaXl(t.data),
      t.l.hora,
      t.placa,
      t.motorista,
      t.kmAnt,
      t.km,
      t.rodou,
      t.litros,
      t.rodou == null ? null : +(t.rodou / t.litros).toFixed(3),
      t.estranho ? 'Conferir' : '',
    ]);
  const colCalc = ['Data', 'Hora', 'Placa', 'Motorista', 'KM anterior', 'KM', 'Rodou', 'Litros', 'Km/l do trecho', 'Aviso'];
  return (
    <div className="c-pagina c-pagina-larga md">
      <h2>Média de consumo (km/l)</h2>
      <div className="c-filtros md-topo">
        {seg(
          [
            ['veiculo', 'Por veículo'],
            ['motorista', 'Por motorista'],
          ],
          por,
          mudar,
          'Agrupar',
        )}
        {seg(
          [
            [1, 'Mês'],
            [3, 'Trimestre'],
          ],
          n,
          (x) => {
            setN(x);
            setIni(null);
          },
          'Tamanho do período',
        )}
        <label>
          {n === 1 ? 'Mês' : 'Trimestre que quero olhar'}
          <select id="md-periodo" className="c-input" value={ini} onChange={(e) => setIni(e.target.value)}>
            {inicios.map((m) => (
              <option key={m} value={m}>
                {nomePeriodo(m, n)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Buscar
          <input
            id="md-busca"
            className="c-input"
            placeholder="Placa ou motorista"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
          />
        </label>
        <BotaoExcel
          nome={`Médias por ${por === 'veiculo' ? 'veículo' : 'motorista'} ${nomePeriodo(ini, n).replace(/\//g, '-')}`}
          abas={() => [
            por === 'veiculo'
              ? {
                  nome: 'Por veículo',
                  moeda: [7],
                  colunas: [
                    'Placa',
                    'Porte',
                    'Centro de custo',
                    'Abastecimentos',
                    'Km rodados',
                    'Litros',
                    'Média km/l',
                    'R$ por km',
                    'Trechos a conferir',
                  ],
                  linhas: veics.map((x) => [
                    x.placa,
                    nomePorte(x.porte),
                    info.get(x.placa),
                    x.n,
                    x.media ? x.km : null,
                    +x.litros.toFixed(3),
                    x.media && +x.media.toFixed(3),
                    x.media && +((custo.get(x.placa) ?? 0) / x.km).toFixed(2),
                    x.estranhos,
                  ]),
                }
              : {
                  nome: 'Por motorista',
                  colunas: [
                    'Porte',
                    'Motorista',
                    'Placa',
                    'Km rodados',
                    'Litros',
                    'Média do motorista',
                    'Média do veículo, todos',
                  ],
                  linhas: mots.flatMap((x) => [
                    ...x.placas.map((p) => [
                      nomePorte(x.porte),
                      x.nome,
                      p.placa,
                      p.km,
                      +p.litros.toFixed(3),
                      p.media && +p.media.toFixed(3),
                      p.todos && +p.todos.toFixed(3),
                    ]),
                    [
                      nomePorte(x.porte),
                      x.nome,
                      'TOTAL PONDERADO',
                      x.km,
                      +x.litros.toFixed(3),
                      x.media && +x.media.toFixed(3),
                      x.ref && +x.ref.toFixed(3),
                    ],
                  ]),
                },
            {
              nome: 'Cálculo',
              colunas: colCalc,
              linhas: calcXl(ts),
            },
          ]}
        />
      </div>
      {erro && <p className="c-erro">{erro}</p>}
      <p className="c-muted">
        {por === 'veiculo'
          ? 'Média = km rodados ÷ litros. Os km de cada abastecimento são o KM dele menos o KM do abastecimento anterior da placa. Soma a cada lançamento, até fechar o período.'
          : 'Média do motorista = todos os km que ele rodou ÷ todos os litros que ele pôs, separando veículo de grande e de pequeno porte. Dentro de cada porte, o veículo em que rodou mais pesa mais.'}
      </p>
      {n > 1 && comDados.length > 0 && comDados.length < n && (
        <p className="c-nota">{`Só há lançamentos em ${comDados.map(nomeMes).join(' e ')} neste trimestre.`}</p>
      )}
      {!ts.length ? (
        <p>{`Nenhum abastecimento em ${nomePeriodo(ini, n)}.`}</p>
      ) : por === 'veiculo' ? (
        <div className="c-tabela-wrap">
          <table className="c-tabela">
            <thead>
              <tr>
                <th>Placa</th>
                <th>Porte</th>
                <th>Motoristas</th>
                {['Abastec.', 'Km rodados', 'Litros', 'Média km/l', 'R$/km'].map((t) => (
                  <th key={t} className="num">
                    {t}
                  </th>
                ))}
                <th />
                <th />
              </tr>
            </thead>
            <tbody>
              {veics.map((x) => (
                <React.Fragment key={x.placa}>
                  <tr>
                    <td>
                      <b>{placaFmt(x.placa)}</b>
                    </td>
                    <td>{nomePorte(x.porte)}</td>
                    <td>{x.motoristas.map(primeiroNome).join(', ')}</td>
                    <td className="num">{x.ts.length}</td>
                    <td className="num">{x.media ? numero(x.km) : '—'}</td>
                    <td className="num">
                      {numero(
                        x.ts.reduce((s, t) => s + t.litros, 0),
                        2,
                      )}
                    </td>
                    <td className="num">{x.media ? <b>{numero(x.media, 2)}</b> : 'sem KM'}</td>
                    <td className="num">{x.media ? reais((custo.get(x.placa) ?? 0) / x.km, 2) : '—'}</td>
                    <td>
                      {x.media && aviso(x.estranhos)}
                      {chute([x.placa])}
                    </td>
                    <td>{botao(x.placa, 'Ver cálculo')}</td>
                  </tr>
                  {aberto === x.placa && (
                    <tr className="md-det">
                      <td colSpan={10}>
                        {x.media ? (
                          <p className="md-conta">
                            {`${numero(x.km)} km ÷ ${numero(x.litros, 2)} litros = `}
                            <b>{`${numero(x.media, 2)} km/l`}</b>
                          </p>
                        ) : (
                          <p>Sem média: falta um KM anterior ou o KM não muda de um abastecimento para outro.</p>
                        )}
                        <Memoria ts={x.ts} partida={partidaDe(x.placa)} />
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        grupos.map(([porte, titulo, lista]) => (
          <section key={porte} className="md-porte">
            <h3>{titulo}</h3>
            <div className="c-tabela-wrap">
              <table className="c-tabela">
                <thead>
                  <tr>
                    <th>Motorista</th>
                    <th>Veículos no período</th>
                    {['Km rodados', 'Litros', 'Média do motorista', 'Média desses veículos*', 'Diferença'].map((t) => (
                      <th key={t} className="num">
                        {t}
                      </th>
                    ))}
                    <th />
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {lista.map((x) => (
                    <React.Fragment key={x.chave}>
                      <tr>
                        <td>
                          <b>{x.nome}</b>
                        </td>
                        <td>
                          {x.placas.map((p) => (
                            <span key={p.placa} className="md-pl">
                              <b>{placaFmt(p.placa)}</b>{' '}
                              {p.media && p.todos ? numero(p.media, 2) : p.todos && p.n ? 'conferir KM' : 'sem KM'}
                            </span>
                          ))}
                        </td>
                        <td className="num">{x.media ? numero(x.km) : '—'}</td>
                        <td className="num">{x.media ? numero(x.litros, 2) : '—'}</td>
                        <td className="num">{x.media ? <b>{numero(x.media, 2)}</b> : x.estranhos ? 'conferir KM' : 'sem KM'}</td>
                        <td className="num">{x.ref ? numero(x.ref, 2) : '—'}</td>
                        <td className="num">
                          {x.dif == null ? (
                            '—'
                          ) : Math.abs(x.dif) < 0.5 ? (
                            'igual'
                          ) : (
                            <span className={x.dif < 0 ? 'pn-ruim' : 'pn-bom'}>{pct(x.dif, 0)}</span>
                          )}
                        </td>
                        <td>
                          {aviso(x.estranhos)}
                          {chute(x.placas.map((p) => p.placa))}
                        </td>
                        <td>{botao(x.chave, 'Ver cálculo')}</td>
                      </tr>
                      {aberto === x.chave && (
                        <tr className="md-det">
                          <td colSpan={9}>
                            {x.media && (
                              <p className="md-conta">
                                {x.placas.filter((p) => !x.fora.includes(p)).length > 1
                                  ? `(${x.placas
                                      .filter((p) => !x.fora.includes(p))
                                      .map((p) => numero(p.km))
                                      .join(' + ')}) km ÷ (${x.placas
                                      .filter((p) => !x.fora.includes(p))
                                      .map((p) => numero(p.litros, 2))
                                      .join(' + ')}) litros = `
                                  : `${numero(x.km)} km ÷ ${numero(x.litros, 2)} litros = `}
                                <b>{`${numero(x.media, 2)} km/l`}</b>
                              </p>
                            )}
                            {x.fora.length > 0 && (
                              <p className="c-nota">{`Fora da conta, por falta de KM: ${x.fora.map((p) => placaFmt(p.placa)).join(', ')}.`}</p>
                            )}
                            {[...agrupar(x.trechos, 'placa')].map(([p, l]) => (
                              <React.Fragment key={p}>
                                <h4>{placaFmt(p)}</h4>
                                <Memoria ts={l} comPlaca />
                              </React.Fragment>
                            ))}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        ))
      )}
      {por === 'motorista' && ts.length > 0 && (
        <p className="c-nota">
          * Média de todos os motoristas, ele incluído, nos mesmos veículos e com os mesmos km. Compara cada um só com quem usou
          os mesmos veículos.
        </p>
      )}
      <p className="c-nota">
        ⚠ Trecho fora do normal: KM para conferir, tanque parcial ou abastecimento que faltou lançar. Ele continua na soma, para a
        conta fechar com o KM do painel. ARLA e Castrol não entram nos litros. Abastecimento com alerta de KM só entra na média
        depois de conferido.
      </p>
    </div>
  );
}

// ---------- precos: subiu ou caiu ----------
// ---------- conferencia com o relatorio do CTF (Abastecimentos > Por veiculo, analitico) ----------
