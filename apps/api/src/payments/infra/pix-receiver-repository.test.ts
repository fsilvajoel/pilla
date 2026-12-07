import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { testIds } from "../../db/table-contract";
import { migratedTestDb, type MigratedTestDb } from "../../db/test-db";
import {
  findPixReceiver,
  insertPixReceiver,
  updatePixReceiver,
  type NewPixReceiverRow,
} from "./pix-receiver-repository";

// Repositório da chave Pix de recebimento (E18-F07): uma linha só, trocada por versão.
const id = testIds();
let handle: MigratedTestDb;

const row = (fields: Partial<NewPixReceiverRow> = {}): NewPixReceiverRow => ({
  id: id(),
  keyType: "RANDOM",
  keyValue: "chave",
  receiverName: "Recebedor",
  city: "Recife",
  updatedBy: id(),
  ...fields,
});

beforeAll(async () => {
  handle = await migratedTestDb();
});
afterAll(async () => handle.close());
beforeEach(async () => {
  await handle.client.query("delete from payments.pix_receiver");
});

describe("pix-receiver-repository", () => {
  it("finds nothing while no key was saved", async () => {
    expect(await findPixReceiver(handle.db)).toBeNull();
  });

  it("inserts the first key at version 1 and refuses a second insert", async () => {
    const first = row();
    expect(await insertPixReceiver(handle.db, first)).toMatchObject({ id: first.id, version: 1 });
    expect(await insertPixReceiver(handle.db, row())).toBeNull();
    expect(await findPixReceiver(handle.db)).toMatchObject({ id: first.id, keyValue: "chave" });
  });

  it("updates only from the expected version and raises it by one", async () => {
    await insertPixReceiver(handle.db, row());
    const changes = row({ keyValue: "outra", city: "Olinda" });
    expect(await updatePixReceiver(handle.db, 2, changes)).toBeNull();
    const updated = await updatePixReceiver(handle.db, 1, changes);
    expect(updated).toMatchObject({ keyValue: "outra", city: "Olinda", version: 2 });
    expect(updated?.id).not.toBe(changes.id);
    expect(await updatePixReceiver(handle.db, 1, changes)).toBeNull();
  });
});
