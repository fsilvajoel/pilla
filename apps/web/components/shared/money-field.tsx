import type { ChangeEvent, ComponentProps, FocusEvent, KeyboardEvent, ReactElement } from "react";
import { validateMoney } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";
import { caretPosition, completeMoneyInput, maskMoneyInput } from "@/lib/currency-input";

/**
 * Regra de validação do campo (Valor em reais positivo), vinda de `@pilla/schemas`: use em `register(campo, moneyRule)`.
 * O react-hook-form (mode "onTouched") revalida no blur e limpa o erro assim que o valor fica válido.
 */
export const moneyRule = { validate: validateMoney };

export interface MoneyFieldProps extends Omit<ComponentProps<"input">, "id" | "type" | "inputMode"> {
  readonly id: string;
  readonly label: string;
  readonly error?: string | undefined;
  readonly description?: string | undefined;
}

/**
 * Completa as casas do campo ("1.000,5" vira "1.000,50") e avisa o formulário pelo evento de input. Usado no blur e
 * no Enter, para que o valor enviado nunca fique sem as casas ou com vírgula final.
 */
function completeField(input: HTMLInputElement): void {
  const completed = completeMoneyInput(input.value);
  if (input.value === completed) return;
  // Setter nativo (bypassa o rastreador de valor do React) para o React enxergar a troca no evento de input.
  Reflect.set(HTMLInputElement.prototype, "value", completed, input);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/**
 * Valor em reais positivo com máscara enquanto digita (reais com milhar; vírgula inicia os centavos; completa as casas
 * no blur e no Enter, ver `lib/currency-input.ts`). O texto segue para a API como antes, pelo `parseReais` de cada
 * formulário. Fino sobre `FormField` + `Input`; `onChange`, `onBlur`, `onKeyDown` e `ref` vão para o input.
 */
export function MoneyField({
  id,
  label,
  error,
  description,
  onChange,
  onBlur,
  onKeyDown,
  ...input
}: MoneyFieldProps): ReactElement {
  return (
    <FormField id={id} label={label} error={error} {...(description ? { description } : {})}>
      <Input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        {...input}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          // Troca o texto antes de avisar o formulário e mantém o cursor depois do mesmo dígito (não vai para o fim).
          const field = event.currentTarget;
          const raw = field.value;
          const masked = maskMoneyInput(raw);
          if (raw !== masked) {
            const caret = caretPosition(raw, field.selectionStart ?? raw.length, masked);
            field.value = masked;
            field.setSelectionRange(caret, caret);
          }
          onChange?.(event);
        }}
        onBlur={(event: FocusEvent<HTMLInputElement>) => {
          completeField(event.currentTarget);
          onBlur?.(event);
        }}
        onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
          // Enter envia o formulário sem passar pelo blur: completa antes, para o envio não levar "1.000," ou "1.000,5".
          if (event.key === "Enter") completeField(event.currentTarget);
          onKeyDown?.(event);
        }}
      />
    </FormField>
  );
}
