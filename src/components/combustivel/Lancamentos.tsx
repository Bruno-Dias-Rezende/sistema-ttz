// @ts-nocheck
'use client';
import * as React from 'react';
import { SISTEMA_OP, useLinhas } from '@/components/combustivel/comum';
import { carregarPdf, pdfConsolidado, salvarArquivo } from '@/lib/combustivel/arquivos';
import { competencia, dataBr, mediasMensais, mesDe, nomeMes, nomePorte } from '@/lib/combustivel/consumo';
import {
  INICIO_CONTROLE,
  ITENS,
  diasAte,
  hojeLocal,
  plural,
  porCentro,
  quinzena,
  soma,
  vencDe,
} from '@/lib/combustivel/financeiro';
import { NOME_CARGA, NOME_ITEM, NOME_SISTEMA, NOME_STATUS, dataHora, numero, placaFmt, reais } from '@/lib/combustivel/tipos';

function Consolidado({ api, linhas, onVer }) {
  const [sistema, setSistema] = React.useState('ctf');
  const [envios, setEnvios] = React.useState(null);
  const [vencSel, setVencSel] = React.useState(null);
  const [fat, setFat] = React.useState('');
  const [gerando, setGerando] = React.useState(false);
  const [confirmar, setConfirmar] = React.useState(null);
  const [aviso, setAviso] = React.useState(null);
  React.useEffect(() => {
    api.envios().then(setEnvios);
    carregarPdf().catch(() => {});
  }, [api]);
  const lotes = React.useMemo(() => {
    const m = new Map(),
      hoje2 = hojeLocal();
    for (const l of linhas) {
      if (l.sistema_abastecimento !== sistema || l.data < INICIO_CONTROLE) continue;
      const q = quinzena(l.data);
      if (!m.has(q.venc))
        m.set(q.venc, {
          q,
          ok: [],
          pend: [],
        });
      m.get(q.venc)[l.status === 'aprovado' ? 'ok' : 'pend'].push(l);
    }
    return [...m.values()]
      .sort((a, b) => a.q.venc.localeCompare(b.q.venc))
      .map((x) => {
        const e = envios?.[`${sistema}|${x.q.venc}`] ?? null,
          ids = new Set(e?.ids ?? []);
        const falta = x.ok.filter((l) => !ids.has(l.id));
        const aberto = hoje2 <= x.q.fim;
        return {
          ...x,
          e,
          falta,
          aberto,
          total: soma(x.ok),
          estado: !x.ok.length ? 'vazio' : !falta.length ? 'enviado' : e ? 'complemento' : 'enviar',
        };
      });
  }, [linhas, sistema, envios]);
  if (!envios) return null;
  const hoje = hojeLocal();
  const devem = lotes.filter((x) => x.estado !== 'enviado' && x.estado !== 'vazio');
  const sel =
    lotes.find((x) => x.q.venc === vencSel) ?? devem.find((x) => x.q.venc >= hoje && !x.aberto) ?? devem[0] ?? lotes.at(-1);
  const faturamentos = sel ? [...new Set(sel.ok.map((l) => l.faturamento).filter(Boolean))].sort() : [];
  const visiveis = sel ? sel.ok.filter((l) => !fat || l.faturamento === fat) : [];
  const trocar = (s) => {
    setSistema(s);
    setVencSel(null);
    setFat('');
    setConfirmar(null);
    setAviso(null);
  };
  const gerar = async (reemitir) => {
    setConfirmar(null);
    setAviso(null);
    setGerando(true);
    setVencSel(sel.q.venc);
    const complemento = !reemitir && sel.estado === 'complemento';
    const ls = reemitir ? sel.ok : sel.falta;
    try {
      const pdf = await pdfConsolidado({
        sistema,
        q: sel.q,
        linhas: ls,
        complemento,
      });
      await salvarArquivo(
        `Consolidado ${NOME_SISTEMA[sistema]} vencimento ${dataBr(sel.q.venc).replace(/\//g, '-')}${complemento ? ' complemento' : ''}.pdf`,
        pdf,
      );
      if (!reemitir) {
        setEnvios(
          await api.marcarEnviado(
            sistema,
            sel.q.venc,
            ls.map((l) => l.id),
          ),
        );
        setAviso([
          'ok',
          `PDF gerado. ${NOME_SISTEMA[sistema]} com vencimento ${dataBr(sel.q.venc)} marcado como enviado ao financeiro.`,
        ]);
      }
    } catch (e) {
      setAviso([
        'erro',
        e?.code === 'declined'
          ? 'O PDF não foi salvo, então o consolidado continua como a enviar.'
          : e?.code
            ? 'Não foi possível salvar o PDF aqui. Tente de novo pelo computador.'
            : (e?.message ?? 'Não foi possível gerar o PDF.'),
      ]);
    } finally {
      setGerando(false);
    }
  };
  const pedir = () => {
    const m = [];
    if (sel.aberto)
      m.push(`O período ainda está aberto até ${dataBr(sel.q.fim)}. O que for aprovado depois sai em um complemento.`);
    if (sel.pend.length)
      m.push(
        `${plural(sel.pend.length, 'lançamento aguarda', 'lançamentos aguardam')} conferência e não ${sel.pend.length === 1 ? 'entra' : 'entram'} neste PDF.`,
      );
    m.length
      ? setConfirmar({
          tipo: 'gerar',
          m,
        })
      : gerar(false);
  };
  const prazo = (q) => {
    const n = diasAte(q.venc);
    return n < 0 ? `venceu há ${plural(-n, 'dia', 'dias')}` : n === 0 ? 'vence hoje' : `vence em ${plural(n, 'dia', 'dias')}`;
  };
  return (
    <section className="fin">
      {' '}
      <div className="fin-topo">
        {' '}
        <div>
          {' '}
          <h2>Consolidado para o financeiro</h2>{' '}
          <p className="c-muted">Abasteceu de 1 a 15: vence dia 30. De 16 ao fim do mês: vence dia 15 do mês seguinte.</p>
        </div>{' '}
        <div className="fin-sis" role="group" aria-label="Sistema de abastecimento">
          {SISTEMA_OP.map(([k, t]) => (
            <button key={k} className={sistema === k ? 'ativo' : ''} aria-pressed={sistema === k} onClick={() => trocar(k)}>
              {t}
            </button>
          ))}
        </div>
      </div>{' '}
      <div className="fin-lotes">
        {lotes.map((x) => (
          <button
            key={x.q.venc}
            className={`lote lote-${x.estado} ${sel === x ? 'lote-sel' : ''}`}
            aria-pressed={sel === x}
            onClick={() => {
              setVencSel(x.q.venc);
              setFat('');
              setConfirmar(null);
              setAviso(null);
            }}
          >
            {' '}
            <span className="lote-st">
              {
                {
                  enviado: '✓ Enviado ao financeiro',
                  enviar: 'A enviar',
                  complemento: 'Falta complemento',
                  vazio: 'Nada aprovado ainda',
                }[x.estado]
              }
            </span>{' '}
            <b>
              {'Vencimento '}
              {dataBr(x.q.venc)}
            </b>{' '}
            <strong>{reais(x.total)}</strong>{' '}
            <small>
              {'Abastecido de '}
              {dataBr(x.q.ini).slice(0, 5)}
              {' a '}
              {dataBr(x.q.fim).slice(0, 5)}
              {x.estado === 'enviado' ? '' : ` · ${prazo(x.q)}`}
            </small>
            {x.pend.length > 0 && (
              <small>
                {plural(x.pend.length, 'aguardando', 'aguardando')}
                {' conferência'}
              </small>
            )}
          </button>
        ))}
      </div>
      {!lotes.length && (
        <p className="c-muted">
          {'Nenhum abastecimento em '}
          {NOME_SISTEMA[sistema]}.
        </p>
      )}
      {sel && (
        <div className="fin-det">
          {' '}
          <div className="c-tabela-wrap">
            {' '}
            <table className="pivo">
              {' '}
              <tbody>
                {' '}
                <tr>
                  {' '}
                  <th scope="row">Sistema de abastecimento</th> <td>{NOME_SISTEMA[sistema]}</td>
                </tr>{' '}
                <tr>
                  {' '}
                  <th scope="row">Vencimento</th> <td>{dataBr(sel.q.venc)}</td>
                </tr>{' '}
                <tr>
                  {' '}
                  <th scope="row">Faturamento</th>{' '}
                  <td>
                    {' '}
                    <select aria-label="Faturamento" value={fat} onChange={(e) => setFat(e.target.value)}>
                      {' '}
                      <option value="">(Tudo)</option>
                      {faturamentos.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  </td>
                </tr>{' '}
                <tr className="pivo-vao">
                  {' '}
                  <td colSpan={2} />
                </tr>{' '}
                <tr className="pivo-cab">
                  {' '}
                  <th scope="col">CENTRO DE CUSTO</th>{' '}
                  <th scope="col" className="num">
                    Soma de VALOR TOTAL
                  </th>
                </tr>
                {porCentro(visiveis).map(([c, t]) => (
                  <tr key={c} className="pivo-l">
                    {' '}
                    <td>{c}</td> <td className="num">{numero(t, 2)}</td>
                  </tr>
                ))}{' '}
                <tr className="pivo-tot">
                  {' '}
                  <th scope="row">Total Geral</th> <td className="num">{numero(soma(visiveis), 2)}</td>
                </tr>
              </tbody>
            </table>
          </div>{' '}
          <div className="fin-acao">
            {sel.estado === 'enviado' && (
              <p className="fin-ok">
                {'✓ Enviado ao financeiro em '}
                {dataHora(sel.e.em)}
              </p>
            )}
            {sel.estado === 'complemento' && (
              <p className="c-erro">
                {'Enviado em '}
                {dataHora(sel.e.em)}
                {', mas '}
                {plural(sel.falta.length, 'lançamento foi aprovado', 'lançamentos foram aprovados')}
                {' depois: faltam '}
                {reais(soma(sel.falta))}.
              </p>
            )}
            {sel.estado === 'enviar' && <p>Ao gerar o PDF, este consolidado fica verde: enviado ao financeiro.</p>}
            {confirmar?.tipo === 'gerar' ? (
              <div className="fin-conf">
                {confirmar.m.map((t) => (
                  <p key={t}>{t}</p>
                ))}{' '}
                <div>
                  {' '}
                  <button className="c-btn" onClick={() => setConfirmar(null)}>
                    Voltar
                  </button>{' '}
                  <button className="c-btn c-btn-primario" onClick={() => gerar(false)}>
                    Gerar mesmo assim
                  </button>
                </div>
              </div>
            ) : confirmar?.tipo === 'desfazer' ? (
              <div className="fin-conf">
                {' '}
                <p>Voltar este consolidado para “A enviar”?</p>{' '}
                <div>
                  {' '}
                  <button className="c-btn" onClick={() => setConfirmar(null)}>
                    Cancelar
                  </button>{' '}
                  <button
                    className="c-btn c-btn-perigo"
                    onClick={async () => {
                      setVencSel(sel.q.venc);
                      setEnvios(await api.desfazerEnvio(sistema, sel.q.venc));
                      setConfirmar(null);
                      setAviso(null);
                    }}
                  >
                    Desfazer envio
                  </button>
                </div>
              </div>
            ) : (
              <React.Fragment>
                {(sel.estado === 'enviar' || sel.estado === 'complemento') && (
                  <button className="c-btn c-btn-primario fin-btn" disabled={gerando || !!fat} onClick={pedir}>
                    {gerando
                      ? 'Gerando…'
                      : sel.estado === 'complemento'
                        ? 'Gerar PDF do complemento'
                        : 'Gerar PDF para o financeiro'}
                  </button>
                )}
                {fat && sel.estado !== 'enviado' && (
                  <small className="c-muted">Volte o faturamento para (Tudo) para gerar o PDF completo.</small>
                )}
                {sel.e && sel.ok.length > 0 && (
                  <button className="c-btn" disabled={gerando} onClick={() => gerar(true)}>
                    Baixar PDF completo de novo
                  </button>
                )}
                {sel.ok.length + sel.pend.length > 0 && (
                  <button className="c-btn" onClick={() => onVer(sistema, sel.q.venc)}>
                    {'Ver os '}
                    {plural(sel.ok.length + sel.pend.length, 'lançamento', 'lançamentos')}
                  </button>
                )}
                {sel.e && (
                  <button
                    className="c-link"
                    onClick={() =>
                      setConfirmar({
                        tipo: 'desfazer',
                      })
                    }
                  >
                    Desfazer envio
                  </button>
                )}
              </React.Fragment>
            )}
            {aviso && (
              <p role="status" className={aviso[0] === 'ok' ? 'c-ok-msg' : 'c-erro'}>
                {aviso[1]}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

export function Planilha({ api }) {
  const { linhas, partidas, erro } = useLinhas(api);
  const F0 = {
    mes: '',
    centro: '',
    item: '',
    busca: '',
    sistema: '',
    venc: '',
  };
  const [f, setF] = React.useState(F0);
  const [limite, setLimite] = React.useState(200);
  const [erroCsv, setErroCsv] = React.useState(null);
  const tabela = React.useRef(null);
  const ls = linhas ?? [],
    todas = React.useMemo(() => [...partidas, ...ls], [linhas, partidas]);
  const muda = (k) => (e) => {
    setF((x) => ({
      ...x,
      [k]: e.target.value,
    }));
    setLimite(200);
  };
  const medias = React.useMemo(() => mediasMensais(ls), [linhas]);
  const meses = React.useMemo(() => [...new Set(todas.map((l) => mesDe(l.data)))].sort().reverse(), [todas]);
  const centros2 = React.useMemo(() => [...new Set(ls.map((l) => l.centro_custo ?? 'Sem centro de custo'))].sort(), [linhas]);
  const vencs = React.useMemo(() => [...new Set(ls.map(vencDe).filter(Boolean))].sort().reverse(), [linhas]);
  const filtradas = React.useMemo(() => {
    const b = f.busca.trim().toLowerCase();
    return todas
      .filter(
        (l) =>
          (!f.mes || mesDe(l.data) === f.mes) &&
          (!f.centro || (l.centro_custo ?? 'Sem centro de custo') === f.centro) &&
          (!f.item || l.item === f.item) &&
          (!f.sistema || l.sistema_abastecimento === f.sistema) &&
          (!f.venc || vencDe(l) === f.venc) &&
          (!b || `${l.placa} ${l.motorista} ${l.fornecedor ?? ''} ${l.nf ?? ''}`.toLowerCase().includes(b)),
      )
      .sort((a, c) => (c.data + c.hora).localeCompare(a.data + a.hora));
  }, [todas, f]);
  const valem = filtradas.filter((l) => !l.partida);
  const total = soma(valem);
  const litros = valem.filter((l) => l.item !== 'arla' && l.item !== 'outros').reduce((s, l) => s + l.litros, 0);
  const COLS = [
    ['Competência', (l) => competencia(l.data)],
    ['Placa', (l) => <b>{placaFmt(l.placa)}</b>, (l) => l.placa],
    ['Motorista', (l) => l.motorista],
    ['Data', (l) => dataBr(l.data)],
    ['Hora', (l) => l.hora],
    ['Item', (l) => NOME_ITEM[l.item]],
    ['Litros', (l) => numero(l.litros, 2), (l) => l.litros.toFixed(3).replace('.', ','), 1],
    [
      'Valor do litro',
      (l) => (l.valor_litro ? reais(l.valor_litro, 2) : '—'),
      (l) => (l.valor_litro ? l.valor_litro.toFixed(3).replace('.', ',') : ''),
      1,
    ],
    [
      'Mudou no posto',
      (l) => {
        const v = varia(l);
        return l.partida ? (
          ''
        ) : v == null ? (
          '1º registro'
        ) : !v ? (
          'igual'
        ) : (
          <span className={v > 0 ? 'pn-ruim' : 'pn-bom'} title={`Antes: ${reais(antes.get(l.id), 2)}`}>
            {v > 0 ? '▲ ' : '▼ '}
            {reais(Math.abs(v), 2)}
          </span>
        );
      },
      (l) => (varia(l) == null ? '' : varia(l).toFixed(2).replace('.', ',')),
      1,
    ],
    ['Valor total', (l) => reais(l.valor_total), (l) => l.valor_total.toFixed(2).replace('.', ','), 1],
    [
      'KM',
      (l) => (l.km ? numero(l.km, Number.isInteger(l.km) ? 0 : 2) : '—'),
      (l) => (l.km == null ? '' : String(l.km).replace('.', ',')),
      1,
    ],
    [
      'Média do mês',
      (l) => {
        const m = med(l);
        return m?.media != null ? (m.suspeita ? '⚠ verificar KM' : numero(m.media, 2)) : '';
      },
      (l) => med(l)?.media?.toFixed(2).replace('.', ',') ?? '',
      1,
    ],
    ['NF', (l) => l.nf ?? ''],
    ['Faturamento', (l) => l.faturamento ?? ''],
    ['Fornecedor', (l) => l.fornecedor ?? ''],
    ['Lançamento financeiro', (l) => l.lancamento_financeiro ?? ''],
    ['Centro de custo', (l) => l.centro_custo ?? ''],
    ['Sistema de abastecimento', (l) => NOME_SISTEMA[l.sistema_abastecimento] ?? ''],
    ['Vencimento', (l) => (vencDe(l) ? dataBr(vencDe(l)) : '')],
    ['Carga', (l) => NOME_CARGA[l.carga] ?? ''],
    ['Origem', (l) => l.origem ?? ''],
    ['Destino', (l) => l.destino ?? ''],
    ['Porte', (l) => nomePorte(l.porte)],
    [
      'Entra no consumo',
      (l) => (l.partida ? '' : l.fora_consumo || l.item === 'outros' ? 'Não' : l.item === 'arla' ? 'ARLA à parte' : 'Sim'),
    ],
    ['Status', (l) => (l.partida ? (l.tipo === 'ficticio' ? 'Partida (fictício)' : 'Partida (outubro)') : NOME_STATUS[l.status])],
  ];
  const antes = React.useMemo(() => {
    const ult = new Map(),
      r = new Map();
    for (const l of [...ls].sort((a, c) => (a.data + a.hora).localeCompare(c.data + c.hora))) {
      if (!l.valor_litro || l.item === 'outros' || l.litros <= 1.5) continue;
      const k = l.fornecedor + '|' + l.item;
      if (ult.has(k)) r.set(l.id, ult.get(k));
      ult.set(k, l.valor_litro);
    }
    return r;
  }, [linhas]);
  const varia = (l) => (antes.has(l.id) ? +(l.valor_litro - antes.get(l.id)).toFixed(2) : null);
  const med = (l) =>
    l.partida || l.fora_consumo || l.item === 'arla' || l.item === 'outros' ? null : medias.get(l.placa)?.get(mesDe(l.data));
  const exportar = async () => {
    setErroCsv(null);
    const csv = [COLS.map((c) => c[0].toUpperCase()), ...filtradas.map((l) => COLS.map((c) => (c[2] ?? c[1])(l)))]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';'))
      .join('\r\n');
    try {
      await salvarArquivo(
        `abastecimentos${f.mes ? '-' + f.mes : ''}.csv`,
        new Blob(['\uFEFF' + csv], {
          type: 'text/csv;charset=utf-8',
        }),
      );
    } catch (e) {
      if (e?.code !== 'declined') setErroCsv('Não foi possível salvar o arquivo aqui.');
    }
  };
  if (!linhas)
    return (
      <div className="c-pagina">
        {' '}
        <p className="c-muted">Carregando…</p>
      </div>
    );
  const sel = (t, k, op, todos) => (
    <label>
      {t}{' '}
      <select className="c-input" value={f[k]} onChange={muda(k)}>
        {' '}
        <option value="">{todos}</option>
        {op.map(([v, n]) => (
          <option key={v} value={v}>
            {n}
          </option>
        ))}
      </select>
    </label>
  );
  const comFiltro = Object.values(f).some(Boolean);
  return (
    <div className="c-pagina c-pagina-larga">
      {' '}
      <Consolidado
        api={api}
        linhas={ls}
        onVer={(sistema, venc) => {
          setF({
            ...F0,
            sistema,
            venc,
          });
          setLimite(200);
          tabela.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }}
      />{' '}
      <h2 ref={tabela} className="fin-h">
        Todos os lançamentos
      </h2>{' '}
      <p className="c-muted">
        Formato da planilha de controle: uma linha por item, com combustível e ARLA separados. Não mostra os descartados. As
        linhas de outubro são só o ponto de partida do KM e não entram nos totais.
      </p>
      {erro && <p className="c-erro">{erro}</p>}{' '}
      <div className="c-filtros">
        {sel(
          'Competência',
          'mes',
          meses.map((m) => [m, nomeMes(m)]),
          'Todas',
        )}
        {sel('Sistema', 'sistema', Object.entries(NOME_SISTEMA), 'Todos')}
        {sel(
          'Vencimento',
          'venc',
          vencs.map((v) => [v, dataBr(v)]),
          'Todos',
        )}
        {sel(
          'Centro de custo',
          'centro',
          centros2.map((c) => [c, c]),
          'Todos',
        )}
        {sel(
          'Item',
          'item',
          ITENS.map((i) => [i, NOME_ITEM[i]]),
          'Todos',
        )}{' '}
        <label>
          Buscar{' '}
          <input className="c-input" placeholder="Placa, motorista, posto ou NF" value={f.busca} onChange={muda('busca')} />
        </label>
        {comFiltro && (
          <button className="c-btn" onClick={() => setF(F0)}>
            Limpar filtros
          </button>
        )}{' '}
        <button className="c-btn c-btn-primario" onClick={exportar}>
          Exportar para Excel
        </button>
      </div>
      {erroCsv && <p className="c-erro">{erroCsv}</p>}{' '}
      <div className="c-resumo">
        {' '}
        <div>
          {' '}
          <span>Lançamentos</span> <b>{numero(valem.length)}</b>
        </div>{' '}
        <div>
          {' '}
          <span>Litros de combustível</span> <b>{numero(litros, 2)}</b>
        </div>{' '}
        <div>
          {' '}
          <span>Valor total</span> <b>{reais(total)}</b>
        </div>
      </div>{' '}
      <div className="c-tabela-wrap">
        {' '}
        <table className="c-tabela c-planilha">
          {' '}
          <thead>
            {' '}
            <tr>
              {COLS.map((c) => (
                <th key={c[0]} className={c[3] ? 'num' : ''}>
                  {c[0]}
                </th>
              ))}
            </tr>
          </thead>{' '}
          <tbody>
            {filtradas.slice(0, limite).map((l) => (
              <tr key={l.id}>
                {COLS.map((c) => (
                  <td key={c[0]} className={c[3] ? 'num' : ''}>
                    {c[1](l)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {filtradas.length > limite && (
        <button className="c-btn" onClick={() => setLimite((x) => x + 300)}>
          Mostrar mais ({numero(filtradas.length - limite)}
          {' restantes)'}
        </button>
      )}{' '}
      <p className="c-nota">
        “Média do mês”: do último KM do mês anterior até o último KM do mês, dividido pelos litros do mês. ARLA não entra na
        média.
      </p>
    </div>
  );
}
