// @ts-nocheck
'use client';
import * as React from 'react';
import { dataHora, numero, placaFmt } from '@/lib/combustivel/tipos';

export function Multas({ api }) {
  const [placa, setPlaca] = React.useState('');
  const [quando, setQuando] = React.useState('');
  const [r, setR] = React.useState(null);
  const [buscando, setBuscando] = React.useState(false);
  return (
    <div className="c-pagina">
      {' '}
      <h2>Quem dirigia o veículo?</h2>{' '}
      <p className="c-muted">
        Informe a placa e a data/hora da multa (como está na notificação). O sistema consulta o histórico de vínculos motorista ×
        veículo.
      </p>{' '}
      <form
        className="c-form-linha"
        onSubmit={async (e) => {
          e.preventDefault();
          setBuscando(true);
          setR(await api.quemDirigia(placa, new Date(quando).toISOString()));
          setBuscando(false);
        }}
      >
        {' '}
        <label>
          Placa{' '}
          <input
            className="c-input"
            value={placa}
            onChange={(e) => setPlaca(e.target.value.toUpperCase())}
            placeholder="ABC1D23"
          />
        </label>{' '}
        <label>
          Data e hora da infração{' '}
          <input className="c-input" type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} />
        </label>{' '}
        <button className="c-btn c-btn-primario" disabled={!placa || !quando || buscando}>
          {buscando ? 'Buscando…' : 'Consultar'}
        </button>
      </form>
      {r &&
        (r.status !== 'ok' ? (
          <p className="c-erro">{r.mensagem}</p>
        ) : (
          <div className="c-resultado">
            {r.vinculo ? (
              <div className="c-cartao-mot">
                {' '}
                <span className="c-muted">Vinculado ao veículo nesse momento</span> <h3>{r.vinculo.motorista}</h3>{' '}
                <p>
                  {'CPF '}
                  {r.vinculo.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')}
                  {r.vinculo.telefone && ` · ${r.vinculo.telefone}`}
                </p>{' '}
                <p className="c-muted">
                  {'Vínculo de '}
                  {dataHora(r.vinculo.inicio)}
                  {' até '}
                  {r.vinculo.fim ? dataHora(r.vinculo.fim) : 'hoje'}
                </p>
              </div>
            ) : (
              <p className="c-erro">Nenhum motorista vinculado à placa nesse momento.</p>
            )}
            {r.abastecimentos_proximos.length > 0 && (
              <React.Fragment>
                {' '}
                <h4>Abastecimentos do veículo 48 h antes e depois (reforço)</h4>{' '}
                <table className="c-tabela">
                  {' '}
                  <thead>
                    {' '}
                    <tr>
                      {' '}
                      <th>Data/hora</th> <th>Motorista</th> <th>KM</th>
                    </tr>
                  </thead>{' '}
                  <tbody>
                    {r.abastecimentos_proximos.map((x, i) => (
                      <tr key={i}>
                        {' '}
                        <td>{dataHora(x.data_hora)}</td> <td>{x.motorista}</td> <td>{numero(x.km)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </React.Fragment>
            )}
          </div>
        ))}
    </div>
  );
}

export function Eventos({ api }) {
  const [l, setL] = React.useState(null);
  React.useEffect(() => {
    api.eventos().then(setL);
  }, [api]);
  const txt = (e) =>
    e.tipo === 'celular_ativado'
      ? `ativou o acesso em um celular${e.detalhe.desligou_anterior ? ' (o celular anterior foi desconectado)' : ''}`
      : e.tipo === 'troca_veiculo'
        ? `assumiu o veículo ${e.placa ? placaFmt(e.placa) : ''}${e.detalhe.motorista_anterior ? ' (estava com outro motorista)' : ''}`
        : e.tipo === 'vinculo_admin'
          ? `foi vinculado ao veículo ${e.placa ? placaFmt(e.placa) : ''} pelo conferente ${e.detalhe.por ?? ''}${e.detalhe.motorista_anterior_nome ? ` (antes com ${e.detalhe.motorista_anterior_nome})` : ''}`
          : e.tipo === 'desvinculo_admin'
            ? `foi desvinculado do veículo ${e.placa ? placaFmt(e.placa) : ''} pelo conferente ${e.detalhe.por ?? ''}`
            : e.tipo;
  return (
    <div className="c-pagina">
      {' '}
      <h2>Celulares ativados e trocas de veículo</h2>{' '}
      <p className="c-muted">
        Acompanhe aqui quem ativou um celular novo (para pegar uso no nome de outra pessoa) e as trocas de veículo.
      </p>
      {!l ? (
        <p className="c-muted">Carregando…</p>
      ) : (
        <ul className="c-eventos">
          {l.map((e) => (
            <li key={e.id}>
              {' '}
              <span className={`c-ev-ico ev-${e.tipo}`}>
                {e.tipo === 'celular_ativado' ? '\u{1F4F1}' : e.tipo.endsWith('_admin') ? '\u{1F517}' : '\u{1F501}'}
              </span>{' '}
              <div>
                {' '}
                <b>{e.motorista ?? '—'}</b> {txt(e)} <small>{dataHora(e.criado_em)}</small>
              </div>
            </li>
          ))}
          {l.length === 0 && <li className="c-muted">Nenhum evento ainda.</li>}
        </ul>
      )}
    </div>
  );
}
