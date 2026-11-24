# E11-F06: E2E do ciclo de pagamentos

Plano da feature. Cartão: E11-T10 (claude Sonnet). Referências: PRD-001 RF-20 a RF-23, RN-C09 e RN-R10, `docs/plano/E11.md`. O arquivo é `apps/web/e2e/payments.e2e.ts`, porque o Playwright usa `testMatch **/*.e2e.ts`; segue os auxiliares de `loans.e2e.ts` (criar DRAFT, ativar, observar o console).

## Escopo

Entra, contra a API e o Postgres reais (compose, migrate e seed), com contratos criados pelo próprio teste:
- registrar, conferir e confirmar:
  - criar e ativar um contrato de 6 parcelas;
  - em `/emprestimos/{id}/pagamento`, ver a prévia, registrar o valor da 1ª parcela;
  - ver o pagamento pendente em `/pagamentos`, confirmar e ver a 1ª parcela paga e o saldo menor no detalhe;
- estornar: estornar com motivo e ver parcela e saldo de volta;
- quitar:
  - pagar o valor da cotação de quitação e confirmar: contrato "Quitado";
  - estornar esse pagamento: contrato "Ativo" de novo (RN-R10);
- valor acima do saldo: mensagem em pt-BR e nada registrado;
- DRAFT: registrar pagamento num rascunho; a confirmação é recusada com a mensagem; ativar o contrato e confirmar.

Fora:
- Renovação bem-sucedida e baixa seguida de recuperação (as cobertas pelos testes de API);
- RN-R11 (coberta na API);
- comprovante (v1.1).

## Critérios de aceite
- A1: registrar, conferir, confirmar e estornar (1ª parcela e saldo voltam) — teste "registers a payment, confirms it, then reverses it with a reason".
- A2: quitar pela cotação de quitação (contrato "Quitado") e reabrir ao estornar (contrato "Ativo") — teste "pays the whole payoff quote to settle the loan and reopens it on reversal".
- A3: valor acima do saldo: mensagem em pt-BR e nada registrado — teste "refuses an amount above the balance and registers nothing".
- A4: DRAFT: registrar num rascunho; a confirmação é recusada com a mensagem; confirma após ativar — teste "registers a payment on a DRAFT loan, refuses to confirm it and confirms after activation".
- A5: `pnpm --filter @pilla/web e2e` passa.
- A6: não há erro no console.
- A7: cada teste cria os próprios contratos e não depende de contagem global.

A1 a A4 são as evidências por teste; A5 a A7 são transversais, verificadas pela execução do próprio e2e (sem teste nomeado).

## Dependências
- F05; seed com pessoas e a conta base.

## Estado do código (revisão de 24/11)

Os cartões desta feature já foram implementados e mesclados (E11.yaml, campo `done`); este plano passou a documentar o que existe.

- Pronto: `apps/web/e2e/payments.e2e.ts` com 4 testes (registrar, confirmar e estornar; quitar pela cotação e reabrir; valor acima do saldo; DRAFT recusado até ativar).
- Falta: rodar o E2E na máquina com o compose (não rodado nesta revisão de planos); RN-R11 e recuperação ficam só na API, como previsto.
