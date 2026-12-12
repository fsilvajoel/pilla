import { Body, Controller, Get, HttpCode, Inject, Param, Post, Req, UseGuards } from "@nestjs/common";
import {
  pixChargeRequest,
  type PixChargeRequest,
  type PixChargeResponse,
  type PixNoticeResponse,
  type PortalPixOptionsResponse,
} from "@pilla/schemas";
import { PortalPerson, type PortalActor } from "../../access/public/portal-person";
import { PortalSessionGuard } from "../../access/public/portal-session.guard";
import { clientIp, type ClientRequest } from "../../access/public/client-ip";
import { Public } from "../../core/http/public";
import { ZodValidationPipe } from "../../core/http/zod-validation.pipe";
import { PortalPixService } from "../application/portal-pix-service";

// Cobrança Pix do portal (RF-65, RF-66, ADR-0018): o guard ADMIN global é dispensado e o do portal exige a sessão
// do cliente. A pessoa vem de @PortalPerson(), nunca da URL nem do corpo; o valor nunca vem do navegador.
@Public()
@UseGuards(PortalSessionGuard)
@Controller("portal")
export class PortalPixController {
  private readonly service: PortalPixService;

  constructor(@Inject(PortalPixService) service: PortalPixService) {
    this.service = service;
  }

  @Get("loans/:id/pix")
  options(@PortalPerson() person: PortalActor, @Param("id") id: string): Promise<PortalPixOptionsResponse> {
    return this.service.options(person.personId, id);
  }

  @Post("loans/:id/pix-charges")
  @HttpCode(200)
  createCharge(
    @PortalPerson() person: PortalActor,
    @Param("id") id: string,
    @Body(new ZodValidationPipe<PixChargeRequest>(pixChargeRequest)) body: PixChargeRequest,
    @Req() request: ClientRequest,
  ): Promise<PixChargeResponse> {
    return this.service.createCharge(person.personId, id, body.option, body.amountCents, clientIp(request));
  }

  @Post("pix-charges/:id/notify")
  @HttpCode(200)
  notify(
    @PortalPerson() person: PortalActor,
    @Param("id") id: string,
    @Req() request: ClientRequest,
  ): Promise<PixNoticeResponse> {
    return this.service.notify(person.personId, id, clientIp(request));
  }
}
