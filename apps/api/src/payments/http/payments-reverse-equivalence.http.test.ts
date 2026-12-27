import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { dispatchOutbox } from "../../core/infra/outbox-dispatcher";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { treasuryOutboxConsumers } from "../../treasury/public/outbox-consumers";

// Regra do Joel (27/12/2026): lançamento estornado e o estorno dele têm efeito zero, como se o lançamento errado
// nunca tivesse existido. Cada teste monta o mesmo contrato duas vezes: no mundo "estornado" (paga e estorna) e no
// mundo "gêmeo" (o pagamento nunca existiu), e compara o que as telas leem. Estes testes devem FALHAR até a regra
// existir. Contrato-base: 30.000,00 a 5% a.m., 3 parcelas de 11.500,00 (P 10.000,00 + J 1.500,00), vencimentos
// 2026-11-30, 2026-12-30 e 2027-01-30, multa de 2% sem mora; desembolso em 2026-11-14. "Hoje" da leitura: 2026-12-05.
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(2);
const USER = uuid(3);
const LOAN = uuid(10);
const PAYMENT = uuid(20);
const PRINCIPAL_PAYMENT = uuid(21);
const PRINCIPAL = 3000000;
const CAPITAL = 10000000;
const FIRST_LATE_FEE = 23000;
const INSTALLMENT_WITH_FEE = 1150000 + FIRST_LATE_FEE;
const REASON = "pagamento lançado em duplicidade";
const READ_AT = "2026-12-05T15:00:00Z";
const BEFORE_DUE = "2026-11-30T15:00:00Z";
let counter = 1000;
const nextId = (): string => uuid(++counter);

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Views = Record<string, Json>;

let client: PGlite;
let db: PgliteDatabase;
let admin: AdminAgent;
let app: INestApplication;
let baseUrl: string;

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  db = migrated.db;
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
afterEach(() => {
  vi.useRealTimers();
});

/** Muda o relógio e entra de novo: a sessão não pode parecer vencida quando o teste muda a data. */
async function setNow(iso: string): Promise<void> {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(iso));
  admin = await loginAsAdmin(baseUrl, client);
}

async function dispatch(): Promise<void> {
  const result = await dispatchOutbox(db, treasuryOutboxConsumers);
  expect(result.failed).toBe(0);
}

// Base limpa com o contrato em rascunho, desembolsado em 14/11 (gera parcelas e o lançamento do desembolso).
async function resetWorld(): Promise<void> {
  await setNow(BEFORE_DUE);
  for (const table of [
    "treasury.ledger_entries",
    "payments.payment_allocations",
    "payments.payments",
    "lending.installments",
    "lending.loans",
    "lending.loan_number_sequences",
    "core.processed_events",
    "core.outbox",
    "core.audit_log",
    "treasury.accounts",
    "people.persons",
  ]) {
    await client.query(`delete from ${table}`);
  }
  await client.query(
    "insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')",
    [PERSON],
  );
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta ativa', true)", [ACCOUNT]);
  await client.query(
    `insert into treasury.ledger_entries (id, account_id, type, amount_cents, entry_date, created_by)
     values ($1, $2, 'CAPITAL_IN', $3, '2026-11-10', $4)`,
    [nextId(), ACCOUNT, CAPITAL, USER],
  );
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        origin_loan_id, origin_type, capitalized_amount_cents,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, '2026-0001', $2, 'INSTALLMENT', 'DRAFT', $3, 500, 3, 'MONTH', 1, '2026-11-30', '2026-11-10',
        null, null, null, null, 0, 200, 0, 0, 100)`,
    [LOAN, PERSON, PRINCIPAL],
  );
  const res = await admin
    .post(`/api/v1/loans/${LOAN}/activate`)
    .set("If-Match", "1")
    .send({ disbursedAt: "2026-11-14", accountId: ACCOUNT });
  expect(res.status).toBe(200);
  await dispatch();
}

async function loanOutstanding(): Promise<number> {
  const res = await admin.get(`/api/v1/loans/${LOAN}`);
  return (res.body as { outstandingCents: number }).outstandingCents;
}

/** Cria o pagamento pelo canal normal e confirma (versão 2). */
async function payAndConfirm(paidAt: string, amountCents: number): Promise<void> {
  await client.query(
    `insert into payments.payments
       (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, version)
     values ($1, $2, $3, $4, $5, $6, 'PIX', 'ADMIN', 'PENDING_REVIEW', $7, 1)`,
    [PAYMENT, LOAN, PERSON, ACCOUNT, paidAt, amountCents, USER],
  );
  const res = await admin.post(`/api/v1/payments/${PAYMENT}/confirm`).set("If-Match", "1").send({});
  expect(res.status).toBe(200);
  await dispatch();
}

// `flush` false: pagamento semeado direto no banco não tem lançamento no caixa, o consumidor do estorno não o acharia.
async function reversePayment(id: string, flush = true): Promise<void> {
  const res = await admin.post(`/api/v1/payments/${id}/reverse`).set("If-Match", "2").send({ reason: REASON });
  expect(res.status).toBe(200);
  if (flush) await dispatch();
}

// Campos que mudam por natureza ficam de fora da comparação.
const IGNORED = new Set(["id", "version", "updatedAt", "createdAt", "statusChangedAt", "reversedAt", "generatedAt"]);

function normalize(value: unknown): Json {
  if (Array.isArray(value)) return value.map(normalize);
  if (value !== null && typeof value === "object") {
    const out: Record<string, Json> = {};
    for (const [key, inner] of Object.entries(value)) {
      if (!IGNORED.has(key)) out[key] = normalize(inner);
    }
    return out;
  }
  if (value === null || typeof value === "boolean" || typeof value === "number" || typeof value === "string") {
    return value;
  }
  return null;
}

async function read(path: string): Promise<Json> {
  const res = await admin.get(path);
  expect(res.status).toBe(200);
  return normalize(res.body);
}

async function loanViews(): Promise<Views> {
  return { loan: await read(`/api/v1/loans/${LOAN}`) };
}

async function panelViews(months: readonly string[]): Promise<Views> {
  const views: Views = {
    today: await read("/api/v1/dashboard/today"),
    portfolio: await read("/api/v1/dashboard/portfolio"),
    forecast: await read("/api/v1/dashboard/forecast"),
  };
  for (const month of months) views[`treasury ${month}`] = await read(`/api/v1/treasury/summary?month=${month}`);
  return views;
}

type Setup = () => Promise<void>;

// Mundo estornado e mundo gêmeo: a mesma base, com e sem o pagamento errado e o estorno dele.
async function compare(
  reversedSetup: Setup,
  twinSetup: Setup,
  months: readonly string[],
  panel = true,
): Promise<{ reversed: Views; twin: Views }> {
  const collect = async (setup: Setup): Promise<Views> => {
    await resetWorld();
    await setup();
    await setNow(READ_AT);
    return { ...(await loanViews()), ...(panel ? await panelViews(months) : {}) };
  };
  return { reversed: await collect(reversedSetup), twin: await collect(twinSetup) };
}

const none: Setup = () => Promise.resolve();

describe("payment reversal restores the state of a contract where the payment never existed (RN-R07)", () => {
  it("paying one installment and reversing it equals the twin contract with no payment", async () => {
    const worlds = await compare(
      async () => {
        await setNow(READ_AT);
        await payAndConfirm("2026-12-05", INSTALLMENT_WITH_FEE);
        await reversePayment(PAYMENT);
      },
      none,
      ["2026-12"],
    );
    expect(worlds.reversed).toEqual(worlds.twin);
  });

  it("paying the whole contract (PAID_OFF) and reversing it brings back ACTIVE with the same balance as the twin", async () => {
    const worlds = await compare(
      async () => {
        await setNow(READ_AT);
        await payAndConfirm("2026-12-05", await loanOutstanding());
        const paidOff = await admin.get(`/api/v1/loans/${LOAN}`);
        expect((paidOff.body as { status: string }).status).toBe("PAID_OFF");
        await reversePayment(PAYMENT);
      },
      none,
      ["2026-12"],
    );
    expect(worlds.reversed).toEqual(worlds.twin);
  });

  it("paying only late charges and reversing it keeps charges and days late equal to the twin", async () => {
    const worlds = await compare(
      async () => {
        await setNow(READ_AT);
        await payAndConfirm("2026-12-05", FIRST_LATE_FEE);
        await reversePayment(PAYMENT);
      },
      none,
      ["2026-12"],
    );
    expect(worlds.reversed).toEqual(worlds.twin);
  });

  it("a paid-off contract left with only late charges after the reversal is ACTIVE like the twin, not PAID_OFF", async () => {
    // O contrato tinha principal e juros pagos por um pagamento e as multas pagas por outro. Estornado o das multas,
    // o contrato é igual ao gêmeo em que só principal e juros foram pagos: as multas seguem devidas, logo ACTIVE.
    // Hoje o estorno mantém PAID_OFF (ver C12 em payments-reverse.http.test.ts): se divergir, este teste falha.
    const seedPrincipalAndInterest = async (): Promise<string[]> => {
      await setNow(READ_AT);
      await client.query(
        `insert into payments.payments
           (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, version)
         values ($1, $2, $3, $4, '2026-12-05', 3450000, 'PIX', 'ADMIN', 'CONFIRMED', $5, 2)`,
        [PRINCIPAL_PAYMENT, LOAN, PERSON, ACCOUNT, USER],
      );
      const installments = await client.query<{ id: string }>(
        "select id from lending.installments where loan_id = $1 order by number",
        [LOAN],
      );
      for (const row of installments.rows) {
        await client.query(
          `insert into payments.payment_allocations
             (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents)
           values ($1, $2, $3, $4, 0, 150000, 1000000)`,
          [nextId(), PRINCIPAL_PAYMENT, LOAN, row.id],
        );
      }
      return installments.rows.map((row) => row.id);
    };
    const worlds = await compare(
      async () => {
        const installments = await seedPrincipalAndInterest();
        await client.query(
          `insert into payments.payments
             (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_by, version)
           values ($1, $2, $3, $4, '2026-12-05', $5, 'PIX', 'ADMIN', 'CONFIRMED', $6, 2)`,
          [PAYMENT, LOAN, PERSON, ACCOUNT, FIRST_LATE_FEE, USER],
        );
        await client.query(
          `insert into payments.payment_allocations
             (id, payment_id, loan_id, installment_id, late_charges_cents, interest_cents, principal_cents)
           values ($1, $2, $3, $4, $5, 0, 0)`,
          [nextId(), PAYMENT, LOAN, installments[0], FIRST_LATE_FEE],
        );
        await client.query("update lending.loans set status = 'PAID_OFF' where id = $1", [LOAN]);
        await reversePayment(PAYMENT, false);
      },
      async () => {
        await seedPrincipalAndInterest();
      },
      [],
      false,
    );
    expect(worlds.reversed).toEqual(worlds.twin);
  });

  it("a payment made in November and reversed in December leaves the panel and the treasury of both months equal to the twin", async () => {
    const worlds = await compare(
      async () => {
        await setNow(BEFORE_DUE);
        await payAndConfirm("2026-11-30", 1150000);
        await setNow(READ_AT);
        await reversePayment(PAYMENT);
      },
      none,
      ["2026-11", "2026-12"],
    );
    expect(worlds.reversed).toEqual(worlds.twin);
  });
});
