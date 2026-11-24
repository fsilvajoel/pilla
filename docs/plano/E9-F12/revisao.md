# Refinamento funcional E9-F12

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commit dce0924). A feature não tinha `plano.md`; escrevi o plano a
partir do cartão E9-T23, de `docs/plano/E9.md` (D4, D7) e de `components/people/person-sheet.tsx`. Só leitura de
código; nenhum teste rodado.

## Requisitos
- [x] Plano criado com A1 e A2 no molde fixo.
- [x] A1: "Criar contrato" aponta para `/emprestimos/novo`, rota existente.
- [x] A2: os outros links da ficha vão para `/pessoas/{id}` e `/pessoas/{id}/editar`, rotas existentes.
- [x] Estados de tela: não se aplica (ver F10).
- [ ] A1/A2 (revisão visual no navegador): pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T23 | ok | ok, menos revisão visual |

## Veredito
ajustado (rodada 1): o plano não existia.

## Mudanças
- plano.md criado. Risco anotado: o novo empréstimo abre sem a pessoa preenchida (melhoria, não defeito).

## Pendências de PM
- nenhuma.
