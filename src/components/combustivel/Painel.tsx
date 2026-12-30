// @ts-nocheck
'use client';
import * as React from 'react';
import { useLinhas } from '@/components/combustivel/comum';
import { dataBr, mesDe, nomeMes } from '@/lib/combustivel/consumo';
import { INICIO_CONTROLE, pct, plural, quinzena, resumoMes } from '@/lib/combustivel/financeiro';
import { numero, placaFmt, reais } from '@/lib/combustivel/tipos';

export function Painel({ api, irPara }) {
  const { linhas, erro } = useLinhas(api);
  const [precos2, setPrecos] = React.useState([]);
  const [fila, setFila] = React.useState([]);
  const [envios, setEnvios] = React.useState({});
  const [mesSel, setMes] = React.useState(null);
  React.useEffect(() => {
    api.precosRegistrados().then(setPrecos);
    api.fila('pendente').then(setFila);
    api.envios().then(setEnvios);
  }, [api]);
  const meses = React.useMemo(() => [...new Set((linhas ?? []).map((l) => mesDe(l.data)))].sort(), [linhas]);
  const mes = mesSel ?? meses.at(-1);
  const d = React.useMemo(() => (linhas?.length ? resumoMes(linhas, meses, mes, precos2) : null), [linhas, meses, mes, precos2]);
  if (!linhas)
    return (
      <div className="c-pagina">
        <p className="c-muted">Carregando…</p>
      </div>
    );
  if (!d)
    return (
      <div className="c-pagina">
        {erro ? <p className="c-erro">{erro}</p> : <p className="c-muted">Nenhum abastecimento ainda.</p>}
      </div>
    );
  const lotes = new Map();
  for (const l of linhas) {
    if (!['ctf', 'boleto'].includes(l.sistema_abastecimento) || l.data < INICIO_CONTROLE || l.status !== 'aprovado') continue;
    const q = quinzena(l.data),
      k = l.sistema_abastecimento + '|' + q.venc;
    if (envios[k]?.ids?.includes(l.id)) continue;
    const x = lotes.get(k) ?? {
      venc: q.venc,
      v: 0,
    };
    x.v += l.valor_total;
    lotes.set(k, x);
  }
  const aEnviar = [...lotes.values()].sort((a, b) => a.venc.localeCompare(b.venc));
  const exemplos = fila.filter((x) => x.exemplo).length;
  const maxMes = Math.max(...d.porMes.map((x) => x.v)),
    maxVeic = d.veiculos[0]?.v ?? 1;
  const varGasto = d.antes ? ((d.gasto - d.antes) / d.antes) * 100 : null;
  const cartao = (t, v, s, cor, ir) =>
    React.createElement(
      ir ? 'button' : 'div',
      {
        key: t,
        className: 'pn-num' + (ir ? ' pn-ir' : ''),
        onClick: ir,
      },
      <span>{t}</span>,
      <b>{v}</b>,
      <small className={cor ?? ''}>{s}</small>,
    );
  return (
    <div className="c-pagina c-pagina-larga pn">
      <div className="pn-topo">
        <div>
          <h2>Painel</h2>
          <p className="c-muted">{d.aviso}</p>
        </div>
        <label>
          Mês
          <select className="c-input" value={mes} onChange={(e) => setMes(e.target.value)}>
            {[...meses].reverse().map((m) => (
              <option key={m} value={m}>
                {nomeMes(m)}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="pn-nums">
        {cartao(
          'Gasto no mês',
          reais(d.gasto, 0),
          varGasto == null ? 'Sem mês anterior' : `${pct(varGasto)} sobre ${d.contra}`,
          varGasto > 5 ? 'pn-ruim' : varGasto < -5 ? 'pn-bom' : '',
        )}
        {cartao(
          'Diesel, preço médio',
          d.diesel ? reais(d.diesel, 2) : '—',
          d.dieselAntes ? `${reais(d.dieselAntes, 2)} no mês anterior` : 'Por litro',
          !d.dieselAntes ? '' : d.diesel > d.dieselAntes * 1.01 ? 'pn-ruim' : d.diesel < d.dieselAntes * 0.99 ? 'pn-bom' : '',
        )}
        {cartao('Combustível', `${numero(d.litros)} L`, plural(d.qtd, 'abastecimento', 'abastecimentos'))}
        {cartao(
          'A conferir',
          numero(fila.length),
          exemplos ? plural(exemplos, 'é exemplo', 'são exemplos') : 'Abrir a Conferência',
          '',
          () => irPara('fila'),
        )}
        {cartao(
          'A enviar ao financeiro',
          reais(
            aEnviar.reduce((s, x) => s + x.v, 0),
            0,
          ),
          aEnviar.length
            ? `${plural(aEnviar.length, 'fechamento', 'fechamentos')}, o primeiro de ${dataBr(aEnviar[0].venc).slice(0, 5)}`
            : 'Tudo enviado',
          aEnviar.length ? 'pn-ruim' : 'pn-bom',
          () => irPara('planilha'),
        )}
      </div>
      <div className="pn-grade">
        <section className="pn-q">
          <h3>Gasto por mês</h3>
          <div className="pn-cols" role="img" aria-label={d.porMes.map((x) => `${nomeMes(x.m)}: ${reais(x.v, 0)}`).join('; ')}>
            {d.porMes.map((x) => (
              <button
                key={x.m}
                className={x.m === mes ? 'pn-sel' : ''}
                title={`${nomeMes(x.m)}: ${reais(x.v)}`}
                onClick={() => setMes(x.m)}
              >
                <b>
                  {numero(x.v / 1e3)}
                  {' mil'}
                </b>
                <i
                  style={{
                    height: `${Math.max(2, (x.v / maxMes) * 120)}px`,
                  }}
                />
                <span>{nomeMes(x.m)}</span>
              </button>
            ))}
          </div>
        </section>
        <section className="pn-q">
          <h3>Consumo que piorou</h3>
          <p className="c-muted">Média do mês 15% ou mais abaixo dos meses anteriores do próprio veículo.</p>
          {d.piora.length ? (
            <ul className="pn-lista">
              {d.piora.map((x) => (
                <li key={x.placa}>
                  <b>{placaFmt(x.placa)}</b>
                  <span>{`${numero(x.agora, 2)} km/l, antes ${numero(x.antes, 2)}`}</span>
                  <b className="pn-ruim">{pct(x.v)}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p>Nenhum veículo neste mês.</p>
          )}
          {d.poucos > 0 && (
            <p className="c-nota">{`${plural(d.poucos, 'veículo ficou', 'veículos ficaram')} fora por ter menos de 3 abastecimentos no mês ou KM com erro.`}</p>
          )}
        </section>
        <section className="pn-q pn-larga">
          <h3>Onde dá para pagar menos no diesel</h3>
          <p className="c-muted">
            Compara o que foi pago com o posto mais barato registrado no mesmo estado, até 15 dias antes ou depois. É um limite
            máximo: o mais barato nem sempre fica na rota.
          </p>
          <p className="pn-destaque">
            <b>{reais(d.economia, 0)}</b>
            {` acima do menor preço, em ${numero(d.litrosComp)} litros comparados`}
          </p>
          {d.postos.length > 0 && (
            <div className="c-tabela-wrap">
              <table className="c-tabela">
                <thead>
                  <tr>
                    {['Posto', 'Cidade'].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                    {['Litros', 'Pagou', 'Menor no estado', 'Diferença'].map((t) => (
                      <th key={t} className="num">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {d.postos.slice(0, 8).map((x) => (
                    <tr key={x.posto}>
                      <td>
                        <button
                          className="c-link"
                          onClick={() =>
                            irPara('cadastros', {
                              tab: 'comb_precos',
                              posto: x.posto,
                            })
                          }
                        >
                          {x.posto}
                        </button>
                      </td>
                      <td>{x.cidade}</td>
                      <td className="num">{numero(x.l)}</td>
                      <td className="num">{reais(x.v / x.l, 2)}</td>
                      <td className="num">
                        {reais(x.ref / x.l, 2)}
                        <small className="pn-menor">{x.menorPosto}</small>
                      </td>
                      <td className="num">
                        <b>{reais(x.v - x.ref, 0)}</b>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.semUf > 0 && <p className="c-nota">{`${numero(d.semUf)} litros ficaram fora: postos sem cidade no cadastro.`}</p>}
        </section>
        <section className="pn-q pn-larga">
          <h3>Veículos que mais gastaram</h3>
          <ul className="pn-barras">
            {d.veiculos.slice(0, 10).map((x) => (
              <li key={x.placa} title={`${placaFmt(x.placa)}: ${reais(x.v)}`}>
                <b>{placaFmt(x.placa)}</b>
                <span className="pn-trilho">
                  <i
                    style={{
                      width: `${(x.v / maxVeic) * 100}%`,
                    }}
                  />
                </span>
                <span className="num">{reais(x.v, 0)}</span>
                <small className="num">{x.media != null ? `${numero(x.media, 2)} km/l` : 'sem média'}</small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
