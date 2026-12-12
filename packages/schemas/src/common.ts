import { z } from "zod";

// Primitivas de fio (JSON) da RFC-004 §2. Dinheiro e taxa chegam como número inteiro;
// a conversão para Cents/Bps (bigint) acontece na borda do domínio, não aqui.

/** UUID v7 (RFC-004 §2: ids ordenáveis por tempo). */
export const idSchema = z.uuidv7();
/** Centavos, inteiro >= 0 (sufixo `Cents`). */
export const centsSchema = z.int().nonnegative();
/** Centavos, inteiro > 0 (valores que não podem ser zero, como um pagamento). */
export const positiveCentsSchema = z.int().positive();
/** Centavos positivos vindos da URL (query string): só dígitos, até 12, convertidos em número. */
export const queryPositiveCentsSchema = z
  .string()
  .max(12)
  .refine((text) => text !== "" && Array.from(text).every((char) => "0123456789".includes(char)))
  .transform((text) => Number(text))
  .pipe(positiveCentsSchema);
/** Centavos com sinal próprio, nunca zero (ajuste de tesouraria, RFC-005). */
export const signedCentsSchema = z.int().refine((cents) => cents !== 0, "valor não pode ser zero");
/** Pontos-base, inteiro >= 0 (sufixo `Bps`; 6,33% = 633). */
export const bpsSchema = z.int().nonnegative();
/** Data de negócio "YYYY-MM-DD" válida no calendário. */
export const isoDateSchema = z.iso.date();
/** Instante ISO 8601 com fuso ("2026-11-14T15:30:00-03:00"). */
export const instantSchema = z.iso.datetime({ offset: true });
/** Texto livre obrigatório (motivos de estorno, reabertura, baixa). */
export const reasonSchema = z.string().trim().min(1).max(500);

/** Telefone E.164 (RFC-005 `persons.phone`, decisões do Joel de 17/11): "+5511987654321". */
export const phoneSchema = z.string().regex(/^[+][1-9][0-9]{7,14}$/);
/** UF em maiúsculas (RFC-005 `addresses.state char(2)`): "SP". */
export const stateSchema = z.string().regex(/^[A-Z]{2}$/);
/** CEP só com dígitos (RFC-005 `addresses.postal_code char(8)`): "01001000". */
export const postalCodeSchema = z.string().regex(/^\d{8}$/);
/** Número do contrato `AAAA-NNNN` (RFC-005 `loans.loan_number`): "2026-0012". */
export const loanNumberSchema = z.string().regex(/^\d{4}-\d{4}$/);

/** CPF só com dígitos (RFC-005 `persons.cpf`), com os dois dígitos verificadores válidos (RN-P01). */
export const cpfSchema = z
  .string()
  .regex(/^\d{11}$/)
  .refine((cpf) => !/^(\d)\1{10}$/.test(cpf) && cpfCheckDigit(cpf, 9) && cpfCheckDigit(cpf, 10), {
    message: "invalid CPF check digits",
  });

/** Dígito verificador de posição `n` (9 ou 10): soma ponderada dos `n` anteriores, ×10 mod 11, e 10 vira 0. */
export function cpfVerifierDigit(cpf: string, n: number): number {
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (cpf.charCodeAt(i) - 48) * (n + 1 - i);
  return ((sum * 10) % 11) % 10;
}

function cpfCheckDigit(cpf: string, n: number): boolean {
  return cpfVerifierDigit(cpf, n) === cpf.charCodeAt(n) - 48;
}

/** 11 dígitos (forma do CPF sem máscara). */
export const cpfDigitsPattern = /^\d{11}$/;
/** 14 dígitos (forma do CNPJ sem máscara). */
export const cnpjDigitsPattern = /^\d{14}$/;
/** Sequência de um único dígito repetido ("00000000000"): CPF/CNPJ assim nunca é válido. */
export const repeatedDigitsPattern = /^(\d)\1*$/;
/** UUID em minúsculas (chave PIX aleatória). */
/** txid do Pix: 14 caracteres `[A-Z0-9]` (E18 D4). */
export const pixTxidSchema = z.string().regex(/^[A-Z0-9]{14}$/);

/** Ao menos uma letra ou número sem acento (campos de texto do BR Code, depois de decompor os acentos). */
export const asciiAlnumPattern = /[A-Za-z0-9]/;

export const lowercaseUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** Telefone digitado só com dígitos e `+` opcional no início, já sem máscara. */
export const unmaskedPhonePattern = /^\+?\d+$/;
/** Telefone nacional brasileiro: DDD + 8 dígitos (fixo, começa em 2-8) ou 9 dígitos (celular, começa em 9). */
export const brazilianNationalPhonePattern = /^[1-9]\d(?:[2-8]\d{7}|9\d{8})$/;

// Entrada numérica digitada pelo ADMIN (input-rules.ts): valor em reais, taxa em % e inteiro.
/** Só dígitos ("5000"). */
export const wholeDigitsPattern = /^\d+$/;
/** Milhares com ponto, sem decimais ("5.000"). */
export const thousandsDigitsPattern = /^\d{1,3}(?:\.\d{3})+$/;
/** Inteiro mais vírgula e uma casa ("6,5"). */
export const oneDecimalCommaPattern = /^\d+,\d$/;
/** Inteiro mais ponto e uma ou duas casas ("6.5"). */
export const dotDecimalPattern = /^\d+\.\d{1,2}$/;
/** Taxa canônica em % com duas casas, de 0,00 a 99,99 ("6,33"). */
export const ratePercentPattern = /^\d{1,2},\d{2}$/;
/** Valor em reais canônico: inteiro (com ou sem milhar) e vírgula com até duas casas opcionais ("1.234,5"). */
export const reaisTextPattern = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/;
