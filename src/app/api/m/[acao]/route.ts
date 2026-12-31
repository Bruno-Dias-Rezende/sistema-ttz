// Rotas do app do motorista. O celular guarda um token num cookie httpOnly (1 ano).
// Toda regra de negócio está nas funções comb_* do banco; aqui só validamos e repassamos.
import { NextRequest } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase/admin';
import { comFotos, dataValida, json, limparDados, rpc, todas, fotosDe, uuidValido } from '@/lib/combustivel/servidor';
import { PORTES, calcularTrechos, consumoMotorista, mesAtual, noPeriodo, nomePeriodo, somaMes } from '@/lib/combustivel/consumo';
import { linhaPlanilha } from '@/lib/combustivel/linha';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const COOKIE = 'arz_comb';
const UM_ANO = 60 * 60 * 24 * 365;
const ip = (req: NextRequest) => req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || req.headers.get('x-real-ip') || 'desconhecido';

// média do motorista: mês atual e os dois anteriores. Usa a mesma conta da tela de Médias.
async function consumoDoMotorista(motoristaId: string) {
  const db = supabaseAdmin();
  const ini = somaMes(mesAtual(), -2);
  const { data, error } = await db.from('comb_v_planilha').select('veiculo_id').eq('motorista_id', motoristaId).gte('quando', `${ini}-01T00:00:00-03:00`).eq('partida', false).limit(1000);
  if (error) throw new Error(error.message);
  const veiculos = [...new Set((data ?? []).map((x) => x.veiculo_id as string))];
  const linhas = veiculos.length ? await todas<Record<string, unknown>>((de, ate) => db.from('comb_v_planilha').select('*').in('veiculo_id', veiculos).order('id').range(de, ate)) : [];
  const partidas = linhas.filter((l) => l.partida).map(linhaPlanilha);
  const uteis = linhas.filter((l) => !l.partida).map((l) => ({ ...linhaPlanilha(l), motorista: l.motorista_id }));
  const ts = calcularTrechos(uteis, partidas).filter((t: { data: string }) => noPeriodo(t.data, ini, 3));
  const blocos = PORTES.map(([porte]) => {
    const c = consumoMotorista(ts.filter((t: { porte: string }) => t.porte === porte), motoristaId);
    return { porte, media: c.media, km: c.km, litros: c.litros, placas: c.placas.filter((p) => !c.fora.includes(p)).map(({ placa, km, litros, media }) => ({ placa, km, litros, media })) };
  }).filter((g: { media: number | null }) => g.media != null).sort((a: { km: number }, b: { km: number }) => b.km - a.km);
  return { periodo: nomePeriodo(ini, 3), blocos };
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ acao: string }> }) {
  const { acao } = await ctx.params;
  const token = req.cookies.get(COOKIE)?.value ?? '';

  try {
    switch (acao) {
      case 'login': {
        const { cpf4, cpf6 } = await req.json();
        const r = await rpc('comb_login', {
          p_cpf4: String(cpf4 ?? ''),
          p_cpf6: cpf6 ? String(cpf6) : null,
          p_ip: ip(req),
          p_ua: req.headers.get('user-agent') ?? '',
        });
        const { token: novo, ...resto } = r as { token?: string };
        const res = json(resto);
        if (r.status === 'ok' && novo) {
          res.cookies.set(COOKIE, novo, { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: UM_ANO });
        }
        return res;
      }

      case 'logout': {
        if (token) await rpc('comb_logout', { p_token: token });
        const res = json({ status: 'ok' });
        res.cookies.delete(COOKIE);
        return res;
      }

      case 'sessao':
        if (!token) return json({ status: 'sem_sessao' });
        {
          const r = await rpc('comb_sessao', { p_token: token });
          if (r.status !== 'ok') return json(r);
          // a média é um extra: se falhar, o motorista abastece do mesmo jeito
          const consumo = await consumoDoMotorista((r.motorista as { id: string }).id).catch((e) => (console.error('[combustivel] consumo:', e), null));
          return json({ ...r, consumo });
        }

      case 'municipios':
        if (!token) return json({ status: 'sem_sessao' });
        return json(await rpc('comb_municipios_lista', {}));

      case 'veiculos':
        return json(await rpc('comb_veiculos_lista', { p_token: token }));

      case 'assumir': {
        const { veiculoId } = await req.json();
        return json(await rpc('comb_assumir_veiculo', { p_token: token, p_veiculo: veiculoId }));
      }

      case 'postos': {
        const { lat, lng } = await req.json();
        const ok = typeof lat === 'number' && typeof lng === 'number';
        return json(await rpc('comb_postos_proximos', { p_token: token, p_lat: ok ? lat : null, p_lng: ok ? lng : null }));
      }

      case 'registrar': {
        const sessao = await rpc('comb_sessao', { p_token: token });
        if (sessao.status !== 'ok') return json({ status: 'sem_sessao' });
        const motoristaId = (sessao.motorista as { id: string }).id;

        const fd = await req.formData();
        const d = JSON.parse(String(fd.get('dados') ?? '{}'));
        const foto = fd.get('foto');
        if (!(foto instanceof File)) return json({ status: 'erro', mensagem: 'A foto da bomba é obrigatória.' });

        if (!uuidValido(d.veiculoId)) return json({ status: 'erro', mensagem: 'Veículo inválido. Confirme o veículo novamente.' });
        const fotos = fotosDe(fd, limparDados(d).avulso);
        if (fotos) return json(await comFotos(motoristaId, fotos, (p_fotos) => rpc('comb_registrar4', { p_token: token, p_dados: limparDados(d), p_fotos })));

        // registro guardado no celular pela versão anterior (só a foto da bomba)
        return json(await comFotos(motoristaId, { bomba: foto }, ({ bomba }) => rpc('comb_registrar', {
          p_token: token, p_veiculo: d.veiculoId,
          p_km: Math.round(Number(d.km)), p_valor: Math.round(Number(d.valor)), p_litros: Math.round(Number(d.litros)),
          p_posto: uuidValido(d.postoId), p_posto_informado: d.postoInformado || null, p_posto_sugerido_gps: !!d.postoSugeridoGps,
          p_lat: typeof d.lat === 'number' ? d.lat : null, p_lng: typeof d.lng === 'number' ? d.lng : null,
          p_precisao: typeof d.precisao === 'number' ? Math.round(d.precisao) : null,
          p_foto_path: bomba, p_data_hora: dataValida(d.dataHora), p_id_cliente: uuidValido(d.idCliente),
        })));
      }

      default:
        return json({ status: 'erro', mensagem: 'Ação desconhecida.' }, 404);
    }
  } catch (e) {
    return json({ status: 'erro', mensagem: e instanceof Error ? e.message : 'Erro inesperado.' }, 500);
  }
}
