# E10-F09: web, telas de renovar, renegociar, baixar e cotação de quitação

Plano da feature. Cartão: E10-T17 (claude), cartão de tela, com `shadcn` e `tailwind-css`. Referências: PRD-001 RF-13 a RF-16, `docs/plano/E10.md` D3, D8 e D12, RN-C08, RN-C14, RN-C17, RN-C19. Tela por E2E (F10), sem teste de componente (ADR-0017); a lógica pura (visibilidade dos links, textos de erro em pt-BR, prévia do novo principal) tem teste unitário.

## Escopo

Entra:
- Rotas `/emprestimos/[id]/renovar`, `/renegociar`, `/baixa` e `/quitacao`, e os links no detalhe só para contratos ACTIVE.
- Renovar e renegociar:
  - antes de confirmar, mostram o novo principal (e a parte capitalizada);
  - depois, levam ao novo DRAFT;
  - `RENEWAL_REQUIRES_INTEREST_PAID` aparece em pt-BR ao lado do botão.
- Baixa: motivo obrigatório.
- Quitação: data (padrão hoje) e o total com os três componentes. A tela informa que a quitação é feita registrando um pagamento (E11).

Fora: registrar o pagamento de quitação (E11).

## Critérios de aceite
- A1: os links (e as rotas) só existem para contrato ACTIVE.
- A2: a prévia do novo principal e da parte capitalizada segue a cotação (renovar leva o principal em aberto; renegociar leva o saldo inteiro e capitaliza juros e encargos).
- A3: `RENEWAL_REQUIRES_INTEREST_PAID` aparece em pt-BR ao lado do botão, com o texto "Há juros ou encargos vencidos em aberto. Pague-os antes de renovar ou use a renegociação."
- A4: baixa sem motivo e renovação ou renegociação sem data não enviam; a tela mostra o erro do campo.
- A5: todas as rotas abrem e não há erro no console (E2E da F10 cobre quitação, renovar e baixa; renegociar abre pela mesma `RolloverForm`).
- A6: typecheck e lint passam (conferidos por `pnpm typecheck` e `pnpm lint`, sem teste próprio).

## Contrato

Rotas e a rota da API que cada uma chama:

| Tela | API |
|---|---|
| `/emprestimos/[id]/renovar` | `POST /loans/{id}/renew` |
| `/emprestimos/[id]/renegociar` | `POST /loans/{id}/renegotiate` |
| `/emprestimos/[id]/baixa` | `POST /loans/{id}/write-off` |
| `/emprestimos/[id]/quitacao` | `GET /loans/{id}/payoff-quote?date=` |

A prévia de principal e parte capitalizada usa o cálculo de `rollover-preview.ts` com os dados do detalhe; o servidor recalcula ao criar.

## Cenários

- C1 (A1): `canRollover` só é verdadeiro em ACTIVE (`loan-actions.test.ts`).
- C2 (A2): `rolloverPreview` de renovação e de renegociação (`rollover-preview.test.ts`).
- C3 (A3): `toLoanActionError` traduz o código para o texto em pt-BR (`loan-actions.test.ts`); o E2E da F10 (C4) confere o texto na tela, com a API real recusando uma renovação de contrato com parcelas vencidas.
- C4 (A4): `checkRenewLoan`, `checkRenegotiateLoan` e `checkWriteOffLoan` recusam entrada vazia, com o campo `reason` apontado (`loan-actions.test.ts`).
- C5 (A5): cotação com data padrão hoje, total e três componentes: `getPayoffQuote` chama `?date=` (`lib/api/loans.test.ts`) e o E2E da F10 (C3, C4) abre baixa e quitação sem erro de console. Renegociar e o aviso de que o pagamento é registrado na E11 não têm E2E nesta fase (revisão visual).

## Dependências

F06, F07 e F08. Destrava F10.

## Riscos

- A prévia local divergir do valor do servidor; vale o do servidor (ADR-0005).
- Links aparecendo fora de ACTIVE: a condição fica no detalhe.
