import { describe, expect, it } from "vitest";
import { cancelBlockOf } from "./loan-cancellation";

const base = { status: "ACTIVE", originLoanId: null, successorCount: 0 } as const;

describe("cancelBlockOf (ADR-0025)", () => {
  it("allows ACTIVE and PAID_OFF contracts without origin or successor", () => {
    expect(cancelBlockOf(base)).toBeNull();
    expect(cancelBlockOf({ ...base, status: "PAID_OFF" })).toBeNull();
  });

  it("reports an already cancelled contract first, so a second cancel is refused", () => {
    expect(cancelBlockOf({ ...base, status: "CANCELLED", originLoanId: "x", successorCount: 1 })).toBe(
      "ALREADY_CANCELLED",
    );
  });

  it.each(["DRAFT", "WRITTEN_OFF", "RENEWED", "RENEGOTIATED"])("refuses status %s", (status) => {
    expect(cancelBlockOf({ ...base, status })).toBe("NOT_CANCELLABLE");
  });

  it("refuses a contract that came from a renewal or renegotiation", () => {
    expect(cancelBlockOf({ ...base, originLoanId: "origin" })).toBe("FROM_ROLLOVER");
  });

  it("refuses a contract that gave origin to another one", () => {
    expect(cancelBlockOf({ ...base, successorCount: 1 })).toBe("HAS_SUCCESSOR");
  });
});
