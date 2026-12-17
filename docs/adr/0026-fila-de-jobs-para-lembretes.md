# ADR-0026: fila de jobs para lembretes de parcela vencendo

| Campo | Valor |
|---|---|
| Status | Proposto |
| Data | 2026-12-09 |
| Origem | pedido do Joel de 09/12/2026 |

## Contexto

Os lembretes de parcela vencendo (ADR-0019) precisam ser agendados com data futura (véspera e dia do vencimento) e reexecutados se o processo falhar. O projeto já usa Postgres e possui um mecanismo de outbox com poller agendado a cada 2 s (`apps/api/src/core/infra/outbox-poller.ts`). A decisão deve considerar: (1) usar o Postgres que já existe ou introduzir Redis; (2) agendamento confiável com data/hora exata; (3) reexecução automática em falha; (4) simplicidade operacional.

## Decisão

Usaremos **pg-boss** (fila de jobs no Postgres) para agendar e executar os lembretes de parcela vencendo.

- Agendamento: `sendAfter('payment-reminder', payload, {}, dueDateMinus1Day)` e `sendAfter('payment-reminder', payload, {}, dueDate)` para os dois alarmes (véspera e dia), conforme a API `sendAfter` que aceita `Date` ISO 8601.
- Reexecução: `retryLimit` (padrão 2), `retryDelay` e `retryBackoff` configuráveis no envio do job; falhas transitórias são retentadas automaticamente.
- Sem dependência nova de infraestrutura: usa o Postgres já provisionado; o esquema é criado via `getConstructionPlans('pgboss')` (SQL padrão, sem extensão).
- Integração com o outbox existente: o worker do pg-boss pode publicar eventos no outbox para que o poller atual já despache (ex.: notificação por e-mail/WhatsApp), mantendo o padrão de "somente leitura" do portal.

## Consequências

### Positivas
- **Zero nova infraestrutura**: não há Redis para provisionar, monitorar, fazer backup nem rotacionar credenciais.
- **Confiabilidade transacional**: o agendamento e a execução ficam no mesmo banco do domínio; não há janela de inconsistência entre "job agendado" e "dados da parcela".
- **Reexecução nativa**: `retryLimit`, `retryDelay`, `retryBackoff` e `retryDelayMax` cobrem falhas transitórias sem código extra.
- **Observabilidade**: tabela `pgboss_job` expõe estado (`created`, `active`, `completed`, `failed`, `retry`), `startAfter`, `attemptsMade`; dá para consultar e reenfileirar manualmente.
- **Cron/RRULE nativo**: se no futuro houver necessidade de recorrência (ex.: lembrete semanal de inadimplência), `schedule()` aceita cron e RRULE (RFC 5545) com timezone.

### Negativas
- **Polling no worker**: o worker faz `fetch`/`work` com polling (LISTEN/NOTIFY reduz latência, mas não elimina).
- **Escala de escrita**: em volume altíssimo de jobs/segundo, o Postgres pode virar gargalo antes do Redis; não é o caso do MVP (dezenas de lembretes/dia).
- **Menos ecossistema de ferramentas visuais** que BullMQ/Redis (embora exista `@pg-boss/dashboard`).

### Obrigações para quem implementa
1. Criar migration com o SQL de `getConstructionPlans('pgboss')` no schema `pgboss`.
2. Configurar `PgBoss` com `connectionString` do pool da aplicação (sem segredo no código).
3. Definir queue `payment-reminder` com `retryLimit: 3`, `retryDelay: 60`, `retryBackoff: true`.
4. No worker, processar o job: ler a parcela, gerar o `.ics`/link (ADR-0019) e publicar evento no outbox (ex.: `ReminderSent`).
5. Testes: unitário do agendamento (mock do `sendAfter`), integração do worker (job real no banco de teste), contrato do payload.

## Alternativas consideradas

| Opção | Por que não |
|---|---|
| **BullMQ com Redis** | Exige provisionar, segurar, monitorar e fazer backup de um serviço Redis separado (Redis 6.0+ ou Valkey/Dragonfly). Aumenta a superfície de falha e o custo operacional. O projeto já tem Postgres; não há requisito de latência sub-segundo nem taxa de jobs que justifique Redis. |
| **pg_cron (extensão do Postgres)** | Exige extensão `pg_cron` no servidor (superusuário para instalar), roda *dentro* do banco como função SQL, não como job processado pelo Node; difícil de testar, versionar e reexecutar com payload tipado. Não atende ao modelo de worker da aplicação. |
| **Outbox poller atual (setInterval 2 s)** | O poller varre a tabela a cada 2 s; para agendar com data futura exata (véspera/dia do vencimento) precisaria de coluna `runAt` + índice + lógica de "pegar os vencidos", o que reimplementa uma fila. Não tem retry nativo, dead-letter nem visibilidade de estado. |
| **Node-cron / setTimeout em memória** | Não sobrevive a restart; perde jobs agendados se o processo cair. Inaceitável para lembrete de pagamento. |

## Referências

| ID da consulta | Biblioteca | Versão | Pergunta |
|---|---|---|---|
| context7-1 | pg-boss (/timgit/pg-boss) | sem versão fixada | como agendar um job recorrente ou com data futura |
| context7-2 | pg-boss (/timgit/pg-boss) | sem versão fixada | se há reexecução em falha |
| context7-3 | pg-boss (/timgit/pg-boss) | sem versão fixada | se exige extensão no Postgres |
| context7-4 | BullMQ (/taskforcesh/bullmq) | sem versão fixada | o que exige além do Redis |
| context7-5 | BullMQ (/taskforcesh/bullmq) | sem versão fixada | agendamento com retry / delayed jobs |

## O que o Joel precisa confirmar

1. **Aceita pg-boss como dependência de produção?** (MIT, ativo, 12.x)
2. **O schema `pgboss` no banco de produção pode ser criado via migration?** (SQL do `getConstructionPlans`)
3. **Os parâmetros de retry propostos (`retryLimit: 3`, `retryDelay: 60s`, `retryBackoff: true`) atendem à política de falha transitória?**
4. **pg-boss 12.x é compatível com o Node 26 exigido pelo `package.json` do projeto?**