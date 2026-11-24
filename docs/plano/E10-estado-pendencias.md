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
