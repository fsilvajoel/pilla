import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { insertRow, testIds } from "../../db/table-contract";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import {
  countPortalNoticesOfDay,
  findPixChargeByDay,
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
