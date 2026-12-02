import { afterEach, describe, expect, it, vi } from "vitest";
import { copyText } from "./copy-text";

type Copied = { value: string; selected: string; readonly: boolean; hidden: string | null; style: string };

/** Define `document.execCommand` (o jsdom não tem) e guarda o que estava no campo na hora da cópia. */
function stubExecCommand(result: boolean | Error): { commands: string[]; seen: Copied[] } {
  const commands: string[] = [];
  const seen: Copied[] = [];
  Reflect.set(document, "execCommand", (command: string): boolean => {
    commands.push(command);
    const field = document.querySelector("textarea");
    if (field) {
      seen.push({
        value: field.value,
        selected: field.value.slice(field.selectionStart, field.selectionEnd),
        readonly: field.hasAttribute("readonly"),
        hidden: field.getAttribute("aria-hidden"),
        style: `${field.style.position} ${field.style.top} ${field.style.opacity}`,
      });
    }
    if (result instanceof Error) throw result;
    return result;
  });
  return { commands, seen };
}

function stubClipboard(writeText: (text: string) => Promise<void>): void {
  Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } });
}

afterEach(() => {
  // Primeiro: devolve o `navigator` antes de mexer nele.
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "execCommand");
  Reflect.deleteProperty(navigator, "clipboard");
  document.body.replaceChildren();
});

describe("copyText", () => {
  it("uses the clipboard API without touching the selection fallback", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    stubClipboard(writeText);
    const { commands } = stubExecCommand(true);
    await expect(copyText("pix-123")).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith("pix-123");
    expect(commands).toEqual([]);
  });

  it("falls back to selecting a hidden read-only field when there is no clipboard API", async () => {
    const { commands, seen } = stubExecCommand(true);
    await expect(copyText("pix-123")).resolves.toBe(true);
    expect(commands).toEqual(["copy"]);
    expect(seen).toEqual([
      { value: "pix-123", selected: "pix-123", readonly: true, hidden: "true", style: "fixed 0px 0" },
    ]);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("falls back when the clipboard API refuses", async () => {
    stubClipboard(() => Promise.reject(new Error("denied")));
    const { commands } = stubExecCommand(true);
    await expect(copyText("pix-123")).resolves.toBe(true);
    expect(commands).toEqual(["copy"]);
  });

  it("falls back where there is no navigator", async () => {
    vi.stubGlobal("navigator", undefined);
    stubExecCommand(true);
    await expect(copyText("pix-123")).resolves.toBe(true);
  });

  it.each([
    ["the command reports failure", false],
    ["the command throws", new Error("blocked")],
  ])("returns false and removes the field when %s", async (_case, result) => {
    stubExecCommand(result);
    await expect(copyText("pix-123")).resolves.toBe(false);
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("returns false where execCommand does not exist", async () => {
    await expect(copyText("pix-123")).resolves.toBe(false);
  });

  it("gives the focus back to the element that had it", async () => {
    const button = document.createElement("button");
    document.body.appendChild(button);
    button.focus();
    stubExecCommand(true);
    await copyText("pix-123");
    expect(document.activeElement).toBe(button);
  });
});
