import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, hourInTz, todayInTz } from "../dates";
import { EmailError, sendEmail } from "../email";
import { effectivePlan, planLimits } from "../plans";
import { buildVars, renderEmail } from "../templates";
import type { EmailTemplate, Invoice, PlanId, Profile, ReminderStep, Subscription, TemplateKind } from "../types";
import { planReminders } from "./schedule";

/** Reminders only go out during the business owner's local daytime. */
export const SEND_WINDOW = { fromHour: 8, toHour: 20 };

export interface RunSummary {
  overdueUpdated: number;
  usersChecked: number;
  usersOutsideWindow: number;
  sent: number;
  skipped: number;
  failed: number;
  alreadyClaimed: number;
  errors: string[];
}

type InvoiceRow = Invoice & { client: { name: string; email: string } | null };

const CHUNK = 100;
function chunks<T>(arr: T[], n = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
}

/**
 * The scheduled job. Safe to run as often as you like (hourly is recommended): every send
 * is claimed atomically in the database first, so overlapping or repeated runs cannot
 * produce duplicate emails, and paid/paused invoices are re-checked at claim time.
 */
export async function runReminderJob(db: SupabaseClient, now: Date = new Date()): Promise<RunSummary> {
  const summary: RunSummary = {
    overdueUpdated: 0,
    usersChecked: 0,
    usersOutsideWindow: 0,
    sent: 0,
    skipped: 0,
    failed: 0,
    alreadyClaimed: 0,
    errors: [],
  };

  // 1. Status maintenance for everyone (free plans included).
  const { data: flipped, error: flipErr } = await db.rpc("refresh_overdue_statuses");
  if (flipErr) throw new Error(`refresh_overdue_statuses failed: ${flipErr.message}`);
  summary.overdueUpdated = Number(flipped ?? 0);

  // 2. Users whose plan includes automated reminders.
  const { data: subs, error: subErr } = await db
    .from("subscriptions")
    .select("user_id, plan, status")
    .neq("plan", "free");
  if (subErr) throw new Error(`loading subscriptions failed: ${subErr.message}`);
  const eligible = (subs as Pick<Subscription, "user_id" | "plan" | "status">[])
    .filter((s) => planLimits(effectivePlan(s)).automatedReminders)
    .map((s) => ({ userId: s.user_id, plan: effectivePlan(s) }));

  for (const group of chunks(eligible)) {
    const { data: profiles, error } = await db
      .from("profiles")
      .select("*")
      .in("id", group.map((g) => g.userId))
      .eq("reminders_enabled", true);
    if (error) {
      summary.errors.push(`profiles: ${error.message}`);
      continue;
    }
    for (const profile of profiles as Profile[]) {
      const plan = group.find((g) => g.userId === profile.id)!.plan;
      summary.usersChecked++;
      const hour = hourInTz(profile.timezone, now);
      if (hour < SEND_WINDOW.fromHour || hour >= SEND_WINDOW.toHour) {
        summary.usersOutsideWindow++;
        continue;
      }
      try {
        await processUser(db, profile, plan, now, summary);
      } catch (e) {
        summary.errors.push(`user ${profile.id}: ${(e as Error).message}`);
      }
    }
  }
  return summary;
}

async function processUser(db: SupabaseClient, profile: Profile, plan: PlanId, now: Date, summary: RunSummary) {
  const today = todayInTz(profile.timezone, now);

  const [{ data: steps, error: e1 }, { data: templates, error: e2 }, { data: invoices, error: e3 }] = await Promise.all([
    db.from("reminder_steps").select("*").eq("user_id", profile.id).eq("enabled", true),
    db.from("email_templates").select("*").eq("user_id", profile.id),
    db
      .from("invoices")
      .select("*, client:clients(name, email)")
      .eq("user_id", profile.id)
      .neq("status", "paid")
      .eq("reminders_paused", false)
      .eq("is_sample", false)
      .lte("due_date", addDays(today, 30)), // earliest possible step is 30 days before due
  ]);
  if (e1 || e2 || e3) throw new Error((e1 ?? e2 ?? e3)!.message);
  if (!steps?.length || !invoices?.length) return;

  const tplByKind = new Map((templates as EmailTemplate[]).map((t) => [t.kind, t]));
  const invList = invoices as InvoiceRow[];

  // Which steps have already been handled (sent / sending / failed / skipped) per invoice.
  const handled = new Map<string, Set<string>>();
  for (const ids of chunks(invList.map((i) => i.id))) {
    const { data: logs, error } = await db
      .from("reminder_logs")
      .select("invoice_id, step_id, status, attempts")
      .in("invoice_id", ids)
      .not("step_id", "is", null);
    if (error) throw new Error(error.message);
    for (const l of logs as { invoice_id: string; step_id: string; status: string; attempts: number }[]) {
      // failed sends with attempts left are not "handled": claim_reminder decides whether to retry
      if (l.status === "failed" && l.attempts < 3) continue;
      if (!handled.has(l.invoice_id)) handled.set(l.invoice_id, new Set());
      handled.get(l.invoice_id)!.add(l.step_id);
    }
  }

  const branding = planLimits(plan).customBranding;

  for (const inv of invList) {
    if (!inv.client?.email) continue;
    const decision = planReminders({
      steps: steps as ReminderStep[],
      invoice: {
        due_date: inv.due_date,
        status: inv.status,
        reminders_paused: inv.reminders_paused,
        is_sample: inv.is_sample,
        created_on: todayInTz(profile.timezone, new Date(inv.created_at)),
      },
      handledStepIds: handled.get(inv.id) ?? new Set(),
      today,
    });

    for (const s of decision.skip) {
      const { error } = await db.rpc("skip_reminder", {
        p_invoice_id: inv.id,
        p_step_id: s.step.id,
        p_template_kind: s.step.template_kind,
        p_scheduled_for: s.sendOn,
      });
      if (error) summary.errors.push(`skip ${inv.id}: ${error.message}`);
      else summary.skipped++;
    }

    if (!decision.send) continue;
    const tpl = tplByKind.get(decision.send.step.template_kind as TemplateKind);
    if (!tpl) continue;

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

    const result = await claimAndSend(db, {
      invoiceId: inv.id,
      stepId: decision.send.step.id,
      trigger: "auto",
      templateKind: decision.send.step.template_kind,
      scheduledFor: today,
      to: inv.client.email,
      email,
      fromName: profile.business_name || "PayFollow",
      replyTo: profile.reply_to_email || profile.email,
    });
    if (result === "sent") summary.sent++;
    else if (result === "failed") summary.failed++;
    else summary.alreadyClaimed++;
  }
}

export interface SendRequest {
  invoiceId: string;
  stepId: string | null;
  trigger: "auto" | "manual";
  templateKind: string;
  scheduledFor: string;
  to: string;
  email: { subject: string; html: string; text: string };
  fromName: string;
  replyTo: string | null;
}

/**
 * Claims the send in the database, sends it, and records the outcome.
 * Returns "not_claimed" when another run already owns it, the invoice was paid, or it was paused.
 */
export async function claimAndSend(db: SupabaseClient, req: SendRequest): Promise<"sent" | "failed" | "not_claimed"> {
  const { data: logId, error } = await db.rpc("claim_reminder", {
    p_invoice_id: req.invoiceId,
    p_step_id: req.stepId,
    p_trigger: req.trigger,
    p_template_kind: req.templateKind,
    p_scheduled_for: req.scheduledFor,
    p_to_email: req.to,
    p_subject: req.email.subject,
  });
  if (error) throw new Error(`claim_reminder failed: ${error.message}`);
  if (!logId) return "not_claimed";

  try {
    const res = await sendEmail({
      to: req.to,
      subject: req.email.subject,
      html: req.email.html,
      text: req.email.text,
      fromName: req.fromName,
      replyTo: req.replyTo,
      idempotencyKey: `reminder-${logId}`,
    });
    await db
      .from("reminder_logs")
      .update({ status: "sent", sent_at: new Date().toISOString(), provider_message_id: res.id, error: null })
      .eq("id", logId);
    return "sent";
  } catch (e) {
    const message = e instanceof EmailError ? e.message : `Unexpected error: ${(e as Error).message}`;
    await db.from("reminder_logs").update({ status: "failed", error: message.slice(0, 500) }).eq("id", logId);
    return "failed";
  }
}
