import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { loanPaymentActivity } from "./loan-payment-activity";

// ADR-0021: a edição de contrato ativo pergunta a payments se o contrato já tem pagamento ou cobrança Pix.
const LOAN_ID = "01970000-0000-7000-8000-0000000000a1";
const OTHER_LOAN_ID = "01970000-0000-7000-8000-0000000000a2";
const PERSON_ID = "01970000-0000-7000-8000-0000000000c1";
const ACCOUNT_ID = "01970000-0000-7000-8000-0000000000c2";
const USER_ID = "01970000-0000-7000-8000-0000000000c3";

let handle: MigratedTestDb;
let client: PGlite;
let seq = 0;
const nextId = (): string => `01970000-0000-7000-8000-${String(++seq).padStart(12, "0")}`;

beforeAll(async () => {
  handle = await migratedTestDb();
  client = handle.client;
});
afterAll(async () => handle.close());
beforeEach(async () => {
  await client.query("delete from payments.pix_charges");
  await client.query("delete from payments.payments");
});

async function addPayment(loanId: string, status: string): Promise<void> {
  await client.query(
    `insert into payments.payments (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status,
       created_by, rejection_reason)
     values ($1, $2, $3, $4, '2026-11-16', 1000, 'CASH', 'ADMIN', $5, $6, $7)`,
    [nextId(), loanId, PERSON_ID, ACCOUNT_ID, status, USER_ID, status === "REJECTED" ? "comprovante ilegível" : null],
  );
}

async function addPixCharge(loanId: string): Promise<void> {
  const id = nextId();
  await client.query(
    `insert into payments.pix_charges (id, loan_id, person_id, account_id, option, amount_cents, txid, charge_date, br_code)
     values ($1, $2, $3, $4, 'NEXT_INSTALLMENT', 1000, $5, '2026-11-16', 'br-code')`,
    [id, loanId, PERSON_ID, ACCOUNT_ID, `txid${String(seq)}`],
  );
}

describe("loanPaymentActivity (ADR-0021)", () => {
  it("is zero for a loan with no payment and no Pix charge", async () => {
    await addPayment(OTHER_LOAN_ID, "CONFIRMED");
    await addPixCharge(OTHER_LOAN_ID);
    expect(await loanPaymentActivity(handle.db, LOAN_ID)).toEqual({ paymentCount: 0, pixChargeCount: 0 });
  });

  it("counts payments in every status and the Pix charges of the loan", async () => {
    for (const status of ["PENDING_REVIEW", "CONFIRMED", "REVERSED", "REJECTED"]) await addPayment(LOAN_ID, status);
    await addPixCharge(LOAN_ID);
    expect(await loanPaymentActivity(handle.db, LOAN_ID)).toEqual({ paymentCount: 4, pixChargeCount: 1 });
  });
});
