// @ts-nocheck
'use client';
import * as React from 'react';
import { BotaoExcel, useLinhas } from '@/components/combustivel/comum';
import { diaXl } from '@/lib/combustivel/arquivos';
import { dataBr } from '@/lib/combustivel/consumo';
import { cruzarCtf, lerCtf } from '@/lib/combustivel/ctf';
import { plural } from '@/lib/combustivel/financeiro';
import { NOME_ITEM, numero, placaFmt, reais } from '@/lib/combustivel/tipos';

export function ConferirCtf({ api }) {
  const { linhas } = useLinhas(api);
  const [rel, setRel] = React.useState(null);
  const [nome, setNome] = React.useState('');
  const [erro, setErro] = React.useState(null);
  const [lendo, setLendo] = React.useState(false);
  const ref = React.useRef(null);
  const r = React.useMemo(() => (rel && linhas ? cruzarCtf(rel, linhas) : null), [rel, linhas]);
  const abrir = async (f) => {
    if (!f) return;
    setLendo(true);
    setErro(null);
    setRel(null);
    setNome(f.name);
    try {
      setRel(await lerCtf(f));
    } catch (e) {
      setErro(e.message);
    } finally {
      setLendo(false);
    }
  };
  const th = (l) => (
    <thead>
      <tr>
        {l.map(([t, n]) => (
          <th key={t} className={n ? 'num' : ''}>
            {t}
          </th>
        ))}
      </tr>
    </thead>
  );
  const tab = (cab, corpo) => (
    <div className="c-tabela-wrap">
      <table className="c-tabela">
        {th(cab)}
        <tbody>{corpo}</tbody>
      </table>
    </div>
  );
  const n$ = (v) => <td className="num">{v}</td>;
  const linhaCtf = (c) => (
    <tr key={c.id}>
      <td>
        {dataBr(c.data)} {c.hora}
      </td>
      <td>
        <b>{placaFmt(c.placa)}</b>
      </td>
      <td>{c.motorista}</td>
      <td>{c.posto}</td>
      <td>{NOME_ITEM[c.item]}</td>
      {n$(numero(c.litros, 2))}
      {n$(<b>{reais(c.valor)}</b>)}
    </tr>
  );
  const linhaSis = (l) => (
    <tr key={l.id}>
      <td>
        {dataBr(l.data)} {l.hora}
      </td>
      <td>
        <b>{placaFmt(l.placa)}</b>
      </td>
      <td>{l.motorista}</td>
      <td>{l.fornecedor}</td>
      <td>{NOME_ITEM[l.item]}</td>
      {n$(numero(l.litros, 2))}
      {n$(<b>{reais(l.valor_total)}</b>)}
    </tr>
  );
  const cab = [['Data'], ['Placa'], ['Motorista'], ['Posto'], ['Item'], ['Litros', 1], ['Valor', 1]];
  const bloco = (t, dica, n, conteudo, ruim) => (
    <section key={t} className="pn-q">
      <h3>
        {t} <span className={`ctf-n ${n && ruim ? 'ctf-ruim' : ''}`}>{n}</span>
      </h3>
      <p className="c-muted">{n ? dica : 'Nenhum.'}</p>
      {n > 0 && conteudo}
    </section>
  );
  const cartao = (t, v, s, cor) => (
    <div key={t} className="pn-num">
      <span>{t}</span>
      <b>{v}</b>
      <small className={cor ?? ''}>{s}</small>
    </div>
  );
  const abas = () => {
    const L = (c) => [
        diaXl(c.data),
        c.hora,
        c.placa,
        c.motorista,
        c.posto ?? c.fornecedor,
        NOME_ITEM[c.item],
        c.litros,
        c.valor ?? c.valor_total,
      ],
      K = ['Data', 'Hora', 'Placa', 'Motorista', 'Posto', 'Item', 'Litros', 'Valor'];
    return [
      {
        nome: 'Falta no sistema',
        moeda: [7],
        colunas: K,
        linhas: r.faltaSis.map(L),
      },
      {
        nome: 'Falta no CTF',
        moeda: [7],
        colunas: K,
        linhas: r.faltaCtf.map(L),
      },
      {
        nome: 'Valor ou litros',
        moeda: [5, 6, 7],
        colunas: ['Data', 'Placa', 'Item', 'Litros no CTF', 'Litros no sistema', 'Valor no CTF', 'Valor no sistema', 'Diferença'],
        linhas: r.valor.map((x) => [
          diaXl(x.c.data),
          x.c.placa,
          NOME_ITEM[x.c.item],
          x.c.litros,
          x.l.litros,
          x.c.valor,
          x.l.valor_total,
          x.dv,
        ]),
      },
      {
        nome: 'Outras diferenças',
        colunas: ['Data', 'Placa', 'Item', 'O que', 'No sistema', 'No CTF'],
        linhas: r.detalhe.map((x) => [diaXl(x.c.data), x.c.placa, NOME_ITEM[x.c.item], x.campo, x.nosso, x.deles]),
      },
    ];
  };
  const dif = r ? +(r.totCtf - r.totSis).toFixed(2) : 0,
    limpo = r && !r.faltaSis.length && !r.faltaCtf.length && !r.valor.length;
  return (
    <div className="c-pagina c-pagina-larga pn">
      <h2>Conferir CTF</h2>
      <p className="c-muted">
        Suba o relatório do CTF e veja o que foi cobrado sem lançamento, ou com valor diferente. No portal: Relatórios →
        Abastecimentos → Por veículo, com o período desejado, em Excel.
      </p>
      <div className="c-filtros">
        <input
          ref={ref}
          type="file"
          accept=".xls,.xlsx"
          hidden
          onChange={(e) => {
            abrir(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
        <button className="c-btn c-btn-primario" disabled={lendo || !linhas} onClick={() => ref.current.click()}>
          {lendo ? 'Lendo…' : rel ? 'Subir outro relatório' : 'Escolher o relatório do CTF'}
        </button>
        {r && <BotaoExcel nome="Conferência CTF" abas={abas} />}
      </div>
      {erro && (
        <p className="c-erro" role="alert">
          {erro}
        </p>
      )}
      {r && (
        <React.Fragment>
          <p className={`ctf-res ${limpo ? 'ctf-ok' : 'ctf-dif'}`} role="status">
            <b>
              {limpo
                ? 'Bateu tudo. '
                : dif > 0
                  ? `O CTF cobrou ${reais(dif)} a mais do que está lançado. `
                  : dif < 0
                    ? `O sistema tem ${reais(-dif)} a mais do que o CTF cobrou. `
                    : 'O total bate, mas há diferenças nas linhas. '}
            </b>
            {`${nome}, de ${dataBr(rel.ini)} a ${dataBr(rel.fim)}.`}
          </p>
          <div className="pn-nums">
            {cartao('Cobrado no CTF', reais(r.totCtf), plural(r.nCtf, 'linha', 'linhas'))}
            {cartao(
              'Lançado no sistema',
              reais(r.totSis),
              plural(r.nSis, 'linha', 'linhas') + (r.pend ? `, ${r.pend} a conferir` : ''),
            )}
            {cartao('Diferença', reais(dif), dif ? 'CTF menos sistema' : 'Totais iguais', dif ? 'pn-ruim' : 'pn-bom')}
            {cartao('Bateram', numero(r.bateu), `de ${numero(r.nCtf)}, em valor e litros`)}
          </div>
          <section className="pn-q">
            <h3>Por vencimento</h3>
            {tab(
              [['Vencimento'], ['CTF', 1], ['Sistema', 1], ['Diferença', 1]],
              r.vencs.map((x) => (
                <tr key={x.v}>
                  <td>{dataBr(x.v)}</td>
                  {n$(reais(x.c))}
                  {n$(reais(x.s))}
                  {n$(Math.abs(x.c - x.s) < 0.01 ? 'igual' : <b className="pn-ruim">{reais(x.c - x.s)}</b>)}
                </tr>
              )),
            )}
          </section>
          {bloco(
            'Falta no sistema',
            'O CTF cobrou, mas ninguém lançou. Cobre o motorista ou use “+ Lançar”.',
            r.faltaSis.length,
            tab(cab, r.faltaSis.map(linhaCtf)),
            true,
          )}
          {bloco(
            'Valor ou litros diferentes',
            'Mesmo abastecimento, com números diferentes. Confira na nota.',
            r.valor.length,
            tab(
              [
                ['Data'],
                ['Placa'],
                ['Item'],
                ['Litros no CTF', 1],
                ['No sistema', 1],
                ['Valor no CTF', 1],
                ['No sistema ', 1],
                ['Diferença', 1],
              ],
              r.valor.map((x) => (
                <tr key={x.c.id}>
                  <td>
                    {dataBr(x.c.data)} {x.c.hora}
                  </td>
                  <td>
                    <b>{placaFmt(x.c.placa)}</b>
                  </td>
                  <td>{NOME_ITEM[x.c.item]}</td>
                  {n$(numero(x.c.litros, 2))}
                  {n$(numero(x.l.litros, 2))}
                  {n$(reais(x.c.valor))}
                  {n$(reais(x.l.valor_total))}
                  {n$(x.dv ? <b className="pn-ruim">{reais(x.dv)}</b> : `${numero(x.dl, 2)} L`)}
                </tr>
              )),
            ),
            true,
          )}
          {bloco(
            'Falta no CTF',
            'Está lançado como CTF, mas não veio na cobrança. Pode vir na próxima fatura ou ser erro de lançamento.',
            r.faltaCtf.length,
            tab(cab, r.faltaCtf.map(linhaSis)),
            true,
          )}
          {r.rep.length > 0 &&
            bloco(
              'Possível cobrança repetida',
              'Mesma placa, dia, item, litros e valor mais de uma vez no CTF.',
              r.rep.length,
              tab(cab, r.rep.map(linhaCtf)),
              true,
            )}
          {bloco(
            'Outras diferenças',
            'Não mudam o valor cobrado. Servem para achar KM, data ou motorista digitado errado, aqui ou no CTF.',
            r.detalhe.length,
            tab(
              [['Data'], ['Placa'], ['Item'], ['O que'], ['No sistema'], ['No CTF']],
              r.detalhe.map((x) => (
                <tr key={x.c.id + x.campo}>
                  <td>
                    {dataBr(x.c.data)} {x.c.hora}
                  </td>
                  <td>
                    <b>{placaFmt(x.c.placa)}</b>
                  </td>
                  <td>{NOME_ITEM[x.c.item]}</td>
                  <td>{x.campo}</td>
                  <td>{x.nosso}</td>
                  <td>{x.deles}</td>
                </tr>
              )),
            ),
          )}
        </React.Fragment>
      )}
    </div>
  );
}
