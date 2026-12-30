-- =====================================================================
-- Grupo Arizona — Controle de Combustível
-- 0008 (30/12/2026): versão 4 (protótipo 4 aprovado).
--   * Perfis Administrativo e Conferente (quem já existia vira Administrativo).
--   * KM, litros e valor com 2 casas; ARLA, 3 fotos, nota, viagem.
--   * Veículo: porte, usa ARLA, faturamento, lançamento financeiro.
--   * Posto: CTF ou Boleto, localização gravada no 1º abastecimento.
--   * Preço automático: o último valor do litro aprovado no posto.
--   * Conferente corrige e aprova; reclamação de GPS; fora do consumo; nota repetida.
--   * Lançamento pelo escritório; quem lança não aprova.
--   * Fechamentos enviados ao financeiro; lançamentos importados de planilha.
-- Só ACRESCENTA: não apaga dados. As funções da versão anterior do site
-- continuam funcionando. Seguro rodar mais de uma vez.
-- =====================================================================
begin;

-- ---------------------------------------------------------------- perfis
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='comb_conferentes' and column_name='perfil') then
    alter table comb_conferentes add column perfil text not null default 'conferente' check (perfil in ('admin','conferente'));
    update comb_conferentes set perfil = 'admin';   -- quem já usava o sistema continua podendo tudo
  end if;
end $$;
alter table comb_conferentes add column if not exists ativo boolean not null default true;
alter table comb_conferentes add column if not exists usuario text;
do $$ begin
  update comb_conferentes c set usuario = case when u.email like '%@usuarios.arizona.local' then split_part(u.email,'@',1) else u.email end
    from auth.users u where u.id = c.user_id and c.usuario is null;
exception when others then raise notice 'usuario não preenchido: %', sqlerrm; end $$;

create or replace function comb_eh_conferente() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from comb_conferentes where user_id = auth.uid() and ativo)
$$;
create or replace function comb_eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from comb_conferentes where user_id = auth.uid() and ativo and perfil = 'admin')
$$;

create or replace function comb_trg_ultimo_admin() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from comb_conferentes where perfil = 'admin' and ativo) then
    raise exception 'Precisa existir pelo menos um Administrativo ativo.';
  end if;
  return null;
end $$;
drop trigger if exists comb_ultimo_admin on comb_conferentes;
create trigger comb_ultimo_admin after update or delete on comb_conferentes for each row
  when (old.perfil = 'admin' and old.ativo) execute function comb_trg_ultimo_admin();

-- ---------------------------------------------------------------- cadastros
create table if not exists comb_centros_custo (
  id uuid primary key default gen_random_uuid(), nome text not null, codigo text,
  ativo boolean not null default true, criado_em timestamptz not null default now());
create unique index if not exists comb_centros_nome on comb_centros_custo (lower(nome));
create table if not exists comb_municipios (
  id uuid primary key default gen_random_uuid(), nome text not null, uf char(2) not null, uso int not null default 0,
  ativo boolean not null default true, criado_em timestamptz not null default now());
create unique index if not exists comb_municipios_nome on comb_municipios (lower(nome), uf);

alter table comb_motoristas alter column cpf drop not null;   -- motorista sem CPF não entra no celular, mas aparece nos lançamentos

alter table comb_veiculos drop constraint if exists comb_veiculos_placa_check;
alter table comb_veiculos add  constraint comb_veiculos_placa_check check (placa ~ '^[A-Z0-9]{7}$');  -- aceita placa de equipamento e de terceiros
alter table comb_veiculos alter column tanque_litros drop not null;
alter table comb_veiculos add column if not exists porte text not null default 'grande' check (porte in ('grande','pequeno'));
alter table comb_veiculos add column if not exists usa_arla boolean not null default false;
alter table comb_veiculos add column if not exists faturamento text;
alter table comb_veiculos add column if not exists lancamento_financeiro text;

alter table comb_postos add column if not exists sistema_abastecimento text not null default 'ctf' check (sistema_abastecimento in ('ctf','boleto','pix','a_vista'));
alter table comb_postos add column if not exists gps_em timestamptz;
alter table comb_postos add column if not exists gps_por text;
alter table comb_postos add column if not exists gps_abastecimento bigint;             -- abastecimento que gravou o ponto
alter table comb_postos add column if not exists gps_historico jsonb not null default '[]';

-- cadastros repetidos: barrados pelo banco (só para cadastros novos ou alterados)
create or replace function comb_trg_repetido() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'comb_postos' then
    if regexp_replace(coalesce(new.cnpj,''), '\D', '', 'g') <> '' and exists (select 1 from comb_postos where id <> new.id
         and regexp_replace(coalesce(cnpj,''), '\D', '', 'g') = regexp_replace(new.cnpj, '\D', '', 'g')) then
      raise exception 'Este CNPJ já está cadastrado em outro posto.';
    end if;
    if exists (select 1 from comb_postos where id <> new.id and lower(nome) = lower(new.nome)) then
      raise exception 'Já existe um posto com este nome.';
    end if;
  end if;
  return new;
end $$;
drop trigger if exists comb_postos_repetido on comb_postos;
create trigger comb_postos_repetido before insert or update of nome, cnpj on comb_postos
  for each row execute function comb_trg_repetido();

-- ---------------------------------------------------------------- abastecimentos
drop view if exists comb_v_planilha;
drop view if exists comb_v_abastecimentos;
drop trigger if exists comb_ab_recalcular_km on comb_abastecimentos;
drop trigger if exists comb_vei_km_base on comb_veiculos;
alter table comb_veiculos       alter column km_atual         type numeric(12,2);
alter table comb_abastecimentos alter column km               type numeric(12,2);
alter table comb_abastecimentos alter column km_anterior      type numeric(12,2);
alter table comb_abastecimentos alter column valor_informado  type numeric(12,2);
alter table comb_abastecimentos alter column litros_informado type numeric(10,2);

do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema='public' and table_name='comb_veiculos' and column_name='km_base') then
    alter table comb_veiculos add column km_base numeric(12,2) not null default 0;   -- KM do cadastro, sem contar os abastecimentos
    update comb_veiculos v set km_base = coalesce((select a.km_anterior from comb_abastecimentos a where a.veiculo_id = v.id order by a.id limit 1), v.km_atual);
  end if;
end $$;

alter table comb_abastecimentos
  add column if not exists preco_litro_informado numeric(8,3),
  add column if not exists foto_painel_path text,
  add column if not exists foto_nf_path     text,
  add column if not exists nf               text,
  add column if not exists carga            text check (carga in ('vazio','carregado')),
  add column if not exists origem_id        uuid references comb_municipios(id),
  add column if not exists destino_id       uuid references comb_municipios(id),
  add column if not exists arla_litros      numeric(10,2),
  add column if not exists arla_valor       numeric(12,2),
  add column if not exists gravou_gps       boolean not null default false,
  add column if not exists gps_reclamado    uuid references comb_postos(id),
  add column if not exists gps_resolvido    text check (gps_resolvido in ('gps','dois','motorista','nada')),
  add column if not exists sistema          text,
  add column if not exists fora_consumo     boolean not null default false,
  add column if not exists ajustes          jsonb not null default '[]',
  add column if not exists lancado_por      uuid;

-- ---------------------------------------------------------------- lançamentos importados de planilha
create table if not exists comb_importados (
  id          bigint generated always as identity primary key,
  lote        text not null,
  tipo        text not null default 'lancamento' check (tipo in ('lancamento','partida_real','partida_ficticia','partida_chute')),
  veiculo_id  uuid not null references comb_veiculos(id),
  motorista_id uuid not null references comb_motoristas(id),
  posto_id    uuid references comb_postos(id),
  data_hora   timestamptz not null,
  item        text not null check (item in ('diesel_s10','diesel_s500','gasolina','etanol','arla','outros')),
  litros      numeric(10,3) not null,
  valor       numeric(12,2) not null,
  km          numeric(12,2),
  nf          text, faturamento text, lancamento_financeiro text, centro_custo text,
  sistema     text,
  fora_consumo boolean not null default false,
  criado_em   timestamptz not null default now());
create index if not exists comb_imp_veiculo on comb_importados (veiculo_id, data_hora);

-- fechamentos enviados ao financeiro
create table if not exists comb_envios (
  sistema text not null, venc date not null, ids text[] not null default '{}',
  em timestamptz not null default now(), por text, primary key (sistema, venc));

-- ---------------------------------------------------------------- visões
create or replace function comb_limpa_nf(p text) returns text language sql immutable as $$
  select ltrim(regexp_replace(upper(coalesce(p, '')), '[^A-Z0-9]', '', 'g'), '0')
$$;
create index if not exists comb_ab_nf on comb_abastecimentos (comb_limpa_nf(nf));

create view comb_v_abastecimentos with (security_invoker = true) as
select a.*, m.nome as motorista_nome, v.placa, v.modelo, v.tanque_litros, v.kml_min, v.kml_max, v.centro_custo,
       coalesce(p.nome, a.posto_informado) as posto_nome, p.cidade as posto_cidade,
       coalesce(a.sistema, p.sistema_abastecimento) as sistema_abastecimento,
       cardinality(a.alertas) as qtd_alertas,
       o.nome || ' - ' || o.uf as origem, d.nome || ' - ' || d.uf as destino,
       l.nome as lancado_nome, c.nome as conferido_nome,
       coalesce(a.lancado_por = auth.uid(), false) as proprio,
       case when g.id is not null then jsonb_build_object('nome', g.nome, 'cidade', g.cidade, 'por', g.gps_por, 'em', g.gps_em,
              'distancia', case when g.lat is not null and a.lat is not null then comb_distancia_m(a.lat, a.lng, g.lat, g.lng) end) end as gps_posto,
       case when a.status = 'recusado' or comb_limpa_nf(a.nf) = '' then '[]'::jsonb else coalesce((
         select jsonb_agg(jsonb_build_object('id', x.id, 'placa', xv.placa, 'data_hora', x.data_hora,
                          'valor', coalesce(x.valor, x.valor_informado), 'status', x.status) order by x.id)
           from comb_abastecimentos x join comb_veiculos xv on xv.id = x.veiculo_id
          where comb_limpa_nf(x.nf) = comb_limpa_nf(a.nf) and x.id <> a.id and x.status <> 'recusado'
            and coalesce(x.posto_id::text, lower(trim(x.posto_informado))) = coalesce(a.posto_id::text, lower(trim(a.posto_informado)))), '[]') end as nf_iguais
  from comb_abastecimentos a
  join comb_motoristas m on m.id = a.motorista_id
  join comb_veiculos v on v.id = a.veiculo_id
  left join comb_postos p on p.id = a.posto_id
  left join comb_postos g on g.id = a.gps_reclamado
  left join comb_municipios o on o.id = a.origem_id
  left join comb_municipios d on d.id = a.destino_id
  left join comb_conferentes l on l.user_id = a.lancado_por
  left join comb_conferentes c on c.user_id = a.conferido_por;

-- Formato da planilha: uma linha por item. É a base de Lançamentos, Gastos, Médias, Preços e Painel.
create view comb_v_planilha with (security_invoker = true) as
with ab as (
  select a.*, v.placa, v.porte, v.faturamento, v.lancamento_financeiro, v.centro_custo, m.nome as motorista,
         coalesce(p.nome, a.posto_informado) as fornecedor, coalesce(a.sistema, p.sistema_abastecimento) as sis,
         o.nome || ' - ' || o.uf as origem, d.nome || ' - ' || d.uf as destino
    from comb_abastecimentos a join comb_veiculos v on v.id = a.veiculo_id join comb_motoristas m on m.id = a.motorista_id
    left join comb_postos p on p.id = a.posto_id
    left join comb_municipios o on o.id = a.origem_id left join comb_municipios d on d.id = a.destino_id
   where a.status <> 'recusado')
select 'a' || id as id, false as partida, null::text as tipo, false as chute, veiculo_id, motorista_id, posto_id, data_hora as quando,
       placa, porte, motorista, combustivel as item, coalesce(litros, litros_informado)::numeric(12,3) as litros,
       coalesce(valor, valor_informado)::numeric(12,2) as valor_total,
       round(coalesce(valor, valor_informado) / nullif(coalesce(litros, litros_informado), 0), 3) as valor_litro,
       km, nf, faturamento, fornecedor, lancamento_financeiro, centro_custo, sis as sistema_abastecimento,
       carga, origem, destino, status, fora_consumo,
       status = 'pendente' and alertas && array['KM_MENOR_QUE_ANTERIOR','KM_SALTO_ALTO'] as km_duvida
  from ab
union all
select 'a' || id || '-arla', false, null, false, veiculo_id, motorista_id, posto_id, data_hora,
       placa, porte, motorista, 'arla', arla_litros, coalesce(arla_valor, 0), round(arla_valor / nullif(arla_litros, 0), 3),
       km, nf, faturamento, fornecedor, lancamento_financeiro, centro_custo, sis,
       carga, origem, destino, status, false, false
  from ab where arla_litros > 0
union all
select case when i.tipo = 'lancamento' then 'h' else 'o' end || i.id, i.tipo <> 'lancamento',
       case i.tipo when 'lancamento' then null when 'partida_real' then 'outubro' else 'ficticio' end, i.tipo = 'partida_chute',
       i.veiculo_id, i.motorista_id, i.posto_id, i.data_hora,
       v.placa, v.porte, m.nome, i.item, i.litros, i.valor, round(i.valor / nullif(i.litros, 0), 3),
       i.km, i.nf, i.faturamento, p.nome, i.lancamento_financeiro, i.centro_custo, i.sistema,
       null, null, null, 'aprovado', i.fora_consumo, false
  from comb_importados i join comb_veiculos v on v.id = i.veiculo_id join comb_motoristas m on m.id = i.motorista_id
  left join comb_postos p on p.id = i.posto_id;

-- ---------------------------------------------------------------- KM e preço
-- pendente com alerta de KM não serve de referência até alguém conferir (um KM errado não gera alerta falso nos seguintes)
create or replace function comb_km_confiavel(p_status text, p_alertas text[]) returns boolean language sql immutable as $$
  select p_status <> 'recusado' and not (p_status = 'pendente' and p_alertas && array['KM_MENOR_QUE_ANTERIOR','KM_SALTO_ALTO'])
$$;
create or replace function comb_recalcular_km(p_veiculo uuid) returns void
language sql security definer set search_path = public as $$
  update comb_veiculos v set km_atual = greatest(v.km_base,
         coalesce((select max(km) from comb_abastecimentos where veiculo_id = p_veiculo and comb_km_confiavel(status, alertas)), 0))
   where v.id = p_veiculo
$$;
create trigger comb_ab_recalcular_km after update of status, km on comb_abastecimentos
  for each row execute function comb_trg_recalcular_km();

-- o site anterior chama esta função com KM e valores que agora têm casas decimais
create or replace function comb_alertas_auto(p_veiculo uuid, p_motorista uuid, p_km numeric, p_valor numeric, p_litros numeric,
  p_posto uuid, p_lat float8, p_lng float8, p_quando timestamptz, p_ignorar bigint default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select comb_alertas_auto(p_veiculo, p_motorista, round(p_km)::int, round(p_valor)::int, round(p_litros)::int, p_posto, p_lat, p_lng, p_quando, p_ignorar)
$$;

-- KM corrigido no cadastro passa a ser a nova base
create or replace function comb_trg_km_base() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then new.km_base := coalesce(new.km_atual, 0);
  elsif new.km_atual is distinct from old.km_atual and current_user in ('authenticated') then new.km_base := coalesce(new.km_atual, 0); end if;
  return new;
end $$;
drop trigger if exists comb_vei_km_base on comb_veiculos;
create trigger comb_vei_km_base before insert or update of km_atual on comb_veiculos for each row execute function comb_trg_km_base();

-- último valor do litro aprovado naquele posto (valor > 50% fora da mediana do item é erro de digitação e não conta)
create or replace function comb_preco_ultimo(p_posto uuid, p_item text) returns numeric
language sql stable security definer set search_path = public as $$
  with l as (select posto_id, quando, id, valor_total / litros as pl from comb_v_planilha
              where item = p_item and status = 'aprovado' and not partida and litros > 1.5 and valor_total > 0),
       m as (select percentile_cont(0.5) within group (order by pl) as med from l)
  select round(l.pl, 3) from l, m where l.posto_id = p_posto and abs(l.pl / m.med::numeric - 1) <= 0.5
   order by l.quando desc, l.id desc limit 1
$$;

-- ---------------------------------------------------------------- celular do motorista
create or replace function comb_sessao(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_mot uuid; r jsonb;
begin
  v_mot := comb_motorista_do_token(p_token);
  if v_mot is null then return jsonb_build_object('status', 'sem_sessao'); end if;
  select jsonb_build_object('status', 'ok',
    'motorista', jsonb_build_object('id', m.id, 'nome', m.nome, 'cnh_vencida', m.cnh_validade is not null and m.cnh_validade < current_date),
    'veiculo', (select jsonb_build_object('id', v.id, 'placa', v.placa, 'modelo', v.modelo, 'combustivel', v.combustivel,
                         'km_atual', v.km_atual, 'usa_arla', v.usa_arla, 'desde', vi.desde)
                  from comb_vinculos vi join comb_veiculos v on v.id = vi.veiculo_id where vi.motorista_id = m.id),
    'correcoes', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'data_hora', a.data_hora, 'km', a.km, 'valor', a.valor_informado,
                         'litros', a.litros_informado, 'obs', a.obs_conferente) order by a.data_hora)
                  from comb_abastecimentos a where a.motorista_id = m.id and a.status = 'correcao'), '[]'),
    'ultimos', coalesce((select jsonb_agg(x order by x->>'data_hora' desc) from (
                  select jsonb_build_object('id', a.id, 'data_hora', a.data_hora, 'placa', v.placa, 'km', a.km, 'valor', a.valor_informado,
                         'litros', a.litros_informado, 'status', a.status, 'posto', coalesce(p.nome, a.posto_informado)) x
                    from comb_abastecimentos a join comb_veiculos v on v.id = a.veiculo_id left join comb_postos p on p.id = a.posto_id
                   where a.motorista_id = m.id order by a.data_hora desc limit 5) s), '[]')) into r
  from comb_motoristas m where m.id = v_mot;
  return r;
end $$;

create or replace function comb_veiculos_lista(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_mot uuid;
begin
  v_mot := comb_motorista_do_token(p_token);
  if v_mot is null then return jsonb_build_object('status', 'sem_sessao'); end if;
  return jsonb_build_object('status', 'ok', 'veiculos', coalesce((
    select jsonb_agg(jsonb_build_object('id', v.id, 'placa', v.placa, 'modelo', v.modelo, 'porte', v.porte,
             'motorista_atual', split_part(m.nome, ' ', 1), 'meu', vi.motorista_id = v_mot) order by v.placa)
      from comb_veiculos v left join comb_vinculos vi on vi.veiculo_id = v.id left join comb_motoristas m on m.id = vi.motorista_id
     where v.ativo), '[]'));
end $$;

-- lista de postos: primeiro os que estão a até 5 km, depois os mais usados
create or replace function comb_postos_lista(p_lat float8, p_lng float8, p_item text) returns jsonb
language sql stable security definer set search_path = public as $$
  with uso as (select posto_id, count(*) n from comb_v_planilha where posto_id is not null group by 1),
       x as (select p.*, coalesce(u.n, 0) uso, case when p_lat is null or p.lat is null then null else comb_distancia_m(p_lat, p_lng, p.lat, p.lng) end dist
               from comb_postos p left join uso u on u.posto_id = p.id where p.ativo)
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'cidade', cidade, 'lat', lat, 'lng', lng, 'raio_m', raio_m,
           'sem_local', lat is null, 'distancia_m', dist, 'dentro_raio', dist is not null and dist <= raio_m, 'preco', null, 'uso', uso)
           order by case when dist <= 5000 then dist else 1000000000 end, uso desc, nome), '[]') from x
$$;
create or replace function comb_postos_proximos(p_token text, p_lat float8, p_lng float8) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if comb_motorista_do_token(p_token) is null then return jsonb_build_object('status', 'sem_sessao'); end if;
  return jsonb_build_object('status', 'ok', 'postos', comb_postos_lista(p_lat, p_lng, null));
end $$;

create or replace function comb_municipios_lista() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('status', 'ok', 'municipios', coalesce(jsonb_agg(jsonb_build_object('id', id, 'nome', nome, 'uf', uf, 'uso', uso) order by nome), '[]'))
    from comb_municipios where ativo
$$;

-- ---------------------------------------------------------------- gravar abastecimento (motorista ou escritório)
create or replace function comb_inserir(p_mot uuid, p_d jsonb, p_fotos jsonb, p_por uuid, p_quando timestamptz, p_alertas text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg comb_config; v comb_veiculos; p comb_postos; g comb_postos;
  v_km numeric := round((p_d->>'km')::numeric, 2); v_l numeric := round((p_d->>'litros')::numeric, 2); v_v numeric := round((p_d->>'valor')::numeric, 2);
  v_al numeric := round((p_d#>>'{arla,litros}')::numeric, 2); v_av numeric := round((p_d#>>'{arla,valor}')::numeric, 2);
  v_posto uuid := nullif(p_d->>'postoId','')::uuid; v_lat float8 := (p_d->>'lat')::float8; v_lng float8 := (p_d->>'lng')::float8;
  v_prec int := round((p_d->>'precisao')::numeric); v_cli uuid := nullif(p_d->>'idCliente','')::uuid;
  a text[] := coalesce(p_alertas, '{}'); v_id bigint; v_base numeric; v_prox numeric; v_dist int; v_preco numeric; v_grava boolean := false;
begin
  if v_cli is not null then
    select id into v_id from comb_abastecimentos where id_cliente = v_cli;
    if v_id is not null then return jsonb_build_object('status','ok','id',v_id,'duplicado',true,'alertas','[]'::jsonb); end if;
  end if;
  if coalesce(v_km,0) <= 0 or coalesce(v_l,0) <= 0 or coalesce(v_v,0) <= 0 then return jsonb_build_object('status','erro','mensagem','Informe KM, litros e valor.'); end if;
  if v_km >= 100000000 or v_v >= 1000000 then return jsonb_build_object('status','erro','mensagem','KM ou valor alto demais. Confira os números.'); end if;
  if v_l > 1000 or coalesce(v_al,0) > 1000 then return jsonb_build_object('status','erro','mensagem','Acima de 1000 litros não é aceito.'); end if;
  if p_d->'arla' is not null and jsonb_typeof(p_d->'arla') = 'object' and (coalesce(v_al,0) <= 0 or coalesce(v_av,0) <= 0) then
    return jsonb_build_object('status','erro','mensagem','Informe litros e valor do ARLA.'); end if;
  if v_posto is null and length(coalesce(trim(p_d->>'postoInformado'),'')) < 3 then return jsonb_build_object('status','erro','mensagem','Informe o posto.'); end if;
  if coalesce(p_fotos->>'bomba','') = '' or coalesce(p_fotos->>'painel','') = '' or coalesce(p_fotos->>'nf','') = '' then
    return jsonb_build_object('status','erro','mensagem','As três fotos são obrigatórias.'); end if;
  if coalesce(trim(p_d->>'nf'),'') = '' then return jsonb_build_object('status','erro','mensagem','Informe o número da nota.'); end if;

  select * into cfg from comb_config where id = 1;
  select * into v from comb_veiculos where id = (p_d->>'veiculoId')::uuid for update;
  if v.id is null then return jsonb_build_object('status','erro','mensagem','Veículo não encontrado.'); end if;
  if not v.ativo then a := a || 'VEICULO_INATIVO'::text; end if;

  if v_posto is null then a := a || 'POSTO_FORA_LISTA'::text;
  else
    select * into p from comb_postos where id = v_posto for update;
    if p.id is null then return jsonb_build_object('status','erro','mensagem','Posto não encontrado.'); end if;
    v_preco := comb_preco_ultimo(v_posto, v.combustivel);
  end if;
  if p_por is not null then a := a || 'LANCADO_POR_OUTRO'::text; v_lat := null; v_lng := null;
  elsif v_lat is null then a := a || 'SEM_GPS'::text; end if;

  -- localização do posto: a 1ª vez grava sozinha; o conferente só entra se o motorista reclamar
  if v_lat is not null then
    select * into g from comb_postos where id = nullif(p_d->>'gpsReclamado','')::uuid and id is distinct from v_posto and lat is not null;
    if g.id is not null then a := a || 'GPS_RECLAMADO'::text; end if;
    if p.id is not null then
      if p.lat is not null then
        v_dist := comb_distancia_m(v_lat, v_lng, p.lat, p.lng);
        if v_dist > p.raio_m and g.id is null then a := a || 'GPS_LONGE_POSTO'::text; end if;
      elsif g.id is null and coalesce(v_prec, 999) <= 150 then v_grava := true; v_dist := 0;
      end if;
    end if;
  end if;

  -- KM: compara com o anterior e com o seguinte, pela data e hora
  select greatest(v.km_base, coalesce(max(km), 0)) into v_base from comb_abastecimentos where veiculo_id = v.id and comb_km_confiavel(status, alertas) and data_hora < p_quando;
  select min(km) into v_prox from comb_abastecimentos where veiculo_id = v.id and comb_km_confiavel(status, alertas) and data_hora > p_quando;
  if v_km <= v_base or v_km >= v_prox then a := a || 'KM_MENOR_QUE_ANTERIOR'::text;
  elsif v_base > 0 and v_km - v_base > cfg.salto_km_alerta then a := a || 'KM_SALTO_ALTO'::text; end if;
  if exists (select 1 from comb_abastecimentos where veiculo_id = v.id and status <> 'recusado'
              and abs(extract(epoch from data_hora - p_quando)) < cfg.intervalo_min_horas * 3600) then a := a || 'INTERVALO_CURTO'::text; end if;
  if v_preco is not null and v_v / v_l > v_preco * 1.1 then a := a || 'PRECO_DIGITADO_ACIMA_TABELA'::text; end if;
  if v_al > 0 and not v.usa_arla then a := a || 'ARLA_VEICULO_SEM_ARLA'::text; end if;
  if p_por is null and exists (select 1 from comb_vinculos_historico h where h.veiculo_id = v.id and h.motorista_id = p_mot
       and h.inicio <= p_quando and (h.fim is null or h.fim > p_quando) and h.inicio > p_quando - interval '24 hours'
       and exists (select 1 from comb_vinculos_historico h2 where h2.veiculo_id = v.id and h2.motorista_id <> p_mot
                     and h2.encerrado_por = 'outro_motorista' and h2.fim = h.inicio)) then a := a || 'VEICULO_TROCADO_HOJE'::text; end if;
  if exists (select 1 from comb_motoristas where id = p_mot and cnh_validade < (p_quando at time zone 'America/Belem')::date) then a := a || 'CNH_VENCIDA'::text; end if;

  insert into comb_abastecimentos (id_cliente, data_hora, motorista_id, veiculo_id, km, km_anterior, valor_informado, litros_informado, preco_litro_informado,
      posto_id, posto_informado, posto_sugerido_gps, lat, lng, precisao_m, distancia_posto_m, gravou_gps, gps_reclamado,
      foto_path, foto_painel_path, foto_nf_path, nf, carga, origem_id, destino_id, arla_litros, arla_valor,
      combustivel, preco_tabela, litros_estimados, alertas, lancado_por)
  values (v_cli, p_quando, p_mot, v.id, v_km, v_base, v_v, v_l, round(v_v / v_l, 3),
      v_posto, case when v_posto is null then trim(p_d->>'postoInformado') end, coalesce((p_d->>'postoSugeridoGps')::boolean, false), v_lat, v_lng, v_prec, v_dist, v_grava, g.id,
      p_fotos->>'bomba', p_fotos->>'painel', p_fotos->>'nf', trim(p_d->>'nf'), nullif(p_d->>'carga',''),
      nullif(p_d->>'origemId','')::uuid, nullif(p_d->>'destinoId','')::uuid, v_al, v_av,
      v.combustivel, v_preco, case when v_preco > 0 then round(v_v / v_preco, 2) end, a, p_por)
  returning id into v_id;
  if v_grava then
    update comb_postos set lat = round(v_lat::numeric, 6), lng = round(v_lng::numeric, 6), gps_em = now(), gps_abastecimento = v_id,
           gps_por = (select nome from comb_motoristas where id = p_mot) where id = v_posto;
  end if;
  perform comb_recalcular_km(v.id);
  return jsonb_build_object('status','ok','id',v_id,'alertas',to_jsonb(a),'litros_estimados', case when v_preco > 0 then round(v_v / v_preco, 2) end);
exception
  when unique_violation then   -- o mesmo envio chegou duas vezes ao mesmo tempo
    select id into v_id from comb_abastecimentos where id_cliente = v_cli;
    if v_id is null then raise; end if;
    return jsonb_build_object('status','ok','id',v_id,'duplicado',true,'alertas','[]'::jsonb);
end $$;

create or replace function comb_registrar4(p_token text, p_dados jsonb, p_fotos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_mot uuid; v_quando timestamptz := now(); d timestamptz := (p_dados->>'dataHora')::timestamptz; a text[] := '{}'; v_vei uuid := (p_dados->>'veiculoId')::uuid; v_id bigint;
begin
  v_mot := comb_motorista_do_token(p_token);
  if v_mot is null then return jsonb_build_object('status', 'sem_sessao'); end if;
  if nullif(p_dados->>'idCliente','') is not null then
    select id into v_id from comb_abastecimentos where id_cliente = (p_dados->>'idCliente')::uuid;
    if v_id is not null then return jsonb_build_object('status','ok','id',v_id,'duplicado',true,'alertas','[]'::jsonb); end if;
  end if;
  if d is not null then
    if d between now() - interval '72 hours' and now() + interval '5 minutes' then v_quando := least(d, now());
    else a := a || 'DATA_HORA_SUSPEITA'::text; end if;
  end if;
  -- vale quem estava no veículo na hora do abastecimento (registro feito sem internet)
  if not exists (select 1 from comb_vinculos_historico where veiculo_id = v_vei and motorista_id = v_mot
                  and inicio <= v_quando + interval '5 minutes' and (fim is null or fim > v_quando)) then
    if exists (select 1 from comb_vinculos where veiculo_id = v_vei and motorista_id = v_mot) then
      if not 'DATA_HORA_SUSPEITA' = any(a) then a := a || 'DATA_HORA_SUSPEITA'::text; end if;
    else return jsonb_build_object('status','erro','mensagem','Este veículo não está mais vinculado a você. Confirme o veículo novamente.'); end if;
  end if;
  return comb_inserir(v_mot, p_dados, p_fotos, null, v_quando, a);
end $$;

-- escritório: o servidor confere o login e informa quem é (p_usuario)
create or replace function comb_lancar(p_usuario uuid, p_motorista uuid, p_dados jsonb, p_fotos jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d timestamptz := (p_dados->>'dataHora')::timestamptz;
begin
  if not exists (select 1 from comb_conferentes where user_id = p_usuario and ativo) then return jsonb_build_object('status','erro','mensagem','Sem permissão para lançar.'); end if;
  if not exists (select 1 from comb_motoristas where id = p_motorista) then return jsonb_build_object('status','erro','mensagem','Escolha o motorista.'); end if;
  if d is null then return jsonb_build_object('status','erro','mensagem','Informe a data e a hora.'); end if;
  if d > now() + interval '1 minute' then return jsonb_build_object('status','erro','mensagem','A data e a hora não podem ser no futuro.'); end if;
  return comb_inserir(p_motorista, p_dados, p_fotos, p_usuario, d, '{}');
end $$;

-- ---------------------------------------------------------------- conferência
create or replace function comb_conferir4(p_id bigint, p_acao text, p_dados jsonb default '{}', p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a comb_abastecimentos; g comb_postos; p comb_postos; v_quem text; v_op text := nullif(p_dados->>'gps','');
  L numeric := round((p_dados->>'litros')::numeric, 2); V numeric := round((p_dados->>'valor')::numeric, 2); K numeric := round((p_dados->>'km')::numeric, 2);
  AL numeric := round((p_dados->>'arlaLitros')::numeric, 2); AV numeric := round((p_dados->>'arlaValor')::numeric, 2);
  v_sis text := nullif(p_dados->>'sistema',''); v_nome text; aj jsonb := '[]'; al2 text[]; v_ant numeric; v_kml numeric; v_salto int; v_ponto jsonb;
begin
  if not comb_eh_conferente() then raise exception 'Sem permissão de conferente'; end if;
  if p_acao not in ('aprovado','recusado') then raise exception 'Ação inválida'; end if;
  select nome into v_quem from comb_conferentes where user_id = auth.uid();
  select * into a from comb_abastecimentos where id = p_id for update;
  if a.id is null then return jsonb_build_object('status','erro','mensagem','Registro não encontrado.'); end if;
  if a.status <> 'pendente' then return jsonb_build_object('status','erro','mensagem','Registro não está pendente.'); end if;

  if p_acao = 'recusado' then
    if coalesce(trim(p_obs),'') = '' then return jsonb_build_object('status','erro','mensagem','Escreva o motivo.'); end if;
    update comb_abastecimentos set status = 'recusado', obs_conferente = trim(p_obs), conferido_por = auth.uid(), conferido_em = now() where id = p_id;
    if a.gravou_gps then   -- o ponto veio deste registro: apaga
      update comb_postos set lat = null, lng = null, gps_em = null, gps_por = null, gps_abastecimento = null where id = a.posto_id and gps_abastecimento = a.id;
    end if;
    perform comb_recalcular_km(a.veiculo_id);
    return jsonb_build_object('status','ok');
  end if;

  if a.lancado_por = auth.uid() then return jsonb_build_object('status','erro','mensagem','Você lançou este abastecimento. Outra pessoa precisa aprovar.'); end if;
  if coalesce(L,0) <= 0 or coalesce(V,0) <= 0 or coalesce(K,0) <= 0 or (a.arla_litros is not null and (coalesce(AL,0) <= 0 or coalesce(AV,0) <= 0)) then
    return jsonb_build_object('status','erro','mensagem','Litros, valor e KM precisam ser maiores que zero.'); end if;
  if L > 1000 or coalesce(AL,0) > 1000 then return jsonb_build_object('status','erro','mensagem','Acima de 1000 litros não é aceito.'); end if;
  if a.gps_reclamado is not null then
    if v_op is null or v_op not in ('gps','dois','motorista','nada') then return jsonb_build_object('status','erro','mensagem','Escolha o que aconteceu com o GPS.'); end if;
    select * into g from comb_postos where id = a.gps_reclamado for update;
  else v_op := null; end if;

  al2 := a.alertas;
  if v_op = 'motorista' then
    a.posto_id := g.id; v_sis := g.sistema_abastecimento; a.preco_tabela := comb_preco_ultimo(g.id, a.combustivel);
  elsif a.posto_id is null then
    if nullif(p_dados->>'postoId','') is not null then
      select * into p from comb_postos where id = (p_dados->>'postoId')::uuid for update;
      if p.id is null then return jsonb_build_object('status','erro','mensagem','Posto não encontrado.'); end if;
    else
      v_nome := trim(coalesce(nullif(trim(p_dados->>'postoNome'),''), a.posto_informado));
      if length(coalesce(v_nome,'')) < 3 then return jsonb_build_object('status','erro','mensagem','Escreva o nome do posto.'); end if;
      if exists (select 1 from comb_postos where lower(nome) = lower(v_nome)) then return jsonb_build_object('status','erro','mensagem','Este posto já está no cadastro. Escolha na lista.'); end if;
      if v_sis is null then return jsonb_build_object('status','erro','mensagem','Escolha CTF ou Boleto.'); end if;
      insert into comb_postos (nome, sistema_abastecimento) values (v_nome, v_sis) returning * into p;
    end if;
    if g.id is null and p.lat is null and a.lat is not null and coalesce(a.precisao_m, 999) <= 150 then
      update comb_postos set lat = round(a.lat::numeric,6), lng = round(a.lng::numeric,6), gps_em = now(), gps_abastecimento = a.id,
             gps_por = (select nome from comb_motoristas where id = a.motorista_id) where id = p.id;
    end if;
    a.posto_id := p.id; a.preco_tabela := comb_preco_ultimo(p.id, a.combustivel);
  end if;
  al2 := array_remove(array_remove(al2, 'POSTO_FORA_LISTA'), 'GPS_RECLAMADO');
  if v_sis is null then select sistema_abastecimento into v_sis from comb_postos where id = a.posto_id; end if;

  if g.id is not null and v_op in ('gps','dois') and a.lat is not null then
    select * into p from comb_postos where id = a.posto_id for update;
    v_ponto := jsonb_build_object('em', now(), 'por', v_quem, 'abastecimento', a.id, 'motivo', v_op);
    if v_op = 'gps' then
      update comb_postos set gps_historico = gps_historico || (v_ponto || jsonb_build_object('antes', jsonb_build_object('lat',lat,'lng',lng,'gps_em',gps_em,'gps_por',gps_por))),
             lat = null, lng = null, gps_em = null, gps_por = null, gps_abastecimento = null where id = g.id;
    end if;
    update comb_postos set gps_historico = gps_historico || (v_ponto || jsonb_build_object('antes', case when lat is not null then jsonb_build_object('lat',lat,'lng',lng,'gps_em',gps_em,'gps_por',gps_por) end)),
           lat = round(a.lat::numeric,6), lng = round(a.lng::numeric,6), gps_em = now(), gps_por = 'conferente ' || v_quem, gps_abastecimento = a.id where id = p.id;
    -- a mesma reclamação de outros motoristas já fica resolvida
    update comb_abastecimentos set gps_reclamado = null, alertas = array_remove(alertas, 'GPS_RECLAMADO')
     where id <> a.id and status = 'pendente' and gps_reclamado = g.id and posto_id = p.id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('campo', c, 'de', de, 'para', para)), '[]') into aj
    from (values ('Litros', a.litros_informado, L), ('Valor', a.valor_informado, V), ('KM', a.km, K), ('Litros de ARLA', a.arla_litros, AL), ('Valor do ARLA', a.arla_valor, AV)) t(c, de, para)
   where de is not null and de <> para;

  if K <> a.km then
    select salto_km_alerta into v_salto from comb_config where id = 1;
    al2 := array_remove(array_remove(al2, 'KM_SALTO_ALTO'), 'KM_MENOR_QUE_ANTERIOR');
    if K <= a.km_anterior then al2 := al2 || 'KM_MENOR_QUE_ANTERIOR'::text; elsif a.km_anterior > 0 and K - a.km_anterior > v_salto then al2 := al2 || 'KM_SALTO_ALTO'::text; end if;
  end if;
  if a.preco_tabela > 0 and V / L > a.preco_tabela * 1.1 then al2 := array_remove(al2, 'PRECO_DIGITADO_ACIMA_TABELA') || 'PRECO_ACIMA_TABELA'::text;
  else al2 := array_remove(al2, 'PRECO_DIGITADO_ACIMA_TABELA'); end if;

  if not coalesce((p_dados->>'foraConsumo')::boolean, false) then
    select km into v_ant from comb_v_planilha where veiculo_id = a.veiculo_id and quando < a.data_hora and status = 'aprovado' and km is not null
       and item not in ('arla','outros') and not fora_consumo order by quando desc limit 1;
    if v_ant is not null and K > v_ant and (K - v_ant) / L < 10000 then v_kml := round((K - v_ant) / L, 2); end if;
  end if;

  update comb_abastecimentos set status = 'aprovado', posto_id = a.posto_id, sistema = v_sis, litros = L, valor = V, km = K, preco_litro = round(V / L, 3),
         arla_litros = case when a.arla_litros is not null then AL end, arla_valor = case when a.arla_litros is not null then AV end,
         preco_tabela = a.preco_tabela, kml = v_kml, alertas = al2, ajustes = aj, gps_resolvido = v_op,
         fora_consumo = coalesce((p_dados->>'foraConsumo')::boolean, false),
         obs_conferente = nullif(trim(p_obs),''), conferido_por = auth.uid(), conferido_em = now() where id = p_id;
  perform comb_recalcular_km(a.veiculo_id);
  return jsonb_build_object('status','ok','preco_litro', round(V / L, 3), 'kml', v_kml);
end $$;

-- ---------------------------------------------------------------- financeiro
create or replace function comb_marcar_envio(p_sistema text, p_venc date, p_ids text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not comb_eh_admin() then raise exception 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.'; end if;
  insert into comb_envios (sistema, venc, ids, por) values (p_sistema, p_venc, p_ids, (select nome from comb_conferentes where user_id = auth.uid()))
  on conflict (sistema, venc) do update set em = now(), por = excluded.por,
     ids = array(select distinct unnest(comb_envios.ids || excluded.ids));
end $$;
create or replace function comb_desfazer_envio(p_sistema text, p_venc date) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not comb_eh_admin() then raise exception 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.'; end if;
  delete from comb_envios where sistema = p_sistema and venc = p_venc;
end $$;

-- vínculos: só o Administrativo (mesma função do 0005, com a trava nova)
do $$ declare s text; begin
  select pg_get_functiondef('comb_vincular_admin(uuid,uuid)'::regprocedure) into s;
  execute replace(s, 'if not comb_eh_conferente() then raise exception ''Sem permissão''', 'if not comb_eh_admin() then raise exception ''Sem permissão''');
end $$;

-- ---------------------------------------------------------------- acesso (RLS)
do $$ declare t text; r record; begin
  foreach t in array array['comb_centros_custo','comb_municipios','comb_importados','comb_envios'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists %I on %I', t || '_ver', t);
    execute format('create policy %I on %I for select to authenticated using (%s)', t || '_ver', t,
                   case when t = 'comb_envios' then 'comb_eh_admin()' else 'comb_eh_conferente()' end);
  end loop;
  -- cadastros: o Conferente só lê; quem altera é o Administrativo
  for r in select policyname, tablename from pg_policies where schemaname = 'public' and policyname like 'comb\_%\_conf\_write' loop
    execute format('drop policy %I on %I', r.policyname, r.tablename);
  end loop;
  foreach t in array array['comb_motoristas','comb_veiculos','comb_postos','comb_precos','comb_config','comb_centros_custo','comb_municipios'] loop
    execute format('drop policy if exists %I on %I', t || '_adm_inclui', t);
    execute format('drop policy if exists %I on %I', t || '_adm_altera', t);
    execute format('create policy %I on %I for insert to authenticated with check (comb_eh_admin())', t || '_adm_inclui', t);
    execute format('create policy %I on %I for update to authenticated using (comb_eh_admin()) with check (comb_eh_admin())', t || '_adm_altera', t);
  end loop;
end $$;
grant select on comb_centros_custo, comb_municipios, comb_importados, comb_envios, comb_v_abastecimentos, comb_v_planilha to authenticated;
grant insert, update on comb_centros_custo, comb_municipios to authenticated;
grant all on comb_centros_custo, comb_municipios, comb_importados, comb_envios, comb_v_abastecimentos, comb_v_planilha to service_role;
grant usage, select on all sequences in schema public to service_role;
revoke all on comb_centros_custo, comb_municipios, comb_importados, comb_envios, comb_v_abastecimentos, comb_v_planilha from anon;

do $$ declare f text; begin
  foreach f in array array['comb_alertas_auto(uuid,uuid,numeric,numeric,numeric,uuid,float8,float8,timestamptz,bigint)','comb_inserir(uuid,jsonb,jsonb,uuid,timestamptz,text[])','comb_registrar4(text,jsonb,jsonb)','comb_lancar(uuid,uuid,jsonb,jsonb)',
      'comb_postos_lista(float8,float8,text)','comb_preco_ultimo(uuid,text)','comb_municipios_lista()','comb_sessao(text)','comb_veiculos_lista(text)',
      'comb_postos_proximos(text,float8,float8)','comb_recalcular_km(uuid)','comb_trg_ultimo_admin()','comb_trg_repetido()'] loop
    execute 'revoke all on function ' || f || ' from public, anon, authenticated';
    execute 'grant execute on function ' || f || ' to service_role';
  end loop;
  foreach f in array array['comb_eh_admin()','comb_eh_conferente()','comb_conferir4(bigint,text,jsonb,text)','comb_marcar_envio(text,date,text[])','comb_desfazer_envio(text,date)',
      'comb_distancia_m(float8,float8,float8,float8)','comb_limpa_nf(text)','comb_km_confiavel(text,text[])','comb_vincular_admin(uuid,uuid)'] loop
    execute 'revoke all on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated, service_role';
  end loop;
end $$;

commit;
notify pgrst, 'reload schema';
