# pilla

Projeto do Joel, desenvolvido na VM 258 `dev` (`~/code/pilla`). Regras gerais da casa e como chamar a Alice: `~/.claude/CLAUDE.md`.

## O que é

Sistema de gestão de empréstimos (financeira), modular. Produto de estudo de arquitetura escalável. **Antes de codar, leia `AGENTS.md` e `docs/README.md`** (PRD, RFCs, ADRs e regras para agentes). Só implementar PRD/RFC aprovados e ADRs aceitas; citar os IDs nos commits.

## Regras do projeto

- Repositório **público**: nada de IP, senha, token ou detalhe da infraestrutura em arquivo versionado.
- Commits pequenos; `main` sempre funcionando.
- Idioma (ADR-0012): código, commits e títulos de PR em **inglês**; docs, comentários de código, corpo de PR e textos do sistema em **pt-BR**. Nomes do domínio: `docs/glossario.md`.
- **Harness Ada suspenso nesta entrega do MVP** (decisão do Joel, 24/11/2026): nada dele roda no `pnpm verify`, no lefthook nem no `.claude/settings.json`, e ninguém deve planejar, medir ou bloquear nada por gate, `estado.json`, `check:status` ou revisão de testes/mutação. Os arquivos continuam no repositório (`scripts/gates.mts`, `guard-hook.mts`, `.claude/agents`, `harness.project.yaml`, link `.claude/skills`) e **não podem ser apagados**: só desassociados. Depois de validar em staging/produção, o Joel decide se volta com o harness. Só o Claude trabalha aqui, no fluxo simples do `AGENTS.md`.

## Configuração e segredos (`.env`)

- `.env`: valores reais (senhas, tokens, chaves, URLs internas). **Nunca vai para o git** (está no `.gitignore`), permissão `600`. Não exibir o conteúdo dele em respostas, logs ou commits, e não mandá-lo à Alice.
- `.env.example`: vai para o git. Mesmas variáveis do `.env`, com valores de exemplo e um comentário por variável.
- Variável nova: adicionar no `.env` **e** no `.env.example` no mesmo commit.
- O código lê tudo do ambiente (`.env`); nada de segredo escrito no código.
- Antes de cada commit: `git status` e conferir que o `.env` não aparece.
