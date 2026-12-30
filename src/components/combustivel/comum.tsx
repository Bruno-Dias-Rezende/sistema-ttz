// @ts-nocheck
'use client';
import * as React from 'react';
import { gerarXlsx, salvarArquivo } from '@/lib/combustivel/arquivos';
import { definirPartidas } from '@/lib/combustivel/consumo';
import { hojeLocal } from '@/lib/combustivel/financeiro';
import { numero } from '@/lib/combustivel/tipos';
import { MARCA } from '@/lib/marca';

export function Marca() {
  return MARCA.logo ? (
    <img src={MARCA.logo} alt={MARCA.empresa} className="m-logo" />
  ) : (
    <span className="marca-texto">
      {' '}
      <span className="marca-sigla">{MARCA.sigla}</span> <span className="marca-nome">{MARCA.empresa}</span>
    </span>
  );
}

export function Carregando({ texto }) {
  return (
    <div className="m-centro">
      {' '}
      <div className="m-spinner" /> <p>{texto}</p>
    </div>
  );
}

export const digN = (d) => Number(d || 0) / 100;

const paraDig = (n) => (n == null ? '' : String(Math.round(n * 100)));

export function Campo2({ id, valor, onChange, max = 7, un, prefixo, vazio, autoFocus, disabled, onFocus, compacto, rotulo }) {
  const ref = React.useRef(null);
  const d = valor || '';
  const cheio = d.padStart(3, '0');
  const int = numero(Number(cheio.slice(0, -2)));
  const c2 = cheio.slice(-2);
  const [vi, vc] = (vazio ?? '0,00').split(',');
  const fim = () => {
    const e = ref.current;
    if (e)
      requestAnimationFrame(() => {
        try {
          e.setSelectionRange(e.value.length, e.value.length);
        } catch {}
      });
  };
  return (
    <div className={`m2 ${compacto ? 'm2-c' : ''} ${disabled ? 'm2-off' : ''}`}>
      {prefixo && <span className="m2-un">{prefixo}</span>}{' '}
      <div className="m2-meio">
        {' '}
        <input
          ref={ref}
          id={id}
          aria-label={rotulo}
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          value={d ? `${int},${c2}` : ''}
          disabled={disabled}
          autoFocus={autoFocus}
          onFocus={() => {
            fim();
            onFocus?.();
          }}
          onSelect={fim}
          onChange={(e) => onChange(e.target.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, max))}
        />{' '}
        <div className={`m2-v ${d ? '' : 'm2-vazio'}`} aria-hidden="true">
          {' '}
          <span>{d ? int : vi}</span> <i>,</i> <span>{d ? c2 : vc}</span> <em />
        </div>
      </div>
      {un && <span className="m2-un">{un}</span>}
    </div>
  );
}

export function useLinhas(api) {
  const [partidas, setPartidas] = React.useState([]);
  const [linhas, setLinhas] = React.useState(null);
  const [erro, setErro] = React.useState(null);
  React.useEffect(() => {
    api
      .planilha()
      .then((l) => {
        definirPartidas(l.filter((x) => x.partida));
        setPartidas(l.filter((x) => x.partida));
        setLinhas(l.filter((x) => x.status !== 'recusado' && !x.partida));
      })
      .catch((e) => {
        setErro(e instanceof Error ? e.message : 'Erro ao carregar');
        setLinhas([]);
      });
  }, [api]);
  return {
    linhas,
    partidas,
    erro,
  };
}

const dec = (s) => {
  const n = Number(s.replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
};
// ---------- excel (.xlsx) sem biblioteca ----------

export function BotaoExcel({ nome, abas }) {
  const [erro, setErro] = React.useState(null);
  return (
    <React.Fragment>
      <button
        className="c-btn"
        onClick={async () => {
          setErro(null);
          try {
            await salvarArquivo(`${nome} ${hojeLocal()}.xlsx`, gerarXlsx(abas()));
          } catch (e) {
            if (e?.code !== 'declined')
              setErro('Não foi possível salvar o Excel aqui. Abra a página no navegador do computador.');
          }
        }}
      >
        Baixar Excel
      </button>
      {erro && <p className="c-erro">{erro}</p>}
    </React.Fragment>
  );
}

// ---------- painel do gestor, precos e perfis ----------

export // ---------- painel do gestor, precos e perfis ----------
const PERFIS = {
  admin: 'Administrativo',
  conferente: 'Conferente',
};

export const SISTEMA_OP = [
  ['ctf', 'CTF'],
  ['boleto', 'Boleto'],
];
