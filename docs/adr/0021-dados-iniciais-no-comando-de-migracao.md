# ADR-0021 — Dados iniciais criados pelo comando de migração

| Campo | Valor |
|---|---|
| Status | Proposto (implementação presente; aprovação formal não registrada) |
| Data | 2026-12-08 |
| Origem | Defeito em produção: 404 em `/configuracoes` e `/emprestimos/novo`; RF-40, [ADR-0006](0006-registros-imutaveis-e-auditoria.md) |

## Contexto
`GET /settings/default-terms` responde 404 quando `lending.default_terms` está vazia, e o `PUT` exige uma versão
vigente. A primeira linha só era criada por `scripts/seed.mts`, seed de desenvolvimento que recusa hosts remotos e
insere pessoas fictícias. Em produção a tabela ficou vazia e as telas de Configurações e Novo empréstimo quebraram. A
conta base `treasury.accounts` ("Conta principal") tinha o mesmo problema: só os testes chamavam `seedBaseAccount`.

## Decisão
1. `scripts/migrate.mts`, que já roda na subida da API, passa a criar os dados mínimos depois das migrações:
   `seedInitialDefaultTerms` (módulo `lending`) e `seedBaseAccount` (módulo `treasury`). Cada módulo grava só nas
   próprias tabelas ([ADR-0002](0002-monolito-modular.md)).
2. Parâmetros iniciais: multa 200 bps, mora 100 bps ao mês, carência 0 dia, taxa sugerida 1000 bps ao mês, passo de
   arredondamento R$ 5,00, vigência desde 2026-01-01, autor de sistema `00000000-0000-7000-8000-000000000000`, id fixo.
3. Só insere se a tabela estiver vazia (`default_terms`) ou o id fixo não existir (`accounts`, `ON CONFLICT DO NOTHING`).
   Linha existente nunca é alterada; versões novas entram por `PUT` (ADR-0006).
4. Sem dados fictícios e sem reaproveitar o `seed.mts`. O primeiro admin continua manual (`seed-admin.mts`).

## Consequências
- Banco novo, em qualquer ambiente, funciona sem passo manual além do admin.
- Bancos de teste (`migratedTestDb`) continuam vazios: o bootstrap não é migração SQL.
- Dado inicial novo entra como função idempotente do módulo dono, chamada em `migrate.mts`.

## Alternativas consideradas
- **Migração SQL de dados**: faria todo banco de teste nascer com linhas, quebrando testes que esperam 404/tabela vazia.
- **Comando `db:bootstrap` separado**: um passo a mais no boot, sem ganho; o `migrate.mts` já roda na subida.

## Situação da implementação (12/12/2026)
O código já executa esta proposta: `apps/api/scripts/migrate.mts` chama `seedInitialDefaultTerms` e `seedBaseAccount`, e
`infra/deploy/Dockerfile` roda esse script antes de iniciar a API. O status permanece **Proposto** porque a revisão dos
planos e documentos disponíveis não registra aprovação formal do Joel; a implementação não deve ser confundida com
essa aprovação (ADR-0001).
