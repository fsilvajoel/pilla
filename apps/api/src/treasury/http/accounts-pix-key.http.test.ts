import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { accountListResponse, accountSummarySchema } from "@pilla/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// E18-F06 (A1 a A3, RF-67): PUT /api/v1/accounts/{id}/pix-key vincula ou desvincula a chave Pix da conta.
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const ACCOUNT = uuid(2);
const UNKNOWN = uuid(999);
const PERSON = uuid(10);
const KEY_A = uuid(11);
const KEY_B = uuid(12);

interface Body {
  id?: string;
  pixKeyId?: string | null;
  version?: number;
  code?: string;
}
interface AuditRow {
  action: string;
  entity_type: string;
  entity_id: string;
  actor_type: string;
  before: { pixKeyId?: string | null } | null;
  after: { pixKeyId?: string | null } | null;
}

let client: PGlite;
let admin: AdminAgent;
let app: INestApplication;
let baseUrl: string;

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
  admin = await loginAsAdmin(baseUrl, client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  await client.query("delete from core.audit_log");
  await client.query("delete from treasury.ledger_entries");
  await client.query("delete from treasury.accounts");
  await client.query("delete from people.pix_keys");
  await client.query("delete from people.persons");
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)", [ACCOUNT]);
  await client.query("insert into people.persons (id, full_name, phone) values ($1, 'Ana Souza', '+5511999990000')", [
    PERSON,
  ]);
  await client.query(
    `insert into people.pix_keys (id, owner_person_id, type, value, is_primary)
     values ($1, $3, 'RANDOM', '123e4567-e89b-12d3-a456-426614174000', true), ($2, $3, 'EMAIL', 'ana@example.com', false)`,
    [KEY_A, KEY_B, PERSON],
  );
});

async function put(
  accountId: string,
  payload: unknown,
  ifMatch: string | undefined,
): Promise<{ status: number; body: Body }> {
  const call = admin.put(`/api/v1/accounts/${accountId}/pix-key`);
  const res = await (ifMatch === undefined ? call : call.set("If-Match", ifMatch)).send(payload as object);
  return { status: res.status, body: res.body as Body };
}

async function stored(): Promise<{ pix_key_id: string | null; version: number }> {
  const res = await client.query<{ pix_key_id: string | null; version: number }>(
    "select pix_key_id, version from treasury.accounts where id = $1",
    [ACCOUNT],
  );
  const row = res.rows[0];
  if (row === undefined) throw new Error("account row missing");
  return row;
}

describe("PUT /api/v1/accounts/{id}/pix-key", () => {
  it("links an existing key, bumps the version and answers the account summary", async () => {
    const { status, body } = await put(ACCOUNT, { pixKeyId: KEY_A }, "1");
    expect(status).toBe(200);
    expect(accountSummarySchema.parse(body)).toMatchObject({ id: ACCOUNT, pixKeyId: KEY_A, version: 2 });
    expect(await stored()).toEqual({ pix_key_id: KEY_A, version: 2 });
  });

  it("accepts the quoted If-Match form and switches to another key", async () => {
    await put(ACCOUNT, { pixKeyId: KEY_A }, "1");
    const { status, body } = await put(ACCOUNT, { pixKeyId: KEY_B }, '"2"');
    expect(status).toBe(200);
    expect(body).toMatchObject({ pixKeyId: KEY_B, version: 3 });
  });

  it("A2: null unlinks the key", async () => {
    await put(ACCOUNT, { pixKeyId: KEY_A }, "1");
    const { status, body } = await put(ACCOUNT, { pixKeyId: null }, "2");
    expect(status).toBe(200);
    expect(body).toMatchObject({ pixKeyId: null, version: 3 });
    expect(await stored()).toEqual({ pix_key_id: null, version: 3 });
  });

  it("GET /accounts lists pixKeyId and version", async () => {
    await put(ACCOUNT, { pixKeyId: KEY_A }, "1");
    const res = await admin.get("/api/v1/accounts");
    expect(accountListResponse.parse(res.body).items).toEqual([
      { id: ACCOUNT, name: "Conta ativa", active: true, balanceCents: 0, pixKeyId: KEY_A, version: 2 },
    ]);
  });

  it("A1: an unknown account answers 404 NOT_FOUND", async () => {
    const { status, body } = await put(UNKNOWN, { pixKeyId: KEY_A }, "1");
    expect(status).toBe(404);
    expect(body.code).toBe("NOT_FOUND");
  });

  it("A1: an unknown key answers 422 PIX_KEY_NOT_FOUND and changes nothing", async () => {
    const { status, body } = await put(ACCOUNT, { pixKeyId: UNKNOWN }, "1");
    expect(status).toBe(422);
    expect(body.code).toBe("PIX_KEY_NOT_FOUND");
    expect(await stored()).toEqual({ pix_key_id: null, version: 1 });
  });

  it("A1: a stale version answers 409 VERSION_CONFLICT and changes nothing", async () => {
    await put(ACCOUNT, { pixKeyId: KEY_A }, "1");
    const { status, body } = await put(ACCOUNT, { pixKeyId: KEY_B }, "1");
    expect(status).toBe(409);
    expect(body.code).toBe("VERSION_CONFLICT");
    expect(await stored()).toEqual({ pix_key_id: KEY_A, version: 2 });
  });

  it.each([undefined, "abc"])("A1: If-Match %j answers 409 VERSION_CONFLICT", async (ifMatch) => {
    const { status, body } = await put(ACCOUNT, { pixKeyId: KEY_A }, ifMatch);
    expect(status).toBe(409);
    expect(body.code).toBe("VERSION_CONFLICT");
  });

  it.each([{}, { pixKeyId: "abc" }, { pixKeyId: KEY_A, extra: 1 }])("answers 400 for the body %j", async (payload) => {
    const { status, body } = await put(ACCOUNT, payload, "1");
    expect(status).toBe(400);
    expect(body.code).toBe("VALIDATION_FAILED");
  });

  it("answers 400 for an account id that is not a uuid", async () => {
    expect((await put("abc", { pixKeyId: KEY_A }, "1")).status).toBe(400);
  });

  it("A3: link and unlink each write an ADMIN audit row with before and after", async () => {
    await put(ACCOUNT, { pixKeyId: KEY_A }, "1");
    await put(ACCOUNT, { pixKeyId: null }, "2");
    const audit = await client.query<AuditRow>(
      "select action, entity_type, entity_id, actor_type, before, after from core.audit_log order by at, id",
    );
    expect(audit.rows).toHaveLength(2);
    expect(audit.rows[0]).toMatchObject({
      action: "account.pix_key_changed",
      entity_type: "account",
      entity_id: ACCOUNT,
      actor_type: "ADMIN",
      before: { pixKeyId: null },
      after: { pixKeyId: KEY_A },
    });
    expect(audit.rows[1]).toMatchObject({ before: { pixKeyId: KEY_A }, after: { pixKeyId: null } });
  });

  it("A3: a refused request writes no audit row", async () => {
    await put(ACCOUNT, { pixKeyId: UNKNOWN }, "1");
    await put(ACCOUNT, { pixKeyId: KEY_A }, "7");
    const audit = await client.query("select id from core.audit_log");
    expect(audit.rows).toHaveLength(0);
  });

  it("answers 401 UNAUTHENTICATED without a session and changes nothing", async () => {
    const res = await request(baseUrl)
      .put(`/api/v1/accounts/${ACCOUNT}/pix-key`)
      .set("If-Match", "1")
      .send({ pixKeyId: KEY_A });
    expect(res.status).toBe(401);
    expect((res.body as Body).code).toBe("UNAUTHENTICATED");
    expect(await stored()).toEqual({ pix_key_id: null, version: 1 });
  });
});
