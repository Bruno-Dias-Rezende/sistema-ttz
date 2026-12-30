// @ts-nocheck
'use client';
import * as React from 'react';
import { Abastecer, FotoGaleria } from '@/components/combustivel/Abastecer';
import { PORTES, dataBr } from '@/lib/combustivel/consumo';
import { numero, placaFmt, reais } from '@/lib/combustivel/tipos';

export function Lancar({ api, usuario, irPara }) {
  const [dados, setDados] = React.useState(null);
  const [mot, setMot] = React.useState('');
  const [vei, setVei] = React.useState('');
  const [quando, setQuando] = React.useState('');
  const [passo, setPasso] = React.useState(1);
  const [feito, setFeito] = React.useState(null);
  React.useEffect(() => {
    api.dadosLancar().then(setDados);
  }, [api, passo]);
  const m = dados?.motoristas.find((x) => x.id === mot),
    v = dados?.veiculos.find((x) => x.id === vei);
  const apiLanc = React.useMemo(
    () => ({
      postos: () => api.postos(),
      municipios: () => api.municipios(),
      registrar: (d) => api.lancar(mot, d),
    }),
    [api, mot],
  );
  const agora = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 16);
  const futuro = quando > agora,
    outroDono = v && dados.motoristas.find((x) => x.veiculo_id === v.id && x.id !== mot);
  const recomecar = () => {
    setMot('');
    setVei('');
    setQuando('');
    setFeito(null);
    setPasso(1);
    window.scrollTo({
      top: 0,
    });
  };
  if (feito)
    return (
      <div className="c-pagina lc">
        <section className="lc-card">
          <h2>Lançamento enviado</h2>
          <p>
            <b>{placaFmt(feito.placa)}</b>
            {` em nome de ${m?.nome}: ${numero(feito.litros, 2)} L, ${reais(feito.valor)}, em ${feito.posto}.`}
          </p>
          <p className="c-muted">Está aguardando conferência. Como foi você quem lançou, outra pessoa precisa aprovar.</p>
          <div className="lc-botoes">
            <button className="c-btn c-btn-primario" onClick={recomecar}>
              Lançar outro
            </button>
            <button className="c-btn" onClick={() => irPara('fila')}>
              Ir para a Conferência
            </button>
          </div>
        </section>
      </div>
    );
  if (passo === 2)
    return (
      <div className="c-pagina lc">
        <div className="lc-faixa">
          {'Lançando em nome de '}
          <b>{m.nome}</b>
          {`, ${dataBr(quando)} às ${quando.slice(11, 16)}`}
        </div>
        <FotoGaleria.Provider value>
          <div className="lc-form">
            <Abastecer
              api={apiLanc}
              s={{
                veiculo: v,
              }}
              quando={new Date(quando).toISOString()}
              onCancelar={() => setPasso(1)}
              onSemSessao={() => {}}
              onVinculoMudou={() => setPasso(1)}
              onEnviado={(_, r) => {
                setFeito(r);
                window.scrollTo({
                  top: 0,
                });
              }}
            />
          </div>
        </FotoGaleria.Provider>
      </div>
    );
  return (
    <div className="c-pagina lc">
      <section className="lc-card">
        <h2>Lançar abastecimento</h2>
        <p className="c-muted">
          {
            'Para quando o motorista não conseguiu lançar pelo celular. O consumo conta para o motorista escolhido, e fica registrado que quem lançou foi '
          }
          {usuario.nome}.
        </p>
        {!dados ? (
          <p className="c-muted">Carregando…</p>
        ) : (
          <React.Fragment>
            <label htmlFor="lc-m">Motorista que abasteceu</label>
            <select
              id="lc-m"
              className="c-input"
              value={mot}
              onChange={(e) => {
                setMot(e.target.value);
                setVei(dados.motoristas.find((x) => x.id === e.target.value)?.veiculo_id ?? '');
              }}
            >
              <option value="">Escolha…</option>
              {dados.motoristas.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nome}
                </option>
              ))}
            </select>
            <label htmlFor="lc-v">Placa</label>
            <select id="lc-v" className="c-input" value={vei} onChange={(e) => setVei(e.target.value)}>
              <option value="">Escolha…</option>
              {PORTES.map(([p, t]) => (
                <optgroup key={p} label={t}>
                  {dados.veiculos
                    .filter((x) => x.porte === p)
                    .map((x) => (
                      <option key={x.id} value={x.id}>{`${placaFmt(x.placa)} · ${x.modelo}`}</option>
                    ))}
                </optgroup>
              ))}
            </select>
            {outroDono && (
              <p className="c-nota">{`Esta placa está vinculada a ${outroDono.nome}. O vínculo não muda com este lançamento.`}</p>
            )}
            <label htmlFor="lc-q">Data e hora do abastecimento</label>
            <input
              id="lc-q"
              type="datetime-local"
              className="c-input"
              max={agora}
              value={quando}
              onChange={(e) => setQuando(e.target.value)}
            />
            {futuro && <p className="c-erro">A data e a hora não podem ser no futuro.</p>}
            <button
              className="c-btn c-btn-primario"
              disabled={!m || !v || !quando || futuro}
              onClick={() => {
                setPasso(2);
                window.scrollTo({
                  top: 0,
                });
              }}
            >
              Continuar
            </button>
          </React.Fragment>
        )}
      </section>
    </div>
  );
}
