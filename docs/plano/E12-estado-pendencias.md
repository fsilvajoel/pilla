# E12: pendências do estado.json (24/11)

O que foi preenchido nos `estado.json` de E12-F01 a F06 e o que não pôde ser comprovado sem rodar os gates.

## Preenchido (comprovável no repositório)
- `sources`: globs trocados pelos arquivos de produção que os commits de implementação da feature tocaram
  (E12-T02, T04, T06, T08, T14, T09) mais os que o plano nomeia; todos existem. Fora de `sources` ficaram os arquivos
  de ligação (`app.module.ts`, `packages/schemas/src/index.ts`) e SQL/snapshots de migração, que o gate de
  cobertura (vitest, 100%) não mede de forma útil.
- `criteria`, `scenarios`: critérios A<n> do `plano.md` que têm teste nomeado no arquivo; `teste` é o título real do
  `it(...)`. F01 a F04 em camada `unit` (testes HTTP e de schema); F05 e F06 em `e2e`.
- `testShas` (F01 a F04): `git hash-object` dos arquivos de `tests` na versão atual da branch.

## Gates rodados em 24/11 (`pnpm gate`, por feature)
| Feature | expect-red | tests-reviewed | coverage | mutation | e2e |
|---|---|---|---|---|---|
| F01 | FAIL | PASS | PASS (com `regressionTests`) | PASS vazio | n/a |
| F02 | FAIL | PASS | PASS (com `regressionTests`) | PASS vazio | n/a |
| F03 | FAIL | PASS | PASS | PASS vazio | n/a |
| F04 | FAIL | PASS | PASS (com `regressionTests`) | PASS vazio | n/a |
| F05 | FAIL (sem `tests`) | FAIL | FAIL | FAIL | FAIL |
| F06 | FAIL (sem `tests`) | FAIL | FAIL | FAIL | FAIL |

- expect-red: FAIL por natureza. O código já existia quando o gate rodou, então os testes passam; o PASS (e a assinatura
  `--sign`) só seria possível rodando antes da implementação. Os `testShas` de F01 a F04 seguem os do commit "red"
  e `tests-reviewed` (sem `--sign`) confere sha e camadas: PASS. A revisão Opus dos testes (`testReview`) já existe.
- mutation: PASS "vazio" em F01 a F04 porque `domainSources` é `[]` e nenhum critério tem camada `mut`; não houve
  mutação real. Mutação real dos arquivos de `sources` fica para o mutation-auditor (Opus).
- coverage: F01 e F04 chegaram a 100% só somando `regressionTests` (testes da correção D6 e de outras features).
  F02: `treasury/infra/schema.ts` (callbacks de índice do drizzle, functions 0/3). F03:
  `packages/schemas/src/api/treasury/account-statement.ts` (ramos 0/5, funções 0/4: refinamentos nunca exercitados).
  São lacunas reais de teste.
- F05 e F06 (só E2E): os gates expect-red, tests-reviewed, coverage e mutation exigem `tests` (arquivo vitest) no
  `scripts/gates.mts`; sem isso dão FAIL de pré-condição. `sources` da F06 segue `[]` (o gate de cobertura recusa arquivo
  de E2E); tratar exige decisão sobre o harness (gate n/a para feature só de E2E).
- e2e (F05, F06): 2 de 3 testes passam (`requires a reason...` e o fluxo completo `warns about low cash...`, A6/A1);
  `posts deposit, adjustment and withdrawal...` (A2/A3 da F05) falhou em 24/11 no gate: o extrato do dia no banco de dev
  cresce a cada rodada (`openRow` percorre as páginas de 20 e estoura os 120 s numa máquina carregada). Não é regra de
  negócio; é fragilidade do teste. O gate fica FAIL até o teste ficar robusto (ex.: filtro estreito ou banco limpo).

## Pendente
- Revisão final (Opus) e auditoria de mutação (Opus) das seis features; percentual de E12 não sobe até `mutation` e
  `e2e` em PASS (hoje `mutation` de F01 a F04 é PASS vazio).
- Critérios sem cenário: F02 A9 (dentro de C7 a C15) e F04 A6 (em `portfolio-figures.test.ts`).
- F05: `tests` vazio (sem teste de tela, ADR-0017); critérios A1, A4, A5 e A7 sem evidência.
- F06: `implement` pendente até o e2e ficar verde.

## Decisões de PM de 24/11
- DEC-E12-01 (perdas): decidida, opção b (abatida do principal recuperado, como o código faz). O `E12.md` D7 foi corrigido.
- DEC-E12-02 (E2E da E12-F06): decidida, opção b (rodar o E2E antes de fechar; já numa varredura de e2e).
- A revisão final segue em `needs_input` porque ainda depende dos gates (tests-reviewed, coverage, mutation, e2e) e dos
  demais achados do DEF-006; as decisões saíram, mas nenhum status de gate foi alterado aqui.

## Decisões do Joel (24/11)

- **C (critérios das telas e features só-e2e)**: E12-F05 e E12-F06 têm critérios numerados A1..An nos planos; os estados ficam `outOfFlow`, com o e2e de `apps/web/e2e/treasury.e2e.ts` como evidência.
- **E (`treasury/infra/schema.ts`)**: pode ir para `exemptSources` do E12-F02 se não houver teste legítimo para os callbacks de índice do drizzle. Decisão registrada aqui; o estado de E12-F02 não foi alterado nesta tarefa.
- **F (e2e da tesouraria)**: o teste de extrato deve filtrar por conta e período em vez de percorrer o extrato inteiro (a fragilidade de `openRow` em banco de dev). Mudança de teste fica para a próxima rodada.

## Lacunas de cobertura fechadas (24/11, branch chore/lacunas-e12-e10)
- F03: `account-statement.test.ts` ganhou o bloco `accountStatementQuery (A8)` (9 testes: padrão 50, limit texto para número,
  bordas 1 e 200, recusas de limit/cursor/datas/chave desconhecida, `from > to` com mensagem e `path`). Cenário C21 (A8) e `testSha`
  atualizados. `pnpm gate coverage E12-F03`: PASS (100%).
- F02: novo `apps/api/src/treasury/infra/schema.test.ts` (3 testes, em `regressionTests`, sem critério A<n> próprio): lê os
  índices e a FK que o drizzle declara (`getTableConfig`) e confere com o `pg_indexes`/`pg_constraint` do banco migrado
  (PGlite), ou seja, é teste de deriva entre `schema.ts` e a migração, não cobertura artificial. `exemptSources` não foi
  necessário. `pnpm gate coverage E12-F02`: PASS (100%).
