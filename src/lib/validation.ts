import { z } from "zod";
import { isIsoDate, isValidTimeZone } from "./dates";
import { TEMPLATE_KINDS } from "./types";

const trimmed = (max: number) => z.string().trim().max(max);
const optionalText = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : null));
const isoDate = z.string().trim().refine(isIsoDate, "Enter a valid date");
const currency = z.string().trim().toUpperCase().regex(/^[A-Z]{3}$/, "Use a 3-letter currency code");
/**
 * Accepts "1250", "1250.5", "1,250.50" and European "1.250,50" / "1250,5".
 * The last "." or "," followed by 1-2 digits is the decimal separator; other separators are
 * thousands separators.
 */
export function normalizeAmount(input: string): string {
  const v = input.replace(/[\s\u00a0'€$£]/g, "");
  const m = v.match(/^(.*)[.,](\d{1,2})$/);
  if (m) return `${m[1].replace(/[.,]/g, "")}.${m[2]}`;
  return v.replace(/,/g, "").replace(/\.(?=\d{3}(\D|$))/g, "");
}

const money = z
  .string()
  .trim()
  .transform(normalizeAmount)
  .pipe(
    z
      .string()
      .regex(/^\d+(\.\d{1,2})?$/, "Enter an amount like 1250 or 1250.50")
      .transform(Number)
      .refine((n) => n > 0, "Amount must be greater than zero")
      .refine((n) => n < 1_000_000_000, "Amount is too large"),
  );
export const email = z.string().trim().toLowerCase().email("Enter a valid email address").max(254);

export const clientSchema = z.object({
  name: trimmed(160).min(1, "Client name is required"),
  email,
  company: optionalText(160),
  notes: optionalText(2000),
});

export const invoiceSchema = z
  .object({
    invoice_number: trimmed(60).min(1, "Invoice number is required"),
    client_id: z.string().trim().optional(),
    new_client_name: z.string().trim().max(160).optional(),
    new_client_email: z.string().trim().max(254).optional(),
    amount: money,
    currency,
    issue_date: isoDate,
    due_date: isoDate,
    notes: optionalText(4000),
  })
  .superRefine((v, ctx) => {
    if (v.due_date < v.issue_date) {
      ctx.addIssue({ code: "custom", path: ["due_date"], message: "Due date can't be before the issue date" });
    }
    if (!v.client_id || v.client_id === "new") {
      if (!v.new_client_name) ctx.addIssue({ code: "custom", path: ["new_client_name"], message: "Client name is required" });
      if (!email.safeParse(v.new_client_email ?? "").success)
        ctx.addIssue({ code: "custom", path: ["new_client_email"], message: "Enter a valid email address" });
    } else if (!z.uuid().safeParse(v.client_id).success) {
      ctx.addIssue({ code: "custom", path: ["client_id"], message: "Choose a client" });
    }
  });

export const paymentSchema = z.object({
  amount: money,
  paid_on: isoDate,
  method: optionalText(60),
  note: optionalText(500),
});

export const profileSchema = z.object({
  full_name: trimmed(120),
  business_name: trimmed(120).min(1, "Business name is required — it appears in your reminder emails"),
  reply_to_email: z
    .string()
    .trim()
    .max(254)
    .optional()
    .transform((v) => (v ? v : null))
    .refine((v) => v === null || email.safeParse(v).success, "Enter a valid email address"),
  default_currency: currency,
  timezone: z.string().trim().refine(isValidTimeZone, "Choose a valid timezone"),
  payment_instructions: trimmed(2000),
  brand_color: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #2563eb").optional(),
});

export const templateSchema = z.object({
  kind: z.enum(TEMPLATE_KINDS as [string, ...string[]]),
  subject: trimmed(200).min(1, "Subject is required"),
  body: trimmed(5000).min(1, "Message is required"),
});

export const stepSchema = z.object({
  template_kind: z.enum(TEMPLATE_KINDS as [string, ...string[]]),
  offset_days: z.coerce.number().int("Whole days only").min(-30, "At most 30 days before").max(120, "At most 120 days after"),
});

export const signupSchema = z.object({
  full_name: trimmed(120).min(1, "Your name is required"),
  business_name: trimmed(120).min(1, "Business name is required"),
  email,
  password: z.string().min(8, "Use at least 8 characters").max(72),
});

export const loginSchema = z.object({
  email,
  password: z.string().min(1, "Enter your password"),
});

export function fieldErrors(error: z.ZodError) {
  return z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
}

/** Turns a Postgres/PostgREST error into a message a user can act on. */
export function friendlyDbError(err: { message?: string; code?: string } | null | undefined): string {
  const msg = err?.message ?? "";
  if (msg.includes("PLAN_LIMIT")) return msg.replace(/^.*PLAN_LIMIT:\s*/, "");
  if (msg.includes("OVERPAYMENT")) return msg.replace(/^.*OVERPAYMENT:\s*/, "");
  if (msg.includes("already paid")) return "The amount can't be lower than what has already been paid.";
  if (err?.code === "23505" && msg.includes("invoice_number")) return "You already have an invoice with this number.";
  if (err?.code === "23505" && msg.includes("offset_days")) return "There is already a reminder on that day.";
  if (err?.code === "23503" && msg.includes("invoices_client_fk")) return "This client still has invoices. Delete or reassign those first.";
  if (err?.code === "23514") return "Some values are not valid. Please check the form.";
  return "Something went wrong. Please try again.";
}
