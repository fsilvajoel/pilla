import { describe, expect, it } from "vitest";
import { createPersonRequest, personListResponse, personSummarySchema } from "./create-person";
import { updatePersonRequest } from "./update-person";

const OTHER_ID = "01970000-0000-7000-8000-000000000002";
const ANA_PHONE = "+5511987654321";

describe("PersonListResponse (C5)", () => {
  it("C5 (A5): item importado sem CPF tem cpf null e passa no resumo e na lista", () => {
    const imported = { id: OTHER_ID, fullName: "Beto Importado", cpf: null, phone: ANA_PHONE, active: true };

    expect(personSummarySchema.safeParse(imported).success).toBe(true);
    expect(personListResponse.safeParse({ items: [imported], nextCursor: null }).success).toBe(true);
  });
});

describe("updatePersonRequest (C9, C10)", () => {
  it("C9 (A9): null limpa email, birthDate e notes", () => {
    const result = updatePersonRequest.safeParse({ version: 3, notes: null, email: null, birthDate: null });

    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({ version: 3, notes: null, email: null, birthDate: null });
    }
  });

  it("C9 (A9): cpf null, referredById, active e campo extra são recusados mesmo com os nulls válidos", () => {
    expect(updatePersonRequest.safeParse({ version: 3, email: null }).success).toBe(true);
    expect(updatePersonRequest.safeParse({ version: 3, cpf: null }).success).toBe(false);
    expect(updatePersonRequest.safeParse({ version: 3, referredById: OTHER_ID }).success).toBe(false);
    expect(updatePersonRequest.safeParse({ version: 3, active: false }).success).toBe(false);
    expect(updatePersonRequest.safeParse({ version: 3, extra: "x" }).success).toBe(false);
  });
});

describe("contratos de apoio (C2, C3, C7, C11)", () => {
  it("caminho B: CPF é opcional no create (ausente passa); CPF vazio ou nulo não", () => {
    expect(createPersonRequest.safeParse({ fullName: "Ana Costa", phone: ANA_PHONE }).success).toBe(true);
    expect(createPersonRequest.safeParse({ fullName: "Ana Costa", cpf: "", phone: ANA_PHONE }).success).toBe(false);
    expect(createPersonRequest.safeParse({ fullName: "Ana Costa", cpf: null, phone: ANA_PHONE }).success).toBe(false);
  });
});
