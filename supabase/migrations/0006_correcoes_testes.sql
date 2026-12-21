-- =====================================================================
-- Grupo Arizona — Controle de Combustível
-- 0006 (21/12/2026): correções encontradas nos testes com dados simulados.
--   1. Abastecimento feito SEM INTERNET com o vínculo válido era recusado se o
--      vínculo mudasse antes do envio (e o celular apagava o registro da fila).
--      Agora vale o vínculo do motorista NA HORA do abastecimento. Se ele está no
--      veículo agora mas a hora informada é de antes do vínculo, aceita com DATA_HORA_SUSPEITA.
--   2. Registro sem internet que chega depois de um mais novo do mesmo veículo
--      acusava "KM menor" à toa. Agora o KM é comparado com o abastecimento
--      anterior e com o seguinte, pela data/hora.
--   3. KM digitado errado (a mais) deixava o KM atual do veículo inflado mesmo
--      depois de recusado ou corrigido. Agora o KM atual é recalculado.
--   4. Os alertas não eram refeitos quando o motorista corrigia o registro.
--   5. Veículo desativado recebia abastecimento sem aviso: novo alerta VEICULO_INATIVO.
-- Mesmas funções e assinaturas: compatível com a versão anterior do site.
-- Não apaga dados. Seguro rodar mais de uma vez.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Alertas automáticos (usados no envio e na correção)
-- ---------------------------------------------------------------------
create or replace function comb_alertas_auto(
  p_veiculo uuid, p_motorista uuid, p_km int, p_valor int, p_litros int,
  p_posto uuid, p_lat float8, p_lng float8, p_quando timestamptz, p_ignorar bigint default null)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  cfg comb_config; v comb_veiculos; p comb_postos;
  v_preco numeric; v_dist int; v_ant record; v_prox record; v_base int;
  a text[] := '{}'; v_troca timestamptz;
begin
  select * into cfg from comb_config where id = 1;
  select * into v from comb_veiculos where id = p_veiculo;

  -- abastecimentos vizinhos do mesmo veículo, pela data/hora (recusados não contam)
  select km, data_hora into v_ant from comb_abastecimentos
   where veiculo_id = p_veiculo and status <> 'recusado' and data_hora < p_quando
     and id is distinct from p_ignorar
   order by data_hora desc limit 1;
  select km, data_hora into v_prox from comb_abastecimentos
   where veiculo_id = p_veiculo and status <> 'recusado' and data_hora > p_quando
     and id is distinct from p_ignorar
   order by data_hora asc limit 1;
  -- base: KM anterior; se este é o mais recente, vale também o KM atual do cadastro
  v_base := case when v_prox.km is null then greatest(v.km_atual, coalesce(v_ant.km, 0))
                 else coalesce(v_ant.km, 0) end;

  if not v.ativo then a := array_append(a, 'VEICULO_INATIVO'); end if;

  -- posto, distância e preço
  if p_posto is not null then
    select * into p from comb_postos where id = p_posto;
    v_preco := comb_preco_vigente(p_posto, v.combustivel, p_quando);
    if p_lat is not null and p.lat is not null then
      v_dist := comb_distancia_m(p_lat, p_lng, p.lat, p.lng);
      if v_dist > p.raio_m then a := array_append(a, 'GPS_LONGE_POSTO'); end if;
    end if;
    if v_preco is null then a := array_append(a, 'POSTO_SEM_PRECO'); end if;
  else
    a := array_append(a, 'POSTO_FORA_LISTA');
  end if;
  if p_lat is null then a := array_append(a, 'SEM_GPS'); end if;

  -- KM
  if p_km <= v_base or (v_prox.km is not null and p_km >= v_prox.km) then
    a := array_append(a, 'KM_MENOR_QUE_ANTERIOR');
  elsif v_base > 0 and p_km - v_base > cfg.salto_km_alerta then
    a := array_append(a, 'KM_SALTO_ALTO');
  end if;

  -- intervalo curto (antes ou depois)
  if (v_ant.data_hora is not null and v_ant.data_hora > p_quando - make_interval(hours => cfg.intervalo_min_horas))
     or (v_prox.data_hora is not null and v_prox.data_hora < p_quando + make_interval(hours => cfg.intervalo_min_horas)) then
    a := array_append(a, 'INTERVALO_CURTO');
  end if;

  -- tanque e preço digitado
  if p_valor > v.tanque_litros * coalesce(v_preco, 8) * (1 + cfg.margem_valor_pct / 100) then
    a := array_append(a, 'VALOR_ACIMA_TANQUE');
  end if;
  if p_litros is not null and p_litros > v.tanque_litros * 1.05 then
    a := array_append(a, 'LITROS_ACIMA_TANQUE');
  end if;
  if v_preco is not null and coalesce(p_litros, 0) > 0 and (p_valor::numeric / p_litros) > v_preco * 1.05 then
    a := array_append(a, 'PRECO_DIGITADO_ACIMA_TABELA');
  end if;

  -- assumiu o veículo de outro motorista nas 24 h antes do abastecimento
  select max(h.inicio) into v_troca from comb_vinculos_historico h
   where h.veiculo_id = p_veiculo and h.motorista_id = p_motorista
     and h.inicio <= p_quando and (h.fim is null or h.fim > p_quando)
     and h.inicio > p_quando - interval '24 hours'
     and exists (select 1 from comb_vinculos_historico h2
                  where h2.veiculo_id = p_veiculo and h2.motorista_id <> p_motorista
                    and h2.encerrado_por = 'outro_motorista' and h2.fim = h.inicio);
  if v_troca is not null then a := array_append(a, 'VEICULO_TROCADO_HOJE'); end if;

  if exists (select 1 from comb_motoristas where id = p_motorista and cnh_validade < (p_quando at time zone 'America/Belem')::date) then
    a := array_append(a, 'CNH_VENCIDA');
  end if;

  return jsonb_build_object('alertas', to_jsonb(a), 'preco', v_preco, 'dist', v_dist, 'km_anterior', v_base);
end $$;

-- ---------------------------------------------------------------------
-- KM atual do veículo = maior entre o KM inicial e os abastecimentos não recusados
-- ---------------------------------------------------------------------
create or replace function comb_recalcular_km(p_veiculo uuid) returns void
language plpgsql security definer set search_path = public as $$
declare v_inicial int;
begin
  -- o 1º abastecimento do veículo guardou o KM que estava no cadastro (km_anterior)
  select km_anterior into v_inicial from comb_abastecimentos where veiculo_id = p_veiculo order by id limit 1;
  if not found then return; end if;
  update comb_veiculos set km_atual = greatest(coalesce(v_inicial, 0),
           coalesce((select max(km) from comb_abastecimentos where veiculo_id = p_veiculo and status <> 'recusado'), 0))
   where id = p_veiculo;
end $$;

create or replace function comb_trg_recalcular_km() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (new.status = 'recusado' and old.status <> 'recusado') or new.km < old.km then
    perform comb_recalcular_km(new.veiculo_id);
  end if;
  return new;
end $$;

drop trigger if exists comb_ab_recalcular_km on comb_abastecimentos;
create trigger comb_ab_recalcular_km after update of status, km on comb_abastecimentos
  for each row execute function comb_trg_recalcular_km();

-- ---------------------------------------------------------------------
-- Registrar abastecimento (mesma assinatura do 0003)
-- ---------------------------------------------------------------------
create or replace function comb_registrar(
  p_token text, p_veiculo uuid, p_km int, p_valor int, p_litros int,
  p_posto uuid, p_posto_informado text, p_posto_sugerido_gps boolean,
  p_lat float8, p_lng float8, p_precisao int, p_foto_path text,
  p_data_hora timestamptz default null,
  p_id_cliente uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_mot uuid; v comb_veiculos; r jsonb; v_alertas text[] := '{}';
  v_id bigint; v_quando timestamptz := now(); v_preco numeric;
begin
  v_mot := comb_motorista_do_token(p_token);
  if v_mot is null then return jsonb_build_object('status', 'sem_sessao'); end if;

  -- reenvio do mesmo abastecimento: devolve o que já existe
  if p_id_cliente is not null then
    select id into v_id from comb_abastecimentos where id_cliente = p_id_cliente;
    if v_id is not null then
      return jsonb_build_object('status', 'ok', 'id', v_id, 'duplicado', true, 'alertas', '[]'::jsonb);
    end if;
  end if;

  -- hora do celular (registro sem internet): aceita até 72 h atrás
  if p_data_hora is not null then
    if p_data_hora between now() - interval '72 hours' and now() + interval '5 minutes' then
      v_quando := least(p_data_hora, now());
    else
      v_alertas := array_append(v_alertas, 'DATA_HORA_SUSPEITA');
    end if;
  end if;

  -- o motorista precisava estar no veículo NA HORA do abastecimento
  -- (folga de 5 min no início: relógio do celular atrasado logo depois de assumir o veículo)
  if not exists (select 1 from comb_vinculos_historico
                  where veiculo_id = p_veiculo and motorista_id = v_mot
                    and inicio <= v_quando + interval '5 minutes' and (fim is null or fim > v_quando)) then
    if exists (select 1 from comb_vinculos where veiculo_id = p_veiculo and motorista_id = v_mot) then
      -- está no veículo agora, mas a hora informada é de antes do vínculo: aceita (não perde o
      -- registro) e avisa o conferente
      if not 'DATA_HORA_SUSPEITA' = any(v_alertas) then v_alertas := array_append(v_alertas, 'DATA_HORA_SUSPEITA'); end if;
    else
      return jsonb_build_object('status', 'erro', 'mensagem', 'Este veículo não está mais vinculado a você. Confirme o veículo novamente.');
    end if;
  end if;
  if p_km is null or p_km <= 0 or p_valor is null or p_valor <= 0 or p_litros is null or p_litros <= 0 then
    return jsonb_build_object('status', 'erro', 'mensagem', 'Informe KM, litros e valor.');
  end if;
  if p_posto is null and coalesce(trim(p_posto_informado), '') = '' then
    return jsonb_build_object('status', 'erro', 'mensagem', 'Informe o posto.');
  end if;
  if coalesce(p_foto_path, '') = '' then
    return jsonb_build_object('status', 'erro', 'mensagem', 'A foto da bomba é obrigatória.');
  end if;

  select * into v from comb_veiculos where id = p_veiculo for update;
  r := comb_alertas_auto(p_veiculo, v_mot, p_km, p_valor, p_litros, p_posto, p_lat, p_lng, v_quando);
  v_alertas := v_alertas || array(select jsonb_array_elements_text(r->'alertas'));
  v_preco := (r->>'preco')::numeric;

  insert into comb_abastecimentos (id_cliente, data_hora, motorista_id, veiculo_id, km, valor_informado, litros_informado,
      posto_id, posto_informado, posto_sugerido_gps, lat, lng, precisao_m, distancia_posto_m, foto_path, combustivel,
      preco_tabela, litros_estimados, km_anterior, alertas)
  values (p_id_cliente, v_quando, v_mot, p_veiculo, p_km, p_valor, p_litros,
      p_posto, nullif(trim(p_posto_informado), ''), coalesce(p_posto_sugerido_gps, false), p_lat, p_lng, p_precisao,
      (r->>'dist')::int, p_foto_path, v.combustivel,
      v_preco, case when v_preco > 0 then round(p_valor / v_preco, 2) end, (r->>'km_anterior')::int, v_alertas)
  returning id into v_id;

  if p_km > v.km_atual then update comb_veiculos set km_atual = p_km where id = p_veiculo; end if;

  return jsonb_build_object('status', 'ok', 'id', v_id, 'alertas', to_jsonb(v_alertas),
    'litros_estimados', case when v_preco > 0 then round(p_valor / v_preco, 2) end);
end $$;

-- ---------------------------------------------------------------------
-- Correção pelo motorista (mesma assinatura do 0002): refaz KM atual e alertas
-- ---------------------------------------------------------------------
create or replace function comb_corrigir(p_token text, p_id bigint, p_km int, p_valor int, p_litros int, p_foto_path text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_mot uuid; a comb_abastecimentos; r jsonb; v_alertas text[];
begin
  v_mot := comb_motorista_do_token(p_token);
  if v_mot is null then return jsonb_build_object('status', 'sem_sessao'); end if;
  select * into a from comb_abastecimentos where id = p_id and motorista_id = v_mot for update;
  if a.id is null or a.status <> 'correcao' then
    return jsonb_build_object('status', 'erro', 'mensagem', 'Registro não está aguardando correção.');
  end if;
  if (p_km is not null and p_km <= 0) or (p_valor is not null and p_valor <= 0) or (p_litros is not null and p_litros <= 0) then
    return jsonb_build_object('status', 'erro', 'mensagem', 'KM, litros e valor precisam ser maiores que zero.');
  end if;

  update comb_abastecimentos set
    historico = historico || jsonb_build_object('em', now(), 'acao', 'corrigido_pelo_motorista',
                  'antes', jsonb_build_object('km', a.km, 'valor', a.valor_informado, 'litros', a.litros_informado, 'foto', a.foto_path)),
    km = coalesce(p_km, km), valor_informado = coalesce(p_valor, valor_informado),
    litros_informado = coalesce(p_litros, litros_informado),
    foto_path = coalesce(nullif(p_foto_path, ''), foto_path),
    litros_estimados = case when preco_tabela > 0 then round(coalesce(p_valor, valor_informado) / preco_tabela, 2) end,
    status = 'pendente'
  where id = p_id
  returning * into a;

  -- refaz os alertas com os valores novos (mantém o de data/hora suspeita, que depende da hora do envio)
  r := comb_alertas_auto(a.veiculo_id, a.motorista_id, a.km, a.valor_informado, a.litros_informado,
                         a.posto_id, a.lat, a.lng, a.data_hora, a.id);
  v_alertas := array(select jsonb_array_elements_text(r->'alertas'));
  if 'DATA_HORA_SUSPEITA' = any(a.alertas) then v_alertas := array_prepend('DATA_HORA_SUSPEITA', v_alertas); end if;
  update comb_abastecimentos set alertas = v_alertas, km_anterior = (r->>'km_anterior')::int where id = p_id;

  -- KM atual do veículo, depois dos alertas (o gatilho já cuidou de KM corrigido para menos)
  update comb_veiculos set km_atual = greatest(km_atual, a.km) where id = a.veiculo_id;

  return jsonb_build_object('status', 'ok', 'alertas', to_jsonb(v_alertas));
end $$;

-- ---------------------------------------------------------------------
-- Permissões: funções internas fechadas; as do motorista só pelo servidor
-- ---------------------------------------------------------------------
revoke all on function comb_alertas_auto(uuid,uuid,integer,integer,integer,uuid,double precision,double precision,timestamptz,bigint) from public, anon, authenticated;
revoke all on function comb_recalcular_km(uuid) from public, anon, authenticated;
revoke all on function comb_trg_recalcular_km() from public, anon, authenticated;
grant execute on function comb_alertas_auto(uuid,uuid,integer,integer,integer,uuid,double precision,double precision,timestamptz,bigint) to service_role;
grant execute on function comb_recalcular_km(uuid) to service_role;
revoke all on function comb_registrar(text,uuid,integer,integer,integer,uuid,text,boolean,double precision,double precision,integer,text,timestamptz,uuid) from public, anon, authenticated;
grant execute on function comb_registrar(text,uuid,integer,integer,integer,uuid,text,boolean,double precision,double precision,integer,text,timestamptz,uuid) to service_role;
revoke all on function comb_corrigir(text,bigint,integer,integer,integer,text) from public, anon, authenticated;
grant execute on function comb_corrigir(text,bigint,integer,integer,integer,text) to service_role;
