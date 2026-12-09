import type { ChangeEvent, ComponentProps, ReactElement } from "react";
import { validateMoney } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";
import { maskMoneyInput } from "@/lib/currency-input";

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
 * Valor em reais positivo com máscara de moeda enquanto digita (estilo caixa, ver `lib/currency-input.ts`): o campo
 * mostra "1.000,00" e o texto segue para a API como antes, pelo `parseReais` de cada formulário. Fino sobre
 * `FormField` + `Input`; `onChange`, `onBlur` e `ref` (do `register` ou controlados) vão direto para o input.
 */
export function MoneyField({ id, label, error, description, onChange, ...input }: MoneyFieldProps): ReactElement {
  return (
    <FormField id={id} label={label} error={error} {...(description ? { description } : {})}>
      <Input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        {...input}
        onChange={(event: ChangeEvent<HTMLInputElement>) => {
          // Troca o texto antes de avisar o formulário; o navegador põe o cursor no fim quando o valor muda.
          const masked = maskMoneyInput(event.currentTarget.value);
          if (event.currentTarget.value !== masked) event.currentTarget.value = masked;
          onChange?.(event);
        }}
      />
    </FormField>
  );
}
