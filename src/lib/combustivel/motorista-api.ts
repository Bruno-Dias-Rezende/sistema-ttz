// Chamadas do app do motorista para as rotas /api/m/* (o token fica num cookie httpOnly)
import type { MotoristaApi, NovoAbastecimento } from './tipos';

// sinal ruim pode deixar a requisição "pendurada": desiste depois de um tempo e trata como sem internet
function comPrazo(ms: number) {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

async function post<T>(acao: string, body?: unknown): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new Error('offline');
  const r = await fetch(`/api/m/${acao}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
    credentials: 'same-origin',
    cache: 'no-store',
    signal: comPrazo(15000),
  });
  if (r.status >= 500) throw new Error('servidor');
  return r.json();
}

export const motoristaApi: MotoristaApi = {
  sessao: () => post('sessao'),
  login: (cpf4, cpf6) => post('login', { cpf4, cpf6 }),
  logout: () => post('logout'),
  veiculos: () => post('veiculos'),
  assumir: (veiculoId) => post('assumir', { veiculoId }),
  postos: (lat, lng) => post('postos', { lat, lng }),
  municipios: () => post('municipios'),
  async registrar(a: NovoAbastecimento) {
    const fd = new FormData();
    const { foto, fotoPainel, fotoNf, ...dados } = a;
    fd.append('dados', JSON.stringify(dados));
    fd.append('foto', foto, 'bomba.jpg');
    if (fotoPainel) fd.append('fotoPainel', fotoPainel, 'painel.jpg'); // registros da versão anterior só têm a da bomba
    if (fotoNf) fd.append('fotoNf', fotoNf, 'nf.jpg');
    if (navigator.onLine === false) throw new Error('offline');
    const r = await fetch('/api/m/registrar', { method: 'POST', body: fd, credentials: 'same-origin', signal: comPrazo(45000) });
    if (r.status >= 500) throw new Error('servidor');
    return r.json();
  },
};
