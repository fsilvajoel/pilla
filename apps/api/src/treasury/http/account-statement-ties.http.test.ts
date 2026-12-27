import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";

// RF-31: paginação do extrato não repete nem pula linhas em empates de (entry_date, created_at).
// Caso real: os REPAYMENT de um mesmo pagamento nascem num único INSERT e compartilham o instante.
// ADR-0005: o saldo após cada lançamento é derivado do ledger, nunca gravado.
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const ACCOUNT = uuid(1);
const USER = uuid(3);

const DATE_TIE = "2026-02-10";
const DATE_OTHER = "2026-02-11";
const INSTANT_TIE = "2026-02-10T09:00:00Z";

interface Entry {
  id: string;
  accountId: string;
  type: string;
  component: string | null;
  amountCents: number;
  entryDate: string;
  justification: string | null;
  sourceType: string | null;
  sourceId: string | null;
  createdAt: string;
  balanceAfterCents: number;
}

interface Statement {
  accountId: string;
  from: string | null;
  to: string | null;
  openingBalanceCents: number;
  closingBalanceCents: number;
  items: Entry[];
  nextCursor: string | null;
}

interface Seed {
  id: number;
  type: string;
  amount: number;
  component?: string;
  sourceType?: string;
  sourceId?: string;
  justification?: string;
  date: string;
  createdAt: string;
}

// 7 lançamentos em 2026-02-10, 4 deles no mesmo instante (09:00:00Z) com ids diferentes;
// mais 2 lançamentos em 2026-02-11 (data mais recente, vem primeiro no extrato).
const SEEDS: Seed[] = [
  { id: 101, type: "CAPITAL_IN", amount: 10000, date: DATE_TIE, createdAt: INSTANT_TIE },
  {
    id: 102,
    type: "REPAYMENT",
    amount: -4000,
    date: DATE_TIE,
    createdAt: INSTANT_TIE,
    component: "PRINCIPAL",
    sourceType: "PAYMENT",
    sourceId: uuid(20),
  },
  {
    id: 103,
    type: "REPAYMENT",
    amount: -3000,
    date: DATE_TIE,
    createdAt: INSTANT_TIE,
    component: "INTEREST",
    sourceType: "PAYMENT",
    sourceId: uuid(20),
  },
  {
    id: 104,
    type: "ADJUSTMENT",
    amount: -1000,
    date: DATE_TIE,
    createdAt: INSTANT_TIE,
    justification: "Tarifa bancária",
  },
  { id: 105, type: "CAPITAL_OUT", amount: -2000, date: DATE_TIE, createdAt: "2026-02-10T09:01:00Z" },
  {
    id: 106,
    type: "REPAYMENT",
    amount: 2500,
    date: DATE_TIE,
    createdAt: "2026-02-10T09:02:00Z",
    component: "PRINCIPAL",
    sourceType: "PAYMENT",
    sourceId: uuid(20),
  },
  {
    id: 107,
    type: "ADJUSTMENT",
    amount: -500,
    date: DATE_TIE,
    createdAt: "2026-02-10T09:03:00Z",
    justification: "Acerto",
  },
  { id: 108, type: "CAPITAL_IN", amount: 50000, date: DATE_OTHER, createdAt: "2026-02-11T09:00:00Z" },
  {
    id: 109,
    type: "DISBURSEMENT",
    amount: -20000,
    date: DATE_OTHER,
    createdAt: "2026-02-11T09:01:00Z",
    component: "PRINCIPAL",
    sourceType: "LOAN",
    sourceId: uuid(10),
  },
];

let client: PGlite;
let admin: AdminAgent;
let app: INestApplication;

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
  admin = await loginAsAdmin(await app.getUrl(), client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  await client.query("delete from treasury.ledger_entries");
  await client.query("delete from treasury.accounts");
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)", [ACCOUNT]);
});

async function insertEntry(seed: Seed): Promise<void> {
  await client.query(
    `insert into treasury.ledger_entries
       (id, account_id, type, amount_cents, component, source_type, source_id, entry_date, justification, created_by,
        created_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [
      uuid(seed.id),
      ACCOUNT,
      seed.type,
      seed.amount,
      seed.component ?? null,
      seed.sourceType ?? null,
      seed.sourceId ?? null,
      seed.date,
      seed.justification ?? null,
      USER,
      seed.createdAt,
    ],
  );
}

async function seedAll(): Promise<void> {
  for (const seed of SEEDS) await insertEntry(seed);
}

async function statement(query = ""): Promise<{ status: number; body: Statement }> {
  const res = await admin.get(`/api/v1/accounts/${ACCOUNT}/entries${query}`);
  return { status: res.status, body: res.body as Statement };
}

const ids = (items: Entry[]): string[] => items.map((item) => item.id);

/** Percorre todas as páginas seguindo nextCursor até o fim. */
async function walkPages(limit: number): Promise<Entry[]> {
  const page: Entry[] = [];
  let cursor: string | null = null;
  do {
    const res = await statement(
      `?limit=${String(limit)}${cursor === null ? "" : `&cursor=${encodeURIComponent(cursor)}`}`,
    );
    expect(res.status).toBe(200);
    page.push(...res.body.items);
    cursor = res.body.nextCursor;
  } while (cursor !== null);
  return page;
}

describe("GET /api/v1/accounts/{id}/entries with (entry_date, created_at) ties", () => {
  it("walks pages of limit 1, 2 and 3 without repeating or skipping rows and keeps the running balance", async () => {
    await seedAll();

    // Sem limit (padrão 50): os 9 lançamentos semeados cabem numa única resposta.
    const full = await statement();
    expect(full.status).toBe(200);
    const fullItems = full.body.items;
    expect(fullItems.length).toBe(9);
    const fullIds = ids(fullItems);
    expect(new Set(fullIds).size).toBe(fullIds.length);
    const balanceById = new Map<string, number>(fullItems.map((item) => [item.id, item.balanceAfterCents]));

    // Mais recente primeiro: a outra data vem antes; dentro do empate, ids maiores vencem.
    expect(fullIds).toEqual([
      uuid(109),
      uuid(108),
      uuid(107),
      uuid(106),
      uuid(105),
      uuid(104),
      uuid(103),
      uuid(102),
      uuid(101),
    ]);

    for (const limit of [1, 2, 3]) {
      const paged = await walkPages(limit);
      expect(ids(paged)).toEqual(fullIds);
      expect(new Set(ids(paged)).size).toBe(paged.length);
      for (const item of paged) {
        expect(item.balanceAfterCents).toBe(balanceById.get(item.id));
      }
    }
  });
});
