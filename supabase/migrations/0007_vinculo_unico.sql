-- =====================================================================
-- Grupo Arizona — Controle de Combustível
-- 0007 (21/12/2026): um vínculo aberto por veículo e por motorista no histórico.
--   * Limpa vínculos abertos REPETIDOS (mesmo veículo e mesmo motorista), que
--     surgiam quando os dados de exemplo eram rodados mais de uma vez. Fica o mais antigo.
--   * Cria travas (índices únicos) para isso não acontecer de novo.
-- Se aparecer erro ao criar os índices, há um veículo aberto com DOIS motoristas
-- diferentes: não apague nada e mande um print.
-- Seguro rodar mais de uma vez.
-- =====================================================================

delete from comb_vinculos_historico h
 using comb_vinculos_historico h2
 where h.fim is null and h2.fim is null
   and h.veiculo_id = h2.veiculo_id and h.motorista_id = h2.motorista_id
   and h.id > h2.id;

create unique index if not exists comb_vh_aberto_veiculo   on comb_vinculos_historico (veiculo_id)   where fim is null;
create unique index if not exists comb_vh_aberto_motorista on comb_vinculos_historico (motorista_id) where fim is null;
