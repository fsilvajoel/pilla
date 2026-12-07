import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { pixReceiverResponse } from "@pilla/schemas";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { loginAsAdmin, type AdminAgent } from "../../core/http/test-admin-agent";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// GET e PUT /api/v1/settings/pix-key (E18-F07, ADR-0020, RF-67): a chave Pix de recebimento única do sistema.
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const PATH = "/api/v1/settings/pix-key";
const FIRST = { type: "EMAIL", key: "recebimento@example.com", receiverName: "José Credor", city: "São Paulo" };
const SECOND = { type: "PHONE", key: "(11) 98765-4321", receiverName: "José Credor", city: "Recife" };

let client: PGlite;
let app: INestApplication;
let baseUrl: string;
let admin: AdminAgent;

const put = (body: object, ifMatch: string | null) => {
  const call = admin.put(PATH);
  return (ifMatch === null ? call : call.set("If-Match", ifMatch)).send(body);
};
type AuditRow = {
  actor_type: string;
  actor_id: string;
  action: string;
  entity_type: string;
  entity_id: string;
  before: unknown;
  after: unknown;
};
async function audits(): Promise<AuditRow[]> {
  const result = await client.query<AuditRow>(
    "select actor_type, actor_id, action, entity_type, entity_id, before, after from core.audit_log where entity_type = 'pix_receiver' order by at, id",
  );
  return result.rows;
}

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
  await client.query("delete from payments.pix_receiver");
  await client.query("delete from core.audit_log");
});

describe("settings/pix-key: access", () => {
  it("answers 401 without an admin session and saves nothing", async () => {
    expect((await request(baseUrl).get(PATH)).status).toBe(401);
    expect((await request(baseUrl).put(PATH).set("If-Match", "0").send(FIRST)).status).toBe(401);
    expect(await audits()).toEqual([]);
    expect((await admin.get(PATH)).body).toEqual({ receiver: null, version: 0 });
  });
});

describe("GET /api/v1/settings/pix-key", () => {
  it("answers no receiver at version 0 while no key was saved", async () => {
    const res = await admin.get(PATH);
    expect(res.status).toBe(200);
    expect(pixReceiverResponse.parse(res.body)).toEqual({ receiver: null, version: 0 });
  });
});

describe("PUT /api/v1/settings/pix-key", () => {
  it("saves the first key and reads it back", async () => {
    const res = await put(FIRST, "0");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ receiver: FIRST, version: 1 });
    expect((await admin.get(PATH)).body).toEqual({ receiver: FIRST, version: 1 });
  });

  it("replaces the key from the current version, in canonical form, keeping a single row", async () => {
    await put(FIRST, "0");
    const res = await put(SECOND, '"1"');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ receiver: { ...SECOND, key: "+5511987654321" }, version: 2 });
    const { rows } = await client.query("select 1 from payments.pix_receiver");
    expect(rows).toHaveLength(1);
  });

  it.each([
    ["missing", null],
    ["not a number", "abc"],
    ["ahead", "1"],
  ])("answers 409 VERSION_CONFLICT on the first save when If-Match is %s", async (_name, ifMatch) => {
    const res = await put(FIRST, ifMatch);
    expect(res.status).toBe(409);
    expect(res.body).toMatchObject({ code: "VERSION_CONFLICT" });
    expect((await admin.get(PATH)).body).toEqual({ receiver: null, version: 0 });
  });

  it.each([
    ["missing", null],
    ["stale", "0"],
  ])("answers 409 on a change when If-Match is %s, keeping the stored key", async (_name, ifMatch) => {
    await put(FIRST, "0");
    const res = await put(SECOND, ifMatch);
    expect(res.status).toBe(409);
    expect((await admin.get(PATH)).body).toEqual({ receiver: FIRST, version: 1 });
    expect(await audits()).toHaveLength(1);
  });

  it("accepts only one of two concurrent saves of the same version", async () => {
    const results = await Promise.all([put(FIRST, "0"), put(SECOND, "0")]);
    expect(results.map((res) => res.status).sort()).toEqual([200, 409]);
    expect(await audits()).toHaveLength(1);
  });

  it("rejects an invalid key without echoing it", async () => {
    const res = await put({ ...FIRST, type: "CPF", key: "52998224726" }, "0");
    expect(res.status).toBe(400);
    expect(res.body).toMatchObject({ code: "VALIDATION_FAILED", errors: [{ field: "key" }] });
    expect(JSON.stringify(res.body)).not.toContain("52998224726");
  });

  it("rejects a person reference: the key belongs to the system", async () => {
    const res = await put({ ...FIRST, pixKeyId: "01970000-0000-7000-8000-000000000001" }, "0");
    expect(res.status).toBe(400);
  });

  it("audits each save with the admin, before and after, never with the key", async () => {
    await put(FIRST, "0");
    await put({ ...FIRST, city: "Recife" }, "1");
    await put(SECOND, "2");
    const rows = await audits();
    const { rows: users } = await client.query<{ id: string }>("select id from access.admin_users limit 1");
    expect(rows.map((r) => [r.actor_type, r.actor_id, r.action])).toEqual([
      ["ADMIN", users[0]?.id, "pix_receiver.created"],
      ["ADMIN", users[0]?.id, "pix_receiver.updated"],
      ["ADMIN", users[0]?.id, "pix_receiver.updated"],
    ]);
    expect(new Set(rows.map((r) => r.entity_id)).size).toBe(1);
    expect(rows[0]).toMatchObject({
      before: null,
      after: { type: "EMAIL", receiverName: "José Credor", city: "São Paulo", version: 1, keyChanged: true },
    });
    expect(rows[1]).toMatchObject({
      before: { type: "EMAIL", city: "São Paulo", version: 1 },
      after: { type: "EMAIL", city: "Recife", version: 2, keyChanged: false },
    });
    expect(rows[2]).toMatchObject({ after: { type: "PHONE", version: 3, keyChanged: true } });
    const stored = JSON.stringify(rows);
    expect(stored).not.toContain(FIRST.key);
    expect(stored).not.toContain("98765");
  });
});
