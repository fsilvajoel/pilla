# Testes locais

Execute os comandos na raiz do repositório, com Node.js 26 ou superior, pnpm 12.18.0 e dependências instaladas (`pnpm install --frozen-lockfile`).

## Testes automatizados e verificação

```bash
pnpm test
pnpm verify
```

`pnpm test` roda os testes dos workspaces (API, web e pacotes). Os testes da API criam um banco PGlite temporário em processo, aplicam as migrações e o descartam ao terminar; não precisam de Docker, `.env` ou do banco local. O padrão é serial na máquina local; `TEST_MAX_WORKERS` pode aumentar o paralelismo se houver memória suficiente.

`pnpm verify` roda `pnpm verify:static` e `pnpm test`. A verificação estática inclui checks do projeto, lint, typecheck e dependency-cruiser. Ela não roda E2E nem mutação; esta última fica disponível separadamente por `pnpm mutation` e não faz parte do CI.

## Testes E2E (web)

E2E não é necessário para `pnpm verify` e usa serviços locais reais. Antes de executar:

1. Prepare o PostgreSQL de desenvolvimento, as variáveis e os dados fictícios seguindo [Banco local de desenvolvimento](banco-local.md).
2. Confira que `DATABASE_URL` no `.env` raiz aponta somente para esse banco local, já migrado e semeado. Os testes criam registros de teste; não use banco de produção nem dados reais.
3. Tenha o Chromium do Playwright instalado. Se necessário: `pnpm --filter @pilla/web exec playwright install chromium`.
4. Execute:

   ```bash
   pnpm e2e
   ```

O Playwright inicia/reutiliza a API em `127.0.0.1:3101` e o web em `127.0.0.1:3100`. O modo autenticado é separado e roda apenas os specs de login e acesso ao portal:

```bash
pnpm --filter @pilla/web e2e:auth
```

Esse modo também cria ou atualiza o admin local `e2e-admin`. O Playwright usa um worker e não deve ser executado em paralelo com outra instância E2E, pois as portas são compartilhadas.
