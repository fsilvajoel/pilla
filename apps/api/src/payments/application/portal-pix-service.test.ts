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
} from "../infra/pix-charge-repository";
import {
  hasPendingPortalNotice,
  insertPortalPayment,
  isPendingNoticeConflict,
} from "../infra/portal-notice-repository";
import { findPixReceiver } from "../infra/pix-receiver-repository";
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
const NOW = new Date("2026-11-20T15:00:00Z");

const tx = {};
const db = { transaction: <T>(work: (t: object) => Promise<T>) => work(tx) } as unknown as Database;
const createCharge = vi.fn();
const service = new PortalPixService(db, { createCharge });

type Charge = NonNullable<Awaited<ReturnType<typeof findPixChargeById>>>;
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

  it("returns the stored charge, without audit, when another request wrote it first", async () => {
    vi.mocked(insertPixChargeOnce).mockResolvedValue(chargeRow);
    expect((await create()).id).toBe(CHARGE);
    expect(recordAudit).not.toHaveBeenCalled();
  });
});

describe("notify", () => {
  const notify = () => service.notify(PERSON, CHARGE, null);

  it("turns the pending notice conflict into 409 and lets another insert error through", async () => {
    vi.mocked(insertPortalPayment).mockRejectedValue(new Error("boom"));
    vi.mocked(isPendingNoticeConflict).mockReturnValueOnce(true);
    await expect(notify()).rejects.toMatchObject({ code: "PAYMENT_ALREADY_NOTIFIED" });
    vi.mocked(isPendingNoticeConflict).mockReturnValueOnce(false);
    await expect(notify()).rejects.toThrow("boom");
  });
});

// RFC-006 §3.14 / ADR-0023 item 7: o reforço leva o valor do cliente e vira pagamento de kind PREPAYMENT.
// Sem banco, os fatos do contrato vêm dos mocks; a conta do saldo é a real de @pilla/finance.
