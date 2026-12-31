// @ts-nocheck
'use client';
import * as React from 'react';
import { soDigitos } from '@/components/combustivel/AppMotorista';
import { Campo2, digN } from '@/components/combustivel/comum';
import { filaOffline } from '@/lib/combustivel/fila-offline';
import { semAcento } from '@/lib/combustivel/financeiro';
import { comprimirFoto } from '@/lib/combustivel/foto';
import { novoIdCliente, postosGuardados, postosOffline } from '@/lib/combustivel/offline';
import { LITROS_MAXIMO, NOME_COMBUSTIVEL, distancia, numero, placaFmt, reais } from '@/lib/combustivel/tipos';

function Segmento({ valor, opcoes, onChange }) {
  return (
    <div className="m-seg" role="radiogroup">
      {opcoes.map(([v, t]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={valor === v}
          className={valor === v ? 'ativo' : ''}
          onClick={() => onChange(v)}
        >
          {t}
        </button>
      ))}
    </div>
  );
}
// no lancamento pelo escritorio a foto pode vir da galeria

export // no lancamento pelo escritorio a foto pode vir da galeria
const FotoGaleria = React.createContext(false);

function CampoFoto({ titulo, dica, foto, onFoto, rotuloBotao: rotulo0 }) {
  const galeria = React.useContext(FotoGaleria),
    rotuloBotao = galeria ? rotulo0.replace('Tirar foto', 'Escolher ou tirar foto') : rotulo0;
  const ref = React.useRef(null);
  const [url, setUrl] = React.useState(null);
  const [processando, setProcessando] = React.useState(false);
  const [erro, setErro] = React.useState(null);
  React.useEffect(() => {
    if (!foto) return setUrl(null);
    const u = URL.createObjectURL(foto);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [foto]);
  const pegar = async (f) => {
    if (!f) return;
    setProcessando(true);
    setErro(null);
    try {
      onFoto(await (galeria ? comprimirFoto(f, 1600, 0.75, 'Incluída pelo escritório em ') : comprimirFoto(f)));
    } catch {
      setErro('Não foi possível usar esta foto. Tente de novo.');
    } finally {
      setProcessando(false);
    }
  };
  return (
    <div className="m-foto-campo">
      {' '}
      <span className="m-subrotulo">{titulo}</span> <p className="m-dica">{dica}</p>{' '}
      <input
        ref={ref}
        type="file"
        accept="image/*"
        capture={galeria ? undefined : 'environment'}
        hidden
        onChange={(e) => {
          pegar(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
      {url ? (
        <div className="m-foto">
          {' '}
          <img src={url} alt={titulo} />{' '}
          <button className="m-btn m-btn-secundario" onClick={() => ref.current?.click()}>
            Tirar outra foto
          </button>
        </div>
      ) : (
        <button className="m-btn m-btn-foto" onClick={() => ref.current?.click()} disabled={processando}>
          {' '}
          <span className="m-btn-foto-ico">📷</span>
          {processando ? 'Processando…' : rotuloBotao}
        </button>
      )}
      {erro && <p className="m-erro">{erro}</p>}
    </div>
  );
}

const maisUsados = (l) => l.filter((m) => m.uso >= 4).sort((a, b) => b.uso - a.uso);

function CampoMunicipio({ municipios: municipios2, valor, onChange, placeholder }) {
  const [texto, setTexto] = React.useState(valor ? `${valor.nome} - ${valor.uf}` : '');
  const [aberto, setAberto] = React.useState(false);
  const achados = React.useMemo(() => {
    const t = semAcento(texto.trim());
    if (valor) return [];
    if (t.length < 2) return maisUsados(municipios2);
    return municipios2.filter((m) => semAcento(m.nome).includes(t)).slice(0, 6);
  }, [texto, municipios2, valor]);
  return (
    <div className="m-combo">
      {' '}
      <input
        className="m-input"
        placeholder={placeholder}
        value={texto}
        onChange={(e) => {
          setTexto(e.target.value);
          setAberto(true);
          if (valor) onChange(null);
        }}
        onFocus={() => setAberto(true)}
      />
      {valor && <span className="m-combo-ok">✓</span>}
      {aberto && achados.length > 0 && (
        <ul className="m-combo-lista">
          {achados.map((m) => (
            <li key={m.id}>
              {' '}
              <button
                type="button"
                onClick={() => {
                  onChange(m);
                  setTexto(`${m.nome} - ${m.uf}`);
                  setAberto(false);
                }}
              >
                {m.nome} <small>{m.uf}</small>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!valor && texto.trim().length >= 2 && achados.length === 0 && (
        <p className="m-dica">Nenhum município cadastrado com esse nome. Fale com o administrativo para cadastrar.</p>
      )}
    </div>
  );
}

export function Abastecer({ api, s, quando, onCancelar, onEnviado, onSemSessao, onVinculoMudou }) {
  // quando: data e hora informadas pelo escritorio, que lanca em nome do motorista
  const v = s.veiculo;
  const [km, setKm] = React.useState('');
  const [valor, setValor] = React.useState('');
  const [litros, setLitros] = React.useState('');
  const [gps, setGps] = React.useState({
    estado: 'buscando',
  });
  const [postos2, setPostos] = React.useState(null);
  const [posto, setPosto] = React.useState(null);
  const [sugerido, setSugerido] = React.useState(false);
  const [postoConf, setPostoConf] = React.useState(false);
  const [indicado, setIndicado] = React.useState(null);
  const [buscaPosto, setBuscaPosto] = React.useState('');
  const [todosPostos, setTodosPostos] = React.useState(false);
  // cada palavra digitada pode estar em qualquer lugar do nome ou da cidade, com ou sem espaço
  const palavras = semAcento(buscaPosto).split(/\s+/).filter(Boolean);
  const achados = (postos2 ?? []).filter((p) => {
    const t = semAcento(`${p.nome} ${p.cidade ?? ''}`);
    return palavras.every((x) => t.includes(x));
  });
  const cortar = !buscaPosto.trim() && !todosPostos && achados.length > 8;
  const [escolherPosto, setEscolherPosto] = React.useState(false);
  const [postosOfflineAtivo, setPostosOffline] = React.useState(false);
  const [outroPosto, setOutroPosto] = React.useState(null);
  const [carga, setCarga] = React.useState(null);
  const [municipios2, setMunicipios] = React.useState([]);
  const [origem, setOrigem] = React.useState(null);
  const [destinoId, setDestinoId] = React.useState('');
  const [nf, setNf] = React.useState('');
  const [foto, setFoto] = React.useState(null);
  const [fotoPainel2, setFotoPainel] = React.useState(null);
  const [fotoNf, setFotoNf] = React.useState(null);
  const [comArla, setComArla] = React.useState(null);
  const [arlaLitros, setArlaLitros] = React.useState('');
  const [arlaValor, setArlaValor] = React.useState('');
  const [enviando, setEnviando] = React.useState(false);
  const [erro, setErro] = React.useState(null);
  const [confirmarKm, setConfirmarKm] = React.useState(null);
  const horaInicio = React.useRef(new Date().toISOString());
  const idCliente = React.useRef(novoIdCliente());
  // fora do tanque: 'galao' ou 'castrol'; '' = marcou a caixa e ainda não escolheu; null = abastecimento normal
  const [avulso, setAvulso] = React.useState(null);
  const [combGalao, setCombGalao] = React.useState(v.combustivel);
  const normal = avulso === null;
  const perguntaArla = normal && !!v.usa_arla;
  const kmN = digN(km),
    valorN = digN(valor),
    litrosN = digN(litros),
    arlaL = digN(arlaLitros),
    arlaV = digN(arlaValor);
  React.useEffect(() => {
    let vivo = true;
    const aplicar = (lista) => {
      setPostos(lista);
      const dentro = lista.filter((p) => p.dentro_raio).sort((a, b) => a.distancia_m - b.distancia_m),
        perto = dentro[0];
      setIndicado(perto ?? null);
      // dois postos no mesmo local: pergunta qual, em vez de sugerir um
      if (dentro.length > 1) setEscolherPosto(true);
      else if (perto) {
        setPosto(perto);
        setSugerido(true);
      } else {
        setEscolherPosto(true);
      }
    };
    const buscarPostos = async (lat, lng) => {
      try {
        const r = await api.postos(lat, lng);
        if (!vivo) return;
        if (r.status === 'sem_sessao') return onSemSessao();
        if (r.status !== 'ok') throw new Error(r.mensagem);
        postosGuardados.gravar(v.combustivel, r.postos);
        aplicar(r.postos);
      } catch {
        if (!vivo) return;
        setPostosOffline(true);
        aplicar(postosOffline(lat, lng) ?? []);
      }
    };
    if (quando || !('geolocation' in navigator)) {
      setGps({
        estado: 'indisponivel',
      });
      buscarPostos(null, null);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        if (!vivo) return;
        setGps({
          estado: 'ok',
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          precisao: Math.round(p.coords.accuracy),
        });
        buscarPostos(p.coords.latitude, p.coords.longitude);
      },
      (e) => {
        if (!vivo) return;
        setGps({
          estado: e.code === e.PERMISSION_DENIED ? 'negado' : 'indisponivel',
        });
        buscarPostos(null, null);
      },
      {
        enableHighAccuracy: true,
        timeout: 12e3,
        maximumAge: 6e4,
      },
    );
    return () => {
      vivo = false;
    };
  }, [api, onSemSessao, v.combustivel]);
  React.useEffect(() => {
    let vivo = true;
    api
      .municipios()
      .then((r) => {
        if (!vivo || r.status !== 'ok') return;
        setMunicipios(r.municipios);
        try {
          localStorage.setItem('comb_municipios', JSON.stringify(r.municipios));
        } catch {}
      })
      .catch(() => {
        try {
          const c = localStorage.getItem('comb_municipios');
          if (c && vivo) setMunicipios(JSON.parse(c));
        } catch {}
      });
    return () => {
      vivo = false;
    };
  }, [api]);
  const destino = municipios2.find((m) => m.id === destinoId) ?? null;
  const precoLitro = litrosN && valorN ? valorN / litrosN : null;
  const kmRodados = kmN && v.km_atual ? kmN - v.km_atual : null;
  const kmSem00 = Number(km || 0);
  const esqueceu00 = v.km_atual > 0 && kmN < v.km_atual && kmSem00 > v.km_atual && kmSem00 - v.km_atual <= 5e3;
  // reclamou: o GPS indicou um posto e ele escolheu outro, que nao esta gravado neste local
  const reclamou =
    !!indicado && gps.estado === 'ok' && (posto ? posto.id !== indicado.id && !posto.dentro_raio : outroPosto !== null);
  const varios = (postos2 ?? []).filter((p) => p.dentro_raio).length > 1;
  const postoOk = (!!posto && postoConf) || (outroPosto !== null && outroPosto.trim().length >= 3);
  const litrosDemais = litrosN > LITROS_MAXIMO || arlaL > LITROS_MAXIMO;
  const viagemOk = !!carga && !!origem && !!destino && destino.id !== origem.id;
  const nfOk = nf.trim().length >= 1 && !!fotoNf;
  const arlaOk = !perguntaArla || comArla === 'nao' || (comArla === 'sim' && arlaL > 0 && arlaV > 0);
  const faltam = [
    avulso === '' && 'escolher Galão ou Castrol 2T',
    normal && !(kmN > 0 && fotoPainel2) && 'KM e foto do painel',
    !(litrosN > 0) && 'litros',
    !(valorN > 0) && 'valor',
    !foto && (avulso === 'castrol' ? 'foto' : 'foto da bomba'),
    !postoOk && (posto ? 'confirmar o posto' : 'posto'),
    normal && !viagemOk && 'viagem',
    normal && !nfOk && 'nota fiscal',
    !arlaOk && (comArla ? 'litros e valor do ARLA' : 'responder se colocou ARLA'),
  ].filter(Boolean);
  const pronto = faltam.length === 0 && !litrosDemais;
  const enviar = async (forcar = false) => {
    if (!pronto) return;
    if (normal && !forcar && v.km_atual > 0) {
      if (kmN <= v.km_atual)
        return setConfirmarKm(
          `O KM digitado (${numero(kmN, 2)}) é menor ou igual ao último registrado (${numero(v.km_atual, 2)}). Confira o painel.`,
        );
      if (kmN - v.km_atual > 1500)
        return setConfirmarKm(
          `Foram ${numero(kmN - v.km_atual, 2)} km desde o último registro (${numero(v.km_atual, 2)}). Está certo?`,
        );
    }
    setConfirmarKm(null);
    setEnviando(true);
    setErro(null);
    const dados = {
      veiculoId: v.id,
      avulso: avulso || null,
      combustivel: avulso === 'galao' ? combGalao : null,
      km: normal ? kmN : null,
      valor: valorN,
      litros: litrosN,
      precoLitro: +precoLitro.toFixed(3),
      postoId: posto?.id ?? null,
      postoInformado: posto ? null : (outroPosto?.trim() ?? null),
      postoSugeridoGps: sugerido && !!posto,
      lat: gps.lat ?? null,
      lng: gps.lng ?? null,
      precisao: gps.precisao ?? null,
      gpsReclamado: reclamou ? indicado.id : null,
      dataHora: quando ?? horaInicio.current,
      idCliente: idCliente.current,
      foto,
      fotoPainel: normal ? fotoPainel2 : null,
      fotoNf: normal ? fotoNf : null,
      nf: normal ? nf.trim() : '',
      carga: normal ? carga : null,
      origemId: normal ? origem.id : null,
      destinoId: normal ? destino.id : null,
      arla:
        perguntaArla && comArla === 'sim'
          ? {
              litros: arlaL,
              valor: arlaV,
            }
          : null,
    };
    const resumo = {
      placa: v.placa,
      avulso: avulso || null,
      km: normal ? kmN : null,
      litros: litrosN,
      valor: valorN,
      posto: posto?.nome ?? outroPosto ?? '',
      arla: dados.arla,
    };
    const guardarNoCelular = async () => {
      if (quando) return setErro('Sem conexão. O lançamento não foi enviado: tente de novo, sem fechar esta tela.');
      try {
        await filaOffline.adicionar(dados);
        onEnviado(true, resumo);
      } catch {
        setErro('Sem conexão e não foi possível guardar no celular. Tente de novo.');
      }
    };
    if (navigator.onLine === false) {
      await guardarNoCelular();
      setEnviando(false);
      return;
    }
    try {
      const r = await api.registrar(dados);
      if (r.status === 'ok') return onEnviado(false, resumo);
      if (r.status === 'sem_sessao') return onSemSessao();
      if (r.mensagem?.includes('vinculado')) return onVinculoMudou();
      setErro(r.mensagem ?? 'Não foi possível enviar.');
    } catch {
      await guardarNoCelular();
    } finally {
      setEnviando(false);
    }
  };
  return (
    <React.Fragment>
      {' '}
      <div className="m-veic-barra">
        {' '}
        <button className="m-link" onClick={onCancelar}>
          ‹ Voltar
        </button>{' '}
        <span className="m-veic-barra-placa">{placaFmt(v.placa)}</span>{' '}
        <span className="m-veic-barra-comb">{NOME_COMBUSTIVEL[v.combustivel]}</span>
      </div>{' '}
      <section className={`m-card m-fora ${normal ? '' : 'on'}`}>
        <label className="m-fora-caixa">
          <input type="checkbox" checked={!normal} onChange={(e) => setAvulso(e.target.checked ? '' : null)} />
          <span>
            <b>Não é para o tanque</b>
            <small>Marque só se for galão ou óleo Castrol 2T.</small>
          </span>
        </label>
        {!normal && (
          <Segmento
            valor={avulso}
            opcoes={[
              ['galao', 'Galão'],
              ['castrol', 'Castrol 2T'],
            ]}
            onChange={setAvulso}
          />
        )}
        {avulso === 'galao' && (
          <React.Fragment>
            <span className="m-subrotulo">Combustível do galão</span>
            <Segmento
              valor={combGalao}
              opcoes={[
                ['diesel_s10', 'Diesel S10'],
                ['gasolina', 'Gasolina'],
                ['etanol', 'Etanol'],
              ]}
              onChange={setCombGalao}
            />
          </React.Fragment>
        )}
        {!normal && <p className="m-dica">Só litros, valor, foto e posto. Não muda o KM nem a sua média.</p>}
      </section>{' '}
      {normal && (
        <section className="m-card m-passo">
          {' '}
          <div className="m-passo-n">1</div>{' '}
          <label className="m-rotulo" htmlFor="km">
            KM do painel
          </label>{' '}
          <Campo2 id="km" valor={km} onChange={setKm} max={9} un="km" autoFocus />{' '}
          <p className="m-dica">
            {
              'Digite só os números: as duas últimas casas ficam depois da vírgula. Se o painel não mostra decimal, termine com 00. Último registrado: '
            }{' '}
            <b>
              {numero(v.km_atual, 2)}
              {' km'}
            </b>
            {kmRodados > 0 && (
              <React.Fragment>
                {' · rodou '}{' '}
                <b>
                  {numero(kmRodados, 2)}
                  {' km'}
                </b>
              </React.Fragment>
            )}
          </p>
          {esqueceu00 ? (
            <button type="button" className="m-btn m-btn-secundario" onClick={() => setKm(km + '00')}>
              {'Usar '}
              {numero(kmSem00, 2)}
              {' km'}
            </button>
          ) : (
            kmRodados != null && kmRodados <= 0 && <p className="m-erro">KM menor ou igual ao último registro.</p>
          )}{' '}
          <CampoFoto
            titulo="Foto do painel"
            dica={
              <React.Fragment>
                {'Mostrando bem o '} <b>KM</b>
                {' no painel.'}
              </React.Fragment>
            }
            foto={fotoPainel2}
            onFoto={setFotoPainel}
            rotuloBotao="Tirar foto do painel"
          />
        </section>
      )}{' '}
      <section className="m-card m-passo">
        {' '}
        <div className="m-passo-n">{normal ? 2 : 1}</div>{' '}
        <label className="m-rotulo" htmlFor="litros">
          {avulso === 'castrol'
            ? 'Litros de Castrol 2T'
            : `Litros de ${NOME_COMBUSTIVEL[avulso === 'galao' ? combGalao : v.combustivel]}`}
        </label>{' '}
        <Campo2 id="litros" valor={litros} onChange={setLitros} max={6} un="L" />{' '}
        <p className="m-dica">
          {avulso === 'castrol' ? 'Para um frasco de meio litro, digite ' : 'Como está na bomba. Para 52,61 L, digite '}{' '}
          <b>{avulso === 'castrol' ? '50' : '5261'}</b>.
        </p>
        {litrosN > LITROS_MAXIMO && (
          <p className="m-erro">
            {'Acima de '}
            {numero(LITROS_MAXIMO)}
            {' litros não é aceito. Confira se não digitou o valor em reais no lugar dos litros.'}
          </p>
        )}
      </section>{' '}
      <section className="m-card m-passo">
        {' '}
        <div className="m-passo-n">{normal ? 3 : 2}</div>{' '}
        <label className="m-rotulo" htmlFor="valor">
          Valor total
        </label>{' '}
        <Campo2 id="valor" valor={valor} onChange={setValor} max={7} prefixo="R$" />{' '}
        <div className="m-plitro">
          {' '}
          <span>Valor do litro</span> <b>{precoLitro ? reais(precoLitro, 2) : '—'}</b>
        </div>
      </section>{' '}
      <section className="m-card m-passo" id="passo-bomba">
        {' '}
        <div className="m-passo-n">{normal ? 4 : 3}</div>{' '}
        <span className="m-rotulo">{avulso === 'castrol' ? 'Foto do produto ou da nota' : 'Foto da bomba'}</span>{' '}
        <CampoFoto
          titulo=""
          dica={
            avulso === 'castrol' ? (
              'Uma foto em que dê para ler o valor.'
            ) : (
              <React.Fragment>
                {'Uma foto mostrando bem os '} <b>litros</b>
                {' e o '} <b>valor</b>
                {' no visor da bomba.'}
              </React.Fragment>
            )
          }
          foto={foto}
          onFoto={setFoto}
          rotuloBotao={avulso === 'castrol' ? 'Tirar foto' : 'Tirar foto da bomba'}
        />
      </section>{' '}
      <section className="m-card m-passo">
        {' '}
        <div className="m-passo-n">{normal ? 5 : 4}</div> <span className="m-rotulo">Posto</span>
        {postos2 === null && (
          <p className="m-dica">
            {' '}
            <span className="m-spinner m-spinner-p" />
            {' Buscando sua localização…'}
          </p>
        )}
        {postosOfflineAtivo && <p className="m-dica">Sem internet: lista de postos guardada no celular.</p>}
        {gps.estado === 'negado' && (
          <p className="m-dica">Localização bloqueada. Escolha o posto na lista (ative o GPS para agilizar da próxima vez).</p>
        )}
        {posto && !escolherPosto && (
          <div className="m-posto-sel">
            {' '}
            <div>
              {sugerido && <span className="m-tag-gps">📍 Pelo GPS</span>} <b>{posto.nome}</b>{' '}
              <small>
                {posto.cidade}
                {posto.distancia_m != null && ` · ${distancia(posto.distancia_m)}`}
              </small>
            </div>
            {postoConf && (
              <button className="m-link" onClick={() => setEscolherPosto(true)}>
                Trocar
              </button>
            )}
          </div>
        )}
        {posto && !escolherPosto && !postoConf && (
          <div className="m-posto-perg" role="group" aria-label="Confirmar posto">
            <b>Você está neste posto?</b>
            <button type="button" className="m-btn m-btn-primario" onClick={() => setPostoConf(true)}>
              Sim, é este
            </button>
            <button
              type="button"
              className="m-btn m-btn-secundario"
              onClick={() => {
                setPosto(null);
                setSugerido(false);
                setEscolherPosto(true);
              }}
            >
              {sugerido ? 'Não, o GPS errou' : 'Não'}
            </button>
          </div>
        )}
        {reclamou && <p className="m-dica">Obrigado. O conferente vai corrigir a localização. Pode continuar.</p>}
        {postos2 && escolherPosto && (
          <p className="m-dica">
            {varios ? 'Há mais de um posto neste local. Qual é o seu?' : indicado ? 'Escolha o posto certo.' : 'Escolha o posto.'}
          </p>
        )}
        {posto && postoConf && !escolherPosto && !reclamou && posto.sem_local && gps.estado === 'ok' && (
          <p className="m-dica">📍 A localização deste posto vai ficar gravada. Na próxima vez ele aparece sozinho.</p>
        )}
        {postos2 && escolherPosto && (
          <input
            className="m-input"
            aria-label="Buscar posto"
            placeholder="Buscar pelo nome ou cidade"
            value={buscaPosto}
            onChange={(e) => setBuscaPosto(e.target.value)}
          />
        )}
        {postos2 && escolherPosto && (
          <p className="m-dica" role="status">
            {buscaPosto.trim()
              ? achados.length
                ? `${achados.length} ${achados.length === 1 ? 'posto encontrado' : 'postos encontrados'}`
                : 'Nenhum posto encontrado. Confira o nome ou toque em “O posto não está na lista”.'
              : cortar
                ? `Mostrando os 8 mais próximos ou mais usados, de ${achados.length} postos.`
                : `Todos os ${achados.length} postos.`}
          </p>
        )}
        {postos2 && escolherPosto && (
          <ul className="m-lista-postos">
            {(cortar ? achados.slice(0, 8) : achados).map((p) => (
              <li key={p.id}>
                {' '}
                <button
                  className={`m-posto ${posto?.id === p.id ? 'm-posto-ativo' : ''}`}
                  onClick={() => {
                    setPosto(p);
                    setPostoConf(true);
                    setSugerido(p.dentro_raio);
                    setOutroPosto(null);
                    setEscolherPosto(false);
                  }}
                >
                  {' '}
                  <span>
                    {' '}
                    <b>{p.nome}</b> <small>{p.cidade}</small>
                  </span>{' '}
                  <span className="m-posto-dist">{distancia(p.distancia_m)}</span>
                </button>
              </li>
            ))}
            {cortar && (
              <li>
                <button
                  type="button"
                  className="m-btn m-btn-secundario"
                  onClick={() => setTodosPostos(true)}
                >{`Ver todos os ${achados.length} postos`}</button>
              </li>
            )}{' '}
            <li>
              {' '}
              <button
                className={`m-posto m-posto-outro ${outroPosto !== null ? 'm-posto-ativo' : ''}`}
                onClick={() => {
                  setPosto(null);
                  setOutroPosto('');
                }}
              >
                {' '}
                <span>
                  {' '}
                  <b>O posto não está na lista</b> <small>Informe nome e cidade</small>
                </span>
              </button>
            </li>
          </ul>
        )}
        {outroPosto !== null && (
          <input
            className="m-input"
            placeholder="Nome do posto e cidade"
            value={outroPosto}
            onChange={(e) => setOutroPosto(e.target.value)}
            autoFocus
          />
        )}
      </section>{' '}
      {normal && (
        <React.Fragment>
          <section className="m-card m-passo">
            {' '}
            <div className="m-passo-n">6</div> <span className="m-rotulo">Viagem</span>{' '}
            <span className="m-subrotulo">O veículo está</span>{' '}
            <Segmento
              valor={carga}
              opcoes={[
                ['vazio', 'Vazio'],
                ['carregado', 'Carregado'],
              ]}
              onChange={setCarga}
            />{' '}
            <span className="m-subrotulo">Origem</span>{' '}
            <CampoMunicipio
              municipios={municipios2}
              valor={origem}
              onChange={(m) => {
                setOrigem(m);
                if (m && m.id === destinoId) setDestinoId('');
              }}
              placeholder="Digite o município de saída"
            />{' '}
            <span className="m-subrotulo">Destino</span>{' '}
            <select className="m-input" aria-label="Destino" value={destinoId} onChange={(e) => setDestinoId(e.target.value)}>
              {' '}
              <option value="">Escolha o destino</option>
              {[
                ['Mais usados', maisUsados(municipios2)],
                ['Outros', municipios2.filter((m) => !(m.uso >= 4))],
              ].map(([t, l]) => (
                <optgroup label={t} key={t}>
                  {l
                    .filter((m) => m.id !== origem?.id)
                    .map((m) => (
                      <option value={m.id} key={m.id}>
                        {m.nome}
                        {' - '}
                        {m.uf}
                      </option>
                    ))}
                </optgroup>
              ))}
            </select>{' '}
            <p className="m-dica">Só aparecem municípios cadastrados.</p>
          </section>{' '}
          <section className="m-card m-passo">
            {' '}
            <div className="m-passo-n">7</div>{' '}
            <label className="m-rotulo" htmlFor="nf">
              Nota fiscal
            </label>{' '}
            <input
              id="nf"
              className="m-input m-input-num"
              inputMode="numeric"
              placeholder="Número da nota"
              value={nf}
              onChange={(e) => setNf(soDigitos(e.target.value, 12))}
            />{' '}
            <CampoFoto
              titulo="Foto da nota fiscal"
              dica={
                <React.Fragment>
                  {'A nota inteira, com o '} <b>número</b>
                  {' e o '} <b>valor</b>
                  {' legíveis.'}
                </React.Fragment>
              }
              foto={fotoNf}
              onFoto={setFotoNf}
              rotuloBotao="Tirar foto da nota"
            />
          </section>
        </React.Fragment>
      )}
      {perguntaArla && (
        <section className="m-card m-passo">
          {' '}
          <div className="m-passo-n">8</div> <span className="m-rotulo">Colocou ARLA também?</span>{' '}
          <Segmento
            valor={comArla}
            opcoes={[
              ['nao', 'Não'],
              ['sim', 'Sim'],
            ]}
            onChange={setComArla}
          />
          {comArla === 'sim' && (
            <div className="m-arla">
              {' '}
              <label className="m-subrotulo" htmlFor="arla-l">
                Litros de ARLA
              </label>{' '}
              <Campo2 id="arla-l" valor={arlaLitros} onChange={setArlaLitros} max={6} un="L" />{' '}
              <label className="m-subrotulo" htmlFor="arla-v">
                Valor total do ARLA
              </label>{' '}
              <Campo2 id="arla-v" valor={arlaValor} onChange={setArlaValor} max={7} prefixo="R$" />{' '}
              <p className="m-dica">Só isso. KM, posto, viagem e nota são os mesmos do diesel.</p>
            </div>
          )}
        </section>
      )}
      {erro && <p className="m-erro m-erro-bloco">{erro}</p>}{' '}
      <div className="m-rodape-fixo">
        {' '}
        <button className="m-btn m-btn-primario m-btn-grande" disabled={!pronto || enviando} onClick={() => enviar(false)}>
          {enviando
            ? 'Enviando…'
            : pronto
              ? 'Enviar abastecimento'
              : litrosDemais
                ? `Máximo ${numero(LITROS_MAXIMO)} litros`
                : `Falta: ${faltam.slice(0, 2).join(', ')}${faltam.length > 2 ? '…' : ''}`}
        </button>
      </div>
      {confirmarKm && (
        <div className="m-modal-fundo" onClick={() => setConfirmarKm(null)}>
          {' '}
          <div className="m-modal" onClick={(e) => e.stopPropagation()}>
            {' '}
            <h2>Confira o KM</h2> <p>{confirmarKm}</p>{' '}
            <button className="m-btn m-btn-primario" onClick={() => setConfirmarKm(null)}>
              Corrigir o KM
            </button>{' '}
            <button className="m-btn m-btn-secundario" onClick={() => enviar(true)}>
              Está certo, enviar assim
            </button>
          </div>
        </div>
      )}
    </React.Fragment>
  );
}
