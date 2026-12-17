import type { ReactElement } from "react";
import { FormField } from "@/components/shared/form-field";
import { Input } from "@/components/ui/input";

export const PASSWORD_MISMATCH = "A confirmação de senha não confere.";

/** Senha e confirmação (RF-85, RF-88). */
export function PasswordFields(): ReactElement {
  return (
    <>
      <FormField id="password" label="Senha">
        <Input name="password" type="password" autoComplete="new-password" required minLength={6} maxLength={200} />
      </FormField>
      <FormField id="confirmPassword" label="Confirme a senha">
        <Input name="confirmPassword" type="password" autoComplete="new-password" required minLength={6} />
      </FormField>
    </>
  );
}
