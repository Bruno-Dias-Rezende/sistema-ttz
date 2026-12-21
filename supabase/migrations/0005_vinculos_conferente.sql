-- =====================================================================
-- Grupo Arizona — Controle de Combustível
-- 0005 (21/12/2026): o conferente define o vínculo motorista × veículo.
--   * Aba "Vínculos" na conferência: ver quem está com cada veículo,
--     vincular, trocar ou desvincular.
--   * Mesmo fluxo do app: encerra os vínculos anteriores (do veículo e do
--     motorista), grava o histórico (usado nas Multas) e um evento em
--     "Celulares e trocas". O app do motorista passa a mostrar o veículo novo.
--   * Guarda quem fez a mudança (definido_por / encerrado_por_usuario).
-- Compatível com a versão anterior do site. Seguro rodar mais de uma vez.
-- =====================================================================

alter table comb_vinculos_historico add column if not exists definido_por text;          -- usuário do conferente (origem = admin)
alter table comb_vinculos_historico add column if not exists encerrado_por_usuario text; -- usuário do conferente que encerrou

-- p_motorista = null → só desvincula o veículo
create or replace function comb_vincular_admin(p_veiculo uuid, p_motorista uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_quem text; v_outro uuid; v_antigo uuid;
begin
  if not comb_eh_conferente() then raise exception 'Sem permissão'; end if;
  v_quem := split_part(coalesce(auth.jwt() ->> 'email', ''), '@', 1);

  if not exists (select 1 from comb_veiculos where id = p_veiculo and ativo) then
    return jsonb_build_object('status', 'erro', 'mensagem', 'Veículo não encontrado ou inativo.');
  end if;
  if p_motorista is not null and not exists (select 1 from comb_motoristas where id = p_motorista and ativo) then
    return jsonb_build_object('status', 'erro', 'mensagem', 'Motorista não encontrado ou inativo.');
  end if;

  perform 1 from comb_vinculos where veiculo_id = p_veiculo or motorista_id = p_motorista for update;

  select motorista_id into v_outro from comb_vinculos where veiculo_id = p_veiculo;
  if v_outro is not distinct from p_motorista then
    return jsonb_build_object('status', 'ok', 'mudou', false);
  end if;
  if p_motorista is not null then
    select veiculo_id into v_antigo from comb_vinculos where motorista_id = p_motorista;
  end if;

  -- encerra quem estava no veículo
  if v_outro is not null then
    update comb_vinculos_historico set fim = now(), encerrado_por = 'admin', encerrado_por_usuario = v_quem
     where veiculo_id = p_veiculo and motorista_id = v_outro and fim is null;
    delete from comb_vinculos where veiculo_id = p_veiculo;
  end if;
  -- encerra o veículo antigo do motorista (ele só fica com um)
  if v_antigo is not null then
    update comb_vinculos_historico set fim = now(), encerrado_por = 'admin', encerrado_por_usuario = v_quem
     where veiculo_id = v_antigo and motorista_id = p_motorista and fim is null;
    delete from comb_vinculos where motorista_id = p_motorista;
  end if;

  if p_motorista is not null then
    insert into comb_vinculos (veiculo_id, motorista_id) values (p_veiculo, p_motorista);
    insert into comb_vinculos_historico (veiculo_id, motorista_id, origem, definido_por)
    values (p_veiculo, p_motorista, 'admin', v_quem);
  end if;

  insert into comb_eventos (tipo, motorista_id, veiculo_id, detalhe)
  values (case when p_motorista is null then 'desvinculo_admin' else 'vinculo_admin' end,
          coalesce(p_motorista, v_outro), p_veiculo,
          jsonb_build_object('por', v_quem, 'motorista_anterior', v_outro, 'veiculo_anterior', v_antigo,
                             'motorista_anterior_nome', (select nome from comb_motoristas where id = v_outro)));

  return jsonb_build_object('status', 'ok', 'mudou', true);
end $$;

revoke all on function comb_vincular_admin(uuid, uuid) from public, anon;
grant execute on function comb_vincular_admin(uuid, uuid) to authenticated;
