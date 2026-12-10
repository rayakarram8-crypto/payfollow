import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteInvoice, deletePayment, markInvoicePaid, removeInvoicePdf, setRemindersPaused } from "@/actions/invoices";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { Alert, Card, CardHeader, cn, LinkButton, SampleBadge, StatusBadge } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { addDays, delayLabel, diffDays, formatDate, plural, relativeDays, todayInTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { num } from "@/lib/queries";
import { describeOffset, nextReminder } from "@/lib/reminders/schedule";
import { balance } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import { buildVars, renderEmail, TEMPLATE_META } from "@/lib/templates";
import type { Client, EmailTemplate, Invoice, Payment, ReminderLog, ReminderStep, TemplateKind } from "@/lib/types";
import { ManualReminder, PaymentForm, type Preview } from "./invoice-actions";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params, searchParams }: PageProps<"/invoices/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  const account = await requireAccount();
  const supabase = await createClient();

  const { data: raw } = await supabase.from("invoices").select("*, client:clients(*)").eq("id", id).maybeSingle<Invoice & { client: Client }>();
  if (!raw) notFound();
  const inv = num(raw);
  const [{ data: payments }, { data: logs }, { data: steps }, { data: templates }] = await Promise.all([
    supabase.from("payments").select("*").eq("invoice_id", id).order("paid_on", { ascending: false }),
    supabase.from("reminder_logs").select("*").eq("invoice_id", id).order("created_at", { ascending: false }),
    supabase.from("reminder_steps").select("*").order("offset_days"),
    supabase.from("email_templates").select("*"),
  ]);

  const today = todayInTz(account.profile.timezone);
  const remaining = balance(inv);
  const lateBy = diffDays(inv.due_date, today);
  const logList = (logs ?? []) as ReminderLog[];
  const stepList = (steps ?? []) as ReminderStep[];
  const handled = new Set(logList.filter((l) => l.step_id && !(l.status === "failed" && l.attempts < 3)).map((l) => l.step_id!));
  const createdOn = todayInTz(account.profile.timezone, new Date(inv.created_at));
  const automation = account.limits.automatedReminders && account.profile.reminders_enabled;
  const next = automation
    ? nextReminder({
        steps: stepList,
        invoice: { ...inv, created_on: createdOn },
        handledStepIds: handled,
        today,
      })
    : null;

  const branding = account.limits.customBranding;
  const vars = buildVars({
    clientName: inv.client.name,
    invoiceNumber: inv.invoice_number,
    amount: inv.amount,
    amountPaid: inv.amount_paid,
    currency: inv.currency,
    dueDate: inv.due_date,
    businessName: account.profile.business_name,
    paymentInstructions: account.profile.payment_instructions,
    today,
  });
  const previews: Preview[] = ((templates ?? []) as EmailTemplate[])
    .sort((a, b) => Object.keys(TEMPLATE_META).indexOf(a.kind) - Object.keys(TEMPLATE_META).indexOf(b.kind))
    .map((t) => {
      const r = renderEmail(t, vars, { brandColor: branding ? account.profile.brand_color : undefined, showPoweredBy: !branding });
      return { kind: t.kind, label: TEMPLATE_META[t.kind].label, subject: r.subject, html: r.html };
    });
  const defaultKind: TemplateKind = lateBy > 10 ? "overdue_2" : lateBy > 0 ? "overdue_1" : lateBy === 0 ? "due_today" : "friendly";
  const sentToday = logList.some((l) => l.scheduled_for === today && (l.status === "sent" || l.status === "sending"));

  return (
    <>
      <div className="mb-6">
        <Link href="/invoices" className="text-sm text-ink-500 hover:text-navy-900">
          ← Invoices
        </Link>
        <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold tracking-tight">
              {inv.invoice_number} <StatusBadge status={inv.status} />
              {inv.is_sample ? <SampleBadge /> : null}
            </h1>
            <p className="mt-1 text-sm text-ink-500">
              <Link href={`/clients/${inv.client.id}`} className="font-medium text-navy-900 hover:underline">
                {inv.client.name}
              </Link>{" "}
              · {inv.client.email}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <LinkButton href={`/invoices/${inv.id}/edit`} variant="secondary">
              Edit
            </LinkButton>
            <form action={deleteInvoice}>
              <input type="hidden" name="id" value={inv.id} />
              <ConfirmSubmit variant="danger" confirmText={`Delete invoice ${inv.invoice_number}? Its payments and reminder history will be deleted too. This can't be undone.`}>
                Delete
              </ConfirmSubmit>
            </form>
          </div>
        </div>
      </div>

      {sp.created ? (
        <Alert tone="success" className="mb-6">
          Invoice created.{" "}
          {automation ? "Automatic reminders are scheduled below." : account.limits.automatedReminders ? "Automatic reminders are turned off in Reminder settings." : "You can send reminders manually from this page."}
        </Alert>
      ) : null}
      {inv.is_sample ? (
        <Alert tone="info" className="mb-6">
          This is sample data for exploring PayFollow. It is never emailed and doesn&apos;t count toward your plan.
        </Alert>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl bg-line sm:grid-cols-4">
              {[
                ["Amount", formatMoney(inv.amount, inv.currency)],
                ["Paid", formatMoney(inv.amount_paid, inv.currency)],
                ["Balance due", formatMoney(remaining, inv.currency)],
                [
                  inv.status === "paid" ? "Paid on" : "Due",
                  inv.status === "paid" ? formatDate(inv.paid_at) : formatDate(inv.due_date),
                ],
              ].map(([k, v]) => (
                <div key={k} className="bg-white p-4">
                  <p className="text-xs text-ink-500">{k}</p>
                  <p className="tabular mt-1 font-semibold">{v}</p>
                </div>
              ))}
            </div>
            <dl className="grid gap-4 p-5 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-ink-500">Issued</dt>
                <dd className="mt-0.5">{formatDate(inv.issue_date)}</dd>
              </div>
              <div>
                <dt className="text-ink-500">Due</dt>
                <dd className={cn("mt-0.5", inv.status === "overdue" && "text-red-700")}>
                  {formatDate(inv.due_date)} {inv.status !== "paid" ? `(${lateBy > 0 ? `${plural(lateBy, "day")} overdue` : relativeDays(-lateBy)})` : ""}
                </dd>
              </div>
              <div>
                <dt className="text-ink-500">Invoice PDF</dt>
                <dd className="mt-0.5 flex items-center gap-3">
                  {inv.pdf_path ? (
                    <>
                      <a href={`/invoices/${inv.id}/pdf`} target="_blank" rel="noopener" className="font-medium text-brand-600 hover:underline">
                        Open PDF
                      </a>
                      <form action={removeInvoicePdf}>
                        <input type="hidden" name="id" value={inv.id} />
                        <ConfirmSubmit variant="ghost" size="sm" confirmText="Remove the attached PDF?">
                          Remove
                        </ConfirmSubmit>
                      </form>
                    </>
                  ) : (
                    <Link href={`/invoices/${inv.id}/edit`} className="text-brand-600 hover:underline">
                      Attach a PDF
                    </Link>
                  )}
                </dd>
              </div>
              {inv.notes ? (
                <div className="sm:col-span-2">
                  <dt className="text-ink-500">Notes</dt>
                  <dd className="mt-0.5 whitespace-pre-wrap">{inv.notes}</dd>
                </div>
              ) : null}
            </dl>
          </Card>

          <Card>
            <CardHeader title="Payments" description="Recording a payment updates the status and stops reminders once the invoice is fully paid." />
            {payments?.length ? (
              <ul className="divide-y divide-line">
                {(payments as Payment[]).map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                    <div>
                      <p className="tabular font-medium">{formatMoney(Number(p.amount), inv.currency)}</p>
                      <p className="text-xs text-ink-500">
                        {formatDate(p.paid_on)}
                        {p.method ? ` · ${p.method}` : ""}
                      </p>
                    </div>
                    <form action={deletePayment}>
                      <input type="hidden" name="payment_id" value={p.id} />
                      <ConfirmSubmit variant="ghost" size="sm" confirmText="Delete this payment? The invoice balance will go back up.">
                        Remove
                      </ConfirmSubmit>
                    </form>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-sm text-ink-500">No payments recorded yet.</p>
            )}
          </Card>

          <Card>
            <CardHeader
              title="Reminders"
              description={
                inv.status === "paid"
                  ? "This invoice is paid, so no more reminders will be sent."
                  : inv.is_sample
                    ? "Sample invoices are never emailed. On your real invoices, this shows the reminder schedule."
                    : !account.limits.automatedReminders
                    ? "Automatic reminders are a Pro feature. You can send reminders manually."
                    : !account.profile.reminders_enabled
                      ? "Automatic reminders are turned off for your account."
                      : inv.reminders_paused
                        ? "Reminders are paused for this invoice."
                        : next
                          ? `Next: ${TEMPLATE_META[next.step.template_kind].label} on ${formatDate(next.sendOn)}.`
                          : "No more automatic reminders are scheduled."
              }
              action={
                inv.status !== "paid" && account.limits.automatedReminders ? (
                  <form action={setRemindersPaused}>
                    <input type="hidden" name="id" value={inv.id} />
                    <input type="hidden" name="paused" value={String(!inv.reminders_paused)} />
                    <SubmitButton variant="secondary" size="sm" pendingText="…">
                      {inv.reminders_paused ? "Resume reminders" : "Pause reminders"}
                    </SubmitButton>
                  </form>
                ) : null
              }
            />
            <ReminderTimeline
              steps={stepList}
              logs={logList}
              dueDate={inv.due_date}
              today={today}
              createdOn={createdOn}
              active={automation && inv.status !== "paid" && !inv.reminders_paused && !inv.is_sample}
              showSchedule={account.limits.automatedReminders}
            />
          </Card>
        </div>

        <div className="space-y-6">
          {inv.status !== "paid" ? (
            <Card className="p-5">
              <h2 className="text-sm font-semibold">Got paid?</h2>
              <p className="mt-1 text-sm text-ink-500">Marking as paid records the remaining {formatMoney(remaining, inv.currency)} and stops all reminders.</p>
              <form action={markInvoicePaid} className="mt-4">
                <input type="hidden" name="id" value={inv.id} />
                <SubmitButton className="w-full" pendingText="Updating…">
                  Mark as paid
                </SubmitButton>
              </form>
              <div className="mt-3">
                <PaymentForm invoiceId={inv.id} remaining={remaining} currency={inv.currency} today={today} />
              </div>
            </Card>
          ) : (
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-emerald-800">✓ Paid in full</h2>
              <p className="mt-1 text-sm text-ink-500">
                Paid {formatDate(inv.paid_at)}
                {inv.paid_at ? ` · ${diffDays(inv.due_date, inv.paid_at) > 0 ? delayLabel(diffDays(inv.due_date, inv.paid_at)) : "on time"}` : ""}.
              </p>
            </Card>
          )}

          {inv.status !== "paid" && previews.length ? (
            <Card className="p-5">
              <h2 className="mb-1 text-sm font-semibold">Send a reminder</h2>
              <p className="mb-4 text-sm text-ink-500">Sends now to {inv.client.email}, from &ldquo;{account.profile.business_name || "your business"}&rdquo;.</p>
              <ManualReminder
                invoiceId={inv.id}
                previews={previews}
                defaultKind={defaultKind}
                to={inv.client.email}
                disabledReason={
                  inv.is_sample
                    ? "Sample invoices can't be emailed."
                    : sentToday
                      ? "A reminder already went out today. You can send another tomorrow."
                      : undefined
                }
              />
            </Card>
          ) : null}
        </div>
      </div>
    </>
  );
}

function ReminderTimeline({
  steps,
  logs,
  dueDate,
  today,
  createdOn,
  active,
  showSchedule,
}: {
  steps: ReminderStep[];
  logs: ReminderLog[];
  dueDate: string;
  today: string;
  createdOn: string;
  active: boolean;
  showSchedule: boolean;
}) {
  type Row = { key: string; date: string; title: string; detail: string; state: "sent" | "failed" | "skipped" | "scheduled" | "off" | "sending" };
  const rows: Row[] = [];
  const byStep = new Map(logs.filter((l) => l.step_id).map((l) => [l.step_id!, l]));

  if (showSchedule) {
    for (const s of steps) {
      const date = addDays(dueDate, s.offset_days);
      const log = byStep.get(s.id);
      const title = TEMPLATE_META[s.template_kind].label;
      if (log) {
        rows.push({
          key: s.id,
          date: log.status === "sent" && log.sent_at ? log.sent_at.slice(0, 10) : log.scheduled_for,
          title,
          detail:
            log.status === "sent"
              ? `Sent to ${log.to_email}`
              : log.status === "skipped"
                ? "Skipped (the invoice was added after this date, or a later reminder went out instead)"
                : log.status === "failed"
                  ? `Failed: ${log.error ?? "unknown error"}`
                  : "Sending…",
          state: log.status,
        });
      } else if (!s.enabled) {
        rows.push({ key: s.id, date, title, detail: `${describeOffset(s.offset_days)} · step turned off`, state: "off" });
      } else if (date < createdOn) {
        rows.push({ key: s.id, date, title, detail: "Not sent: before the invoice was added", state: "off" });
      } else {
        rows.push({
          key: s.id,
          date,
          title,
          detail: active ? `${describeOffset(s.offset_days)}${date < today ? " · sending shortly" : ""}` : `${describeOffset(s.offset_days)} · won't send`,
          state: active ? "scheduled" : "off",
        });
      }
    }
  }
  for (const l of logs.filter((l) => !l.step_id)) {
    rows.push({
      key: l.id,
      date: l.sent_at?.slice(0, 10) ?? l.scheduled_for,
      title: `${TEMPLATE_META[l.template_kind]?.label ?? "Reminder"} (sent manually)`,
      detail: l.status === "sent" ? `Sent to ${l.to_email}` : l.status === "failed" ? `Failed: ${l.error ?? "unknown error"}` : "Sending…",
      state: l.status,
    });
  }
  rows.sort((a, b) => a.date.localeCompare(b.date));

  if (!rows.length) return <p className="px-5 py-6 text-sm text-ink-500">No reminders sent yet.</p>;

  const dot: Record<Row["state"], string> = {
    sent: "bg-emerald-500",
    sending: "bg-brand-500",
    failed: "bg-red-500",
    skipped: "bg-line-strong",
    scheduled: "bg-white ring-2 ring-brand-500",
    off: "bg-line",
  };
  const label: Record<Row["state"], string> = { sent: "Sent", sending: "Sending", failed: "Failed", skipped: "Skipped", scheduled: "Scheduled", off: "Off" };

  return (
    <ol className="px-5 py-4">
      {rows.map((r, idx) => (
        <li key={r.key} className="relative flex gap-3 pb-4 last:pb-0">
          {idx < rows.length - 1 ? <span className="absolute left-[5px] top-4 h-full w-px bg-line" aria-hidden /> : null}
          <span className={cn("relative mt-1.5 h-[11px] w-[11px] shrink-0 rounded-full", dot[r.state])} aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
              <span className={cn("font-medium", r.state === "off" || r.state === "skipped" ? "text-ink-400" : "text-navy-900")}>{r.title}</span>
              <span className="text-xs text-ink-500">
                {label[r.state]} · {formatDate(r.date)}
              </span>
            </p>
            <p className={cn("text-xs", r.state === "failed" ? "text-red-700" : "text-ink-500")}>{r.detail}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
