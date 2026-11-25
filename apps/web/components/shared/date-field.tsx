"use client";

import * as React from "react";
import { CalendarIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { brToIso, dateToIso, isoToBr, isoToDate, maskDateInput } from "@/lib/date-input";
import { cn } from "@/lib/utils";

type HiddenInputProps = Omit<
  React.ComponentProps<"input">,
  "type" | "value" | "defaultValue" | "min" | "max" | "className" | "placeholder"
>;

export interface DateFieldProps extends HiddenInputProps {
  /** ISO AAAA-MM-DD inicial (não controlado). */
  defaultValue?: string | undefined;
  /** ISO AAAA-MM-DD (controlado); onChange recebe o evento do hidden, com `target.value` ISO. */
  value?: string | undefined;
  /** ISO AAAA-MM-DD mínima aceita. */
  min?: string | number | undefined;
  /** ISO AAAA-MM-DD máxima aceita. */
  max?: string | number | undefined;
  className?: string | undefined;
}

/**
 * Campo de data único da UI (DEF-016): digitação mascarada DD/MM/AAAA + calendário em popover.
 * O valor do formulário é um input oculto (type text com atributo hidden: o React não dispara onChange em type="hidden") com `name`, sempre ISO AAAA-MM-DD (ou vazio), e aceita
 * `{...register("campo")}` do react-hook-form (onChange/onBlur/ref vão para o hidden).
 */
export const DateField = React.forwardRef<HTMLInputElement, DateFieldProps>(function DateField(
  {
    defaultValue = "",
    value,
    min: minProp,
    max: maxProp,
    className,
    id,
    required,
    disabled,
    onChange,
    "aria-invalid": ariaInvalid,
    "aria-describedby": ariaDescribedBy,
    ...rest
  },
  ref,
) {
  const min = minProp === undefined ? undefined : String(minProp);
  const max = maxProp === undefined ? undefined : String(maxProp);
  const hiddenRef = React.useRef<HTMLInputElement | null>(null);
  const [text, setText] = React.useState<string>(isoToBr(value ?? defaultValue));
  const [open, setOpen] = React.useState<boolean>(false);

  const setRefs = React.useCallback(
    (node: HTMLInputElement | null): void => {
      hiddenRef.current = node;
      if (typeof ref === "function") ref(node);
      else if (ref) ref.current = node;
    },
    [ref],
  );

  const inRange = React.useCallback(
    (iso: string): boolean => (min === undefined || iso >= min) && (max === undefined || iso <= max),
    [min, max],
  );

  // Escreve o ISO no hidden e dispara "input" para o onChange do react-hook-form enxergar.
  function commit(iso: string): void {
    const node = hiddenRef.current;
    if (!node || node.value === iso) return;
    const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
    descriptor?.set?.call(node, iso);
    node.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function handleText(raw: string): void {
    const masked = maskDateInput(raw);
    setText(masked);
    const iso = brToIso(masked);
    commit(iso !== null && inRange(iso) ? iso : "");
  }

  const iso = brToIso(text);

  // Valor controlado alterado de fora (ex.: limpar o formulário): reflete no texto.
  const [seenValue, setSeenValue] = React.useState<string | undefined>(value);
  if (value !== seenValue) {
    setSeenValue(value);
    if (value !== undefined && value !== (iso ?? "")) setText(isoToBr(value));
  }

  // Valor escrito por fora no hidden (defaultValues/reset do react-hook-form): reflete no texto.
  React.useEffect(() => {
    const current = hiddenRef.current?.value ?? "";
    if (current !== "" && current !== iso) setText(isoToBr(current));
  }, [iso, value]);

  const invalid = text.length === 10 && (iso === null || !inRange(iso));
  const selected = iso !== null ? isoToDate(iso) : undefined;

  return (
    <div className={cn("flex items-center gap-1", className)}>
      <Input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="DD/MM/AAAA"
        maxLength={10}
        value={text}
        disabled={disabled}
        required={required}
        aria-invalid={invalid || ariaInvalid || undefined}
        aria-describedby={ariaDescribedBy}
        onChange={(event) => {
          handleText(event.target.value);
        }}
      />
      <input
        type="text"
        hidden
        tabIndex={-1}
        aria-hidden="true"
        ref={setRefs}
        {...(value !== undefined ? { value } : { defaultValue: iso !== null && inRange(iso) ? iso : "" })}
        onChange={onChange}
        {...rest}
      />
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="icon" disabled={disabled} aria-label="Abrir calendário">
            <CalendarIcon />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-auto p-0">
          <Calendar
            mode="single"
            selected={selected}
            {...(selected ? { defaultMonth: selected } : {})}
            onSelect={(date) => {
              if (!date) return;
              const picked = dateToIso(date);
              setText(isoToBr(picked));
              commit(picked);
              setOpen(false);
            }}
            disabled={(date) => !inRange(dateToIso(date))}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
});
