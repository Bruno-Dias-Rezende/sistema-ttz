// Tipos e textos compartilhados do módulo Combustível

export type Combustivel = 'diesel_s10' | 'diesel_s500' | 'gasolina' | 'etanol';

export const NOME_COMBUSTIVEL: Record<Combustivel, string> = {
  diesel_s10: 'Diesel S10',
  diesel_s500: 'Diesel S500',
  gasolina: 'Gasolina',
  etanol: 'Álcool',
};

export type Item = Combustivel | 'arla' | 'outros';
export const NOME_ITEM: Record<Item, string> = { ...NOME_COMBUSTIVEL, arla: 'ARLA 32', outros: 'Outros (Castrol 2T)' };
// combustível que não foi para o tanque: fora do consumo e do KM, continua no financeiro
export const NOME_AVULSO: Record<string, string> = { galao: 'Galão', castrol: 'Castrol 2T' };
export const LITROS_MAXIMO = 1000;
export const NOME_CARGA: Record<string, string> = { vazio: 'Vazio', carregado: 'Carregado' };
export const NOME_SISTEMA: Record<string, string> = { ctf: 'CTF', boleto: 'Boleto', pix: 'PIX', a_vista: 'À vista' };

export type VeiculoVinculado = {
  id: string;
  placa: string;
  modelo: string;
  combustivel: Combustivel;
  km_atual: number;
  usa_arla: boolean;
  desde: string;
};

export type Sessao =
  | { status: 'sem_sessao' }
  | {
      status: 'ok';
      motorista: { id: string; nome: string; cnh_vencida: boolean };
      veiculo: VeiculoVinculado | null;
      correcoes: { id: number; data_hora: string; km: number; valor: number; litros: number | null; obs: string | null }[];
      ultimos: {
        id: number;
        data_hora: string;
        placa: string;
        km: number;
        valor: number;
        litros: number | null;
        status: StatusAbastecimento;
        posto: string | null;
      }[];
      consumo?: ConsumoMotorista | null;
    };

// média do mês atual e dos dois anteriores, separada por porte
export type ConsumoMotorista = {
  periodo: string;
  blocos: { porte: 'grande' | 'pequeno'; media: number; km: number; litros: number; placas: { placa: string; km: number; litros: number; media: number | null }[] }[];
};

export type LoginResp =
  | { status: 'ok'; motorista: { id: string; nome: string } }
  | { status: 'mais_digitos' | 'nao_encontrado' | 'bloqueado' | 'invalido'; mensagem: string };

export type VeiculoLista = {
  id: string;
  placa: string;
  modelo: string;
  porte: 'grande' | 'pequeno';
  motorista_atual: string | null;
  meu: boolean | null;
};

export type PostoProximo = {
  id: string;
  lat?: number | null;
  lng?: number | null;
  raio_m?: number | null;
  sem_local?: boolean;
  uso?: number;
  nome: string;
  cidade: string | null;
  distancia_m: number | null;
  dentro_raio: boolean;
  preco: number | null;
};

export type NovoAbastecimento = {
  veiculoId: string;
  km: number;
  valor: number;
  litros: number;
  postoId: string | null;
  postoInformado: string | null;
  postoSugeridoGps: boolean;
  lat: number | null;
  lng: number | null;
  precisao: number | null;
  dataHora: string; // ISO, hora do celular no momento do registro
  idCliente: string; // código único gerado no celular (evita duplicar no reenvio)
  foto: Blob; // bomba
  fotoPainel: Blob;
  fotoNf: Blob;
  nf: string;
  precoLitro: number;
  carga: 'vazio' | 'carregado';
  origemId: string;
  destinoId: string;
  arla: { litros: number; valor: number } | null;
  gpsReclamado: string | null; // posto que o GPS indicou e o motorista disse que está errado
};

export type Municipio = { id: string; nome: string; uf: string; uso: number };

export type Resp<T = object> = ({ status: 'ok' } & T) | { status: 'erro' | 'sem_sessao'; mensagem?: string };

export interface MotoristaApi {
  sessao(): Promise<Sessao>;
  login(cpf4: string, cpf6?: string): Promise<LoginResp>;
  logout(): Promise<void>;
  veiculos(): Promise<Resp<{ veiculos: VeiculoLista[] }>>;
  assumir(veiculoId: string): Promise<Resp<{ mudou: boolean; tirou_de?: boolean }>>;
  postos(lat: number | null, lng: number | null): Promise<Resp<{ postos: PostoProximo[] }>>;
  registrar(a: NovoAbastecimento): Promise<Resp<{ id: number; alertas: string[]; litros_estimados?: number | null; duplicado?: boolean }>>;
municipios(): Promise<Resp<{ municipios: Municipio[] }>>;
}

// ---------------------------------------------------------------- conferência

export type StatusAbastecimento = 'pendente' | 'aprovado' | 'correcao' | 'recusado';

export const NOME_STATUS: Record<StatusAbastecimento, string> = {
  pendente: 'Aguardando conferência',
  aprovado: 'Aprovado',
  correcao: 'Correção pedida',
  recusado: 'Descartado',
};

export type Abastecimento = {
  id: number;
  data_hora: string;
  criado_em: string;
  motorista_id: string;
  motorista_nome: string;
  veiculo_id: string;
  placa: string;
  modelo: string;
  tanque_litros: number;
  kml_min: number | null;
  kml_max: number | null;
  combustivel: Combustivel;
  km: number;
  km_anterior: number | null;
  valor_informado: number;
  litros_informado: number | null;
  posto_id: string | null;
  posto_nome: string | null;
  posto_cidade: string | null;
  posto_sugerido_gps: boolean;
  distancia_posto_m: number | null;
  lat: number | null;
  lng: number | null;
  foto_path: string;
  preco_tabela: number | null;
  litros_estimados: number | null;
  status: StatusAbastecimento;
  litros: number | null;
  valor: number | null;
  preco_litro: number | null;
  kml: number | null;
  alertas: string[];
  obs_conferente: string | null;
  conferido_em: string | null;
  historico: unknown[];
  // versão 4
  foto_painel_path: string | null; foto_nf_path: string | null; nf: string | null; carga: string | null; origem: string | null; destino: string | null;
  arla_litros: number | null; arla_valor: number | null; sistema_abastecimento: string | null; centro_custo: string | null; fora_consumo: boolean; avulso: 'galao' | 'castrol' | null;
  ajustes: { campo: string; de: number; para: number }[]; precisao_m: number | null; lancado_nome: string | null; conferido_nome: string | null; proprio: boolean;
  gps_posto: { nome: string; cidade: string | null; por: string | null; em: string | null; distancia: number | null } | null; gps_resolvido: string | null;
  nf_iguais: { id: number; placa: string; data_hora: string; valor: number; status: StatusAbastecimento }[];
};

export type QuemDirigia = Resp<{
  vinculo: { motorista: string; cpf: string; telefone: string | null; inicio: string; fim: string | null } | null;
  abastecimentos_proximos: { data_hora: string; motorista: string; km: number }[];
}>;

export type Evento = {
  id: number;
  tipo: string;
  criado_em: string;
  motorista: string | null;
  placa: string | null;
  detalhe: Record<string, unknown>;
};

export type VinculoLinha = {
  veiculo_id: string;
  placa: string;
  modelo: string;
  motorista_id: string | null;
  motorista: string | null;
  desde: string | null;
  origem: 'app' | 'admin' | null;
  definido_por: string | null;
};

export type MotoristaVinculo = { id: string; nome: string; veiculo_id: string | null };

export type HistVinculo = {
  motorista: string;
  inicio: string;
  fim: string | null;
  origem: string;
  definido_por: string | null;
  encerrado_por: string | null;
  encerrado_por_usuario: string | null;
};

export type Perfil = 'admin' | 'conferente';
export type TabelaCadastro =
  | 'comb_motoristas'
  | 'comb_veiculos'
  | 'comb_postos'
  | 'comb_centros_custo'
  | 'comb_municipios'
  | 'comb_usuarios';

// uma linha por item (combustível ou ARLA), no formato da planilha de controle
export type LinhaPlanilha = {
  id: string; partida: boolean; tipo: 'outubro' | 'ficticio' | null; chute: boolean;
  veiculo_id: string; posto_id: string | null; quando: string; data: string; hora: string;
  placa: string; porte: 'grande' | 'pequeno'; motorista: string; item: Item;
  litros: number; valor_total: number; valor_litro: number | null; km: number | null; nf: string | null;
  faturamento: string | null; fornecedor: string | null; lancamento_financeiro: string | null; centro_custo: string | null;
  sistema_abastecimento: string | null; carga: string | null; origem: string | null; destino: string | null;
  status: StatusAbastecimento; fora_consumo: boolean; km_duvida: boolean; avulso: 'galao' | 'castrol' | null;
};

export type DadosConferencia = {
  litros: number; valor: number; km: number; arlaLitros: number | null; arlaValor: number | null;
  sistema: string | null; postoId: string; postoNome: string; gps: string; foraConsumo: boolean;
};

export type Resultado = { ok: boolean; mensagem?: string };

export interface ConferenciaApi {
  usuario(): Promise<{ email: string; nome: string; perfil: Perfil; conferente: boolean } | null>;
  entrar(usuario: string, senha: string): Promise<Resultado>;
  sair(): Promise<void>;
  fila(filtro: 'pendente' | 'todos'): Promise<Abastecimento[]>;
  fotoUrl(path: string): Promise<string | null>;
  kmAnteriorAprovado(veiculoId: string, antesDe: string): Promise<number | null>;
  conferir(id: number, acao: 'aprovado' | 'recusado', dados: DadosConferencia, obs: string | null): Promise<Resp<{ preco_litro?: number; kml?: number }>>;
  planilha(): Promise<LinhaPlanilha[]>;
  precosRegistrados(): Promise<Record<string, unknown>[]>;
  envios(): Promise<Envios>;
  situacaoEnvio(venc: string): Promise<SituacaoEnvio>;
  marcarEnviado(sistema: string, venc: string, ids: string[], motivo: string | null): Promise<Envios>;
  desfazerEnvio(sistema: string, venc: string, motivo: string): Promise<Envios>;
  historico(): Promise<Fechamento[]>;
  linhasFechamento(ids: number[]): Promise<Record<string, unknown>[]>;
  dadosLancar(): Promise<{ motoristas: { id: string; nome: string; veiculo_id: string | null }[]; veiculos: Record<string, unknown>[] }>;
  postos(): Promise<Resp<{ postos: PostoProximo[] }>>;
  municipios(): Promise<Resp<{ municipios: Municipio[] }>>;
  lancar(motoristaId: string, a: NovoAbastecimento): Promise<Resp<{ id: number; alertas: string[] }>>;
  contar(): Promise<Record<string, { total: number; inativos: number }>>;
  quemDirigia(placa: string, quando: string): Promise<QuemDirigia>;
  eventos(): Promise<Evento[]>;
  vinculos(): Promise<{ veiculos: VinculoLinha[]; motoristas: MotoristaVinculo[] }>;
  vincular(veiculoId: string, motoristaId: string | null): Promise<Resultado>;
  historicoVinculos(veiculoId: string): Promise<HistVinculo[]>;
  listar(tabela: TabelaCadastro): Promise<Record<string, unknown>[]>;
  salvar(tabela: TabelaCadastro, linha: Record<string, unknown>): Promise<Resultado>;
}

// ---------------------------------------------------------------- alertas

export const ALERTAS: Record<string, { texto: string; grave: boolean }> = {
    KM_MENOR_QUE_ANTERIOR: { texto: "KM menor ou igual ao anterior", grave: true },
    KM_SALTO_ALTO: { texto: "KM muito acima do último abastecimento", grave: true },
    INTERVALO_CURTO: { texto: "Abasteceu de novo em pouco tempo", grave: true },
    VALOR_ACIMA_TANQUE: { texto: "Valor maior do que cabe no tanque", grave: true },
    POSTO_FORA_LISTA: { texto: "Posto não cadastrado", grave: false },
    LOCAL_GRAVADO: { texto: "1ª vez neste posto: localização gravada. Confira o nome do posto na nota", grave: false },
    GPS_RECLAMADO: { texto: "Motorista disse que o GPS indicou o posto errado", grave: true },
    LOCAL_DE_OUTRO_POSTO: { texto: "Neste local já existe outro posto cadastrado. Confira o nome na nota", grave: true },
    GPS_LONGE_POSTO: { texto: "GPS longe do posto escolhido", grave: true },
    SEM_GPS: { texto: "Sem localização (GPS desligado)", grave: false },
    POSTO_SEM_PRECO: { texto: "Posto sem preço cadastrado", grave: false },
    VEICULO_TROCADO_HOJE: { texto: "Assumiu o veículo de outro motorista nas últimas 24 h", grave: false },
    PRECO_DIGITADO_ACIMA_TABELA: { texto: "Valor do litro mais de 10% acima do último preço do posto", grave: false },
    LITROS_DIFERENTE_DO_DIGITADO: { texto: "Litros da bomba diferentes do digitado", grave: false },
    CNH_VENCIDA: { texto: "CNH vencida", grave: true },
    DATA_HORA_SUSPEITA: { texto: "Data/hora do celular fora do normal", grave: true },
    PRECO_ACIMA_TABELA: { texto: "Valor do litro mais de 10% acima do último preço do posto", grave: true },
    LITROS_ACIMA_TANQUE: { texto: "Litros acima da capacidade do tanque", grave: true },
    VALOR_DIFERENTE_DO_DIGITADO: { texto: "Valor da bomba diferente do digitado", grave: false },
    KML_FORA_DA_FAIXA: { texto: "Consumo (km/l) fora da faixa do veículo", grave: true },
    VEICULO_INATIVO: { texto: "Veículo desativado no cadastro", grave: true },
    LANCADO_POR_OUTRO: { texto: "Lançado pelo escritório, não pelo motorista", grave: false },
    NF_REPETIDA: { texto: "Nota fiscal repetida: já lançada neste posto", grave: true },
    ARLA_VEICULO_SEM_ARLA: { texto: "ARLA lançado em veículo não marcado para ARLA", grave: false }
  };

export const textoAlerta = (c: string) => ALERTAS[c]?.texto ?? c;

// ---------------------------------------------------------------- formatação

export const reais = (v: number | null | undefined, casas = 2) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: casas, maximumFractionDigits: casas });

export const numero = (v: number | null | undefined, casas = 0) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas });

export const dataHora = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: 'America/Belem' }) : '—';

export const placaFmt = (p: string) => (p.length === 7 ? `${p.slice(0, 3)}-${p.slice(3)}` : p);

export const primeiroNome = (n: string) => n.split(' ')[0];

export const distancia = (m: number | null) =>
  m == null ? '' : m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} km`;

// fechamentos enviados ao financeiro, por "sistema|vencimento"
export type Envios = Record<string, { em: string; ids: string[]; por: string | null; motivo: string | null }>;
// histórico: uma linha por ação, nunca alterada
export interface Fechamento {
  id: number; em: string; por: string | null; acao: 'fechou' | 'complemento' | 'desfez'; sistema: 'ctf' | 'boleto';
  venc: string; ini: string; fim: string; qtd: number; valor: number; ids: string[]; centros: [string, number][]; motivo: string | null;
}
export interface SituacaoEnvio { hoje: string; libera: string; dias: number; situacao: 'cedo' | 'liberado' | 'atrasado' }
