// @ts-nocheck
'use client';
import * as React from 'react';
import { Campo2, SISTEMA_OP, digN } from '@/components/combustivel/comum';
import { dataBr } from '@/lib/combustivel/consumo';
import {
  NOME_AVULSO,
  ALERTAS,
  LITROS_MAXIMO,
  NOME_CARGA,
  NOME_COMBUSTIVEL,
  NOME_ITEM,
  NOME_SISTEMA,
  NOME_STATUS,
  dataHora,
  distancia,
  numero,
  placaFmt,
  reais,
  textoAlerta,
} from '@/lib/combustivel/tipos';

function HistoricoPlaca({ placa, linhas }) {
  const [limite, setLimite] = React.useState(20);
  if (!placa) return <p className="c-muted c-pad">Digite a placa completa para ver os abastecimentos anteriores dela.</p>;
  const ls = linhas.filter((l) => l.placa === placa).sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  let ant = null;
  const rodou = new Map();
  for (const l of ls) {
    if (l.item === 'arla' || l.item === 'outros' || !l.km) continue;
    if (ant != null) rodou.set(l.id, l.km - ant);
    ant = l.km;
  }
  const rev = [...ls].reverse();
  return (
    <section className="c-hist-placa">
      <h3>Anteriores, da planilha ({ls.length})</h3>
      <p className="c-muted">Só para comparar. Não têm foto.</p>
      {!ls.length && <p className="c-muted">Nenhum abastecimento desde setembro.</p>}
      <ul>
        {rev.slice(0, limite).map((l) => {
          const km = rodou.get(l.id),
            estranho = km != null && (km <= 0 || km > 3000);
          return (
            <li key={l.id}>
              <span className="c-item-l1">
                <b>{dataBr(l.data)}</b>
                <span>{reais(l.valor_total)}</span>
              </span>
              <span className="c-item-l2">
                {NOME_ITEM[l.item]}
                {' · '}
                {numero(l.litros, 2)}
                {' L · '}
                {(l.motorista ?? '').split(' ').slice(0, 2).join(' ')}
              </span>
              <span className="c-item-l2">{l.fornecedor}</span>
              {l.km != null && l.item !== 'arla' && (
                <span className="c-item-l2">
                  {'KM '}
                  {numero(l.km)}
                  {km != null && (
                    <b className={estranho ? 'c-txt-grave' : ''}>
                      {estranho ? ' \u00b7 \u26a0 conferir KM' : ` \u00b7 rodou ${numero(km)} km`}
                    </b>
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      {rev.length > limite && (
        <button className="c-link" onClick={() => setLimite(limite + 50)}>
          Mostrar mais
        </button>
      )}
    </section>
  );
}

export function Fila({ api }) {
  const [filtro, setFiltro] = React.useState('pendente');
  const [itens, setItens] = React.useState(null);
  const [selId, setSelId] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  const [placa, setPlaca] = React.useState('');
  const [antigos, setAntigos] = React.useState([]);
  React.useEffect(() => {
    api
      .planilha()
      .then((l) => setAntigos(l.filter((x) => String(x.id)[0] === 'h')))
      .catch(() => {});
  }, [api]);
  const busca = placa.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const visiveis = itens?.filter((x) => !busca || x.placa.includes(busca)) ?? null;
  const placas = React.useMemo(() => [...new Set([...antigos, ...(itens ?? [])].map((x) => x.placa))].sort(), [antigos, itens]);
  const achadas = busca.length >= 3 ? placas.filter((x) => x.includes(busca)) : [];
  const unica = achadas.length === 1 ? achadas[0] : null;
  const carregar2 = React.useCallback(
    async (manterSel) => {
      setErro(null);
      try {
        const l = await api.fila(filtro);
        l.sort((a, b) => b.data_hora.localeCompare(a.data_hora) || b.id - a.id);
        setItens(l);
        setSelId((atual) => {
          const alvo = manterSel !== undefined ? manterSel : atual;
          return alvo && l.some((x) => x.id === alvo) ? alvo : (l[0]?.id ?? null);
        });
      } catch (e) {
        setErro(e instanceof Error ? e.message : String(e?.message ?? 'Erro ao carregar'));
        setItens([]);
      }
    },
    [api, filtro],
  );
  React.useEffect(() => {
    carregar2();
  }, [carregar2]);
  const sel = visiveis?.find((x) => x.id === selId) ?? visiveis?.[0] ?? null;
  const pendentes = visiveis?.filter((x) => x.status === 'pendente').length ?? 0;
  const proximo = async () => {
    const idx = visiveis?.findIndex((x) => x.id === sel?.id) ?? -1;
    const prox =
      visiveis?.slice(idx + 1).find((x) => x.status === 'pendente') ??
      visiveis?.find((x) => x.status === 'pendente' && x.id !== sel?.id);
    await carregar2(prox?.id ?? null);
  };
  return (
    <div className="c-fila">
      {' '}
      <aside className="c-lista">
        {' '}
        <div className="c-lista-topo">
          {' '}
          <div className="c-seg">
            {' '}
            <button className={filtro === 'pendente' ? 'ativo' : ''} onClick={() => setFiltro('pendente')}>
              {'Pendentes '}
              {filtro === 'pendente' && itens ? `(${pendentes})` : ''}
            </button>{' '}
            <button className={filtro === 'todos' ? 'ativo' : ''} onClick={() => setFiltro('todos')}>
              Todos
            </button>
          </div>{' '}
          <button className="c-btn c-btn-fantasma" onClick={() => carregar2()} title="Atualizar">
            ↻
          </button>
        </div>
        <div className="c-lista-placa">
          <label htmlFor="filtro-placa">Placa</label>
          <input
            id="filtro-placa"
            className="c-input"
            list="placas-conf"
            placeholder="Todas"
            autoComplete="off"
            value={placa}
            onChange={(e) => setPlaca(e.target.value)}
          />
          <datalist id="placas-conf">
            {placas.map((x) => (
              <option key={x} value={placaFmt(x)} />
            ))}
          </datalist>
          {placa && (
            <button className="c-link" onClick={() => setPlaca('')}>
              Limpar
            </button>
          )}
        </div>
        {erro && <p className="c-erro">{erro}</p>}
        {!itens && <p className="c-muted c-pad">Carregando…</p>}
        {visiveis?.length === 0 && !erro && (
          <p className="c-muted c-pad">
            {busca
              ? filtro === 'pendente'
                ? `Nada pendente para ${placaFmt(busca)}.`
                : `Nenhum registro do app para ${placaFmt(busca)}.`
              : 'Nada pendente. \u{1F389}'}
          </p>
        )}{' '}
        <ul>
          {visiveis?.map((a) => {
            const grave = a.alertas.some((x) => ALERTAS[x]?.grave);
            return (
              <li key={a.id}>
                {' '}
                <button className={`c-item ${a.id === sel?.id ? 'c-item-sel' : ''}`} onClick={() => setSelId(a.id)}>
                  {' '}
                  <span
                    className={`c-item-barra ${a.status !== 'pendente' ? `st-${a.status}` : grave ? 'st-grave' : a.alertas.length ? 'st-leve' : 'st-ok'}`}
                  />{' '}
                  <span className="c-item-corpo">
                    {' '}
                    <span className="c-item-l1">
                      {' '}
                      <b>
                        {[
                          placaFmt(a.placa),
                          a.exemplo ? (
                            <span key="ex" className="c-exemplo">
                              Exemplo
                            </span>
                          ) : null,
                        ]}
                      </b>{' '}
                      <span>{reais(a.valor ?? a.valor_informado)}</span>
                    </span>{' '}
                    <span className="c-item-l2">
                      {a.motorista_nome.split(' ').slice(0, 2).join(' ')}
                      {' · '}
                      {dataHora(a.data_hora)}
                    </span>{' '}
                    <span className="c-item-l3">
                      {a.avulso && <span className="c-avulso">{NOME_AVULSO[a.avulso]}</span>}
                      {a.status !== 'pendente' ? (
                        <span className={`c-st c-st-${a.status}`}>{NOME_STATUS[a.status]}</span>
                      ) : a.alertas.length ? (
                        <span className={grave ? 'c-txt-grave' : 'c-txt-leve'}>
                          {'⚠ '}
                          {a.alertas.length}
                          {' alerta(s)'}
                        </span>
                      ) : (
                        <span className="c-txt-ok">Sem alertas</span>
                      )}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {filtro === 'todos' && busca && <HistoricoPlaca key={unica ?? '-'} placa={unica} linhas={antigos} />}
      </aside>{' '}
      <section className="c-detalhe">
        {sel ? (
          <Detalhe
            key={sel.id}
            api={api}
            a={sel}
            onFeito={proximo}
            onPlaca={
              filtro === 'todos' && unica === sel.placa
                ? null
                : () => {
                    setSelId(sel.id);
                    setPlaca(placaFmt(sel.placa));
                    setFiltro('todos');
                  }
            }
          />
        ) : (
          <div className="c-vazio">
            {' '}
            <p>Selecione um abastecimento.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function CampoConf({ titulo, digitado, valor, onChange, max, un, prefixo, disabled, onFocus, id }) {
  const mudou = valor !== '' && digN(valor) !== digitado;
  return (
    <div className={`cf ${mudou ? 'cf-mudou' : ''}`}>
      {' '}
      <label htmlFor={id}>{titulo}</label>{' '}
      <Campo2
        id={id}
        compacto
        valor={valor}
        onChange={onChange}
        max={max}
        un={un}
        prefixo={prefixo}
        vazio={digitado == null ? '0,00' : numero(digitado, 2)}
        disabled={disabled}
        onFocus={onFocus}
      />{' '}
      <small>
        {mudou ? (
          <React.Fragment>
            {'Corrigindo. Motorista digitou '} <b>{numero(digitado, 2)}</b>
          </React.Fragment>
        ) : (
          <React.Fragment>
            {'Foi digitado '} <b>{numero(digitado, 2)}</b>
          </React.Fragment>
        )}
      </small>
    </div>
  );
}

const GPS_OP = (ind, esc) => [
  [
    'gps',
    'O GPS estava errado',
    `Este local passa a ser do ${esc}. O ${ind} fica sem localização até o próximo abastecimento nele.`,
  ],
  ['dois', 'São dois postos no mesmo local', `Grava o ${esc} aqui também. O app passa a perguntar qual dos dois é.`],
  ['motorista', 'O motorista se enganou', `O abastecimento passa para o ${ind}. A localização não muda.`],
  ['nada', 'Foi só o GPS deste celular', 'Mantém o posto que o motorista escolheu e não muda nenhuma localização.'],
];

function QuadroGps({ a, op, onOp, verNota }) {
  const g = a.gps_posto,
    esc = a.posto_nome ?? 'posto informado';
  return (
    <fieldset className="c-gps">
      <legend>O GPS errou?</legend>
      <p>
        {'O GPS indicou '}
        <b>{g.nome}</b>
        {', e o motorista escolheu '}
        <b>{esc}</b>
        {'. '}
        <button type="button" className="c-link" onClick={verNota}>
          Ver o nome na nota
        </button>
      </p>
      <p className="c-muted">
        {g.por ? `Local gravado por ${g.por}${g.em ? ` em ${dataHora(g.em)}` : ''}` : 'Local do cadastro'}
        {g.distancia != null && `, a ${distancia(g.distancia)} daqui`}
        {a.precisao != null && `. Precisão deste GPS: ${numero(a.precisao)} m`}.
      </p>
      {GPS_OP(g.nome, esc).map(([k, t, d]) => (
        <label key={k} className={op === k ? 'ativo' : ''}>
          <input type="radio" name="gps-op" checked={op === k} onChange={() => onOp(k)} />
          <span>
            <b>{t}</b>
            <small>{d}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

function Detalhe({ api, a, onFeito, onPlaca }) {
  const [urls, setUrls] = React.useState({
    bomba: null,
    painel: null,
    nf: null,
  });
  const [fotoSel, setFotoSel] = React.useState('bomba');
  const url = urls[fotoSel];
  const [zoom, setZoom] = React.useState(false);
  const [f, setF] = React.useState({
    litros: '',
    valor: '',
    km: '',
    arlaL: '',
    arlaV: '',
  });
  const [sistema, setSistema] = React.useState(a.sistema_abastecimento ?? '');
  const [postoId, setPostoId] = React.useState('');
  const [postoNome, setPostoNome] = React.useState(a.posto_informado ?? '');
  const [postosCad, setPostosCad] = React.useState([]);
  React.useEffect(() => {
    if (!a.posto_id && a.status === 'pendente')
      api.listar('comb_postos').then((l) => setPostosCad(l.sort((x, y) => x.nome.localeCompare(y.nome))));
  }, [api, a]);
  const [gpsOp, setGpsOp] = React.useState('');
  const [avulso, setAvulso] = React.useState(a.avulso ?? null); // '' = marcou a caixa e ainda não escolheu
  const [combGalao, setCombGalao] = React.useState(a.combustivel);
  const fora = avulso !== null;
  const [obs, setObs] = React.useState('');
  const [kmAnt, setKmAnt] = React.useState(undefined);
  const [recusar, setRecusar] = React.useState(false);
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState(null);
  const editavel = a.status === 'pendente';
  const temArla = a.arla_litros != null;
  React.useEffect(() => {
    api.fotoUrl(a.foto_path).then((u) =>
      setUrls((x) => ({
        ...x,
        bomba: u,
      })),
    );
    if (a.foto_painel_path)
      api.fotoUrl(a.foto_painel_path).then((u) =>
        setUrls((x) => ({
          ...x,
          painel: u,
        })),
      );
    if (a.foto_nf_path)
      api.fotoUrl(a.foto_nf_path).then((u) =>
        setUrls((x) => ({
          ...x,
          nf: u,
        })),
      );
    api.kmAnteriorAprovado(a.veiculo_id, a.data_hora).then(setKmAnt);
  }, [api, a]);
  const v = (k, orig) => (f[k] !== '' ? digN(f[k]) : orig);
  const L = v('litros', a.litros ?? a.litros_informado),
    V = v('valor', a.valor ?? a.valor_informado),
    K = v('km', a.avulso ? null : a.km);
  const AL = v('arlaL', a.arla_litros),
    AV = v('arlaV', a.arla_valor);
  const precoL = L && V ? V / L : null;
  const difPreco = precoL && a.preco_tabela ? ((precoL - a.preco_tabela) / a.preco_tabela) * 100 : null;
  const kml = !fora && L && kmAnt && K > kmAnt ? (K - kmAnt) / L : null;
  const mudancas = Object.values(f).filter((x) => x !== '').length;
  const muda = (k) => (d) =>
    setF((x) => ({
      ...x,
      [k]: d,
    }));
  const executar = async (tipo) => {
    setErro(null);
    if (tipo === 'aprovado') {
      if (avulso === '') return setErro('Escolha Galão ou Castrol 2T.');
      if (!fora && !K) return setErro('Digite o KM do veículo.');
      if (!L || !V || (temArla && (!AL || !AV)))
        return setErro('Os campos não podem ficar zerados. Apague para manter o que o motorista digitou.');
      if (L > LITROS_MAXIMO) return setErro(`Acima de ${numero(LITROS_MAXIMO)} litros não é aceito.`);
      if (a.gps_posto && !gpsOp) return setErro('Diga o que aconteceu com o GPS, no quadro amarelo.');
      if (!sistema && gpsOp !== 'motorista')
        return setErro('Este posto não está no cadastro. Escolha CTF ou Boleto para ele entrar no consolidado.');
    } else if (!obs.trim()) return setErro('Escreva o motivo.');
    setSalvando(true);
    const r = await api.conferir(
      a.id,
      tipo,
      {
        litros: L,
        valor: V,
        km: K,
        arlaLitros: AL,
        arlaValor: AV,
        sistema: gpsOp === 'motorista' ? null : sistema,
        postoId,
        postoNome,
        gps: gpsOp,
        foraConsumo: fora,
        avulso: avulso || null,
        combustivel: avulso === 'galao' ? combGalao : null,
      },
      obs.trim() || null,
    );
    setSalvando(false);
    if (r.status === 'ok') onFeito();
    else setErro(r.mensagem ?? 'Erro ao salvar');
  };
  return (
    <div className="c-det">
      {' '}
      <div className="c-det-foto">
        {' '}
        <div className="c-fotos-tabs">
          {[
            ['bomba', 'Bomba'],
            ['painel', 'Painel (KM)'],
            ['nf', 'Nota fiscal'],
          ]
            .filter(([k]) => k === 'bomba' || !a.avulso)
            .map(([k, t]) => (
              <button key={k} className={fotoSel === k ? 'ativo' : ''} onClick={() => setFotoSel(k)}>
                {t}
              </button>
            ))}
        </div>
        {url ? <img src={url} alt="Foto" onClick={() => setZoom(true)} /> : <div className="c-foto-vazia">Carregando foto…</div>}{' '}
        <span className="c-foto-dica">Toque na foto para ampliar</span>
      </div>{' '}
      <div className="c-det-dados">
        {' '}
        <div className="c-det-cab">
          {' '}
          <div>
            {' '}
            <h2>
              {placaFmt(a.placa)} <small>{a.modelo}</small>
              {a.exemplo && <span className="c-exemplo">Exemplo</span>}
            </h2>
            {onPlaca && (
              <button className="c-link c-ver-placa" onClick={onPlaca}>
                Ver abastecimentos desta placa
              </button>
            )}{' '}
            <p className="c-muted">
              {a.motorista_nome}
              {' · '}
              {dataHora(a.data_hora)}
              {' · #'}
              {a.id}
            </p>
            {a.lancado_nome && (
              <p className="c-lancado">{`Lançado por ${a.lancado_nome}, em nome de ${a.motorista_nome}. As fotos podem ser da galeria.`}</p>
            )}
            {!a.lancado_nome && a.criado_em && new Date(a.criado_em) - new Date(a.data_hora) > 6e5 && (
              <p className="c-offline">
                {'Registrado sem internet · chegou ao sistema em '}
                {dataHora(a.criado_em)}
              </p>
            )}
          </div>{' '}
          <span className={`c-st c-st-${a.status}`}>{NOME_STATUS[a.status]}</span>
        </div>
        {a.alertas.length > 0 && (
          <ul className="c-alertas">
            {a.alertas.map((x) => (
              <li key={x} className={ALERTAS[x]?.grave ? 'grave' : ''}>
                {'⚠ '}
                {textoAlerta(x)}
              </li>
            ))}
          </ul>
        )}
        {a.nf_iguais?.length > 0 && (
          <p className="c-nf">
            {`Nota ${a.nf} também está em: `}
            {a.nf_iguais
              .map(
                (x) =>
                  `#${x.id}, ${placaFmt(x.placa)}, ${dataHora(x.data_hora)}, ${reais(x.valor)} (${NOME_STATUS[x.status].toLowerCase()})`,
              )
              .join('; ')}
            . Se for o mesmo abastecimento, descarte um deles.
          </p>
        )}
        {editavel && a.gps_posto && <QuadroGps a={a} op={gpsOp} onOp={setGpsOp} verNota={() => setFotoSel('nf')} />}
        {!editavel && a.gps_resolvido && (
          <p className="c-muted">
            {'GPS: '}
            {GPS_OP(a.gps_posto?.nome ?? 'posto indicado', a.posto_nome).find((o) => o[0] === a.gps_resolvido)?.[1]}.
          </p>
        )}
        {editavel ? (
          <div className="c-conf c-conf-1">
            {' '}
            <h3>Confira com as fotos</h3>{' '}
            <p className="c-muted">Está certo? Deixe em branco e aprove. Só digite no campo que precisar corrigir.</p>{' '}
            <h4>
              {avulso === 'castrol'
                ? 'Castrol 2T'
                : `${NOME_COMBUSTIVEL[avulso === 'galao' ? combGalao : a.combustivel]}${avulso === 'galao' ? ' em galão' : ''}`}
            </h4>{' '}
            <div className="cf-3">
              {' '}
              <CampoConf
                id="cf-l"
                titulo="Litros na bomba"
                un="L"
                max={6}
                digitado={a.litros_informado}
                valor={f.litros}
                onChange={muda('litros')}
                onFocus={() => setFotoSel('bomba')}
              />{' '}
              <CampoConf
                id="cf-v"
                titulo="Valor na bomba"
                prefixo="R$"
                max={7}
                digitado={a.valor_informado}
                valor={f.valor}
                onChange={muda('valor')}
                onFocus={() => setFotoSel('bomba')}
              />{' '}
              {!fora && (
                <CampoConf
                  id="cf-k"
                  titulo="KM do veículo"
                  un="km"
                  max={9}
                  digitado={a.avulso ? null : a.km}
                  valor={f.km}
                  onChange={muda('km')}
                  onFocus={() => setFotoSel('painel')}
                />
              )}
            </div>
            {temArla && (
              <React.Fragment>
                {' '}
                <h4>ARLA 32</h4>{' '}
                <div className="cf-3">
                  {' '}
                  <CampoConf
                    id="cf-al"
                    titulo="Litros de ARLA"
                    un="L"
                    max={6}
                    digitado={a.arla_litros}
                    valor={f.arlaL}
                    onChange={muda('arlaL')}
                    onFocus={() => setFotoSel('nf')}
                  />{' '}
                  <CampoConf
                    id="cf-av"
                    titulo="Valor do ARLA"
                    prefixo="R$"
                    max={7}
                    digitado={a.arla_valor}
                    valor={f.arlaV}
                    onChange={muda('arlaV')}
                    onFocus={() => setFotoSel('nf')}
                  />{' '}
                  <div className="cf">
                    {' '}
                    <label>KM do veículo</label>{' '}
                    <div className="cf-fixo">
                      {numero(K, 2)} <span>km</span>
                    </div>{' '}
                    <small>O mesmo do diesel</small>
                  </div>
                </div>
              </React.Fragment>
            )}
          </div>
        ) : (
          <div className="c-conf c-conf-1">
            {' '}
            <h3>Valores finais</h3>{' '}
            <dl className="c-grade">
              {' '}
              <div>
                {' '}
                <dt>Litros</dt>{' '}
                <dd>
                  {numero(L, 2)}
                  {' L'}
                </dd>
              </div>{' '}
              <div>
                {' '}
                <dt>Valor</dt> <dd>{reais(V)}</dd>
              </div>{' '}
              <div>
                {' '}
                <dt>KM</dt> <dd>{a.avulso ? '—' : numero(K, 2)}</dd>
              </div>
              {temArla && (
                <div>
                  {' '}
                  <dt>ARLA</dt>{' '}
                  <dd>
                    {numero(AL, 2)}
                    {' L · '}
                    {reais(AV)}
                  </dd>
                </div>
              )}
            </dl>
            {(a.ajustes ?? []).length > 0 && (
              <ul className="c-ajustes">
                {a.ajustes.map((x) => (
                  <li key={x.campo}>
                    {x.campo}
                    {': foi digitado '} <s>{numero(x.de, 2)}</s>
                    {', conferente ajustou para '} <b>{numero(x.para, 2)}</b>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {editavel ? (
          <div className={`c-fora-q ${fora ? 'on' : ''}`}>
            <label className="c-fora">
              <input type="checkbox" checked={fora} onChange={(e) => setAvulso(e.target.checked ? '' : null)} />
              <span>
                <b>Não entra no consumo</b>
                <small>Galão ou Castrol 2T. Não mexe no KM nem na média; continua no financeiro.</small>
              </span>
            </label>
            {fora && (
              <div className="c-fora-op" role="group" aria-label="O que é">
                {Object.entries(NOME_AVULSO).map(([k, t]) => (
                  <button
                    key={k}
                    type="button"
                    className={avulso === k ? 'ativo' : ''}
                    aria-pressed={avulso === k}
                    onClick={() => setAvulso(k)}
                  >
                    {t}
                  </button>
                ))}
                {avulso === 'galao' && (
                  <select
                    className="c-input"
                    aria-label="Combustível do galão"
                    value={combGalao}
                    onChange={(e) => setCombGalao(e.target.value)}
                  >
                    {['diesel_s10', 'gasolina', 'etanol'].map((k) => (
                      <option key={k} value={k}>
                        {NOME_COMBUSTIVEL[k]}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}
          </div>
        ) : (
          a.fora_consumo && (
            <p className="c-muted">
              {a.avulso ? `${NOME_AVULSO[a.avulso]}: ` : ''}
              {'fora do consumo, conta só no financeiro.'}
            </p>
          )
        )}{' '}
        <div className="c-calc">
          {' '}
          <div className={difPreco > 10 ? 'ruim' : ''}>
            {' '}
            <span>Valor do litro</span> <b>{precoL ? reais(precoL, 2) : '—'}</b>
            {difPreco != null && (
              <small>
                {difPreco > 0 ? '+' : ''}
                {numero(difPreco, 1)}% sobre o último preço do posto
              </small>
            )}
          </div>{' '}
          <div>
            {' '}
            <span>Consumo</span> <b>{kml ? `${numero(kml, 2)} km/l` : '—'}</b>{' '}
            <small>{fora ? 'não entra na conta' : kmAnt ? `KM anterior ${numero(kmAnt)}` : 'sem KM anterior'}</small>
          </div>
          {temArla && (
            <div>
              {' '}
              <span>Litro do ARLA</span> <b>{AL ? reais(AV / AL, 2) : '—'}</b>{' '}
              <small>{L ? numero((AL / L) * 100, 1) : '—'}% do diesel</small>
            </div>
          )}
        </div>{' '}
        <dl className="c-grade">
          {' '}
          <div>
            {' '}
            <dt>Posto</dt>{' '}
            <dd>
              {a.posto_nome ?? '—'}
              {a.posto_cidade && (
                <small>
                  {' · '}
                  {a.posto_cidade}
                </small>
              )}{' '}
              <small className="c-bloco">
                {a.posto_id
                  ? a.posto_sugerido_gps
                    ? '📍 confirmado pelo GPS'
                    : 'escolhido na lista'
                  : 'informado pelo motorista, fora do cadastro'}
              </small>
              {!a.posto_id && editavel && (
                <React.Fragment>
                  <select
                    className="c-input"
                    aria-label="Qual é o posto"
                    value={postoId}
                    onChange={(e) => {
                      setPostoId(e.target.value);
                      const p = postosCad.find((x) => x.id === e.target.value);
                      if (p) setSistema(p.sistema_abastecimento);
                    }}
                  >
                    <option value="">Cadastrar como posto novo</option>
                    {postosCad.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.nome}
                      </option>
                    ))}
                  </select>
                  {!postoId && (
                    <input
                      className="c-input"
                      aria-label="Nome do posto novo"
                      placeholder="Nome como está na nota"
                      value={postoNome}
                      onChange={(e) => setPostoNome(e.target.value)}
                    />
                  )}
                </React.Fragment>
              )}
              {a.lat != null && (
                <a className="c-link" href={`https://www.google.com/maps?q=${a.lat},${a.lng}`} target="_blank" rel="noreferrer">
                  ver no mapa
                </a>
              )}
            </dd>
          </div>{' '}
          <div>
            {' '}
            <dt>Sistema de abastecimento</dt>{' '}
            <dd>
              {a.posto_id || !editavel ? (
                <React.Fragment>
                  {NOME_SISTEMA[a.sistema_abastecimento] ?? '—'} <small className="c-bloco">vem do cadastro do posto</small>
                </React.Fragment>
              ) : (
                <select
                  className="c-input"
                  aria-label="Sistema de abastecimento"
                  value={sistema}
                  onChange={(e) => setSistema(e.target.value)}
                >
                  {' '}
                  <option value="">Escolha…</option>
                  {SISTEMA_OP.map(([k, t]) => (
                    <option key={k} value={k}>
                      {t}
                    </option>
                  ))}
                </select>
              )}
            </dd>
          </div>{' '}
          {!a.avulso && (
            <React.Fragment>
              {' '}
              <div>
                {' '}
                <dt>Viagem</dt>{' '}
                <dd>
                  {a.origem ?? '—'}
                  {' → '}
                  {a.destino ?? '—'} <small className="c-bloco">{a.carga ? NOME_CARGA[a.carga] : ''}</small>
                </dd>
              </div>{' '}
              <div>
                {' '}
                <dt>Nota fiscal</dt>{' '}
                <dd>
                  {a.nf ?? '—'} <small className="c-bloco">{a.centro_custo ?? ''}</small>
                </dd>
              </div>
            </React.Fragment>
          )}
        </dl>
        {editavel ? (
          <React.Fragment>
            {recusar && (
              <label className="c-obs">
                Motivo do descarte (uso interno, o motorista não é avisado){' '}
                <textarea
                  className="c-input"
                  rows={2}
                  value={obs}
                  onChange={(e) => setObs(e.target.value)}
                  autoFocus
                  placeholder="Ex.: Lançamento repetido."
                />
              </label>
            )}
            {erro && <p className="c-erro">{erro}</p>}{' '}
            <div className="c-acoes">
              {recusar ? (
                <React.Fragment>
                  {' '}
                  <button
                    className="c-btn"
                    onClick={() => {
                      setRecusar(false);
                      setObs('');
                      setErro(null);
                    }}
                  >
                    Cancelar
                  </button>{' '}
                  <button className="c-btn c-btn-perigo" disabled={salvando} onClick={() => executar('recusado')}>
                    Confirmar descarte
                  </button>
                </React.Fragment>
              ) : (
                <React.Fragment>
                  {' '}
                  <button className="c-btn c-btn-perigo-sutil" onClick={() => setRecusar(true)}>
                    Descartar
                  </button>{' '}
                  <button className="c-btn c-btn-primario" disabled={salvando || a.proprio} onClick={() => executar('aprovado')}>
                    {a.proprio
                      ? 'Outra pessoa precisa aprovar'
                      : salvando
                        ? 'Salvando…'
                        : mudancas
                          ? `Atualizar e aprovar (${mudancas})`
                          : 'Está certo, aprovar'}
                  </button>
                </React.Fragment>
              )}
            </div>
          </React.Fragment>
        ) : (
          <p className="c-muted">
            {'Conferido '}
            {a.conferido_por ? `por ${a.conferido_por} ` : ''}
            {'em '}
            {dataHora(a.conferido_em)}
            {a.obs_conferente && ` · “${a.obs_conferente}”`}
          </p>
        )}
      </div>
      {zoom && url && (
        <div className="c-zoom" onClick={() => setZoom(false)}>
          {' '}
          <img src={url} alt="Foto ampliada" />
        </div>
      )}
    </div>
  );
}
