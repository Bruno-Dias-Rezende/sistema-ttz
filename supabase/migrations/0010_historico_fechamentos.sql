-- 0010 (bloco 14, junto com a 0009): histórico de fechamentos (31/12/2026)
-- * Cada fechamento, complemento e desfazer vira uma linha que ninguém altera nem apaga pela tela.
-- * Guarda uma cópia dos lançamentos como estavam no envio: o PDF sai igual mesmo que o cadastro mude depois.
-- * Desfazer um envio passa a exigir o motivo.
-- Precisa da 0009. Só acrescenta; pode rodar mais de uma vez.
begin;
create table if not exists comb_fechamentos (
  id bigint generated always as identity primary key,
  em timestamptz not null default now(), por text, user_id uuid,
  acao text not null check (acao in ('fechou', 'complemento', 'desfez')),
  sistema text not null, venc date not null, ini date not null, fim date not null,
  qtd int not null, valor numeric(14,2) not null,
  ids text[] not null default '{}', centros jsonb not null default '[]', linhas jsonb not null default '[]',
  motivo text);
create index if not exists comb_fech_venc on comb_fechamentos (venc, sistema, id);

-- período que vence na data: dia 15 = 16 ao fim do mês anterior; dia 30 (fevereiro: último dia) = 1 a 15
create or replace function comb_periodo_venc(p_venc date, out ini date, out fim date) language plpgsql immutable as $$
declare v_mes date := date_trunc('month', p_venc)::date;
begin
  if extract(day from p_venc) = 15 then
    ini := (v_mes - interval '1 month')::date + 15; fim := v_mes - 1;
  elsif p_venc = least(v_mes + 29, (v_mes + interval '1 month')::date - 1) then
    ini := v_mes; fim := v_mes + 14;
  else
    raise exception 'Vencimento inválido: %.', to_char(p_venc, 'DD/MM/YYYY');
  end if;
end $$;

-- grava no histórico a foto dos lançamentos
create or replace function comb_gravar_fechamento(p_acao text, p_sistema text, p_venc date, p_ids text[], p_motivo text, p_por text, p_user uuid, p_em timestamptz)
returns void language plpgsql security definer set search_path = public as $$
declare p record;
begin
  select * into p from comb_periodo_venc(p_venc);
  insert into comb_fechamentos (acao, sistema, venc, ini, fim, ids, motivo, por, user_id, em, qtd, valor, centros, linhas)
  select p_acao, p_sistema, p_venc, p.ini, p.fim, p_ids, p_motivo, p_por, p_user, p_em, count(*), coalesce(sum(l.valor_total), 0),
         coalesce((select jsonb_agg(jsonb_build_array(c, v) order by v desc, c) from (
            select upper(coalesce(x.centro_custo, 'Sem centro de custo')) c, sum(x.valor_total) v from comb_v_planilha x where x.id = any(p_ids) group by 1) t), '[]'),
         coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'quando', l.quando, 'placa', l.placa, 'motorista', l.motorista, 'item', l.item, 'litros', l.litros,
            'valor_total', l.valor_total, 'nf', l.nf, 'fornecedor', l.fornecedor, 'centro_custo', l.centro_custo, 'faturamento', l.faturamento) order by l.quando, l.id), '[]')
    from comb_v_planilha l where l.id = any(p_ids);
end $$;

create or replace function comb_marcar_envio(p_sistema text, p_venc date, p_ids text[], p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p record; v_sit text; v_n int; v_motivo text := nullif(trim(p_motivo), ''); v_por text; v_acao text; v_ids text[];
begin
  if not comb_eh_admin() then raise exception 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.'; end if;
  select * into p from comb_periodo_venc(p_venc);

  v_sit := comb_envio_situacao(p_venc) ->> 'situacao';
  if v_sit = 'cedo' then
    raise exception 'Fechamento bloqueado: o vencimento % só pode ser fechado a partir de %.', to_char(p_venc, 'DD/MM/YYYY'), to_char(p_venc - 2, 'DD/MM/YYYY');
  end if;
  if v_sit = 'atrasado' and length(coalesce(v_motivo, '')) < 5 then
    raise exception 'O vencimento % já passou. Escreva o motivo do atraso para fechar.', to_char(p_venc, 'DD/MM/YYYY');
  end if;
  if v_sit <> 'atrasado' then v_motivo := null; end if;

  v_ids := array(select distinct x from unnest(p_ids) x);
  if cardinality(v_ids) = 0 then raise exception 'Não há lançamento aprovado para fechar.'; end if;
  select count(*) into v_n from comb_v_planilha
   where id = any(v_ids) and not partida and status = 'aprovado' and sistema_abastecimento = p_sistema
     and (quando at time zone 'America/Sao_Paulo')::date between p.ini and p.fim;
  if v_n <> cardinality(v_ids) then
    raise exception 'Os lançamentos mudaram depois que a tela abriu. Atualize a página e confira de novo.';
  end if;

  -- duas pessoas fechando ao mesmo tempo: a segunda espera e recebe o aviso
  perform pg_advisory_xact_lock(hashtext('fechamento|' || p_sistema || '|' || p_venc));
  if exists (select 1 from comb_envios where sistema = p_sistema and venc = p_venc and ids && v_ids) then
    raise exception 'Este fechamento já foi feito. Atualize a página.';
  end if;
  v_acao := case when exists (select 1 from comb_envios where sistema = p_sistema and venc = p_venc) then 'complemento' else 'fechou' end;
  select nome into v_por from comb_conferentes where user_id = auth.uid();

  insert into comb_envios (sistema, venc, ids, por, motivo) values (p_sistema, p_venc, v_ids, v_por, v_motivo)
  on conflict (sistema, venc) do update set em = now(), por = excluded.por,
     motivo = nullif(concat_ws(' | ', comb_envios.motivo, excluded.motivo), ''),
     ids = comb_envios.ids || excluded.ids;
  perform comb_gravar_fechamento(v_acao, p_sistema, p_venc, v_ids, v_motivo, v_por, auth.uid(), now());
end $$;

drop function if exists comb_desfazer_envio(text, date);
create or replace function comb_desfazer_envio(p_sistema text, p_venc date, p_motivo text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p record; v_motivo text := trim(coalesce(p_motivo, '')); v_ids text[]; v_ult bigint;
begin
  if not comb_eh_admin() then raise exception 'Seu perfil é Conferente. Só o Administrativo pode fazer isso.'; end if;
  if length(v_motivo) < 5 then raise exception 'Escreva o motivo para desfazer o envio.'; end if;
  perform pg_advisory_xact_lock(hashtext('fechamento|' || p_sistema || '|' || p_venc));
  delete from comb_envios where sistema = p_sistema and venc = p_venc returning ids into v_ids;
  if not found then raise exception 'Este fechamento já foi desfeito. Atualize a página.'; end if;
  select * into p from comb_periodo_venc(p_venc);
  select coalesce(max(id), 0) into v_ult from comb_fechamentos where sistema = p_sistema and venc = p_venc and acao = 'desfez';
  insert into comb_fechamentos (acao, sistema, venc, ini, fim, ids, qtd, valor, motivo, por, user_id)
  select 'desfez', p_sistema, p_venc, p.ini, p.fim, v_ids, coalesce(sum(qtd), 0), coalesce(sum(valor), 0), v_motivo,
         (select nome from comb_conferentes where user_id = auth.uid()), auth.uid()
    from comb_fechamentos where sistema = p_sistema and venc = p_venc and id > v_ult;
end $$;

-- envios feitos antes deste histórico entram nele (uma vez só)
do $$ declare e record; begin
  for e in select * from comb_envios v where cardinality(v.ids) > 0
             and not exists (select 1 from comb_fechamentos f where f.sistema = v.sistema and f.venc = v.venc) loop
    perform comb_gravar_fechamento('fechou', e.sistema, e.venc, e.ids, e.motivo, e.por, null, e.em);
  end loop;
end $$;

-- só leitura, e só para o Administrativo: ninguém inclui, altera ou apaga direto
alter table comb_fechamentos enable row level security;
drop policy if exists comb_fechamentos_ver on comb_fechamentos;
create policy comb_fechamentos_ver on comb_fechamentos for select to authenticated using (comb_eh_admin());
revoke all on comb_fechamentos from anon, authenticated;
grant select on comb_fechamentos to authenticated, service_role;
do $$ declare f text; begin
  foreach f in array array['comb_marcar_envio(text,date,text[],text)','comb_desfazer_envio(text,date,text)','comb_periodo_venc(date)'] loop
    execute 'revoke all on function ' || f || ' from public, anon';
    execute 'grant execute on function ' || f || ' to authenticated, service_role';
  end loop;
end $$;
revoke all on function comb_gravar_fechamento(text,text,date,text[],text,text,uuid,timestamptz) from public, anon, authenticated;
commit;
notify pgrst, 'reload schema';
