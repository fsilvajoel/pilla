import type { PGlite } from "@electric-sql/pglite";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Database } from "../../db/database";
import { migratedTestDb } from "../../db/test-db";
import {
  findPaymentById,
  insertPaymentWithAudit,
  markPaymentConfirmed,
  markPaymentRejected,
  markPaymentReversed,
  selectPaymentPage,
} from "./payment-repository";

// Banco falso em que o insert devolve zero linhas: exercita a defesa contra retorno vazio, que o banco real
// nunca produz (a chave única devolve a linha guardada).
const empty = Promise.resolve([] as never[]);
const fakeTx = { insert: () => ({ values: () => ({ onConflictDoUpdate: () => ({ returning: () => empty }) }) }) };
const fakeDb = {
  transaction: <T>(work: (tx: typeof fakeTx) => Promise<T>) => work(fakeTx),
} as unknown as PgDatabase<PgQueryResultHKT> as Database;

describe("insertPaymentWithAudit: banco que devolve zero linhas", () => {
  it("fails when the insert returns no row, without writing the audit", async () => {
    let audited = false;
    const row = {
      id: "x",
      loanId: "x",
      personId: "x",
      accountId: "x",
      paidAt: "2026-11-20",
      amountCents: 1,
      method: "PIX",
      channel: "ADMIN",
      status: "PENDING_REVIEW",
      createdBy: "x",
    };
    await expect(
      insertPaymentWithAudit(fakeDb, row, () => {
        audited = true;
        throw new Error("não deve auditar");
      }),
    ).rejects.toThrow("payment insert returned no row");
    expect(audited).toBe(false);
  });
});

describe("marcações de status: banco que devolve zero linhas", () => {
  const updateTx = { update: () => ({ set: () => ({ where: () => ({ returning: () => empty }) }) }) };
  const tx = updateTx as unknown as PgDatabase<PgQueryResultHKT>;
  const at = new Date("2026-11-20T10:00:00Z");

  it("confirm fails when the update returns no row", async () => {
    await expect(
      markPaymentConfirmed(tx, "x", { confirmedAt: at, confirmedBy: "u", isRecovery: false }),
    ).rejects.toThrow("payment confirm returned no row");
  });

  it("reject fails when the update returns no row", async () => {
    await expect(markPaymentRejected(tx, "x", { rejectedAt: at, rejectedBy: "u", reason: "r" })).rejects.toThrow(
      "payment reject returned no row",
    );
  });

  it("reverse fails when the update returns no row", async () => {
    await expect(markPaymentReversed(tx, "x", { reversedAt: at, reversedBy: "u", reason: "r" })).rejects.toThrow(
      "payment reverse returned no row",
    );
  });
});

describe("findPaymentById: pagamento inexistente", () => {
  it("returns null when no row matches", async () => {
    const tx = { select: () => ({ from: () => ({ where: () => empty }) }) } as unknown as PgDatabase<PgQueryResultHKT>;
    expect(await findPaymentById(tx, "x")).toBeNull();
  });
});

describe("selectPaymentPage: filtro por pessoa (RF-220, ADR-0002)", () => {
  let client: PGlite;
  let db: PgliteDatabase;

  beforeAll(async () => {
    ({ client, db } = await migratedTestDb());
  });
  afterAll(async () => {
    await client.close();
  });
  beforeEach(async () => {
    await client.query("delete from payments.payments");
  });

  const id = (n: number): string => `01970000-0000-7000-8000-${String(1000000000000 + n).slice(1)}`;
  const ANA = id(1);
  const BRUNO = id(2);
  const CARLOS = id(3);
  const P_ANA_1 = id(11);
  const P_ANA_2 = id(12);
  const P_BRUNO = id(13);
  const P_CARLOS = id(14);

  const seed = async () => {
    await client.query(
      `insert into payments.payments
         (id, loan_id, person_id, account_id, paid_at, amount_cents, method, channel, status, created_at, created_by, version)
       values
         ($1, $2, $3, $4, '2026-11-01', 1000, 'PIX', 'ADMIN', 'PENDING_REVIEW', '2026-11-01T10:00:00Z', $5, 1),
         ($6, $7, $8, $9, '2026-11-02', 1000, 'PIX', 'ADMIN', 'CONFIRMED', '2026-11-02T10:00:00Z', $10, 1),
         ($11, $12, $13, $14, '2026-11-03', 1000, 'PIX', 'ADMIN', 'PENDING_REVIEW', '2026-11-03T10:00:00Z', $15, 1),
         ($16, $17, $18, $19, '2026-11-04', 1000, 'PIX', 'ADMIN', 'CONFIRMED', '2026-11-04T10:00:00Z', $20, 1)`,
      [
        P_ANA_1,
        id(100),
        ANA,
        id(200),
        id(300),
        P_ANA_2,
        id(101),
        ANA,
        id(201),
        id(301),
        P_BRUNO,
        id(102),
        BRUNO,
        id(202),
        id(302),
        P_CARLOS,
        id(103),
        CARLOS,
        id(203),
        id(303),
      ],
    );
  };

  const pageOf = async (personIds: readonly string[], status: string | null = null): Promise<string[]> => {
    const rows = await selectPaymentPage(db, { status, loanId: null, personIds, limit: 20, afterId: null });
    return rows.map((row) => row.id);
  };

  it("devolve so os pagamentos das pessoas informadas, sem alterar a ordem da lista", async () => {
    await seed();
    expect(await pageOf([ANA])).toEqual([P_ANA_1, P_ANA_2]);
    expect(await pageOf([BRUNO])).toEqual([P_BRUNO]);
    expect(await pageOf([ANA, BRUNO])).toEqual([P_ANA_1, P_BRUNO, P_ANA_2]);
  });

  it("nao devolve nada quando nenhum id de pessoa corresponde", async () => {
    await seed();
    expect(await pageOf(["01970000-0000-7000-8000-000000000999"])).toEqual([]);
  });

  it("com ids vazios nao filtra e devolve toda a lista ordenada", async () => {
    await seed();
    // PENDING_REVIEW do mais antigo para o mais novo, depois CONFIRMED do mais novo para o mais antigo
    expect(await pageOf([])).toEqual([P_ANA_1, P_BRUNO, P_CARLOS, P_ANA_2]);
  });

  it("combina com o filtro de status", async () => {
    await seed();
    expect(await pageOf([ANA], "CONFIRMED")).toEqual([P_ANA_2]);
    expect(await pageOf([BRUNO], "PENDING_REVIEW")).toEqual([P_BRUNO]);
    expect(await pageOf([ANA, CARLOS], "REVERSED")).toEqual([]);
  });

  it("respeita o cursor dentro do filtro por pessoa", async () => {
    await seed();
    const rows = await selectPaymentPage(db, { status: null, loanId: null, personIds: [ANA], limit: 1, afterId: null });
    expect(rows.map((row) => row.id)).toEqual([P_ANA_1, P_ANA_2]);
    const next = await selectPaymentPage(db, {
      status: null,
      loanId: null,
      personIds: [ANA],
      limit: 1,
      afterId: rows[0]?.id ?? "",
    });
    expect(next.map((row) => row.id)).toEqual([P_ANA_2]);
  });
});
