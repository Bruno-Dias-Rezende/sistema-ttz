// @ts-nocheck
'use client';
import * as React from 'react';
import { Fechamento } from '@/components/combustivel/Fechamento';
import { Historico, pdfGuardado } from '@/components/combustivel/Historico';
import { SISTEMA_OP, useLinhas } from '@/components/combustivel/comum';
import { carregarPdf, pdfConsolidado, salvarArquivo } from '@/lib/combustivel/arquivos';
import { competencia, dataBr, mediasMensais, mesDe, nomeMes, nomePorte } from '@/lib/combustivel/consumo';
import {
  INICIO_CONTROLE,
  ITENS,
  diasAte,
  hojeLocal,
  liberaEm,
  plural,
  porCentro,
  quinzena,
  soma,
  vencDe,
} from '@/lib/combustivel/financeiro';
import { NOME_AVULSO, NOME_CARGA, NOME_ITEM, NOME_SISTEMA, NOME_STATUS, dataHora, numero, placaFmt, reais } from '@/lib/combustivel/tipos';

function Financeiro({ api, linhas, onVer }) {
  const [aba, setAba] = React.useState('fechar');
  const [ir, setIr] = React.useState(null);
  return (
    <div>
      <div className="fin-abas" role="group" aria-label="Fechamentos">
        {[
          ['fechar', 'Fechar período'],
          ['historico', 'Histórico de fechamentos'],
        ].map(([k, t]) => (
          <button
            key={k}
            className={aba === k ? 'ativo' : ''}
            aria-pressed={aba === k}
            onClick={() => {
              setIr(null);
              setAba(k);
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {aba === 'fechar' ? (
        <Consolidado api={api} linhas={linhas} onVer={onVer} ir={ir} onHistorico={() => setAba('historico')} />
      ) : (
        <Historico
          api={api}
          linhas={linhas}
          onVer={onVer}
          onFechar={(sistema, venc) => {
            setIr({ sistema, venc });
            setAba('fechar');
          }}
        />
      )}
    </div>
  );
}

function Consolidado({ api, linhas, onVer, ir, onHistorico }) {
  const [sistema, setSistema] = React.useState(ir?.sistema ?? 'ctf');
  const [envios, setEnvios] = React.useState(null);
  const [vencSel, setVencSel] = React.useState(ir?.venc ?? null);
  const [motivo, setMotivo] = React.useState('');
  const [fat, setFat] = React.useState('');
  const [gerando, setGerando] = React.useState(false);
  const [confirmar, setConfirmar] = React.useState(null);
  const [aviso, setAviso] = React.useState(null);
  React.useEffect(() => {
    api
      .envios()
      .then(setEnvios)
      .catch((e) => setAviso(['erro', e?.message ?? 'Não foi possível abrir os fechamentos.']));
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
  if (!envios)
    return (
      <section className="fin">
        <p className={aviso ? 'c-erro' : 'c-muted'}>{aviso ? aviso[1] : 'Carregando…'}</p>
      </section>
    );
  const hoje = hojeLocal();
  const devem = lotes.filter((x) => x.estado !== 'enviado' && x.estado !== 'vazio');
  const sel =
    lotes.find((x) => x.q.venc === vencSel) ?? devem.find((x) => x.q.venc >= hoje && !x.aberto) ?? devem[0] ?? lotes.at(-1);
  // enviados há mais de 45 dias ficam só no histórico
  const naTela = lotes.filter((x) => x.estado !== 'enviado' || x === sel || diasAte(x.q.venc) >= -45);
  const faturamentos = sel ? [...new Set(sel.ok.map((l) => l.faturamento).filter(Boolean))].sort() : [];
  const visiveis = sel ? sel.ok.filter((l) => !fat || l.faturamento === fat) : [];
  // amarelo = esperar; azul = hora de fechar; vermelho = atrasado; verde = enviado; cinza = nada aprovado
  const espera = (x) => (x.estado === 'enviar' || x.estado === 'complemento') && hoje < liberaEm(x.q.venc);
  const cor = (x) =>
    x.estado === 'enviado' || x.estado === 'vazio' ? x.estado : espera(x) ? 'espera' : hoje > x.q.venc ? 'atrasado' : 'pronto';
  const etiqueta = (x) =>
    x.estado === 'enviado'
      ? '✓ Enviado ao financeiro'
      : x.estado === 'vazio'
        ? 'Nada aprovado ainda'
        : espera(x)
          ? '🔒 Ainda não pode fechar'
          : x.estado === 'complemento'
            ? hoje > x.q.venc
              ? 'Atrasado: falta complemento'
              : 'Falta complemento'
            : hoje > x.q.venc
              ? 'Atrasado: falta enviar'
              : 'Pode fechar agora';
  const cedo = !!sel && hoje < liberaEm(sel.q.venc);
  const trocar = (s) => {
    setSistema(s);
    setVencSel(null);
    setFat('');
    setConfirmar(null);
    setAviso(null);
  };
  const montarPdf = (ls, complemento) =>
    pdfConsolidado({
      sistema,
      q: sel.q,
      linhas: ls,
      complemento,
    });
  const nomePdf = (complemento) =>
    `Consolidado ${NOME_SISTEMA[sistema]} vencimento ${dataBr(sel.q.venc).replace(/\//g, '-')}${complemento ? ' complemento' : ''}.pdf`;
  const baixarDeNovo = async () => {
    setAviso(null);
    setGerando(true);
    try {
      let ult = [];
      for (const e of await api.historico())
        if (e.sistema === sistema && e.venc === sel.q.venc) ult = e.acao === 'desfez' ? [] : [...ult, e];
      await pdfGuardado(api, ult);
    } catch (e) {
      setAviso(['erro', e?.message ?? 'Não foi possível gerar o PDF.']);
    } finally {
      setGerando(false);
    }
  };
  // 1º clique: o banco diz se a data permite; só então abre a confirmação
  const pedir = async () => {
    setAviso(null);
    setGerando(true);
    setVencSel(sel.q.venc);
    try {
      const s = await api.situacaoEnvio(sel.q.venc);
      if (s.situacao === 'cedo') {
        setAviso([
          'erro',
          `Fechamento bloqueado: o vencimento ${dataBr(sel.q.venc)} só pode ser fechado a partir de ${dataBr(s.libera)}. Hoje é ${dataBr(s.hoje)}.`,
        ]);
        return;
      }
      setConfirmar({
        tipo: 'gerar',
        ls: sel.falta,
        d: {
          sistema,
          q: sel.q,
          complemento: sel.estado === 'complemento',
          total: soma(sel.falta),
          qtd: sel.falta.length,
          centros: porCentro(sel.falta),
          pendentes: sel.pend.length,
          semSistema: linhas.filter(
            (l) => !l.sistema_abastecimento && l.status === 'pendente' && l.data >= sel.q.ini && l.data <= sel.q.fim,
          ).length,
          situacao: s,
        },
      });
    } catch (e) {
      setAviso(['erro', e?.message ?? 'Não foi possível abrir o fechamento.']);
    } finally {
      setGerando(false);
    }
  };
  // Confirmou: monta o PDF, grava o envio no banco e só depois baixa. Se o banco recusar, nenhum PDF sai.
  const fechar = async (motivo) => {
    const { ls, d } = confirmar;
    setGerando(true);
    setConfirmar({ ...confirmar, erro: null });
    try {
      const pdf = await montarPdf(ls, d.complemento);
      const novos = await api.marcarEnviado(
        sistema,
        d.q.venc,
        ls.map((l) => l.id),
        motivo,
      );
      setConfirmar(null);
      setEnvios(novos);
      try {
        await salvarArquivo(nomePdf(d.complemento), pdf);
        setAviso([
          'ok',
          `Fechamento feito: ${NOME_SISTEMA[sistema]}, ${reais(d.total)}, pagamento em ${dataBr(d.q.venc)}. O PDF foi baixado; agora é só mandar ao financeiro.`,
        ]);
      } catch {
        setAviso(['erro', 'O fechamento foi gravado, mas o PDF não baixou. Clique em “Baixar PDF completo de novo”.']);
      }
    } catch (e) {
      setConfirmar({ tipo: 'gerar', ls, d, erro: e?.message ?? 'Não foi possível gerar o PDF.' });
    } finally {
      setGerando(false);
    }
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
        {naTela.map((x) => (
          <button
            key={x.q.venc}
            className={`lote lote-${cor(x)} ${sel === x ? 'lote-sel' : ''}`}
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
              {etiqueta(x)}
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
              {espera(x) ? `. Fecha de ${dataBr(liberaEm(x.q.venc)).slice(0, 5)} a ${dataBr(x.q.venc).slice(0, 5)}` : ''}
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
      {naTela.length < lotes.length && (
        <button className="c-link fin-antigos" onClick={onHistorico}>
          {'Ver mais '}
          {plural(lotes.length - naTela.length, 'fechamento antigo', 'fechamentos antigos')}
          {' no histórico'}
        </button>
      )}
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
                {sel.e.por ? ` por ${sel.e.por}` : ''}
              </p>
            )}
            {sel.e?.motivo && (
              <p className="c-muted">
                {'Motivo do atraso: '}
                {sel.e.motivo}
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
            {(sel.estado === 'enviar' || sel.estado === 'complemento') &&
              (cedo ? (
                <p className="fin-trava">
                  <b>
                    {'🔒 Abre em '}
                    {dataBr(liberaEm(sel.q.venc))}
                  </b>
                  <br />
                  {'O fechamento só pode ser feito de '}
                  {dataBr(liberaEm(sel.q.venc)).slice(0, 5)}
                  {' a '}
                  {dataBr(sel.q.venc).slice(0, 5)}, nos 3 dias até o vencimento.
                </p>
              ) : hoje > sel.q.venc ? (
                <p className="fin-trava fin-trava-atraso">
                  <b>Fechamento atrasado.</b> O vencimento já passou: para fechar, será preciso escrever o motivo.
                </p>
              ) : (
                <p>Dentro do prazo. Ao gerar o PDF, este consolidado fica verde: enviado ao financeiro.</p>
              ))}
            {confirmar?.tipo === 'desfazer' ? (
              <div className="fin-conf">
                {' '}
                <p>
                  <b>Desfazer o envio de {reais(sel.total)}?</b> Ele volta a ficar em aberto. O histórico guarda que foi desfeito,
                  com o seu nome e o motivo.
                </p>
                <label htmlFor="desf-m">Motivo</label>
                <textarea
                  id="desf-m"
                  className="c-input"
                  rows={2}
                  maxLength={300}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                />
                <div>
                  {' '}
                  <button className="c-btn" onClick={() => setConfirmar(null)}>
                    Cancelar
                  </button>{' '}
                  <button
                    className="c-btn c-btn-perigo"
                    disabled={gerando || motivo.trim().length < 5}
                    onClick={async () => {
                      setVencSel(sel.q.venc);
                      setGerando(true);
                      try {
                        setEnvios(await api.desfazerEnvio(sistema, sel.q.venc, motivo.trim()));
                        setConfirmar(null);
                        setAviso(null);
                      } catch (e) {
                        setAviso(['erro', e?.message ?? 'Não foi possível desfazer.']);
                      } finally {
                        setGerando(false);
                      }
                    }}
                  >
                    Desfazer envio
                  </button>
                </div>
              </div>
            ) : (
              <React.Fragment>
                {(sel.estado === 'enviar' || sel.estado === 'complemento') && (
                  <button className="c-btn c-btn-primario fin-btn" disabled={gerando || !!fat || cedo} onClick={pedir}>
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
                  <button className="c-btn" disabled={gerando} onClick={baixarDeNovo}>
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
                    onClick={() => {
                      setMotivo('');
                      setAviso(null);
                      setConfirmar({ tipo: 'desfazer' });
                    }}
                  >
                    Desfazer envio
                  </button>
                )}
              </React.Fragment>
            )}
            {confirmar?.tipo === 'gerar' && (
              <Fechamento
                d={confirmar.d}
                gerando={gerando}
                erro={confirmar.erro ?? null}
                onVoltar={() => setConfirmar(null)}
                onConfirmar={fechar}
              />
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
      (l) => (l.partida ? '' : l.fora_consumo || l.item === 'outros' ? (l.avulso ? `Não (${NOME_AVULSO[l.avulso]})` : 'Não') : l.item === 'arla' ? 'ARLA à parte' : 'Sim'),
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
      <Financeiro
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
