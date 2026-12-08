import Image from "next/image";
import type { ReactElement } from "react";
import { cn } from "@/lib/utils";

export type PillaLogoProps = {
  /** Lado do ícone em pixels (quadrado). */
  readonly size?: number;
  readonly className?: string;
  /**
   * Sem texto alternativo quando o nome "pilla" já aparece ao lado (evita o nome lido duas vezes).
   * Use `false` só quando o ícone é o único rótulo da marca.
   */
  readonly decorative?: boolean;
};

/** Ícone da marca pilla. Usa o mesmo arquivo do favicon (app/icon.svg), então muda em um lugar só. */
export function PillaLogo({ size = 32, className, decorative = true }: PillaLogoProps): ReactElement {
  return (
    <Image
      src="/icon.svg"
      width={size}
      height={size}
      unoptimized
      alt={decorative ? "" : "pilla"}
      aria-hidden={decorative ? true : undefined}
      className={cn("shrink-0", className)}
    />
  );
}
