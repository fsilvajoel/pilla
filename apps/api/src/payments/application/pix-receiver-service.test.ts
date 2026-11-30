import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordAudit } from "../../core/public/audit";
import type { Database } from "../../db/database";
import { findPixReceiver, insertPixReceiver, updatePixReceiver } from "../infra/pix-receiver-repository";
import { PixReceiverService } from "./pix-receiver-service";

// Corrida que os testes HTTP (PGlite, uma conexão) não alcançam: a gravação perde para outra (E18-F07).
vi.mock("../../core/public/audit");
vi.mock("../infra/pix-receiver-repository");

const tx = {};
const db = { transaction: <T>(work: (t: object) => Promise<T>) => work(tx) } as unknown as Database;
const service = new PixReceiverService(db);
const actor = { type: "ADMIN" as const, adminUserId: "01970000-0000-7000-8000-000000000001", ip: null };
const request = { type: "RANDOM" as const, key: "chave", receiverName: "Recebedor", city: "Recife" };

type Row = NonNullable<Awaited<ReturnType<typeof findPixReceiver>>>;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("PixReceiverService.save", () => {
  it("answers 409, without audit, when another request saved the first key meanwhile", async () => {
    vi.mocked(findPixReceiver).mockResolvedValue(null);
    vi.mocked(insertPixReceiver).mockResolvedValue(null);
    await expect(service.save(request, 0, actor)).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it("answers 409, without audit, when the version changed between the read and the update", async () => {
    vi.mocked(findPixReceiver).mockResolvedValue({ version: 4 } as unknown as Row);
    vi.mocked(updatePixReceiver).mockResolvedValue(null);
    await expect(service.save(request, 4, actor)).rejects.toMatchObject({ code: "VERSION_CONFLICT" });
    expect(recordAudit).not.toHaveBeenCalled();
  });
});
