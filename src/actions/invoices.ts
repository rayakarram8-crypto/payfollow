"use server";

import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getActionContext } from "@/lib/auth";
import { todayInTz } from "@/lib/dates";
import { round2 } from "@/lib/money";
import { effectivePlan, planLimits } from "@/lib/plans";
import { claimAndSend } from "@/lib/reminders/process";
import { createAdminClient } from "@/lib/supabase/admin";
import { buildVars, renderEmail } from "@/lib/templates";
import type { ActionState, EmailTemplate, Invoice, Profile, Subscription } from "@/lib/types";
import { TEMPLATE_KINDS } from "@/lib/types";
import { fieldErrors, friendlyDbError, invoiceSchema, paymentSchema } from "@/lib/validation";
import { refreshAll, SESSION_EXPIRED } from "./util";

const MAX_PDF = 10 * 1024 * 1024;
const BUCKET = "invoice-pdfs";
const uuid = z.uuid();

async function validatePdf(file: File | null): Promise<{ file: File | null; error?: string }> {
  if (!file || file.size === 0) return { file: null };
  if (file.size > MAX_PDF) return { file: null, error: "PDF must be 10 MB or smaller" };
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  const isPdf = String.fromCharCode(...head) === "%PDF-";
  if (!isPdf) return { file: null, error: "Upload a PDF file" };
  return { file };
}

export async function saveInvoice(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const { supabase, userId } = ctx;

  const id = formData.get("id");
  const editing = typeof id === "string" && id.length > 0;
  if (editing && !uuid.safeParse(id).success) return { error: "Invoice not found." };

  const raw = Object.fromEntries([...formData.entries()].filter(([, v]) => typeof v === "string"));
  const parsed = invoiceSchema.safeParse(raw);
  const pdf = await validatePdf(formData.get("pdf") as File | null);
  if (!parsed.success || pdf.error) {
    return {
      error: "Please fix the highlighted fields.",
      fieldErrors: { ...(parsed.success ? {} : fieldErrors(parsed.error)), ...(pdf.error ? { pdf: [pdf.error] } : {}) },
    };
  }
  const v = parsed.data;

  // Resolve (or create) the client.
  let clientId = v.client_id && v.client_id !== "new" ? v.client_id : null;
  if (!clientId) {
    const { data: c, error } = await supabase
      .from("clients")
      .insert({ user_id: userId, name: v.new_client_name, email: v.new_client_email!.toLowerCase() })
      .select("id")
      .single();
    if (error) return { error: friendlyDbError(error) };
    clientId = c.id;
  }

  const row = {
    user_id: userId,
    client_id: clientId,
    invoice_number: v.invoice_number,
    amount: v.amount,
    currency: v.currency,
    issue_date: v.issue_date,
    due_date: v.due_date,
    notes: v.notes,
  };

  let invoiceId: string;
  if (editing) {
    const { data, error } = await supabase.from("invoices").update(row).eq("id", id).select("id").maybeSingle();
    if (error) return { error: friendlyDbError(error) };
    if (!data) return { error: "Invoice not found." };
    invoiceId = data.id;
  } else {
    const { data, error } = await supabase.from("invoices").insert(row).select("id").single();
    if (error) return { error: friendlyDbError(error) };
    invoiceId = data.id;
  }

  if (pdf.file) {
    const path = `${userId}/${invoiceId}/${randomUUID()}.pdf`;
    const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, pdf.file, { contentType: "application/pdf", upsert: false });
    if (upErr) {
      refreshAll();
      return { error: "The invoice was saved, but the PDF upload failed. Try attaching it again from the edit page." };
    }
    const { data: prev } = await supabase.from("invoices").select("pdf_path").eq("id", invoiceId).single();
    await supabase.from("invoices").update({ pdf_path: path }).eq("id", invoiceId);
    if (prev?.pdf_path) await supabase.storage.from(BUCKET).remove([prev.pdf_path]);
  }

  refreshAll();
  redirect(`/invoices/${invoiceId}${editing ? "" : "?created=1"}`);
}

export async function removeInvoicePdf(formData: FormData) {
  const ctx = await getActionContext();
  if (!ctx) return;
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) return;
  const { data } = await ctx.supabase.from("invoices").select("pdf_path").eq("id", id).maybeSingle();
  if (data?.pdf_path) {
    await ctx.supabase.storage.from(BUCKET).remove([data.pdf_path]);
    await ctx.supabase.from("invoices").update({ pdf_path: null }).eq("id", id);
  }
  refreshAll();
}

export async function deleteInvoice(formData: FormData) {
  const ctx = await getActionContext();
  if (!ctx) redirect("/login");
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) redirect("/invoices");
  const { data } = await ctx.supabase.from("invoices").select("pdf_path").eq("id", id).maybeSingle();
  const { error } = await ctx.supabase.from("invoices").delete().eq("id", id);
  if (!error && data?.pdf_path) await ctx.supabase.storage.from(BUCKET).remove([data.pdf_path]);
  refreshAll();
  redirect("/invoices?deleted=1");
}

export async function recordPayment(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const invoiceId = String(formData.get("invoice_id"));
  if (!uuid.safeParse(invoiceId).success) return { error: "Invoice not found." };
  const parsed = paymentSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const { error } = await ctx.supabase.from("payments").insert({ ...parsed.data, invoice_id: invoiceId, user_id: ctx.userId });
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  return { ok: true, message: "Payment recorded." };
}

/** Records a payment for the full remaining balance, dated today. */
export async function markInvoicePaid(formData: FormData) {
  const ctx = await getActionContext();
  if (!ctx) return;
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) return;
  const [{ data: inv }, { data: profile }] = await Promise.all([
    ctx.supabase.from("invoices").select("amount, amount_paid, status").eq("id", id).maybeSingle(),
    ctx.supabase.from("profiles").select("timezone").eq("id", ctx.userId).single(),
  ]);
  if (!inv || inv.status === "paid") return;
  const remaining = round2(Number(inv.amount) - Number(inv.amount_paid));
  if (remaining > 0) {
    await ctx.supabase.from("payments").insert({
      user_id: ctx.userId,
      invoice_id: id,
      amount: remaining,
      paid_on: todayInTz(profile?.timezone ?? "UTC"),
      method: "Marked as paid",
    });
  }
  refreshAll();
}

export async function deletePayment(formData: FormData) {
  const ctx = await getActionContext();
  if (!ctx) return;
  const id = String(formData.get("payment_id"));
  if (!uuid.safeParse(id).success) return;
  await ctx.supabase.from("payments").delete().eq("id", id);
  refreshAll();
}

export async function setRemindersPaused(formData: FormData) {
  const ctx = await getActionContext();
  if (!ctx) return;
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) return;
  const paused = formData.get("paused") === "true";
  await ctx.supabase.from("invoices").update({ reminders_paused: paused }).eq("id", id);
  refreshAll();
}

export async function sendManualReminder(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const id = String(formData.get("id"));
  const kind = String(formData.get("kind"));
  if (!uuid.safeParse(id).success || !TEMPLATE_KINDS.includes(kind as never)) return { error: "Invalid request." };

  // Everything is read with the user's own client, so RLS guarantees ownership.
  const [{ data: inv }, { data: profile }, { data: tpl }, { data: sub }] = await Promise.all([
    ctx.supabase.from("invoices").select("*, client:clients(name, email)").eq("id", id).maybeSingle<Invoice & { client: { name: string; email: string } | null }>(),
    ctx.supabase.from("profiles").select("*").eq("id", ctx.userId).single<Profile>(),
    ctx.supabase.from("email_templates").select("*").eq("kind", kind).maybeSingle<EmailTemplate>(),
    ctx.supabase.from("subscriptions").select("plan, status").eq("user_id", ctx.userId).maybeSingle<Pick<Subscription, "plan" | "status">>(),
  ]);
  if (!inv || !profile || !tpl) return { error: "Invoice not found." };
  if (inv.status === "paid") return { error: "This invoice is already paid — no reminder needed." };
  if (inv.is_sample) return { error: "This is sample data, so no email was sent. Reminders work on your real invoices." };
  if (!inv.client?.email) return { error: "This client has no email address." };

  const today = todayInTz(profile.timezone);
  const branding = planLimits(effectivePlan(sub)).customBranding;
  const email = renderEmail(
    tpl,
    buildVars({
      clientName: inv.client.name,
      invoiceNumber: inv.invoice_number,
      amount: Number(inv.amount),
      amountPaid: Number(inv.amount_paid),
      currency: inv.currency,
      dueDate: inv.due_date,
      businessName: profile.business_name,
      paymentInstructions: profile.payment_instructions,
      today,
    }),
    { brandColor: branding ? profile.brand_color : undefined, showPoweredBy: !branding },
  );

  try {
    const result = await claimAndSend(createAdminClient(), {
      invoiceId: inv.id,
      stepId: null,
      trigger: "manual",
      templateKind: kind,
      scheduledFor: today,
      to: inv.client.email,
      email,
      fromName: profile.business_name || "PayFollow",
      replyTo: profile.reply_to_email || profile.email,
    });
    refreshAll();
    if (result === "sent") return { ok: true, message: `Reminder sent to ${inv.client.email}.` };
    if (result === "failed") return { error: "The email could not be sent. Check the reminder history below for details." };
    return { error: "A reminder for this invoice was already sent today. To avoid spamming your client, you can send another tomorrow." };
  } catch {
    return { error: "Something went wrong while sending. Please try again." };
  }
}
