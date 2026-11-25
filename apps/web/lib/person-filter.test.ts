import { describe, expect, it } from "vitest";
import type { PersonSummary } from "@pilla/schemas";
import { filterPeople, mergePeople } from "./person-filter";

function person(id: string, fullName: string, cpf: string | null): PersonSummary {
  return { id, fullName, cpf, phone: "+5511987654321", active: true };
}

const ana = person("01936f8e-7b2c-7cde-8f00-000000000001", "Ana Conceição", "52998224725");
const beto = person("01936f8e-7b2c-7cde-8f00-000000000002", "Beto Importado", null);

describe("filterPeople", () => {
  it("returns everyone for an empty term", () => {
    expect(filterPeople([ana, beto], "  ")).toStrictEqual([ana, beto]);
  });

  it("matches the name ignoring accents and case", () => {
    expect(filterPeople([ana, beto], "conceicao")).toStrictEqual([ana]);
    expect(filterPeople([ana, beto], "BETO")).toStrictEqual([beto]);
  });

  it("matches the CPF by digits, with or without mask", () => {
    expect(filterPeople([ana, beto], "529.982")).toStrictEqual([ana]);
    expect(filterPeople([ana, beto], "52998224725")).toStrictEqual([ana]);
  });

  it("does not match people without CPF by digits and returns nothing when nobody fits", () => {
    expect(filterPeople([beto], "123")).toStrictEqual([]);
  });
});

describe("mergePeople", () => {
  it("drops repeated ids and keeps the order", () => {
    expect(mergePeople([ana], [beto, ana])).toStrictEqual([ana, beto]);
  });
});
