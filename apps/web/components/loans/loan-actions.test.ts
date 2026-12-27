import { describe, expect, it } from "vitest";
import {
  checkActivateLoan,
  checkAmendLoan,
  checkCancelLoan,
  checkCreateLoan,
  checkRenegotiateLoan,
  checkRenewLoan,
  checkUpdateLoan,
  checkWriteOffLoan,
} from "./loan-actions";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";

describe("loan-actions", () => {
  it("valida ativação e criação", () => {
    expect(checkActivateLoan({ disbursedAt: "2026-11-20", accountId: ID }).ok).toBe(true);
    // DEF-011: renovação/renegociação ativam só com a data; a conta vem da origem
    expect(checkActivateLoan({ disbursedAt: "2026-11-20" }).ok).toBe(true);
    const bad = checkActivateLoan({ disbursedAt: "20/11/2026", accountId: "" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors).sort()).toEqual(["accountId", "disbursedAt"]);
    expect(checkCreateLoan({}).ok).toBe(false);
  });

  it("C4 (A4, E10-F09): valida renovação, renegociação e baixa (motivo obrigatório)", () => {
    expect(checkRenewLoan({ firstDueDate: "2026-12-20" }).ok).toBe(true);
    expect(checkRenewLoan({}).ok).toBe(false);
    expect(checkRenegotiateLoan({ firstDueDate: "2026-12-20", installmentCount: 4 }).ok).toBe(true);
    expect(checkRenegotiateLoan({ firstDueDate: "20/12/2026" }).ok).toBe(false);
    expect(checkWriteOffLoan({ reason: "Cliente sumiu" }).ok).toBe(true);
    const empty = checkWriteOffLoan({ reason: "" });
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(Object.keys(empty.fieldErrors)).toContain("reason");
  });

  it("C5 (A5, E10-F12): accepts a valid create body and ignores an issue that names no field", () => {
    const valid = checkCreateLoan({
      personId: ID,
      type: "INSTALLMENT",
      principalCents: 100000,
      monthlyInterestRateBps: 500,
      installmentCount: 3,
      frequency: { unit: "MONTH", interval: 1 },
      firstDueDate: "2026-12-20",
      lateFeeBps: 200,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 0,
    });
    expect(valid.ok).toBe(true);
    const notAnObject = checkUpdateLoan("texto");
    expect(notAnObject.ok).toBe(false);
    if (!notAnObject.ok) expect(notAnObject.fieldErrors).toEqual({});
  });
});

describe("loan-actions: edição de contrato ativo (ADR-0022)", () => {
  it("valida o corpo da edição", () => {
    expect(checkAmendLoan({ disbursedAt: "2026-11-20", accountId: ID }).ok).toBe(true);
    const bad = checkAmendLoan({ personId: "x" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors)).toEqual(["personId"]);
  });
});

describe("loan-actions: cancelamento de contrato (ADR-0025)", () => {
  it("exige o motivo", () => {
    expect(checkCancelLoan({ reason: "duplicado" }).ok).toBe(true);
    const bad = checkCancelLoan({ reason: " " });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors)).toEqual(["reason"]);
  });
});
