import type { Database } from "../../db/database";
import { readDiscountsGranted } from "../infra/discount-reader";

/**
 * Descontos concedidos no período para o painel (RF-24, RN-D09): soma dos descontos dos pagamentos CONFIRMED por data
 * de pagamento, no intervalo fechado [from, to] (AAAA-MM-DD). Pendentes, rejeitados e estornados não contam.
 */
export function discountsGranted(db: Database, from: string, to: string): Promise<number> {
  return readDiscountsGranted(db, from, to);
}
