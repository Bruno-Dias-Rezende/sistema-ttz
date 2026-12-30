// @ts-nocheck
'use client';
import * as React from 'react';
import { useLinhas } from '@/components/combustivel/comum';
import { mesDe, nomeMes } from '@/lib/combustivel/consumo';
import { ITENS } from '@/lib/combustivel/financeiro';
import { NOME_ITEM, numero, reais } from '@/lib/combustivel/tipos';

export function Gastos({ api }) {
  const { linhas, erro } = useLinhas(api);
  const [mes, setMes] = React.useState('');
  const meses = React.useMemo(() => [...new Set((linhas ?? []).map((l) => mesDe(l.data)))].sort(), [linhas]);
  const { porCentro, total, totalItem } = React.useMemo(() => {
    const porCentro2 = new Map();
    const totalItem2 = {
      diesel_s10: 0,
      gasolina: 0,
      etanol: 0,
      arla: 0,
      outros: 0,
    };
    let total2 = 0;
    for (const l of linhas ?? []) {
      const c = l.centro_custo ?? 'Sem centro de custo';
      const x = porCentro2.get(c) ?? {
        total: 0,
        litros: 0,
        n: 0,
        itens: {
          diesel_s10: 0,
          gasolina: 0,
          etanol: 0,
          arla: 0,
          outros: 0,
        },
        meses: {},
      };
      x.meses[mesDe(l.data)] = (x.meses[mesDe(l.data)] ?? 0) + l.valor_total;
      if (!mes || mesDe(l.data) === mes) {
        x.total += l.valor_total;
        x.itens[l.item] += l.valor_total;
        x.n += 1;
        if (l.item !== 'arla' && l.item !== 'outros') x.litros += l.litros;
        totalItem2[l.item] += l.valor_total;
        total2 += l.valor_total;
      }
      porCentro2.set(c, x);
    }
    return {
      porCentro: [...porCentro2.entries()].sort((a, b) => b[1].total - a[1].total),
      total: total2,
      totalItem: totalItem2,
    };
  }, [linhas, mes]);
  const maior = Math.max(1, ...porCentro.map(([, x]) => x.total));
  if (!linhas)
    return (
      <div className="c-pagina">
        {' '}
        <p className="c-muted">Carregando…</p>
      </div>
    );
  return (
    <div className="c-pagina c-pagina-larga">
      {' '}
      <h2>Gastos por centro de custo</h2>
      {erro && <p className="c-erro">{erro}</p>}{' '}
      <div className="c-filtros">
        {' '}
        <label>
          Competência{' '}
          <select className="c-input" value={mes} onChange={(e) => setMes(e.target.value)}>
            {' '}
            <option value="">Todo o período</option>
            {[...meses].reverse().map((m) => (
              <option key={m} value={m}>
                {nomeMes(m)}
              </option>
            ))}
          </select>
        </label>
      </div>{' '}
      <div className="c-resumo">
        {' '}
        <div>
          {' '}
          <span>
            {'Total '}
            {mes ? nomeMes(mes) : 'do período'}
          </span>{' '}
          <b>{reais(total, 0)}</b>
        </div>
        {ITENS.map((i) => (
          <div key={i}>
            {' '}
            <span>{NOME_ITEM[i]}</span> <b>{reais(totalItem[i], 0)}</b>
          </div>
        ))}
      </div>{' '}
      <div className="c-tabela-wrap">
        {' '}
        <table className="c-tabela c-planilha">
          {' '}
          <thead>
            {' '}
            <tr>
              {' '}
              <th>Centro de custo</th>
              {ITENS.map((i) => (
                <th key={i} className="num">
                  {NOME_ITEM[i]}
                </th>
              ))}{' '}
              <th className="num">Total</th> <th className="num">%</th> <th /> <th className="num">Litros comb.</th>{' '}
              <th className="num">Abastec.</th>
            </tr>
          </thead>{' '}
          <tbody>
            {porCentro.map(([c, x]) => (
              <tr key={c}>
                {' '}
                <td>
                  {' '}
                  <b>{c}</b>
                </td>
                {ITENS.map((i) => (
                  <td key={i} className="num">
                    {x.itens[i] ? reais(x.itens[i], 0) : '—'}
                  </td>
                ))}{' '}
                <td className="num">
                  {' '}
                  <b>{reais(x.total, 0)}</b>
                </td>{' '}
                <td className="num">{total ? numero((x.total / total) * 100, 1) : 0}%</td>{' '}
                <td>
                  {' '}
                  <div className="c-barra-wrap">
                    {' '}
                    <div
                      className="c-barra-cc"
                      style={{
                        width: `${(x.total / maior) * 100}%`,
                      }}
                    />
                  </div>
                </td>{' '}
                <td className="num">{numero(x.litros)}</td> <td className="num">{x.n}</td>
              </tr>
            ))}
          </tbody>{' '}
          <tfoot>
            {' '}
            <tr>
              {' '}
              <td>Total</td>
              {ITENS.map((i) => (
                <td key={i} className="num">
                  {reais(totalItem[i], 0)}
                </td>
              ))}{' '}
              <td className="num">{reais(total, 0)}</td> <td className="num">100%</td> <td /> <td /> <td />
            </tr>
          </tfoot>
        </table>
      </div>{' '}
      <h3>Mês a mês</h3>{' '}
      <div className="c-tabela-wrap">
        {' '}
        <table className="c-tabela c-planilha">
          {' '}
          <thead>
            {' '}
            <tr>
              {' '}
              <th>Centro de custo</th>
              {meses.map((m) => (
                <th key={m} className="num">
                  {nomeMes(m)}
                </th>
              ))}
            </tr>
          </thead>{' '}
          <tbody>
            {porCentro.map(([c, x]) => (
              <tr key={c}>
                {' '}
                <td>
                  {' '}
                  <b>{c}</b>
                </td>
                {meses.map((m) => (
                  <td key={m} className="num">
                    {x.meses[m] ? reais(x.meses[m], 0) : '—'}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>{' '}
          <tfoot>
            {' '}
            <tr>
              {' '}
              <td>Total</td>
              {meses.map((m) => (
                <td key={m} className="num">
                  {reais(
                    porCentro.reduce((s, [, x]) => s + (x.meses[m] ?? 0), 0),
                    0,
                  )}
                </td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>{' '}
      <p className="c-nota">
        Inclui combustível e ARLA de todos os abastecimentos não recusados. O centro de custo vem do cadastro do veículo (o
        conferente pode trocar num abastecimento específico).
      </p>
    </div>
  );
}
// ---------- consumo: trecho a trecho ----------
// Cada abastecimento repoe o que foi gasto desde o abastecimento anterior da mesma placa.
// trecho = KM deste abastecimento - KM do anterior. O trecho fica com o motorista que abasteceu.
