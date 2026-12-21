# Testes do banco (dados simulados)

Recriam o banco do zero num Postgres local (molde do Supabase + todas as migrações + dados de exemplo) e testam as regras.

- `testes.py`: 94 cenários (login, vínculos pelo app e pelo conferente, alertas, sem internet, correção, conferência, multas, permissões/RLS).
- `simulacao_mes.py`: 1 mês de uso (90 veículos, 100 motoristas, ~900 abastecimentos com 8% de erros plantados). Mede alertas falsos, erros pegos e tempo.

Requisitos: Postgres 16 rodando em `/tmp` porta 5433 (usuário `postgres`, sem senha) e `pip install "psycopg[binary]"`.

```
python3 testes/banco/testes.py
python3 testes/banco/simulacao_mes.py
```
Rodar sempre que criar uma migração nova.
