# Refinamento funcional E9-F08

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commit e46e4ed). A feature não tinha `plano.md`; escrevi o plano a
partir do cartão E9-T17, de PRD-001 RF-04, RFC-004 §2, `docs/plano/E9.md` (D4, D6) e do código em
`apps/web/app/(admin)/pessoas/page.tsx`, `loading.tsx` e `apps/web/components/people/`. Só leitura de código; nenhum
teste rodado.

## Requisitos
- [x] Plano criado com A1 a A7 no molde fixo.
- [x] A1 a A5: o código atende (tabela, busca com trim, cursor, EmptyState com e sem busca, Skeleton).
- [ ] A6 (erro): sem `error.tsx`; a falha da API cai na tela padrão do Next. Aberto **DEF-008**.
- [ ] A1 a A7 (revisão visual no navegador): não verificável aqui; pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T17 | ok | ok, menos estado de erro (DEF-008) e revisão visual |

## Veredito
ajustado (rodada 1): o plano não existia; estado de erro faltando (DEF-008).

## Mudanças
- plano.md criado; `docs/pendencias/DEF-008.md` aberto.

## Pendências de PM
- "Carregar mais" troca a página em vez de acumular as linhas, e não há volta à primeira página (só voltar do
  navegador ou nova busca). Fica assim?
- Telefone no formato da API (`+5511987654321`) aparece sem máscara na lista e na ficha; `formatPhone` só mascara 10
  ou 11 dígitos (comportamento fixado em `format.test.ts`). Fica assim?

_Nota (24/11): DEF-008 tratado com `apps/web/app/(admin)/pessoas/error.tsx` (commit 05db605); falta a revisão visual com a API parada._
