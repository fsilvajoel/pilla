import {
  canonicalBrazilianPhone,
  canonicalPixKey,
  isValidCpfDigits,
  PIX_KEY_ERROR,
  type PixKeyType,
} from "@pilla/schemas";

// Máscaras de digitação (DEF-017, DEF-018). O servidor recebe só dígitos (CPF, CNPJ, CEP) ou E.164 (telefone);
// a validação reaproveita as funções de @pilla/schemas, as mesmas da API.

function onlyDigits(value: string, max: number): string {
  return value.replace(/\D/g, "").slice(0, max);
}

/** CPF em 000.000.000-00, aplicado desde o primeiro dígito. */
export function maskCpf(value: string): string {
  const d = onlyDigits(value, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** CNPJ em 00.000.000/0000-00. */
export function maskCnpj(value: string): string {
  const d = onlyDigits(value, 14);
  if (d.length <= 2) return d;
  if (d.length <= 5) return `${d.slice(0, 2)}.${d.slice(2)}`;
  if (d.length <= 8) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5)}`;
  if (d.length <= 12) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8)}`;
  return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
}

/** Telefone em (00) 00000-0000 ou (00) 0000-0000; o prefixo +55 de um valor E.164 é descartado na exibição. */
export function maskPhone(value: string): string {
  const raw = value.trim().startsWith("+55") ? value.trim().slice(3) : value;
  const d = onlyDigits(raw, 11);
  if (d.length === 0) return "";
  if (d.length <= 2) return `(${d}`;
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

/** CEP em 00000-000. */
export function maskCep(value: string): string {
  const d = onlyDigits(value, 8);
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
}

/** Só os dígitos do CEP, como o servidor espera. */
export function cepDigits(value: string): string {
  return onlyDigits(value, 8);
}

/** Mensagem de erro do CPF; vazio é aceito (a obrigatoriedade é do schema). */
export function cpfError(value: string): string | null {
  const d = value.replace(/\D/g, "");
  if (d === "") return null;
  if (d.length !== 11) return "CPF deve ter 11 dígitos";
  return isValidCpfDigits(d) ? null : "CPF inválido";
}

/** Mensagem de erro do telefone; vazio é aceito. */
export function phoneError(value: string): string | null {
  if (value.trim() === "") return null;
  return canonicalBrazilianPhone(value) === null ? "Telefone inválido: informe DDD e número" : null;
}

/** Telefone digitado em E.164 (+55…); valor que não vale fica como está para o schema recusar. */
export function phoneToE164(value: string): string {
  return canonicalBrazilianPhone(value) ?? value;
}

/** Mensagem de erro do CEP; vazio é aceito. */
export function cepError(value: string): string | null {
  const d = cepDigits(value);
  if (d === "") return null;
  return d.length === 8 ? null : "CEP deve ter 8 dígitos";
}

/** Tipos de chave PIX com o rótulo de tela, na ordem do formulário. */
export const pixKeyTypes: readonly { readonly value: PixKeyType; readonly label: string }[] = [
  { value: "CPF", label: "CPF" },
  { value: "CNPJ", label: "CNPJ" },
  { value: "EMAIL", label: "E-mail" },
  { value: "PHONE", label: "Telefone" },
  { value: "RANDOM", label: "Chave aleatória" },
];

/** Exemplo do formato de cada tipo de chave PIX. */
export const pixKeyPlaceholder: Readonly<Record<PixKeyType, string>> = {
  CPF: "000.000.000-00",
  CNPJ: "00.000.000/0000-00",
  EMAIL: "nome@exemplo.com",
  PHONE: "(00) 00000-0000",
  RANDOM: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
};

/** Aplica a máscara do tipo de chave PIX (e-mail e aleatória ficam como digitadas). */
export function maskPixKey(type: PixKeyType, value: string): string {
  switch (type) {
    case "CPF":
      return maskCpf(value);
    case "CNPJ":
      return maskCnpj(value);
    case "PHONE":
      return maskPhone(value);
    case "EMAIL":
    case "RANDOM":
      return value;
  }
}

/** Mensagem de erro da chave PIX para o tipo; vazio é tratado pelo formulário ("obrigatório"). */
export function pixKeyError(type: PixKeyType, value: string): string | null {
  if (value.trim() === "") return null;
  return canonicalPixKey(type, value) === null ? PIX_KEY_ERROR[type] : null;
}

/** Valor da chave PIX pronto para o envio (forma canônica), ou o texto como está se for inválido. */
export function pixKeyToSend(type: PixKeyType, value: string): string {
  return canonicalPixKey(type, value) ?? value.trim();
}
