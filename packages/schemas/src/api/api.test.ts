import { describe, expect, it } from "vitest";
import { cpfSchema, loanNumberSchema, phoneSchema } from "../common";
import { amendLoanRequest } from "./lending/amend-loan";
import { createLoanRequest } from "./lending/create-loan";
import { simulateLoanRequest } from "./lending/simulate-loan";
import { updateLoanRequest } from "./lending/update-loan";
import { createPersonRequest } from "./people/create-person";
import { personListQuery } from "./people/person-list-query";
import { updatePersonRequest } from "./people/update-person";
import { accountEntryRequest } from "./treasury/account-entry";

// RFC-004 §3–§6. Ids fictícios em UUID v7; CPFs fictícios com dígitos válidos.
const id = (n: number): string => `01936f8e-7b2c-7cde-8f00-${String(n).padStart(12, "0")}`;
const simulation = {
  type: "INSTALLMENT",
  principalCents: 500000,
  monthlyInterestRateBps: 633,
  installmentCount: 6,
  frequency: { unit: "MONTH", interval: 1 },
  firstDueDate: "2026-12-14",
};
// RN-C12 e CA-05: multa 2%, mora 1% a.m., carência 0 (decisões do Joel de 17/11).
const charges = { lateFeeBps: 200, lateInterestMonthlyBps: 100, gracePeriodDays: 0 };

describe("simulateLoan rules", () => {
  it("SINGLE_PAYMENT has exactly one installment", () => {
    const single = { ...simulation, type: "SINGLE_PAYMENT" };
    expect(simulateLoanRequest.safeParse({ ...single, installmentCount: 1 }).success).toBe(true);
    expect(simulateLoanRequest.safeParse({ ...single, installmentCount: 2 }).success).toBe(false);
  });
});

describe("accountEntryRequest rules (RF-30)", () => {
  const adjustment = { type: "ADJUSTMENT", entryDate: "2027-01-02", justification: "diferença no extrato" };

  it("an adjustment may be negative but never zero", () => {
    expect(accountEntryRequest.safeParse({ ...adjustment, amountCents: -2500 }).success).toBe(true);
    expect(accountEntryRequest.safeParse({ ...adjustment, amountCents: 0 }).success).toBe(false);
  });

  it("an adjustment requires a justification (RFC-005)", () => {
    const bare = { type: "ADJUSTMENT", entryDate: "2027-01-02", amountCents: 100 };
    expect(accountEntryRequest.safeParse(bare).success).toBe(false);
  });

  it("a capital withdrawal is positive; the type gives the sign", () => {
    const out = { type: "CAPITAL_OUT", entryDate: "2027-01-02" };
    expect(accountEntryRequest.safeParse({ ...out, amountCents: 5000 }).success).toBe(true);
    expect(accountEntryRequest.safeParse({ ...out, amountCents: -5000 }).success).toBe(false);
  });
});

describe("cpfSchema (RN-P01)", () => {
  it.each(["52998224725", "12345678909", "11144477735", "00000000191", "98765432100"])("accepts %s", (cpf) => {
    expect(cpfSchema.safeParse(cpf).success).toBe(true);
  });

  it.each(["52998224726", "52998224715", "11111111111", "5299822472", "529982247250", "529.982.247-25"])(
    "rejects %s",
    (cpf) => {
      expect(cpfSchema.safeParse(cpf).success).toBe(false);
    },
  );
});

describe("phoneSchema and loanNumberSchema (RFC-005)", () => {
  it.each(["+5511987654321", "+14155550123"])("accepts the phone %s", (phone) => {
    expect(phoneSchema.safeParse(phone).success).toBe(true);
  });

  it.each(["5511987654321", "+05511987654321", "+55 11 98765-4321", "+5511987654321999"])(
    "rejects the phone %s",
    (phone) => {
      expect(phoneSchema.safeParse(phone).success).toBe(false);
    },
  );

  it.each([
    ["2026-0012", true],
    ["2026-12", false],
    ["26-0012", false],
  ])("loan number %s is valid: %s", (loanNumber, valid) => {
    expect(loanNumberSchema.safeParse(loanNumber).success).toBe(valid);
  });
});

describe("personListQuery rules (RF-04)", () => {
  it.each([
    ["1", 1],
    ["100", 100],
    ["20", 20],
  ])("accepts limit %s", (text, limit) => {
    expect(personListQuery.parse({ limit: text }).limit).toBe(limit);
  });

  it.each(["maria", "JOÃO da silva", "529.982", "52998", "maria 52998", "a1b2"])(
    "keeps the search %j as plain text",
    (search) => {
      expect(personListQuery.parse({ search }).search).toBe(search);
    },
  );

  it("trims the search", () => {
    expect(personListQuery.parse({ search: "  maria  " }).search).toBe("maria");
  });
});

describe("masked CPF and phone in person bodies (RF-01)", () => {
  const base = { fullName: "Maria da Silva", cpf: "529.982.247-25", phone: "+55 (11) 98765-4321" };

  it("createPersonRequest normalizes CPF and phone", () => {
    const parsed = createPersonRequest.parse(base);
    expect(parsed.cpf).toBe("52998224725");
    expect(parsed.phone).toBe("+5511987654321");
  });

  it("updatePersonRequest normalizes CPF and phone", () => {
    const parsed = updatePersonRequest.parse({ ...base, version: 2 });
    expect(parsed.cpf).toBe("52998224725");
    expect(parsed.phone).toBe("+5511987654321");
  });

  it("still checks the digits after removing the mask", () => {
    expect(createPersonRequest.safeParse({ ...base, cpf: "529.982.247-26" }).success).toBe(false);
    expect(createPersonRequest.safeParse({ ...base, phone: "(11) 98765-4321" }).success).toBe(false);
  });

  it.each([null, "texto", [1]])("lets the schema reject a body that is not an object (%j)", (body) => {
    expect(createPersonRequest.safeParse(body).success).toBe(false);
  });

  it("ignores non-string cpf and phone", () => {
    expect(createPersonRequest.safeParse({ ...base, cpf: 52998224725, phone: 5511987654321 }).success).toBe(false);
  });
});

describe("contract by installment amount (taxa OU parcela)", () => {
  const noRate: Record<string, unknown> = { ...simulation };
  delete noRate["monthlyInterestRateBps"];
  const byInstallment = { ...noRate, installmentAmountCents: 100000 };

  it("simulate and create accept exactly one of rate or installment amount", () => {
    expect(simulateLoanRequest.safeParse(simulation).success).toBe(true);
    expect(simulateLoanRequest.safeParse(byInstallment).success).toBe(true);
    expect(simulateLoanRequest.safeParse(noRate).success).toBe(false);
    expect(simulateLoanRequest.safeParse({ ...simulation, installmentAmountCents: 100000 }).success).toBe(false);
    expect(createLoanRequest.safeParse({ personId: id(1), ...byInstallment, ...charges }).success).toBe(true);
    expect(createLoanRequest.safeParse({ personId: id(1), ...noRate, ...charges }).success).toBe(false);
    expect(
      createLoanRequest.safeParse({ personId: id(1), ...simulation, installmentAmountCents: 1, ...charges }).success,
    ).toBe(false);
  });

  it("update and amend accept the installment amount but not together with the rate", () => {
    expect(updateLoanRequest.safeParse({ installmentAmountCents: 100000 }).success).toBe(true);
    expect(updateLoanRequest.safeParse({ installmentAmountCents: 100000, monthlyInterestRateBps: 633 }).success).toBe(
      false,
    );
    expect(amendLoanRequest.safeParse({ installmentAmountCents: 100000 }).success).toBe(true);
    expect(amendLoanRequest.safeParse({ installmentAmountCents: 100000, monthlyInterestRateBps: 633 }).success).toBe(
      false,
    );
  });
});
