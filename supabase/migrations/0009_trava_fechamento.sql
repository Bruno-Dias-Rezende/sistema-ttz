-- 0009 (bloco 13): trava do fechamento para o financeiro (31/12/2026)
-- * O fechamento só pode ser gerado nos 3 dias que terminam no vencimento (venc. 15: dias 13, 14 e 15).
-- * Antes disso: bloqueado. Depois do vencimento: só com o motivo do atraso, que fica gravado.
-- * O banco confere se os lançamentos são mesmo daquele sistema e daquele período, e se estão aprovados.
-- Só acrescenta; pode rodar mais de uma vez.
begin;
alter table comb_envios add column if not exists motivo text;

-- a data vale pelo relógio do servidor, no horário de São Paulo (não pelo relógio do computador)
create or replace function comb_hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;

create or replace function comb_envio_situacao(p_venc date) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object('hoje', comb_hoje(), 'libera', p_venc - 2, 'dias', p_venc - comb_hoje(),
    'situacao', case when comb_hoje() < p_venc - 2 then 'cedo' when comb_hoje() > p_venc then 'atrasado' else 'liberado' end)
$$;

drop function if exists comb_marcar_envio(text, date, text[]);
create or replace function comb_marcar_envio(p_sistema text, p_venc date, p_ids text[], p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare v_ini date; v_fim date; v_mes date := date_trunc('month', p_venc)::date; v_sit text; v_n int; v_motivo text := nullif(trim(p_motivo), '');
begin
  if not comb_eh_admin() then raise exception 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.'; end if;

  -- período que vence nesta data: dia 15 = 16 ao fim do mês anterior; dia 30 (fevereiro: último dia) = 1 a 15
  if extract(day from p_venc) = 15 then
    v_ini := (v_mes - interval '1 month')::date + 15; v_fim := v_mes - 1;
  elsif p_venc = least(v_mes + 29, (v_mes + interval '1 month')::date - 1) then
    v_ini := v_mes; v_fim := v_mes + 14;
  else
    raise exception 'Vencimento inválido: %.', to_char(p_venc, 'DD/MM/YYYY');
  end if;

  v_sit := comb_envio_situacao(p_venc) ->> 'situacao';
  if v_sit = 'cedo' then
    raise exception 'Fechamento bloqueado: o vencimento % só pode ser fechado a partir de %.', to_char(p_venc, 'DD/MM/YYYY'), to_char(p_venc - 2, 'DD/MM/YYYY');
  end if;
  if v_sit = 'atrasado' and length(coalesce(v_motivo, '')) < 5 then
    raise exception 'O vencimento % já passou. Escreva o motivo do atraso para fechar.', to_char(p_venc, 'DD/MM/YYYY');
  end if;

  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Não há lançamento aprovado para fechar.'; end if;
  select count(*) into v_n from comb_v_planilha
   where id = any(p_ids) and not partida and status = 'aprovado' and sistema_abastecimento = p_sistema
     and (quando at time zone 'America/Sao_Paulo')::date between v_ini and v_fim;
  if v_n <> (select count(distinct x) from unnest(p_ids) x) then
    raise exception 'Os lançamentos mudaram depois que a tela abriu. Atualize a página e confira de novo.';
  end if;

  insert into comb_envios (sistema, venc, ids, por, motivo)
  values (p_sistema, p_venc, p_ids, (select nome from comb_conferentes where user_id = auth.uid()), case when v_sit = 'atrasado' then v_motivo end)
  on conflict (sistema, venc) do update set em = now(), por = excluded.por,
     motivo = nullif(concat_ws(' | ', comb_envios.motivo, excluded.motivo), ''),
     ids = array(select distinct unnest(comb_envios.ids || excluded.ids));
end $$;

do $$ declare f text; begin
  foreach f in array array['comb_hoje()','comb_envio_situacao(date)','comb_marcar_envio(text,date,text[],text)'] loop
    execute 'revoke all on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated, service_role';
  end loop;
end $$;
commit;
notify pgrst, 'reload schema';
