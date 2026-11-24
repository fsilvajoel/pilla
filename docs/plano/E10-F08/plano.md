# E10-F08: web, cliente da API e telas de novo, lista e detalhe

Plano da feature. Cartões:
- E10-T15: cliente server-side, claude.
- E10-T16: telas, claude. É cartão de tela, então leva `shadcn` e `tailwind-css`.

Referências: ADR-0013, PRD-001 RF-11, RF-12, RF-17, RF-18 e RF-41, `docs/plano/decisoes-2026-11-17.md` e `-19.md`, `docs/plano/E10.md` D11 e D12. Sem teste automatizado nesta fase (decisão de 19/11); a revisão é visual.

## Escopo

Entra:
- `apps/web/lib/api/loans.ts` e `treasury.ts`, sobre o wrapper da E9-T15. As respostas passam pelos schemas de `@pilla/schemas`; problem+json vira `ApiProblem`.
- `/emprestimos/novo`:
  - taxas pré-preenchidas por `GET /settings/default-terms`;
  - Server Action que chama `POST /loans`;
  - mensagem "Contrato criado em rascunho.".
- `/emprestimos`: lista da API com filtros e o estado vazio "Nenhum contrato.".
- `/emprestimos/[id]`: o cronograma e, em DRAFT, as ações:
  - "Ativar": data (padrão hoje em Brasília) e seleção de conta vinda de `GET /accounts` (em renovação/renegociação a conta é herdada e a tela não pergunta, DEC-E10-01; ainda pergunta: DEF-011);
  - "Cancelar": só confirmação.
- O código de empréstimos deixa de usar `lib/mock-data.ts`.

Fora:
- Renovar, renegociar, baixa e quitação (F09).
- Pagamento (E11).
- A tela de simulação. A rota `simular` fica como está (D2).

## Critérios de aceite
- A1: as três rotas abrem com dados da API.
- A2: os estados de carregando, vazio e erro aparecem (o de erro com a API fora do ar falta: DEF-012).
- A3: Ativar e Cancelar só aparecem em DRAFT.
- A4: não há erro no console.
- A5: typecheck e lint passam.

## Contrato

Funções tipadas em `apps/web/lib/api/loans.ts`, `treasury.ts` e `settings.ts` (`getDefaultTerms`) para cada rota de lending da E10 e `GET /accounts` (`listAccounts` existe em `loans.ts` e em `treasury.ts`, duplicado), com respostas validadas por `loanListResponse`, `loanDetailResponse`, `defaultTermsResponse`, `accountListResponse`. Erros problem+json viram `ApiProblem`; as telas mostram a mensagem em pt-BR via `toLoanActionError` (`apps/web/components/loans/loan-actions.ts`). Server Actions em `apps/web/app/(admin)/emprestimos/actions.ts`.

## Cenários (revisão visual, sem teste de tela)

- Novo contrato com taxas do padrão, criação e redirecionamento ao detalhe.
- Lista com filtro de status e de situação; estado vazio.
- Detalhe de DRAFT com Ativar e Cancelar; detalhe de ACTIVE sem as ações.
- API fora do ar: estado de erro, sem tela em branco. Hoje falta `error.tsx` em `app/(admin)/emprestimos/` e as rotas caem na tela padrão do Next (DEF-012).

## Dependências

E9-T13 e E9-T15 (shell e cliente), F05 (rotas de leitura), F03 e F04 (criar, ativar, cancelar). Destrava F09, F11 e F12.

## Riscos

- Mock restante: o grep por `lib/mock-data.ts` no código de empréstimos deve vir vazio.
- O `If-Match` precisa da versão real do contrato; resolvido na F11.
- Tela de simulação continua no navegador (D2).
