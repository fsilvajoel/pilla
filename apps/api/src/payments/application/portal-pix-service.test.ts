import { bps, cents, isoDate } from "@pilla/finance";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "../../db/database";
import { recordAudit } from "../../core/public/audit";
import { loadLoanForPayment } from "../../lending/public/loan-for-payment";
import { openInstallmentsWithHistory } from "../../lending/public/open-installments";
import { isActiveAccount } from "../../treasury/public/account-lookup";
import { pixOptionsOf } from "../domain/pix-options";
import {
  countPortalNoticesOfDay,
  findPixChargeByDay,
  findPixChargeById,
  insertPixChargeOnce,
  linkPixChargeToPayment,
} from "../infra/pix-charge-repository";
import {
  hasPendingPortalNotice,
  insertPortalPayment,
  isPendingNoticeConflict,
} from "../infra/portal-notice-repository";
import { findPaymentById } from "../infra/payment-repository";
import { findPixReceiver } from "../infra/pix-receiver-repository";
import { confirmedPrepaymentsByLoan } from "../public/confirmed-allocations";
import { PortalPixService } from "./portal-pix-service";

// Corridas e defesas que os testes HTTP (PGlite, uma conexão) não alcançam: portas e repositórios falsos (E18-F03).
vi.mock("../../core/public/audit");
vi.mock("../../lending/public/loan-for-payment");
vi.mock("../../lending/public/open-installments");
vi.mock("../../treasury/public/account-lookup");
vi.mock("../domain/pix-options");
vi.mock("../infra/pix-charge-repository");
vi.mock("../infra/portal-notice-repository");
vi.mock("../infra/payment-repository");
vi.mock("../infra/pix-receiver-repository");
vi.mock("../public/confirmed-allocations");

const uuid = (n: number): string => `01970000-0000-7000-8000-${String(n).padStart(12, "0")}`;
const PERSON = uuid(1);
const LOAN = uuid(2);
const CHARGE = uuid(3);
const ACCOUNT = uuid(4);
const PAYMENT = uuid(5);
const NOW = new Date("2026-11-20T15:00:00Z");

const tx = {};
const db = { transaction: <T>(work: (t: object) => Promise<T>) => work(tx) } as unknown as Database;
const createCharge = vi.fn();
const service = new PortalPixService(db, { createCharge });

type Charge = NonNullable<Awaited<ReturnType<typeof findPixChargeById>>>;
type Payment = NonNullable<Awaited<ReturnType<typeof findPaymentById>>>;
type Loan = NonNullable<Awaited<ReturnType<typeof loadLoanForPayment>>>;
type Receiver = NonNullable<Awaited<ReturnType<typeof findPixReceiver>>>;

const chargeRow = {
  id: CHARGE,
  loanId: LOAN,
  personId: PERSON,
  accountId: ACCOUNT,
  option: "NEXT_INSTALLMENT",
  amountCents: 5000,
  txid: "PL000000000001",
  chargeDate: "2026-11-20",
  brCode: "000201",
  paymentId: null,
} as unknown as Charge;

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
  vi.mocked(loadLoanForPayment).mockResolvedValue({
    id: LOAN,
    personId: PERSON,
    status: "ACTIVE",
    accountId: ACCOUNT,
    // Contrato de parcelas fechadas: sem as condições do "Juros mensais com reforço" (RFC-006).
    openEnded: null,
    installments: [],
  } as unknown as Loan);
  vi.mocked(isActiveAccount).mockResolvedValue(true);
  vi.mocked(findPixReceiver).mockResolvedValue({
    keyValue: "k",
    receiverName: "Maria",
    city: "Recife",
    version: 3,
  } as unknown as Receiver);
  vi.mocked(pixOptionsOf).mockReturnValue([{ option: "NEXT_INSTALLMENT", amountCents: 5000 }] as unknown as ReturnType<
    typeof pixOptionsOf
  >);
  vi.mocked(hasPendingPortalNotice).mockResolvedValue(false);
  vi.mocked(openInstallmentsWithHistory).mockReturnValue([]);
  vi.mocked(findPixChargeByDay).mockResolvedValue(null);
  vi.mocked(findPixChargeById).mockResolvedValue(chargeRow);
  vi.mocked(countPortalNoticesOfDay).mockResolvedValue(0);
  createCharge.mockResolvedValue({ txid: "PL1", brCode: "000201" });
  return () => vi.useRealTimers();
});

describe("createCharge", () => {
  const create = () => service.createCharge(PERSON, LOAN, "NEXT_INSTALLMENT", undefined, null);

  it("charges to the system receiving key and records its version", async () => {
    vi.mocked(insertPixChargeOnce).mockResolvedValue(chargeRow);
    await create();
    expect(createCharge).toHaveBeenCalledWith(
      expect.objectContaining({ receiver: { key: "k", name: "Maria", city: "Recife" } }),
    );
    expect(insertPixChargeOnce).toHaveBeenCalledWith(tx, expect.objectContaining({ receiverVersion: 3 }));
  });

  it("returns the stored charge, without audit, when another request wrote it first", async () => {
    vi.mocked(insertPixChargeOnce).mockResolvedValue(chargeRow);
    expect((await create()).id).toBe(CHARGE);
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("lets an unexpected provider error through", async () => {
    createCharge.mockRejectedValue(new Error("boom"));
    await expect(create()).rejects.toThrow("boom");
  });
});

describe("notify", () => {
  const notify = () => service.notify(PERSON, CHARGE, null);

  it("answers 404 when the charge vanishes before the lock", async () => {
    vi.mocked(findPixChargeById).mockResolvedValueOnce(chargeRow).mockResolvedValueOnce(null);
    await expect(notify()).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("answers 409 when the linked payment cannot be found", async () => {
    vi.mocked(findPixChargeById).mockResolvedValue({ ...chargeRow, paymentId: PAYMENT });
    vi.mocked(findPaymentById).mockResolvedValue(null);
    await expect(notify()).rejects.toMatchObject({ code: "PAYMENT_ALREADY_NOTIFIED" });
  });

  it("turns the pending notice conflict into 409 and lets another insert error through", async () => {
    vi.mocked(insertPortalPayment).mockRejectedValue(new Error("boom"));
    vi.mocked(isPendingNoticeConflict).mockReturnValueOnce(true);
    await expect(notify()).rejects.toMatchObject({ code: "PAYMENT_ALREADY_NOTIFIED" });
    vi.mocked(isPendingNoticeConflict).mockReturnValueOnce(false);
    await expect(notify()).rejects.toThrow("boom");
  });

  it("fails, without audit, when the charge was linked by another transaction", async () => {
    vi.mocked(insertPortalPayment).mockResolvedValue({ id: PAYMENT } as unknown as Payment);
    vi.mocked(linkPixChargeToPayment).mockResolvedValue(null);
    await expect(notify()).rejects.toThrow("pix charge was linked by another transaction");
    expect(recordAudit).not.toHaveBeenCalled();
  });
});

// RFC-006 §3.14 / ADR-0023 item 7: o reforço leva o valor do cliente e vira pagamento de kind PREPAYMENT.
// Sem banco, os fatos do contrato vêm dos mocks; a conta do saldo é a real de @pilla/finance.
describe("prepayment", () => {
  const openEndedLoan = (): Loan =>
    ({
      id: LOAN,
      personId: PERSON,
      status: "ACTIVE",
      accountId: ACCOUNT,
      // R$ 5.000,00 a 10% a.m., parcela fixa R$ 600,00: não parcelado R$ 4.900,00 hoje (parcela 1 pendente).
      openEnded: {
        principal: cents(500000n),
        monthlyInterestRate: bps(1000n),
        fixedInstallment: cents(60000n),
        interestBase: "CURRENT_BALANCE",
        frequency: { unit: "MONTH", interval: 1 },
        firstDueDate: isoDate("2026-12-14"),
        disbursementDate: isoDate("2026-11-14"),
        roundingStep: cents(500n),
      },
      installments: [],
      lateTerms: {
        finePercent: bps(200n),
        lateInterestMonthlyRate: bps(100n),
        graceDays: 0,
        roundingStep: cents(500n),
      },
    }) as unknown as Loan;

  const withOpenEnded = (): void => {
    vi.mocked(loadLoanForPayment).mockResolvedValue(openEndedLoan());
    vi.mocked(confirmedPrepaymentsByLoan).mockResolvedValue([]);
    vi.mocked(pixOptionsOf).mockReturnValue([
      { option: "NEXT_INSTALLMENT", amountCents: 5000, installmentNumbers: [1] },
    ] as unknown as ReturnType<typeof pixOptionsOf>);
  };

  const prepaymentCharge = (amountCents: number | undefined) =>
    service.createCharge(PERSON, LOAN, "PREPAYMENT", amountCents, null);

  it("lists the prepayment range from one cent to today's payoff", async () => {
    withOpenEnded();
    const res = await service.options(PERSON, LOAN);
    expect(res.prepayment).toEqual({ minCents: 1, maxCents: 490000 });
  });

  it("lists no prepayment range outside the monthly-interest type", async () => {
    vi.mocked(pixOptionsOf).mockReturnValue([
      { option: "NEXT_INSTALLMENT", amountCents: 5000, installmentNumbers: [1] },
    ] as unknown as ReturnType<typeof pixOptionsOf>);
    expect((await service.options(PERSON, LOAN)).prepayment).toBeNull();
  });

  it("charges the amount the person asked for", async () => {
    withOpenEnded();
    vi.mocked(insertPixChargeOnce).mockResolvedValue({ ...chargeRow, option: "PREPAYMENT", amountCents: 100000 });
    const res = await prepaymentCharge(100000);
    expect(res.amountCents).toBe(100000);
    expect(createCharge).toHaveBeenCalledWith(expect.objectContaining({ amountCents: 100000 }));
    expect(insertPixChargeOnce).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ option: "PREPAYMENT", amountCents: 100000 }),
    );
  });

  it.each([0, 490001])("answers 422 for an amount of %i cents, without calling the provider", async (amountCents) => {
    withOpenEnded();
    await expect(prepaymentCharge(amountCents)).rejects.toMatchObject({
      code: "PREPAYMENT_AMOUNT_OUT_OF_RANGE",
    });
    expect(createCharge).not.toHaveBeenCalled();
    expect(insertPixChargeOnce).not.toHaveBeenCalled();
  });

  it("answers 422 PIX_CHARGE_UNAVAILABLE for a prepayment without an amount", async () => {
    withOpenEnded();
    await expect(prepaymentCharge(undefined)).rejects.toMatchObject({ code: "PIX_CHARGE_UNAVAILABLE" });
  });

  it("notifies the payment as PREPAYMENT", async () => {
    vi.mocked(findPixChargeById).mockResolvedValue({ ...chargeRow, option: "PREPAYMENT", amountCents: 100000 });
    vi.mocked(insertPortalPayment).mockResolvedValue({ id: PAYMENT } as unknown as Payment);
    vi.mocked(linkPixChargeToPayment).mockResolvedValue({ id: CHARGE } as unknown as Charge);
    const res = await service.notify(PERSON, CHARGE, null);
    expect(res).toEqual({ paymentId: PAYMENT, status: "PENDING_REVIEW" });
    expect(insertPortalPayment).toHaveBeenCalledWith(tx, expect.objectContaining({ kind: "PREPAYMENT" }));
  });
});
