# DEC-E9-01: `skipped` em `tests` conta como done?

| Campo | Valor |
|---|---|
| Tipo | decisão de PM |
| Épico | E9 |
| Feature | E9-F06, E9-F01 |
| Status | fechado |
| Decide | Joel (PM) |
| Origem | docs/plano/E9-reconciliacao.md (nota sobre F06 e F01) |

## Contexto
Em `docs/plano/E9-reconciliacao.md` (emenda de 19/11 à ADR-0017), `tests` e `testReview` foram removidos do estado de E9-F06 e `tests` foi marcado `skipped` em E9-F01, porque não há cartão de teste (feature só de tela). Isso foi feito "para não bloquear a conta do status.py". Falta decidir a regra: etapa `skipped` conta como concluída (done) na conta de progresso, ou a feature fica sem fechar?

## Opções
- a) `skipped` conta como done na conta de progresso (etapa dispensada por regra)
- b) `skipped` não conta; a etapa deve ser removida do estado (como em F06) ou ter justificativa

## Padrão sugerido
não definido nos docs; hoje o estado foi ajustado à mão para a conta fechar. A regra vive no harness (`check_status_consistency`/status), não no pilla

## Resposta
Opção b) `skipped` não conta como done. Decidido pelo Joel em 24/11/2026.

## Aplicação
Aplicado em 24/11/2026: em E9-F01 a etapa `tests` (`skipped`) foi removida do `estado.json` e a feature ficou `outOfFlow`, com a justificativa em `outOfFlowNote`; E9-F06 já estava sem `tests`. Nenhuma outra feature usa `skipped`.
