// Rotas do escritório que precisam do servidor: lançar em nome do motorista (com fotos) e cadastrar usuários.
// Quem chama manda o token do login do Supabase; aqui conferimos quem é e o que pode fazer.
import { NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { comFotos, json, limparDados, rpc, fotosDe, uuidValido } from '@/lib/combustivel/servidor';
import { DOMINIO_INTERNO } from '@/lib/combustivel/usuario';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function quem(req: NextRequest) {
  const token = req.headers.get('authorization')?.replace(/^Bearer /i, '');
  if (!token) return null;
  const db = supabaseAdmin();
  const { data } = await db.auth.getUser(token);
  if (!data.user) return null;
  const { data: c } = await db.from('comb_conferentes').select('user_id, nome, perfil, ativo').eq('user_id', data.user.id).maybeSingle();
  return c?.ativo ? (c as { user_id: string; nome: string; perfil: 'admin' | 'conferente' }) : null;
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ acao: string }> }) {
  const { acao } = await ctx.params;
  try {
    const eu = await quem(req);
    if (!eu) return json({ status: 'erro', mensagem: 'Sua sessão expirou. Saia e entre de novo.' }, 401);

    if (acao === 'lancar') {
      const fd = await req.formData();
      const d = JSON.parse(String(fd.get('dados') ?? '{}'));
      const motorista = uuidValido(d.motoristaId);
      const dados = limparDados(d);
      const fotos = fotosDe(fd, dados.avulso);
      if (!motorista) return json({ status: 'erro', mensagem: 'Escolha o motorista.' });
      if (!fotos) return json({ status: 'erro', mensagem: dados.avulso ? 'A foto da bomba é obrigatória.' : 'As três fotos são obrigatórias.' });
      if (!dados.veiculoId) return json({ status: 'erro', mensagem: 'Escolha a placa.' });
      return json(await comFotos(`escritorio/${eu.user_id}`, fotos, (p_fotos) => rpc('comb_lancar', { p_usuario: eu.user_id, p_motorista: motorista, p_dados: dados, p_fotos })));
    }

    if (acao === 'usuario') {
      if (eu.perfil !== 'admin') return json({ status: 'erro', mensagem: 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.' }, 403);
      const u = await req.json();
      const nome = String(u.nome ?? '').trim(), usuario = String(u.usuario ?? '').trim().toLowerCase(), senha = String(u.senha ?? '');
      const perfil = u.perfil === 'admin' ? 'admin' : 'conferente', ativo = u.ativo !== false;
      const id = uuidValido(u.id);
      const db = supabaseAdmin();
      if (nome.length < 2) return json({ status: 'erro', mensagem: 'Preencha o nome.' });
      if (!id && !/^[a-z0-9._-]{3,40}$/.test(usuario)) return json({ status: 'erro', mensagem: 'O usuário precisa de 3 ou mais letras ou números, sem espaço nem acento.' });
      if ((!id || senha) && senha.length < 8) return json({ status: 'erro', mensagem: 'A senha precisa de 8 ou mais caracteres.' });

      if (id) {
        // o usuário de login não muda; o banco não deixa ficar sem Administrativo ativo
        const { error } = await db.from('comb_conferentes').update({ nome, perfil, ativo }).eq('user_id', id);
        if (error) return json({ status: 'erro', mensagem: error.message });
        if (senha) {
          const r = await db.auth.admin.updateUserById(id, { password: senha });
          if (r.error) return json({ status: 'erro', mensagem: 'Os dados foram salvos, mas a senha não mudou: ' + r.error.message });
        }
        return json({ status: 'ok' });
      }
      const r = await db.auth.admin.createUser({ email: `${usuario}@${DOMINIO_INTERNO}`, password: senha, email_confirm: true });
      if (r.error || !r.data.user) return json({ status: 'erro', mensagem: /already|exist/i.test(r.error?.message ?? '') ? 'Este usuário já existe.' : r.error?.message ?? 'Não foi possível criar.' });
      const { error } = await db.from('comb_conferentes').insert({ user_id: r.data.user.id, nome, usuario, perfil, ativo });
      if (error) {
        await db.auth.admin.deleteUser(r.data.user.id);
        return json({ status: 'erro', mensagem: error.message });
      }
      return json({ status: 'ok' });
    }
    return json({ status: 'erro', mensagem: 'Ação desconhecida.' }, 404);
  } catch (e) {
    return json({ status: 'erro', mensagem: e instanceof Error ? e.message : 'Erro inesperado.' }, 500);
  }
}
