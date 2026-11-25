import { describe, expect, it } from "vitest";
import type { SearchResult } from "@pilla/schemas";
import {
  canSearch,
  emptyMessage,
  groupResults,
  isTextEntryTarget,
  MIN_QUERY_LENGTH,
  normalizeQuery,
  resultHref,
  SEARCH_DEBOUNCE_MS,
  shouldCaptureSlash,
} from "./global-search";

const person: SearchResult = { kind: "person", id: "P1", label: "Ana", detail: "CPF final 725" };
const loan: SearchResult = { kind: "loan", id: "L1", label: "EMP-1", detail: "Ana · Ativo" };
const key = { key: "/", ctrlKey: false, metaKey: false, altKey: false, target: null };

describe("global search helpers", () => {
  it("usa 2 caracteres e 250 ms", () => {
    expect(MIN_QUERY_LENGTH).toBe(2);
    expect(SEARCH_DEBOUNCE_MS).toBe(250);
  });

  it("apara a consulta e exige 2 caracteres (A2)", () => {
    expect(normalizeQuery("  ana ")).toBe("ana");
    expect(canSearch("")).toBe(false);
    expect(canSearch("a")).toBe(false);
    expect(canSearch(" a ")).toBe(false);
    expect(canSearch("ab")).toBe(true);
    expect(canSearch(" ab ")).toBe(true);
  });

  it("reconhece campo de texto", () => {
    expect(isTextEntryTarget(null)).toBe(false);
    expect(isTextEntryTarget({})).toBe(false);
    expect(isTextEntryTarget({ tagName: "DIV" })).toBe(false);
    expect(isTextEntryTarget({ tagName: "input" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "TEXTAREA" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "SELECT" })).toBe(true);
    expect(isTextEntryTarget({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTextEntryTarget({ tagName: "DIV", isContentEditable: false })).toBe(false);
  });

  it("captura `/` só fora de campo de texto e sem modificador (A1)", () => {
    expect(shouldCaptureSlash(key)).toBe(true);
    expect(shouldCaptureSlash({ ...key, target: { tagName: "BODY" } })).toBe(true);
    expect(shouldCaptureSlash({ ...key, target: { tagName: "INPUT" } })).toBe(false);
    expect(shouldCaptureSlash({ ...key, key: "a" })).toBe(false);
    expect(shouldCaptureSlash({ ...key, ctrlKey: true })).toBe(false);
    expect(shouldCaptureSlash({ ...key, metaKey: true })).toBe(false);
    expect(shouldCaptureSlash({ ...key, altKey: true })).toBe(false);
  });

  it("monta a rota de cada resultado", () => {
    expect(resultHref(person)).toBe("/pessoas/P1");
    expect(resultHref(loan)).toBe("/emprestimos/L1");
    expect(resultHref({ kind: "person", id: "a/b" })).toBe("/pessoas/a%2Fb");
  });

  it("agrupa em pessoas e contratos mantendo a ordem", () => {
    const p2: SearchResult = { ...person, id: "P2" };
    expect(groupResults([loan, person, p2])).toEqual({ people: [person, p2], loans: [loan] });
    expect(groupResults([])).toEqual({ people: [], loans: [] });
  });

  it("mensagem de nada encontrado cita a consulta (A4)", () => {
    expect(emptyMessage(" xyz ")).toBe("Nada encontrado para “xyz”");
  });
});
