# Refinamento funcional E9-F13

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commits ed96f50, 402a142 e 5acf404). A feature não tinha `plano.md`;
escrevi o plano a partir do cartão E9-T24, de PRD-001 RF-02, RFC-004 §6 e do código em `app/(admin)/pessoas/actions.ts`
(`runMutation`), `actions.test.ts` e `components/people/address-*`/`pix-*`. Só leitura de código; nenhum teste rodado.

## Requisitos
- [x] Plano criado com A1 a A4 no molde fixo.
- [x] A1: as 8 ações de endereço e PIX passam por `runMutation` e `toActionError`, sem lançar; 404 revalida; os casos
  estão em `actions.test.ts`.
- [x] A2: com o dialog aberto, a falha vai para `serverError` (erros por campo e mensagem); o dialog não fecha.
- [x] A3: fora do dialog (excluir, tornar principal) a falha vira toast com a mensagem da API e a ficha é revalidada.
- [x] A4: botões desabilitados durante a transição (`isPending`/`isSubmitting`).
- [ ] A2 a A4 (revisão visual no navegador): pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T24 | ok | ok, menos revisão visual |

## Veredito
ajustado (rodada 1): o plano não existia.

## Mudanças
- plano.md criado. O cartão cita "6 ações"; o código tem 8 (inclui as duas de tornar principal). Plano diz 8.

## Pendências de PM
- nenhuma.
