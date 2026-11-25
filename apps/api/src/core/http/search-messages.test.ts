import { describe, expect, it } from "vitest";
import { loanDetail, personDetail } from "./search-messages";

describe("search messages", () => {
  it("shows only the last 3 CPF digits and a dash when there is no CPF", () => {
    expect(personDetail("725")).toBe("CPF final 725");
    expect(personDetail(null)).toBe("—");
  });

  it("joins the person name and the status label, with fallbacks", () => {
    expect(loanDetail("Ana Souza", "PAID_OFF")).toBe("Ana Souza · Quitado");
    expect(loanDetail(undefined, "ACTIVE")).toBe("— · Ativo");
    expect(loanDetail("Ana Souza", "UNKNOWN")).toBe("Ana Souza · UNKNOWN");
  });
});
