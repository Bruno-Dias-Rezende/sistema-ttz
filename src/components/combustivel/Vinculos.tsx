// @ts-nocheck
'use client';
import * as React from 'react';
import { dataHora, placaFmt } from '@/lib/combustivel/tipos';

const FIM_VINCULO = {
  outro_motorista: 'outro motorista assumiu pelo app',
  troca_propria: 'o motorista trocou de veículo pelo app',
  admin: 'alterado pelo conferente',
};

export function Vinculos({ api }) {
  const [dados, setDados] = React.useState(null);
  const [erro, setErro] = React.useState('');
  const [busca, setBusca] = React.useState('');
  const [editando, setEditando] = React.useState(null);
  const [historico2, setHistorico] = React.useState(null);
  const [aviso, setAviso] = React.useState('');
  const carregar2 = React.useCallback(() => {
    setErro('');
    api
      .vinculos()
      .then(setDados)
      .catch((e) => setErro(e.message));
  }, [api]);
  React.useEffect(carregar2, [carregar2]);
  const lista = React.useMemo(() => {
    if (!dados) return [];
    const b = busca.trim().toLowerCase().replace(/-/g, '');
    return dados.veiculos.filter(
      (v) =>
        !b ||
        v.placa.toLowerCase().includes(b) ||
        v.modelo.toLowerCase().includes(b) ||
        (v.motorista ?? '').toLowerCase().includes(b),
    );
  }, [dados, busca]);
  const semVeiculo = dados?.motoristas.filter((m) => !m.veiculo_id) ?? [];
  const abrirHistorico = async (id) => {
    if (historico2?.id === id) {
      setHistorico(null);
      return;
    }
    setHistorico({
      id,
      l: null,
    });
    try {
      setHistorico({
        id,
        l: await api.historicoVinculos(id),
      });
    } catch (e) {
      setErro(e.message);
      setHistorico(null);
    }
  };
  if (erro)
    return (
      <div className="c-pagina">
        {' '}
        <p className="c-erro">{erro}</p>{' '}
        <button className="c-btn" onClick={carregar2}>
          Tentar de novo
        </button>
      </div>
    );
  if (!dados)
    return (
      <div className="c-pagina">
        {' '}
        <p className="c-muted">Carregando…</p>
      </div>
    );
  return (
    <div className="c-pagina">
      {' '}
      <h2>Vínculos motorista × veículo</h2>{' '}
      <p className="c-muted">
        Quem está com cada veículo agora. O motorista também pode trocar pelo app. Ao vincular aqui, o app dele já abre com o
        veículo novo, e a mudança vai para o histórico (aba Multas) e para "Celulares e trocas".
      </p>
      {aviso && <p className="c-ok-msg">{aviso}</p>}{' '}
      <div className="c-form-linha">
        {' '}
        <label>
          Buscar{' '}
          <input
            className="c-input"
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Placa, modelo ou motorista"
          />
        </label>{' '}
        <span className="c-muted">
          {dados.veiculos.filter((v) => v.motorista_id).length}
          {' de '}
          {dados.veiculos.length}
          {' veículos com motorista · '}
          {semVeiculo.length}
          {' motorista(s) sem veículo'}
        </span>
      </div>{' '}
      <div className="c-tabela-wrap">
        {' '}
        <table className="c-tabela">
          {' '}
          <thead>
            {' '}
            <tr>
              {' '}
              <th>Placa</th> <th>Modelo</th> <th>Motorista</th> <th>Desde</th> <th>Definido por</th> <th />
            </tr>
          </thead>{' '}
          <tbody>
            {lista.map((v) => (
              <FragmentoVinculo
                key={v.veiculo_id}
                v={v}
                dados={dados}
                api={api}
                editando={editando === v.veiculo_id}
                setEditando={(b) => setEditando(b ? v.veiculo_id : null)}
                historico={historico2?.id === v.veiculo_id ? historico2.l : undefined}
                abrirHistorico={() => abrirHistorico(v.veiculo_id)}
                onSalvo={(msg) => {
                  setAviso(msg);
                  setEditando(null);
                  setHistorico(null);
                  carregar2();
                }}
              />
            ))}
            {lista.length === 0 && (
              <tr>
                {' '}
                <td colSpan={6} className="c-muted">
                  Nenhum veículo encontrado.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {semVeiculo.length > 0 && (
        <React.Fragment>
          {' '}
          <h4>Motoristas ativos sem veículo</h4> <p className="c-muted">{semVeiculo.map((m) => m.nome).join(' · ')}</p>
        </React.Fragment>
      )}
    </div>
  );
}

function FragmentoVinculo({ v, dados, api, editando, setEditando, historico: historico2, abrirHistorico, onSalvo }) {
  const [escolha, setEscolha] = React.useState(v.motorista_id ?? '');
  const [salvando, setSalvando] = React.useState(false);
  const [erro, setErro] = React.useState('');
  React.useEffect(() => {
    if (editando) {
      setEscolha(v.motorista_id ?? '');
      setErro('');
    }
  }, [editando, v.motorista_id]);
  const placaDe = (id) => placaFmt(dados.veiculos.find((x) => x.veiculo_id === id)?.placa ?? '');
  const novo = dados.motoristas.find((m) => m.id === escolha);
  const efeitos = [];
  if (escolha !== (v.motorista_id ?? '')) {
    if (v.motorista && v.motorista_id !== escolha)
      efeitos.push(`${v.motorista} deixa o ${placaFmt(v.placa)} e fica sem veículo.`);
    if (novo?.veiculo_id && novo.veiculo_id !== v.veiculo_id)
      efeitos.push(`${novo.nome} deixa o ${placaDe(novo.veiculo_id)}, que fica sem motorista.`);
    if (novo) efeitos.push(`${novo.nome} passa a ver o ${placaFmt(v.placa)} no app.`);
  }
  const salvar = async () => {
    setSalvando(true);
    setErro('');
    const r = await api.vincular(v.veiculo_id, escolha || null);
    setSalvando(false);
    if (!r.ok) {
      setErro(r.mensagem ?? 'Não foi possível salvar.');
      return;
    }
    onSalvo(novo ? `${placaFmt(v.placa)} vinculado a ${novo.nome}.` : `${placaFmt(v.placa)} ficou sem motorista.`);
  };
  return (
    <React.Fragment>
      {' '}
      <tr>
        {' '}
        <td>
          {' '}
          <b>{placaFmt(v.placa)}</b>
        </td>{' '}
        <td>{v.modelo}</td> <td>{v.motorista ?? <span className="c-muted">Sem motorista</span>}</td> <td>{dataHora(v.desde)}</td>{' '}
        <td>
          {!v.motorista_id
            ? '—'
            : v.origem === 'admin'
              ? `Conferente${v.definido_por ? ` ${v.definido_por}` : ''}`
              : 'Motorista (app)'}
        </td>{' '}
        <td
          style={{
            whiteSpace: 'nowrap',
          }}
        >
          {' '}
          <button className="c-btn" onClick={() => setEditando(!editando)}>
            {editando ? 'Fechar' : v.motorista_id ? 'Trocar' : 'Vincular'}
          </button>{' '}
          <button className="c-btn c-btn-fantasma" onClick={abrirHistorico}>
            Histórico
          </button>
        </td>
      </tr>
      {editando && (
        <tr>
          {' '}
          <td colSpan={6}>
            {' '}
            <div className="c-form-linha">
              {' '}
              <label>
                {'Motorista do '}
                {placaFmt(v.placa)}{' '}
                <select className="c-input" value={escolha} onChange={(e) => setEscolha(e.target.value)}>
                  {' '}
                  <option value="">— Sem motorista —</option>
                  {dados.motoristas.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                      {m.veiculo_id && m.veiculo_id !== v.veiculo_id ? ` (hoje no ${placaDe(m.veiculo_id)})` : ''}
                    </option>
                  ))}
                </select>
              </label>{' '}
              <button className="c-btn c-btn-primario" disabled={salvando || escolha === (v.motorista_id ?? '')} onClick={salvar}>
                {salvando ? 'Salvando…' : 'Confirmar'}
              </button>{' '}
              <button className="c-btn c-btn-fantasma" onClick={() => setEditando(false)}>
                Cancelar
              </button>
            </div>
            {efeitos.length > 0 && (
              <ul className="c-muted">
                {efeitos.map((t) => (
                  <li key={t}>{t}</li>
                ))}
              </ul>
            )}
            {erro && <p className="c-erro">{erro}</p>}
          </td>
        </tr>
      )}
      {historico2 !== undefined && (
        <tr>
          {' '}
          <td colSpan={6}>
            {historico2 === null ? (
              <p className="c-muted">Carregando…</p>
            ) : historico2.length === 0 ? (
              <p className="c-muted">Sem histórico.</p>
            ) : (
              <table className="c-tabela">
                {' '}
                <thead>
                  {' '}
                  <tr>
                    {' '}
                    <th>Motorista</th> <th>Início</th> <th>Fim</th> <th>Como começou</th> <th>Como terminou</th>
                  </tr>
                </thead>{' '}
                <tbody>
                  {historico2.map((h, i) => (
                    <tr key={i}>
                      {' '}
                      <td>{h.motorista}</td> <td>{dataHora(h.inicio)}</td> <td>{h.fim ? dataHora(h.fim) : 'atual'}</td>{' '}
                      <td>
                        {h.origem === 'admin' ? `Conferente${h.definido_por ? ` ${h.definido_por}` : ''}` : 'Motorista (app)'}
                      </td>{' '}
                      <td>
                        {h.fim
                          ? `${FIM_VINCULO[h.encerrado_por ?? ''] ?? '—'}${h.encerrado_por_usuario ? ` (${h.encerrado_por_usuario})` : ''}`
                          : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </td>
        </tr>
      )}
    </React.Fragment>
  );
}
