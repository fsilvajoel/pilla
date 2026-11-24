# E11: pendências do estado.json (24/11)

O que foi preenchido nos `estado.json` de E11-F01 a F07 e o que não pôde ser comprovado.

## Preenchido (comprovável no repositório)
- `sources`: arquivos de produção específicos de cada feature (os commits E11-T02, T04, T06, T08/T17, T13/T15). Ficaram fora os
  arquivos compartilhados entre features (`payments-service.ts`, `payments.controller.ts`, `payment-repository.ts`, `schema.ts`) e os
  que só têm tipos (cobertura 0/0): `lending/domain/payment-loan.ts`, `lending/public/brasilia-today.ts`, `open-installments.ts`.
- `criteria`, `scenarios`: critérios A<n> do `plano.md` que têm teste com a marca `(A<n>)` no título (F07: mapeados à mão pelos
  C<n> do plano). Camada `unit`. F06: A1 a A4 são os 4 testes do `payments.e2e.ts` (o plano não numera critérios).
- `testShas`: `git hash-object` dos arquivos de `tests`. `stages.tests` e `stages.implement` com os commits reais.
- `domainSources` (mutação real): F01 `preview-allocation.ts`; F02 `payment-views.ts`; F03 `mark-loan-paid-off.ts`; F04 `reopen-loan.ts`;
  F07 `partial-charges.ts`, `allocation.ts`, `balance.ts`.
- Teste novo (F03): `payments-confirm.http.test.ts` ganhou o caso da auditoria `loan.paid_off` (antes/depois), que matava 4 mutantes
  de `mark-loan-paid-off.ts` (66,67% para 100%). Passa de imediato porque o código já existia (sem vermelho possível).

## Gates rodados em 24/11 (`pnpm gate`, por feature)
| Feature | expect-red | tests-reviewed | coverage | mutation | e2e |
|---|---|---|---|---|---|
| F01 | FAIL | PASS | PASS | PASS (91,03%) | n/a |
| F02 | FAIL | PASS | PASS | PASS (89,47%) | n/a |
| F03 | FAIL | PASS | PASS (com `regressionTests`) | PASS (100%) | n/a |
| F04 | FAIL | PASS | PASS | PASS (91,67%) | n/a |
| F05 | n/a | n/a | n/a | n/a | n/a |
| F06 | FAIL (sem `tests`) | FAIL | FAIL | FAIL | FAIL (3/4) |
| F07 | FAIL | PASS | PASS (com `regressionTests`) | PASS (86,96% / 92,31% / 100%) | n/a |

- expect-red: FAIL por natureza (código já existia quando o gate rodou). `tests-reviewed` sem `--sign` confere sha e camadas.
- `regressionTests`: F03 (confirmed-allocations) e F07 (testes de finance, lending e preview que exercitam os mesmos arquivos).

## Falta e quem faz
- **Opus**: revisão dos testes (`testReview`) e revisão final (`review`) de F01 a F04 e F07; auditoria da mutação (sobreviventes:
  F01 L15/28/42/68/69/71/76 strings e condicional; F02 L19, L58; F04 L30; F07 `partial-charges` L82/L86 e `allocation` L27/46/54).
  Mutação de `payments-service.ts` (confirmar, estornar, rejeitar) não foi feita: arquivo grande e compartilhado; decidir recorte.
- **PM / Joel**: aprovação dos planos (`plan` segue `pending`, "aguardando aprovação" desde a revisão de 24/11); `plano.md` sem
  critérios numerados na F05 e na F06.
- **F03 A20**: nenhum teste nomeado para "nenhuma recusa grava algo" na confirmação (A20); sem critério em `criteria` até haver teste.
- **F05** (telas): sem critérios A<n> e sem teste unitário de tela (decisão "frontend sem testes nesta fase"); os testes que existem
  (`payment-form.test.tsx`, `payment-draft.test.ts`, `payments/actions.test.ts`, `payment-actions.test.ts`) não foram ligados a gates.
  Bloqueio de harness/PM: definir critérios da tela antes de qualquer gate.
- **F06** (só e2e): gates de vitest exigem `tests`; não mexi no harness. Gate e2e: 3 de 4 testes passam. Falha
  `pays the whole payoff quote...`: o teste usa a pessoa do seed "Bruno Lima", que não existe mais no banco de dev (em redução por
  outro agente); `selectOption` não acha a opção. Repetir o gate quando o seed estiver estável, ou trocar a pessoa do teste.

## Revisão cruzada barata de F05 e F06 (refiner Opus, 24/11)

Só leitura de plano e código; nada corrigido.

- **F05**: código bate com o plano: mensagens pt-BR dos 7 códigos em `components/payments/payment-actions.ts`,
  "Pagamentos" no `admin-nav`, estado vazio "Nenhum pagamento." em `payments-table.tsx`. Desatualizado no plano:
  o "débito menor" (testes importando `lib/mock-data`) não existe mais, `lib/mock-data.ts` foi removido e nenhum arquivo
  o importa. Critérios seguem sem `A<n>` (já registrado acima).
- **F06**: o plano não numera critérios, mas o `estado.json` tem `criteria` A1 a A4 e cenários `E2E-A1` a `E2E-A4`
  (fora do padrão `C<n>`); os A1 a A4 não existem no plano. Numerar no plano os 4 testes como critérios ou ajustar o
  estado. A nota acima sobre "Bruno Lima" está superada: desde 06304a4 o teste cria a própria pessoa pela API
  (`e2e/support/people.ts`); o gate e2e precisa rodar de novo.

## Decisões do Joel (24/11)

- **C (critérios das telas e features só-e2e)**: E11-F05 e E11-F06 têm critérios numerados A1..An nos planos (F05: A1 a A9; F06: A1 a A7, com A1 a A4 mapeados aos quatro testes de `payments.e2e.ts`). Os estados ficam `outOfFlow`: a evidência é o e2e, não teste vitest de tela.
- **D (mutação de `payments-service.ts`)**: mutar só `confirmar` e `estornar`. `rejeitar` fica fora desta rodada.
