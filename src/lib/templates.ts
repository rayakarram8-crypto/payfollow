import { diffDays, formatDate } from "./dates";
import { formatMoney, round2 } from "./money";
import type { TemplateKind } from "./types";

export const PLACEHOLDERS = [
  { key: "client_name", label: "Client name", example: "Sofia Martins" },
  { key: "invoice_number", label: "Invoice number", example: "INV-1042" },
  { key: "amount_due", label: "Amount due", example: "€1,250.00" },
  { key: "due_date", label: "Due date", example: "15 Jan 2027" },
  { key: "days_overdue", label: "Days overdue", example: "3" },
  { key: "business_name", label: "Your business name", example: "Studio North" },
  { key: "payment_instructions", label: "Payment instructions", example: "IBAN NL00 BANK 0123 4567 89" },
] as const;

export type PlaceholderKey = (typeof PLACEHOLDERS)[number]["key"];
export type TemplateVars = Record<PlaceholderKey, string>;

export const TEMPLATE_META: Record<TemplateKind, { label: string; description: string }> = {
  friendly: { label: "Friendly reminder", description: "Sent before the due date" },
  due_today: { label: "Payment due today", description: "Sent on the due date" },
  overdue_1: { label: "First overdue notice", description: "Shortly after the due date" },
  overdue_2: { label: "Second overdue notice", description: "A firmer follow-up" },
  final: { label: "Final reminder", description: "The last automated reminder" },
};

const TOKEN = /\{\{\s*([a-z_]+)\s*\}\}/g;
const KNOWN = new Set<string>(PLACEHOLDERS.map((p) => p.key));

/** Returns placeholders used in the text that PayFollow does not know about. */
export function unknownPlaceholders(text: string): string[] {
  const bad = new Set<string>();
  for (const m of text.matchAll(TOKEN)) if (!KNOWN.has(m[1])) bad.add(m[1]);
  return [...bad];
}

export function fillPlaceholders(text: string, vars: TemplateVars): string {
  return text.replace(TOKEN, (whole, key: string) => (KNOWN.has(key) ? vars[key as PlaceholderKey] : whole));
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export interface VarsInput {
  clientName: string;
  invoiceNumber: string;
  amount: number;
  amountPaid: number;
  currency: string;
  dueDate: string;
  businessName: string;
  paymentInstructions: string;
  today: string;
}

export function buildVars(i: VarsInput): TemplateVars {
  const overdue = Math.max(0, diffDays(i.dueDate, i.today));
  return {
    client_name: i.clientName,
    invoice_number: i.invoiceNumber,
    amount_due: formatMoney(round2(i.amount - i.amountPaid), i.currency),
    due_date: formatDate(i.dueDate),
    days_overdue: String(overdue),
    business_name: i.businessName || "Our team",
    payment_instructions: i.paymentInstructions || "",
  };
}

export interface RenderedEmail {
  subject: string;
  text: string;
  html: string;
}

export function renderEmail(
  tpl: { subject: string; body: string },
  vars: TemplateVars,
  opts: { brandColor?: string; showPoweredBy?: boolean } = {},
): RenderedEmail {
  const subject = fillPlaceholders(tpl.subject, vars).replace(/[\r\n]+/g, " ").trim().slice(0, 250);
  // collapse blank lines left behind by empty placeholders (e.g. no payment instructions)
  const text = fillPlaceholders(tpl.body, vars).replace(/\n{3,}/g, "\n\n").trim();
  const color = /^#[0-9a-fA-F]{6}$/.test(opts.brandColor ?? "") ? opts.brandColor! : "#2563eb";

  const paragraphs = text
    .split(/\n{2,}/)
    .map((p) => `<p style="margin:0 0 16px;line-height:1.6">${escapeHtml(p).replace(/\n/g, "<br>")}</p>`)
    .join("");

  const footer = opts.showPoweredBy === false
    ? ""
    : `<p style="margin:24px 0 0;font-size:12px;color:#8792a2">Sent with PayFollow on behalf of ${escapeHtml(vars.business_name)}.</p>`;

  const html = `<!doctype html><html><body style="margin:0;padding:0;background:#f6f8fb">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f6f8fb;padding:32px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:12px;border:1px solid #e6ebf1;overflow:hidden">
<tr><td style="height:4px;background:${color}"></td></tr>
<tr><td style="padding:32px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;color:#0f1b3d">
<p style="margin:0 0 20px;font-weight:600;font-size:16px">${escapeHtml(vars.business_name)}</p>
${paragraphs}
<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 0;width:100%;background:#f6f8fb;border-radius:8px"><tr><td style="padding:16px;font-size:14px;color:#425466">
Invoice <strong style="color:#0f1b3d">${escapeHtml(vars.invoice_number)}</strong> · Amount due <strong style="color:#0f1b3d">${escapeHtml(vars.amount_due)}</strong> · Due ${escapeHtml(vars.due_date)}
</td></tr></table>
${footer}
</td></tr></table>
</td></tr></table></body></html>`;

  return { subject, text, html };
}

export const SAMPLE_VARS: TemplateVars = Object.fromEntries(PLACEHOLDERS.map((p) => [p.key, p.example])) as TemplateVars;
