import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testIds } from "../../db/table-contract";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import { insertPortalPayment, isPendingNoticeConflict, type NewPortalPayment } from "./portal-notice-repository";

// Aviso do portal (E18 D6): um pendente por contrato, garantido pelo índice único parcial.
const id = testIds();
let handle: MigratedTestDb;
const loanId = id();

const notice = (): NewPortalPayment => ({
  id: id(),
  loanId,
  personId: id(),
  accountId: id(),
  paidAt: "2026-11-28",
  amountCents: 100,
  method: "PIX",
  channel: "PORTAL",
  status: "PENDING_REVIEW",
  createdBy: null,
});

beforeAll(async () => {
  handle = await migratedTestDb();
});
afterAll(async () => handle.close());

describe("portal-notice-repository", () => {
  it("recognizes the conflict of a second pending notice of the same loan", async () => {
    await insertPortalPayment(handle.db, notice());
    const error: unknown = await insertPortalPayment(handle.db, notice()).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(isPendingNoticeConflict(error)).toBe(true);
  });

  it("does not take another unique violation for a pending notice conflict", async () => {
    const row = { ...notice(), loanId: id() };
    await insertPortalPayment(handle.db, row);
    const error: unknown = await insertPortalPayment(handle.db, { ...row, loanId: id() }).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(Error);
    expect(isPendingNoticeConflict(error)).toBe(false);
  });

  it.each([
    ["a string", "boom"],
    ["null", null],
    ["an error without cause", new Error("boom")],
    ["a non-object cause", { cause: "boom" }],
    ["a null cause", { cause: null }],
    ["a cause without code", { cause: {} }],
    ["a cause without constraint", { cause: { code: "23505" } }],
    ["another code", { cause: { code: "23503", constraint: "payments_portal_pending_review_loan_key" } }],
  ])("is not a conflict: %s", (_label, error) => {
    expect(isPendingNoticeConflict(error)).toBe(false);
  });

  it("fails when the insert returns no row", async () => {
    const db = {
      insert: () => ({ values: () => ({ returning: () => Promise.resolve([]) }) }),
    } as unknown as PgDatabase<PgQueryResultHKT>;
    await expect(insertPortalPayment(db, notice())).rejects.toThrow("portal payment insert returned no row");
  });
});
