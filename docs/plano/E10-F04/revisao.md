# Refinamento funcional E10-F04

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001 RF-12, RFC-004 §3/§6/§7, `docs/plano/E10.md` D8/D9/D11, DEC-E10-01, o código em `apps/api/src/lending/application/loans-service.ts` (`activate`) e `packages/schemas/src/api/lending/activate-loan.ts` e os testes
`loans-activate.http.test.ts` (C1 a C20), e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] A4 corrigido: conta inexistente ou inativa dá 400 `VALIDATION_FAILED` em `accountId`, não 422 (código e C6/C7).
- [x] Domínio corrigido: `disbursedAt` inválido → 400; `If-Match` ausente → 409 (C10); nova linha "origem não ACTIVE → 409 `LOAN_NOT_ACTIVE`" (D8).
- [x] A6 e A8 precisados (409 `VERSION_CONFLICT` também sem `If-Match`; 409 `LOAN_NOT_ACTIVE`); A7 estendido à renegociação (C12).
- [ ] **DEF-011**: DEC-E10-01 manda herdar a conta da origem na renovação/renegociação; `activate()` exige e grava `request.accountId` e o schema o torna obrigatório. Não corrigido (fora do escopo).
- [ ] Estado divergente (só apontado): C4, C5, C10b (404), C12 e C14 a C20 existem sem ligação em `scenarios`.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T07 | ok | ok, menos DEC-E10-01 (DEF-011) |
| E10-T08 | ok | ok, menos DEC-E10-01 (DEF-011) |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: A4/A6/A7/A8, "Casos de teste" com C10b e C14 a C20, domínio (400, If-Match ausente, origem não ACTIVE) e risco da conta → DEC-E10-01 + DEF-011.

## Pendências de PM
Nenhuma nova. DEF-011 aberto (correção do orquestrador).
