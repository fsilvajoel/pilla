import type { ComponentProps, ReactElement } from "react";
import { validateMoney } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";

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
 * Valor em reais positivo. Fino sobre `FormField` + `Input`: texto com teclado decimal; `onChange`, `onBlur` e `ref`
 * (do `register` ou controlados) vão direto para o input.
 */
export function MoneyField({ id, label, error, description, ...input }: MoneyFieldProps): ReactElement {
  return (
    <FormField id={id} label={label} error={error} {...(description ? { description } : {})}>
      <Input type="text" inputMode="decimal" {...input} />
    </FormField>
  );
}
