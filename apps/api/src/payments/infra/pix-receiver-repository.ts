import { eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { pixReceiver, type PixReceiverRow } from "./schema";

type Db = PgDatabase<PgQueryResultHKT>;

export type NewPixReceiverRow = Pick<
  PixReceiverRow,
  "id" | "keyType" | "keyValue" | "receiverName" | "city" | "updatedBy"
>;
export type PixReceiverChanges = Pick<PixReceiverRow, "keyType" | "keyValue" | "receiverName" | "city" | "updatedBy">;

/** A chave Pix de recebimento do sistema (ADR-0020); null enquanto ninguém a cadastrou. */
export async function findPixReceiver(db: Db): Promise<PixReceiverRow | null> {
  const rows = await db.select().from(pixReceiver).limit(1);
  return rows[0] ?? null;
}

/** Primeiro cadastro, na versão 1; null quando outra gravação já ocupou a linha única. */
export async function insertPixReceiver(db: Db, row: NewPixReceiverRow): Promise<PixReceiverRow | null> {
  const rows = await db.insert(pixReceiver).values(row).onConflictDoNothing().returning();
  return rows[0] ?? null;
}

/** Troca a chave só a partir da versão esperada; null quando a versão já mudou. */
export async function updatePixReceiver(
  db: Db,
  expectedVersion: number,
  changes: PixReceiverChanges,
): Promise<PixReceiverRow | null> {
  const { keyType, keyValue, receiverName, city, updatedBy } = changes;
  const rows = await db
    .update(pixReceiver)
    .set({ keyType, keyValue, receiverName, city, updatedBy, updatedAt: new Date(), version: expectedVersion + 1 })
    .where(eq(pixReceiver.version, expectedVersion))
    .returning();
  return rows[0] ?? null;
}
