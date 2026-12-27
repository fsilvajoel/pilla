import { describe, expect, it } from "vitest";
import { formatPortalAccessDate, portalSwitchState } from "./format";

describe("formatPortalAccessDate", () => {
  it("usa a data civil de Brasília (UTC-3)", () => {
    expect(formatPortalAccessDate("2026-11-20T15:30:00Z")).toBe("20/11/2026");
    expect(formatPortalAccessDate("2026-11-21T02:00:00Z")).toBe("20/11/2026");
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
