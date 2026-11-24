# Refinamento funcional E10-F08

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação: conferi o plano contra PRD-001 RF-11/RF-12/RF-17/RF-18/RF-41, `docs/plano/E10.md` D11/D12, DEC-E10-01, o código em `apps/web/lib/api/` e `apps/web/app/(admin)/emprestimos/` e os testes
(sem teste de tela nesta fase; decisão de 19/11), e os critérios A<n> contra `criteria`/`scenarios` do `estado.json`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] Critérios numerados A1 a A5.
- [x] Contrato corrigido: `getDefaultTerms` mora em `lib/api/settings.ts`; `listAccounts` duplicado em `loans.ts` e `treasury.ts`; `toLoanActionError` em `components/loans/loan-actions.ts`.
- [x] Textos "Nenhum contrato." e "Contrato criado em rascunho." conferidos; `lib/mock-data.ts` fora do código de empréstimos.
- [ ] **DEF-012**: sem `error.tsx` em `app/(admin)/emprestimos/` (nem acima); com a API fora do ar as rotas caem na tela padrão do Next (A2 incompleto).
- [ ] Ativação de renovação/renegociação ainda pergunta a conta (DEC-E10-01 → DEF-011).
- [ ] Revisão visual (cenários) não verificável aqui; pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E10-T15 | ok | ok |
| E10-T16 | ok | ok, menos estado de erro (DEF-012) e revisão visual |

## Veredito
ajustado (rodada 1)

## Mudanças
- `plano.md`: critérios A1 a A5, contrato com `settings.ts` e `loan-actions.ts`, notas de DEF-011 e DEF-012.

## Pendências de PM
- Revisão visual das três rotas (cenários do plano).
