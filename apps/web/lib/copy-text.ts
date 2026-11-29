/** Copia por seleção temporária; serve onde `navigator.clipboard` não existe (por exemplo HTTP sem TLS). */
function copyBySelection(text: string): boolean {
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.setAttribute("aria-hidden", "true");
  field.style.position = "fixed";
  field.style.top = "0";
  field.style.opacity = "0";
  document.body.appendChild(field);
  const active = document.activeElement;
  field.select();
  field.setSelectionRange(0, text.length);
  let copied = false;
  try {
    // `execCommand` está marcado como obsoleto nos tipos, mas é o único recurso sem contexto seguro.
    const exec: unknown = Reflect.get(document, "execCommand");
    copied = typeof exec === "function" && Reflect.apply(exec, document, ["copy"]) === true;
  } catch {
    copied = false;
  }
  field.remove();
  if (active instanceof HTMLElement) active.focus();
  return copied;
}

/** Copia o texto; devolve `true` só se realmente copiou (E18-F04 A1). */
export async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && typeof navigator.clipboard !== "undefined") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Sem permissão ou sem contexto seguro: cai na seleção.
    }
  }
  return copyBySelection(text);
}
