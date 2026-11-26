"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { DateField, type DateFieldProps } from "@/components/shared/date-field";
import { firstDueDateSuggestion } from "@/lib/business-days";
import { todayInBrt } from "@/lib/today";

export interface FirstDueDateFieldProps extends DateFieldProps {
  /** recebe a sugestão D+30 (ISO AAAA-MM-DD, recuada para dia útil); o formulário grava com `setValue`. */
  readonly onSuggest: (iso: string) => void;
}

/**
 * 1º vencimento com o atalho "D+30" (DEF-020): `DateField` mais o botão que sugere hoje + 30 dias, recuando para o
 * último dia útil (fim de semana e feriado nacional). Mesmo campo no novo contrato e na simulação (DEF-021).
 * Para o texto acompanhar a sugestão, passe `value` controlado (ex.: `useWatch`).
 */
export const FirstDueDateField = React.forwardRef<HTMLInputElement, FirstDueDateFieldProps>(function FirstDueDateField(
  { onSuggest, ...props },
  ref,
) {
  return (
    <div className="flex items-center gap-2">
      <DateField ref={ref} {...props} />
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          onSuggest(firstDueDateSuggestion(todayInBrt(new Date())));
        }}
      >
        D+30
      </Button>
    </div>
  );
});
