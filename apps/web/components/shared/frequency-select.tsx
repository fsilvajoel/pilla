"use client";

import * as React from "react";
import type { FrequencyPreset } from "@/lib/simulation";
import { cn } from "@/lib/utils";

export const FREQUENCY_OPTIONS: readonly { readonly value: FrequencyPreset; readonly label: string }[] = [
  { value: "WEEKLY", label: "Semanal" },
  { value: "BIWEEKLY", label: "Quinzenal" },
  { value: "MONTHLY", label: "Mensal" },
  { value: "BIMONTHLY", label: "Bimestral" },
];

/** Periodicidade do contrato: o mesmo select na simulação, no novo contrato e na edição (aceita `register`). */
export const FrequencySelect = React.forwardRef<HTMLSelectElement, React.ComponentProps<"select">>(
  function FrequencySelect({ className, ...props }, ref) {
    return (
      <select
        ref={ref}
        className={cn("h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm", className)}
        {...props}
      >
        {FREQUENCY_OPTIONS.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    );
  },
);
