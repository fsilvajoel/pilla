# E14: pendências de estado e de plano (24/11)

## Feito nesta onda
- DEC-E14-02: `@CurrentActor()` obrigatório (401 sem ator) e `@OptionalActor()` para `@Public()`.
- E14-T12: `apps/web/e2e/auth.e2e.ts` (C1 a C4) e `global-setup.config.ts` (admin `e2e-admin`, senha aleatória pelo stdin do `db:seed-admin`, `storageState` em `e2e/.auth/`). Rodar com `pnpm --filter @pilla/web e2e:auth` (PILLA_E2E_AUTH=1; sobe API e Next com autenticação ligada em 3101/3100).

## Desvios do plano F07 (para o Opus decidir)
- O plano diz que os e2e existentes passam a usar o `storageState`. Eles seguem com `PILLA_AUTH_ENFORCED=false` (ordem do Joel), então não precisam de sessão; o `storageState` só é usado pelo C4. Se um dia a autenticação ligar em todos, trocar `use.storageState` no config.
- `globalSetup` e helpers estão em `e2e/global-setup.config.ts`: o Playwright exige `export default` no globalSetup e o lint (travas §3) só libera esse padrão em arquivos `*.config.*`.
- `e2e` padrão e `e2e:auth` não rodam juntos (mesmas portas 3100/3101, servidores com env diferente).
- D9 do plano escreve `pnpm --filter @pilla/api db:seed-admin -- --username <nome>`; com o pnpm atual o `--` extra chega ao script e quebra. Usar sem o `--`. Ajustar o texto de D9 e o README.

## Sem `estado.json` / gates
- E14-F07 não tem `estado.json`; E14-F06 sem `tests`. Gates só via `pnpm gate`, não rodados aqui. Cartão E14-T11 não citado no commit 8b7af93.
