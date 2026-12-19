import { describe, expect, it } from "vitest";
import { parseProblem } from "@/lib/api/problem";
import {
  canActivate,
  canAmend,
  canCancelContract,
  canCancel,
  canEdit,
  canRegisterPayment,
  canRollover,
  checkActivateLoan,
  checkAmendLoan,
  checkCancelLoan,
  checkCreateLoan,
  checkRenegotiateLoan,
  checkRenewLoan,
  checkUpdateLoan,
  checkWriteOffLoan,
  formatDateBr,
  parseLoanFilters,
  showEditButton,
  toAmendActionError,
  toCancelContractError,
  toLoanActionError,
} from "./loan-actions";

const ID = "01890a5d-ac96-774b-bcce-b302099a8057";

describe("showEditButton", () => {
  it("rascunho sempre edita, ativo só quando a API permite e não é reforço programado", () => {
    expect(showEditButton("DRAFT", "INSTALLMENT_SCHEDULED_PREPAYMENT", false)).toBe(true);
    expect(showEditButton("ACTIVE", "INSTALLMENT", true)).toBe(true);
    expect(showEditButton("ACTIVE", "INSTALLMENT", false)).toBe(false);
    expect(showEditButton("ACTIVE", "INSTALLMENT_SCHEDULED_PREPAYMENT", true)).toBe(false);
  });
});

describe("loan-actions", () => {
  it("C4 (A3, A4, E10-F12): Ativar e Cancelar só em DRAFT", () => {
    expect(canActivate("DRAFT")).toBe(true);
    expect(canCancel("DRAFT")).toBe(true);
    for (const s of ["ACTIVE", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"] as const) {
      expect(canActivate(s)).toBe(false);
      expect(canCancel(s)).toBe(false);
    }
    expect(canRegisterPayment("ACTIVE")).toBe(true);
    expect(canRegisterPayment("DRAFT")).toBe(false);
  });

  it("C5 (A5, E10-F12): traduz códigos conhecidos e esconde erro desconhecido", () => {
    const conflict = toLoanActionError(
      parseProblem(409, { title: "Conflito", status: 409, code: "VERSION_CONFLICT", detail: "d" }),
    );
    expect(conflict.code).toBe("VERSION_CONFLICT");
    expect(conflict.message).toContain("Recarregue");
    const generic = toLoanActionError(new Error("stack interno"));
    expect(generic.code).toBeNull();
    expect(generic.message).not.toContain("stack");
  });

  it("valida ativação e criação", () => {
    expect(checkActivateLoan({ disbursedAt: "2026-11-20", accountId: ID }).ok).toBe(true);
    // DEF-011: renovação/renegociação ativam só com a data; a conta vem da origem
    expect(checkActivateLoan({ disbursedAt: "2026-11-20" }).ok).toBe(true);
    const bad = checkActivateLoan({ disbursedAt: "20/11/2026", accountId: "" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors).sort()).toEqual(["accountId", "disbursedAt"]);
    expect(checkCreateLoan({}).ok).toBe(false);
  });

  it("formata data e filtros", () => {
    expect(formatDateBr("2026-11-20")).toBe("20/11/2026");
    expect(parseLoanFilters({ status: "DRAFT", standing: "OVERDUE" })).toEqual({
      status: "DRAFT",
      standing: "OVERDUE",
    });
    expect(parseLoanFilters({ status: "XX", standing: "Y" })).toEqual({});
  });

  it("C1 (A1, E10-F09): renovar, renegociar, baixar e cotar só em ACTIVE", () => {
    expect(canRollover("ACTIVE")).toBe(true);
    for (const s of ["DRAFT", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"] as const) {
      expect(canRollover(s)).toBe(false);
    }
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

  it("C3 (A3, E10-F09): traduz RENEWAL_REQUIRES_INTEREST_PAID para pt-BR", () => {
    const refused = toLoanActionError(
      parseProblem(422, { title: "x", status: 422, code: "RENEWAL_REQUIRES_INTEREST_PAID", detail: "d" }),
    );
    expect(refused.code).toBe("RENEWAL_REQUIRES_INTEREST_PAID");
    expect(refused.message).toBe(
      "Há juros ou encargos vencidos em aberto. Pague-os antes de renovar ou use a renegociação.",
    );
  });

  it("C4 (A3, A4, E10-F12): Editar só em DRAFT (link no detalhe e redirecionamento da rota)", () => {
    expect(canEdit("DRAFT")).toBe(true);
    for (const s of ["ACTIVE", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"] as const) {
      expect(canEdit(s)).toBe(false);
    }
  });

  it("C5 (A5, E10-F12): erros do PATCH viram texto em pt-BR e os campos recusados chegam à tela", () => {
    const notEditable = toLoanActionError(
      parseProblem(422, { title: "x", status: 422, code: "LOAN_NOT_EDITABLE", detail: "d" }),
    );
    expect(notEditable.message).toBe("Só contratos em rascunho podem ser editados, ativados ou cancelados.");
    const notActive = toLoanActionError(
      parseProblem(409, { title: "x", status: 409, code: "LOAN_NOT_ACTIVE", detail: "d" }),
    );
    expect(notActive.message).toBe("Só contratos ativos aceitam esta operação.");
    const invalid = toLoanActionError(
      parseProblem(400, {
        title: "x",
        status: 400,
        code: "VALIDATION_FAILED",
        detail: "d",
        errors: [{ field: "principalCents", message: "Valor inválido" }],
      }),
    );
    expect(invalid.fieldErrors).toEqual({ principalCents: "Valor inválido" });
    const bad = checkUpdateLoan({ principalCents: 0 });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors)).toContain("principalCents");
    expect(checkUpdateLoan({ gracePeriodDays: 3 }).ok).toBe(true);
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
  it("Editar contrato ativo só em ACTIVE", () => {
    expect(canAmend("ACTIVE")).toBe(true);
    for (const s of ["DRAFT", "PAID_OFF", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"] as const) {
      expect(canAmend(s)).toBe(false);
    }
  });

  it("valida o corpo da edição", () => {
    expect(checkAmendLoan({ disbursedAt: "2026-11-20", accountId: ID }).ok).toBe(true);
    const bad = checkAmendLoan({ personId: "x" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors)).toEqual(["personId"]);
  });

  it("mostra o motivo do bloqueio vindo da API e traduz os demais códigos", () => {
    const blocked = toAmendActionError(
      parseProblem(422, { title: "x", status: 422, code: "LOAN_NOT_EDITABLE", detail: "Contrato com pagamento." }),
    );
    expect(blocked.message).toBe("Contrato com pagamento.");
    const conflict = toAmendActionError(
      parseProblem(409, { title: "x", status: 409, code: "VERSION_CONFLICT", detail: "d" }),
    );
    expect(conflict.message).toBe("Este contrato foi alterado por outra pessoa. Recarregue a página e tente de novo.");
  });
});

describe("loan-actions: cancelamento de contrato (ADR-0025)", () => {
  it("Cancelar contrato só em ACTIVE e PAID_OFF", () => {
    expect(canCancelContract("ACTIVE")).toBe(true);
    expect(canCancelContract("PAID_OFF")).toBe(true);
    for (const s of ["DRAFT", "RENEWED", "RENEGOTIATED", "WRITTEN_OFF", "CANCELLED"] as const) {
      expect(canCancelContract(s)).toBe(false);
    }
  });

  it("exige o motivo", () => {
    expect(checkCancelLoan({ reason: "duplicado" }).ok).toBe(true);
    const bad = checkCancelLoan({ reason: " " });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.fieldErrors)).toEqual(["reason"]);
  });

  it("mostra o motivo do bloqueio vindo da API e traduz os demais códigos", () => {
    const blocked = toCancelContractError(
      parseProblem(422, { title: "x", status: 422, code: "LOAN_NOT_CANCELLABLE", detail: "Já foi cancelado." }),
    );
    expect(blocked.message).toBe("Já foi cancelado.");
    const conflict = toCancelContractError(
      parseProblem(409, { title: "x", status: 409, code: "VERSION_CONFLICT", detail: "d" }),
    );
    expect(conflict.message).toBe("Este contrato foi alterado por outra pessoa. Recarregue a página e tente de novo.");
  });
});
