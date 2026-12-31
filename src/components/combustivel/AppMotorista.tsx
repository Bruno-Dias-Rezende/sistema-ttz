// @ts-nocheck
'use client';
import * as React from 'react';
import { Abastecer } from '@/components/combustivel/Abastecer';
import { Carregando, Marca } from '@/components/combustivel/comum';
import { PORTES } from '@/lib/combustivel/consumo';
import { filaOffline } from '@/lib/combustivel/fila-offline';
import { agendarEnvioSegundoPlano, ativarOffline, sessaoGuardada } from '@/lib/combustivel/offline';
import { NOME_AVULSO, NOME_COMBUSTIVEL, dataHora, numero, placaFmt, primeiroNome, reais } from '@/lib/combustivel/tipos';
import { MARCA } from '@/lib/marca';

export const soDigitos = (s, max = 7) => s.replace(/\D/g, '').slice(0, max);

export function AppMotorista({ api }) {
  const [tela, setTela] = React.useState({
    t: 'carregando',
  });
  const [sessao, setSessao] = React.useState(null);
  const [aviso, setAviso] = React.useState(null);
  const [naFila, setNaFila] = React.useState(0);
  const [online, setOnline] = React.useState(true);
  const enviandoFila = React.useRef(false);
  const avisar = React.useCallback((tipo, texto) => {
    setAviso({
      tipo,
      texto,
    });
    window.setTimeout(() => setAviso(null), 4500);
  }, []);
  const carregar2 = React.useCallback(async () => {
    try {
      const s = await api.sessao();
      if (s.status !== 'ok') {
        sessaoGuardada.gravar(null);
        setSessao(null);
        setTela({
          t: 'login',
        });
        return;
      }
      sessaoGuardada.gravar(s);
      setSessao(s);
      setTela(
        s.veiculo
          ? {
              t: 'inicio',
            }
          : {
              t: 'veiculos',
            },
      );
    } catch {
      const guardada = sessaoGuardada.ler();
      if (guardada) {
        setSessao(guardada);
        setTela(
          guardada.veiculo
            ? {
                t: 'inicio',
              }
            : {
                t: 'veiculos',
              },
        );
      } else {
        setTela({
          t: 'login',
        });
        avisar('erro', 'Sem conexão. No primeiro acesso é preciso internet.');
      }
    }
  }, [api, avisar]);
  const enviarFila = React.useCallback(async () => {
    if (enviandoFila.current) return;
    enviandoFila.current = true;
    try {
      const itens = await filaOffline.listar();
      setNaFila(itens.length);
      for (const it of itens) {
        try {
          const r = await api.registrar(it);
          if (r.status === 'ok' || r.status === 'erro') await filaOffline.remover(it.chave);
          if (r.status === 'ok') avisar('ok', 'Abastecimento guardado no celular foi enviado.');
          if (r.status === 'erro') avisar('erro', `Um registro guardado não foi aceito: ${r.mensagem ?? ''}`);
        } catch {
          break;
        }
      }
      setNaFila((await filaOffline.listar()).length);
    } catch {
    } finally {
      enviandoFila.current = false;
    }
  }, [api, avisar]);
  React.useEffect(() => {
    window.__appAbriu = true; // desliga o aviso de src/app/m/layout.tsx
    carregar2();
    enviarFila();
    ativarOffline();
    setOnline(navigator.onLine);
    const on = () => {
      setOnline(true);
      enviarFila();
    };
    const off = () => setOnline(false);
    const visivel = () => document.visibilityState === 'visible' && navigator.onLine && enviarFila();
    const msgSW = (e) =>
      e.data?.tipo === 'fila-atualizada' &&
      filaOffline
        .listar()
        .then((l) => setNaFila(l.length))
        .catch(() => {});
    const timer = window.setInterval(() => navigator.onLine && enviarFila(), 6e4);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    document.addEventListener('visibilitychange', visivel);
    navigator.serviceWorker?.addEventListener('message', msgSW);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
      document.removeEventListener('visibilitychange', visivel);
      navigator.serviceWorker?.removeEventListener('message', msgSW);
      window.clearInterval(timer);
    };
  }, [carregar2, enviarFila]);
  const sair = async () => {
    await api.logout();
    setSessao(null);
    setTela({
      t: 'login',
    });
  };
  return (
    <div className="m-app">
      {' '}
      <header className="m-topo">
        {' '}
        <Marca /> <span className="m-modulo">Combustível</span>
      </header>
      {aviso && (
        <div className={`m-aviso m-aviso-${aviso.tipo}`} role="status">
          {aviso.texto}
        </div>
      )}
      {!online && (
        <div className="m-aviso m-aviso-offline">
          Sem internet. Você pode registrar normalmente: o envio acontece quando o sinal voltar.
        </div>
      )}
      {naFila > 0 && (
        <div className="m-aviso m-aviso-fila">
          {' '}
          <span>
            {'⏳ '}{' '}
            <b>
              {naFila}
              {' abastecimento'}
              {naFila > 1 ? 's' : ''}
            </b>
            {' aguardando envio. Não apague o app nem limpe o navegador.'}
          </span>
          {online && (
            <button className="m-link" onClick={enviarFila}>
              Enviar agora
            </button>
          )}
        </div>
      )}{' '}
      <main className="m-conteudo">
        {tela.t === 'carregando' && <Carregando texto="Abrindo…" />}
        {tela.t === 'login' && <Login api={api} onOk={carregar2} />}
        {tela.t === 'inicio' && sessao && (
          <Inicio
            s={sessao}
            onSim={() =>
              setTela({
                t: 'abastecer',
              })
            }
            onTrocar={() =>
              setTela({
                t: 'veiculos',
              })
            }
            onCorrigir={(c) =>
              setTela({
                t: 'corrigir',
                id: c.id,
                obs: c.obs,
                km: c.km,
                valor: c.valor,
                litros: c.litros,
              })
            }
            onSair={sair}
          />
        )}
        {tela.t === 'veiculos' && sessao && (
          <Veiculos
            api={api}
            s={sessao}
            onVoltar={
              sessao.veiculo
                ? () =>
                    setTela({
                      t: 'inicio',
                    })
                : undefined
            }
            onEscolhido={async () => {
              await carregar2();
              setTela({
                t: 'abastecer',
              });
            }}
            onSair={sair}
          />
        )}
        {tela.t === 'abastecer' && sessao?.veiculo && (
          <Abastecer
            api={api}
            s={sessao}
            onCancelar={() =>
              setTela({
                t: 'inicio',
              })
            }
            onSemSessao={() =>
              setTela({
                t: 'login',
              })
            }
            onVinculoMudou={async () => {
              avisar('erro', 'Seu vínculo com o veículo mudou. Confirme o veículo.');
              await carregar2();
            }}
            onEnviado={(offline, resumo) => {
              setTela({
                t: 'enviado',
                offline,
                resumo,
              });
              if (offline) {
                filaOffline
                  .listar()
                  .then((l) => setNaFila(l.length))
                  .catch(() => {});
                agendarEnvioSegundoPlano();
              } else api.sessao().then((s) => s.status === 'ok' && setSessao(s));
            }}
          />
        )}
        {tela.t === 'enviado' && (
          <Enviado
            offline={tela.offline}
            resumo={tela.resumo}
            onOk={() =>
              setTela({
                t: 'inicio',
              })
            }
          />
        )}
      </main>
    </div>
  );
}

function Login({ api, onOk }) {
  const [cpf4, setCpf4] = React.useState('');
  const [cpf6, setCpf6] = React.useState('');
  const [pedir6, setPedir6] = React.useState(false);
  const [msg, setMsg] = React.useState(null);
  const [enviando, setEnviando] = React.useState(false);
  const ref6 = React.useRef(null);
  const entrar = async () => {
    if (cpf4.length !== 4 || (pedir6 && cpf6.length !== 2)) return;
    setEnviando(true);
    setMsg(null);
    try {
      const r = await api.login(cpf4, pedir6 ? cpf6 : undefined);
      if (r.status === 'ok') return onOk();
      if (r.status === 'mais_digitos') {
        setPedir6(true);
        setTimeout(() => ref6.current?.focus(), 50);
      }
      setMsg(r.mensagem);
    } catch {
      setMsg('Sem conexão. Verifique a internet e tente de novo.');
    } finally {
      setEnviando(false);
    }
  };
  return (
    <section className="m-card m-login">
      {' '}
      <h1>Primeiro acesso</h1>{' '}
      <p className="m-sub">
        {'Digite os '} <b>4 primeiros números do seu CPF</b>. Depois disso, este celular fica salvo e você não precisa digitar de
        novo.
      </p>{' '}
      <label className="m-rotulo" htmlFor="cpf4">
        CPF (4 primeiros números)
      </label>{' '}
      <div className="m-cpf">
        {' '}
        <input
          id="cpf4"
          className="m-input m-input-cpf"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          placeholder="0000"
          value={cpf4}
          onChange={(e) => {
            setCpf4(soDigitos(e.target.value, 4));
            setPedir6(false);
            setCpf6('');
          }}
          onKeyDown={(e) => e.key === 'Enter' && entrar()}
          autoFocus
        />{' '}
        <span className="m-cpf-resto">{pedir6 ? '' : '.xxx-xx'}</span>
        {pedir6 && (
          <input
            ref={ref6}
            className="m-input m-input-cpf m-input-cpf6"
            inputMode="numeric"
            pattern="[0-9]*"
            placeholder="00"
            value={cpf6}
            onChange={(e) => setCpf6(soDigitos(e.target.value, 2))}
            onKeyDown={(e) => e.key === 'Enter' && entrar()}
            aria-label="5º e 6º números do CPF"
          />
        )}
      </div>
      {msg && <p className={pedir6 && !msg.includes('Não') ? 'm-dica' : 'm-erro'}>{msg}</p>}{' '}
      <button
        className="m-btn m-btn-primario"
        disabled={enviando || cpf4.length !== 4 || (pedir6 && cpf6.length !== 2)}
        onClick={entrar}
      >
        {enviando ? 'Entrando…' : 'Entrar'}
      </button>{' '}
      <p className="m-rodape-txt">
        {'Problemas para entrar? Fale com o administrativo do '}
        {MARCA.empresa}.
      </p>
    </section>
  );
}

function Inicio({ s, onSim, onTrocar, onCorrigir, onSair }) {
  const v = s.veiculo;
  return (
    <React.Fragment>
      {' '}
      <div className="m-ola">
        {' '}
        <div>
          {' '}
          <span className="m-ola-txt">Olá,</span> <strong>{primeiroNome(s.motorista.nome)}</strong>
        </div>{' '}
        <button className="m-link" onClick={onSair}>
          Não sou eu
        </button>
      </div>
      {s.motorista.cnh_vencida && (
        <div className="m-faixa m-faixa-erro">Sua CNH consta como vencida. Procure o administrativo.</div>
      )}{' '}
      <section className="m-card m-pergunta">
        {' '}
        <p className="m-pergunta-txt">Você está no veículo</p>{' '}
        <div className="m-placa" aria-label={`Placa ${v.placa}`}>
          {' '}
          <span className="m-placa-faixa">BRASIL</span> <span className="m-placa-num">{placaFmt(v.placa)}</span>
        </div>{' '}
        <p className="m-veiculo-modelo">
          {v.modelo}
          {' · '}
          {NOME_COMBUSTIVEL[v.combustivel]}
        </p>{' '}
        <button className="m-btn m-btn-primario m-btn-grande" onClick={onSim} autoFocus>
          Sim, vou abastecer
        </button>{' '}
        <button className="m-btn m-btn-secundario" onClick={onTrocar}>
          Não, estou em outro veículo
        </button>
      </section>
      <MeuConsumo c={s.consumo} />
    </React.Fragment>
  );
}

function MeuConsumo({ c }) {
  if (!c) return null;
  return (
    <section className="m-card m-cons">
      <h2 className="m-h2">Seu consumo</h2>
      <p className="m-cons-per">{c.periodo}</p>
      {!c.blocos?.length ? (
        <p className="m-sub">Ainda não há km suficientes para calcular sua média neste período.</p>
      ) : (
        <div className={c.blocos.length > 1 ? 'm-duas' : ''}>
          {PORTES.map(([porte, titulo]) => {
            const g = c.blocos.find((x) => x.porte === porte);
            return (
              g && (
                <div key={porte} className="m-cons-bl">
                  <h3 className="m-col-t">{titulo}</h3>
                  <p className="m-cons-num">
                    <b>{numero(g.media, 2)}</b>
                    {' km/l'}
                  </p>
                  <p className="m-sub">{`${numero(g.km)} km, ${numero(g.litros)} litros`}</p>
                  <ul className="m-cons-lista">
                    {g.placas.map((p) => (
                      <li key={p.placa}>
                        <b>{placaFmt(p.placa)}</b>
                        <b>{p.media == null ? '—' : numero(p.media, 2)}</b>
                        <span>
                          {`${numero(p.km)} km`}
                          <i>
                            <i
                              style={{
                                width: `${Math.max(2, (p.km / g.km) * 100)}%`,
                              }}
                            />
                          </i>
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )
            );
          })}
        </div>
      )}
      {c.blocos?.some((g) => g.placas.length > 1) && (
        <p className="m-cons-nota">O veículo em que você rodou mais pesa mais na média.</p>
      )}
    </section>
  );
}

function Veiculos({ api, s, onVoltar, onEscolhido, onSair }) {
  const [lista, setLista] = React.useState(null);
  const [busca, setBusca] = React.useState('');
  const [confirmar, setConfirmar] = React.useState(null);
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState(null);
  React.useEffect(() => {
    api
      .veiculos()
      .then((r) => (r.status === 'ok' ? setLista(r.veiculos) : setErro(r.mensagem ?? 'Erro ao carregar')))
      .catch(() =>
        setErro(
          'Sem internet. Para trocar de veículo é preciso sinal; para abastecer no seu veículo atual, volte e toque em Sim.',
        ),
      );
  }, [api]);
  const filtrada = React.useMemo(() => {
    const b = busca.toUpperCase().replace(/[^A-Z0-9]/g, '');
    return (lista ?? []).filter((v) => !b || v.placa.includes(b) || v.modelo.toUpperCase().includes(busca.toUpperCase()));
  }, [lista, busca]);
  const assumir = async (v) => {
    setSalvando(true);
    try {
      const r = await api.assumir(v.id);
      if (r.status === 'ok') onEscolhido();
      else setErro(r.mensagem ?? 'Não foi possível trocar o veículo.');
    } catch {
      setErro('Sem conexão.');
    } finally {
      setSalvando(false);
      setConfirmar(null);
    }
  };
  return (
    <React.Fragment>
      {' '}
      <div className="m-ola">
        {' '}
        <div>
          {' '}
          <span className="m-ola-txt">Olá,</span> <strong>{primeiroNome(s.motorista.nome)}</strong>
        </div>
        {onVoltar ? (
          <button className="m-link" onClick={onVoltar}>
            ‹ Voltar
          </button>
        ) : (
          <button className="m-link" onClick={onSair}>
            Não sou eu
          </button>
        )}
      </div>{' '}
      <section className="m-card">
        {' '}
        <h1 className="m-h1">Em qual veículo você está?</h1>
        {!s.veiculo && <p className="m-sub">Nenhum veículo vinculado a você no momento. Escolha abaixo.</p>}
        {!s.veiculo && s.consumo?.blocos?.length > 0 && (
          <button
            className="m-link m-ir-cons"
            onClick={() =>
              document.getElementById('meu-consumo')?.scrollIntoView({
                behavior: 'smooth',
              })
            }
          >
            Ver meu consumo ↓
          </button>
        )}{' '}
        <input
          className="m-input m-busca"
          placeholder="Buscar placa ou modelo"
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          autoCapitalize="characters"
        />
        {erro && <p className="m-erro">{erro}</p>}
        {!lista && !erro && <Carregando texto="Carregando veículos…" />}
        {lista && (
          <div className="m-duas">
            {PORTES.map(([porte, titulo]) => {
              const vs = filtrada.filter((v) => (v.porte ?? 'grande') === porte);
              return (
                <div key={porte}>
                  <h2 className="m-col-t">{titulo}</h2>
                  <ul className="m-lista-veic">
                    {vs.map((v) => (
                      <li key={v.id}>
                        <button
                          className={`m-veic ${v.meu ? 'm-veic-meu' : ''}`}
                          disabled={salvando}
                          onClick={() => (v.meu ? onEscolhido() : v.motorista_atual ? setConfirmar(v) : assumir(v))}
                        >
                          <span className="m-veic-placa">{placaFmt(v.placa)}</span>
                          <span className="m-veic-modelo">{v.modelo}</span>
                          <span className="m-veic-com">
                            {v.meu ? 'Seu veículo atual' : v.motorista_atual ? `Com ${v.motorista_atual}` : 'Livre'}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {!vs.length && <p className="m-sub">Nenhum</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>
      {!s.veiculo && (
        <div id="meu-consumo">
          <MeuConsumo c={s.consumo} />
        </div>
      )}
      {confirmar && (
        <div className="m-modal-fundo" onClick={() => setConfirmar(null)}>
          {' '}
          <div className="m-modal" onClick={(e) => e.stopPropagation()}>
            {' '}
            <h2>
              {'Assumir '}
              {placaFmt(confirmar.placa)}?
            </h2>{' '}
            <p>
              {'Este veículo está vinculado a '} <b>{confirmar.motorista_atual}</b>
              {'. Ao confirmar, o veículo passa para você e '}
              {confirmar.motorista_atual}
              {' terá que escolher outro veículo no próximo acesso.'}
            </p>{' '}
            <p className="m-dica">A troca fica registrada com data e hora (usada para identificar o condutor em multas).</p>{' '}
            <button className="m-btn m-btn-primario" disabled={salvando} onClick={() => assumir(confirmar)}>
              {salvando ? 'Salvando…' : 'Sim, estou neste veículo'}
            </button>{' '}
            <button className="m-btn m-btn-secundario" onClick={() => setConfirmar(null)}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </React.Fragment>
  );
}

function Enviado({ offline, resumo, onOk }) {
  return (
    <section className="m-card m-enviado">
      {' '}
      <div className={`m-check ${offline ? 'm-check-offline' : ''}`}>{offline ? '⏳' : '✓'}</div>{' '}
      <h1 className="m-h1">{offline ? 'Guardado no celular' : 'Abastecimento enviado'}</h1>{' '}
      <p className="m-sub">
        {offline
          ? 'Você está sem internet. O registro será enviado sozinho assim que o sinal voltar. Não precisa refazer.'
          : 'Pronto. Você não precisa fazer mais nada.'}
      </p>{' '}
      <dl className="m-resumo">
        {' '}
        <dt>Veículo</dt> <dd>{placaFmt(resumo.placa)}</dd>{' '}
        {resumo.avulso ? (
          <React.Fragment>
            <dt>Fora do tanque</dt> <dd>{NOME_AVULSO[resumo.avulso]}</dd>
          </React.Fragment>
        ) : (
          <React.Fragment>
            <dt>KM</dt> <dd>{numero(resumo.km, 2)}</dd>
          </React.Fragment>
        )}{' '}
        <dt>Litros</dt>{' '}
        <dd>
          {numero(resumo.litros, 2)}
          {' L'}
        </dd>{' '}
        <dt>Valor</dt> <dd>{reais(resumo.valor)}</dd> <dt>Valor do litro</dt> <dd>{reais(resumo.valor / resumo.litros)}</dd>
        {resumo.arla && (
          <React.Fragment>
            {' '}
            <dt>ARLA</dt>{' '}
            <dd>
              {numero(resumo.arla.litros, 2)}
              {' L · '}
              {reais(resumo.arla.valor)}
            </dd>
          </React.Fragment>
        )}{' '}
        <dt>Posto</dt> <dd>{resumo.posto}</dd> <dt>Data/hora</dt> <dd>{dataHora(new Date().toISOString())}</dd>
      </dl>{' '}
      <button className="m-btn m-btn-primario" onClick={onOk}>
        Concluir
      </button>
    </section>
  );
}
// src/components/combustivel/Conferencia.tsx
