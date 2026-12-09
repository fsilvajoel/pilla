import { Inject, Injectable } from "@nestjs/common";
import { addDays, isoDate, openAmount } from "@pilla/finance";
import {
  dashboardForecastResponse,
  dashboardPortfolioResponse,
  dashboardTodayResponse,
  ENDING_SOON_DAYS,
  type DashboardForecastResponse,
  type DashboardPortfolioResponse,
  type DashboardTodayResponse,
} from "@pilla/schemas";
import { DATABASE, type Database } from "../../db/database";
import {
  confirmedAllocationsByLoan,
  confirmedAllocationsByLoans,
  confirmedPrepaymentsByLoans,
} from "../../payments/public/confirmed-allocations";
import { listPendingReviewPayments } from "../../payments/public/pending-payments";
import { receivedByDay } from "../../payments/public/received-by-day";
import { findPersonNames } from "../../people/public/person-lookup";
import { buildForecast, type ExpectedInstallment } from "../domain/forecast";
import { portfolioIndicators, type PortfolioLoan, type StandingBucket } from "../domain/portfolio-indicators";
import {
  selectActiveLoans,
  selectInstallmentsByLoan,
  selectLoansByIds,
  selectPaidOffSince,
} from "../infra/loan-queries";
import { lateTermsOf, openInstallments } from "./loan-assessment";
import { groupDashboardInstallments, pendingReviewBlock, WEEK_DAYS, type DashboardLoan } from "./dashboard-today";
import { personNameOf } from "./loans-service";
import { isOpenEnded } from "./open-ended";
import { dashboardOpenEndedOf } from "./open-ended-view";
import { todayInBrasilia } from "./today";

/** Bucket do domínio (bigint) para a resposta (number, exato até 2^53 centavos). */
function bucketOf(bucket: StandingBucket): { count: number; outstandingCents: number } {
  return { count: bucket.count, outstandingCents: Number(bucket.outstandingCents) };
}

/** Teto de itens da porta (padrão dela é 50): o painel mostra até 200 pendentes; count e total cobrem todos. */
const PENDING_REVIEW_LIMIT = 200;

// Painel (E13-F02A): lê os contratos ACTIVE e devolve o que vence e o que atrasou; nada é gravado (ADR-0005).
@Injectable()
export class DashboardService {
  private readonly db: Database;

  constructor(@Inject(DATABASE) db: Database) {
    this.db = db;
  }

  async today(): Promise<DashboardTodayResponse> {
    const referenceDate = isoDate(todayInBrasilia(new Date()));
    const loans = await selectActiveLoans(this.db);
    const installmentsByLoan = await selectInstallmentsByLoan(
      this.db,
      loans.map((loan) => loan.id),
    );
    const names = await findPersonNames(this.db, [...new Set(loans.map((loan) => loan.personId))]);
    const entries: DashboardLoan[] = [];
    for (const loan of loans) {
      entries.push({
        loan,
        personName: personNameOf(names, loan.personId),
        installments: installmentsByLoan.get(loan.id) ?? [],
        allocations: await confirmedAllocationsByLoan(this.db, loan.id),
      });
    }
    const pending = await listPendingReviewPayments(this.db, { limit: PENDING_REVIEW_LIMIT });
    const pendingLoans = await selectLoansByIds(this.db, [...new Set(pending.items.map((item) => item.loanId))]);
    const pendingNames = await findPersonNames(this.db, [...new Set(pending.items.map((item) => item.personId))]);
    return dashboardTodayResponse.parse({
      referenceDate,
      weekEndDate: addDays(referenceDate, WEEK_DAYS),
      ...groupDashboardInstallments(entries, referenceDate),
      pendingReview: pendingReviewBlock(pending, pendingLoans, pendingNames),
    });
  }

  // Indicadores da carteira (E17-F02): mesma carga de contratos e parcelas de `today`; nada é gravado (ADR-0005).
  async portfolio(): Promise<DashboardPortfolioResponse> {
    const now = new Date();
    const referenceDate = isoDate(todayInBrasilia(now));
    const loans = await selectActiveLoans(this.db);
    const loanIds = loans.map((loan) => loan.id);
    const installmentsByLoan = await selectInstallmentsByLoan(this.db, loanIds);
    const allocationsByLoan = await confirmedAllocationsByLoans(this.db, loanIds);
    const openEndedLoans = loans.filter(isOpenEnded);
    const prepaymentsByLoan = await confirmedPrepaymentsByLoans(
      this.db,
      openEndedLoans.map((loan) => loan.id),
    );
    const entries: PortfolioLoan[] = loans.map((loan) => ({
      terms: lateTermsOf(loan),
      opens: openInstallments(installmentsByLoan.get(loan.id) ?? [], allocationsByLoan.get(loan.id) ?? []).map(
        (item) => item.open,
      ),
    }));
    const indicators = portfolioIndicators(entries, referenceDate);
    // Piso com 1 dia de folga (fuso); o mês exato em Brasília é conferido abaixo (A4).
    const month = referenceDate.slice(0, 7);
    const floor = new Date(`${month}-01T00:00:00Z`);
    floor.setUTCDate(floor.getUTCDate() - 1);
    const paidOff = await selectPaidOffSince(this.db, floor);
    const paidOffCount = paidOff.filter((loan) => todayInBrasilia(loan.statusChangedAt).startsWith(month)).length;
    return dashboardPortfolioResponse.parse({
      standing: {
        current: bucketOf(indicators.standing.current),
        partial: bucketOf(indicators.standing.partial),
        overdue: bucketOf(indicators.standing.overdue),
      },
      delinquencyBps: Number(indicators.delinquencyBps),
      averageDaysOverdue: indicators.averageDaysOverdue,
      paidOffThisMonth: { count: paidOffCount },
      endingSoon: { count: indicators.endingSoonCount, days: ENDING_SOON_DAYS },
      openEnded: dashboardOpenEndedOf(
        openEndedLoans.map((loan) => ({
          loan,
          rows: installmentsByLoan.get(loan.id) ?? [],
          allocations: allocationsByLoan.get(loan.id) ?? [],
          prepayments: prepaymentsByLoan.get(loan.id) ?? [],
        })),
        referenceDate,
      ),
    });
  }

  // Previsão (E17-F01): só contratos ACTIVE (RN: cancelado, quitado e rascunho ficam fora); encargos de atraso não entram.
  async forecast(days: number): Promise<DashboardForecastResponse> {
    const from = isoDate(todayInBrasilia(new Date()));
    const to = addDays(from, days - 1);
    const loans = await selectActiveLoans(this.db);
    const installmentsByLoan = await selectInstallmentsByLoan(
      this.db,
      loans.map((loan) => loan.id),
    );
    const expected: ExpectedInstallment[] = [];
    for (const loan of loans) {
      const allocations = await confirmedAllocationsByLoan(this.db, loan.id);
      for (const { row, open } of openInstallments(installmentsByLoan.get(loan.id) ?? [], allocations)) {
        const openCents = Number(openAmount(open));
        if (openCents > 0 && row.dueDate >= from && row.dueDate <= to) {
          expected.push({ dueDate: row.dueDate, openCents });
        }
      }
    }
    const received = await receivedByDay(this.db, from, to);
    return dashboardForecastResponse.parse(buildForecast(from, days, expected, received));
  }
}
