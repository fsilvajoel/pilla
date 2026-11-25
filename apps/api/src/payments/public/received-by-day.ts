import type { Database } from "../../db/database";
import { readReceivedByDay, type ReceivedOnDay } from "../infra/received-reader";

export type { ReceivedOnDay };

/**
 * Recebido por dia para o painel (E17-F01): soma dos pagamentos CONFIRMED por data de pagamento, no intervalo fechado
 * [from, to] (AAAA-MM-DD). Pendentes, rejeitados e estornados não contam. Dia sem pagamento não aparece.
 */
export function receivedByDay(db: Database, from: string, to: string): Promise<ReceivedOnDay[]> {
  return readReceivedByDay(db, from, to);
}
