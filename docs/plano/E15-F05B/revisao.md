# Refinamento funcional E15-F05B

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commit d70f2bc): conferi os critérios contra PRD-001 RF-62/RF-64,
`docs/plano/E15.md` (D9, D10, D12, D15), o schema `packages/schemas/src/api/access/portal-loans.ts` e o código em
`apps/web/app/(portal)/portal/contratos/[id]/` e `apps/web/components/portal/`. Só leitura; nenhum teste rodado.

## Requisitos
- [x] A1 a A5 têm saída observável; o código atende A1 a A5.
- [x] Aviso de atraso: o código só mostra com contrato não quitado e `lateChargesCents > 0`; a tabela de textos agora
  diz isso (antes o A3 e a tabela se completavam só por leitura conjunta).
- [x] A1: `paidAt` é data ISO (`isoDateSchema`), sem fuso a converter; registrado.
- [ ] A6 (revisão visual): não verificável aqui; pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E15-T10 | ok | ok, menos A6 (visual) |

## Veredito
ajustado (rodada 1)

## Mudanças
- plano.md: condição do aviso de atraso na tabela de textos; nota de `paidAt` no A1.
- Conferido sem achado: 404 por `notFound()` com link "Voltar para os meus contratos", igual para inexistente e de
  outro (A4, D10); 401 redireciona a `/portal?sessao=vencida` (A4); parcelas viram blocos abaixo de `sm` e pagamentos
  rolam com `overflow-x-auto` (A5); só dados devolvidos pela API (A5); textos em `portal-texts.ts` (D12).

## Pendências de PM
- nenhuma.
