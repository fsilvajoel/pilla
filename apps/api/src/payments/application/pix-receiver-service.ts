import { Inject, Injectable } from "@nestjs/common";
import { pixKeyTypeSchema, type PixReceiverRequest, type PixReceiverResponse } from "@pilla/schemas";
import { ProblemException } from "../../core/http/problem-exception";
import type { RequestActor } from "../../core/public/actor";
import { recordAudit } from "../../core/public/audit";
import { newId } from "../../core/public/ids";
import { DATABASE, type Database } from "../../db/database";
import { findPixReceiver, insertPixReceiver, updatePixReceiver } from "../infra/pix-receiver-repository";
import type { PixReceiverRow } from "../infra/schema";

const conflict = (): ProblemException => new ProblemException("VERSION_CONFLICT", "Versão desatualizada.");

function responseOf(row: PixReceiverRow | null): PixReceiverResponse {
  if (row === null) return { receiver: null, version: 0 };
  const { keyType, keyValue, receiverName, city, version } = row;
  return { receiver: { type: pixKeyTypeSchema.parse(keyType), key: keyValue, receiverName, city }, version };
}

// A auditoria diz o que mudou sem guardar o valor da chave (RNF de privacidade, ADR-0020).
const auditView = (row: PixReceiverRow) => ({
  type: row.keyType,
  receiverName: row.receiverName,
  city: row.city,
  version: row.version,
});

/** Chave Pix de recebimento única do sistema, configurada pelo gerenciador (RF-67, ADR-0020). */
@Injectable()
export class PixReceiverService {
  constructor(@Inject(DATABASE) private readonly db: Database) {}

  async get(): Promise<PixReceiverResponse> {
    return responseOf(await findPixReceiver(this.db));
  }

  /** Cadastra ou troca a chave; `expectedVersion` é a versão lida (0 antes do primeiro cadastro). */
  async save(
    request: PixReceiverRequest,
    expectedVersion: number | null,
    actor: RequestActor,
  ): Promise<PixReceiverResponse> {
    return this.db.transaction(async (tx) => {
      const current = await findPixReceiver(tx);
      if (expectedVersion !== (current?.version ?? 0)) throw conflict();
      const changes = {
        keyType: request.type,
        keyValue: request.key,
        receiverName: request.receiverName,
        city: request.city,
        updatedBy: actor.adminUserId,
      };
      const saved =
        current === null
          ? await insertPixReceiver(tx, { id: newId(), ...changes })
          : await updatePixReceiver(tx, current.version, changes);
      if (saved === null) throw conflict();
      const keyChanged = current?.keyValue !== saved.keyValue;
      await recordAudit(tx, {
        id: newId(),
        actorType: actor.type,
        actorId: actor.adminUserId,
        action: current === null ? "pix_receiver.created" : "pix_receiver.updated",
        entityType: "pix_receiver",
        entityId: saved.id,
        before: current === null ? null : auditView(current),
        after: { ...auditView(saved), keyChanged },
        at: new Date(),
        ip: actor.ip,
      });
      return responseOf(saved);
    });
  }
}
