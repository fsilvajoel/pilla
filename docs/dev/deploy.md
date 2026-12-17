# Deploy: GitHub Actions + Coolify

## Fluxo

`feature` → PR para `staging` → valida em staging → PR de `staging` para `main` → produção.

Cada push em `staging` ou `main`, ou execução manual (`workflow_dispatch`) nessas branches, roda `.github/workflows/deploy.yml`: `pnpm verify:static` e `pnpm test` (jobs paralelos), build das imagens (em paralelo com a verificação; o webhook só dispara com os três verdes) `pilla-api` e `pilla-web`, publicação no GHCR (tags: nome da branch e SHA) e chamada ao webhook do Coolify. O Coolify só baixa e sobe; não compila. `pnpm audit` é só informativo (não bloqueia) e o teste de mutação não roda no CI (`pnpm mutation` local).

## Configuração (uma vez)

### 1. GHCR

Depois do primeiro workflow, em cada pacote (`pilla-api`, `pilla-web`): *Package settings → Change visibility → Public*. Se preferir privado, faça `docker login ghcr.io` no servidor do Coolify com um token `read:packages`.

### 2. Coolify: um recurso por ambiente

No projeto, criar os ambientes `production` e `staging`. Em cada um:

1. *New Resource → Public Repository*, build pack **Docker Compose**.
2. Branch: `main` (produção) ou `staging`. Compose: `/infra/deploy/docker-compose.yml`.
3. Variáveis:

| Variável | Valor |
|---|---|
| `IMAGE_TAG` | `main` ou `staging` |
| `DATABASE_URL` | string de conexão do Supabase daquele ambiente (seção abaixo); marcar como segredo |

   Não há mais `POSTGRES_*` nem serviço `postgres` na stack: o compose exige `DATABASE_URL` (sem valor padrão) e falha na subida se ela faltar.

4. Domínio **só no serviço `web`**, porta 3000 (na tela: `https://seu-dominio:3000`). `api` fica sem domínio.
5. Desligar o *Auto Deploy*: quem dispara é o GitHub, depois das imagens prontas.

O cookie de sessão é `Secure`: o acesso precisa ser por HTTPS.

### 2.1. Banco: PostgreSQL gerenciado (Supabase)

O banco não roda mais em container. Cada ambiente usa o próprio projeto Supabase (recomendado: um projeto para `production` e outro para `staging`, nunca o mesmo banco).

1. Criar o projeto no Supabase, região **South America (São Paulo, `sa-east-1`)**, a mais próxima do servidor. Guardar a senha do banco no gerenciador de senhas; ela nunca entra no repositório.
2. Em *Connect*, copiar a string de conexão e montar `DATABASE_URL` com **`?sslmode=require`** no final. O driver (`pg`) lê o `sslmode` da própria URL; não há opção de SSL separada no código.
3. Escolher o tipo de conexão:

| Tipo | Porta | Uso |
|---|---|---|
| Direta (`db.<ref>.supabase.co`) | 5432 | Preferida se o servidor do Coolify tiver IPv6. A conexão direta do Supabase é IPv6; sem IPv6, use o pooler em modo sessão. |
| Pooler, modo **sessão** (`<região>.pooler.supabase.com`) | 5432 | Alternativa com IPv4. Usuário no formato `postgres.<ref>`. Compatível com tudo que a API usa. |
| Pooler, modo transação | 6543 | **Não usar** sem revisão (abaixo). |

   Senha com caracteres especiais precisa estar codificada na URL (`@` vira `%40`); ou use uma senha só de letras e números.

**Compatibilidade com o pooler.** A API usa o `pg.Pool` padrão (até 10 conexões) com `drizzle-orm/node-postgres` e consultas parametrizadas sem nome, e não usa `LISTEN/NOTIFY`. Os únicos recursos de sessão são `pg_advisory_xact_lock` (limite de login por IP e aviso de Pix), que vivem dentro de uma transação e por isso também funcionam no modo transação. Mesmo assim, o modo transação (6543) fica fora do que foi validado: prepared statements nomeados e `LISTEN` quebram nele. Se uma feature futura usar um deles, volte para conexão direta ou modo sessão. O plano gratuito limita o número de conexões do pooler: se aparecer `max clients reached`, reduza o pool da API.

**Migrações.** O contêiner da `api` roda `scripts/migrate.mts` antes de iniciar (CMD da imagem), então toda subida aplica as migrações pendentes e os dados iniciais na `DATABASE_URL` externa, de forma idempotente. Para rodar sem subir a API (primeira carga, diagnóstico), use o terminal do container `api` no Coolify:

```sh
node --import tsx scripts/migrate.mts
```

Ou, de uma máquina com o repositório e acesso de rede ao banco: `cd apps/api && DATABASE_URL=<url> node --import tsx scripts/migrate.mts` (o script `db:migrate` lê o `.env`; não coloque a URL de produção no `.env` de desenvolvimento).

### 3. API do Coolify

1. *Settings → Advanced*: habilitar o acesso à API.
2. *Keys & Tokens → API tokens*: criar um token com permissão de deploy.
3. Em cada recurso, aba *Webhooks*: copiar a URL de deploy, trocando o endereço local pelo endereço público.

### 4. GitHub

Em *Settings → Environments*, criar `production` e `staging`, cada um com os secrets `COOLIFY_WEBHOOK` (URL do recurso daquele ambiente) e `COOLIFY_TOKEN`. O repositório é público: endereços e tokens só em secrets.

Se houver Cloudflare Access ou desafio anti-bot na frente do Coolify, o runner do GitHub é bloqueado: libere o caminho `/api/v1/deploy`.

### 5. Dados iniciais e primeiro admin

Os dados mínimos (parâmetros padrão de empréstimo e a conta "Conta principal") são criados sozinhos na subida da API, junto das migrações, só se ainda não existirem ([ADR-0021](../adr/0021-dados-iniciais-no-comando-de-migracao.md)). Nada é sobrescrito.

O primeiro admin continua manual. No terminal do container `api` (aba *Terminal* do Coolify):

```sh
node --import tsx scripts/seed-admin.mts --username <nome> --allow-remote
```

## IP do cliente (Cloudflare Tunnel)

O limite de tentativas, os registros de acesso, a auditoria e as sessões usam o IP do cliente. O caminho é Cloudflare Tunnel → proxy do Coolify → `web` → `api`, e o compose liga `PILLA_TRUST_CF_CONNECTING_IP=true` nos dois serviços:

- o `web` lê só `CF-Connecting-IP`, aceita apenas um IP válido e descarta o `X-Forwarded-For` recebido;
- a `api` aceita o valor repassado só quando a conexão vem do loopback ou de rede privada;
- sem o cabeçalho (ou inválido), vale o IP do container `web`: o limite passa a ser compartilhado, nunca contornado.

**Premissa obrigatória:** a aplicação só pode ser alcançável pelo túnel. Se o proxy do Coolify estiver acessível direto pela internet, qualquer pessoa envia `CF-Connecting-IP` e falsifica o IP, contornando os limites e sujando a auditoria. Antes de publicar, feche o acesso direto (firewall) ou retire a variável do compose. A `api` continua sem porta publicada e sem domínio.

A variável vem desligada por padrão; em desenvolvimento, deixe assim.

## Proteções da imagem

- As imagens definem `APP_ENV=production`: a API não sobe com `PILLA_AUTH_ENFORCED=false`, e o web ignora esse valor e `PILLA_COOKIE_SECURE=false`.
- O web envia cabeçalhos de segurança (`apps/web/lib/security-headers.ts`).
- `api` e `web` rodam como usuário não root, sem capacidades Linux e sem ganho de privilégio (compose).

## Operação

- **Migrações** e os dados iniciais rodam na subida da API.
- **Voltar versão:** trocar `IMAGE_TAG` pelo SHA anterior e fazer *Redeploy* (migrações não são desfeitas).
- **Backup:** o Supabase faz backups do projeto (a retenção e a restauração pontual dependem do plano; confira em *Database → Backups*). Isso não basta como única cópia: mantenha também um `pg_dump` próprio, agendado, em `tank/backup/prod-pg` (abaixo).

### Backup agendado com `pg_dump`

Num servidor com o cliente `postgresql-client` na versão do Supabase (17 ou superior) e acesso ao banco, guarde a URL de conexão num arquivo só do usuário (`~/.config/pilla/prod-db.url`, modo 600) e agende, por exemplo, uma vez por dia no cron:

```sh
#!/bin/sh
# /usr/local/bin/pilla-pg-backup.sh
set -eu
DEST=/tank/backup/prod-pg
umask 077
mkdir -p "$DEST"
pg_dump --format=custom --no-owner --no-privileges "$(cat ~/.config/pilla/prod-db.url)" \
  --file "$DEST/pilla-$(date +%Y%m%d-%H%M).dump"
find "$DEST" -name "pilla-*.dump" -mtime +30 -delete
```

```
15 3 * * * /usr/local/bin/pilla-pg-backup.sh
```

Use a conexão direta ou do pooler em modo sessão (o `pg_dump` não funciona bem no modo transação). Teste a restauração de tempos em tempos: backup que nunca foi restaurado não é backup.

### Restaurar um dump

Num banco vazio (projeto novo ou recém-recriado):

```sh
pg_restore --no-owner --no-privileges --dbname "<DATABASE_URL>" /tank/backup/prod-pg/pilla-AAAAMMDD-HHMM.dump
```

Restaure **antes** da primeira subida da API contra esse banco, ou use `--clean --if-exists` se as migrações já tiverem criado as tabelas. Depois suba a API: as migrações pendentes (se houver) são aplicadas por cima.

## Plano de recuperação

Cenário vivido: a VM do Coolify perdeu o disco, e com ele o container `postgres` e o volume `pgdata`. Como não havia dump, **os dados de produção foram perdidos** (pessoas, contratos, pagamentos, contas e usuários, inclusive o admin). O que continua existindo: o código, as imagens no GHCR e os secrets do GitHub.

Para recriar:

1. Reinstalar o Coolify e recriar os recursos `production` e `staging` (seção 2), sem serviço `postgres`.
2. Criar o projeto Supabase (seção 2.1) e definir `DATABASE_URL` no recurso.
3. Fazer o deploy: a API aplica as migrações e cria os dados iniciais (parâmetros padrão e a "Conta principal").
4. Criar o primeiro admin (seção 5).
5. Se existir um dump (`tank/backup/prod-pg` ou backup do Supabase), restaurá-lo conforme acima, no lugar dos passos 3 e 4.
6. Conferir `GET /api/v1/health` (campo `database: "up"`) e fazer um login.
7. Reconfigurar os secrets `COOLIFY_WEBHOOK` e `COOLIFY_TOKEN` do GitHub se o Coolify novo tiver outras URLs e tokens.

A partir daqui, o banco fica fora da VM da aplicação: perder o servidor do Coolify não perde mais os dados.

## Logs (Grafana + Loki)

Arquivos em `infra/observability/`. Endereços e tokens ficam fora do repositório.

- **Coletor:** no servidor do Coolify, copie `config.alloy` e `docker-compose.yml` para uma pasta e rode `LOKI_PUSH_URL=<url>/loki/api/v1/push PILLA_LOG_HOST=<nome> docker compose up -d`. Ele lê só os containers do projeto `pilla`; os ambientes precisam se chamar `staging` e `production`. O Loki não deve ser exposto na internet sem autenticação.
- **Dashboard:** `GRAFANA_URL=<url> infra/observability/import-grafana.sh`, com um token de service account (papel *Editor*) em `~/.config/pilla/grafana.token` (modo 600).
- **Dados pessoais:** o coletor descarta parâmetros de consulta e detalhes do Postgres e mascara documentos, e-mails, telefones e segredos. É uma rede de segurança por padrão de texto (não pega nomes nem endereços): a aplicação não deve logar esses dados.

## Problemas comuns

O job `deploy` imprime o código HTTP, o cabeçalho `server` e o começo da resposta.

- **403 com `server: cloudflare`** (página HTML): a Cloudflare bloqueou o runner do GitHub. Liberar `/api/v1/deploy` no Access/WAF (regra *Bypass* ou *Skip*).
- **403 do Coolify** (JSON): API desligada (*Settings → Advanced*), token sem permissão `deploy`, token de outro time, ou lista de IPs permitidos da API que não inclui o GitHub (deixe vazia ou `0.0.0.0/0`; o token continua obrigatório).
- **401**: token inválido. Cole só o token, sem `Bearer`.
- **404**: URL do webhook errada (copie da aba *Webhooks* do recurso, trocando o endereço local pelo público).
- **405** (`This endpoint has changed to a POST request.`): o webhook foi chamado com GET; o Coolify 4.x exige POST.
- **Bot Fight Mode** da Cloudflare (plano free) não pode ser pulado por regra; por isso o webhook usa um hostname *somente DNS* (`hook.`), que no proxy reverso só encaminha `/api/v1/deploy` e devolve 404 no resto.
