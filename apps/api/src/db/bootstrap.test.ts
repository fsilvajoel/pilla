import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  INITIAL_DEFAULT_TERMS_ID,
  findCurrentDefaultTerms,
  insertDefaultTerms,
  seedInitialDefaultTerms,
} from "../lending/infra/default-terms-repository";
import { defaultTerms } from "../lending/infra/schema";
import {
  BASE_ACCOUNT_ID,
  BASE_ACCOUNT_NAME,
  listAccounts,
  seedBaseAccount,
} from "../treasury/infra/account-repository";
import { accounts } from "../treasury/infra/schema";
import { migratedTestDb, type MigratedTestDb } from "./test-db";

// Dados iniciais do sistema (ADR-0021): banco novo nasce com parâmetros padrão e conta base, sem duplicar.
describe("initial data bootstrap (ADR-0021)", () => {
  let t: MigratedTestDb;
  beforeEach(async () => {
    t = await migratedTestDb();
  });
  afterEach(async () => t.close());

  it("fills an empty database with the initial default terms (RF-40)", async () => {
    expect(await findCurrentDefaultTerms(t.db)).toBeNull();
    expect(await seedInitialDefaultTerms(t.db)).toBe(true);
    expect(await findCurrentDefaultTerms(t.db)).toMatchObject({
      id: INITIAL_DEFAULT_TERMS_ID,
      lateFeeBps: 200,
      lateInterestMonthlyBps: 100,
      gracePeriodDays: 0,
      suggestedMonthlyRateBps: 1000,
      roundingStepCents: 500,
      effectiveFrom: new Date("2026-01-01T00:00:00Z"),
      createdBy: "00000000-0000-7000-8000-000000000000",
    });
  });

  it("creates the base account", async () => {
    await seedBaseAccount(t.db);
    expect(await listAccounts(t.db)).toEqual([
      { id: BASE_ACCOUNT_ID, name: BASE_ACCOUNT_NAME, active: true, balanceCents: 0 },
    ]);
  });

  it("does not duplicate anything when run twice", async () => {
    await seedInitialDefaultTerms(t.db);
    await seedBaseAccount(t.db);
    expect(await seedInitialDefaultTerms(t.db)).toBe(false);
    await seedBaseAccount(t.db);
    expect(await t.db.select().from(defaultTerms)).toHaveLength(1);
    expect(await t.db.select().from(accounts)).toHaveLength(1);
  });

  it("leaves an already edited default_terms untouched", async () => {
    await insertDefaultTerms(t.db, {
      id: "00000000-0000-7000-8003-0000000000aa",
      lateFeeBps: 300,
      lateInterestMonthlyBps: 150,
      gracePeriodDays: 5,
      suggestedMonthlyRateBps: 1200,
      roundingStepCents: 100,
      effectiveFrom: new Date("2026-06-01T00:00:00Z"),
      createdBy: "00000000-0000-7000-8000-0000000000bb",
    });
    expect(await seedInitialDefaultTerms(t.db)).toBe(false);
    const rows = await t.db.select().from(defaultTerms);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.lateFeeBps).toBe(300);
  });

  it("returns false and does not duplicate when the fixed id already exists", async () => {
    // Linha com o id fixo mas fora da vigência não importa: a tabela não está vazia.
    await seedInitialDefaultTerms(t.db);
    expect(await t.db.select().from(defaultTerms).where(eq(defaultTerms.id, INITIAL_DEFAULT_TERMS_ID))).toHaveLength(1);
    expect(await seedInitialDefaultTerms(t.db)).toBe(false);
  });

  it("does not rename or reactivate an existing base account", async () => {
    await seedBaseAccount(t.db);
    await t.db.update(accounts).set({ name: "Caixa", active: false }).where(eq(accounts.id, BASE_ACCOUNT_ID));
    await seedBaseAccount(t.db);
    const rows = await t.db.select().from(accounts);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ name: "Caixa", active: false });
  });
});
