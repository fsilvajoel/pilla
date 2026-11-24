# Refinamento funcional E10-F03

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001 RF-11/RF-17/RF-41, RFC-004 §3 e §6, DEC-E10-02 e DEC-E10-03, o código em `apps/api/src/lending/http/loans.controller.ts` e `LoansService` e os testes
HTTP de criação, edição, cancelamento e condições padrão, e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] A3 corrigido: `personId` desconhecido dá 400 `VALIDATION_FAILED` (RFC-004 §6: VALIDATION_FAILED é 400), não 422; a tabela de rotas e a regra de modalidade (C6, `type`) também.
- [x] C10 decidido: PATCH sem `If-Match` dá 409 `VERSION_CONFLICT` (DEC-E10-03); risco atualizado.
- [x] Contrato completado com o que o código faz e os testes cobrem: `default-terms` sem linha → 404 `NOT_FOUND`; cancelar id desconhecido → 404; cancelar sem `If-Match` → 409.
- [x] PATCH/cancel fora de DRAFT dão 422 `LOAN_NOT_EDITABLE` (C12/C13): coerente com a decisão de 24/11 (LOAN_NOT_ACTIVE fica para origem/ação sobre ACTIVE).
- [ ] Estado divergente (só apontado): scenario de id "A4" no lugar de C<n> (teste "A4: writes exactly one audit row..."); "C19b" no estado sem teste com esse título; títulos C9 e C19 duplicados; testes sem número ("rejects personId... 404", "answers 409... 404"); C4 a C8, C10, C13, C16, C18 e C20 fora do estado.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T05 | ok | ok |
| E10-T06 | ok | ok |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: 422 → 400 em A3, na tabela e nas modalidades; C10 = 409; erros 404/409 que faltavam no contrato; risco do `If-Match` fechado por DEC-E10-03.

## Pendências de PM
Nenhuma (DEC-E10-02 e DEC-E10-03 já decididas).
