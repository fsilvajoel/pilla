import type { PGlite } from "@electric-sql/pglite";
import type { AccountStatementQuery } from "@pilla/schemas";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb } from "../../db/test-db";
import { accountStatement } from "../application/account-statement";
import { treasurySummary } from "../application/treasury-summary";

// Lançamento estornado e o estorno dele têm efeito zero em totais, saldos e "Saldo após", pelo vínculo entre os dois
// (mesmo source_type, source_id e component; o k-ésimo estorno anula o k-ésimo original de valor oposto). Cada cenário
// com lançamentos errados deve dar o mesmo resultado do cenário gêmeo sem eles; as linhas continuam no extrato.
describe("effective ledger (voided pairs)", () => {
  const id = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
  const ACTIVE = id(1);
  const USER = id(3);
  const NOW = new Date("2026-12-27T12:00:00Z");
  const MONTHS = ["2026-10", "2026-11", "2026-12"] as const;
  const WINDOWS: readonly Pick<AccountStatementQuery, "from" | "to">[] = [
    {},
    { from: "2026-12-01" },
    { to: "2026-11-30" },
    { from: "2026-11-01", to: "2026-11-30" },
  ];

  let client: PGlite;
  let db: Awaited<ReturnType<typeof migratedTestDb>>["db"];
  let entrySeq = 0;

  interface EntryInput {
    type?: string;
    component?: string | null;
    amountCents: number;
    entryDate: string;
    sourceType?: string | null;
    sourceId?: string | null;
  }

  // Lê `voided` sem depender do campo existir no tipo.
  const isVoided = (item: object): boolean => "voided" in item && item.voided === true;

  const insertEntry = async (input: EntryInput): Promise<string> => {
    const entryId = id(1000 + entrySeq);
    // created_at explícito e crescente: a ordem (created_at, id) do pareamento fica determinística.
    const createdAt = new Date(Date.UTC(2026, 11, 1, 0, 0, entrySeq)).toISOString();
    entrySeq += 1;
    await client.query(
      `insert into treasury.ledger_entries
         (id, account_id, type, amount_cents, component, source_type, source_id, entry_date, created_by, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        entryId,
        ACTIVE,
        input.type ?? "REPAYMENT",
        input.amountCents,
        input.component === undefined ? "INTEREST" : input.component,
        input.sourceType === undefined ? "PAYMENT" : input.sourceType,
        input.sourceId ?? null,
        input.entryDate,
        USER,
        createdAt,
      ],
    );
    return entryId;
  };

  const capitalIn = (entryDate: string, amountCents: number): Promise<string> =>
    insertEntry({ type: "CAPITAL_IN", component: null, sourceType: null, amountCents, entryDate });

  const repayment = (sourceId: string, component: string, amountCents: number, entryDate: string): Promise<string> =>
    insertEntry({ type: "REPAYMENT", component, amountCents, entryDate, sourceId });

  const reversal = (
    sourceId: string,
    component: string,
    amountCents: number,
    entryDate: string,
    sourceType = "PAYMENT",
  ): Promise<string> => insertEntry({ type: "REVERSAL", component, amountCents, entryDate, sourceId, sourceType });

  const statement = (query: Pick<AccountStatementQuery, "from" | "to">) =>
    accountStatement(db, ACTIVE, { ...query, limit: 200 });

  const snapshot = async () => {
    const summaries = [];
    for (const month of MONTHS) {
      const s = await treasurySummary(db, month, NOW);
      summaries.push({
        month,
        cashCents: s.cashCents,
        interestReceivedCents: s.interestReceivedCents,
        lateChargesReceivedCents: s.lateChargesReceivedCents,
        recoveredCents: s.recoveredCents,
      });
    }
    const statements = [];
    for (const window of WINDOWS) {
      const r = await statement(window);
      statements.push({
        window,
        openingBalanceCents: r.openingBalanceCents,
        closingBalanceCents: r.closingBalanceCents,
        items: r.items.filter((item) => !isVoided(item)).map((item) => [item.id, item.balanceAfterCents]),
      });
    }
    return { summaries, statements };
  };

  // Monta o cenário (real antes, errados, real depois), tira o snapshot, apaga os errados e devolve os dois para comparar.
  const twinSnapshots = async (insertWrong: () => Promise<string[]>) => {
    await capitalIn("2026-10-15", 500000);
    const wrongIds = await insertWrong();
    await capitalIn("2026-12-28", 70000);
    const withWrong = await snapshot();
    await client.query("delete from treasury.ledger_entries where id = any($1::uuid[])", [wrongIds]);
    const twin = await snapshot();
    return { withWrong, twin };
  };

  beforeAll(async () => {
    const migrated = await migratedTestDb();
    client = migrated.client;
    db = migrated.db;
    await client.query("insert into treasury.accounts (id, name, active) values ($1, $2, true)", [ACTIVE, "Conta"]);
  });
  beforeEach(async () => {
    await client.query("delete from treasury.ledger_entries");
    entrySeq = 0;
  });
  afterAll(async () => {
    await client.close();
  });

  it("same-month payment reversed in the same month matches the twin without it", async () => {
    const { withWrong, twin } = await twinSnapshots(async () => {
      const payment = id(20);
      return [
        await repayment(payment, "INTEREST", 100000, "2026-12-05"),
        await repayment(payment, "LATE_CHARGES", 5000, "2026-12-05"),
        await repayment(payment, "PRINCIPAL", 300000, "2026-12-05"),
        await reversal(payment, "INTEREST", -100000, "2026-12-20"),
        await reversal(payment, "LATE_CHARGES", -5000, "2026-12-20"),
        await reversal(payment, "PRINCIPAL", -300000, "2026-12-20"),
      ];
    });
    expect(withWrong).toEqual(twin);
  });

  it("cross-month payment reversed later matches the twin in every window and balance column", async () => {
    const { withWrong, twin } = await twinSnapshots(async () => {
      const payment = id(21);
      return [
        await repayment(payment, "INTEREST", 100000, "2026-11-10"),
        await reversal(payment, "INTEREST", -100000, "2026-12-20"),
      ];
    });
    expect(withWrong).toEqual(twin);
  });

  it("disbursement reversed later matches the twin", async () => {
    const { withWrong, twin } = await twinSnapshots(async () => {
      const loan = id(30);
      return [
        await insertEntry({
          type: "DISBURSEMENT",
          component: "PRINCIPAL",
          amountCents: -200000,
          entryDate: "2026-10-01",
          sourceType: "LOAN",
          sourceId: loan,
        }),
        await reversal(loan, "PRINCIPAL", 200000, "2026-12-21", "LOAN"),
      ];
    });
    expect(withWrong).toEqual(twin);
  });

  it("amended loan voids only the first disbursement, the second keeps counting", async () => {
    const loan = id(31);
    const disbursement = (amountCents: number, entryDate: string): Promise<string> =>
      insertEntry({
        type: "DISBURSEMENT",
        component: "PRINCIPAL",
        amountCents,
        entryDate,
        sourceType: "LOAN",
        sourceId: loan,
      });
    const first = await twinSnapshots(async () => [
      await disbursement(-100000, "2026-10-01"),
      await reversal(loan, "PRINCIPAL", 100000, "2026-10-02", "LOAN"),
    ]);
    expect(first.withWrong).toEqual(first.twin);

    await client.query("delete from treasury.ledger_entries");
    entrySeq = 0;
    const d1 = await disbursement(-100000, "2026-10-01");
    const d2 = await disbursement(-80000, "2026-10-02");
    const rev = await reversal(loan, "PRINCIPAL", 100000, "2026-10-03", "LOAN");
    const result = await statement({});
    const voidedById = new Map(result.items.map((item) => [item.id, isVoided(item)]));
    expect(voidedById.get(d1)).toBe(true);
    expect(voidedById.get(rev)).toBe(true);
    expect(voidedById.get(d2)).toBe(false);
    expect(result.closingBalanceCents).toBe(-80000);
  });

  it("recovery reversed in another month matches the twin", async () => {
    const { withWrong, twin } = await twinSnapshots(async () => {
      const payment = id(40);
      return [
        await repayment(payment, "RECOVERY", 80000, "2026-11-10"),
        await reversal(payment, "RECOVERY", -80000, "2026-12-20"),
      ];
    });
    expect(withWrong).toEqual(twin);
  });

  it("audit rows stay in the statement flagged as voided, the others are not voided", async () => {
    const payment = id(50);
    const real = await capitalIn("2026-10-15", 500000);
    const original = await repayment(payment, "INTEREST", 100000, "2026-11-10");
    const undo = await reversal(payment, "INTEREST", -100000, "2026-12-20");
    const result = await statement({});
    const voidedById = new Map(result.items.map((item) => [item.id, isVoided(item)]));
    expect(result.items).toHaveLength(3);
    expect(voidedById.get(original)).toBe(true);
    expect(voidedById.get(undo)).toBe(true);
    expect(voidedById.get(real)).toBe(false);
  });

  it("orphan and partial reversals are not voided and keep counting in the balance", async () => {
    const orphanPayment = id(60);
    const partialPayment = id(61);
    const orphan = await reversal(orphanPayment, "INTEREST", -30000, "2026-12-10");
    const original = await repayment(partialPayment, "INTEREST", 100000, "2026-11-10");
    const partial = await reversal(partialPayment, "INTEREST", -40000, "2026-12-11");
    const result = await statement({});
    const voidedById = new Map(result.items.map((item) => [item.id, isVoided(item)]));
    expect(voidedById.get(orphan)).toBe(false);
    expect(voidedById.get(original)).toBe(false);
    expect(voidedById.get(partial)).toBe(false);
    expect(result.closingBalanceCents).toBe(-30000 + 100000 - 40000);
  });

  it("duplicate reversal voids only one pair, the second reversal keeps counting", async () => {
    const payment = id(70);
    const original = await repayment(payment, "INTEREST", 100000, "2026-11-10");
    const first = await reversal(payment, "INTEREST", -100000, "2026-12-10");
    const second = await reversal(payment, "INTEREST", -100000, "2026-12-11");
    const result = await statement({});
    const voidedById = new Map(result.items.map((item) => [item.id, isVoided(item)]));
    expect(voidedById.get(original)).toBe(true);
    expect(voidedById.get(first)).toBe(true);
    expect(voidedById.get(second)).toBe(false);
    expect(result.closingBalanceCents).toBe(-100000);
  });
});
