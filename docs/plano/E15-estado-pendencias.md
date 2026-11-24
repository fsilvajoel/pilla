# E15: pendências do estado (24/11)

Onda de implementação do E15 no worktree `pilla-wt-e15-impl` (branch `feat/e15-impl`).

## Feito
- F01 a F04 (API do portal) e F05A, F05B, F06 (web) já tinham código e testes na base; auditoria: todo critério A<n> dos
  planos F01 a F04 tem teste com o id no título. Cobertura medida de `access/**/portal*`, `lending/**/portal*` e
  `payments/public/loan-payments.ts`: 100% (236 testes passam).
- Cópias "LACUNA" de `portalAccessResponse` e dos schemas de lista e detalhe do portal em `apps/web/lib/api/portal.ts`
  e `portal-access.ts` trocadas pelos de `@pilla/schemas` (commit 221c580).

## Pendente
- E15-F07A (E2E do portal): escrito em 24/11 (`apps/web/e2e/portal.e2e.ts`, modo padrão, 5 testes verdes). Divergências
  do plano, sem mudar produção: (1) o plano fala em 30 CPFs e o 31º; os valores vigentes (`portal-policy.ts`) são 10
  tentativas por minuto por IP, e o teste usa 10 e o 11º, pela API com `X-Forwarded-For` próprio (a tela não consegue,
  ver DEF-010); (2) o plano manda semear o acesso direto no banco; o teste liga o acesso por `PUT /portal-access/{id}`
  (com a autenticação desligada a API age como o admin ativo do banco); (3) sessão de 10 min de inatividade e teto de
  40 min não têm E2E (não dá para esperar nem adiantar o relógio sem tocar no banco ou na produção); ficam nos testes HTTP
  da F02. O cartão não tem `estado.json`, então não há `scenarios` a atualizar.
- E15-F07B (E2E do ADMIN que habilita e desabilita): escrito em 24/11 (`apps/web/e2e/portal-access.e2e.ts`), roda só no
  modo `PILLA_E2E_AUTH=1` (`pnpm e2e:auth`; `playwright.config.ts` passou a listar os specs do modo). Usa a sessão salva
  do `globalSetup` (nenhum login novo) e lê a auditoria no banco só para leitura. **A2 do plano (pessoa sem CPF com a
  chave desabilitada) não tem E2E**: a API não cria pessoa sem CPF (`createPersonRequest` exige `cpf`, `updatePerson`
  não aceita `null`) e o import da E16 ainda não existe; criar a linha direto no banco é proibido aqui. Cobertura atual
  do A2: teste de componente da F06. Retomar quando o import da E16 existir.
- DEF-010 (fechado, branch `fix/def-010-portal-ip`): a entrada do portal passou a repassar `x-forwarded-for`. **Rodar o e2e
  F07A de novo** depois desta correção (não rodado aqui: portas ocupadas por outro agente). Conferido por leitura: o
  spec não depende do limite global (o limite de 10 é provado pela API com IP próprio e as entradas pela tela, poucas,
  sem cabeçalho de proxy, continuam contando no IP da conexão).
- E15-F05A, F05B, F06: `estado.json` sem etapas de refinamento e revisão; o harness as lista em "1b refinamento
  funcional". Atualização 24/11: refinamento feito (Opus, rodada 1, veredito ajustado; ver `revisao.md` de cada uma).
  Faltam a revisão visual do Joel (F05A A8, F05B A6, F06 A5), a revisão de código e os gates. Achados baixos de código
  para um cartão de correção: fallback `DEFAULT_MAX_AGE_SECONDS = 7200` em `apps/web/lib/api/portal.ts` (D6 pede 2400);
  "Sair" visível com cookie vencido; chave da F06 sem como desligar acesso de pessoa sem CPF.
- F01 a F04: gates de mutação e e2e do harness ainda por rodar (`pnpm gate`); mutation-auditor (Opus).
- `seed-admin.test.ts` (E14) estourou o hook de 10 s com a máquina carregada por outros agentes; não é do E15.
