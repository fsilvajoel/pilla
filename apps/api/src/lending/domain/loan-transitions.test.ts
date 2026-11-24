import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { LoanStatus } from "./loan-status";
import { canActivate, canCancel, canEdit, canRenew, canRenegotiate, canWriteOff } from "./loan-transitions";

type Transition = (status: LoanStatus) => boolean;

const ALL_STATUSES: readonly LoanStatus[] = [
  "DRAFT",
  "ACTIVE",
  "RENEWED",
  "RENEGOTIATED",
  "PAID_OFF",
  "WRITTEN_OFF",
  "CANCELLED",
];

function suite(name: string, fn: Transition, allowedFrom: LoanStatus): void {
  describe(name, () => {
    it.each(ALL_STATUSES)("C1 (A1, A2): retorna o esperado para %s", (status) => {
      expect(fn(status)).toBe(status === allowedFrom);
    });

    it(`A1: aceita ${allowedFrom}`, () => {
      expect(fn(allowedFrom)).toBe(true);
    });

    it.each(ALL_STATUSES.filter((s) => s !== allowedFrom))("A2: recusa %s", (status) => {
      expect(fn(status)).toBe(false);
    });
  });
}

suite("canEdit", canEdit, "DRAFT");
suite("canCancel", canCancel, "DRAFT");
suite("canActivate", canActivate, "DRAFT");
suite("canRenew", canRenew, "ACTIVE");
suite("canRenegotiate", canRenegotiate, "ACTIVE");
suite("canWriteOff", canWriteOff, "ACTIVE");

describe("loan-transitions: pureza do domínio", () => {
  const source = readFileSync(new URL("./loan-transitions.ts", import.meta.url), "utf8");
  const imports = [...source.matchAll(/^import .* from "(.+)";$/gm)].map((match) => match[1]);

  it("A3: não importa infra, Nest nem Zod", () => {
    for (const from of imports) {
      expect(from).not.toMatch(/infra|@nestjs|zod/);
    }
  });

  it("A4: usa o LoanStatus de loan-status.ts", () => {
    expect(imports).toEqual(["./loan-status"]);
  });
});
