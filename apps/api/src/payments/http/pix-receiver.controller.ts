import { Body, Controller, Get, Headers, Inject, Put } from "@nestjs/common";
import { pixReceiverRequest, type PixReceiverRequest, type PixReceiverResponse } from "@pilla/schemas";
import { CurrentActor } from "../../core/http/actor";
import { ZodValidationPipe } from "../../core/http/zod-validation.pipe";
import type { RequestActor } from "../../core/public/actor";
import { PixReceiverService } from "../application/pix-receiver-service";
import { ifMatchVersion } from "./if-match";

// Configuração do gerenciador (RF-67, ADR-0020): sem `@Public()`, só a sessão de ADMIN lê e grava.
@Controller("settings")
export class PixReceiverController {
  private readonly service: PixReceiverService;

  constructor(@Inject(PixReceiverService) service: PixReceiverService) {
    this.service = service;
  }

  @Get("pix-key")
  get(): Promise<PixReceiverResponse> {
    return this.service.get();
  }

  /** `If-Match` com a versão lida (0 antes do primeiro cadastro). */
  @Put("pix-key")
  save(
    @Headers("if-match") ifMatch: string | undefined,
    @Body(new ZodValidationPipe<PixReceiverRequest>(pixReceiverRequest)) body: PixReceiverRequest,
    @CurrentActor() actor: RequestActor,
  ): Promise<PixReceiverResponse> {
    return this.service.save(body, ifMatchVersion(ifMatch), actor);
  }
}
