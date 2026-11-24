# Refinamento funcional E14-F06

refinador: refiner (Claude Opus)
rodada: 1

Refinamento feito **depois** da implementação (plano e484b71, código 8b7af93): conferi o plano contra o cartão
E14-T11, PRD-001 RN-A01/RN-A05, `docs/plano/E14.md` (D4, D5, D6, D12, D14) e o código em `apps/web/app/login/`,
`app/(admin)/layout.tsx`, `proxy.ts`, `lib/api/auth.ts`, `lib/api/session.ts` e o botão "Sair" do `AdminShell`. Só
leitura de código; nenhum teste rodado.

## Requisitos
- [x] A1 a A5 reescritos no molde fixo; o código atende A1 a A4.
- [x] Tabela de domínio corrigida: campo vazio é barrado por `required` no navegador; se chegar vazio, a action
  devolve "Usuário ou senha inválidos." sem chamar a API. Linha nova para 5xx/rede.
- [x] A6 acrescentado: "Entrando..." durante o envio e "Não foi possível entrar agora. Tente novamente." na falha.
- [x] A7 acrescentado: `PILLA_AUTH_ENFORCED=false` (D14) desliga o proxy e o layout usa o usuário "dev".
- [ ] A5 com a API fora do ar: tela de erro em vez de `/login`. Aberto **DEF-009**.
- [ ] A1, A3, A5, A6, A7 (revisão visual no navegador): pendente para o Joel.

## Cartões
| Cartão | DoR | DoD |
|---|---|---|
| E14-T11 | ok | ok, menos "Sair" com API fora (DEF-009) e revisão visual |

## Veredito
ajustado (rodada 1)

## Mudanças
- plano.md: critérios no molde fixo; A6 e A7 novos; domínio com 5xx; risco do admin logado em `/login`.
- estado.json: `criteria` ganhou A6 e A7 (camadas vazias, como A1 a A5).
- Achados de código (fora do escopo do refino):
  - Existe `app/login/actions.test.ts` (campos vazios, 401/429/indisponível, cookie e `next`), mas `estado.json`
    tem `tests: []` e o plano dizia "sem teste unitário". Não registrei o teste (sem gates nem testShas neste refino).
  - O cookie usa `secure: cookieSecure()` (depende do ambiente); o cartão pedia `Secure` sempre. Coerente com o
    risco de `next dev` sem HTTPS já anotado.
  - `DEF-009`: `logout-button` faz `try { await logoutAdmin(); } finally { await clearSessionToken(); }` e a falha
    sobe antes do `redirect("/login")`.

## Pendências de PM
- Admin já logado que abre `/login` vê o formulário de novo (não é mandado para `/`). Fica assim?
