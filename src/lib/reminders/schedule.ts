import { addDays, diffDays } from "../dates";
import type { InvoiceStatus, ReminderStep } from "../types";

/** How many days late a step may still go out (covers a missed scheduler run). */
export const GRACE_DAYS = 3;

export interface PlanInput {
  steps: Pick<ReminderStep, "id" | "offset_days" | "enabled" | "template_kind">[];
  invoice: {
    due_date: string;
    status: InvoiceStatus;
    reminders_paused: boolean;
    is_sample: boolean;
    /** calendar date (in the user's timezone) the invoice was added */
    created_on: string;
  };
  /** step ids that already have a log row (sent, sending, failed or skipped) */
  handledStepIds: Set<string>;
  today: string;
}

export interface PlannedStep {
  step: PlanInput["steps"][number];
  sendOn: string;
}

export interface Plan {
  send: PlannedStep | null;
  skip: PlannedStep[];
}

/**
 * Decides which automated reminder (if any) to send today for one invoice.
 *
 * Rules:
 *  - nothing for paid, paused or sample invoices;
 *  - a step is due when due_date + offset_days <= today;
 *  - steps scheduled before the invoice was added to PayFollow never fire (they're skipped);
 *  - at most one email per invoice per run: if several steps are due (e.g. the scheduler was
 *    down), only the latest one is sent and the earlier ones are skipped;
 *  - a step more than GRACE_DAYS late is skipped rather than sent out of context.
 */
export function planReminders({ steps, invoice, handledStepIds, today }: PlanInput): Plan {
  const empty: Plan = { send: null, skip: [] };
  if (invoice.status === "paid" || invoice.reminders_paused || invoice.is_sample) return empty;

  const due = steps
    .filter((s) => s.enabled && !handledStepIds.has(s.id))
    .map((step) => ({ step, sendOn: addDays(invoice.due_date, step.offset_days) }))
    .filter((p) => p.sendOn <= today)
    .sort((a, b) => (a.sendOn < b.sendOn ? -1 : a.sendOn > b.sendOn ? 1 : 0));

  if (due.length === 0) return empty;

  const skip: PlannedStep[] = [];
  const eligible: PlannedStep[] = [];
  for (const p of due) {
    if (p.sendOn < invoice.created_on) skip.push(p);
    else eligible.push(p);
  }
  if (eligible.length === 0) return { send: null, skip };

  const latest = eligible[eligible.length - 1];
  skip.push(...eligible.slice(0, -1));
  if (diffDays(latest.sendOn, today) > GRACE_DAYS) {
    skip.push(latest);
    return { send: null, skip };
  }
  return { send: latest, skip };
}

/** The next automated reminder that will go out for an invoice, for display. */
export function nextReminder(input: Omit<PlanInput, "today"> & { today: string }): PlannedStep | null {
  const { invoice, steps, handledStepIds, today } = input;
  if (invoice.status === "paid" || invoice.reminders_paused || invoice.is_sample) return null;
  const upcoming = steps
    .filter((s) => s.enabled && !handledStepIds.has(s.id))
    .map((step) => ({ step, sendOn: addDays(invoice.due_date, step.offset_days) }))
    .filter((p) => p.sendOn >= today && p.sendOn >= invoice.created_on)
    .sort((a, b) => (a.sendOn < b.sendOn ? -1 : 1));
  return upcoming[0] ?? null;
}

export function describeOffset(offset: number): string {
  if (offset === 0) return "On the due date";
  const n = Math.abs(offset);
  return `${n} day${n === 1 ? "" : "s"} ${offset < 0 ? "before" : "after"} due date`;
}
