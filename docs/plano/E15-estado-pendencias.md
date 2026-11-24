# E15: pendências do estado (24/11)

Onda de implementação do E15 no worktree `pilla-wt-e15-impl` (branch `feat/e15-impl`).

## Feito
- F01 a F04 (API do portal) e F05A, F05B, F06 (web) já tinham código e testes na base; auditoria: todo critério A<n> dos
  planos F01 a F04 tem teste com o id no título. Cobertura medida de `access/**/portal*`, `lending/**/portal*` e
  `payments/public/loan-payments.ts`: 100% (236 testes passam).
- Cópias "LACUNA" de `portalAccessResponse` e dos schemas de lista e detalhe do portal em `apps/web/lib/api/portal.ts`
  e `portal-access.ts` trocadas pelos de `@pilla/schemas` (commit 221c580).

## Pendente
- E15-F07A (E2E do portal): plano existe, mas depende de E10-T18 (infra do E2E, não entregue) e esta onda não roda e2e
  (portas 3100/3101 do agente da E14). Não escrito para não entregar E2E sem ver vermelho e verde. Próximo passo:
  implementador (Sonnet) depois da E10-T18.
- E15-F07B (E2E do ADMIN que habilita e desabilita): depende do login do ADMIN da E14 e do E2E de login. Aguarda a E14.
- E15-F05A, F05B, F06: `estado.json` sem etapas de refinamento e revisão; o harness as lista em "1b refinamento
  funcional". Atualização 24/11: refinamento feito (Opus, rodada 1, veredito ajustado; ver `revisao.md` de cada uma).
  Faltam a revisão visual do Joel (F05A A8, F05B A6, F06 A5), a revisão de código e os gates. Achados baixos de código
  para um cartão de correção: fallback `DEFAULT_MAX_AGE_SECONDS = 7200` em `apps/web/lib/api/portal.ts` (D6 pede 2400);
  "Sair" visível com cookie vencido; chave da F06 sem como desligar acesso de pessoa sem CPF.
- F01 a F04: gates de mutação e e2e do harness ainda por rodar (`pnpm gate`); mutation-auditor (Opus).
- `seed-admin.test.ts` (E14) estourou o hook de 10 s com a máquina carregada por outros agentes; não é do E15.
