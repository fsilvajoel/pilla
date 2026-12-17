import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { adminUserListResponse, adminUserResponse, type AdminUserResponse } from "@pilla/schemas";
import request from "supertest";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { loginAsAdmin, type AdminAgent } from "../../core/http/test-admin-agent";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { sessionIdOf } from "../domain/session-token";

// Gerenciamento de administradores (RF-80 a RF-92, RN-A06 a RN-A14), pelo app inteiro com o guard ADMIN da E14.
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const ADMIN = "01970000-0000-7000-8000-00000000ad02";
const SECOND_ID = "01970000-0000-7000-8000-000000000e02";
const UNKNOWN_ID = "01970000-0000-7000-8000-00000000dead";
const URL = "/api/v1/admin-users";

let client: PGlite;
let app: INestApplication;
let baseUrl: string;
let admin: AdminAgent;

type AdminRow = {
  id: string;
  username: string;
  active: boolean;
  created_at: Date;
  last_login_at: Date | null;
  updated_at: Date;
  version: number;
};

const items = (r: request.Response): AdminUserResponse[] => adminUserListResponse.parse(r.body).items;

const adminRows = async (): Promise<AdminRow[]> =>
  (
    await client.query<AdminRow>(
      "select id, username, active, created_at, last_login_at, updated_at, version from access.admin_users order by username",
    )
  ).rows;

const sessionRows = async (adminUserId: string) =>
  (
    await client.query<{ id: string }>("select id from access.sessions where role = 'ADMIN' and admin_user_id = $1", [
      adminUserId,
    ])
  ).rows;

const get = (agent: AdminAgent = admin): request.Test => agent.get(URL);
const post = (body: unknown, agent: AdminAgent = admin): request.Test => agent.post(URL).send(body as object);
const patch = (id: string, body: unknown, agent: AdminAgent = admin): request.Test =>
  agent.patch(`${URL}/${id}`).send(body as object);
const postReset = (id: string, body: unknown, agent: AdminAgent = admin): request.Test =>
  agent.post(`${URL}/${id}/reset-password`).send(body as object);
const postActivate = (id: string, body: unknown, agent: AdminAgent = admin): request.Test =>
  agent.patch(`${URL}/${id}/activate`).send(body as object);
const postDeactivate = (id: string, body: unknown, agent: AdminAgent = admin): request.Test =>
  agent.patch(`${URL}/${id}/deactivate`).send(body as object);

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(env, { outboxPoller: false })] })
    .overrideProvider(DATABASE_HANDLE)
    .useValue({ db: migrated.db, close: () => Promise.resolve() })
    .compile();
  app = moduleRef.createNestApplication();
  configureApp(app);
  app.useLogger(false);
  await app.listen(0, "127.0.0.1");
  baseUrl = await app.getUrl();
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T12:00:00Z"));
  await client.query("delete from access.sessions where role = 'ADMIN'");
  await client.query("delete from access.admin_users");
  await client.query("delete from core.audit_log");
  // O login vem depois da limpeza: apagar sessões ou administradores invalida o cookie (401 no guard).
  admin = await loginAsAdmin(baseUrl, client);
  await client.query("update access.admin_users set username = 'joao' where id = $1", [ADMIN]);
  await client.query(
    "insert into access.admin_users (id, username, password_hash, active, version) values ($1, $2, $3, true, 1)",
    [SECOND_ID, "maria", "$argon2id$teste"],
  );
});
afterEach(() => {
  vi.useRealTimers();
});

describe("GET /admin-users: listagem (RF-80 a RF-83)", () => {
  it("RF-80: lista todos os administradores", async () => {
    const r = await get();
    expect(r.status).toBe(200);
    expect(adminUserListResponse.safeParse(r.body).success).toBe(true);
    expect(items(r).map((i) => i.username)).toContain("joao");
    expect(items(r).map((i) => i.username)).toContain("maria");
  });

  it("RF-81: não expõe senha nem hash na resposta (RN-A08)", async () => {
    const r = await get();
    expect(JSON.stringify(r.body)).not.toContain("password");
    expect(JSON.stringify(r.body)).not.toContain("hash");
  });

  it("RF-82: busca por login case-insensitive", async () => {
    const r = await get(admin).query({ search: "JOAO" });
    expect(r.status).toBe(200);
    expect(items(r)).toHaveLength(1);
    expect(items(r)[0]?.username).toBe("joao");
  });

  it("RF-82: filtra por ativo", async () => {
    const r = await get(admin).query({ active: "true" });
    expect(r.status).toBe(200);
    expect(items(r)).toHaveLength(2);
  });

  it("RF-83: lista vazia quando não há resultados", async () => {
    const r = await get(admin).query({ search: "inexistente" });
    expect(r.status).toBe(200);
    expect(items(r)).toHaveLength(0);
  });
});

describe("GET /admin-users: filtro por estado (RF-82)", () => {
  it.each([
    ["true", ["joao"]],
    ["false", ["maria"]],
  ])("active=%s devolve só as contas nesse estado", async (active, expected) => {
    await client.query("update access.admin_users set active = false where id = $1", [SECOND_ID]);
    const r = await get().query({ active });
    expect(r.status).toBe(200);
    expect(items(r).map((u) => u.username)).toEqual(expected);
  });
});

describe("POST /admin-users: cadastro (RF-85, RN-A06 a RN-A09, RN-A13)", () => {
  it("RF-85: cria um administrador ativo", async () => {
    const r = await post({ username: "ana", password: "senha123" });
    expect(r.status).toBe(201);
    expect(adminUserResponse.safeParse(r.body).success).toBe(true);
    expect(r.body).toMatchObject({ username: "ana" });
    expect(r.body).toMatchObject({ active: true });
    expect(r.body).toMatchObject({ version: 1 });
    expect(r.body).not.toHaveProperty("password");
    expect(r.body).not.toHaveProperty("passwordHash");
  });

  it("RN-A07: trim do login antes de gravar", async () => {
    const r = await post({ username: "  ana  ", password: "senha123" });
    expect(r.status).toBe(201);
    expect(r.body).toMatchObject({ username: "ana" });
  });

  it("RN-A07: recusa login duplicado com diferença de caixa", async () => {
    const r = await post({ username: "JOAO", password: "senha123" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "DUPLICATE_USERNAME" });
  });

  it("RN-A07: recusa login duplicado com espaços externos", async () => {
    const r = await post({ username: "  joao  ", password: "senha123" });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "DUPLICATE_USERNAME" });
  });

  it("RN-A08: não expõe senha nem hash na resposta", async () => {
    const r = await post({ username: "ana", password: "senha123" });
    expect(JSON.stringify(r.body)).not.toContain("senha123");
    expect(JSON.stringify(r.body)).not.toContain("hash");
  });

  it("VALIDATION_FAILED: senha com 5 caracteres", async () => {
    const r = await post({ username: "ana", password: "12345" });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION_FAILED" });
  });
});

describe("PATCH /admin-users/{id}: edição de login (RF-86, RN-A07, RN-A13)", () => {
  it("RF-86: altera o login de um administrador", async () => {
    const r = await patch(ADMIN, { username: "joaozinho", version: 1 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ username: "joaozinho" });
    expect(r.body).toMatchObject({ version: 2 });
  });

  it("RN-A07: recusa login já ocupado por outra conta", async () => {
    const r = await patch(ADMIN, { username: "maria", version: 1 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "DUPLICATE_USERNAME" });
  });

  it("ADMIN_NOT_FOUND: administrador não encontrado", async () => {
    const r = await patch(UNKNOWN_ID, { username: "x", version: 1 });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "ADMIN_NOT_FOUND" });
  });

  it("VERSION_CONFLICT: versão desatualizada", async () => {
    const r = await patch(ADMIN, { username: "joaozinho", version: 99 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "VERSION_CONFLICT" });
  });
});

describe("POST /admin-users/{id}/reset-password: redefinição de senha (RF-88, RN-A08, RN-A10, RN-A13)", () => {
  it("RF-88: redefine a senha de outro administrador", async () => {
    const r = await postReset(SECOND_ID, { password: "novaSenha456", version: 1 });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ id: SECOND_ID });
  });

  it("RN-A08: não expõe a senha antiga nem a nova", async () => {
    const r = await postReset(SECOND_ID, { password: "novaSenha456", version: 1 });
    expect(JSON.stringify(r.body)).not.toContain("novaSenha456");
    expect(JSON.stringify(r.body)).not.toContain("hash");
  });

  it("ADMIN_NOT_FOUND: administrador não encontrado", async () => {
    const r = await postReset(UNKNOWN_ID, { password: "senha123", version: 1 });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "ADMIN_NOT_FOUND" });
  });

  it("VERSION_CONFLICT: versão desatualizada", async () => {
    const r = await postReset(SECOND_ID, { password: "senha123", version: 99 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "VERSION_CONFLICT" });
  });
});

describe("PATCH /admin-users/{id}/activate: reativação (RF-89, RN-A13)", () => {
  it("RF-89: reativa um administrador desativado", async () => {
    await client.query("update access.admin_users set active = false where id = $1", [SECOND_ID]);
    const r = await postActivate(SECOND_ID, { version: 1 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ active: true });
    expect(r.body).toMatchObject({ version: 2 });
  });

  it("ADMIN_NOT_FOUND: administrador não encontrado", async () => {
    const r = await postActivate(UNKNOWN_ID, { version: 1 });
    expect(r.status).toBe(404);
    expect(r.body).toMatchObject({ code: "ADMIN_NOT_FOUND" });
  });

  it("VERSION_CONFLICT: versão desatualizada", async () => {
    const r = await postActivate(SECOND_ID, { version: 99 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "VERSION_CONFLICT" });
  });
});

describe("PATCH /admin-users/{id}/deactivate: desativação (RF-90 a RF-92, RN-A11, RN-A12, RN-A13)", () => {
  it("RF-90: desativa um administrador ativo quando há outro ativo", async () => {
    const r = await postDeactivate(SECOND_ID, { version: 1 });
    expect(r.status).toBe(200);
    expect(r.body).toMatchObject({ active: false });
    expect(r.body).toMatchObject({ version: 2 });
  });

  it("RF-90: altera somente a conta pedida, mesmo com outra na mesma versão", async () => {
    await postDeactivate(SECOND_ID, { version: 1 });
    expect((await adminRows()).map((a) => [a.username, a.active, a.version])).toEqual([
      ["joao", true, 1],
      ["maria", false, 2],
    ]);
  });

  it("RF-91: encerra as sessões da conta desativada", async () => {
    await client.query(
      "insert into access.sessions (id, role, admin_user_id, ip, created_at, expires_at, last_seen_at) values ($1, 'ADMIN', $2, '203.0.113.7', now(), now() + interval '2 hours', now())",
      ["sessao-teste", SECOND_ID],
    );
    await postDeactivate(SECOND_ID, { version: 1 });
    expect(await sessionRows(SECOND_ID)).toHaveLength(0);
  });

  it("RN-A12: não desativa a última conta ativa", async () => {
    await client.query("update access.admin_users set active = false where id = $1", [SECOND_ID]);
    const r = await postDeactivate(ADMIN, { version: 1 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "LAST_ACTIVE_ADMIN" });
  });

  it("VALIDATION_FAILED: não desativa administrador já inativo", async () => {
    await client.query("update access.admin_users set active = false where id = $1", [SECOND_ID]);
    const r = await postDeactivate(SECOND_ID, { version: 1 });
    expect(r.status).toBe(400);
    expect(r.body).toMatchObject({ code: "VALIDATION_FAILED" });
  });

  it("VERSION_CONFLICT: versão desatualizada", async () => {
    const r = await postDeactivate(SECOND_ID, { version: 99 });
    expect(r.status).toBe(409);
    expect(r.body).toMatchObject({ code: "VERSION_CONFLICT" });
  });
});

describe("isolamento: cliente não acessa /admin-users (CA-ADM-01, RN-A14)", () => {
  const CLIENT_TOKEN = "t".repeat(43);
  const routes = [
    ["get", ""],
    ["post", ""],
    ["patch", `/${SECOND_ID}`],
    ["post", `/${SECOND_ID}/reset-password`],
    ["patch", `/${SECOND_ID}/activate`],
    ["patch", `/${SECOND_ID}/deactivate`],
  ] as const;
  const snapshot = async (): Promise<unknown[]> =>
    (await client.query("select * from access.admin_users order by id")).rows;

  beforeEach(async () => {
    await client.query("delete from access.sessions where role = 'CLIENT'");
    await client.query(
      `insert into access.sessions (id, role, person_id, created_at, expires_at, last_seen_at, ip)
       values ($1, 'CLIENT', $2, $3, $4, $3, '127.0.0.1')`,
      [sessionIdOf(CLIENT_TOKEN), UNKNOWN_ID, new Date(), new Date(Date.now() + 3_600_000)],
    );
  });

  it.each(routes)("%s /admin-users%s recusa sessão de cliente e anônimo", async (method, path) => {
    const before = await snapshot();
    const call = () => request(baseUrl)[method](`${URL}${path}`);
    const body = { username: "intruso", password: "senha-intrusa", version: 1 };

    const asClient = await call().set("cookie", `pilla_session=${CLIENT_TOKEN}`).send(body);
    expect(asClient.status).toBe(403);
    expect(asClient.body).toMatchObject({ code: "FORBIDDEN" });

    const fromPortal = await call().set("cookie", `pilla_portal=${CLIENT_TOKEN}`).send(body);
    expect(fromPortal.status).toBe(401);
    expect(fromPortal.body).toMatchObject({ code: "UNAUTHENTICATED" });

    const anonymous = await call().send(body);
    expect(anonymous.status).toBe(401);

    expect(await snapshot()).toEqual(before);
  });
});
