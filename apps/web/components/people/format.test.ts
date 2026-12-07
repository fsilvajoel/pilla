import { describe, expect, it } from "vitest";
import { formatCpf, formatPhone, formatPortalAccessDate, portalSwitchState } from "./format";

describe("formatCpf", () => {
  it("formata 11 dígitos", () => {
    expect(formatCpf("52998224725")).toBe("529.982.247-25");
  });
  it("aceita CPF já mascarado", () => {
    expect(formatCpf("529.982.247-25")).toBe("529.982.247-25");
  });
  it("nulo vira traço", () => {
    expect(formatCpf(null)).toBe("—");
  });
  it("sem 11 dígitos devolve o original", () => {
    expect(formatCpf("123")).toBe("123");
    expect(formatCpf("")).toBe("");
  });
});

describe("formatPhone", () => {
  it("celular de 11 dígitos", () => {
    expect(formatPhone("11987654321")).toBe("(11) 98765-4321");
  });
  it("fixo de 10 dígitos", () => {
    expect(formatPhone("1134567890")).toBe("(11) 3456-7890");
  });
  it("ignora máscara existente", () => {
    expect(formatPhone("(11) 98765-4321")).toBe("(11) 98765-4321");
  });
  it("E.164 brasileiro perde o +55", () => {
    expect(formatPhone("+5511987654321")).toBe("(11) 98765-4321");
    expect(formatPhone("+551134567890")).toBe("(11) 3456-7890");
  });
  it("inválido devolve o original", () => {
    expect(formatPhone("123")).toBe("123");
  });
});

describe("formatPortalAccessDate", () => {
  it("usa a data civil de Brasília (UTC-3)", () => {
    expect(formatPortalAccessDate("2026-11-20T15:30:00Z")).toBe("20/11/2026");
    expect(formatPortalAccessDate("2026-11-21T02:00:00Z")).toBe("20/11/2026");
  });
  it("data inválida volta sem mudança", () => {
    expect(formatPortalAccessDate("ontem")).toBe("ontem");
  });
});

describe("portalSwitchState (E15-F06 A3)", () => {
  it("com CPF e estado lido: a chave segue o estado e fica livre", () => {
    expect(portalSwitchState({ hasCpf: true, accessEnabled: true, loadFailed: false, pending: false })).toEqual({
      checked: true,
      disabled: false,
    });
    expect(portalSwitchState({ hasCpf: true, accessEnabled: false, loadFailed: false, pending: false })).toEqual({
      checked: false,
      disabled: false,
    });
  });

  it("sem CPF e acesso desligado: chave desligada e desabilitada (ligar exige CPF)", () => {
    expect(portalSwitchState({ hasCpf: false, accessEnabled: false, loadFailed: false, pending: false })).toEqual({
      checked: false,
      disabled: true,
    });
  });

  it("sem CPF mas com acesso ligado no banco: a chave aparece ligada e pode ser desligada", () => {
    expect(portalSwitchState({ hasCpf: false, accessEnabled: true, loadFailed: false, pending: false })).toEqual({
      checked: true,
      disabled: false,
    });
  });

  it("leitura falha ou envio em curso: desabilitada, mesmo com CPF", () => {
    expect(portalSwitchState({ hasCpf: true, accessEnabled: false, loadFailed: true, pending: false }).disabled).toBe(
      true,
    );
    expect(portalSwitchState({ hasCpf: true, accessEnabled: true, loadFailed: false, pending: true }).disabled).toBe(
      true,
    );
  });
});
