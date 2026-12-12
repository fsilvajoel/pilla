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
| `POSTGRES_USER` | `pilla` |
| `POSTGRES_PASSWORD` | senha forte, só letras e números, diferente por ambiente |
| `POSTGRES_DB` | `pilla` |

4. Domínio **só no serviço `web`**, porta 3000 (na tela: `https://seu-dominio:3000`). `api` e `postgres` ficam sem domínio.
5. Desligar o *Auto Deploy*: quem dispara é o GitHub, depois das imagens prontas.

O cookie de sessão é `Secure`: o acesso precisa ser por HTTPS.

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
- **Backup:** o banco vive no volume `pgdata`; configurar dump periódico antes de usar dados reais.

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
