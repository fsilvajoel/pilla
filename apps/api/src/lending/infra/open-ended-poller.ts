import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from "@nestjs/common";
import { and, asc, eq } from "drizzle-orm";
import { isoDate } from "@pilla/finance";
import { DATABASE, type Database } from "../../db/database";
import { todayInBrasilia } from "../public/brasilia-today";
import { ensureOpenEndedInstallments } from "../public/ensure-open-ended";
import { loans } from "./schema";

export const OPEN_ENDED_POLL_INTERVAL_MS = 10 * 60 * 1000;

/**
 * Grava as parcelas de "Juros mensais com reforço" que já entraram (RFC-006 §3.4): ao subir e a cada 10 minutos, para
 * todo contrato ACTIVE INTEREST_ONLY. Cada contrato roda na própria transação; erro em um não para os outros.
 */
@Injectable()
export class OpenEndedInstallmentsPoller implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: ReturnType<typeof setInterval> | undefined;
  private running = false;

  constructor(@Inject(DATABASE) private readonly db: Database) {}

  onApplicationBootstrap(): void {
    void this.tick();
    this.timer = setInterval(() => void this.tick(), OPEN_ENDED_POLL_INTERVAL_MS);
  }

  onModuleDestroy(): void {
    clearInterval(this.timer);
  }

  /** Uma rodada; devolve quantas parcelas gravou. */
  async run(now: Date = new Date()): Promise<number> {
    const today = isoDate(todayInBrasilia(now));
    const rows = await this.db
      .select({ id: loans.id })
      .from(loans)
      .where(and(eq(loans.status, "ACTIVE"), eq(loans.type, "INTEREST_ONLY")))
      .orderBy(asc(loans.loanNumber));
    let written = 0;
    for (const { id } of rows) {
      try {
        written += await this.db.transaction((tx) => ensureOpenEndedInstallments(tx, id, today));
      } catch (error) {
        Logger.error(
          `open-ended installments failed for ${id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
    return written;
  }

  private async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.run();
    } catch (error) {
      Logger.error(`open-ended run failed: ${error instanceof Error ? error.message : String(error)}`);
    } finally {
      this.running = false;
    }
  }
}
