import 'server-only';
// Usado pelas rotas /api/m (motorista) e /api/c (escritório): banco, fotos e validação.
import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { supabaseAdmin } from '@/lib/supabase/admin';

const BUCKET = 'combustivel-fotos';
const FOTO_MAX = 3 * 1024 * 1024;

export const json = (dados: unknown, status = 200) => NextResponse.json(dados, { status, headers: { 'cache-control': 'no-store' } });

export async function rpc(nome: string, args: Record<string, unknown>) {
  const { data, error } = await supabaseAdmin().rpc(nome, args);
  if (error) {
    console.error(`[combustivel] ${nome}:`, error.message);
    throw new Error(error.message);
  }
  return data as Record<string, unknown>;
}

export async function subirFoto(pasta: string, foto: File): Promise<string> {
  if (foto.size > FOTO_MAX) throw new Error('Foto muito grande.');
  if (!/^image\/(jpeg|png|webp)$/.test(foto.type)) throw new Error('Arquivo não é uma foto.');
  const agora = new Date();
  const caminho = `${pasta}/${agora.getFullYear()}-${String(agora.getMonth() + 1).padStart(2, '0')}/${randomUUID()}.jpg`;
  const { error } = await supabaseAdmin().storage.from(BUCKET).upload(caminho, foto, { contentType: foto.type, upsert: false });
  if (error) throw new Error('Falha ao salvar a foto: ' + error.message);
  return caminho;
}

const apagarFotos = (caminhos: string[]) =>
  caminhos.length ? supabaseAdmin().storage.from(BUCKET).remove(caminhos).then(() => {}, () => {}) : Promise.resolve();

// Sobe as fotos e chama o banco. Se o banco recusar, falhar ou já tiver o registro, apaga as fotos (não deixa arquivo solto).
export async function comFotos(pasta: string, fotos: Record<string, File>, chamar: (caminhos: Record<string, string>) => Promise<Record<string, unknown>>) {
  const nomes = Object.keys(fotos);
  const envio = await Promise.allSettled(nomes.map((n) => subirFoto(pasta, fotos[n])));
  const prontos = envio.flatMap((e) => (e.status === 'fulfilled' ? [e.value] : []));
  try {
    const falha = envio.find((e) => e.status === 'rejected');
    if (falha) throw (falha as PromiseRejectedResult).reason;
    const r = await chamar(Object.fromEntries(nomes.map((n, i) => [n, prontos[i]])));
    if (r.status !== 'ok' || r.duplicado) await apagarFotos(prontos);
    return r;
  } catch (e) {
    await apagarFotos(prontos);
    throw e;
  }
}

// data/hora vinda do celular: só aceita ISO válido (senão o banco recusaria e o celular tentaria para sempre)
export const dataValida = (v: unknown) => (typeof v === 'string' && !Number.isNaN(Date.parse(v)) ? new Date(v).toISOString() : null);
export const uuidValido = (v: unknown) =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v : null;
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

// fora do tanque (galão, Castrol 2T): só a foto da bomba
export const fotosDe = (fd: FormData, avulso: unknown) => {
  const b = fd.get('foto');
  return avulso ? (b instanceof File ? { bomba: b } : null) : tresFotos(fd);
};

const tresFotos = (fd: FormData) => {
  const f = { bomba: fd.get('foto'), painel: fd.get('fotoPainel'), nf: fd.get('fotoNf') };
  return Object.values(f).every((x) => x instanceof File) ? (f as Record<string, File>) : null;
};

// só passa para o banco os campos conhecidos, já no tipo certo
export function limparDados(d: Record<string, unknown>) {
  const arla = d.arla as { litros?: unknown; valor?: unknown } | null;
  return {
    veiculoId: uuidValido(d.veiculoId), km: num(d.km), litros: num(d.litros), valor: num(d.valor),
    postoId: uuidValido(d.postoId), postoInformado: d.postoInformado ? String(d.postoInformado).slice(0, 120) : null,
    postoSugeridoGps: !!d.postoSugeridoGps, lat: num(d.lat), lng: num(d.lng), precisao: num(d.precisao),
    gpsReclamado: uuidValido(d.gpsReclamado), dataHora: dataValida(d.dataHora), idCliente: uuidValido(d.idCliente),
    nf: String(d.nf ?? '').slice(0, 60), carga: d.carga === 'vazio' || d.carga === 'carregado' ? d.carga : null,
    origemId: uuidValido(d.origemId), destinoId: uuidValido(d.destinoId),
    avulso: d.avulso === 'galao' || d.avulso === 'castrol' ? d.avulso : null, combustivel: d.combustivel ? String(d.combustivel).slice(0, 20) : null,
    arla: arla ? { litros: num(arla.litros), valor: num(arla.valor) } : null,
  };
}

// lê todas as linhas (a API do Supabase devolve no máximo 1.000 por vez)
export async function todas<T>(pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await pagina(de, de + 999);
    if (error) throw new Error(error.message);
    const l = (data ?? []) as T[];
    out.push(...l);
    if (l.length < 1000) return out;
  }
}
