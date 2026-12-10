import { describe, expect, it } from "vitest";
import { GRACE_DAYS, nextReminder, planReminders } from "@/lib/reminders/schedule";
import type { InvoiceStatus, TemplateKind } from "@/lib/types";

const steps = [
  { id: "s-3", offset_days: -3, enabled: true, template_kind: "friendly" as TemplateKind },
  { id: "s0", offset_days: 0, enabled: true, template_kind: "due_today" as TemplateKind },
  { id: "s3", offset_days: 3, enabled: true, template_kind: "overdue_1" as TemplateKind },
  { id: "s7", offset_days: 7, enabled: true, template_kind: "overdue_2" as TemplateKind },
  { id: "s14", offset_days: 14, enabled: true, template_kind: "final" as TemplateKind },
];

const inv = (over: Partial<{ due_date: string; status: InvoiceStatus; reminders_paused: boolean; is_sample: boolean; created_on: string }> = {}) => ({
  due_date: "2027-01-20",
  status: "pending" as InvoiceStatus,
  reminders_paused: false,
  is_sample: false,
  created_on: "2027-01-01",
  ...over,
});

const plan = (today: string, invoice = inv(), handled: string[] = []) =>
  planReminders({ steps, invoice, handledStepIds: new Set(handled), today });

describe("planReminders", () => {
  it("sends nothing before the first step", () => {
    expect(plan("2027-01-16")).toEqual({ send: null, skip: [] });
  });

  it("sends the friendly reminder 3 days before", () => {
    const p = plan("2027-01-17");
    expect(p.send?.step.id).toBe("s-3");
    expect(p.send?.sendOn).toBe("2027-01-17");
    expect(p.skip).toEqual([]);
  });

  it("sends each step exactly on its day", () => {
    expect(plan("2027-01-20", inv(), ["s-3"]).send?.step.id).toBe("s0");
    expect(plan("2027-01-23", inv({ status: "overdue" }), ["s-3", "s0"]).send?.step.id).toBe("s3");
    expect(plan("2027-01-27", inv({ status: "overdue" }), ["s-3", "s0", "s3"]).send?.step.id).toBe("s7");
    expect(plan("2027-02-03", inv({ status: "overdue" }), ["s-3", "s0", "s3", "s7"]).send?.step.id).toBe("s14");
  });

  it("never repeats a handled step", () => {
    expect(plan("2027-01-17", inv(), ["s-3"])).toEqual({ send: null, skip: [] });
    expect(plan("2027-03-01", inv({ status: "overdue" }), steps.map((s) => s.id))).toEqual({ send: null, skip: [] });
  });

  it("sends only the latest step when several are due, skipping the rest", () => {
    // scheduler was down from the 17th to the 23rd
    const p = plan("2027-01-23", inv({ status: "overdue" }));
    expect(p.send?.step.id).toBe("s3");
    expect(p.skip.map((s) => s.step.id).sort()).toEqual(["s-3", "s0"]);
  });

  it("catches up within the grace period after a missed run", () => {
    expect(plan(`2027-01-${20 + GRACE_DAYS}`, inv(), ["s-3"]).send?.step.id).toBe("s3");
    const late = plan("2027-01-24", inv(), ["s-3", "s0", "s3"]);
    expect(late.send).toBeNull();
  });

  it("skips a step that is more than GRACE_DAYS late", () => {
    const p = plan("2027-01-25", inv(), ["s-3", "s0"]); // s3 was due on the 23rd: 2 days late, within grace
    expect(p.send?.step.id).toBe("s3");
    const p2 = plan("2027-01-26", inv({ status: "overdue" }), ["s-3", "s0", "s7"]); // s3 was 3 days ago (23rd) -> still OK
    expect(p2.send?.step.id).toBe("s3");
    const p3 = plan("2027-02-15", inv({ status: "overdue" }), ["s-3", "s0", "s3", "s7"]); // s14 was 2027-02-03
    expect(p3.send).toBeNull();
    expect(p3.skip.map((s) => s.step.id)).toEqual(["s14"]);
  });

  it("does not send reminders dated before the invoice was added", () => {
    // invoice created on the due date: friendly (17th) is skipped, due_today goes out
    const p = plan("2027-01-20", inv({ created_on: "2027-01-20" }));
    expect(p.send?.step.id).toBe("s0");
    expect(p.skip.map((s) => s.step.id)).toEqual(["s-3"]);
    // invoice added 20 days late: nothing past is sent
    const p2 = plan("2027-02-09", inv({ created_on: "2027-02-09", status: "overdue" }));
    expect(p2.send).toBeNull();
    expect(p2.skip).toHaveLength(5);
  });

  it("does nothing for paid, paused or sample invoices", () => {
    expect(plan("2027-01-20", inv({ status: "paid" }))).toEqual({ send: null, skip: [] });
    expect(plan("2027-01-20", inv({ reminders_paused: true }))).toEqual({ send: null, skip: [] });
    expect(plan("2027-01-20", inv({ is_sample: true }))).toEqual({ send: null, skip: [] });
  });

  it("ignores disabled steps", () => {
    const p = planReminders({
      steps: steps.map((s) => (s.id === "s-3" ? { ...s, enabled: false } : s)),
      invoice: inv(),
      handledStepIds: new Set(),
      today: "2027-01-17",
    });
    expect(p).toEqual({ send: null, skip: [] });
  });

  it("handles month and year boundaries", () => {
    const p = plan("2026-12-29", inv({ due_date: "2027-01-01", created_on: "2026-12-01" }));
    expect(p.send?.step.id).toBe("s-3");
    expect(p.send?.sendOn).toBe("2026-12-29");
  });
});

describe("nextReminder", () => {
  it("returns the next upcoming unsent step", () => {
    expect(nextReminder({ steps, invoice: inv(), handledStepIds: new Set(), today: "2027-01-10" })?.step.id).toBe("s-3");
    expect(nextReminder({ steps, invoice: inv(), handledStepIds: new Set(["s-3"]), today: "2027-01-18" })?.sendOn).toBe("2027-01-20");
    expect(nextReminder({ steps, invoice: inv({ status: "paid" }), handledStepIds: new Set(), today: "2027-01-10" })).toBeNull();
    expect(nextReminder({ steps, invoice: inv(), handledStepIds: new Set(), today: "2027-03-10" })).toBeNull();
  });
});
