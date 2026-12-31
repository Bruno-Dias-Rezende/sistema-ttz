'use client';
// Erros do Supabase viram mensagens claras na tela (em vez de "Erro ao carregar").
const erroClaro = (e: { message?: string; code?: string } | null) => {
  const m = e?.message ?? 'Erro desconhecido';
  if (/permission denied/i.test(m)) return new Error('Sem permissão no banco. Rode o bloco 6 (permissões) no SQL Editor do Supabase.');
  if (/Failed to fetch|NetworkError/i.test(m)) return new Error('Sem conexão com o servidor. Verifique a internet.');
  if (/JWT|token/i.test(m)) return new Error('Sua sessão expirou. Clique em Sair e entre de novo.');
  if (/avulso|avisar_cnh/i.test(m)) return new Error('Falta uma atualização no banco. Rode o bloco 15 no SQL Editor do Supabase.');
  if (/comb_envio_situacao|comb_hoje|comb_envios\.motivo|p_motivo|comb_fechamentos/i.test(m)) return new Error('Falta o fechamento novo no banco. Rode o bloco 14 no SQL Editor do Supabase.');
  if (/comb_v_planilha|comb_centros_custo|comb_municipios|comb_envios|perfil|schema cache|does not exist/i.test(m)) return new Error('O banco ainda não tem a versão 4. Rode o bloco 10 no SQL Editor do Supabase.');
  return new Error(m);
};
// Conferência: usa o login do Supabase Auth + RLS (só quem está em comb_conferentes enxerga os dados).
import { supabaseBrowser } from '@/lib/supabase/browser';
import { linhaPlanilha } from './linha';
import type { Abastecimento, ConferenciaApi, Evento, Fechamento, HistVinculo, LinhaPlanilha, MotoristaVinculo, Municipio, PostoProximo, QuemDirigia, Resp, SituacaoEnvio, TabelaCadastro, VinculoLinha } from './tipos';
import { DOMINIO_INTERNO } from './usuario';

// a API do Supabase devolve no máximo 1.000 linhas por vez: busca todas as páginas
async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw erroClaro(error);
    const l = (data ?? []) as T[];
    out.push(...l);
    if (l.length < 1000) return out;
  }
}

// Painel e Preços pedem a planilha ao mesmo tempo: uma busca só
let ultima: { em: number; p: Promise<LinhaPlanilha[]> } | null = null;
function planilha() {
  if (ultima && Date.now() - ultima.em < 3000) return ultima.p;
  const p = todas<Record<string, unknown>>((de, ate) => supabaseBrowser().from('comb_v_planilha').select('*').order('id').range(de, ate)).then((l) => l.map(linhaPlanilha));
  ultima = { em: Date.now(), p };
  p.catch(() => (ultima = null));
  return p;
}
const mudou = () => { ultima = null; };

async function servidor(acao: string, corpo: BodyInit, json = false): Promise<{ status: string; mensagem?: string; [k: string]: unknown }> {
  const { data } = await supabaseBrowser().auth.getSession();
  const r = await fetch(`/api/c/${acao}`, {
    method: 'POST', body: corpo,
    headers: { authorization: `Bearer ${data.session?.access_token ?? ''}`, ...(json ? { 'content-type': 'application/json' } : {}) },
  });
  return r.json().catch(() => ({ status: 'erro', mensagem: r.status === 413 ? 'As fotos ficaram grandes demais.' : 'O servidor não respondeu. Tente de novo.' }));
}

async function envios() {
  const { data, error } = await supabaseBrowser().from('comb_envios').select('*');
  if (error) throw erroClaro(error);
  return Object.fromEntries((data ?? []).map((e) => [`${e.sistema}|${e.venc}`, { em: e.em as string, ids: e.ids as string[], por: (e.por ?? null) as string | null, motivo: (e.motivo ?? null) as string | null }]));
}

export const conferenciaApi: ConferenciaApi = {
  async usuario() {
    const sb = supabaseBrowser();
    const { data } = await sb.auth.getUser();
    if (!data.user) return null;
    const { data: c, error } = await sb.from('comb_conferentes').select('nome, perfil, ativo').eq('user_id', data.user.id).maybeSingle();
    if (error) throw erroClaro(error);
    return { email: data.user.email ?? '', nome: c?.nome ?? '', perfil: c?.perfil ?? 'conferente', conferente: !!c?.ativo };
  },

  async entrar(usuario, senha) {
    const email = usuario.includes('@') ? usuario.trim() : `${usuario.trim().toLowerCase()}@${DOMINIO_INTERNO}`;
    const { error } = await supabaseBrowser().auth.signInWithPassword({ email, password: senha });
    return error ? { ok: false, mensagem: 'Usuário ou senha incorretos.' } : { ok: true };
  },

  async sair() {
    await supabaseBrowser().auth.signOut();
  },

  async fila(filtro) {
    let q = supabaseBrowser().from('comb_v_abastecimentos').select('*').order('data_hora', { ascending: false }).limit(300);
    if (filtro === 'pendente') q = q.eq('status', 'pendente');
    const { data, error } = await q;
    if (error) throw erroClaro(error);
    return (data ?? []).map((a) => ({ ...a, conferido_por: a.conferido_nome })) as unknown as Abastecimento[];
  },

  async fotoUrl(path) {
    const { data } = await supabaseBrowser().storage.from('combustivel-fotos').createSignedUrl(path, 60 * 30);
    return data?.signedUrl ?? null;
  },

  async kmAnteriorAprovado(veiculoId, antesDe) {
    const { data } = await supabaseBrowser()
      .from('comb_v_planilha').select('km')
      .eq('veiculo_id', veiculoId).eq('status', 'aprovado').eq('fora_consumo', false).not('item', 'in', '(arla,outros)').not('km', 'is', null)
      .lt('quando', antesDe).order('quando', { ascending: false }).limit(1);
    return data?.[0]?.km ?? null;
  },

  async conferir(id, acao, dados, obs) {
    const { data, error } = await supabaseBrowser().rpc('comb_conferir4', { p_id: id, p_acao: acao, p_dados: dados, p_obs: obs });
    mudou();
    if (error) return { status: 'erro', mensagem: erroClaro(error).message };
    return data;
  },

  planilha,

  // preço do posto = valor do litro do último abastecimento aprovado; os anteriores ficam no histórico
  async precosRegistrados() {
    const [linhas, postos] = await Promise.all([
      planilha(),
      todas<{ id: string; nome: string; cidade: string | null }>((de, ate) => supabaseBrowser().from('comb_postos').select('id, nome, cidade').order('id').range(de, ate)),
    ]);
    const posto = new Map(postos.map((p) => [p.id, p]));
    const boas = linhas.filter((l) => !l.partida && l.status === 'aprovado' && l.item !== 'outros' && l.litros > 1.5 && l.valor_total > 0 && l.posto_id && posto.has(l.posto_id));
    const mediana: Record<string, number> = {};
    for (const it of new Set(boas.map((l) => l.item))) {
      const v = boas.filter((l) => l.item === it).map((l) => l.valor_total / l.litros).sort((a, b) => a - b);
      mediana[it] = v[v.length >> 1];
    }
    return boas
      .filter((l) => Math.abs(l.valor_total / l.litros / mediana[l.item] - 1) <= 0.5) // valor absurdo (erro de digitação) não vira preço
      .map((l) => {
        const p = posto.get(l.posto_id!)!;
        return { id: l.id, posto_id: p.id, posto: p.nome, cidade: p.cidade ?? '', item: l.item, preco: +(l.valor_total / l.litros).toFixed(3), data: l.data, hora: l.hora, placa: l.placa, origem: l.id[0] === 'h' ? 'Planilha' : 'App do motorista' };
      })
      .sort((a, b) => (a.data + a.hora).localeCompare(b.data + b.hora));
  },

  envios,
  async situacaoEnvio(venc) {
    const { data, error } = await supabaseBrowser().rpc('comb_envio_situacao', { p_venc: venc });
    if (error) throw erroClaro(error);
    return data as SituacaoEnvio;
  },
  async marcarEnviado(sistema, venc, ids, motivo) {
    const { error } = await supabaseBrowser().rpc('comb_marcar_envio', { p_sistema: sistema, p_venc: venc, p_ids: ids, p_motivo: motivo });
    if (error) throw erroClaro(error);
    return envios();
  },
  async desfazerEnvio(sistema, venc, motivo) {
    const { error } = await supabaseBrowser().rpc('comb_desfazer_envio', { p_sistema: sistema, p_venc: venc, p_motivo: motivo });
    if (error) throw erroClaro(error);
    return envios();
  },
  historico: () => todas<Fechamento>((de, ate) => supabaseBrowser().from('comb_fechamentos').select('id, em, por, acao, sistema, venc, ini, fim, qtd, valor, ids, centros, motivo').order('id').range(de, ate)),
  async linhasFechamento(ids) {
    const { data, error } = await supabaseBrowser().from('comb_fechamentos').select('linhas').in('id', ids).order('id');
    if (error) throw erroClaro(error);
    return (data ?? []).flatMap((x) => x.linhas as Record<string, unknown>[]);
  },

  async dadosLancar() {
    const sb = supabaseBrowser();
    const [m, v, vi] = await Promise.all([
      sb.from('comb_motoristas').select('id, nome').eq('ativo', true).order('nome'),
      sb.from('comb_veiculos').select('*').eq('ativo', true).order('placa'),
      sb.from('comb_vinculos').select('veiculo_id, motorista_id'),
    ]);
    const erro = m.error ?? v.error ?? vi.error;
    if (erro) throw erroClaro(erro);
    const de = new Map((vi.data ?? []).map((x) => [x.motorista_id as string, x.veiculo_id as string]));
    return { motoristas: (m.data ?? []).map((x) => ({ id: x.id, nome: x.nome, veiculo_id: de.get(x.id) ?? null })), veiculos: v.data ?? [] };
  },
  async postos() {
    const [l, linhas] = await Promise.all([
      supabaseBrowser().from('comb_postos').select('id, nome, cidade, lat, lng, raio_m').eq('ativo', true).order('nome').limit(1000),
      planilha(),
    ]);
    if (l.error) throw erroClaro(l.error);
    const uso = new Map<string, number>();
    for (const x of linhas) if (x.posto_id) uso.set(x.posto_id, (uso.get(x.posto_id) ?? 0) + 1);
    const postos = (l.data ?? []).map((p) => ({ ...p, sem_local: p.lat == null, distancia_m: null, dentro_raio: false, preco: null, uso: uso.get(p.id) ?? 0 }));
    return { status: 'ok', postos: postos.sort((a, b) => b.uso - a.uso || a.nome.localeCompare(b.nome)) } as Resp<{ postos: PostoProximo[] }>;
  },
  async municipios() {
    const { data, error } = await supabaseBrowser().from('comb_municipios').select('id, nome, uf, uso').eq('ativo', true).order('nome').limit(1000);
    if (error) throw erroClaro(error);
    return { status: 'ok', municipios: (data ?? []) as Municipio[] };
  },
  async lancar(motoristaId, a) {
    const { foto, fotoPainel, fotoNf, ...dados } = a;
    const fd = new FormData();
    fd.append('dados', JSON.stringify({ ...dados, motoristaId }));
    fd.append('foto', foto, 'bomba.jpg');
    fd.append('fotoPainel', fotoPainel, 'painel.jpg');
    fd.append('fotoNf', fotoNf, 'nf.jpg');
    const r = await servidor('lancar', fd);
    mudou();
    return r as Resp<{ id: number; alertas: string[] }>;
  },

  async contar() {
    const sb = supabaseBrowser();
    const conta = async (tabela: string, perfil?: string) => {
      const q = () => { const x = sb.from(tabela).select('*', { count: 'exact', head: true }); return perfil ? x.eq('perfil', perfil) : x; };
      const [t, i] = await Promise.all([q(), q().eq('ativo', false)]);
      return { total: t.count ?? 0, inativos: i.count ?? 0 };
    };
    const nomes = ['comb_motoristas', 'comb_veiculos', 'comb_postos', 'comb_centros_custo', 'comb_municipios'];
    const [admin, conferente, precos, ...resto] = await Promise.all([conta('comb_conferentes', 'admin'), conta('comb_conferentes', 'conferente'), conferenciaApi.precosRegistrados(), ...nomes.map((n) => conta(n))]);
    return { admin, conferente, comb_precos: { total: new Set(precos.map((p) => `${p.posto_id}${p.item}`)).size, inativos: 0 }, ...Object.fromEntries(nomes.map((n, i) => [n, resto[i]])) };
  },

  async quemDirigia(placa, quando) {
    const { data, error } = await supabaseBrowser().rpc('comb_quem_dirigia', { p_placa: placa, p_quando: quando });
    if (error) return { status: 'erro', mensagem: error.message } as QuemDirigia;
    return data as QuemDirigia;
  },

  async eventos() {
    const { data } = await supabaseBrowser()
      .from('comb_eventos')
      .select('id, tipo, criado_em, detalhe, motorista:comb_motoristas(nome), veiculo:comb_veiculos(placa)')
      .order('criado_em', { ascending: false })
      .limit(50);
    return (data ?? []).map((e: Record<string, unknown>) => ({
      id: e.id as number,
      tipo: e.tipo as string,
      criado_em: e.criado_em as string,
      detalhe: (e.detalhe ?? {}) as Record<string, unknown>,
      motorista: (e.motorista as { nome?: string } | null)?.nome ?? null,
      placa: (e.veiculo as { placa?: string } | null)?.placa ?? null,
    })) as Evento[];
  },

  async vinculos() {
    const sb = supabaseBrowser();
    const [vei, mot, vin, hist] = await Promise.all([
      sb.from('comb_veiculos').select('id, placa, modelo').eq('ativo', true).order('placa'),
      sb.from('comb_motoristas').select('id, nome').eq('ativo', true).order('nome'),
      sb.from('comb_vinculos').select('veiculo_id, motorista_id, desde'),
      sb.from('comb_vinculos_historico').select('*').is('fim', null),
    ]);
    const erro = vei.error ?? mot.error ?? vin.error ?? hist.error;
    if (erro) throw erroClaro(erro);
    const nomes = new Map((mot.data ?? []).map((m) => [m.id as string, m.nome as string]));
    const vinc = new Map((vin.data ?? []).map((v) => [v.veiculo_id as string, v]));
    const aberto = new Map((hist.data ?? []).map((h) => [h.veiculo_id as string, h as Record<string, unknown>]));
    const veiculos: VinculoLinha[] = (vei.data ?? []).map((v) => {
      const vi = vinc.get(v.id);
      const h = aberto.get(v.id);
      return {
        veiculo_id: v.id, placa: v.placa, modelo: v.modelo,
        motorista_id: vi?.motorista_id ?? null,
        motorista: vi ? nomes.get(vi.motorista_id) ?? '(motorista inativo)' : null,
        desde: vi?.desde ?? null,
        origem: vi ? ((h?.origem as 'app' | 'admin') ?? 'app') : null,
        definido_por: (h?.definido_por as string) ?? null,
      };
    });
    const doMot = new Map((vin.data ?? []).map((v) => [v.motorista_id as string, v.veiculo_id as string]));
    const motoristas: MotoristaVinculo[] = (mot.data ?? []).map((m) => ({ id: m.id, nome: m.nome, veiculo_id: doMot.get(m.id) ?? null }));
    return { veiculos, motoristas };
  },

  async vincular(veiculoId, motoristaId) {
    const { data, error } = await supabaseBrowser().rpc('comb_vincular_admin', { p_veiculo: veiculoId, p_motorista: motoristaId });
    if (error) {
      const m = erroClaro(error).message;
      return { ok: false, mensagem: /comb_vincular_admin|function/i.test(m) ? 'Função ainda não instalada no banco. Rode os blocos que faltam no SQL Editor do Supabase.' : m };
    }
    const r = data as { status: string; mensagem?: string };
    return r.status === 'ok' ? { ok: true } : { ok: false, mensagem: r.mensagem };
  },

  async historicoVinculos(veiculoId) {
    const { data, error } = await supabaseBrowser()
      .from('comb_vinculos_historico')
      .select('*, motorista:comb_motoristas(nome)')
      .eq('veiculo_id', veiculoId)
      .order('inicio', { ascending: false })
      .limit(20);
    if (error) throw erroClaro(error);
    return (data ?? []).map((h: Record<string, unknown>) => ({
      motorista: (h.motorista as { nome?: string } | null)?.nome ?? '—',
      inicio: h.inicio as string, fim: (h.fim as string) ?? null, origem: (h.origem as string) ?? 'app',
      definido_por: (h.definido_por as string) ?? null, encerrado_por: (h.encerrado_por as string) ?? null,
      encerrado_por_usuario: (h.encerrado_por_usuario as string) ?? null,
    })) as HistVinculo[];
  },

  async listar(tabela: TabelaCadastro) {
    const sb = supabaseBrowser();
    if (tabela === 'comb_usuarios') {
      const { data, error } = await sb.from('comb_conferentes').select('user_id, nome, usuario, perfil, ativo').order('nome');
      if (error) throw erroClaro(error);
      return (data ?? []).map(({ user_id, ...u }) => ({ id: user_id, ...u }));
    }
    const ordem = tabela === 'comb_veiculos' ? 'placa' : 'nome';
    return todas<Record<string, unknown>>((de, ate) => sb.from(tabela).select('*').order(ordem).order('id').range(de, ate));
  },

  async salvar(tabela, linha) {
    if (tabela === 'comb_usuarios') {
      const r = await servidor('usuario', JSON.stringify(linha), true);
      return r.status === 'ok' ? { ok: true } : { ok: false, mensagem: r.mensagem };
    }
    // só os campos do formulário: os demais (localização, histórico, KM base) são do sistema
    const CAMPOS: Record<string, string[]> = {
      comb_motoristas: ['nome', 'cpf', 'telefone', 'cnh_validade', 'ativo'],
      comb_veiculos: ['placa', 'modelo', 'combustivel', 'porte', 'usa_arla', 'km_atual', 'centro_custo', 'faturamento', 'lancamento_financeiro', 'tanque_litros', 'ativo'],
      comb_postos: ['nome', 'sistema_abastecimento', 'cnpj', 'cidade', 'raio_m', 'lat', 'lng', 'ativo'],
      comb_centros_custo: ['nome', 'codigo', 'ativo'],
      comb_municipios: ['nome', 'uf', 'ativo'],
    };
    const id = linha.id as string | undefined;
    const dados = Object.fromEntries(CAMPOS[tabela].filter((k) => linha[k] !== undefined).map((k) => [k, linha[k]]));
    if (tabela === 'comb_veiculos') dados.km_atual ??= 0;
    if (tabela === 'comb_postos') dados.raio_m ??= 300;
    const sb = supabaseBrowser();
    const r = id ? await sb.from(tabela).update(dados).eq('id', id).select('id') : await sb.from(tabela).insert(dados).select('id');
    mudou();
    if (!r.error && !r.data?.length) return { ok: false, mensagem: 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.' };
    if (r.error) {
      const m = r.error.message;
      if (/row-level security/i.test(m)) return { ok: false, mensagem: 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.' };
      const repetido: Record<string, string> = { comb_motoristas: 'Este CPF já está cadastrado.', comb_veiculos: 'Esta placa já está cadastrada.', comb_centros_custo: 'Este centro de custo já existe.', comb_municipios: 'Este município já está cadastrado.' };
      return { ok: false, mensagem: /duplicate/i.test(m) ? repetido[tabela] ?? 'Já existe um cadastro igual.' : /placa_check/.test(m) ? 'A placa precisa ter 7 letras ou números.' : /check/i.test(m) ? 'Algum campo está fora do formato.' : m };
    }
    return { ok: true };
  },
};
