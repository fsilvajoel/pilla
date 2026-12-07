const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-([0-9a-f]{12})$/i;

/** txid da cobrança: "PL" + 12 hexadecimais maiúsculos finais do uuid (E18 D4, ADR-0018). Erro se não for uuid. */
export function txidFromUuid(uuid: string): string {
  const match = UUID.exec(uuid);
  if (match?.[1] === undefined) throw new Error("txid requires a uuid");
  return `PL${match[1].toUpperCase()}`;
}
