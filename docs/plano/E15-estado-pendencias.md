# E15: pendências do estado (revisado em 12/12/2026; registro de 24/11 preservado)

Onda de implementação do E15 no worktree `pilla-wt-e15-impl` (branch `feat/e15-impl`).

## Feito
- F01 a F04 (API do portal) e F05A, F05B, F06 (web) já tinham código e testes na base; auditoria: todo critério A<n> dos
  planos F01 a F04 tem teste com o id no título. Cobertura medida de `access/**/portal*`, `lending/**/portal*` e
  `payments/public/loan-payments.ts`: 100% (236 testes passam).
- Cópias "LACUNA" de `portalAccessResponse` e dos schemas de lista e detalhe do portal em `apps/web/lib/api/portal.ts`
  e `portal-access.ts` trocadas pelos de `@pilla/schemas` (commit 221c580).

## Pendente
- E15-F07A (E2E do portal): escrito em 24/11 (`apps/web/e2e/portal.e2e.ts`, modo padrão, 5 testes verdes). Divergências
  registradas em 24/11, sem mudar produção: (1) a versão anterior do plano falava em 30 CPFs e o 31º; os valores
  vigentes (`portal-policy.ts`) são 10
  tentativas por minuto por IP, e o teste usa 10 e o 11º, pela API com `X-Forwarded-For` próprio (a tela não consegue,
  ver DEF-010); (2) o plano manda semear o acesso direto no banco; o teste liga o acesso por `PUT /portal-access/{id}`
  (com a autenticação desligada a API age como o admin ativo do banco); (3) sessão de 10 min de inatividade e teto de
  40 min não têm E2E (não dá para esperar nem adiantar o relógio sem tocar no banco ou na produção); ficam nos testes HTTP
  da F02. O cartão não tem `estado.json`, então não há `scenarios` a atualizar.
- E15-F07B (E2E do ADMIN que habilita e desabilita): escrito em 24/11 (`apps/web/e2e/portal-access.e2e.ts`), roda só no
  modo `PILLA_E2E_AUTH=1` (`pnpm e2e:auth`; `playwright.config.ts` passou a listar os specs do modo). Usa a sessão salva
  do `globalSetup` (nenhum login novo) e lê a auditoria no banco só para leitura. **A2 do plano (pessoa sem CPF com a
  chave desabilitada) não tem teste automatizado**: `portal-access-card.tsx` e `format.ts` implementam o estado e a
  mensagem, mas não há teste de componente correspondente. A E16 foi adiada para V2; não depender dela para testar
  A2. Criar um teste focado do estado/componente ou registrar uma verificação manual reproduzível.
- DEF-010 (fechado): a entrada do portal repassa `x-forwarded-for`. E2E rodado de novo em 24/11 sobre `docs/mvp-planning`
  (20ba826), portas 3100/3101 e Postgres de dev: `portal.e2e.ts` 5 de 5 passaram (modo padrão) e `pnpm e2e:auth`
  (`auth.e2e.ts` + `portal-access.e2e.ts`) 5 de 5 passaram. Sem gate registrado: o harness foi removido do projeto.
- E15-F05A, F05B, F06: `estado.json` sem etapas de refinamento e revisão; o harness as lista em "1b refinamento
  funcional". Atualização 24/11: refinamento feito (Opus, rodada 1, veredito ajustado; ver `revisao.md` de cada uma).
  Faltam a revisão visual do Joel (F05A A8, F05B A6, F06 A5), a revisão de código e os gates. Achados baixos de código
  para um cartão de correção: fallback `DEFAULT_MAX_AGE_SECONDS = 7200` em `apps/web/lib/api/portal.ts` (D6 pede 2400);
  "Sair" visível com cookie vencido; chave da F06 sem como desligar acesso de pessoa sem CPF.
- F01 a F04: gates de mutação e e2e do harness ainda por rodar (`pnpm gate`); mutation-auditor (Opus).
- `seed-admin.test.ts` (E14) estourou o hook de 10 s com a máquina carregada por outros agentes; não é do E15.

## Atualização de consistência (12/12/2026)

- E15-F07A documentava 30 tentativas e a 31ª; o limite vigente é 10 tentativas na janela de 60 s e a 11ª é recusada
  (E15 D4). O plano F07A foi alinhado ao limite atual.
- `pnpm verify` não executa Playwright. Os E2Es citados acima têm código-fonte, mas esta validação não comprova sua
  execução atual; o E2E autenticado de F07B continua dependendo do ambiente `PILLA_E2E_AUTH=1`.
