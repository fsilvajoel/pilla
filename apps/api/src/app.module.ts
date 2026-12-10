import { Inject, Module, type DynamicModule, type OnApplicationShutdown } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { AccessModule } from "./access/access.module";
import { AdminSessionGuard } from "./access/http/admin-session.guard";
import { AUTH_ENFORCED } from "./access/http/auth-enforced";
import { HealthController } from "./core/http/health.controller";
import type { ApiEnv } from "./core/http/env";
import { OpenApiController } from "./core/http/openapi";
import { SearchController } from "./core/http/search.controller";
import { AccountsController } from "./treasury/http/accounts.controller";
import { TreasurySummaryController } from "./treasury/http/treasury-summary.controller";
import { OpenEndedInstallmentsPoller } from "./lending/infra/open-ended-poller";
import { LendingModule } from "./lending/lending.module";
import { PaymentsModule } from "./payments/payments.module";
import { PeopleModule } from "./people/people.module";
import { OUTBOX_CONSUMERS, OutboxPoller } from "./core/infra/outbox-poller";
import { treasuryOutboxConsumers } from "./treasury/public/outbox-consumers";
import { createDatabase, DATABASE, DATABASE_HANDLE, type DatabaseHandle } from "./db/database";

@Module({})
export class AppModule implements OnApplicationShutdown {
  private readonly handle: DatabaseHandle;

  constructor(@Inject(DATABASE_HANDLE) handle: DatabaseHandle) {
    this.handle = handle;
  }

  /** `outboxPoller: false` desliga os agendadores (outbox e parcelas de juros mensais) (testes que limpam tabelas não podem correr com ele). */
  static forRoot(env: ApiEnv, options: { readonly outboxPoller?: boolean } = {}): DynamicModule {
    const { outboxPoller = true } = options;
    return {
      module: AppModule,
      global: true,
      imports: [PeopleModule, LendingModule, PaymentsModule, AccessModule],
      controllers: [
        HealthController,
        OpenApiController,
        SearchController,
        AccountsController,
        TreasurySummaryController,
      ],
      providers: [
        { provide: DATABASE_HANDLE, useFactory: (): DatabaseHandle => createDatabase(env.databaseUrl) },
        { provide: DATABASE, useFactory: (handle: DatabaseHandle) => handle.db, inject: [DATABASE_HANDLE] },
        { provide: AUTH_ENFORCED, useValue: env.authEnforced ?? true },
        // Guard global ADMIN (E14 D7): ligado uma vez só, aqui.
        { provide: APP_GUARD, useClass: AdminSessionGuard },
        { provide: OUTBOX_CONSUMERS, useValue: treasuryOutboxConsumers },
        ...(outboxPoller ? [OutboxPoller, OpenEndedInstallmentsPoller] : []),
      ],
      exports: [DATABASE, AUTH_ENFORCED],
    };
  }

  onApplicationShutdown(): Promise<void> {
    return this.handle.close();
  }
}
