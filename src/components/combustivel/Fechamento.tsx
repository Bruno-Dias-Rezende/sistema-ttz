'use client';
// Confirmação do fechamento: a última conferência antes de gerar o PDF para o financeiro.
import * as React from 'react';
import { dataBr } from '@/lib/combustivel/consumo';
import { NOME_SISTEMA, numero, reais } from '@/lib/combustivel/tipos';
import type { SituacaoEnvio } from '@/lib/combustivel/tipos';

const semana = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long' });
const plural = (n: number, um: string, varios: string) => `${numero(n)} ${n === 1 ? um : varios}`;

export interface DadosFechamento {
  sistema: 'ctf' | 'boleto';
  q: { ini: string; fim: string; venc: string };
  complemento: boolean;
  total: number;
  qtd: number;
  centros: [string, number][];
  pendentes: number;
  semSistema: number;
  situacao: SituacaoEnvio;
}

export function Fechamento({ d, gerando, erro, onVoltar, onConfirmar }: {
  d: DadosFechamento; gerando: boolean; erro: string | null; onVoltar: () => void; onConfirmar: (motivo: string | null) => void;
}) {
  const ref = React.useRef<HTMLDialogElement>(null);
  const [conferi, setConferi] = React.useState(false);
  const [motivo, setMotivo] = React.useState('');
  React.useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  const atrasado = d.situacao.situacao === 'atrasado';
  const falta = atrasado && motivo.trim().length < 5 ? 'Escreva o motivo do atraso.' : !conferi ? 'Marque a caixa depois de conferir.' : null;
  return (
    <dialog ref={ref} className="fech" aria-labelledby="fech-t" onCancel={(e) => { e.preventDefault(); if (!gerando) onVoltar(); }}>
      <h2 id="fech-t">{d.complemento ? 'Confirmar complemento do fechamento' : 'Confirmar fechamento'}</h2>
      <p className="fech-p">
        Você quer realizar o {d.complemento ? 'complemento do ' : ''}fechamento dos abastecimentos em <b>{NOME_SISTEMA[d.sistema]}</b> feitos
        de <b>{dataBr(d.q.ini)}</b> a <b>{dataBr(d.q.fim)}</b>, com pagamento em <b>{dataBr(d.q.venc)}</b> ({semana(d.q.venc)})?
      </p>
      <dl className="fech-dados">
        <div><dt>Abastecidos de</dt><dd>{dataBr(d.q.ini)} a {dataBr(d.q.fim)}</dd></div>
        <div className="fech-pag"><dt>Pagamento em</dt><dd>{dataBr(d.q.venc)}</dd></div>
        <div><dt>{d.complemento ? 'Valor do complemento' : 'Valor total'}</dt><dd>{reais(d.total)}</dd></div>
        <div><dt>Lançamentos</dt><dd>{numero(d.qtd)}</dd></div>
        {d.centros.map(([c, v]) => <div key={c} className="fech-cc"><dt>{c}</dt><dd>{reais(v)}</dd></div>)}
      </dl>
      {(d.pendentes > 0 || d.semSistema > 0) && (
        <div className="fech-alerta">
          {d.pendentes > 0 && <p><b>Atenção:</b> {plural(d.pendentes, 'lançamento deste período aguarda conferência e não entra', 'lançamentos deste período aguardam conferência e não entram')} neste PDF. O ideal é conferir antes de fechar.</p>}
          {d.semSistema > 0 && <p><b>Atenção:</b> {plural(d.semSistema, 'abastecimento foi feito em posto fora do cadastro e ainda não tem', 'abastecimentos foram feitos em posto fora do cadastro e ainda não têm')} CTF ou Boleto definido.</p>}
        </div>
      )}
      {atrasado && (
        <div className="fech-alerta fech-atraso">
          <p><b>Fechamento atrasado:</b> este pagamento venceu há {plural(-d.situacao.dias, 'dia', 'dias')}. Para continuar, escreva o motivo. Ele fica gravado com o seu nome.</p>
          <label htmlFor="fech-m">Motivo do atraso</label>
          <textarea id="fech-m" className="c-input" rows={2} maxLength={300} value={motivo} disabled={gerando} onChange={(e) => setMotivo(e.target.value)} />
        </div>
      )}
      <label className="fech-ok">
        <input type="checkbox" checked={conferi} disabled={gerando} onChange={(e) => setConferi(e.target.checked)} />
        <span>Conferi o período, a data de pagamento e o valor.</span>
      </label>
      <p className="c-muted fech-nota">Ao confirmar, o PDF é baixado neste computador e o fechamento fica marcado como enviado. Falta você mandar o arquivo ao financeiro.</p>
      {erro && <p role="alert" className="c-erro">{erro}</p>}
      <div className="fech-botoes">
        <button className="c-btn" disabled={gerando} onClick={onVoltar}>Voltar</button>
        <button className="c-btn c-btn-primario" disabled={gerando || !!falta} aria-describedby={falta ? 'fech-f' : undefined} onClick={() => onConfirmar(atrasado ? motivo.trim() : null)}>
          {gerando ? 'Gerando…' : `Sim, fechar ${reais(d.total)}`}
        </button>
      </div>
      {falta && <small id="fech-f" className="c-muted fech-falta">{falta}</small>}
    </dialog>
  );
}
