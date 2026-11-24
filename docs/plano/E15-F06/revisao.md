# Refinamento funcional E15-F06

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (commit 5c4d497): conferi os critérios contra PRD-001 RF-60,
`docs/plano/E15.md` (D13, D14), `docs/plano/E15-F03/plano.md` e o código em
`apps/web/components/people/portal-access-card.tsx`, `apps/web/lib/api/portal-access.ts`,
`apps/web/app/(admin)/pessoas/actions.ts` e `apps/web/app/(admin)/pessoas/[id]/page.tsx`. Só leitura; nenhum teste rodado.

## Requisitos
- [x] A1 a A4 têm saída observável; o código atende A1 a A4.
- [x] Escopo: o código usa `Switch` do `radix-ui` direto (não há `components/ui/switch.tsx`); plano alinhado.
- [x] A2 era ambíguo ("componente de erro compartilhado"): o código mostra toast `sonner` e um `<p role="alert">` no
  cartão com a mensagem de `toActionError`; o plano agora diz isso.
- [x] Casos sem critério que o código já trata: `enabledAt` nulo ("Acesso liberado" sem data) e falha ao ler o estado
  (texto `loadFailed`, chave desabilitada, "—" no lugar do estado). Viraram o A1b.
- [ ] A5 (revisão visual): não verificável aqui; pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E15-T11 | ajustado (Switch, A2) | ok, menos A5 (visual) |

## Veredito
ajustado (rodada 1)

## Mudanças
- plano.md: Switch do `radix-ui`; A2 com toast + alerta em linha; A1b novo.
- Achado de código (baixo, fora do escopo): `enabled = hasCpf && access.enabled`. Pessoa sem CPF com acesso ligado no
  banco (CPF apagado depois, ou importado) aparece como "não liberado" e a chave fica desabilitada, sem como desligar
  pela tela. Hoje `update-person` não aceita `cpf: null`, então o caso só nasce por importação/banco; registrar para
  o Joel decidir se vale tratar.
- Textos do cartão ficam em `portalAccessTexts` no próprio componente: ok, D12 vale só para o portal do cliente.

## Pendências de PM
- nenhuma nova (o achado acima é de código, não de regra).

## Correção do achado baixo (24/11, branch `fix/portal-defeitos`)
- Pessoa sem CPF com acesso ligado no banco agora pode ser desligada pela tela: regra em `portalSwitchState` (`components/people/format.ts`, testada); ligar sem CPF segue bloqueado (chave desabilitada e 422 `PERSON_WITHOUT_CPF` da API). A API já aceitava desligar; teste de regressão C5 acrescentado em `portal-access.http.test.ts`.
