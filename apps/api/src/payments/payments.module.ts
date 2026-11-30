import { Inject, Module } from "@nestjs/common";
import { PaymentsService } from "./application/payments-service";
import { PixReceiverService } from "./application/pix-receiver-service";
import { PIX_PROVIDER, PortalPixService } from "./application/portal-pix-service";
import { StaticPixProvider } from "./domain/pix-provider";
import { PaymentsController } from "./http/payments.controller";
import { PixReceiverController } from "./http/pix-receiver.controller";
import { PortalPixController } from "./http/portal-pix.controller";

@Module({
  controllers: [PaymentsController, PortalPixController, PixReceiverController],
  providers: [
    PaymentsService,
    PortalPixService,
    PixReceiverService,
    { provide: PIX_PROVIDER, useClass: StaticPixProvider },
  ],
})
export class PaymentsModule {
  /** Serviço do módulo, exposto para outros módulos que precisem dele. */
  readonly service: PaymentsService;

  constructor(@Inject(PaymentsService) service: PaymentsService) {
    this.service = service;
  }
}
