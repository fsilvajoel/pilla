import { buildBrCode } from "./br-code";
import { txidFromUuid } from "./txid";

export type PixChargeInput = {
  /** uuid da cobrança gravada; dele sai o txid (E18 D4) */
  chargeId: string;
  amountCents: number;
  receiver: { key: string; name: string; city: string | null };
};

export type PixChargeResult = { txid: string; brCode: string };

/** Porta de geração da cobrança (ADR-0018 item 8): a fase 2 troca a origem sem mudar portal nem contrato. */
export interface PixProvider {
  createCharge(input: PixChargeInput): Promise<PixChargeResult>;
}

/** Pix copia e cola estático montado no servidor, sem serviço externo (ADR-0018 item 1). */
export class StaticPixProvider implements PixProvider {
  createCharge(input: PixChargeInput): Promise<PixChargeResult> {
    try {
      const txid = txidFromUuid(input.chargeId);
      const brCode = buildBrCode({
        key: input.receiver.key,
        receiverName: input.receiver.name,
        receiverCity: input.receiver.city,
        amountCents: input.amountCents,
        txid,
      });
      return Promise.resolve({ txid, brCode });
    } catch (error) {
      return Promise.reject(error instanceof Error ? error : new Error("pix charge failed"));
    }
  }
}
