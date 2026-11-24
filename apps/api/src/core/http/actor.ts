import { createParamDecorator, type ExecutionContext } from "@nestjs/common";
import type { RequestActor } from "../public/actor";
import { ProblemException } from "./problem-exception";

/** Requisição com o ator posto pelo guard global (ou pelo createTestApp nos testes de módulo). */
export type ActorRequest = { actor?: RequestActor };

function actorOf(context: ExecutionContext): RequestActor | undefined {
  return context.switchToHttp().getRequest<ActorRequest>().actor;
}

/** Ator da requisição em rota protegida (E14 D1, DEC-E14-02): sempre presente; sem ator é 401 UNAUTHENTICATED. */
export const CurrentActor = createParamDecorator((_data: unknown, context: ExecutionContext): RequestActor => {
  const actor = actorOf(context);
  if (actor === undefined) throw new ProblemException("UNAUTHENTICATED", "Sessão ausente ou inválida.");
  return actor;
});

/** Ator em rota `@Public()` (DEC-E14-02): `undefined` quando não há sessão. */
export const OptionalActor = createParamDecorator(
  (_data: unknown, context: ExecutionContext): RequestActor | undefined => actorOf(context),
);
