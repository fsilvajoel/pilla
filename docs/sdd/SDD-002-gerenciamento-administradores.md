# SDD-002 — Gerenciamento de administradores

| Campo | Valor |
|---|---|
| Status | Rascunho para validação |
| PRD | [PRD-002](../prd/PRD-002-gerenciamento-administradores.md) |
| RFC | (a definir) |
| ADR | (a definir) |
| Dono | Joel |
| Criado | 2026-12-16 |

---

## 1. Contexto e objetivo técnico

O módulo `access` (M6) já detém usuários, papéis e sessões. A tabela `access.admin_users` (RFC-005 §7) armazena contas `ADMIN` com login único, hash Argon2id, estado ativo e último acesso. Não há interface para consultar ou manter essas contas; toda operação exige intervenção direta no banco.

**Objetivo:** expor, por meio da aplicação, uma tela autenticada para listar, criar, editar, redefinir senha, ativar e desativar contas `ADMIN`, preservando autenticação, sessões e auditoria existentes, sem permitir que a última conta ativa seja desativada.

**Princípios adotados:**
- Código em inglês, documentação e comentários em pt-BR (ADR-0012).
- Nomes conforme glossário (docs/glossario.md).
- Módulo `access` é dono de `admin_users`, `sessions` e `audit_log` (ADR-0007).
- Nenhum outro módulo lê ou grava tabelas de `access` (ADR-0002).
- Senha/hash nunca expostos em resposta, URL, log ou auditoria (RN-A08).
- Proteção da última conta ativa garantida no servidor e no armazenamento, inclusive sob concorrência (RN-A12).
- Erros em `application/problem+json` com `code` estável (RFC-004 §6).
- Testes antes do código (TDD, AGENTS.md §3).

---

## 2. Arquitetura proposta

A feature segue a estrutura modular existente (RFC-001 §3, RFC-003 §4.1):

```
apps/api/src/access/
  application/
    admin-users.service.ts        # regras de negócio: listar, criar, editar, redefinir senha, ativar/desativar
    admin-users.service.test.ts
  domain/
    admin-user.ts                 # tipos puros, validações de login/senha (sem framework)
    admin-user.test.ts
  http/
    admin-users.controller.ts     # endpoints REST
    admin-users.http.test.ts
  infra/
    admin-user-repository.ts      # estende o existente com listagem, busca, update, contagem ativas
    admin-user-repository.test.ts
  schema.ts                       # tabela admin_users já existe; nenhuma nova tabela
```

**Camadas:**

| Camada | Responsabilidade | Tecnologia |
|---|---|---|
| `domain/` | Tipos puros, validação de login (trim, case-insensitive), regras de senha (reusa `hashPassword`/`verifyPassword` existentes) | TS puro, sem framework |
| `application/` | Orquestração: transações, auditoria, encerramento de sessões, proteção da última conta ativa | NestJS Injectable + Drizzle transactions |
| `infra/` | Leitura/escrita em `access.admin_users` e `access.sessions` | Drizzle ORM |
| `http/` | Controllers NestJS, validação Zod, tradução de erros para `ProblemException` | NestJS + Zod |
| Frontend | Server Components + Server Actions, componentes shadcn/ui existentes | Next.js App Router |

**Padrões reutilizados:**
- `ProblemException` com `code` do catálogo existente (RFC-004 §6).
- `recordAudit` de `core/public/audit` (ADR-0006).
- `adminUserRepository` existente (findByUsername, findFirstActive, setLastLogin).
- `createAdminSession`, `endSession`, `resolveAdminSession` existentes.
- Guard global `AdminSessionGuard` já exige sessão ADMIN em toda rota não pública (ADR-0011).
- `newId` de `core/public/ids` (UUID v7).
- `hashPassword`/`verifyPassword` de `access/domain/password` (Argon2id).

---

## 3. Fluxo da funcionalidade

### 3.1 Listagem e consulta (RF-80 a RF-84)

```
Admin abre /administradores
  → Server Component carrega lista (GET /admin-users?search=&active=&limit=&cursor=)
  → Renderiza tabela com login, estado, criação, último acesso
  → Busca por login (case-insensitive) e filtro por ativo/inativo
  → Estados: carregamento, vazio, erro explícito
```

### 3.2 Cadastro (RF-85, RF-87, RN-A06 a RN-A09)

```
Admin clica "Novo administrador"
  → Abre diálogo com login, senha, confirmação de senha
  → Validação client-side (Zod) + server-side
  → POST /admin-users { username, password }
  → Serviço: trim, verifica unicidade case-insensitive, hash Argon2id, insere ativo
  → Auditoria: ator, ação "ADMIN_USER_CREATED", entidade admin_user, sem senha/hash
  → Retorna conta criada (sem senha)
```

### 3.3 Edição de login (RF-86)

```
Admin seleciona conta na lista
  → Abre diálogo "Editar login" com login atual
  → PATCH /admin-users/{id} { username, version }
  → Serviço: verifica unicidade case-insensitive (excluindo a própria conta), controle de versão
  → Auditoria: antes/depois com login (sem senha)
```

### 3.4 Redefinição de senha de outra conta (RF-88, RN-A10)

```
Admin seleciona conta na lista
  → Abre diálogo "Redefinir senha" com nova senha + confirmação
  → POST /admin-users/{id}/reset-password { password }
  → Serviço: hash Argon2id, atualiza senha, incrementa version, encerra sessões da conta
  → Auditoria: ator, ação "ADMIN_PASSWORD_RESET", sem senha/hash
```

### 3.5 Alteração da própria senha (RF-87)

```
Admin usa fluxo existente de alteração de senha da própria conta
  → (fora do escopo deste SDD; reutiliza endpoint existente)
```

### 3.6 Desativação (RF-90 a RF-92, RN-A11, RN-A12)

```
Admin solicita desativação de conta ativa
  → Confirmação explícita (dialog destrutivo)
  → PATCH /admin-users/{id}/deactivate { version }
  → Serviço: transação, verifica atômica que permanece ≥ 1 conta ativa (FOR UPDATE ou contagem condicional)
  → Desativa conta, encerra sessões (DELETE sessions WHERE admin_user_id = ? AND role = 'ADMIN')
  → Auditoria: ator, ação "ADMIN_USER_DEACTIVATED"
  → Se última ativa: recusa com 409 e mensagem clara
```

### 3.7 Reativação (RF-89)

```
Admin seleciona conta desativada
  → PATCH /admin-users/{id}/activate { version }
  → Serviço: ativa conta
  → Auditoria: ator, ação "ADMIN_USER_ACTIVATED"
```

---

## 4. Modelo de dados necessário

### 4.1 Tabela existente: `access.admin_users`

Já existe (RFC-005 §7, migração `0000_access_schema.sql`):

| Coluna | Tipo | Regra |
|---|---|---|
| id | uuid PK | UUID v7 |
| username | text NOT NULL UNIQUE | login único (case-sensitive no banco; a unicase é garantida na aplicação) |
| password_hash | text NOT NULL | Argon2id |
| active | boolean NOT NULL DEFAULT true | |
| last_login_at | timestamptz NULL | |
| created_at | timestamptz NOT NULL DEFAULT now() | |
| updated_at | timestamptz NOT NULL DEFAULT now() | |
| version | integer NOT NULL DEFAULT 1 | controle de concorrência otimista |

**Não são necessárias novas tabelas.** A proteção da última conta ativa é feita por consulta condicional dentro de transação (veja seção 5).

### 4.2 Tabela existente: `access.sessions`

Já existe. Usada para encerrar sessões de conta desativada ou senha redefinida.

### 4.3 Tabela existente: `core.audit_log`

Já existe. Usada para auditoria de todas as operações (RN-A13).

---

## 5. Alterações de banco de dados / migrations

**Nenhuma nova migration é necessária.** A tabela `access.admin_users` já existe com todas as colunas necessárias.

A única preocupação técnica é a **unicidade de login sem distinção de caixa (RN-A07)**. O banco tem `UNIQUE(username)` que é case-sensitive. A aplicação deve:

1. Normalizar: `trim()` + comparação case-insensitive na aplicação antes de gravar.
2. Para garantir unicidade case-insensitive no banco, duas opções:

   **Opção A (escolhida):** Índice único em `lower(username)` na tabela existente. Requer uma migration nova adicionando `CREATE UNIQUE INDEX` em `lower(username)`. Isso garante integridade no armazenamento mesmo sob concorrência.

   **Opção B:** Apenas validação na aplicação (SELECT antes de INSERT). Não protege contra race conditions.

**Decisão:** Opção A. Migration:

```sql
CREATE UNIQUE INDEX "admin_users_username_lower_unique" ON "access"."admin_users" (lower("username"));
```

Esta migration é **apenas aditiva** (não altera dados existentes), compatível com a regra de migrações só para frente (docs/travas.md §4.5).

---

## 6. APIs/endpoints necessários

Todos os endpoints estão sob `/admin-users` e exigem sessão ADMIN (guard global `AdminSessionGuard`).

| Método | Rota | Body | Resposta | RF/RN |
|---|---|---|---|---|
| GET | `/admin-users` | query: `search?`, `active?`, `limit?`, `cursor?` | `{ items: AdminUser[], nextCursor? }` | RF-80, RF-81, RF-82, RF-83 |
| POST | `/admin-users` | `{ username, password }` | `AdminUserResponse` | RF-85, RN-A07, RN-A08, RN-A09, RN-A13 |
| PATCH | `/admin-users/{id}` | `{ username, version }` | `AdminUserResponse` | RF-86, RN-A07, RN-A13 |
| POST | `/admin-users/{id}/reset-password` | `{ password }` | `{ id }` | RF-88, RN-A08, RN-A10, RN-A13 |
| PATCH | `/admin-users/{id}/activate` | `{ version }` | `AdminUserResponse` | RF-89, RN-A13 |
| PATCH | `/admin-users/{id}/deactivate` | `{ version }` | `AdminUserResponse` | RF-90, RF-91, RF-92, RN-A11, RN-A12, RN-A13 |

### 6.1 Schemas Zod (packages/schemas/src/api/access/admin-users.ts)

```typescript
import { z } from "zod";
import { idSchema } from "../../common";

export const adminUserListQuery = z.strictObject({
  search: z.string().trim().min(1).max(100).optional(),
  active: z.enum(["true", "false"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});

export type AdminUserListQuery = z.infer<typeof adminUserListQuery>;

export const createAdminUserRequest = z.strictObject({
  username: z.string().trim().min(1).max(100),
  password: z.string().min(6).max(200),
});

export type CreateAdminUserRequest = z.infer<typeof createAdminUserRequest>;

export const updateAdminUserRequest = z.strictObject({
  username: z.string().trim().min(1).max(100),
  version: z.number().int().nonnegative(),
});

export type UpdateAdminUserRequest = z.infer<typeof updateAdminUserRequest>;

export const resetPasswordRequest = z.strictObject({
  password: z.string().min(6).max(200),
});

export type ResetPasswordRequest = z.infer<typeof resetPasswordRequest>;

export const activateDeactivateRequest = z.strictObject({
  version: z.number().int().nonnegative(),
});

export type ActivateDeactivateRequest = z.infer<typeof activateDeactivateRequest>;

export const adminUserResponse = z.strictObject({
  id: idSchema,
  username: z.string().min(1).max(100),
  active: z.boolean(),
  createdAt: z.string().datetime({ offset: true }),
  lastLoginAt: z.string().datetime({ offset: true }).nullable(),
  version: z.number().int().nonnegative(),
});

export type AdminUserResponse = z.infer<typeof adminUserResponse>;

export const adminUserListResponse = z.strictObject({
  items: z.array(adminUserResponse),
  nextCursor: z.string().nullable(),
});

export type AdminUserListResponse = z.infer<typeof adminUserListResponse>;
```

### 6.2 Error codes (adicionar a packages/schemas/src/api/problem.ts)

Adicionar ao `errorCodeSchema`:

- `DUPLICATE_USERNAME` — 409 (login já existe, case-insensitive)
- `LAST_ACTIVE_ADMIN` — 409 (tentativa de desativar a última conta ativa)
- `ADMIN_NOT_FOUND` — 404

---

## 7. Regras de negócio

Todas as regras do PRD-002 se aplicam. Mapeamento para implementação:

| Regra | Onde é aplicada | Como |
|---|---|---|
| RN-A06 | Aplicação | Somente contas `ADMIN`; nenhum campo de papel na entrada/saída |
| RN-A07 | Aplicação + banco | `trim()` no login; comparação case-insensitive; índice único em `lower(username)` |
| RN-A08 | Aplicação | Senha nunca retornada, logada ou auditada; hash Argon2id via `hashPassword`/`verifyPassword` |
| RN-A09 | Aplicação | Senha inicial definida no formulário; sem e-mail |
| RN-A10 | Aplicação | Reset de senha de outro encerra sessões da conta; própria senha segue fluxo existente |
| RN-A11 | Aplicação | Desativação é lógica; não apaga conta, histórico ou auditoria |
| RN-A12 | Aplicação + banco | Transação com verificação atômica de ≥ 1 conta ativa; `FOR UPDATE` ou contagem condicional |
| RN-A13 | Aplicação | `recordAudit` em cada mutação; antes/depois sem senha/hash |
| RN-A14 | Guard global | `AdminSessionGuard` já exige sessão ADMIN em toda rota não pública |

### 7.1 Proteção da última conta ativa (RN-A12)

Implementação na camada de aplicação, dentro de transação:

```typescript
async function deactivateAdminUser(db, id, version, actorIp): Promise<void> {
  return db.transaction(async (tx) => {
    // Bloqueia a linha do admin a ser desativado
    const target = await tx.select().from(adminUsers).where(eq(adminUsers.id, id)).for("update");
    if (target.length === 0) throw new ProblemException("ADMIN_NOT_FOUND", "Administrador não encontrado.");
    if (!target[0].active) throw new ProblemException("VALIDATION_FAILED", "Administrador já está inativo.");
    if (target[0].version !== version) throw new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");

    // Conta ativos (excluindo o alvo) com bloqueio para evitar race condition
    const activeCount = await tx
      .select({ count: sql`count(*)`.mapWith(Number) })
      .from(adminUsers)
      .where(and(eq(adminUsers.active, true), ne(adminUsers.id, id)))
      .for("update");

    if (Number(activeCount[0]?.count ?? 0) === 0) {
      throw new ProblemException("LAST_ACTIVE_ADMIN", "Não é possível desativar o último administrador ativo.");
    }

    await tx.update(adminUsers).set({ active: false, updatedAt: now, version: version + 1 }).where(eq(adminUsers.id, id));
    await tx.delete(sessions).where(and(eq(sessions.role, "ADMIN"), eq(sessions.adminUserId, id)));
    await recordAudit(tx, { ... });
  });
}
```

Alternativa sem `FOR UPDATE` (se o PGlite/Drizzle não suportar bem): contagem condicional com `WHERE active = true AND id <> $1` e verificação após o update, aceitando pequena janela de race condition mitigada por retry. A opção com `FOR UPDATE` é preferida.

---

## 8. Componentes frontend necessários

### 8.1 Página

| Componente | Tipo | Local | Descrição |
|---|---|---|---|
| `AdministratorsPage` | Server Component | `apps/web/app/(admin)/administradores/page.tsx` | Lista, busca, filtro, estados carregamento/vazio/erro |
| `AdministratorsTable` | Client Component | `apps/web/components/administrators/administrators-table.tsx` | Tabela reutilizando `DataTable` compartilhado |
| `AdministratorsSearch` | Client Component | `apps/web/components/administrators/administrators-search.tsx` | Busca por login + filtro ativo/inativo |
| `CreateAdminUserDialog` | Client Component | `apps/web/components/administrators/create-admin-user-dialog.tsx` | Formulário cadastro (login, senha, confirmação) |
| `EditAdminUserDialog` | Client Component | `apps/web/components/administrators/edit-admin-user-dialog.tsx` | Edição de login |
| `ResetPasswordDialog` | Client Component | `apps/web/components/administrators/reset-password-dialog.tsx` | Redefinição de senha de outro admin |
| `ConfirmDeactivateDialog` | Client Component | `apps/web/components/administrators/confirm-deactivate-dialog.tsx` | Confirmação destrutiva de desativação |
| `ActivateAdminUserAction` | Server Action | `apps/web/lib/api/admin-users.ts` | Ativação/desativação via Server Action |

### 8.2 Server Actions (apps/web/lib/api/admin-users.ts)

| Action | Descrição |
|---|---|
| `listAdminUsers` | GET /admin-users (server-side) |
| `createAdminUser` | POST /admin-users |
| `updateAdminUser` | PATCH /admin-users/{id} |
| `resetAdminUserPassword` | POST /admin-users/{id}/reset-password |
| `activateAdminUser` | PATCH /admin-users/{id}/activate |
| `deactivateAdminUser` | PATCH /admin-users/{id}/deactivate |

### 8.3 Navegação

Adicionar item em `ADMIN_TOOL_ITEMS` (apps/web/components/shared/admin-nav.tsx):

```typescript
{ label: "Administradores", href: "/administradores", icon: Users },
```

### 8.4 Estados da interface

| Estado | Comportamento |
|---|---|
| Carregamento | Skeleton na tabela (reusar `skeleton.tsx` do shadcn) |
| Vazio (sem resultados) | `EmptyState` com texto "Nenhum administrador encontrado" e ação "Novo administrador" |
| Vazio (sem cadastros) | `EmptyState` com texto "Nenhum administrador cadastrado ainda" e ação "Novo administrador" |
| Erro de carregamento | Mensagem explícita com opção de tentar novamente |
| Envio (formulário) | Botão desabilitado com texto "Salvando…" |
| Sucesso | Toast de confirmação (sonner), revalidação da lista |
| Erro de validação | Mensagens por campo (reusar padrão `fieldMessages()` de `ApiProblem`) |
| Erro de negócio (duplicado, última ativa, versão) | Toast com mensagem clara, sem expor segredos |

### 8.5 Reutilização de componentes existentes

- `PageHeader` (apps/web/components/shared/page-header.tsx)
- `DataTable` (apps/web/components/shared/data-table.tsx)
- `EmptyState` (apps/web/components/shared/empty-state.tsx)
- `ConfirmDialog` (apps/web/components/shared/confirm-dialog.tsx)
- `FormField`, `Input`, `Button`, `Label`, `Badge`, `Switch`, `Dialog`, `AlertDialog`, `Toast` (shadcn/ui em `apps/web/components/ui/`)

---

## 9. Estratégia de permissões

- **Guard global:** `AdminSessionGuard` já exige sessão ADMIN em toda rota não pública (ADR-0011, E14 D7). Nenhuma rota nova precisa de guard adicional.
- **Autorização no servidor:** toda validação de permissão é feita no backend; o frontend apenas oculta/mostra controles (não é fonte de segurança).
- **Ator:** `RequestActor` (type: "ADMIN", adminUserId, ip) é injetado via `@CurrentActor()` e usado na auditoria.
- **CLIENTE/visitante:** não conseguem acessar `/admin-users/*` (401 via guard global). Testes de isolamento obrigatórios (CA-ADM-01).

---

## 10. Tratamento de erros

Todos os erros seguem o padrão `application/problem+json` (RFC-004 §6):

| Código | Status | Situação | Mensagem (pt-BR) |
|---|---|---|---|
| `UNAUTHENTICATED` | 401 | Sem sessão ADMIN válida | "Sessão ausente ou expirada." |
| `FORBIDDEN` | 403 | Sessão não é ADMIN | "Acesso restrito ao administrador." |
| `VALIDATION_FAILED` | 400 | Campos inválidos | "Confira os campos do cadastro." + fieldErrors |
| `DUPLICATE_USERNAME` | 409 | Login já existe (case-insensitive) | "Este login já está em uso." |
| `ADMIN_NOT_FOUND` | 404 | Conta não encontrada | "Administrador não encontrado." |
| `VERSION_CONFLICT` | 409 | Concorrência (version desatualizado) | "Este administrador foi alterado por outro usuário. Recarregue e tente novamente." |
| `LAST_ACTIVE_ADMIN` | 409 | Tentativa de desativar a última ativa | "Não é possível desativar o último administrador ativo." |
| `INTERNAL_ERROR` | 500 | Erro inesperado | "Erro interno do servidor." |

**Regras de erro:**
- Senha/hash nunca aparecem em `detail`, `errors` ou logs (RN-A08).
- Erros de login duplicado não revelam se o login existe de outra conta (RF-86).
- Erros de banco (unique violation) são traduzidos para `DUPLICATE_USERNAME` via `personWriteErrorCode`-like helper específico de `access`.
- Frontend: `ApiProblem` captura status, code e fieldErrors; `fieldMessages()` monta mapa por campo.

---

## 11. Pontos de atenção técnicos

| Ponto | Detalhe |
|---|---|
| **Unicidade case-insensitive** | O banco tem `UNIQUE(username)` case-sensitive. Precisa de índice único em `lower(username)` para integridade sob concorrência. |
| **Última conta ativa** | Deve ser verificado dentro de transação com bloqueio (`FOR UPDATE`) para evitar race condition entre duas desativações concorrentes. |
| **Encerramento de sessões** | Ao desativar ou redefinir senha de outro admin, deletar sessões `ADMIN` daquele `adminUserId`. |
| **Senha nunca exposta** | Nenhum endpoint retorna `passwordHash`. O response `AdminUserResponse` não inclui senha nem hash. |
| **Controle de versão** | Edição de login, ativação e desativação exigem `version` no body (otimista), retornando 409 em conflito. |
| **Trim do login** | Espaços iniciais/finais removidos antes de validar e gravar (RN-A07). |
| **Política de senha** | Reusa a mesma de `seed-admin.ts`: 6 a 200 caracteres, Argon2id. Não criar política paralela (PRD-002 §12). |
| **Auditoria sem segredos** | `before`/`after` da auditoria nunca incluem `passwordHash` (RN-A08, RN-A13). |
| **PGlite suporte a FOR UPDATE** | Verificar se PGlite (testes) suporta `FOR UPDATE`. Se não, usar contagem condicional + retry. |
| **Nenhuma nova dependência** | Toda a feature usa dependências já permitidas (docs/travas.md). |
| **Testes com ID** | Cada teste cita IDs do PRD (RF-80, CA-ADM-03, etc.) e regras de negócio (RN-A07, etc.). |

---

## 12. Decisões arquiteturais

### 12.1 ADR proposta: Índice único em `lower(username)` para unicidade case-insensitive

**Contexto:** RN-A07 exige que login seja único sem distinção de caixa. O banco tem `UNIQUE(username)` que é case-sensitive no PostgreSQL por padrão.

**Alternativas consideradas:**

| Alternativa | Prós | Contras |
|---|---|---|
| **A. Índice único em `lower(username)`** | Integridade garantida no banco, protege contra race conditions, simples | Requer nova migration aditiva |
| **B. Apenas validação na aplicação (SELECT antes de INSERT)** | Sem migration | Não protege contra race conditions; duas requisições concorrentes podem criar login duplicado |
| **C. Coluna separada `username_lower` com UNIQUE** | Funciona em qualquer banco | Coluna redundante, mais complexo |

**Decisão:** Alternativa A. Índice único em `lower(username)` na tabela existente `access.admin_users`. Migration apenas aditiva, sem alterar dados existentes.

**Justificativa:** RN-A12 exige integridade sob concorrência. Apenas validação na aplicação é insuficiente. O índice único no banco é a garantia mais robusta e simples.

### 12.2 ADR proposta: Proteção da última conta ativa via transação com `FOR UPDATE`

**Contexto:** RN-A12 proíbe deixar o sistema sem pelo menos uma conta `ADMIN` ativa, inclusive sob concorrência.

**Alternativas consideradas:**

| Alternativa | Prós | Contras |
|---|---|---|
| **A. Transação com `FOR UPDATE` nas linhas relevantes** | Bloqueio pesimista, garante consistência sob concorrência | Depende de suporte do PGlite em testes |
| **B. Contagem condicional + retry otimista** | Simples, sem bloqueio | Pequena janela de race condition; requer retry |
| **C. Trigger no banco** | Garantia no armazenamento | Mais complexo, difícil de testar, foge do padrão da aplicação |

**Decisão:** Alternativa A. Transação com `FOR UPDATE` para bloquear a linha do admin alvo e contar ativos excluindo o alvo.

**Justificativa:** RN-A12 é um requisito de integridade crítico. Bloqueio pesimista dentro de transação é a abordagem mais segura e alinhada com o padrão de transações já usado em `portal-access-service.ts`.

---

## 13. Estratégia de testes (TDD)

### 13.1 Testes unitários (domain)

| Arquivo | O que testa | IDs |
|---|---|---|
| `apps/api/src/access/domain/admin-user.test.ts` | Validação de login (trim, case-insensitive, tamanho), validação de senha (6-200 chars) | RN-A07, RN-A08 |

### 13.2 Testes de integração (API + banco PGlite)

| Arquivo | O que testa | IDs |
|---|---|---|
| `apps/api/src/access/infra/admin-user-repository.test.ts` | Listagem, busca por login (case-insensitive), contagem ativas, insert, update, version | RF-80, RF-81, RF-82, RN-A07 |
| `apps/api/src/access/application/admin-users.service.test.ts` | Cadastro, edição, reset de senha, ativação, desativação, proteção última ativa, encerramento de sessões, auditoria | RF-85 a RF-92, RN-A06 a RN-A13 |
| `apps/api/src/access/http/admin-users.http.test.ts` | Endpoints: status codes, error codes, field errors, autenticação exigida | CA-ADM-01 a CA-ADM-11 |

### 13.3 Testes de componentes (frontend)

| Arquivo | O que testa | IDs |
|---|---|---|
| `apps/web/components/administrators/*.test.tsx` | Renderização da tabela, busca, filtro, diálogos, validação de formulário, estados carregamento/vazio/erro | RF-83, CA-ADM-02, CA-ADM-11 |

### 13.4 Cenários principais (CA do PRD)

| CA | Cenário | Teste |
|---|---|---|
| CA-ADM-01 | Sessão ADMIN abre a tela; CLIENTE/visitante não acessa | Integração HTTP + componente |
| CA-ADM-02 | Listagem exibe login, estado, criação, último acesso; busca e filtro coerentes (case-insensitive) | Integração repositório + componente |
| CA-ADM-03 | Nova conta criada; login duplicado (case/espacos) recusado | Integração serviço + componente |
| CA-ADM-04 | Conta criada autentica pelo fluxo ADMIN existente | Integração (reutiliza login existente) |
| CA-ADM-05 | Alteração de login sem conflito; login ocupado recusado | Integração serviço |
| CA-ADM-06 | Redefinição de senha: antiga não autentica, nova autentica, sessões anteriores invalidadas | Integração serviço |
| CA-ADM-07 | Alteração própria senha não expõe senha | (fluxo existente, reutilizar testes) |
| CA-ADM-08 | Conta desativada não loga; sessões invalidadas; reativação por outro admin | Integração serviço |
| CA-ADM-09 | Última ativa não pode ser desativada; concorrência mantém ≥ 1 ativa | Integração serviço (race condition) |
| CA-ADM-10 | Auditoria com ator e conta afetada, sem senha/hash | Integração serviço |
| CA-ADM-11 | Padrões do design system, estados carregamento/vazio/erro, teclado | Componente + e2e |

### 13.5 Casos de borda

- Login com espaços iniciais/finais → trim antes de gravar
- Login duplicado com diferença apenas de maiúsculas/minúsculas → recusado
- Login duplicado com espaços externos → recusado (após trim)
- Desativar a última conta ativa → 409 `LAST_ACTIVE_ADMIN`
- Duas desativações concorrentes da última ativa → apenas uma succeeds
- Redefinir senha de conta inativa → permitido (reativa implicitamente? Não: apenas redefine senha; ativação é operação separada)
- Versão desatualizada em edição/desativação → 409 `VERSION_CONFLICT`
- Senha com 5 ou 201 caracteres → 400 `VALIDATION_FAILED`
- Login vazio ou > 100 chars → 400 `VALIDATION_FAILED`

---

## 14. Plano de execução

### Fase 1: Preparação e schemas

| Tarefa | Objetivo | Arquivos impactados | Dependências | Critério de aceite | Testes esperados |
|---|---|---|---|---|---|
| T1.1 | Adicionar schemas Zod para admin-users | `packages/schemas/src/api/access/admin-users.ts` | Nenhum | Schemas exportados e validados | Teste de schema (unitário) |
| T1.2 | Adicionar error codes ao catálogo | `packages/schemas/src/api/problem.ts` | Nenhum | `DUPLICATE_USERNAME`, `LAST_ACTIVE_ADMIN`, `ADMIN_NOT_FOUND` | Teste de enum |
| T1.3 | Migration: índice único em lower(username) | `apps/api/migrations/access/0001_admin_username_lower_idx.sql` | T1.1 | Migration aplica sem erro; `drizzle-kit check` passa | Teste de contrato de banco |

### Fase 2: Backend — domínio e repositório

| Tarefa | Objetivo | Arquivos impactados | Dependências | Critério de aceite | Testes esperados |
|---|---|---|---|---|---|
| T2.1 | Tipos e validações de domínio (login, senha) | `apps/api/src/access/domain/admin-user.ts` | Nenhum | Funções puras, sem framework | Testes unitários (trim, case-insensitive, tamanho) |
| T2.2 | Estender repositório: listagem, busca, contagem ativas | `apps/api/src/access/infra/admin-user-repository.ts` | T2.1 | Queries corretas com Drizzle | Testes de integração (PGlite) |
| T2.3 | Serviço de aplicação: CRUD completo + auditoria + sessões | `apps/api/src/access/application/admin-users.service.ts` | T2.2 | Transações, proteção última ativa, auditoria sem segredos | Testes de integração (todos os RF/RN) |

### Fase 3: Backend — controllers e rotas

| Tarefa | Objetivo | Arquivos impactados | Dependências | Critério de aceite | Testes esperados |
|---|---|---|---|---|---|
| T3.1 | Controller admin-users | `apps/api/src/access/http/admin-users.controller.ts` | T2.3 | Endpoints REST, validação Zod, tradução de erros | Testes de integração HTTP |
| T3.2 | Registrar controller no AccessModule | `apps/api/src/access/access.module.ts` | T3.1 | Controller listado no módulo | Nenhum (coberto por testes HTTP) |

### Fase 4: Frontend — API client e Server Actions

| Tarefa | Objetivo | Arquivos impactados | Dependências | Critério de aceite | Testes esperados |
|---|---|---|---|---|---|
| T4.1 | Funções de API client (server-side) | `apps/web/lib/api/admin-users.ts` | T3.1 | `apiFetch` com schemas, tratamento de `ApiProblem` | Testes unitários (mock de fetch) |
| T4.2 | Server Actions para mutações | `apps/web/lib/api/admin-users.ts` (ou separado) | T4.1 | Revalidação, tratamento de erro | Testes de unidade |

### Fase 5: Frontend — componentes e página

| Tarefa | Objetivo | Arquivos impactados | Dependências | Critério de aceite | Testes esperados |
|---|---|---|---|---|---|
| T5.1 | Página de listagem (Server Component) | `apps/web/app/(admin)/administradores/page.tsx` | T4.1 | Carregamento, busca, filtro, estados vazio/erro | Testes de componente |
| T5.2 | Tabela de administradores | `apps/web/components/administrators/administrators-table.tsx` | T5.1 | Reusa `DataTable`, colunas login/estado/criação/último acesso | Testes de componente |
| T5.3 | Busca e filtro | `apps/web/components/administrators/administrators-search.tsx` | T5.1 | Case-insensitive, filtro ativo/inativo | Testes de componente |
| T5.4 | Diálogo de cadastro | `apps/web/components/administrators/create-admin-user-dialog.tsx` | T4.2 | Formulário login+senha+confirmação, validação | Testes de componente |
| T5.5 | Diálogo de edição de login | `apps/web/components/administrators/edit-admin-user-dialog.tsx` | T4.2 | Edição de login, controle de versão | Testes de componente |
| T5.6 | Diálogo de reset de senha | `apps/web/components/administrators/reset-password-dialog.tsx` | T4.2 | Nova senha + confirmação, sem exibir atual | Testes de componente |
| T5.7 | Diálogo de confirmação de desativação | `apps/web/components/administrators/confirm-deactivate-dialog.tsx` | T4.2 | Confirmação destrutiva, aviso de sessões | Testes de componente |
| T5.8 | Navegação: item "Administradores" em Ferramentas | `apps/web/components/shared/admin-nav.tsx` | Nenhum | Item visível no grupo Ferramentas | Nenhum (visual) |

### Fase 6: Testes e verificação

| Tarefa | Objetivo | Arquivos impactados | Dependências | Critério de aceite | Testes esperados |
|---|---|---|---|---|---|
| T6.1 | Executar `pnpm verify` (typecheck, lint, testes, cobertura) | Todos os acima | Todas as fases anteriores | Sem erros; cobertura ≥ 85% (módulos) | Nenhum |
| T6.2 | Testes de isolamento: CLIENTE não acessa /admin-users | Testes existentes + novos | Todas as fases anteriores | 401 para sessão não-ADMIN | Testes de integração |

### Ordem segura de execução

1. Fase 1 (schemas, error codes, migration) — sem dependências de código existente
2. Fase 2 (domínio, repositório, serviço) — depende de Fase 1
3. Fase 3 (controllers, módulo) — depende de Fase 2
4. Fase 4 (frontend API client, Server Actions) — depende de Fase 3
5. Fase 5 (componentes, página, navegação) — depende de Fase 4
6. Fase 6 (verificação completa) — depende de todas

Cada tarefa é independente dentro de sua fase e pode ser executada em sequência. Testes são escritos antes da implementação (TDD).

---

## 15. Perguntas pendentes

Antes de começar qualquer implementação, as seguintes dúvidas precisam de resposta:

1. **RFC necessário?** O PRD-002 está em "Rascunho para validação". O SDD pressupõe que o PRD será aprovado. Deve-se criar um RFC para detalhes técnicos (unicidade case-insensitive, proteção última conta ativa, integração reset de senha com sessões) antes de implementar? Ou o SDD serve como especificação técnica suficiente?

2. **Índice único em `lower(username)`:** Joel confirma que uma migration aditiva adicionando este índice é aceitável? Ou prefere apenas validação na aplicação?

3. **Suporte a `FOR UPDATE` no PGlite:** Os testes de integração usam PGlite. Ele suporta `SELECT ... FOR UPDATE`? Se não, qual estratégia alternativa para proteção da última conta ativa sob concorrência em testes?

4. **Fluxo de alteração da própria senha (RF-87):** Existe já um endpoint para alterar a própria senha do admin logado? Se não, este SDD deve incluí-lo ou reutilizar o fluxo de login/senha existente?

5. **Encerramento de sessões ao redefinir senha de outro admin (RN-A10):** O endpoint de reset de senha deve encerrar todas as sessões ADMIN da conta afetada. Isso já está implementado em algum lugar similar (ex: `deleteClientSessions` para portal)? Deve-se criar uma função equivalente para sessões ADMIN?

6. **Página de listagem: paginação com cursor ou simples?** O padrão do projeto usa cursor (`listPeople`). Deve-se seguir o mesmo para admin-users?

7. **Design do diálogo de confirmação:** Reutilizar `ConfirmDialog` existente (apps/web/components/shared/confirm-dialog.tsx) ou criar um específico para desativação?

8. **Testes de mutação (Stryker):** Aplicam-se ao módulo `access`? A cobertura mínima de 85% se aplica a testes novos?

9. **Versão do corpo em ativação/desativação:** O body de PATCH `/admin-users/{id}/activate` e `/deactivate` deve incluir `version` para controle otimista? Ou apenas o ID na URL?

10. **Último acesso (lastLoginAt):** A listagem mostra "último acesso". Isso é preenchido por `setLastLogin` no login existente. Não há alteração necessária, apenas leitura. Confirmado?

---

**Próximo passo:** Após resposta às perguntas pendentes e validação do SDD, iniciar a implementação pela Fase 1, seguindo TDD (testes antes do código).