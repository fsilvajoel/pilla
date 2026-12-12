# pilla

Sistema de gestão de empréstimos, em desenvolvimento. A visão técnica e os limites entre módulos estão em [docs/README.md](docs/README.md) e nas [RFCs](docs/rfc/).

## Configuração

As configurações e segredos ficam em variáveis de ambiente, num arquivo `.env` que não vai para o git.

```bash
cp .env.example .env
chmod 600 .env
# edite o .env e preencha os valores reais
```

O `.env.example` lista todas as variáveis com valores de exemplo; ao criar uma variável nova, inclua-a nele.

## Testes locais

Requisitos: Node.js 26 ou superior e pnpm 12.18.0 (versões declaradas no `package.json` e `.nvmrc`). Na raiz:

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm verify
```

`pnpm test` roda os testes automatizados dos workspaces; os testes de banco da API usam PGlite em processo e não precisam do banco de desenvolvimento. `pnpm verify` executa também as verificações estáticas. Esses comandos não fazem deploy nem alteram o banco local. A rotina completa de testes e os pré-requisitos de E2E estão em [docs/dev/testes-locais.md](docs/dev/testes-locais.md).

Para subir o PostgreSQL de desenvolvimento, migrar e semear dados fictícios, siga [Banco local de desenvolvimento](docs/dev/banco-local.md). Os testes E2E usam essa aplicação e esse banco: rode-os somente contra um banco local descartável, pois criam dados de teste.
