-- 0011 (bloco 15): galão e Castrol 2T fora do tanque; aviso de CNH desligado (31/12/2026)
-- * O motorista (ou o conferente) marca "Não é para o tanque" e escolhe Galão ou Castrol 2T.
--   Só pede litros, valor, posto e a foto da bomba. Não mexe em KM nem em consumo; continua no financeiro.
-- * CNH: a validade continua no cadastro, mas o sistema não avisa. Para ligar um dia:
--   update comb_config set avisar_cnh = true;
-- Precisa da 0008. Só acrescenta; pode rodar mais de uma vez.
begin;
alter table comb_abastecimentos add column if not exists avulso text check (avulso in ('galao','castrol'));
alter table comb_config add column if not exists avisar_cnh boolean not null default false;

-- vale para qualquer caminho de gravação, inclusive o site anterior
create or replace function comb_trg_sem_cnh() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if 'CNH_VENCIDA' = any(new.alertas) and not (select avisar_cnh from comb_config where id = 1) then new.alertas := array_remove(new.alertas, 'CNH_VENCIDA'); end if;
  return new;
end $$;
drop trigger if exists comb_ab_sem_cnh on comb_abastecimentos;
create trigger comb_ab_sem_cnh before insert or update of alertas on comb_abastecimentos for each row execute function comb_trg_sem_cnh();
update comb_abastecimentos set alertas = array_remove(alertas, 'CNH_VENCIDA') where status = 'pendente' and 'CNH_VENCIDA' = any(alertas) and not (select avisar_cnh from comb_config where id = 1);

drop view if exists comb_v_planilha;
drop view if exists comb_v_abastecimentos;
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
       placa, porte, motorista, case when avulso = 'castrol' then 'outros' else combustivel end as item, coalesce(litros, litros_informado)::numeric(12,3) as litros,
       coalesce(valor, valor_informado)::numeric(12,2) as valor_total,
       round(coalesce(valor, valor_informado) / nullif(coalesce(litros, litros_informado), 0), 3) as valor_litro,
       case when avulso is null then km end as km, nf, faturamento, fornecedor, lancamento_financeiro, centro_custo, sis as sistema_abastecimento,
       carga, origem, destino, status, fora_consumo,
       status = 'pendente' and alertas && array['KM_MENOR_QUE_ANTERIOR','KM_SALTO_ALTO'] as km_duvida, avulso
  from ab
union all
select 'a' || id || '-arla', false, null, false, veiculo_id, motorista_id, posto_id, data_hora,
       placa, porte, motorista, 'arla', arla_litros, coalesce(arla_valor, 0), round(arla_valor / nullif(arla_litros, 0), 3),
       km, nf, faturamento, fornecedor, lancamento_financeiro, centro_custo, sis,
       carga, origem, destino, status, false, false, null
  from ab where arla_litros > 0
union all
select case when i.tipo = 'lancamento' then 'h' else 'o' end || i.id, i.tipo <> 'lancamento',
       case i.tipo when 'lancamento' then null when 'partida_real' then 'outubro' else 'ficticio' end, i.tipo = 'partida_chute',
       i.veiculo_id, i.motorista_id, i.posto_id, i.data_hora,
       v.placa, v.porte, m.nome, i.item, i.litros, i.valor, round(i.valor / nullif(i.litros, 0), 3),
       i.km, i.nf, i.faturamento, p.nome, i.lancamento_financeiro, i.centro_custo, i.sistema,
       null, null, null, 'aprovado', i.fora_consumo, false, null
  from comb_importados i join comb_veiculos v on v.id = i.veiculo_id join comb_motoristas m on m.id = i.motorista_id
  left join comb_postos p on p.id = i.posto_id;

create or replace function comb_recalcular_km(p_veiculo uuid) returns void
language sql security definer set search_path = public as $$
  update comb_veiculos v set km_atual = greatest(v.km_base,
         coalesce((select max(km) from comb_abastecimentos where veiculo_id = p_veiculo and avulso is null and comb_km_confiavel(status, alertas)), 0))
   where v.id = p_veiculo
$$;

create or replace function comb_sessao(p_token text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_mot uuid; r jsonb;
begin
  v_mot := comb_motorista_do_token(p_token);
  if v_mot is null then return jsonb_build_object('status', 'sem_sessao'); end if;
  select jsonb_build_object('status', 'ok',
    'motorista', jsonb_build_object('id', m.id, 'nome', m.nome, 'cnh_vencida', m.cnh_validade is not null and m.cnh_validade < current_date and (select avisar_cnh from comb_config where id = 1)),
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

create or replace function comb_inserir(p_mot uuid, p_d jsonb, p_fotos jsonb, p_por uuid, p_quando timestamptz, p_alertas text[])
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  cfg comb_config; v comb_veiculos; p comb_postos; g comb_postos;
  v_km numeric := round((p_d->>'km')::numeric, 2); v_l numeric := round((p_d->>'litros')::numeric, 2); v_v numeric := round((p_d->>'valor')::numeric, 2);
  v_al numeric := round((p_d#>>'{arla,litros}')::numeric, 2); v_av numeric := round((p_d#>>'{arla,valor}')::numeric, 2);
  v_posto uuid := nullif(p_d->>'postoId','')::uuid; v_lat float8 := (p_d->>'lat')::float8; v_lng float8 := (p_d->>'lng')::float8;
  v_prec int := round((p_d->>'precisao')::numeric); v_cli uuid := nullif(p_d->>'idCliente','')::uuid;
  a text[] := coalesce(p_alertas, '{}'); v_id bigint; v_base numeric; v_prox numeric; v_dist int; v_preco numeric; v_grava boolean := false;
  v_avu text := nullif(p_d->>'avulso',''); v_comb text;
begin
  if v_cli is not null then
    select id into v_id from comb_abastecimentos where id_cliente = v_cli;
    if v_id is not null then return jsonb_build_object('status','ok','id',v_id,'duplicado',true,'alertas','[]'::jsonb); end if;
  end if;
  if v_avu is not null and v_avu not in ('galao','castrol') then return jsonb_build_object('status','erro','mensagem','Escolha Galão ou Castrol 2T.'); end if;
  if v_avu is not null then v_al := null; v_av := null;   -- fora do tanque: só litros, valor, posto e foto da bomba
    if coalesce(v_l,0) <= 0 or coalesce(v_v,0) <= 0 then return jsonb_build_object('status','erro','mensagem','Informe litros e valor.'); end if;
  elsif coalesce(v_km,0) <= 0 or coalesce(v_l,0) <= 0 or coalesce(v_v,0) <= 0 then return jsonb_build_object('status','erro','mensagem','Informe KM, litros e valor.'); end if;
  if v_km >= 100000000 or v_v >= 1000000 then return jsonb_build_object('status','erro','mensagem','KM ou valor alto demais. Confira os números.'); end if;
  if v_l > 1000 or coalesce(v_al,0) > 1000 then return jsonb_build_object('status','erro','mensagem','Acima de 1000 litros não é aceito.'); end if;
  if v_avu is null and p_d->'arla' is not null and jsonb_typeof(p_d->'arla') = 'object' and (coalesce(v_al,0) <= 0 or coalesce(v_av,0) <= 0) then
    return jsonb_build_object('status','erro','mensagem','Informe litros e valor do ARLA.'); end if;
  if v_posto is null and length(coalesce(trim(p_d->>'postoInformado'),'')) < 3 then return jsonb_build_object('status','erro','mensagem','Informe o posto.'); end if;
  if v_avu is not null then
    if coalesce(p_fotos->>'bomba','') = '' then return jsonb_build_object('status','erro','mensagem','A foto da bomba é obrigatória.'); end if;
  elsif coalesce(p_fotos->>'bomba','') = '' or coalesce(p_fotos->>'painel','') = '' or coalesce(p_fotos->>'nf','') = '' then
    return jsonb_build_object('status','erro','mensagem','As três fotos são obrigatórias.'); end if;
  if v_avu is null and coalesce(trim(p_d->>'nf'),'') = '' then return jsonb_build_object('status','erro','mensagem','Informe o número da nota.'); end if;

  select * into cfg from comb_config where id = 1;
  select * into v from comb_veiculos where id = (p_d->>'veiculoId')::uuid for update;
  if v.id is null then return jsonb_build_object('status','erro','mensagem','Veículo não encontrado.'); end if;
  if not v.ativo then a := a || 'VEICULO_INATIVO'::text; end if;
  v_comb := case when v_avu = 'galao' and p_d->>'combustivel' in ('diesel_s10','gasolina','etanol') then p_d->>'combustivel' else v.combustivel end;

  if v_posto is null then a := a || 'POSTO_FORA_LISTA'::text;
  else
    select * into p from comb_postos where id = v_posto for update;
    if p.id is null then return jsonb_build_object('status','erro','mensagem','Posto não encontrado.'); end if;
    v_preco := case when v_avu = 'castrol' then null else comb_preco_ultimo(v_posto, v_comb) end;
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
  select greatest(v.km_base, coalesce(max(km), 0)) into v_base from comb_abastecimentos where veiculo_id = v.id and avulso is null and comb_km_confiavel(status, alertas) and data_hora < p_quando;
  select min(km) into v_prox from comb_abastecimentos where veiculo_id = v.id and avulso is null and comb_km_confiavel(status, alertas) and data_hora > p_quando;
  if v_avu is not null then v_km := greatest(v.km_atual, 1);   -- só para o campo não ficar vazio; as telas mostram sem KM
  elsif v_km <= v_base or v_km >= v_prox then a := a || 'KM_MENOR_QUE_ANTERIOR'::text;
  elsif v_base > 0 and v_km - v_base > cfg.salto_km_alerta then a := a || 'KM_SALTO_ALTO'::text; end if;
  if v_avu is null and exists (select 1 from comb_abastecimentos where veiculo_id = v.id and status <> 'recusado' and avulso is null
              and abs(extract(epoch from data_hora - p_quando)) < cfg.intervalo_min_horas * 3600) then a := a || 'INTERVALO_CURTO'::text; end if;
  if v_preco is not null and v_v / v_l > v_preco * 1.1 then a := a || 'PRECO_DIGITADO_ACIMA_TABELA'::text; end if;
  if v_al > 0 and not v.usa_arla then a := a || 'ARLA_VEICULO_SEM_ARLA'::text; end if;
  if p_por is null and exists (select 1 from comb_vinculos_historico h where h.veiculo_id = v.id and h.motorista_id = p_mot
       and h.inicio <= p_quando and (h.fim is null or h.fim > p_quando) and h.inicio > p_quando - interval '24 hours'
       and exists (select 1 from comb_vinculos_historico h2 where h2.veiculo_id = v.id and h2.motorista_id <> p_mot
                     and h2.encerrado_por = 'outro_motorista' and h2.fim = h.inicio)) then a := a || 'VEICULO_TROCADO_HOJE'::text; end if;
  if cfg.avisar_cnh and exists (select 1 from comb_motoristas where id = p_mot and cnh_validade < (p_quando at time zone 'America/Belem')::date) then a := a || 'CNH_VENCIDA'::text; end if;

  insert into comb_abastecimentos (id_cliente, data_hora, motorista_id, veiculo_id, km, km_anterior, valor_informado, litros_informado, preco_litro_informado,
      posto_id, posto_informado, posto_sugerido_gps, lat, lng, precisao_m, distancia_posto_m, gravou_gps, gps_reclamado,
      foto_path, foto_painel_path, foto_nf_path, nf, carga, origem_id, destino_id, arla_litros, arla_valor,
      combustivel, preco_tabela, litros_estimados, alertas, lancado_por, avulso, fora_consumo)
  values (v_cli, p_quando, p_mot, v.id, v_km, v_base, v_v, v_l, round(v_v / v_l, 3),
      v_posto, case when v_posto is null then trim(p_d->>'postoInformado') end, coalesce((p_d->>'postoSugeridoGps')::boolean, false), v_lat, v_lng, v_prec, v_dist, v_grava, g.id,
      p_fotos->>'bomba', p_fotos->>'painel', p_fotos->>'nf', nullif(trim(p_d->>'nf'),''), nullif(p_d->>'carga',''),
      nullif(p_d->>'origemId','')::uuid, nullif(p_d->>'destinoId','')::uuid, v_al, v_av,
      v_comb, v_preco, case when v_preco > 0 then round(v_v / v_preco, 2) end, a, p_por, v_avu, v_avu is not null)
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

create or replace function comb_conferir4(p_id bigint, p_acao text, p_dados jsonb default '{}', p_obs text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  a comb_abastecimentos; g comb_postos; p comb_postos; v_quem text; v_op text := nullif(p_dados->>'gps','');
  L numeric := round((p_dados->>'litros')::numeric, 2); V numeric := round((p_dados->>'valor')::numeric, 2); K numeric := round((p_dados->>'km')::numeric, 2);
  AL numeric := round((p_dados->>'arlaLitros')::numeric, 2); AV numeric := round((p_dados->>'arlaValor')::numeric, 2);
  v_sis text := nullif(p_dados->>'sistema',''); v_nome text; aj jsonb := '[]'; al2 text[]; v_ant numeric; v_kml numeric; v_salto int; v_ponto jsonb;
  v_avu text; v_comb text; v_fora boolean;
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
  -- fora do tanque (galão ou Castrol 2T): sem KM e sem consumo. O site anterior não manda o campo: mantém o que está.
  v_avu := case when p_dados ? 'avulso' then nullif(p_dados->>'avulso','') else a.avulso end;
  if v_avu is not null and v_avu not in ('galao','castrol') then return jsonb_build_object('status','erro','mensagem','Escolha Galão ou Castrol 2T.'); end if;
  v_fora := v_avu is not null or coalesce((p_dados->>'foraConsumo')::boolean, false);
  if v_avu is not null then K := a.km; end if;
  v_comb := case when v_avu = 'galao' and p_dados->>'combustivel' in ('diesel_s10','gasolina','etanol') then p_dados->>'combustivel'
                 when v_avu is null and a.avulso is not null then (select combustivel from comb_veiculos where id = a.veiculo_id) else a.combustivel end;
  if v_comb <> a.combustivel or v_avu is distinct from a.avulso then
    a.combustivel := v_comb; a.preco_tabela := case when v_avu = 'castrol' then null else comb_preco_ultimo(a.posto_id, v_comb) end;
  end if;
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
    from (values ('Litros', a.litros_informado, L), ('Valor', a.valor_informado, V), ('KM', case when a.avulso is null then a.km end, K), ('Litros de ARLA', a.arla_litros, AL), ('Valor do ARLA', a.arla_valor, AV)) t(c, de, para)
   where de is not null and de <> para;

  if v_avu is not null then al2 := array_remove(array_remove(array_remove(al2, 'KM_SALTO_ALTO'), 'KM_MENOR_QUE_ANTERIOR'), 'INTERVALO_CURTO');
  elsif K <> a.km or a.avulso is not null then
    select salto_km_alerta into v_salto from comb_config where id = 1;
    al2 := array_remove(array_remove(al2, 'KM_SALTO_ALTO'), 'KM_MENOR_QUE_ANTERIOR');
    if K <= a.km_anterior then al2 := al2 || 'KM_MENOR_QUE_ANTERIOR'::text; elsif a.km_anterior > 0 and K - a.km_anterior > v_salto then al2 := al2 || 'KM_SALTO_ALTO'::text; end if;
  end if;
  if v_avu = 'castrol' then a.preco_tabela := null; end if;
  if a.preco_tabela > 0 and V / L > a.preco_tabela * 1.1 then al2 := array_remove(al2, 'PRECO_DIGITADO_ACIMA_TABELA') || 'PRECO_ACIMA_TABELA'::text;
  else al2 := array_remove(al2, 'PRECO_DIGITADO_ACIMA_TABELA'); end if;

  if not v_fora then
    select km into v_ant from comb_v_planilha where veiculo_id = a.veiculo_id and quando < a.data_hora and status = 'aprovado' and km is not null
       and item not in ('arla','outros') and not fora_consumo order by quando desc limit 1;
    if v_ant is not null and K > v_ant and (K - v_ant) / L < 10000 then v_kml := round((K - v_ant) / L, 2); end if;
  end if;

  update comb_abastecimentos set status = 'aprovado', posto_id = a.posto_id, sistema = v_sis, litros = L, valor = V, km = K, preco_litro = round(V / L, 3),
         arla_litros = case when a.arla_litros is not null then AL end, arla_valor = case when a.arla_litros is not null then AV end,
         preco_tabela = a.preco_tabela, kml = v_kml, alertas = al2, ajustes = aj, gps_resolvido = v_op,
         fora_consumo = v_fora, avulso = v_avu, combustivel = v_comb,
         obs_conferente = nullif(trim(p_obs),''), conferido_por = auth.uid(), conferido_em = now() where id = p_id;
  perform comb_recalcular_km(a.veiculo_id);
  return jsonb_build_object('status','ok','preco_litro', round(V / L, 3), 'kml', v_kml);
end $$;

grant select on comb_v_abastecimentos, comb_v_planilha to authenticated;
grant all on comb_v_abastecimentos, comb_v_planilha to service_role;
revoke all on comb_v_abastecimentos, comb_v_planilha from anon;
revoke all on function comb_trg_sem_cnh() from public, anon, authenticated;
commit;
notify pgrst, 'reload schema';
