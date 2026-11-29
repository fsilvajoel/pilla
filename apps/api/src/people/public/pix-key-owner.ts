import { and, eq } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { addresses, persons, pixKeys } from "../infra/schema";

export type PixKeyOwner = {
  readonly key: string;
  readonly type: string;
  readonly ownerName: string;
  readonly ownerCity: string | null;
};

/**
 * Chave Pix com o nome do dono e a cidade do endereço principal dele (E18 D5); sem endereço principal a cidade é
 * `null`. `null` também se a chave não existe. A chave só sai de `people` para montar o copia e cola (E18 D8).
 */
export async function findPixKeyOwner(db: PgDatabase<PgQueryResultHKT>, pixKeyId: string): Promise<PixKeyOwner | null> {
  const rows = await db
    .select({ key: pixKeys.value, type: pixKeys.type, ownerName: persons.fullName, ownerCity: addresses.city })
    .from(pixKeys)
    .innerJoin(persons, eq(persons.id, pixKeys.ownerPersonId))
    .leftJoin(addresses, and(eq(addresses.personId, persons.id), eq(addresses.isPrimary, true)))
    .where(eq(pixKeys.id, pixKeyId));
  return rows[0] ?? null;
}
