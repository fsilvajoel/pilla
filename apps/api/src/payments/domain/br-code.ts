// BR Code do Pix estático (ADR-0018 item 1, E18 D5). Puro: sem ponto flutuante, sem Math, sem relógio.

export type BrCodeErrorCode = "INVALID_AMOUNT" | "INVALID_KEY" | "INVALID_TXID" | "FIELD_TOO_LONG";

/** Erro tipado: dado que não cabe num BR Code válido (E18-F01 A4). */
export class BrCodeError extends Error {
  readonly code: BrCodeErrorCode;

  constructor(code: BrCodeErrorCode, message: string) {
    super(message);
    this.name = "BrCodeError";
    this.code = code;
  }
}

export type BrCodeInput = {
  key: string;
  receiverName: string;
  receiverCity: string | null;
  amountCents: number;
  txid: string;
};

const DEFAULT_NAME = "RECEBEDOR";
const DEFAULT_CITY = "BRASIL";
const NAME_MAX = 25;
const CITY_MAX = 15;
const FIELD_MAX = 99;
const TXID_PATTERN = /^[A-Za-z0-9]{1,25}$/;

/** Um campo TLV: id de 2 caracteres, tamanho com 2 dígitos, valor. */
function tlv(id: string, value: string): string {
  if (value.length > FIELD_MAX) throw new BrCodeError("FIELD_TOO_LONG", `field ${id} exceeds ${String(FIELD_MAX)}`);
  return `${id}${value.length.toString().padStart(2, "0")}${value}`;
}

/** Texto ASCII sem acento, só letras, dígitos e espaço; corta no limite e só então tira as pontas (E18-F01 A3). */
function asciiText(raw: string, max: number, fallback: string): string {
  const plain = raw
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9 ]/g, "")
    .replace(/ {2,}/g, " ");
  const cut = plain.trim().slice(0, max).trim();
  return cut === "" ? fallback : cut;
}

/** Centavos inteiros viram "reais.centavos" sem ponto flutuante (E18-F01 A2). */
function formatAmount(cents: number): string {
  if (typeof cents !== "number" || cents <= 0 || cents % 1 !== 0 || cents > 9007199254740991) {
    throw new BrCodeError("INVALID_AMOUNT", "amount must be a positive integer of cents");
  }
  const rest = cents % 100;
  const whole = (cents - rest) / 100;
  return `${whole.toString()}.${rest.toString().padStart(2, "0")}`;
}

/** CRC16-CCITT (polinômio 0x1021, valor inicial 0xFFFF) em 4 hexadecimais maiúsculos (E18-F01 A1). */
export function crc16Ccitt(text: string): string {
  let crc = 0xffff;
  for (let i = 0; i < text.length; i += 1) {
    crc ^= (text.charCodeAt(i) & 0xff) << 8;
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc & 0x8000) === 0 ? (crc << 1) & 0xffff : ((crc << 1) ^ 0x1021) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/** Monta o Pix copia e cola estático com valor e txid (E18 D5, ADR-0018). */
export function buildBrCode(input: BrCodeInput): string {
  const key = input.key.trim();
  if (key === "") throw new BrCodeError("INVALID_KEY", "pix key is empty");
  if (!TXID_PATTERN.test(input.txid))
    throw new BrCodeError("INVALID_TXID", "txid must be 1-25 alphanumeric characters");
  const amount = formatAmount(input.amountCents);
  const account = tlv("00", "br.gov.bcb.pix") + tlv("01", key);
  const body =
    tlv("00", "01") +
    tlv("26", account) +
    tlv("52", "0000") +
    tlv("53", "986") +
    tlv("54", amount) +
    tlv("58", "BR") +
    tlv("59", asciiText(input.receiverName, NAME_MAX, DEFAULT_NAME)) +
    tlv("60", asciiText(input.receiverCity ?? "", CITY_MAX, DEFAULT_CITY)) +
    tlv("62", tlv("05", input.txid)) +
    "6304";
  return body + crc16Ccitt(body);
}
