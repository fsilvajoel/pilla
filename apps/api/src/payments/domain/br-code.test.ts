import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { BrCodeError, buildBrCode, crc16Ccitt } from "./br-code";

// E18-F01 (A1-A4), ADR-0018 / E18 D5. Manual de Padrões para Iniciação do Pix (BR Code).
type Tlv = Readonly<Record<string, string>>;

function parseTlv(text: string): Tlv {
  const out: Record<string, string> = {};
  let i = 0;
  while (i < text.length) {
    const tag = text.slice(i, i + 2);
    const len = parseInt(text.slice(i + 2, i + 4), 10);
    out[tag] = text.slice(i + 4, i + 4 + len);
    i += 4 + len;
  }
  return out;
}

const base = {
  key: "11111111-2222-4333-8444-555555555555",
  receiverName: "Joel Silva",
  receiverCity: "Sao Paulo",
  amountCents: 12345,
  txid: "PL0C1D2E3F4A5B",
};

describe("crc16Ccitt", () => {
  it("A1: matches the CCITT-FALSE check vector 123456789 -> 29B1", () => {
    expect(crc16Ccitt("123456789")).toBe("29B1");
  });

  it("confere com o exemplo do Manual do BR Code (E18-F01 A1)", () => {
    const body =
      "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304";
    expect(crc16Ccitt(body)).toBe("1D3D");
  });
});

describe("buildBrCode", () => {
  it("A1: builds the fields in order with a valid CRC", () => {
    const code = buildBrCode(base);
    expect(code.startsWith("000201")).toBe(true);
    const crc = code.slice(-4);
    expect(code.slice(-8, -4)).toBe("6304");
    expect(crc16Ccitt(code.slice(0, -4))).toBe(crc);
    const root = parseTlv(code);
    expect(root["00"]).toBe("01");
    expect(root["52"]).toBe("0000");
    expect(root["53"]).toBe("986");
    expect(root["58"]).toBe("BR");
    expect(root["59"]).toBe("Joel Silva");
    expect(root["60"]).toBe("Sao Paulo");
    expect(parseTlv(root["26"] ?? "")).toEqual({ "00": "br.gov.bcb.pix", "01": base.key });
    expect(parseTlv(root["62"] ?? "")).toEqual({ "05": base.txid });
  });

  it("A2: writes the amount with a dot and two decimals from cents", () => {
    const amount = (amountCents: number): string | undefined => parseTlv(buildBrCode({ ...base, amountCents }))["54"];
    expect(amount(1)).toBe("0.01");
    expect(amount(100)).toBe("1.00");
    expect(amount(12345)).toBe("123.45");
    expect(amount(100000050)).toBe("1000000.50");
  });

  it("A3: strips accents, limits the name to 25 and the city to 15, trimming after cutting", () => {
    const root = parseTlv(
      buildBrCode({
        ...base,
        receiverName: "José Conceição d'Ávila Nascimento Júnior",
        receiverCity: "São José dos Campos",
      }),
    );
    expect(root["59"]).toBe("Jose Conceicao dAvila Nas");
    expect(root["60"]).toBe("Sao Jose dos Ca");
    // corta em 25 e só então tira o espaço da ponta
    const cut = parseTlv(
      buildBrCode({ ...base, receiverName: "AAAAAAAAAAAAAAAAAAAAAAAA Bela", receiverCity: "Rio de Janeiro X" }),
    );
    expect(cut["59"]).toBe("AAAAAAAAAAAAAAAAAAAAAAAA");
    expect(cut["60"]).toBe("Rio de Janeiro");
  });

  it("A3: uses defaults for an empty name and a missing city", () => {
    const root = parseTlv(buildBrCode({ ...base, receiverName: "  ***  ", receiverCity: null }));
    expect(root["59"]).toBe("RECEBEDOR");
    expect(root["60"]).toBe("BRASIL");
    expect(parseTlv(buildBrCode({ ...base, receiverCity: "" }))["60"]).toBe("BRASIL");
  });

  it.each([0, -1, 1.5, Number.NaN])("A4: refuses the amount %s", (amountCents) => {
    expect(() => buildBrCode({ ...base, amountCents })).toThrow(BrCodeError);
  });

  it.each(["", "   "])("A4: refuses the empty key %j", (key) => {
    expect(() => buildBrCode({ ...base, key })).toThrow(BrCodeError);
  });

  it("A4: refuses a key that does not fit the 77 characters of the field", () => {
    expect(() => buildBrCode({ ...base, key: "a".repeat(78) })).toThrow(BrCodeError);
    expect(() => buildBrCode({ ...base, key: "a".repeat(77) })).not.toThrow();
  });

  it.each(["", "pl 123", "PL0C1D2E3F4A5B".repeat(2)])("A4: refuses the txid %j", (txid) => {
    expect(() => buildBrCode({ ...base, txid })).toThrow(BrCodeError);
  });

  it("A4: the error is typed with a code", () => {
    try {
      buildBrCode({ ...base, amountCents: 0 });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(BrCodeError);
      expect(error instanceof BrCodeError ? error.code : null).toBe("INVALID_AMOUNT");
    }
  });

  it("property: always valid CRC and ASCII-only names within limits", () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 60 }),
        fc.string({ maxLength: 40 }),
        fc.integer({ min: 1, max: 999999999 }),
        (name, city, cents) => {
          const code = buildBrCode({ ...base, receiverName: name, receiverCity: city, amountCents: cents });
          expect(crc16Ccitt(code.slice(0, -4))).toBe(code.slice(-4));
          const root = parseTlv(code);
          expect(root["59"]).toMatch(/^[A-Za-z0-9][A-Za-z0-9 ]{0,24}$/);
          expect((root["59"] ?? "").length).toBeLessThanOrEqual(25);
          expect((root["60"] ?? "").length).toBeLessThanOrEqual(15);
        },
      ),
    );
  });
});
