import type { PGlite } from "@electric-sql/pglite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { RequestActor } from "../../core/public/actor";
import type { Database } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import { loadLoanForPayment } from "../../lending/public/loan-for-payment";
import { PaymentsService } from "./payments-service";

// ADR-0022: registrar pagamento trava o contrato na transação que grava o pagamento. Assim a edição de contrato
// ativo (que trava o mesmo contrato e então procura pagamentos) ou vê o pagamento e recusa, ou vem antes dele.
vi.mock("../../lending/public/loan-for-payment", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../lending/public/loan-for-payment")>();
  return { ...original, loadLoanForPayment: vi.fn(original.loadLoanForPayment) };
});

const uuid = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
const PERSON = uuid(1);
const ACCOUNT = uuid(2);
const LOAN = uuid(3);
const actor: RequestActor = { type: "ADMIN", adminUserId: uuid(9), ip: null };

let client: PGlite;
let db: Database;

beforeAll(async () => {
  const migrated = await migratedTestDb();
  client = migrated.client;
  db = migrated.db;
  await client.query(
    "insert into people.persons (id, full_name, cpf, phone) values ($1, 'Ana Souza', '52998224725', '+5511987654321')",
    [PERSON],
  );
  await client.query("insert into treasury.accounts (id, name, active) values ($1, 'Conta', true)", [ACCOUNT]);
  await client.query(
    `insert into lending.loans
       (id, loan_number, person_id, type, status, principal_cents, monthly_interest_rate_bps, installment_count,
        frequency_unit, frequency_interval, first_due_date, contracted_at, disbursed_at, account_id,
        late_fee_bps, late_interest_monthly_bps, grace_period_days, rounding_step_cents)
     values ($1, '2026-0001', $2, 'SINGLE_PAYMENT', 'ACTIVE', 100000, 500, 1, 'MONTH', 1, '2026-12-20', '2026-11-15',
        '2026-11-20', $3, 200, 100, 0, 500)`,
    [LOAN, PERSON, ACCOUNT],
  );
  await client.query(
    `insert into lending.installments (id, loan_id, number, due_date, principal_cents, interest_cents, total_cents)
     values ($1, $2, 1, '2026-12-20', 100000, 5000, 105000)`,
    [uuid(4), LOAN],
  );
});
afterAll(async () => {
  await client.close();
});

describe("PaymentsService.create: trava do contrato (ADR-0022)", () => {
  it("reads the loan FOR UPDATE before the payment row is written", async () => {
    const payment = await new PaymentsService(db).create(
      { loanId: LOAN, accountId: ACCOUNT, paidAt: "2026-11-25", amountCents: 50000, method: "CASH" },
      undefined,
      actor,
    );
    expect(payment.status).toBe("PENDING_REVIEW");
    expect(vi.mocked(loadLoanForPayment).mock.calls.some(([, , opts]) => opts?.forUpdate === true)).toBe(true);
  });
});
