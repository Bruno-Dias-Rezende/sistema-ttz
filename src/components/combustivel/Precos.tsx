// @ts-nocheck
'use client';
import * as React from 'react';
import { BotaoExcel, useLinhas } from '@/components/combustivel/comum';
import { diaXl } from '@/lib/combustivel/arquivos';
import { dataBr, mesDe, nomeMes } from '@/lib/combustivel/consumo';
import { plural, quinzena } from '@/lib/combustivel/financeiro';
import { NOME_ITEM, numero, placaFmt, reais } from '@/lib/combustivel/tipos';

export function PaginaPrecos({ api, posto }) {
  const { linhas } = useLinhas(api);
  const [regs, setRegs] = React.useState([]);
  React.useEffect(() => {
    api.precosRegistrados().then(setRegs);
  }, [api]);
  const quinz = new Map();
  for (const l of linhas ?? []) {
    if (l.item !== 'diesel_s10') continue;
    const q = quinzena(l.data),
      x = quinz.get(q.ini) ?? {
        q,
        v: 0,
        l: 0,
      };
    x.v += l.valor_total;
    x.l += l.litros;
    quinz.set(q.ini, x);
  }
  const qs = [...quinz.values()].sort((a, b) => a.q.ini.localeCompare(b.q.ini)).slice(-2);
  const cont = {
    subiu: 0,
    caiu: 0,
    igual: 0,
    um: 0,
  };
  const por = new Map();
  for (const r of regs) if (r.item === 'diesel_s10') (por.get(r.posto) ?? por.set(r.posto, []).get(r.posto)).push(r.preco);
  for (const p of por.values()) {
    const d = p.at(-1) - p[0];
    cont[p.length < 2 ? 'um' : Math.abs(d) < 5e-3 ? 'igual' : d > 0 ? 'subiu' : 'caiu']++;
  }
  const cartao = (t, v, s, cor) => (
    <div key={t} className="pn-num">
      <span>{t}</span>
      <b>{v}</b>
      <small className={cor ?? ''}>{s}</small>
    </div>
  );
  const med = qs.map((x) => +(x.v / x.l).toFixed(2)),
    dif = med.length > 1 ? med[1] - med[0] : null;
  return (
    <div className="c-pagina c-pagina-larga pn">
      <h2>Preços do combustível</h2>
      <div className="pn-nums">
        {qs.map((x, i) =>
          cartao(
            `Diesel S10, ${dataBr(x.q.ini).slice(0, 5)} a ${dataBr(x.q.fim).slice(0, 5)}`,
            reais(med[i], 2),
            i && dif != null
              ? Math.abs(dif) < 5e-3
                ? 'igual à quinzena anterior'
                : `${dif > 0 ? '▲' : '▼'} ${reais(Math.abs(dif), 2)} sobre a quinzena anterior`
              : 'preço médio pago por litro',
            i ? (dif > 5e-3 ? 'pn-ruim' : dif < -5e-3 ? 'pn-bom' : '') : '',
          ),
        )}
        {cartao('Postos em que subiu', numero(cont.subiu), 'diesel, do primeiro ao último registro')}
        {cartao('Postos em que caiu', numero(cont.caiu), 'diesel, do primeiro ao último registro')}
        {cartao('Sem mudança', numero(cont.igual), `mais ${plural(cont.um, 'posto', 'postos')} com um só registro`)}
      </div>
      <Precos api={api} inicial={posto} />
    </div>
  );
}

// src/components/combustivel/Conferencia.tsx

export function Precos({ api, inicial }) {
  const [regs, setRegs] = React.useState(null);
  const [posto, setPosto] = React.useState(inicial ?? '');
  const [item, setItem] = React.useState(inicial ? 'diesel_s10' : '');
  const [limite, setLimite] = React.useState(30);
  React.useEffect(() => {
    api.precosRegistrados().then(setRegs);
  }, [api]);
  const atuais = React.useMemo(() => {
    const m = new Map();
    for (const r of regs ?? []) {
      const k = r.posto + '|' + r.item;
      (m.get(k) ?? m.set(k, []).get(k)).push(r);
    }
    return [...m.values()]
      .map((l) => {
        const u = l.at(-1),
          a = [...l].reverse().find((x) => Math.abs(x.preco - u.preco) >= 5e-3) ?? null;
        return {
          ...u,
          n: l.length,
          ant: a,
          v: a ? ((u.preco - a.preco) / a.preco) * 100 : null,
        };
      })
      .sort((a, b) => a.posto.localeCompare(b.posto) || a.item.localeCompare(b.item));
  }, [regs]);
  if (!regs) return <p className="c-muted">Carregando…</p>;
  const nomes = [...new Set(atuais.map((x) => x.posto))];
  const vis = atuais.filter((x) => (!posto || x.posto === posto) && (!item || x.item === item));
  const itens = [...new Set(atuais.filter((x) => !posto || x.posto === posto).map((x) => x.item))];
  const itemHist = item && itens.includes(item) ? item : itens.includes('diesel_s10') ? 'diesel_s10' : itens[0];
  const hist = posto ? regs.filter((r) => r.posto === posto && r.item === itemHist) : [];
  const variacao = (v) =>
    v == null ? (
      '—'
    ) : (
      <span className={v > 0 ? 'pn-ruim' : 'pn-bom'}>
        {v > 0 ? '▲ ' : '▼ '}
        {numero(Math.abs(v), 1)}%
      </span>
    );
  const porMes = [...new Set(hist.map((r) => mesDe(r.data)))].map((m) => {
    const l = hist.filter((r) => mesDe(r.data) === m),
      p = l.map((r) => r.preco);
    return {
      m,
      n: l.length,
      med: p.reduce((a, b) => a + b, 0) / p.length,
      min: Math.min(...p),
      max: Math.max(...p),
      ult: p.at(-1),
    };
  });
  return (
    <React.Fragment>
      <p className="c-muted">
        O preço se atualiza sozinho: quando um abastecimento é aprovado, o valor do litro dele vira o preço atual do posto. O
        anterior fica no histórico.
      </p>
      <div className="c-filtros">
        <label>
          Posto
          <select
            className="c-input"
            value={posto}
            onChange={(e) => {
              setPosto(e.target.value);
              setLimite(30);
            }}
          >
            <option value="">Todos</option>
            {nomes.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Item
          <select className="c-input" value={item} onChange={(e) => setItem(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(NOME_ITEM)
              .filter(([k]) => k !== 'outros')
              .map(([k, t]) => (
                <option key={k} value={k}>
                  {t}
                </option>
              ))}
          </select>
        </label>
        {(posto || item) && (
          <button
            className="c-btn"
            onClick={() => {
              setPosto('');
              setItem('');
            }}
          >
            Limpar filtros
          </button>
        )}
        <BotaoExcel
          nome={posto ? `Preços ${posto.replace(/[^\p{L}\p{N} .-]/gu, '')}` : 'Preços por posto'}
          abas={() => [
            {
              nome: 'Preço atual',
              moeda: [3, 5],
              colunas: ['Posto', 'Cidade', 'Item', 'Preço por litro', 'Atualizado em', 'Antes', 'Mudou (%)'],
              linhas: vis.map((x) => [
                x.posto,
                x.cidade,
                NOME_ITEM[x.item],
                x.preco,
                diaXl(x.data),
                x.ant?.preco,
                x.v == null ? null : +x.v.toFixed(1),
              ]),
            },
            {
              nome: 'Histórico',
              moeda: [5],
              colunas: ['Data', 'Hora', 'Posto', 'Cidade', 'Item', 'Preço por litro', 'Placa', 'De onde veio'],
              linhas: regs
                .filter((x) => (!posto || x.posto === posto) && (!item || x.item === item))
                .map((x) => [diaXl(x.data), x.hora, x.posto, x.cidade, NOME_ITEM[x.item], x.preco, x.placa, x.origem])
                .reverse(),
            },
          ]}
        />
      </div>
      <div className="c-tabela-wrap">
        <table className="c-tabela">
          <thead>
            <tr>
              {['Posto', 'Cidade', 'Item'].map((t) => (
                <th key={t}>{t}</th>
              ))}
              <th className="num">Preço por litro</th>
              <th>Atualizado em</th>
              <th className="num">Antes</th>
              <th className="num">Mudou</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {vis.map((x) => (
              <tr key={x.posto + x.item}>
                <td>{x.posto}</td>
                <td>{x.cidade}</td>
                <td>{NOME_ITEM[x.item]}</td>
                <td className="num">
                  <b>{reais(x.preco, 2)}</b>
                </td>
                <td>{dataBr(x.data)}</td>
                <td className="num">{x.ant ? reais(x.ant.preco, 2) : '—'}</td>
                <td className="num">{variacao(x.v)}</td>
                <td>
                  {!posto && (
                    <button
                      className="c-link"
                      onClick={() => {
                        setPosto(x.posto);
                        setItem(x.item);
                        window.scrollTo({
                          top: 0,
                        });
                      }}
                    >
                      Histórico
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!vis.length && (
              <tr>
                <td colSpan={8} className="c-muted">
                  Nenhum preço registrado com esse filtro.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {posto && hist.length > 0 && (
        <section className="pn-q">
          <h3>{`Histórico: ${posto}, ${NOME_ITEM[itemHist]}`}</h3>
          {hist.length > 1 && <LinhaPreco regs={hist} />}
          <div className="c-tabela-wrap">
            <table className="c-tabela">
              <thead>
                <tr>
                  <th>Mês</th>
                  {['Médio', 'Menor', 'Maior', 'Último', 'Contra o mês anterior', 'Registros'].map((t) => (
                    <th key={t} className="num">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {porMes
                  .map((x, i) => (
                    <tr key={x.m}>
                      <td>{nomeMes(x.m)}</td>
                      {[x.med, x.min, x.max, x.ult].map((v, j) => (
                        <td key={j} className="num">
                          {reais(v, 2)}
                        </td>
                      ))}
                      <td className="num">
                        {i
                          ? Math.abs(x.med - porMes[i - 1].med) < 5e-3
                            ? 'igual'
                            : variacao(((x.med - porMes[i - 1].med) / porMes[i - 1].med) * 100)
                          : '—'}
                      </td>
                      <td className="num">{x.n}</td>
                    </tr>
                  ))
                  .reverse()}
              </tbody>
            </table>
          </div>
          <h4>Todos os registros</h4>
          <div className="c-tabela-wrap">
            <table className="c-tabela">
              <thead>
                <tr>
                  <th>Data</th>
                  <th className="num">Preço por litro</th>
                  <th>Placa</th>
                  <th>De onde veio</th>
                </tr>
              </thead>
              <tbody>
                {[...hist]
                  .reverse()
                  .slice(0, limite)
                  .map((r) => (
                    <tr key={r.id}>
                      <td>
                        {dataBr(r.data)} {r.hora}
                      </td>
                      <td className="num">{reais(r.preco, 2)}</td>
                      <td>{r.placa ? placaFmt(r.placa) : ''}</td>
                      <td>{r.origem}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
          {hist.length > limite && (
            <button className="c-link" onClick={() => setLimite(limite + 100)}>
              Mostrar mais
            </button>
          )}
        </section>
      )}
    </React.Fragment>
  );
}

function LinhaPreco({ regs }) {
  const W = 720,
    H = 210,
    e = 58,
    dr = 60,
    t = 14,
    b = 28;
  const ms = (r) => new Date(`${r.data}T${r.hora || '12:00'}`).getTime();
  const x0 = ms(regs[0]),
    x1 = Math.max(ms(regs.at(-1)), x0 + 864e5),
    p = regs.map((r) => r.preco);
  let lo = Math.floor(Math.min(...p) * 5 - 0.5) / 5,
    hi = Math.ceil(Math.max(...p) * 5 + 0.5) / 5;
  const X = (r) => e + ((ms(r) - x0) / (x1 - x0)) * (W - e - dr),
    Y = (v) => t + ((hi - v) / (hi - lo)) * (H - t - b);
  const marcas = [lo, (lo + hi) / 2, hi];
  const linha = regs
    .map((r, i) => (i ? `H${X(r).toFixed(1)}V${Y(r.preco).toFixed(1)}` : `M${X(r).toFixed(1)} ${Y(r.preco).toFixed(1)}`))
    .join('');
  const u = regs.at(-1);
  return (
    <svg
      className="pn-linha"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Preço por litro de ${dataBr(regs[0].data)} a ${dataBr(u.data)}`}
    >
      {marcas.map((v) => (
        <g key={v}>
          <line x1={e} x2={W - dr} y1={Y(v)} y2={Y(v)} stroke="#dfe3e9" />
          <text x={e - 8} y={Y(v) + 4} textAnchor="end">
            {numero(v, 2)}
          </text>
        </g>
      ))}
      <path d={linha} fill="none" stroke="#274c87" strokeWidth={2} />
      {regs.map((r) => (
        <g key={r.id}>
          <circle cx={X(r)} cy={Y(r.preco)} r={4} fill="#274c87" stroke="#fff" strokeWidth={2} />
          <circle cx={X(r)} cy={Y(r.preco)} r={12} fill="transparent">
            <title>{`${dataBr(r.data)}: ${reais(r.preco, 2)}`}</title>
          </circle>
        </g>
      ))}
      <text x={X(u) + 10} y={Y(u.preco) + 4} className="pn-forte">
        {numero(u.preco, 2)}
      </text>
      <text x={e} y={H - 6}>
        {dataBr(regs[0].data)}
      </text>
      <text x={W - dr} y={H - 6} textAnchor="end">
        {dataBr(u.data)}
      </text>
    </svg>
  );
}
