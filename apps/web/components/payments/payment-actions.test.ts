import type { ErrorCode } from "@pilla/schemas";
import { describe, expect, it } from "vitest";
import { ApiProblem } from "@/lib/api/problem";
import { toPaymentActionError } from "./payment-actions";

const problem = (status: number, code: string, extra: object = {}): ApiProblem =>
  new ApiProblem(status, { title: "t", status, detail: "texto da API", code: code as ErrorCode, ...extra });

describe("toPaymentActionError", () => {
  it("repassa o contrato sucessor", () => {
    const sucessor = "01890a5d-ac96-774b-bcce-b302099a8057";
    const result = toPaymentActionError(problem(422, "LOAN_CLOSED_FOR_PAYMENTS", { successorLoanId: sucessor }));
    expect(result.successorLoanId).toBe(sucessor);
  });

  it("não vaza erro desconhecido", () => {
    const result = toPaymentActionError(new Error("stack interno"));
    expect(result.code).toBeNull();
    expect(result.message).not.toContain("stack");
  });
});
