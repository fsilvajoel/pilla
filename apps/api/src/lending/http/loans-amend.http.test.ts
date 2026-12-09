import type { PGlite } from "@electric-sql/pglite";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type AdminAgent, loginAsAdmin } from "../../core/http/test-admin-agent";
import { AppModule } from "../../app.module";
import { configureApp } from "../../core/http/configure-app";
import type { ApiEnv } from "../../core/http/env";
import { dispatchOutbox } from "../../core/infra/outbox-dispatcher";
import { DATABASE_HANDLE } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { treasuryOutboxConsumers } from "../../treasury/public/outbox-consumers";
import { AMEND_BLOCK_DETAIL } from "../application/amend-messages";

// ADR-0022 (Proposto): edição de contrato ACTIVE sem pagamento. Refaz as parcelas, estorna o desembolso antigo e
// lança o novo pelo outbox, e guarda antes e depois na auditoria.
const env: ApiEnv = {
  host: "127.0.0.1",
  port: 3000,
  databaseUrl: "postgres://u:p@127.0.0.1:1/pilla",
};
const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const OTHER_PERSON = uuid(2);
const ACCOUNT = uuid(3);
const OTHER_ACCOUNT = uuid(4);
const INACTIVE_ACCOUNT = uuid(5);
const USER = uuid(6);
const LOAN = uuid(11);
const ORIGIN = uuid(12);
const SUCCESSOR = uuid(13);
const TODAY = "2026-11-21";
let counter = 100;
const nextId = (): string => uuid(++counter);

type LoanBody = {
  id?: string;
  status?: string;
  version?: number;
  personId?: string;
  principalCents?: number;
  installmentCount?: number;
  accountId?: string;
  disbursedAt?: string;
  firstDueDate?: string;
  type?: string;
  code?: string;
  detail?: string;
  errors?: { field: string }[];
};
type DbInstallment = { number: number; due_date: string; principal_cents: number; total_cents: number };
type OutboxDbRow = { event_type: string; aggregate_id: string; payload: unknown };
type AuditRow = { action: string; entity_id: string; before: AuditSide; after: AuditSide };
type AuditSide = { principalCents: number; installments: { number: number }[] };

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
  admin = await loginAsAdmin(baseUrl, client);
});
afterAll(async () => {
  await app.close();
  await client.close();
});
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  // 15h UTC = 12h em Brasília: hoje é 21/11/2026.
  vi.setSystemTime(new Date(`${TODAY}T15:00:00Z`));
  for (const table of [
    "core.audit_log",
    "core.processed_events",
    "core.outbox",
    "treasury.ledger_entries",
    "payments.pix_charges",
    "payments.payment_allocations",
    "payments.payments",
    "lending.installments",
    "lending.loans",
    "treasury.accounts",
    "people.persons",
  ]) {
    await client.query(`delete from ${table}`);
  }
  await client.query(
    `insert into people.persons (id, full_name, cpf, phone)
     values ($1, 'Ana Souza', '52998224725', '+5511987654321'), ($2, 'Bruno Lima', '11144477735', '+5511912345678')`,
    [PERSON, OTHER_PERSON],
  );
  await client.query(
    `insert into treasury.accounts (id, name, active)
     values ($1, 'Conta ativa', true), ($2, 'Outra conta', true), ($3, 'Conta inativa', false)`,
    [ACCOUNT, OTHER_ACCOUNT, INACTIVE_ACCOUNT],
  );
});
afterEach(() => {
  vi.useRealTimers();
});

type Seed = { id?: string; number?: string; status?: string; origin?: string | null };

async function seedLoan({ id = LOAN, number = "2026-0001", status = "ACTIVE", origin = null }: Seed = {}) {
  const settled = status === "DRAFT" || status === "CANCELLED";
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        origin_loan_id, origin_type, late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, $2, $3, 'INSTALLMENT', $4, 500000, 633, 5, 'MONTH', 1, '2026-12-20', '2026-11-20', $5, $6,
        $7, $8, 250, 120, 0, 500)`,
    [
      id,
      number,
      PERSON,
      status,
      settled ? null : "2026-11-20",
      settled ? null : ACCOUNT,
      origin,
      origin === null ? null : "RENEWAL",
    ],
  );
}

// Cronograma "antigo" de 5 parcelas e o desembolso já lançado no Caixa pela ativação.
async function seedActive(): Promise<void> {
  await seedLoan();
  for (const number of [1, 2, 3, 4, 5]) {
    await client.query(
      `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
       values ($1, $2, $3, $4, 100000, 31650, 131650)`,
      [nextId(), LOAN, number, `2027-0${String(number)}-20`],
    );
  }
  await client.query(
    `insert into treasury.ledger_entries
       (id, account_id, type, amount_cents, component, source_type, source_id, source_event_id, entry_date, created_by)
     values ($1, $2, 'DISBURSEMENT', -500000, 'PRINCIPAL', 'LOAN', $3, $4, '2026-11-20', $5)`,
    [nextId(), ACCOUNT, LOAN, nextId(), USER],
  );
}

function amend(id: string, version: string | undefined, payload: object) {
  const req = admin.post(`/api/v1/loans/${id}/amend`);
  return (version === undefined ? req : req.set("If-Match", version)).send(payload);
}

async function installments(): Promise<DbInstallment[]> {
  const result = await client.query<DbInstallment>(
    `select number, to_char(due_date, 'YYYY-MM-DD') as due_date, principal_cents::int as principal_cents,
            total_cents::int as total_cents
     from lending.installments where loan_id = $1 order by number`,
    [LOAN],
  );
  return result.rows;
}

async function outbox(): Promise<OutboxDbRow[]> {
  const result = await client.query<OutboxDbRow>(
    // Mesmo instante (relógio falso) e ids aleatórios: ordena pelo tipo. A ordem não importa para o Caixa (ADR-0022).
    "select event_type, aggregate_id, payload from core.outbox order by event_type, occurred_at",
  );
  return result.rows;
}

async function audits(): Promise<AuditRow[]> {
  const result = await client.query<AuditRow>(
    "select action, entity_id, before, after from core.audit_log where action like 'loan.%' order by at, id",
  );
  return result.rows;
}

async function loanVersion(): Promise<number | undefined> {
  const result = await client.query<{ version: number }>("select version from lending.loans where id = $1", [LOAN]);
  return result.rows[0]?.version;
}

async function loanBalanceByAccount(): Promise<Record<string, number>> {
  const result = await client.query<{ account_id: string; total: number }>(
    `select account_id, sum(amount_cents)::int as total from treasury.ledger_entries
     where source_type = 'LOAN' and source_id = $1 group by account_id order by account_id`,
    [LOAN],
  );
  return Object.fromEntries(result.rows.map((row) => [row.account_id, row.total]));
}

async function expectUntouched(): Promise<void> {
  expect(await loanVersion()).toBe(1);
  expect(await installments()).toHaveLength(5);
  expect(await outbox()).toEqual([]);
  expect(await audits()).toEqual([]);
}

const fullChange = {
  personId: OTHER_PERSON,
  principalCents: 480000,
  installmentCount: 4,
  firstDueDate: "2026-12-25",
  disbursedAt: TODAY,
  accountId: OTHER_ACCOUNT,
};

describe("POST /loans/:id/amend: contrato ativo sem pagamento (ADR-0022)", () => {
  it("changes the loan, rebuilds the schedule, audits before/after and writes both Caixa events", async () => {
    await seedActive();
    const res = await amend(LOAN, "1", fullChange);
    expect(res.status).toBe(200);
    expect(res.body as LoanBody).toMatchObject({ id: LOAN, status: "ACTIVE", version: 2, ...fullChange });

    const rebuilt = await installments();
    expect(rebuilt.map((i) => [i.number, i.due_date])).toEqual([
      [1, "2026-12-25"],
      [2, "2027-01-25"],
      [3, "2027-02-25"],
      [4, "2027-03-25"],
    ]);
    expect(rebuilt.reduce((sum, i) => sum + i.principal_cents, 0)).toBe(480000);

    const [audit] = await audits();
    expect(audit).toMatchObject({
      action: "loan.amended",
      entity_id: LOAN,
      before: { principalCents: 500000, personId: PERSON, accountId: ACCOUNT },
      after: { principalCents: 480000, personId: OTHER_PERSON, accountId: OTHER_ACCOUNT },
    });
    expect(audit?.before.installments).toHaveLength(5);
    expect(audit?.after.installments).toHaveLength(4);

    expect(await outbox()).toEqual([
      {
        event_type: "LoanAmended",
        aggregate_id: LOAN,
        payload: {
          loanId: LOAN,
          personId: OTHER_PERSON,
          accountId: OTHER_ACCOUNT,
          principalCents: 480000,
          disbursedAt: TODAY,
        },
      },
      {
        event_type: "LoanDisbursementReversed",
        aggregate_id: LOAN,
        payload: { loanId: LOAN, accountId: ACCOUNT, principalCents: 500000, reversedAt: TODAY },
      },
    ]);
  });

  it("two amendments in a row leave the Caixa with only the last disbursement", async () => {
    await seedActive();
    expect((await amend(LOAN, "1", fullChange)).status).toBe(200);
    const second = await amend(LOAN, "2", { principalCents: 470000 });
    expect(second.status).toBe(200);
    expect((second.body as LoanBody).version).toBe(3);
    expect(await outbox()).toHaveLength(4);

    expect(await dispatchOutbox(db, treasuryOutboxConsumers)).toEqual({ published: 4, failed: 0 });
    expect(await loanBalanceByAccount()).toEqual({ [ACCOUNT]: 0, [OTHER_ACCOUNT]: -470000 });
    // Reprocessar não muda nada.
    await client.query("update core.outbox set published_at = null");
    expect(await dispatchOutbox(db, treasuryOutboxConsumers)).toEqual({ published: 4, failed: 0 });
    expect(await loanBalanceByAccount()).toEqual({ [ACCOUNT]: 0, [OTHER_ACCOUNT]: -470000 });
  });

  it("an amendment that only changes the rate still re-disburses the same amount (no-op for the balance)", async () => {
    await seedActive();
    const res = await amend(LOAN, "1", { monthlyInterestRateBps: 500 });
    expect(res.status).toBe(200);
    expect((await installments()).map((i) => i.due_date)).toEqual([
      "2026-12-20",
      "2027-01-20",
      "2027-02-20",
      "2027-03-20",
      "2027-04-20",
    ]);
    expect(await dispatchOutbox(db, treasuryOutboxConsumers)).toEqual({ published: 2, failed: 0 });
    expect(await loanBalanceByAccount()).toEqual({ [ACCOUNT]: -500000 });
  });

  it("turns the loan into a single payment with one installment", async () => {
    await seedActive();
    const res = await amend(LOAN, "1", { type: "SINGLE_PAYMENT", installmentCount: 1 });
    expect(res.status).toBe(200);
    expect(res.body as LoanBody).toMatchObject({ type: "SINGLE_PAYMENT", installmentCount: 1 });
    expect(await installments()).toHaveLength(1);
  });

  it("refuses SINGLE_PAYMENT with the current installment count (400) and writes nothing", async () => {
    await seedActive();
    const res = await amend(LOAN, "1", { type: "SINGLE_PAYMENT" });
    expect(res.status).toBe(400);
    expect((res.body as LoanBody).errors?.map((e) => e.field)).toEqual(["installmentCount"]);
    await expectUntouched();
  });

  it("refuses a first due date not after the disbursement (RN-C04) and writes nothing", async () => {
    await seedActive();
    const res = await amend(LOAN, "1", { disbursedAt: "2026-12-20" });
    expect(res.status).toBe(422);
    expect((res.body as LoanBody).code).toBe("FIRST_DUE_DATE_BEFORE_DISBURSEMENT");
    await expectUntouched();
  });

  it.each([
    ["personId", { personId: uuid(99) }],
    ["accountId", { accountId: INACTIVE_ACCOUNT }],
    ["accountId", { accountId: uuid(98) }],
  ])("refuses an unknown or inactive %s (400) and writes nothing", async (field, payload) => {
    await seedActive();
    const res = await amend(LOAN, "1", payload);
    expect(res.status).toBe(400);
    expect((res.body as LoanBody).errors?.map((e) => e.field)).toEqual([field]);
    await expectUntouched();
  });

  it("refuses an invalid body (400)", async () => {
    await seedActive();
    const res = await amend(LOAN, "1", { status: "DRAFT" });
    expect(res.status).toBe(400);
    await expectUntouched();
  });

  it.each([
    ["without If-Match", undefined],
    ["with a stale If-Match", "7"],
  ])("answers 409 VERSION_CONFLICT %s", async (_label, version) => {
    await seedActive();
    const res = await amend(LOAN, version, { principalCents: 480000 });
    expect(res.status).toBe(409);
    expect((res.body as LoanBody).code).toBe("VERSION_CONFLICT");
    await expectUntouched();
  });

  it("answers 404 for an unknown loan", async () => {
    const res = await amend(uuid(77), "1", { principalCents: 480000 });
    expect(res.status).toBe(404);
  });
});

describe("POST /loans/:id/amend: bloqueios (ADR-0022)", () => {
  type Outcome = { status: number; code?: string; detail?: string; version?: number; outbox: number; audits: number };

  // Resultado da tentativa e o que ficou gravado: bloqueio = 422 com o motivo e nada escrito.
  async function tryAmend(): Promise<Outcome> {
    const res = await amend(LOAN, "1", { principalCents: 480000 });
    const body = res.body as LoanBody;
    return {
      status: res.status,
      ...(body.code === undefined ? {} : { code: body.code }),
      ...(body.detail === undefined ? {} : { detail: body.detail }),
      ...(await loanVersion().then((version) => (version === undefined ? {} : { version }))),
      outbox: (await outbox()).length,
      audits: (await audits()).length,
    };
  }

  const blockedBy = (block: keyof typeof AMEND_BLOCK_DETAIL): Outcome => ({
    status: 422,
    code: "LOAN_NOT_EDITABLE",
    detail: AMEND_BLOCK_DETAIL[block],
    version: 1,
    outbox: 0,
    audits: 0,
  });

  it.each(["DRAFT", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"])(
    "blocks a %s loan",
    async (status) => {
      await seedLoan({ status });
      expect(await tryAmend()).toEqual(blockedBy("NOT_ACTIVE"));
    },
  );

  it("blocks a loan born from a renewal", async () => {
    await seedLoan({ id: ORIGIN, number: "2026-0002", status: "RENEWED" });
    await seedLoan({ origin: ORIGIN });
    expect(await tryAmend()).toEqual(blockedBy("FROM_ROLLOVER"));
  });

  it("blocks a loan that is the origin of another loan, even a cancelled draft", async () => {
    await seedLoan();
    await seedLoan({ id: SUCCESSOR, number: "2026-0002", status: "CANCELLED", origin: LOAN });
    expect(await tryAmend()).toEqual(blockedBy("HAS_SUCCESSOR"));
  });

  it.each(["PENDING_REVIEW", "CONFIRMED", "REVERSED", "REJECTED"])(
    "blocks a loan with a %s payment",
    async (status) => {
      await seedLoan();
      await client.query(
        `insert into payments.payments (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status,
         created_by)
       values ($1, $2, $3, $4, '2026-11-21', 1000, 'CASH', 'ADMIN', $5, $6)`,
        [nextId(), LOAN, PERSON, ACCOUNT, status, USER],
      );
      expect(await tryAmend()).toEqual(blockedBy("HAS_PAYMENTS"));
    },
  );

  it("blocks a loan with a portal Pix charge", async () => {
    await seedLoan();
    await client.query(
      `insert into payments.pix_charges (id, loan_id, person_id, account_id, option, amount_cents, txid, charge_date, br_code)
       values ($1, $2, $3, $4, 'NEXT_INSTALLMENT', 131650, 'txid0001', $5, 'br-code')`,
      [nextId(), LOAN, PERSON, ACCOUNT, TODAY],
    );
    expect(await tryAmend()).toEqual(blockedBy("HAS_PIX_CHARGES"));
  });
});

describe("GET /loans/:id/amendment (ADR-0022)", () => {
  it("says an ACTIVE loan without history can be amended and gives its account", async () => {
    await seedActive();
    const res = await admin.get(`/api/v1/loans/${LOAN}/amendment`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ allowed: true, block: null, detail: null, accountId: ACCOUNT });
  });

  it("gives the reason when the loan cannot be amended", async () => {
    await seedLoan({ status: "PAID_OFF" });
    const res = await admin.get(`/api/v1/loans/${LOAN}/amendment`);
    expect(res.body).toEqual({
      allowed: false,
      block: "NOT_ACTIVE",
      detail: AMEND_BLOCK_DETAIL.NOT_ACTIVE,
      accountId: ACCOUNT,
    });
  });

  it("answers 404 for an unknown loan", async () => {
    expect((await admin.get(`/api/v1/loans/${uuid(77)}/amendment`)).status).toBe(404);
  });
});
