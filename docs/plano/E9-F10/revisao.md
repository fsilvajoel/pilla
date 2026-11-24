# Refinamento funcional E9-F10

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commits 0d33997 e 8d134ba). A feature não tinha `plano.md`; escrevi o
plano a partir do cartão E9-T21, de PRD-001 RF-02/RF-04, `docs/plano/E9.md` (D4, D6, D7) e do código em
`app/(admin)/pessoas/[id]/` e `components/people/` (ficha, endereços, PIX). Só leitura de código; nenhum teste rodado.

## Requisitos
- [x] Plano criado com A1 a A8 no molde fixo.
- [x] A1 a A6: o código atende (indicador e indicados com link, "Nenhum contrato" de D7, Dialog/ConfirmDialog,
  Badge "Principal" e "Tornar principal", not-found, Skeleton).
- [ ] A7 (erro que não é 404): relançado sem `error.tsx`. Aberto **DEF-008**.
- [ ] A1 a A8 (revisão visual no navegador): não verificável aqui; pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T21 | ok | ok, menos estado de erro (DEF-008) e revisão visual |

## Veredito
ajustado (rodada 1): o plano não existia; estado de erro faltando (DEF-008).

## Mudanças
- plano.md criado.
- Conferido sem achado: cartão de acesso ao portal falha em silêncio (escopo E14); a ficha formata o CPF direto.

## Pendências de PM
- CPF nulo na ficha: `personDetailResponse.cpf` (em `@pilla/schemas`) não aceita nulo e a ficha faz `.replace` no
  CPF; só a lista aceita nulo ("—"). Hoje não quebra porque toda pessoa tem CPF. Quando a importação (E16-F03) criar
  pessoa sem CPF, a ficha falha. A memória de 20/11 diz "ficha aceita CPF nulo". Abrir cartão junto da E16-F03 ou
  agora?

_Nota (24/11): DEF-008 tratado com `apps/web/app/(admin)/pessoas/error.tsx` (commit 05db605); falta a revisão visual com a API parada._
