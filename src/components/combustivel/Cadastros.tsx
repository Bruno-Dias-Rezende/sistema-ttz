// @ts-nocheck
'use client';
import * as React from 'react';
import { Precos } from '@/components/combustivel/Precos';
import { BotaoExcel, PERFIS, SISTEMA_OP } from '@/components/combustivel/comum';
import { diaXl } from '@/lib/combustivel/arquivos';
import { plural } from '@/lib/combustivel/financeiro';
import { NOME_COMBUSTIVEL, NOME_ITEM, dataHora, numero, placaFmt } from '@/lib/combustivel/tipos';

function Contadores({ api, tab, perfil, versao, onIr }) {
  const [n, setN] = React.useState(null);
  React.useEffect(() => {
    api.contar().then(setN);
  }, [api, versao]);
  const op = [
    ['comb_usuarios', 'Administrativos', 'admin'],
    ['comb_usuarios', 'Conferentes', 'conferente'],
    ['comb_motoristas', 'Motoristas'],
    ['comb_veiculos', 'Veículos'],
    ['comb_postos', 'Postos'],
    ['comb_centros_custo', 'Centros de custo'],
    ['comb_municipios', 'Municípios'],
    ['comb_precos', 'Preços'],
  ];
  return (
    <div className="ct" role="group" aria-label="Cadastros">
      {op.map(([k, t, p]) => {
        const x = n?.[p ?? k],
          ativo = tab === k && (!p || perfil === p);
        return (
          <button key={t} className={ativo ? 'ativo' : ''} aria-pressed={ativo} onClick={() => onIr(k, p ?? null)}>
            <b>{x ? numero(x.total) : '…'}</b>
            <span>{t}</span>
            <small>
              {!x
                ? ''
                : k === 'comb_precos'
                  ? 'automático'
                  : x.inativos
                    ? plural(x.inativos, 'inativo', 'inativos')
                    : 'todos ativos'}
            </small>
          </button>
        );
      })}
    </div>
  );
}

const COMB_OP = Object.entries(NOME_COMBUSTIVEL);

const ITEM_OP = Object.entries(NOME_ITEM).filter(([k]) => k !== 'outros');

const FATURAMENTO_OP = [
  ['ARIZONATRG', 'ARIZONATRG'],
  ['T.R.A', 'T.R.A'],
];

const LANCAMENTO_OP = ['Frota', 'Moraes Almeida', 'Parauapebas', 'TRA', 'Agregado'].map((x) => [x, x]);

const UF_OP = [
  'AC',
  'AL',
  'AM',
  'AP',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MG',
  'MS',
  'MT',
  'PA',
  'PB',
  'PE',
  'PI',
  'PR',
  'RJ',
  'RN',
  'RO',
  'RR',
  'RS',
  'SC',
  'SE',
  'SP',
  'TO',
].map((x) => [x, x]);

const CADASTROS = {
  comb_usuarios: {
    titulo: 'Usuários',
    campos: [
      {
        k: 'nome',
        t: 'Nome',
        obrig: true,
        lista: true,
      },
      {
        k: 'usuario',
        t: 'Usuário (para entrar)',
        obrig: true,
        dica: 'ex.: maria',
        lista: true,
      },
      {
        k: 'perfil',
        t: 'Perfil',
        tipo: 'select',
        op: Object.entries(PERFIS),
        obrig: true,
        lista: true,
      },
      {
        k: 'senha',
        t: 'Senha',
        dica: '8 ou mais caracteres. Em branco, mantém a atual',
      },
      {
        k: 'ativo',
        t: 'Ativo',
        tipo: 'bool',
        lista: true,
      },
    ],
  },
  comb_motoristas: {
    titulo: 'Motoristas',
    campos: [
      {
        k: 'nome',
        t: 'Nome completo',
        obrig: true,
        lista: true,
      },
      {
        k: 'cpf',
        t: 'CPF (só números)',
        obrig: true,
        dica: '11 dígitos',
        lista: true,
      },
      {
        k: 'telefone',
        t: 'WhatsApp',
        lista: true,
      },
      {
        k: 'cnh_validade',
        t: 'Validade da CNH',
        tipo: 'data',
        lista: true,
      },
      {
        k: 'ativo',
        t: 'Ativo',
        tipo: 'bool',
        lista: true,
      },
    ],
  },
  comb_veiculos: {
    titulo: 'Veículos',
    campos: [
      {
        k: 'placa',
        t: 'Placa',
        obrig: true,
        dica: 'ABC1D23',
        lista: true,
      },
      {
        k: 'modelo',
        t: 'Modelo',
        obrig: true,
        lista: true,
      },
      {
        k: 'combustivel',
        t: 'Combustível',
        tipo: 'select',
        op: COMB_OP,
        obrig: true,
        lista: true,
      },
      {
        k: 'porte',
        t: 'Porte',
        tipo: 'select',
        op: [
          ['grande', 'Grande'],
          ['pequeno', 'Pequeno'],
        ],
        obrig: true,
        lista: true,
      },
      {
        k: 'usa_arla',
        t: 'Usa ARLA',
        tipo: 'bool',
        lista: true,
      },
      {
        k: 'km_atual',
        t: 'KM atual',
        tipo: 'numero',
        lista: true,
      },
      {
        k: 'centro_custo',
        t: 'Centro de custo',
        tipo: 'centro',
        obrig: true,
        lista: true,
      },
      {
        k: 'faturamento',
        t: 'Faturamento',
        tipo: 'select',
        op: FATURAMENTO_OP,
        lista: true,
      },
      {
        k: 'lancamento_financeiro',
        t: 'Lançamento financeiro',
        tipo: 'select',
        op: LANCAMENTO_OP,
        lista: true,
      },
      {
        k: 'tanque_litros',
        t: 'Tanque (L)',
        tipo: 'numero',
        dica: 'informativo',
      },
      {
        k: 'ativo',
        t: 'Ativo',
        tipo: 'bool',
        lista: true,
      },
    ],
  },
  comb_postos: {
    titulo: 'Postos',
    campos: [
      {
        k: 'nome',
        t: 'Nome',
        obrig: true,
        lista: true,
      },
      {
        k: 'sistema_abastecimento',
        t: 'Sistema de abastecimento',
        tipo: 'select',
        op: SISTEMA_OP,
        obrig: true,
        lista: true,
      },
      {
        k: 'cnpj',
        t: 'CNPJ',
        lista: true,
      },
      {
        k: 'cidade',
        t: 'Cidade',
        lista: true,
      },
      {
        k: 'gps',
        t: 'Localização',
        tipo: 'gps',
        lista: true,
      },
      {
        k: 'lat',
        t: 'Latitude (automática)',
        tipo: 'numero',
        dica: 'só para corrigir',
      },
      {
        k: 'lng',
        t: 'Longitude (automática)',
        tipo: 'numero',
        dica: 'só para corrigir',
      },
      {
        k: 'raio_m',
        t: 'Raio (m)',
        tipo: 'numero',
        lista: true,
      },
      {
        k: 'ativo',
        t: 'Ativo',
        tipo: 'bool',
        lista: true,
      },
    ],
  },
  comb_precos: {
    titulo: 'Preços',
    campos: [],
  },
  comb_centros_custo: {
    titulo: 'Centros de custo',
    campos: [
      {
        k: 'nome',
        t: 'Nome',
        obrig: true,
        lista: true,
      },
      {
        k: 'codigo',
        t: 'Código no financeiro',
        lista: true,
      },
      {
        k: 'ativo',
        t: 'Ativo',
        tipo: 'bool',
        lista: true,
      },
    ],
  },
  comb_municipios: {
    titulo: 'Municípios',
    campos: [
      {
        k: 'nome',
        t: 'Município',
        obrig: true,
        lista: true,
      },
      {
        k: 'uf',
        t: 'UF',
        tipo: 'select',
        op: UF_OP,
        obrig: true,
        lista: true,
      },
      {
        k: 'ativo',
        t: 'Ativo',
        tipo: 'bool',
        lista: true,
      },
    ],
  },
};

export function Cadastros({ api, alvo }) {
  const [tab, setTab] = React.useState(alvo?.tab ?? 'comb_motoristas');
  const [perfil, setPerfil] = React.useState(null);
  const [versao, setVersao] = React.useState(0);
  const [linhas, setLinhas] = React.useState(null);
  const [postos2, setPostos] = React.useState([]);
  const [centros2, setCentros] = React.useState([]);
  const [edit, setEdit] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [busca, setBusca] = React.useState('');
  const cfg = CADASTROS[tab];
  const carregar2 = React.useCallback(async () => {
    setLinhas(null);
    setErro(null);
    if (tab === 'comb_precos') return;
    try {
      setLinhas(await api.listar(tab));
      if (tab === 'comb_veiculos') setCentros((await api.listar('comb_centros_custo')).filter((c) => c.ativo !== false));
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro ao carregar');
      setLinhas([]);
    }
  }, [api, tab]);
  React.useEffect(() => {
    carregar2();
    setEdit(null);
    setBusca('');
  }, [carregar2]);
  const filtradas = React.useMemo(
    () =>
      (linhas ?? []).filter(
        (l) =>
          (tab !== 'comb_usuarios' || !perfil || l.perfil === perfil) &&
          (!busca || JSON.stringify(l).toLowerCase().includes(busca.toLowerCase())),
      ),
    [linhas, busca, tab, perfil],
  );
  const salvar = async () => {
    if (!edit) return;
    setErro(null);
    const linha = {
      ...edit,
    };
    for (const c of cfg.campos) {
      let v = linha[c.k];
      if (c.obrig && (v === '' || v == null)) return setErro(`Preencha: ${c.t}`);
      if (c.tipo === 'numero') v = v === '' || v == null ? null : Number(String(v).replace(',', '.'));
      if (c.k === 'cpf' && !String(v ?? '').includes('*')) {
        v = String(v ?? '').replace(/\D/g, '');
        if (v.length !== 11) return setErro('O CPF precisa ter 11 números.');
      }
      if (c.k === 'placa')
        v = String(v ?? '')
          .toUpperCase()
          .replace(/[^A-Z0-9]/g, '');
      if (v === '') v = null;
      linha[c.k] = v;
    }
    const r = await api.salvar(tab, linha);
    if (!r.ok) return setErro(r.mensagem ?? 'Erro ao salvar');
    if (tab === 'comb_usuarios' && perfil && linha.perfil !== perfil) setPerfil(linha.perfil);
    setVersao((x) => x + 1);
    setEdit(null);
    carregar2();
  };
  const mostrar = (l, c) => {
    const v = l[c.k];
    if (c.tipo === 'bool') return v ? 'Sim' : 'Não';
    if (c.tipo === 'gps')
      return l.lat == null || l.lng == null ? (
        <span className="c-muted">No 1º abastecimento</span>
      ) : (
        <React.Fragment>
          <a className="c-link" href={`https://www.google.com/maps?q=${l.lat},${l.lng}`} target="_blank" rel="noreferrer">
            Ver no mapa
          </a>
          {l.gps_em && (
            <small className="c-bloco">
              {dataHora(l.gps_em).slice(0, 5)}
              {l.gps_por ? `, ${l.gps_por.split(' ')[0]}` : ''}
            </small>
          )}
        </React.Fragment>
      );
    if (c.tipo === 'select') return c.op?.find((o) => o[0] === v)?.[1] ?? String(v ?? '');
    if (c.tipo === 'posto') return l.posto?.nome ?? '';
    if (c.k === 'cnh_validade' && !v) return <span className="c-txt-leve">Falta data</span>;
    if (c.k === 'cpf' && !v) return <span className="c-txt-leve">Falta CPF</span>;
    if (c.k === 'placa') return placaFmt(String(v));
    if (c.tipo === 'data' && v) return new Date(String(v) + 'T12:00').toLocaleDateString('pt-BR');
    return v == null ? '' : String(v);
  };
  return (
    <div className="c-pagina">
      <Contadores
        key="ct"
        api={api}
        tab={tab}
        perfil={perfil}
        versao={versao}
        onIr={(k, p) => {
          setTab(k);
          setPerfil(p);
          setEdit(null);
        }}
      />
      {tab === 'comb_precos' ? <Precos key="pr" api={api} inicial={alvo?.posto} /> : null}
      {tab !== 'comb_precos' && (
        <div className="c-cad-topo">
          <h2 key="t">
            {tab === 'comb_usuarios' && perfil ? (perfil === 'admin' ? 'Administrativos' : 'Conferentes') : cfg.titulo}
          </h2>{' '}
          <input className="c-input c-busca" placeholder="Buscar…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          {linhas && (
            <BotaoExcel
              key="xl"
              nome={'Cadastro de ' + cfg.titulo}
              abas={() => {
                const cs = cfg.campos.filter((c) => c.k !== 'senha' && c.tipo !== 'gps');
                return [
                  {
                    nome: cfg.titulo,
                    colunas: cs.map((c) => c.t.replace(/ \(.*\)/, '')),
                    linhas: filtradas.map((l) =>
                      cs.map((c) => {
                        const v = l[c.k];
                        return c.tipo === 'bool'
                          ? v
                            ? 'Sim'
                            : 'Não'
                          : c.tipo === 'select'
                            ? (c.op.find((o) => o[0] === v)?.[1] ?? v)
                            : c.tipo === 'data'
                              ? diaXl(v)
                              : v;
                      }),
                    ),
                  },
                ];
              }}
            />
          )}{' '}
          <button
            className="c-btn c-btn-primario"
            onClick={() =>
              setEdit(
                tab === 'comb_usuarios'
                  ? {
                      ativo: true,
                      perfil: perfil ?? 'conferente',
                    }
                  : tab === 'comb_postos'
                    ? {
                        ativo: true,
                        raio_m: 300,
                      }
                    : tab === 'comb_veiculos'
                      ? {
                          ativo: true,
                          usa_arla: false,
                          combustivel: 'diesel_s10',
                        }
                      : {
                          ativo: true,
                        },
              )
            }
          >
            + Novo
          </button>
        </div>
      )}
      {edit && (
        <div className="c-form-cad">
          {' '}
          <h3>
            {edit.id ? 'Editar' : 'Novo'}
            {' — '}
            {cfg.titulo.toLowerCase()}
          </h3>{' '}
          <div className="c-form-grade">
            {cfg.campos
              .filter((c) => c.tipo !== 'gps')
              .map((c) => (
                <label key={c.k} className={c.tipo === 'bool' ? 'c-check' : ''}>
                  {c.tipo === 'bool' ? (
                    <React.Fragment>
                      {' '}
                      <input
                        type="checkbox"
                        checked={!!edit[c.k]}
                        onChange={(e) =>
                          setEdit({
                            ...edit,
                            [c.k]: e.target.checked,
                          })
                        }
                      />{' '}
                      {c.t}
                    </React.Fragment>
                  ) : (
                    <React.Fragment>
                      {c.t}
                      {c.obrig && ' *'}
                      {c.tipo === 'select' || c.tipo === 'posto' || c.tipo === 'centro' ? (
                        <select
                          className="c-input"
                          value={String(edit[c.k] ?? '')}
                          onChange={(e) =>
                            setEdit({
                              ...edit,
                              [c.k]: e.target.value,
                            })
                          }
                        >
                          {' '}
                          <option value="">Selecione…</option>
                          {(c.tipo === 'posto'
                            ? postos2.map((p) => [String(p.id), String(p.nome)])
                            : c.tipo === 'centro'
                              ? centros2.map((p) => [String(p.nome), String(p.nome)])
                              : c.op
                          ).map(([v, t]) => (
                            <option key={v} value={v}>
                              {t}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <React.Fragment>
                          {c.sugestoes && (
                            <datalist id={`sug-${c.k}`}>
                              {[...new Set((linhas ?? []).map((l) => String(l[c.k] ?? '').trim()).filter(Boolean))]
                                .sort()
                                .map((v) => (
                                  <option key={v} value={v} />
                                ))}
                            </datalist>
                          )}{' '}
                          <input
                            className="c-input"
                            list={c.sugestoes ? `sug-${c.k}` : undefined}
                            type={c.tipo === 'data' ? 'date' : 'text'}
                            inputMode={c.tipo === 'numero' ? 'decimal' : undefined}
                            value={String(edit[c.k] ?? '')}
                            placeholder={c.dica}
                            onChange={(e) => {
                              const val = e.target.value;
                              const m = c.k === 'lat' && val.match(/(-?\d+\.\d+),\s*(-?\d+\.\d+)/);
                              if (m)
                                setEdit({
                                  ...edit,
                                  lat: m[1],
                                  lng: m[2],
                                });
                              else
                                setEdit({
                                  ...edit,
                                  [c.k]: val,
                                });
                            }}
                          />
                        </React.Fragment>
                      )}
                    </React.Fragment>
                  )}
                </label>
              ))}
          </div>
          {erro && <p className="c-erro">{erro}</p>}{' '}
          <div className="c-acoes">
            {' '}
            <button
              className="c-btn"
              onClick={() => {
                setEdit(null);
                setErro(null);
              }}
            >
              Cancelar
            </button>{' '}
            <button className="c-btn c-btn-primario" onClick={salvar}>
              Salvar
            </button>
          </div>
        </div>
      )}
      {erro && !edit && <p className="c-erro">{erro}</p>}
      {tab === 'comb_precos' ? null : !linhas ? (
        <p className="c-muted">Carregando…</p>
      ) : (
        <div className="c-tabela-wrap">
          {' '}
          <table className="c-tabela">
            {' '}
            <thead>
              {' '}
              <tr>
                {cfg.campos
                  .filter((c) => c.lista)
                  .map((c) => (
                    <th key={c.k}>{c.t.replace(/ \(.*\)/, '')}</th>
                  ))}{' '}
                <th />
              </tr>
            </thead>{' '}
            <tbody>
              {filtradas.map((l) => (
                <tr key={String(l.id)}>
                  {cfg.campos
                    .filter((c) => c.lista)
                    .map((c) => (
                      <td key={c.k}>
                        {tab === 'comb_postos' && c.k === 'sistema_abastecimento' ? (
                          <select
                            className="c-input c-sis"
                            aria-label={'Sistema de ' + l.nome}
                            value={l.sistema_abastecimento ?? ''}
                            onChange={async (e) => {
                              const valor = e.target.value;
                              const r = await api.salvar(tab, {
                                ...l,
                                sistema_abastecimento: valor,
                              });
                              if (!r.ok) return setErro(r.mensagem ?? 'Erro ao salvar');
                              setLinhas((x) =>
                                x.map((p) =>
                                  p.id === l.id
                                    ? {
                                        ...p,
                                        sistema_abastecimento: valor,
                                      }
                                    : p,
                                ),
                              );
                            }}
                          >
                            {SISTEMA_OP.map(([v, t]) => (
                              <option key={v} value={v}>
                                {t}
                              </option>
                            ))}
                          </select>
                        ) : (
                          mostrar(l, c)
                        )}
                      </td>
                    ))}{' '}
                  <td>
                    {' '}
                    <button
                      className="c-link"
                      onClick={() => {
                        setEdit({
                          ...l,
                        });
                        setErro(null);
                        window.scrollTo({
                          top: 0,
                          behavior: 'smooth',
                        });
                      }}
                    >
                      Editar
                    </button>
                  </td>
                </tr>
              ))}
              {filtradas.length === 0 && (
                <tr>
                  {' '}
                  <td colSpan={9} className="c-muted">
                    Nenhum cadastro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      {tab === 'comb_usuarios' && (
        <p key="nu" className="c-muted">
          Administrativo vê e faz tudo. Conferente vê só a Conferência. Motorista não entra aqui: usa o celular, com o CPF.
        </p>
      )}
      {tab === 'comb_motoristas' && (
        <p key="nm" className="c-muted">
          O motorista vê só o app do celular. Sem CPF no cadastro, ele não consegue entrar.
        </p>
      )}
      {tab === 'comb_veiculos' && (
        <p className="c-muted">
          O abastecimento herda do veículo o centro de custo, o faturamento e o lançamento financeiro. CTF ou Boleto agora fica no
          cadastro do posto. A pergunta do ARLA aparece no app em todo abastecimento de diesel S10; se o veículo não estiver
          marcado com “Usa ARLA”, o conferente vê um alerta.
        </p>
      )}
      {tab === 'comb_postos' && (
        <p className="c-muted">
          A localização é gravada sozinha: o primeiro motorista que abastece no posto registra o ponto, e nos próximos o app já
          sugere o posto e só pede para confirmar. Se o conferente descartar esse abastecimento, o ponto é apagado. Escolha CTF ou
          Boleto direto na lista. Vale para os próximos abastecimentos e para os que ainda não foram aprovados; os aprovados não
          mudam.
        </p>
      )}
      {tab === 'comb_municipios' && (
        <p className="c-muted">Só os municípios cadastrados aparecem para o motorista em Origem e Destino.</p>
      )}
    </div>
  );
}
