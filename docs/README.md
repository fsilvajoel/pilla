# Documentação do pilla

O pilla é um **produto de estudo**: um sistema de gestão de empréstimos usado para provar conceitos de arquitetura escalável e sólida. Toda decisão fica escrita **antes** do código, e os agentes que constroem o código se guiam por estes documentos.

## Tipos de documento

| Tipo | Pasta | Responde | Quem decide |
|---|---|---|---|
| **PRD** (Product Requirements Document) | [prd/](prd/) | *O quê* e *por quê*: problema, usuários, escopo, regras de negócio, critérios de aceite | Joel (dono do produto) |
| **RFC** (Request for Comments) | [rfc/](rfc/) | *Como* (proposta técnica detalhada, aberta a discussão) | discutida; aprovada pelo Joel |
| **ADR** (Architecture Decision Record) | [adr/](adr/) | *Qual decisão* arquitetural foi tomada, por quê e com que consequências | aceita pelo Joel |
| **Legal** | [legal/](legal/) | Pontos jurídicos/regulatórios anotados, separados do produto | — |
| **Exploração** (EXP) | [exploracao/](exploracao/) | Pesquisa e opções para passos futuros; não autoriza implementar | Joel |

Fluxo: **PRD** define a necessidade → **RFC** propõe a solução → as decisões estruturais da RFC viram **ADRs** curtas e definitivas.

## Regras para agentes construtores de código

> O guia completo (fluxo TDD, travas, papéis, definição de pronto) está em [AGENTS.md](../AGENTS.md); travas em [travas.md](travas.md), e memória curada em [docs/memoria/](memoria/README.md).

1. **Antes de implementar, leia**: o PRD vigente, as RFCs relacionadas e **todas as ADRs com status `Aceito`**.
2. Implemente só o que está em PRD/RFC com status `Aprovado` e ADR `Aceito`. Status `Proposto`/`Em discussão` = não implementar; perguntar.
3. **Cite os IDs** nos commits e PRs (ex.: `RN-C05`, `ADR-0003`).
4. Encontrou conflito ou lacuna? **Não decida sozinho**: registre em uma RFC (nova ou existente) e pergunte.
5. Uma ADR aceita **não é editada**; se a decisão mudar, cria-se uma nova ADR que a **substitui** (`Substituída por ADR-XXXX`).
6. **Nomes no código em inglês**, conforme o [glossário](glossario.md); documentação e comentários em pt-BR ([ADR-0012](adr/0012-idioma-codigo-ingles-docs-portugues.md)).
7. Respeite as fronteiras de domínio ([RFC-001](rfc/RFC-001-dominios-e-integracao.md)): um módulo nunca grava dados de outro.

## Índice

### PRD
- [PRD-001 — MVP de gestão de empréstimos](prd/PRD-001-mvp-gestao-emprestimos.md) · Aprovado
- [PRD-002 — Gerenciamento de administradores](prd/PRD-002-gerenciamento-administradores.md) · Aprovado
- [PRD-006 — Filtro de pagamentos por nome da pessoa](prd/PRD-006-filtro-pagamentos-por-nome.md) · Aprovado

### RFC
- [RFC-001 — Domínios, modelo e integração entre módulos](rfc/RFC-001-dominios-e-integracao.md) · Aprovado
- [RFC-002 — Motor de cálculo financeiro](rfc/RFC-002-motor-de-calculo-financeiro.md) · Aprovado
- [RFC-003 — Stack tecnológica](rfc/RFC-003-stack-tecnologica.md) · Aprovado
- [RFC-004 — Contrato da API e catálogo de eventos](rfc/RFC-004-api-e-eventos.md) · Aprovado
- [RFC-005 — Modelo físico do banco](rfc/RFC-005-modelo-fisico-banco.md) · Aprovado
- [RFC-006 — Juros mensais com reforço](rfc/RFC-006-juros-mensais-com-reforco.md) · Aprovado
- [RFC-007 — Desconto na quitação antecipada](rfc/RFC-007-desconto-na-quitacao.md) · Aprovado

### ADR
| # | Decisão | Status |
|---|---|---|
| [0001](adr/0001-registrar-decisoes-em-adr-rfc-prd.md) | Registrar decisões em PRD, RFC e ADR | Aceito |
| [0002](adr/0002-monolito-modular.md) | Monólito modular com fronteiras de domínio | Aceito |
| [0003](adr/0003-eventos-de-dominio-com-outbox.md) | Integração entre módulos por eventos de domínio com outbox | Aceito |
| [0004](adr/0004-dinheiro-em-centavos.md) | Dinheiro em centavos inteiros; taxas em pontos-base inteiros | Aceito |
| [0005](adr/0005-valores-derivados.md) | Valores derivados não são fonte da verdade | Aceito |
| [0006](adr/0006-registros-imutaveis-e-auditoria.md) | Registros financeiros imutáveis e auditoria | Aceito |
| [0007](adr/0007-controle-de-acesso-por-papeis.md) | Controle de acesso por papéis (ADMIN e CLIENTE) | Aceito |
| [0008](adr/0008-condicoes-congeladas-no-contrato.md) | Condições congeladas no contrato | Aceito |
| [0009](adr/0009-funcionalidades-opcionais-como-modulos.md) | Funcionalidades opcionais como módulos plugáveis | Aceito |
| [0010](adr/0010-stack-typescript-ponta-a-ponta.md) | TypeScript ponta a ponta (NestJS, Next.js, PostgreSQL) em monorepo | Aceito |
| [0011](adr/0011-autenticacao-cpf-senha-sessao.md) | Acesso do cliente só por CPF (leitura) e do ADMIN por login e senha | Aceito |
| [0012](adr/0012-idioma-codigo-ingles-docs-portugues.md) | Código em inglês, documentação em português | Aceito |
| [0013](adr/0013-estado-no-frontend.md) | Gerenciamento de estado no frontend | Aceito |
| [0014](adr/0014-orquestracao-por-feature.md) | Orquestração dos agentes por feature | Substituída por ADR-0015 |
| [0015](adr/0015-harness-ada-externo-agnostico.md) | Harness Ada externo e agnóstico ao modelo | Aceito (suspenso na entrega do MVP) |
| [0016](adr/0016-issues-do-github-em-ptbr-espelhando-docs.md) | Issues do GitHub em pt-BR espelhando os docs | Aceito (V2) |
| [0017](adr/0017-estrategia-de-testes.md) | Estratégia de testes: quando usar TDD e contrato primeiro | Aceito |
| [0018](adr/0018-cobranca-pix-no-portal.md) | Cobrança Pix no portal com aviso de pagamento | Aceito |
| [0019](adr/0019-lembretes-na-agenda-do-cliente.md) | Lembretes de pagamento na agenda do cliente | Aceito |
| [0020](adr/0020-chave-pix-de-recebimento-do-sistema.md) | Chave Pix de recebimento única do sistema (altera a 0018) | Aceito |
| [0021](adr/0021-dados-iniciais-no-comando-de-migracao.md) | Dados iniciais criados pelo comando de migração | Proposto |
| [0022](adr/0022-edicao-de-contrato-ativo-sem-pagamento.md) | Edição de contrato ativo sem pagamento (altera a 0006 e a 0008) | Aceito (09/12/2026) |
| [0023](adr/0023-parcelas-por-periodo-e-alocacao-sem-parcela.md) | Parcelas gravadas por período e alocação sem parcela (altera a 0018) | Aceito |
| [0024](adr/0024-desconto-na-quitacao-antecipada.md) | Desconto na quitação antecipada (altera RN-C08 e RN-R05) | Aceito (09/12/2026) |
| [0025](adr/0025-cancelamento-de-contrato.md) | Cancelamento de contrato com estorno no Caixa (altera a 0006 em RN-C06) | Proposto |
| [0026](adr/0026-fila-de-jobs-para-lembretes.md) | Fila de jobs para lembretes de parcela vencendo | Proposto |

### Exploração
- [EXP-001 — Validação do pagamento Pix e comprovante pelo portal](exploracao/EXP-001-validacao-pagamento-pix.md) · Exploração

### Glossário
- [Glossário português → código](glossario.md) — nomes obrigatórios no código

### Legal
- [Pontos legais e regulatórios](legal/pontos-legais.md)

## Modelos
- [Modelo de ADR](adr/_modelo.md) · [Modelo de RFC](rfc/_modelo.md)
