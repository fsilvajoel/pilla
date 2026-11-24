# E10: pendências do estado.json (24/11), lote 1 (F01 a F04)

O código das features F01 a F04 já estava na branch (cartões E10-T01 a T08, depois dos quais vieram F05 a F07). Neste lote só
foram preenchidos os `estado.json` e fechadas lacunas de teste. F05 a F10 não foram tocadas.

## Preenchido (comprovável no repositório)
- `sources`, `tests`, `criteria`, `scenarios` (título real do `it(...)`), `testShas` (`git hash-object`, sem `--sign`).
- F03 e F04 levam `regressionTests` (testes de outras features de lending que exercitam o mesmo
  controller/serviço/repositório); F02 também (portal, extrato, confirmação de pagamento).
- Testes ajustados: `loan-transitions.test.ts` ganhou ids A1/A2 nos títulos e dois testes (A3, A4: leitura dos imports do
  arquivo); `person-lookup.test.ts` ganhou ids C1/C2 nos testes de lista vazia e `personExists`.
- F02: o critério A6 (portas sem tipos do Drizzle e dentro do depcruise) foi tirado de `criteria`: não há teste, quem
  confere é `pnpm depcruise` (passa). Reabrir se o harness aceitar critério verificado por ferramenta.

## Gates rodados em 24/11
| Feature | tests-reviewed (sem --sign) | coverage | expect-red | mutation | e2e |
|---|---|---|---|---|---|
| F01 | PASS | PASS (100%) | não rodado | não rodado | n/a |
| F02 | PASS | PASS (100%, com `regressionTests`) | não rodado | não rodado | n/a |
| F03 | PASS | PASS (100%, com `regressionTests`) | não rodado | não rodado | n/a |
| F04 | PASS | PASS (100%, com `regressionTests`) | não rodado | não rodado | n/a |

## Fica para o Opus / Joel
- `tests-reviewed --sign`: exige a revisão Opus dos testes; os `testShas` atuais não estão assinados.
- `expect-red`: o código já existia, então os testes passam sem implementação (FAIL por natureza, como na E12).
- `mutation`: `domainSources` ficou `[]` (nenhuma mutação real). F01 (`loan-transitions.ts`) é o candidato a
  `domainSources`; a mutação real e o mutation-auditor são do Opus.
- Os `estado.json` seguem com `plan` em `pending` ("aguardando aprovação"): aprovação de plano é decisão do Joel/orquestrador.
- Este lote não rodou e2e (portas 3100/3101 de outro agente).

# Lote 2 (F05 a F08), 24/11

## Decidido pelo catálogo de erros (RFC-004 §6), para o Joel confirmar
- `LOAN_NOT_EDITABLE` é 422 no catálogo, não 409. O código e os testes de F05, F06 e F07 já usavam 422; os `plano.md`
  (A9 da F05, A8 da F06, linha de domínio da F07) foram corrigidos para 422.
- F05 A8 (cotação com data anterior ao desembolso): o catálogo não tem código 422 para isso; vale 400 `VALIDATION_FAILED`
  no campo `date` (entrada inválida). Plano corrigido. Se o Joel preferir um código próprio em 422, abre-se defeito.
- Ainda dizem 409 `LOAN_NOT_EDITABLE`, fora deste lote: `docs/plano/E10.md` (linha 53), F03 (A7 e contrato), F04 (A6 e
  domínio) e F12. Verificar o que o código de F03/F04 devolve e alinhar. Ainda em aberto: o catálogo descreve o código como
  "editar contrato fora de DRAFT"; usá-lo para "não ACTIVE" é uma extensão (alternativa: `LOAN_NOT_ACTIVE`, 409, hoje
  descrito só para confirmar pagamento). Decisão de nome fica com o Joel.

## Preenchido
- `estado.json` de F05, F06 e F07 (`sources`, `tests`, `regressionTests`, `criteria`, `scenarios`, `testShas` via
  `git hash-object`, sem `--sign`).
- Testes novos só de schema, sem mudar código: `loan-views.test.ts` (F05, A10) e `write-off-loan.test.ts` (F07, A4), porque
  esses arquivos não tinham teste direto e o gate de cobertura mede os `sources` no pacote.
- `regressionTests` de F05 e F06 incluem `payments/http/allocation-preview.http.test.ts`, único que exercita
  `openInstallmentsWithHistory` (usado pelo módulo de pagamentos).
- F08: `estado.json` como `outOfFlow` (igual E9-F07): sem `tests` nem `sources`, então `tests-reviewed` e `coverage` não
  se aplicam (pré-condição). Legado removido: `lib/mock-data.ts`, `components/loan-list`, `loan-detail`, `new-loan-form` e
  seus testes (nenhuma rota os importava). `payment-form.test.tsx` e `lib/new-loan.test.ts` usavam `mock-data`; ganharam os
  dados inline. Entrada de `mock-data.ts` saiu do `exclude` do vitest do web. Web: 49 arquivos e 289 testes verdes,
  cobertura 97,5% linhas / 91,8% branches (limite 85%).

## Gates rodados em 24/11
| Feature | tests-reviewed (sem --sign) | coverage | expect-red | mutation | e2e |
|---|---|---|---|---|---|
| F05 | PASS | PASS (100%, com `regressionTests`) | não rodado | não rodado | n/a |
| F06 | PASS | PASS (100%, com `regressionTests`) | não rodado | não rodado | n/a |
| F07 | PASS | PASS (100%, com `regressionTests`) | não rodado | não rodado | n/a |
| F08 | n/a (outOfFlow) | n/a | n/a | n/a | não rodado (`loans.e2e.ts` existe) |

## Fica para o Opus / Joel
- `tests-reviewed --sign`, `expect-red` (código já existia) e `mutation` de F05 a F07; `domainSources` segue `[]`.
  Candidatos a mutação: `loan-assessment.ts` (encargos, status, cotação).
- Aprovação dos planos (`plan` segue `pending`) e revisão visual da F08.
- e2e de empréstimos não rodou neste lote (portas 3100/3101 de outro agente).

## Revisão cruzada barata de F09 a F12 (refiner Opus, 24/11)

Só leitura de plano e código; nada corrigido (os planos e o `loans.e2e.ts` estão com o lote 3 de E10).

- **F09**: critérios sem ID `A<n>` (lista solta) e `estado.json` sem `criteria`. Código bate com o plano: as 4 rotas
  existem (`renovar`, `renegociar`, `baixa`, `quitacao`), os links usam `canRollover` (só ACTIVE), a recusa
  `RENEWAL_REQUIRES_INTEREST_PAID` tem texto pt-BR em `components/loans/loan-actions.ts`.
- **F10**: plano e e2e divergem.
  - C1 do plano inclui "editar (tela da F12)"; o teste 1 de `loans.e2e.ts` cria e ativa, sem editar.
  - C4 do plano é "renovar com juros em aberto e ver a recusa em pt-BR"; o teste 4 faz cotação de quitação e
    renovação **bem-sucedida**, que o plano põe em "Fora". A recusa não tem e2e.
  - Critérios sem `A<n>`; os testes não levam o prefixo `C<n>`; `estado.json` sem `e2e`/`scenarios`.
- **F11**: coerente. `version: z.int().positive()` em `loan-views.ts` (A1, com `loan-views.test.ts`); If-Match e
  VERSION_CONFLICT nos testes HTTP de lending (A3, A4); web sem versão fixa (A5; baixa usa `loan.version`).
  `estado.json` sem `criteria`/`tests` ligados aos testes que existem.
- **F12**: coerente. `editar/page.tsx` redireciona se não for DRAFT (A4), link "Editar" só com `canEdit` (A3),
  `edit-loan.ts` + `edit-loan.test.ts` (A6, C1). `estado.json` sem `criteria`/`tests`.
- Para o Joel: numerar os critérios de F09 e F10 e decidir o C4 da F10 (trocar o teste para a recusa ou mudar o plano
  para aceitar a renovação com sucesso, agora possível com pagamento da E11).
