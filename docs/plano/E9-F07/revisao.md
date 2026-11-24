# Refinamento funcional E9-F07

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commit 0328b49). A feature não tinha `plano.md`; escrevi o plano a
partir do cartão E9-T15, de `docs/plano/E9.md` (D4, D9 substituída em 20/11 por `version` no corpo) e do código em
`apps/web/lib/api/client.ts` e `apps/web/lib/api/people.ts`. Só leitura de código; nenhum teste rodado.

## Requisitos
- [x] Plano criado com A1 a A5 no molde fixo (entrada, domínio, saída, erro, fonte, camada).
- [x] A1: o cliente só roda no servidor e falha cedo sem `PILLA_API_URL`; o código atende.
- [x] A2/A3: 2xx validado com Zod; erro problem+json vira `ApiProblem`; o código atende.
- [x] A4: PATCH manda `version` no corpo (decisão de 20/11); não é defeito em relação ao If-Match antigo de D9.
- [x] A5: nenhuma tela de pessoas lê `mock-data`.
- [x] Estados de tela: não se aplica (biblioteca sem tela).

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T15 | ok | ok |

## Veredito
ajustado (rodada 1): o plano não existia.

## Mudanças
- plano.md criado.
- Risco anotado: 401 da API desvia para `/login` (E14), comportamento a lembrar ao ler erros do cliente.

## Pendências de PM
- nenhuma.
