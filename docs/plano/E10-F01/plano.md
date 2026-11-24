# E10-F01: conta nula em rascunho e transições de status

Plano da feature. Cartões: `docs/plano/E10.yaml`, E10-T01 (testes, bia) e E10-T02 (implementação, baidu). Referências: RFC-005 §4 e §8, RFC-001 M2, ADR-0006, `docs/plano/decisoes-2026-11-19.md`, `docs/plano/E10.md` D4, D8 e D9, RN-C06, RN-R09.
Não é cartão de tela.

## Escopo

Entra:
- Migração gerada por `pnpm --filter @pilla/api db:regen loans-account-nullable lending`: `loans.account_id` passa a aceitar nulo, com o check `loans_account_id_check` `status IN ('DRAFT','CANCELLED') OR account_id IS NOT NULL` (D4).
- `apps/api/src/lending/domain/loan-transitions.ts`: funções puras `canEdit`, `canCancel`, `canActivate` (só de DRAFT) e `canRenew`, `canRenegotiate`, `canWriteOff` (só de ACTIVE), sobre `LoanStatus`.
- Ajuste da linha de `account_id` na RFC-005 §4 (só essa linha e o check).

Fora: endpoints (F03 em diante), eventos, telas, qualquer outro campo de `loans`.

## Critérios de aceite
- A1: as funções de transição aceitam só os status de origem acima.
- A2: qualquer outro status retorna `false`.
- A3: as funções não importam infra, Nest nem Zod.
- A4: as funções usam o `LoanStatus` de `loan-status.ts`.
- A5: DRAFT e CANCELLED com `account_id` nulo são gravados; ACTIVE com `account_id` nulo é recusado pelo banco.

## Casos de teste
- C1: tabela status × função (`it.each` com os 7 status de `LoanStatus` × as 6 funções).
- C2 (A1): cada função aceita o seu status de origem (DRAFT ou ACTIVE).
- C3 (A2): cada função recusa os demais status.
- C4 (A3): o arquivo não importa infra, Nest nem Zod.
- C5 (A4): as funções usam o `LoanStatus` de `loan-status.ts`.
- C9 a C11 (A5, PGlite): insert de DRAFT nulo (passa), de CANCELLED nulo (passa) e de ACTIVE nulo (falha com o nome do check).
- C6 a C8 não existem (o plano antigo previa um caso por status; os status viraram linhas do `it.each` de C1).

## Contrato

Arquivo `apps/api/src/lending/domain/loan-transitions.ts` (domínio puro, sem Nest, Zod nem infra):

```ts
import type { LoanStatus } from "./loan-status";
export function canEdit(status: LoanStatus): boolean;       // DRAFT
export function canCancel(status: LoanStatus): boolean;     // DRAFT
export function canActivate(status: LoanStatus): boolean;   // DRAFT
export function canRenew(status: LoanStatus): boolean;      // ACTIVE
export function canRenegotiate(status: LoanStatus): boolean; // ACTIVE
export function canWriteOff(status: LoanStatus): boolean;   // ACTIVE
```

Banco: `loans_account_id_check` com o mesmo predicado de `disbursed_at` (RN-C05: só ACTIVE em diante tem conta e desembolso). Testes: `loan-transitions.test.ts` (unit) e `infra/loans-account.test.ts` (PGlite).

## Domínio das entradas

| Entrada | Aceito | Rejeitado | Fonte |
|---|---|---|---|
| `status` das funções | os 7 valores de `LoanStatus` | nenhum (tipo fechado) | RFC-005 §4 |
| `account_id` no insert | nulo em DRAFT e CANCELLED; uuid nos demais | nulo em ACTIVE (erro `loans_account_id_check`) | RN-C05, D4 |

## Dependências

E9-F02 (base NestJS e migrações). Destrava F02 a F07, que usam as funções de transição.

## Riscos

- Migração escrita à mão: o cartão exige `db:regen`, sem SQL manual.
- A RFC-005 §4 desatualizada: o cartão ajusta só a linha de `account_id` (feito; conferido no refinamento).
