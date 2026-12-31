# Grupo Arizona — Controle de Combustível

App web para celular (motorista) e tela de conferência (escritório). Next.js no Vercel + Supabase.

| Endereço | Quem usa | O que faz |
|---|---|---|
| `/m/combustivel` | Motorista (celular) | 4 primeiros dígitos do CPF no 1º acesso, confirma o veículo, KM, litros, valor, posto pelo GPS e foto da bomba |
| `/conferencia` | Conferente | Fila com foto + alertas, leitura de litros/valor da foto e OK; multas; celulares e trocas; cadastros |
| `/` | Todos | Tela inicial com os dois acessos |

## Regras principais (versão 4, 30/12/2026)
- **Perfis:** Administrativo (tudo), Conferente (só a Conferência e o "+ Lançar") e Motorista (só o celular, com CPF). As travas estão no banco (RLS e funções), não só na tela.
- **Motorista:** KM, litros e valor com 2 casas; 3 fotos (painel, bomba, nota); posto pelo GPS; viagem; ARLA só em veículo marcado. No início vê a própria média, separada por porte.
- **Sem internet:** o registro fica no celular com as fotos e é enviado uma vez só quando o sinal volta.
- **Conferente:** corrige o que precisar e aprova; nada volta para o motorista. Descartar pede motivo. Quem lançou pelo escritório não aprova o próprio lançamento.
- **Localização do posto:** o 1º abastecimento grava sozinho. O conferente só entra se o motorista disser que o GPS errou.
- **Preço:** o último valor do litro aprovado no posto. **CTF ou Boleto** fica no cadastro do posto.
- **Consumo:** trecho = KM do abastecimento − KM do anterior da placa. Média = soma dos km ÷ soma dos litros, por veículo ou por motorista (por porte), no mês ou no trimestre. ARLA e o que for marcado "Não entra no consumo" ficam fora. Pendente com alerta de KM só entra depois de conferido. A conta está em `src/lib/combustivel/consumo.ts` e é a mesma nas telas e no celular.
- **Fora do tanque:** Galão ou Castrol 2T (`avulso`). Só litros, valor, posto e a foto da bomba; não mexe em KM nem em consumo e continua no financeiro.
- **CNH:** sem aviso de vencimento por enquanto. Para ligar: `update comb_config set avisar_cnh = true;`.
- **Financeiro:** 1 a 15 vence dia 30; 16 ao fim do mês vence dia 15 do mês seguinte. O fechamento só abre nos 3 dias que terminam no vencimento (venc. 15: dias 13, 14 e 15), pela data do servidor; depois do vencimento exige o motivo. A trava está no banco (`comb_marcar_envio`). Cada ação (fechou, complemento, desfez) fica em `comb_fechamentos` com a cópia dos lançamentos: só leitura, é a base do Histórico de fechamentos.
- **Conferir CTF:** lê o relatório "Por veículo" do portal e mostra o que falta ou está diferente.

## Como colocar no ar
1. **Supabase** (projeto Sistema-Frota_SupaBase) → SQL Editor → cole e rode, na ordem, `supabase/migrations/0001_combustivel.sql`, `0002_litros_motorista.sql`, ... até `0011_fora_do_tanque.sql`.
   Para testar com dados fictícios, rode também `supabase/seed_combustivel_exemplo.sql` (só no banco de teste).
2. **1º Administrativo:** Authentication → Users → Add user → e-mail `nome@usuarios.arizona.local` e senha. Depois, no SQL Editor:
   ```sql
   insert into comb_conferentes (user_id, nome, usuario, perfil)
   select id, 'Nome', 'nome', 'admin' from auth.users where email = 'nome@usuarios.arizona.local';
   ```
   Os demais são criados na tela: Cadastros → Administrativos ou Conferentes → + Novo.
3. **Vercel** → Add New Project → importe `Bruno-Dias-Rezende/sistema-ttz` → Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://biytifmizswhcxfxdmnu.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = Supabase → Project Settings → API Keys → anon / publishable
   - `SUPABASE_SERVICE_ROLE_KEY` = service_role / secret (**nunca** com `NEXT_PUBLIC_`)
4. Mande para os motoristas o link `https://<seu-projeto>.vercel.app/m/combustivel`. No celular: menu do navegador → "Adicionar à tela inicial" cria o ícone.

## Rodar no computador
```bash
npm install
cp .env.example .env.local   # preencha as chaves
npm run dev                  # http://localhost:3000
```

## Estrutura
```
supabase/migrations/0001_combustivel.sql   banco: tabelas, regras (funções comb_*), RLS, bucket de fotos
src/app/m/combustivel/                     app do motorista
src/app/conferencia/                       tela do conferente
src/app/api/m/[acao]/route.ts              rotas do motorista (usam a service_role; validam o token do celular)
src/app/api/c/[acao]/route.ts              rotas do escritório (lançar com fotos, criar usuário)
src/components/combustivel/                telas, um arquivo por aba
src/lib/combustivel/                       tipos, chamadas, foto, fila offline
src/lib/marca.ts + src/app/globals.css     marca e cores (Grupo Arizona)
testes/banco/                              testes do banco (rodar a cada migração)
```

## Dados reais
Cadastros, lançamentos e relatórios reais **não** vão para este repositório. A carga é um SQL à parte, rodado direto no Supabase.
