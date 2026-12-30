// @ts-nocheck
'use client';
import * as React from 'react';
import { Cadastros } from '@/components/combustivel/Cadastros';
import { ConferirCtf } from '@/components/combustivel/ConferirCtf';
import { Fila } from '@/components/combustivel/Fila';
import { Gastos } from '@/components/combustivel/Gastos';
import { Planilha } from '@/components/combustivel/Lancamentos';
import { Lancar } from '@/components/combustivel/Lancar';
import { Medias } from '@/components/combustivel/Medias';
import { Eventos, Multas } from '@/components/combustivel/Multas';
import { Painel } from '@/components/combustivel/Painel';
import { PaginaPrecos } from '@/components/combustivel/Precos';
import { Vinculos } from '@/components/combustivel/Vinculos';
import { Marca, PERFIS } from '@/components/combustivel/comum';
import { MARCA } from '@/lib/marca';

const ABAS = [
  ['painel', 'Painel'],
  ['fila', 'Conferência'],
  ['planilha', 'Lançamentos'],
  ['gastos', 'Gastos'],
  ['medias', 'Médias'],
  ['precos', 'Preços'],
  ['ctf', 'Conferir CTF'],
  ['vinculos', 'Vínculos'],
  ['multas', 'Multas'],
  ['eventos', 'Celulares e trocas'],
  ['cadastros', 'Cadastros'],
];

const abasDe = (perfil) => (perfil === 'admin' ? ABAS : ABAS.filter(([k]) => k === 'fila'));

export function Conferencia({ api }) {
  const [usuario, setUsuario] = React.useState(undefined);
  const [aba, setAba] = React.useState(null);
  const [alvo, setAlvo] = React.useState(null);
  React.useEffect(() => {
    api
      .usuario()
      .then(setUsuario)
      .catch(() => setUsuario(null));
  }, [api]);
  if (usuario === undefined) return <div className="c-carregando">Carregando…</div>;
  if (!usuario) return <LoginConferente api={api} onOk={() => api.usuario().then(setUsuario)} />;
  const abas = abasDe(usuario.perfil),
    atual = aba === 'lancar' || abas.some(([k]) => k === aba) ? aba : abas[0][0];
  const irPara = (k, a) => {
    setAlvo(a ?? null);
    setAba(k);
    window.scrollTo({
      top: 0,
    });
  };
  return (
    <div className="c-app">
      {' '}
      <header className="c-topo">
        {' '}
        <div className="c-topo-esq">
          {' '}
          <Marca /> <span className="c-topo-sis">{MARCA.sistema}</span>
        </div>{' '}
        <nav className="c-abas">
          {abas.map(([k, t]) => (
            <button key={k} className={`c-aba ${atual === k ? 'c-aba-ativa' : ''}`} onClick={() => irPara(k)}>
              {t}
            </button>
          ))}
        </nav>{' '}
        <div className="c-topo-dir">
          {usuario.conferente && (
            <button
              key="lanc"
              className="c-btn c-btn-primario c-lancar"
              aria-pressed={atual === 'lancar'}
              onClick={() => irPara('lancar')}
            >
              + Lançar
            </button>
          )}{' '}
          <span className="c-usuario">{[usuario.nome, <small key="p">{PERFIS[usuario.perfil]}</small>]}</span>{' '}
          <button
            className="c-btn c-btn-fantasma"
            onClick={async () => {
              await api.sair();
              setUsuario(null);
              setAba(null);
            }}
          >
            Sair
          </button>
        </div>
      </header>
      {!usuario.conferente ? (
        <div className="c-vazio">
          {' '}
          <h2>Sem permissão de conferente</h2>{' '}
          <p>
            {'Peça ao administrador para incluir seu usuário na tabela '} <code>comb_conferentes</code>.
          </p>
        </div>
      ) : (
        <main className="c-main">
          {atual === 'lancar' && <Lancar api={api} usuario={usuario} irPara={irPara} />}
          {atual === 'painel' && <Painel api={api} irPara={irPara} />}
          {atual === 'fila' && <Fila api={api} />}
          {atual === 'planilha' && <Planilha api={api} />}
          {atual === 'gastos' && <Gastos api={api} />}
          {atual === 'ctf' && <ConferirCtf api={api} />}
          {atual === 'precos' && <PaginaPrecos api={api} />}
          {atual === 'medias' && <Medias api={api} />}
          {atual === 'vinculos' && <Vinculos api={api} />}
          {atual === 'multas' && <Multas api={api} />}
          {atual === 'eventos' && <Eventos api={api} />}
          {atual === 'cadastros' && <Cadastros api={api} alvo={alvo} key={JSON.stringify(alvo)} />}
        </main>
      )}
    </div>
  );
}

function LoginConferente({ api, onOk }) {
  const [u, setU] = React.useState('');
  const [s, setS] = React.useState('');
  const [erro, setErro] = React.useState(null);
  const [enviando, setEnviando] = React.useState(false);
  return (
    <div className="c-login-fundo">
      {' '}
      <form
        className="c-login"
        onSubmit={async (e) => {
          e.preventDefault();
          setEnviando(true);
          const r = await api.entrar(u, s);
          setEnviando(false);
          if (r.ok) onOk();
          else setErro(r.mensagem ?? 'Erro ao entrar');
        }}
      >
        {' '}
        <div className="c-login-marca">
          {' '}
          <Marca />
        </div>{' '}
        <h1>{MARCA.sistema}</h1>{' '}
        <p className="c-muted">Acesso do administrativo e do conferente. Motorista entra pelo celular.</p>{' '}
        <label>
          Usuário <input className="c-input" value={u} onChange={(e) => setU(e.target.value)} autoFocus autoComplete="username" />
        </label>{' '}
        <label>
          Senha{' '}
          <input
            className="c-input"
            type="password"
            value={s}
            onChange={(e) => setS(e.target.value)}
            autoComplete="current-password"
          />
        </label>
        {erro && <p className="c-erro">{erro}</p>}{' '}
        <button className="c-btn c-btn-primario" disabled={enviando || !u || !s}>
          {enviando ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
