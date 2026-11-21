# PORTAL-F01 — RFC: portal do cliente (sessão por CPF, lista e detalhe de contratos)

Status: Proposta (aguarda aprovação do Joel por hash).
Base: PRD PORTAL-F01, ADR PORTAL-F01, RFC-004 §4–§5, ADR-0007, ADR-0011. Pastas por módulo: `public`, `application`,
`domain`, `infra`, `http` (AGENTS.md).

## Desenho

Fluxo de entrada (`POST /portal/session`):

1. Valida o corpo com `portalSessionRequest` (`packages/schemas/src/api/access/portal-session.ts`); erro → 400.
2. Conta tentativas do IP em `access_logs` dentro da janela; acima do limite → grava `RATE_LIMITED`, responde 429.
3. Calcula `cpfHash` e chama `people/public.findPersonIdByCpf(cpf)`. Sem pessoa → grava `NOT_FOUND`, resposta genérica.
4. Lê `portal_access` da pessoa; ausente ou `enabled = false` → grava `DISABLED`, mesma resposta genérica do passo 3.
5. Gera token aleatório (32 bytes), grava `sessions` com `id = sha256(token)`, `role = CLIENT`, `personId`, `expiresAt`,
   `lastSeenAt`, `ip`; grava `OK`; emite cookie `httpOnly; Secure; SameSite=Lax`.

Leitura (`GET /portal/loans`, `GET /portal/loans/{id}`): `PortalSessionGuard` resolve a sessão pelo cookie (sem sessão
válida → 401), atualiza `lastSeenAt` e entrega `personId` ao handler. O handler chama `lending/public` com esse `personId`;
o detalhe junta `assessLoan` e `payments/public`. O mapeamento para o DTO do portal acontece num único arquivo
(`access/http/portal-mapper.ts`), que só copia campos da lista fechada.

Saída (`DELETE /portal/session`): apaga a linha de `sessions` e expira o cookie.

Arquivos novos (previstos):

- `apps/api/src/access/application/portal-session-service.ts`, `access/application/portal-rate-limit.ts`
- `apps/api/src/access/http/portal-session.controller.ts`, `access/http/portal-loans.controller.ts`,
  `access/http/portal-session.guard.ts`, `access/http/portal-mapper.ts`
- `apps/api/src/access/infra/session-queries.ts`, `access/infra/access-log-queries.ts`
- `apps/api/src/people/public` → `findPersonIdByCpf`; `apps/api/src/lending/public` → `listLoansForPerson`,
  `loanDetailForPerson`; `apps/api/src/payments/public` → `confirmedPaymentsByLoan`
- `packages/schemas/src/api/portal/portal-loan.ts` (lista e detalhe)
- `apps/web/app/portal/` (tela de entrada, lista e detalhe)

## Interfaces

HTTP (RFC-004 §4):

| Método e rota | Entrada | Sucesso | Erros |
| --- | --- | --- | --- |
| `POST /portal/session` | `{ cpf }` | 204 + cookie | 400 `VALIDATION_FAILED`, 401 genérico, 429 `TOO_MANY_REQUESTS` |
| `DELETE /portal/session` | cookie | 204 | 401 `UNAUTHENTICATED` |
| `GET /portal/loans` | cookie | 200 `PortalLoanSummary[]` | 401 `UNAUTHENTICATED` |
| `GET /portal/loans/{id}` | cookie | 200 `PortalLoanDetail` | 401 `UNAUTHENTICATED`, 404 `NOT_FOUND` |

DTO (lista fechada, `z.strictObject`, valores em centavos inteiros, datas ISO `YYYY-MM-DD`):

```ts
// CURRENT/OVERDUE vêm de assessLoan (loanStandingSchema); PAID_OFF vem de loans.status.
type PortalStanding = "CURRENT" | "OVERDUE" | "PAID_OFF";
interface PortalLoanSummary {
  id: string; loanNumber: string; standing: PortalStanding;
  outstandingCents: number; nextInstallment: PortalNextInstallment | null;
}
interface PortalNextInstallment { number: number; dueDate: string; amountCents: number }
interface PortalLoanDetail extends PortalLoanSummary {
  principalCents: number; totalCents: number; paidCents: number;
  installments: { number: number; dueDate: string; amountCents: number; lateChargesCents: number;
                  status: "OPEN" | "PARTIAL" | "PAID" | "OVERDUE" | "OVERDUE_PARTIAL" }[]; // installmentStatusSchema
  payments: { paidAt: string; amountCents: number; method: string }[];
}
```

Portas internas (TypeScript, sem `any`):

- `findPersonIdByCpf(cpf: Cpf): Promise<PersonId | null>` (people/public)
- `listLoansForPerson(personId: PersonId, today: IsoDate): Promise<PortalLoanReadModel[]>` (lending/public)
- `loanDetailForPerson(personId: PersonId, loanId: LoanId, today: IsoDate): Promise<PortalLoanDetailReadModel | null>`
  (lending/public; `null` quando o contrato não é da pessoa ou não existe)
- `confirmedPaymentsByLoan(loanId: LoanId): Promise<ConfirmedPayment[]>` (payments/public)

Os valores de `status` e `standing` reaproveitam os enums de `packages/schemas/src/api/lending/loan-views.ts` (só os tipos,
não o DTO do ADMIN); o mapper não inventa estado novo. Contratos em outros `loans.status` seguem a decisão 5 do PRD (só ACTIVE e PAID_OFF; os demais respondem 404).

## Testes

Backend (Vitest, banco de teste, dados fictícios):

- CA-09: duas pessoas com contratos; sessão de A pedindo contrato de B → 404 com corpo igual ao de id inexistente.
- CA-09b: 30 CPFs diferentes do mesmo IP em 1 min → 31ª tentativa 429 e linha `RATE_LIMITED` em `access_logs`.
- CA-P1: CPF habilitado → cookie com `HttpOnly`, `Secure`, `SameSite=Lax`; `sessions.id` diferente do token em claro;
  lista só com contratos da pessoa.
- CA-P2: CPF inexistente e CPF desabilitado → mesmo status e corpo; log `NOT_FOUND` e `DISABLED`.
- CA-P3: detalhe confere `outstandingCents`, `paidCents` e parcelas contra `assessLoan` para um contrato com pagamento parcial
  e uma parcela em atraso.
- CA-P4: teste de lista fechada — chaves do JSON de lista e detalhe iguais ao conjunto do schema; inclui checagem de que
  `cpf`, `address`, `phone`, `email`, `pixKey`, `notes` não aparecem em nenhum nível.
- CA-P6: sem cookie → 401; após `DELETE /portal/session` o mesmo cookie → 401.
- Unitários: contagem da janela do rate limit; mapper do DTO.
- Gate de dependências: regra que proíbe `access/http/portal-*` importar DTO do ADMIN.

E2E (Playwright de `apps/web`, portas de teste do `playwright.config.ts`): entrar com CPF de seed fictício, ver lista, abrir
detalhe e conferir o texto "Próxima parcela: R$ … em DD/MM/AAAA" (CA-P5). Telas sem teste de componente nesta fase.

Mutação: Stryker com nota mínima 80 nos arquivos novos de `access/application` e `access/http`.

## Rollback

- Operacional, sem deploy: `UPDATE portal_access SET enabled = false` desliga a entrada de todos; as sessões CLIENT ativas
  podem ser apagadas com `DELETE FROM sessions WHERE role = 'CLIENT'`.
- Código: reverter os commits da feature; não há migração nova nem alteração destrutiva de tabela (o schema de `access` já
  existe). As funções novas em `public` não mudam assinaturas existentes, então o revert não afeta o ADMIN.
