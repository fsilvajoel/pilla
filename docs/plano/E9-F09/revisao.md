# Refinamento funcional E9-F09

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commit 340ff7f). A feature não tinha `plano.md`; escrevi o plano a
partir do cartão E9-T19, de PRD-001 RF-01/RF-03, `docs/plano/E9.md` (D4, D6, D8, D9), das decisões do Joel de 20/11
(`version` no corpo; indicação fixa) e do código em `components/people/person-form.tsx`, `referrer-picker.tsx`,
`person-form-request.ts`, `app/(admin)/pessoas/nova`, `[id]/editar` e `actions.ts`. Só leitura de código; nenhum teste
rodado.

## Requisitos
- [x] Plano criado com A1 a A7 no molde fixo.
- [x] A1 a A5: o código atende (Zod de `@pilla/schemas`, `DUPLICATE_CPF` no campo, `VERSION_CONFLICT` em toast,
  indicador por busca com mínimo de 2 caracteres e limite 8, indicador só leitura na edição).
- [ ] A6 (erro ao abrir a edição): sem `error.tsx`. Aberto **DEF-008**. Erro ao salvar: atende (alerta do formulário).
- [ ] A1 a A7 (revisão visual no navegador): não verificável aqui; pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E9-T19 | ok | ok, menos estado de erro ao abrir (DEF-008) e revisão visual |

## Veredito
ajustado (rodada 1): o plano não existia; estado de erro faltando (DEF-008).

## Mudanças
- plano.md criado.
- Divergência aceita: o cartão pedia `redirect` no servidor; o código faz toast e `router.push` no cliente. Mesmo
  efeito para o usuário; anotada nos riscos do plano.

## Pendências de PM
- O cartão fala de "máscaras de CPF e telefone só de exibição"; o formulário não mascara a digitação (só placeholder
  e descrição). Quer máscara na digitação?

_Nota (24/11): DEF-008 tratado com `apps/web/app/(admin)/pessoas/error.tsx` (commit 05db605); falta a revisão visual com a API parada._
