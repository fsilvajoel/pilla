import { Controller, Get, type INestApplication } from "@nestjs/common";
import request from "supertest";
import { afterEach, describe, expect, it } from "vitest";
import type { RequestActor } from "../public/actor";
import { CurrentActor } from "./actor";
import { createTestApp } from "./test-app";

// Ator da requisição (E14 D7, D8).
type ActorBody = { actor: RequestActor | null };

@Controller("probe-required")
class RequiredController {
  @Get()
  whoami(@CurrentActor() actor: RequestActor): ActorBody {
    return { actor };
  }
}

describe("createTestApp actor option", () => {
  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it("DEC-E14-02: @CurrentActor() (required) answers 401 UNAUTHENTICATED when there is no actor", async () => {
    app = await createTestApp([RequiredController], [], { actor: null });
    const res = await request(await app.getUrl()).get("/api/v1/probe-required");
    expect(res.status).toBe(401);
    expect(res.body).toMatchObject({ code: "UNAUTHENTICATED" });
  });
});
