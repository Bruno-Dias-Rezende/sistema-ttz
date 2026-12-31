'use client';
// Histórico de fechamentos: quanto foi gasto em cada mês e tudo o que aconteceu com cada envio ao financeiro.
import * as React from 'react';
import { diaXl, gerarXlsx, pdfConsolidado, salvarArquivo } from '@/lib/combustivel/arquivos';
import { dataBr, nomeMes } from '@/lib/combustivel/consumo';
import { lotesDoHistorico, somaCentros, type Lote } from '@/lib/combustivel/fechamentos';
import { hojeLocal } from '@/lib/combustivel/financeiro';
import { NOME_SISTEMA, numero, reais } from '@/lib/combustivel/tipos';
import type { ConferenciaApi, Fechamento, LinhaPlanilha } from '@/lib/combustivel/tipos';

const ACAO = { fechou: 'Fechou', complemento: 'Complemento', desfez: 'Desfez o envio' } as const;
const quando = (d: string) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).replace(',', ' às');
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;
const somar = (ls: Lote[], k: 'valor' | 'falta') => Math.round(ls.reduce((s, x) => s + x[k] * 100, 0)) / 100;

// PDF montado com a cópia guardada no dia do envio
export async function pdfGuardado(api: ConferenciaApi, eventos: Fechamento[]) {
  const linhas = await api.linhasFechamento(eventos.map((e) => e.id));
  const u = eventos[eventos.length - 1];
  const complemento = eventos.length === 1 && u.acao === 'complemento';
  await salvarArquivo(
    `Consolidado ${NOME_SISTEMA[u.sistema]} vencimento ${dataBr(u.venc).replace(/\//g, '-')}${complemento ? ' complemento' : ''}.pdf`,
    await pdfConsolidado({ sistema: u.sistema, q: { ini: u.ini, fim: u.fim, venc: u.venc }, linhas, complemento, em: u.em }),
  );
}

export function Historico({ api, linhas, onVer, onFechar }: {
  api: ConferenciaApi; linhas: LinhaPlanilha[]; onVer: (sistema: string, venc: string) => void; onFechar: (sistema: string, venc: string) => void;
}) {
  const [eventos, setEventos] = React.useState<Fechamento[] | null>(null);
  const [erro, setErro] = React.useState<string | null>(null);
  const [ano, setAno] = React.useState('');
  const [mes, setMes] = React.useState('');
  const [sistema, setSistema] = React.useState('');
  const [aberto, setAberto] = React.useState<string | null>(null);
  const falhou = (e: unknown) => setErro(e instanceof Error ? e.message : 'Não foi possível completar. Tente de novo.');
  React.useEffect(() => { api.historico().then(setEventos).catch(falhou); }, [api]);
  const lotes = React.useMemo(() => (eventos ? lotesDoHistorico(eventos, linhas) : []), [eventos, linhas]);
  if (erro && !eventos) return <section className="fin"><p role="alert" className="c-erro">{erro}</p></section>;
  if (!eventos) return <section className="fin"><p className="c-muted">Carregando…</p></section>;

  const anos = [...new Set(lotes.map((x) => x.mes.slice(0, 4)))].sort().reverse();
  const anoSel = ano || anos[0] || '';
  const doAno = lotes.filter((x) => x.mes.startsWith(anoSel) && (!sistema || x.sistema === sistema));
  const meses = [...new Set(doAno.map((x) => x.mes))].sort();
  const mesSel = meses.includes(mes) ? mes : '';
  const vis = mesSel ? doAno.filter((x) => x.mes === mesSel) : doAno;
  const porMes = meses.map((m) => { const l = doAno.filter((x) => x.mes === m); return { m, v: somar(l, 'valor'), falta: somar(l, 'falta'), pend: l.reduce((s, x) => s + x.pendentes, 0) }; });
  const completos = porMes.filter((x) => x.v > 0 && !x.falta && !x.pend);
  const maior = porMes.reduce<{ m: string; v: number } | null>((a, x) => (x.v > 0 && (!a || x.v > a.v) ? x : a), null);
  const topo = Math.max(1, ...porMes.map((x) => x.v));
  const centros = somaCentros(vis);
  const fechado = somar(vis, 'valor'), falta = somar(vis, 'falta');
  const hoje = hojeLocal(), atrasado = (x: Lote) => x.falta > 0 && x.venc < hoje;
  const nAtraso = vis.filter(atrasado).length;
  const nomeSel = mesSel ? nomeMes(mesSel) : anoSel;

  const excel = async () => {
    setErro(null);
    try {
      await salvarArquivo(`Historico de fechamentos ${mesSel || anoSel}.xlsx`, gerarXlsx([
        { nome: 'Fechamentos', moeda: [6, 7], colunas: ['Mês', 'Sistema', 'Abastecidos de', 'Abastecidos até', 'Pagamento', 'Lançamentos', 'Valor fechado', 'Falta fechar', 'Fechado em', 'Fechado por'],
          linhas: vis.map((x) => { const u = x.validos.at(-1); return [nomeMes(x.mes), NOME_SISTEMA[x.sistema], diaXl(x.ini), diaXl(x.fim), diaXl(x.venc), x.qtd, x.valor, x.falta, u ? quando(u.em) : '', u?.por ?? '']; }) },
        { nome: 'Centro de custo', moeda: [4], colunas: ['Mês', 'Sistema', 'Pagamento', 'Centro de custo', 'Valor fechado'],
          linhas: vis.flatMap((x) => x.centros.map(([c, v]) => [nomeMes(x.mes), NOME_SISTEMA[x.sistema], diaXl(x.venc), c, v])) },
        { nome: 'Movimentos', moeda: [6], colunas: ['Data e hora', 'Ação', 'Quem', 'Sistema', 'Pagamento', 'Lançamentos', 'Valor', 'Motivo'],
          linhas: vis.flatMap((x) => x.eventos).sort((a, b) => a.id - b.id).map((e) => [quando(e.em), ACAO[e.acao], e.por ?? '', NOME_SISTEMA[e.sistema], diaXl(e.venc), e.qtd, e.acao === 'desfez' ? -e.valor : e.valor, e.motivo ?? '']) },
      ]));
    } catch (e) { falhou(e); }
  };
  const pdf = async (ev: Fechamento[]) => { setErro(null); try { await pdfGuardado(api, ev); } catch (e) { falhou(e); } };

  return (
    <section className="fin hist">
      <div className="fin-topo">
        <div>
          <h2>Histórico de fechamentos</h2>
          <p className="c-muted">O que já foi fechado para o financeiro, pelo mês em que o veículo abasteceu. Cada registro fica guardado e ninguém altera nem apaga pela tela.</p>
        </div>
      </div>
      {!lotes.length ? <p>Nenhum fechamento ainda. O primeiro aparece aqui assim que você gerar o PDF em “Fechar período”.</p> : <>
        <div className="c-filtros">
          <label>Ano<select className="c-input" value={anoSel} onChange={(e) => { setAno(e.target.value); setMes(''); }}>{anos.map((a) => <option key={a}>{a}</option>)}</select></label>
          <label>Mês<select className="c-input" value={mesSel} onChange={(e) => setMes(e.target.value)}><option value="">Todos</option>{meses.map((m) => <option key={m} value={m}>{nomeMes(m)}</option>)}</select></label>
          <label>Sistema<select className="c-input" value={sistema} onChange={(e) => setSistema(e.target.value)}><option value="">CTF e Boleto</option><option value="ctf">CTF</option><option value="boleto">Boleto</option></select></label>
          <button className="c-btn" onClick={excel}>Baixar Excel</button>
        </div>
        <div className="hist-nums">
          <div><span>Fechado em {nomeSel}</span><b>{reais(fechado)}</b><small>{plural(vis.reduce((s, x) => s + x.qtd, 0), 'lançamento', 'lançamentos')}</small></div>
          <div className={nAtraso ? 'hist-falta' : ''}><span>Falta fechar</span><b>{reais(falta)}</b><small>{!falta ? 'tudo fechado' : nAtraso ? plural(nAtraso, 'fechamento atrasado', 'fechamentos atrasados') : 'dentro do prazo'}</small></div>
          {!mesSel && <div><span>Média por mês</span><b>{completos.length ? reais(completos.reduce((s, x) => s + x.v, 0) / completos.length) : '—'}</b><small>{completos.length ? `${plural(completos.length, 'mês', 'meses')} com tudo fechado` : 'nenhum mês com tudo fechado'}</small></div>}
          {!mesSel && <div><span>Mês mais caro</span><b>{maior ? nomeMes(maior.m) : '—'}</b><small>{maior ? reais(maior.v) : ''}</small></div>}
        </div>
        {fechado > 0 && (
          <div className="hist-graf">
            <div>
              <h3>Fechado por mês</h3>
              <div className="pn-cols">
                {porMes.map((x) => (
                  <button key={x.m} className={x.m === mesSel ? 'pn-sel' : ''} aria-pressed={x.m === mesSel} title="Clique para ver só este mês" onClick={() => setMes(x.m === mesSel ? '' : x.m)}>
                    <b>{reais(x.v)}</b><i style={{ height: Math.max(2, (x.v / topo) * 110) }} /><span>{nomeMes(x.m)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div>
              <h3>Por centro de custo</h3>
              <ul className="hist-cc">
                {centros.map(([c, v]) => (
                  <li key={c}><span>{c}</span><b>{reais(v)}</b><small>{numero((v / fechado) * 100, 1)}%</small><i><i style={{ width: `${(v / centros[0][1]) * 100}%` }} /></i></li>
                ))}
              </ul>
            </div>
          </div>
        )}
        {erro && <p role="alert" className="c-erro">{erro}</p>}
        {[...porMes].reverse().filter((x) => !mesSel || x.m === mesSel).map((g) => (
          <div key={g.m} className="hist-mes">
            <h3><span>{nomeMes(g.m)}</span><b>{reais(g.v)}</b></h3>
            {vis.filter((x) => x.mes === g.m).map((x) => {
              const u = x.validos.at(-1), on = aberto === x.chave;
              return (
                <div key={x.chave} className={`hist-lote ${on ? 'on' : ''}`}>
                  <button className="hist-linha" aria-expanded={on} onClick={() => setAberto(on ? null : x.chave)}>
                    <span className="hist-sis">{NOME_SISTEMA[x.sistema]}</span>
                    <span><small>Abastecido</small>{dataBr(x.ini).slice(0, 5)} a {dataBr(x.fim).slice(0, 5)}</span>
                    <span><small>Pagamento</small>{dataBr(x.venc)}</span>
                    <span><small>{u ? 'Fechado em' : 'Situação'}</small>{u ? `${quando(u.em)}${u.por ? ` · ${u.por}` : ''}` : x.eventos.length ? 'Envio desfeito' : 'Ainda não fechado'}</span>
                    <span className="hist-val"><b>{u ? reais(x.valor) : '—'}</b>{x.falta > 0 && <small className={atrasado(x) ? 'pn-ruim' : ''}>falta {reais(x.falta)}</small>}</span>
                    <span aria-hidden="true" className="hist-seta">{on ? '▲' : '▼'}</span>
                  </button>
                  {on && (
                    <div className="hist-det">
                      {x.hoje != null && x.hoje !== x.valor && <p className="fin-trava fin-trava-atraso"><b>Atenção:</b> estes lançamentos somam {reais(x.hoje)} hoje, mas foram enviados com {reais(x.valor)}. Algum valor mudou depois do envio.</p>}
                      {x.centros.length > 0 && (
                        <div>
                          <h4>Por centro de custo</h4>
                          <dl className="fech-dados">{x.centros.map(([c, v]) => <div key={c}><dt>{c}</dt><dd>{reais(v)}</dd></div>)}<div className="fech-pag"><dt>{plural(x.qtd, 'lançamento', 'lançamentos')}</dt><dd>{reais(x.valor)}</dd></div></dl>
                        </div>
                      )}
                      {x.eventos.length > 0 && (
                        <div>
                          <h4>O que aconteceu</h4>
                          <ol className="hist-ev">
                            {x.eventos.map((e) => (
                              <li key={e.id} className={`ev-${e.acao}`}>
                                <b>{ACAO[e.acao]}: {reais(e.valor)}</b>
                                <small>{quando(e.em)}{e.por ? ` · ${e.por}` : ''} · {plural(e.qtd, 'lançamento', 'lançamentos')}</small>
                                {e.motivo && <small>Motivo: {e.motivo}</small>}
                                {e.acao !== 'desfez' && <button className="c-link" onClick={() => pdf([e])}>Baixar o PDF deste envio</button>}
                              </li>
                            ))}
                          </ol>
                        </div>
                      )}
                      <div className="hist-acoes">
                        {x.validos.length > 1 && <button className="c-btn" onClick={() => pdf(x.validos)}>Baixar PDF com tudo</button>}
                        {(x.falta > 0 || x.pendentes > 0) && <button className="c-btn c-btn-primario" onClick={() => onFechar(x.sistema, x.venc)}>Ir para o fechamento</button>}
                        <button className="c-btn" onClick={() => onVer(x.sistema, x.venc)}>Ver os lançamentos</button>
                        {x.pendentes > 0 && <small className="c-muted">{plural(x.pendentes, 'lançamento aguarda', 'lançamentos aguardam')} conferência.</small>}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        <p className="c-nota">PIX e à vista não têm fechamento, por isso não entram aqui. O gasto completo está na aba Gastos.</p>
      </>}
    </section>
  );
}
