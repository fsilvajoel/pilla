import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import {
  countPortalNoticesOfDay,
  findPixChargeByDay,
  findPixChargeById,
  insertPixChargeOnce,
  linkPixChargeToPayment,
  type NewPixChargeRow,
} from "./pix-charge-repository";

// Repositório da cobrança Pix (E18-F02): A4 concorrência, A2 contagem de avisos do dia (E18 D6).
const id = testIds();
let handle: MigratedTestDb;

const charge = (fields: Partial<NewPixChargeRow> = {}): NewPixChargeRow => ({
  id: id(),
  loanId: "01970000-0000-7000-8000-0000000000a1",
  personId: "01970000-0000-7000-8000-0000000000b1",
  accountId: "01970000-0000-7000-8000-0000000000c1",
  option: "NEXT_INSTALLMENT",
  amountCents: 43500,
  txid: `PL${id().slice(-12)}`,
  chargeDate: "2026-11-28",
  receiverVersion: 1,
  brCode: "000201",
  ...fields,
});

beforeAll(async () => {
  handle = await migratedTestDb();
});
afterAll(async () => handle.close());
beforeEach(async () => {
  await handle.client.query("delete from payments.pix_charges");
  await handle.client.query("delete from payments.payments");
});

describe("pix-charge-repository", () => {
  it("finds no charge of the day when none exists", async () => {
    expect(await findPixChargeByDay(handle.db, charge())).toBeNull();
  });

  it("inserts a charge and finds it by day and by id", async () => {
    const row = charge();
    const stored = await insertPixChargeOnce(handle.db, row);
    expect(stored).toMatchObject({ id: row.id, txid: row.txid, paymentId: null });
    expect(await findPixChargeByDay(handle.db, row)).toMatchObject({ id: row.id });
    expect(await findPixChargeById(handle.db, row.id, false)).toMatchObject({ id: row.id });
    expect(await findPixChargeById(handle.db, id(), false)).toBeNull();
  });

  it("does not find the charge of another day, option, amount, account or receiving key", async () => {
    const row = charge();
    await insertPixChargeOnce(handle.db, row);
    for (const other of [
      { chargeDate: "2026-11-29" },
      { option: "OVERDUE_TOTAL" },
      { amountCents: 1 },
      { accountId: id() },
      { receiverVersion: 2 },
    ]) {
      expect(await findPixChargeByDay(handle.db, { ...row, ...other })).toBeNull();
    }
  });

  it("A4: concurrent inserts of the same charge return a single row", async () => {
    const rows = [charge(), charge(), charge()];
    const stored = await Promise.all(rows.map((row) => insertPixChargeOnce(handle.db, row)));
    expect(new Set(stored.map((s) => s.id)).size).toBe(1);
    const { rows: all } = await handle.client.query("select 1 from payments.pix_charges");
    expect(all).toHaveLength(1);
  });

  it("keeps one charge per version of the receiving key (ADR-0020)", async () => {
    const first = await insertPixChargeOnce(handle.db, charge());
    const second = await insertPixChargeOnce(handle.db, charge({ receiverVersion: 2 }));
    expect(second.id).not.toBe(first.id);
    expect((await insertPixChargeOnce(handle.db, charge({ receiverVersion: 2 }))).id).toBe(second.id);
  });

  it("A4: a repeated insert returns the stored charge, not the new one", async () => {
    const first = await insertPixChargeOnce(handle.db, charge());
    const second = await insertPixChargeOnce(handle.db, charge());
    expect(second.id).toBe(first.id);
  });

  it("still fails on a txid collision of a different charge", async () => {
    const first = charge();
    await insertPixChargeOnce(handle.db, first);
    await expect(insertPixChargeOnce(handle.db, charge({ txid: first.txid, amountCents: 1 }))).rejects.toThrow();
  });

  it("reads by id with FOR UPDATE inside a transaction", async () => {
    const row = charge();
    await insertPixChargeOnce(handle.db, row);
    const found = await handle.db.transaction((tx) => findPixChargeById(tx, row.id, true));
    expect(found).toMatchObject({ id: row.id });
  });

  it("links the charge to a payment once", async () => {
    const row = charge();
    await insertPixChargeOnce(handle.db, row);
    const paymentId = id();
    await insertRow(handle.client, "payments.payments", {
      id: paymentId,
      loan_id: row.loanId,
      person_id: row.personId,
      account_id: row.accountId,
      paid_at: "2026-11-28",
      amount_cents: 43500,
      method: "PIX",
      channel: "PORTAL",
      status: "PENDING_REVIEW",
      created_by: null,
    });
    expect(await linkPixChargeToPayment(handle.db, row.id, paymentId)).toMatchObject({ paymentId });
    expect(await linkPixChargeToPayment(handle.db, row.id, id())).toBeNull();
  });

  it("A4: a linked charge is not reused; the same key gives a new charge", async () => {
    const first = await insertPixChargeOnce(handle.db, charge());
    const paymentId = id();
    await insertRow(handle.client, "payments.payments", {
      id: paymentId,
      loan_id: first.loanId,
      person_id: first.personId,
      account_id: first.accountId,
      paid_at: first.chargeDate,
      amount_cents: first.amountCents,
      method: "PIX",
      channel: "PORTAL",
      status: "PENDING_REVIEW",
      created_by: null,
    });
    await linkPixChargeToPayment(handle.db, first.id, paymentId);
    expect(await findPixChargeByDay(handle.db, charge())).toBeNull();
    const second = await insertPixChargeOnce(handle.db, charge());
    expect(second.id).not.toBe(first.id);
    expect((await insertPixChargeOnce(handle.db, charge())).id).toBe(second.id);
  });

  it("A2: counts the portal notices of the person on the day, only linked charges", async () => {
    const person = "01970000-0000-7000-8000-0000000000b1";
    const link = async (fields: Partial<NewPixChargeRow>, linked: boolean): Promise<void> => {
      const row = await insertPixChargeOnce(handle.db, charge({ loanId: id(), ...fields }));
      if (!linked) return;
      const paymentId = id();
      await insertRow(handle.client, "payments.payments", {
        id: paymentId,
        loan_id: row.loanId,
        person_id: row.personId,
        account_id: row.accountId,
        paid_at: row.chargeDate,
        amount_cents: row.amountCents,
        method: "PIX",
        channel: "PORTAL",
        status: "PENDING_REVIEW",
        created_by: null,
      });
      await linkPixChargeToPayment(handle.db, row.id, paymentId);
    };
    await link({}, true);
    await link({}, true);
    await link({}, false);
    await link({ chargeDate: "2026-11-27" }, true);
    await link({ personId: id() }, true);
    expect(await countPortalNoticesOfDay(handle.db, person, "2026-11-28")).toBe(2);
    expect(await countPortalNoticesOfDay(handle.db, person, "2026-11-27")).toBe(1);
    expect(await countPortalNoticesOfDay(handle.db, id(), "2026-11-28")).toBe(0);
  });
});

// Banco falso que devolve zero linhas: defesas que o banco real não alcança.
describe("pix-charge-repository: banco que devolve zero linhas", () => {
  const empty = Promise.resolve([] as never[]);

  it("fails when neither the insert nor the reread returns the charge", async () => {
    const db = {
      insert: () => ({ values: () => ({ onConflictDoNothing: () => ({ returning: () => empty }) }) }),
      select: () => ({ from: () => ({ where: () => empty }) }),
    } as unknown as PgDatabase<PgQueryResultHKT>;
    await expect(insertPixChargeOnce(db, charge())).rejects.toThrow("pix charge insert returned no row");
  });

  it("counts zero notices when the count returns no row", async () => {
    const db = {
      select: () => ({ from: () => ({ innerJoin: () => ({ where: () => empty }) }) }),
    } as unknown as PgDatabase<PgQueryResultHKT>;
    expect(await countPortalNoticesOfDay(db, id(), "2026-11-28")).toBe(0);
  });
});
