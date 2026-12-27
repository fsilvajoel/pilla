import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";
import { monthLedgerTotals } from "./summary-queries";

// monthLedgerTotals (RF-32): o REVERSAL de pagamento conta no mês da entry_date do REPAYMENT original
// (mesmo source_type PAYMENT, mesmo source_id e mesmo component). Sem REPAYMENT correspondente, ou de
// origem LOAN, conta na própria entry_date. Lançamentos de contas inativas ficam de fora dos totais.
describe("monthLedgerTotals", () => {
  const id = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
  const ACTIVE = id(1);
  const INACTIVE = id(2);
  const USER = id(3);

  let client: PGlite;
  let db: Awaited<ReturnType<typeof migratedTestDb>>["db"];
  let entrySeq = 0;

  const insertAccount = async (accountId: string, active: boolean): Promise<void> => {
    await client.query("insert into treasury.accounts (id, name, active) values ($1, $2, $3)", [
      accountId,
      "Conta",
      active,
    ]);
  };

  const nextEntryId = (): string => id(1000 + entrySeq++);

  const insertEntry = async (
    accountId: string,
    {
      type = "REPAYMENT",
      component = "INTEREST",
      amountCents = 100000,
      entryDate = "2026-11-10",
      sourceType = "PAYMENT",
      sourceId = id(9),
    }: {
      type?: string;
      component?: string;
      amountCents?: number;
      entryDate?: string;
      sourceType?: string;
      sourceId?: string;
    } = {},
  ): Promise<void> => {
    await client.query(
      `insert into treasury.ledger_entries
         (id, account_id, type, amount_cents, component, source_type, source_id, entry_date, created_by)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [nextEntryId(), accountId, type, amountCents, component, sourceType, sourceId, entryDate, USER],
    );
  };

  beforeAll(async () => {
    const migrated = await migratedTestDb();
    client = migrated.client;
    db = migrated.db;
    await insertAccount(ACTIVE, true);
    await insertAccount(INACTIVE, false);
  });
  beforeEach(async () => {
    await client.query("delete from treasury.ledger_entries");
    entrySeq = 0;
  });
  afterAll(async () => {
    await client.close();
  });

  it("attributes the reversal to the original repayment's month, zeroing both months", async () => {
    const payment = id(20);
    // REPAYMENT de juros em novembro e REVERSAL em dezembro do mesmo pagamento e componente.
    await insertEntry(ACTIVE, { entryDate: "2026-11-10", sourceId: payment, component: "INTEREST" });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -100000,
      entryDate: "2026-12-20",
      sourceId: payment,
      component: "INTEREST",
    });

    // Novembro: pagamento mais estorno atribuído ao mês do pagamento original.
    expect((await monthLedgerTotals(db, "2026-11-01", "2026-11-30")).interestCents).toBe(0);
    // Dezembro: o estorno não desconta dezembro (conta no mês do pagamento original).
    expect((await monthLedgerTotals(db, "2026-12-01", "2026-12-31")).interestCents).toBe(0);
  });

  it("zeros the payment's month when the reversal lands in the same month", async () => {
    const payment = id(21);
    // Pagamento e estorno de dezembro, do mesmo pagamento e componente.
    await insertEntry(ACTIVE, { entryDate: "2026-12-05", sourceId: payment, component: "INTEREST" });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -100000,
      entryDate: "2026-12-20",
      sourceId: payment,
      component: "INTEREST",
    });

    expect((await monthLedgerTotals(db, "2026-12-01", "2026-12-31")).interestCents).toBe(0);
  });

  it("reverses interest and late charges in the original payment's month, by component", async () => {
    const payment = id(22);
    // Pagamento de novembro com juros e multas; estornos de dezembro de ambos os componentes.
    await insertEntry(ACTIVE, {
      entryDate: "2026-11-10",
      sourceId: payment,
      component: "INTEREST",
      amountCents: 100000,
    });
    await insertEntry(ACTIVE, {
      entryDate: "2026-11-10",
      sourceId: payment,
      component: "LATE_CHARGES",
      amountCents: 5000,
    });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -100000,
      entryDate: "2026-12-05",
      sourceId: payment,
      component: "INTEREST",
    });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -5000,
      entryDate: "2026-12-05",
      sourceId: payment,
      component: "LATE_CHARGES",
    });

    const november = await monthLedgerTotals(db, "2026-11-01", "2026-11-30");
    expect(november.interestCents).toBe(0);
    expect(november.lateChargesCents).toBe(0);
    const december = await monthLedgerTotals(db, "2026-12-01", "2026-12-31");
    expect(december.interestCents).toBe(0);
    expect(december.lateChargesCents).toBe(0);
  });

  it("leaves the untouched component in the original month when only one component is reversed", async () => {
    const payment = id(24);
    // Pagamento de novembro com juros e multas; estorno de dezembro só dos juros.
    await insertEntry(ACTIVE, {
      entryDate: "2026-11-10",
      sourceId: payment,
      component: "INTEREST",
      amountCents: 100000,
    });
    await insertEntry(ACTIVE, {
      entryDate: "2026-11-10",
      sourceId: payment,
      component: "LATE_CHARGES",
      amountCents: 5000,
    });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -100000,
      entryDate: "2026-12-05",
      sourceId: payment,
      component: "INTEREST",
    });

    const november = await monthLedgerTotals(db, "2026-11-01", "2026-11-30");
    expect(november.interestCents).toBe(0);
    expect(november.lateChargesCents).toBe(5000);
    const december = await monthLedgerTotals(db, "2026-12-01", "2026-12-31");
    expect(december.interestCents).toBe(0);
    expect(december.lateChargesCents).toBe(0);
  });

  it("attributes the recovery reversal to the repayment's month", async () => {
    const payment = id(23);
    // REPAYMENT de RECOVERY em novembro e REVERSAL em dezembro do mesmo pagamento e componente.
    await insertEntry(ACTIVE, {
      entryDate: "2026-11-10",
      sourceId: payment,
      component: "RECOVERY",
      amountCents: 80000,
    });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -80000,
      entryDate: "2026-12-05",
      sourceId: payment,
      component: "RECOVERY",
    });

    expect((await monthLedgerTotals(db, "2026-11-01", "2026-11-30")).recoveredCents).toBe(0);
    expect((await monthLedgerTotals(db, "2026-12-01", "2026-12-31")).recoveredCents).toBe(0);
  });

  it("a REVERSAL of LOAN origin counts on its own entry date", async () => {
    // Sem REPAYMENT por trás: source_type LOAN, não há vínculo de pagamento a seguir.
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -50000,
      entryDate: "2026-12-10",
      sourceType: "LOAN",
      sourceId: id(50),
      component: "INTEREST",
    });

    expect((await monthLedgerTotals(db, "2026-11-01", "2026-11-30")).interestCents).toBe(0);
    expect((await monthLedgerTotals(db, "2026-12-01", "2026-12-31")).interestCents).toBe(-50000);
  });

  it("a REVERSAL without a matching REPAYMENT counts on its own entry date", async () => {
    // source_type PAYMENT mas sem REPAYMENT correspondente: não há mês original a atribuir.
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -30000,
      entryDate: "2026-12-10",
      sourceType: "PAYMENT",
      sourceId: id(60),
      component: "INTEREST",
    });

    expect((await monthLedgerTotals(db, "2026-11-01", "2026-11-30")).interestCents).toBe(0);
    expect((await monthLedgerTotals(db, "2026-12-01", "2026-12-31")).interestCents).toBe(-30000);
  });

  it("inactive accounts stay out of the totals", async () => {
    await insertEntry(INACTIVE, { entryDate: "2026-11-10", component: "INTEREST" });

    expect((await monthLedgerTotals(db, "2026-11-01", "2026-11-30")).interestCents).toBe(0);
  });

  it("a reversal of an old payment does not reduce a new repayment in the reversal's month", async () => {
    const oldPayment = id(30);
    // Juros de novembro estornados em dezembro; novo pagamento de dezembro não é reduzido pelo estorno.
    await insertEntry(ACTIVE, {
      entryDate: "2026-11-10",
      sourceId: oldPayment,
      component: "INTEREST",
      amountCents: 100000,
    });
    await insertEntry(ACTIVE, {
      type: "REVERSAL",
      amountCents: -100000,
      entryDate: "2026-12-20",
      sourceId: oldPayment,
      component: "INTEREST",
    });
    await insertEntry(ACTIVE, {
      entryDate: "2026-12-05",
      sourceId: id(31),
      component: "INTEREST",
      amountCents: 30000,
    });

    expect((await monthLedgerTotals(db, "2026-11-01", "2026-11-30")).interestCents).toBe(0);
    expect((await monthLedgerTotals(db, "2026-12-01", "2026-12-31")).interestCents).toBe(30000);
  });
});
