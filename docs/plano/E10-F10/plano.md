# E10-F10: E2E do ciclo de contratos

Plano da feature. Cartão: E10-T18 (claude). Referências: PRD-001 RF-11 a RF-13 e RF-16 a RF-18, `docs/plano/E10.md`. O arquivo é `apps/web/e2e/loans.e2e.ts`, porque o Playwright usa `testMatch **/*.e2e.ts`.

## Escopo

Entra, contra a API e o Postgres reais (compose, migrate e seed):
- criar um DRAFT para uma pessoa criada pela API no `beforeAll` (`e2e/support/people.ts`, nome e CPF únicos; sem depender do seed de pessoas), editar o rascunho pela tela da F12, ativar com a conta base (seed) e ver 6 parcelas no detalhe;
- cancelar outro DRAFT;
- baixar um terceiro contrato com motivo;
- cotar a quitação de um contrato ativo e tentar renová-lo com juros em aberto (primeiro vencimento no passado, parcelas já vencidas) e ver a mensagem de recusa em pt-BR.

Fora:
- Renovação bem-sucedida e quitação, que dependem de pagamento (E11 e E13).
- Teste de componente (não há teste de web nesta fase, só o E2E da épica).

## Critérios de aceite
- A1: `pnpm --filter @pilla/web e2e` passa (os quatro testes de `loans.e2e.ts`).
- A2: não há erro no console em nenhum dos quatro.

## Cenários

- C1 (A1, A2): criar DRAFT para a pessoa criada pela API, editar (tela da F12: o formulário abre com 5.000,00 e o detalhe passa a mostrar 6.000,00), ativar com a conta base e ver 6 parcelas; depois de ativo, o link Editar some. C1 é contrato normal: a correção do DEF-011 (conta herdada em renovação) não o altera.
- C2 (A1, A2): criar outro DRAFT e cancelar.
- C3 (A1, A2): baixar um terceiro contrato com motivo e a caixa de confirmação (DEC-E10-05) e ver o status "Baixado como perda" (rótulo pt-BR de WRITTEN_OFF).
- C4 (A1, A2): cotar a quitação (três componentes) e renovar um contrato com parcelas vencidas: a recusa aparece em pt-BR junto ao botão, a tela continua em `/renovar` e o contrato segue ativo. A renovação bem-sucedida fica para a E11/E13.

## Dependências

F09, F11 (versão real no `If-Match`) e F12 (tela de edição). Exige banco novo com `db:migrate` e `db:seed` (conta base e condições padrão, E10-T20), senão `GET /settings/default-terms` falha.

## Riscos

- Sem teste de tela (emenda de 19/11 à ADR-0017): este E2E é a única cobertura de UI da épica.
- Os contratos e a pessoa criados pelo teste têm números e CPF únicos, então o spec roda mais de uma vez no mesmo banco (que só cresce).
- Playwright pede mais memória que a VM de desenvolvimento costuma ter; rodar sozinho.
