import { isoDate } from "@pilla/finance";
import { describe, expect, it } from "vitest";
import { isPixBlocked } from "./portal-overdue";

describe("isPixBlocked", () => {
  const today = isoDate("2026-12-02");

  it("bloqueia com 5 dias de atraso ou mais, inclusive na virada do mês", () => {
    expect(isPixBlocked([{ nextDueDate: "2026-11-27" }], today)).toBe(true);
    expect(isPixBlocked([{ nextDueDate: "2026-10-01" }], today)).toBe(true);
  });

  it("libera com menos de 5 dias, no dia e em parcela futura", () => {
    for (const nextDueDate of ["2026-11-28", "2026-12-02", "2027-01-10"]) {
      expect(isPixBlocked([{ nextDueDate }], today)).toBe(false);
    }
  });

  it("um contrato em atraso bloqueia todos; quitado e lista vazia não bloqueiam", () => {
    expect(isPixBlocked([{ nextDueDate: "2027-01-10" }, { nextDueDate: "2026-11-27" }], today)).toBe(true);
    expect(isPixBlocked([{ nextDueDate: null }], today)).toBe(false);
    expect(isPixBlocked([], today)).toBe(false);
  });
});
