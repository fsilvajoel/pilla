import type { ComponentProps, ReactElement } from "react";
import { validateRate } from "@pilla/schemas";
import { FormField } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";

/**
 * Regra de validação do campo (Taxa em % (0 a 99,99, até duas casas)), vinda de `@pilla/schemas`: use em `register(campo, rateRule)`.
 * O react-hook-form (mode "onTouched") revalida no blur e limpa o erro assim que o valor fica válido.
 */
export const rateRule = { validate: validateRate };

export interface RateFieldProps extends Omit<ComponentProps<"input">, "id" | "type" | "inputMode"> {
  readonly id: string;
  readonly label: string;
  readonly error?: string | undefined;
  readonly description?: string | undefined;
}

/**
 * Taxa em % (0 a 99,99, até duas casas). Fino sobre `FormField` + `Input`: texto com teclado decimal; `onChange`, `onBlur` e `ref`
 * (do `register` ou controlados) vão direto para o input.
 */
export function RateField({ id, label, error, description, ...input }: RateFieldProps): ReactElement {
  return (
    <FormField id={id} label={label} error={error} {...(description ? { description } : {})}>
      <Input type="text" inputMode="decimal" {...input} />
    </FormField>
  );
}
