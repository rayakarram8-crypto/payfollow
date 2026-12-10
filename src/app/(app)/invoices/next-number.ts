/** Suggests the next invoice number based on the user's existing numbering. */
export function suggestInvoiceNumber(existing: string[]): string {
  let best: { prefix: string; n: number; width: number } | null = null;
  for (const num of existing) {
    const m = num.match(/^(.*?)(\d+)$/);
    if (!m || m[1].startsWith("DEMO")) continue;
    const n = Number(m[2]);
    if (!best || n > best.n) best = { prefix: m[1], n, width: m[2].length };
  }
  if (!best) return `INV-${String(existing.filter((e) => !e.startsWith("DEMO")).length + 1).padStart(4, "0")}`;
  let candidate = "";
  for (let k = best.n + 1; ; k++) {
    candidate = `${best.prefix}${String(k).padStart(best.width, "0")}`;
    if (!existing.includes(candidate)) return candidate;
  }
}
