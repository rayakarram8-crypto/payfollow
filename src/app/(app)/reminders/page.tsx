import type { Metadata } from "next";
import Link from "next/link";
import { setRemindersEnabled } from "@/actions/reminders";
import { SubmitButton } from "@/components/submit-button";
import { Card, CardHeader, cn, PageHeader, UpgradeNotice } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { SEND_WINDOW } from "@/lib/reminders/process";
import { createClient } from "@/lib/supabase/server";
import { TEMPLATE_META } from "@/lib/templates";
import type { ReminderLog, ReminderStep } from "@/lib/types";
import { AddStep, StepRow } from "./step-editor";

export const metadata: Metadata = { title: "Reminder automation" };

export default async function RemindersPage() {
  const account = await requireAccount();
  const supabase = await createClient();
  const [{ data: steps }, { data: logs }] = await Promise.all([
    supabase.from("reminder_steps").select("*").order("offset_days"),
    supabase
      .from("reminder_logs")
      .select("*, invoice:invoices(id, invoice_number, client:clients(name))")
      .neq("status", "skipped")
      .order("created_at", { ascending: false })
      .limit(15),
  ]);
  const allowed = account.limits.automatedReminders;
  const enabled = account.profile.reminders_enabled;
  const recent = (logs ?? []) as (ReminderLog & { invoice: { id: string; invoice_number: string; client: { name: string } | null } | null })[];

  return (
    <>
      <PageHeader title="Reminder automation" description="PayFollow follows up on unpaid invoices for you, on the schedule below." />
      {!allowed ? (
        <div className="mb-6">
          <UpgradeNotice feature="Automatic reminders" />
        </div>
      ) : null}

      <Card className="mb-6">
        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold">
              <span className={cn("h-2 w-2 rounded-full", allowed && enabled ? "bg-emerald-500" : "bg-line-strong")} aria-hidden />
              Automatic reminders are {allowed && enabled ? "on" : "off"}
            </p>
            <p className="mt-1 text-sm text-ink-500">
              {allowed
                ? enabled
                  ? `Checked every hour. Emails go out between ${SEND_WINDOW.fromHour}:00 and ${SEND_WINDOW.toHour}:00 your time (${account.profile.timezone}).`
                  : "No automatic emails will be sent. You can still send reminders manually from any invoice."
                : "On the Free plan you can send reminders manually from each invoice."}
            </p>
          </div>
          {allowed ? (
            <form action={setRemindersEnabled}>
              <input type="hidden" name="enabled" value={String(!enabled)} />
              <SubmitButton variant={enabled ? "secondary" : "primary"} pendingText="…">
                {enabled ? "Turn off" : "Turn on"}
              </SubmitButton>
            </form>
          ) : null}
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Your reminder sequence" description="Each unpaid invoice gets these emails, timed from its due date." action={allowed ? <AddStep /> : null} />
          {steps?.length ? (
            <ul className="divide-y divide-line">
              {(steps as ReminderStep[]).map((s) => (
                <StepRow key={`${s.id}-${s.offset_days}-${s.template_kind}-${s.enabled}`} step={s} editable={allowed} />
              ))}
            </ul>
          ) : (
            <p className="px-5 py-6 text-sm text-ink-500">No reminders in your sequence. Add one to start following up automatically.</p>
          )}
          <p className="border-t border-line px-5 py-3 text-xs text-ink-500">
            Edit the wording in{" "}
            <Link href="/templates" className="font-medium text-brand-600 hover:underline">
              Email templates
            </Link>
            . Pause reminders for a single invoice from its page.
          </p>
        </Card>

        <div className="space-y-6 lg:col-span-2">
          <Card className="p-5">
            <h2 className="text-sm font-semibold">Built-in safeguards</h2>
            <ul className="mt-3 space-y-2 text-sm text-ink-600">
              {[
                "Reminders stop the moment an invoice is marked paid.",
                "Each reminder is sent at most once per invoice — never duplicated.",
                "At most one email per invoice per day.",
                "Paused invoices and sample data are never emailed.",
                "Invoices added late skip reminders whose date has already passed.",
              ].map((t) => (
                <li key={t} className="flex gap-2">
                  <span className="text-emerald-600" aria-hidden>
                    ✓
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Recent activity" />
            {recent.length ? (
              <ul className="divide-y divide-line">
                {recent.map((l) => (
                  <li key={l.id} className="px-5 py-3 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <Link href={`/invoices/${l.invoice?.id}`} className="truncate font-medium hover:underline">
                        {l.invoice?.client?.name ?? "Invoice"} · {l.invoice?.invoice_number}
                      </Link>
                      <span className={cn("shrink-0 text-xs", l.status === "failed" ? "text-red-700" : "text-ink-500")}>
                        {l.status === "sent" ? "Sent" : l.status === "failed" ? "Failed" : "Sending"}
                      </span>
                    </div>
                    <p className="text-xs text-ink-500">
                      {TEMPLATE_META[l.template_kind]?.label} · {l.trigger === "manual" ? "manual" : "automatic"} · {formatDate(l.sent_at ?? l.scheduled_for)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="px-5 py-6 text-sm text-ink-500">No reminders sent yet.</p>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}
