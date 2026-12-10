import { describe, expect, it } from "vitest";
import { addDays, diffDays, hourInTz, isIsoDate, lastMonths, todayInTz } from "@/lib/dates";
import { round2, sum } from "@/lib/money";
import { effectivePlan } from "@/lib/plans";
import { balance, dashboardStats, monthlySeries, reportStats, toCsv } from "@/lib/stats";
import { friendlyDbError, invoiceSchema, paymentSchema } from "@/lib/validation";
import { suggestInvoiceNumber } from "@/app/(app)/invoices/next-number";

describe("dates", () => {
  it("does calendar arithmetic without timezone drift", () => {
    expect(addDays("2027-02-27", 2)).toBe("2027-03-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(diffDays("2027-01-01", "2027-01-31")).toBe(30);
    expect(diffDays("2027-03-27", "2027-03-29")).toBe(2); // DST weekend in Europe
    expect(lastMonths("2027-01-15", 3)).toEqual(["2026-11", "2026-12", "2027-01"]);
  });
  it("computes the local date and hour per timezone", () => {
    const now = new Date("2027-01-01T23:30:00Z");
    expect(todayInTz("UTC", now)).toBe("2027-01-01");
    expect(todayInTz("Europe/Amsterdam", now)).toBe("2027-01-02");
    expect(todayInTz("America/New_York", now)).toBe("2027-01-01");
    expect(hourInTz("Europe/Amsterdam", now)).toBe(0);
    expect(todayInTz("Not/AZone", now)).toBe("2027-01-01");
  });
  it("validates ISO dates", () => {
    expect(isIsoDate("2027-02-29")).toBe(false);
    expect(isIsoDate("2028-02-29")).toBe(true);
    expect(isIsoDate("2027-1-5")).toBe(false);
  });
});

describe("money", () => {
  it("sums without float drift", () => {
    expect(sum([0.1, 0.2])).toBe(0.3);
    expect(round2(1.005)).toBe(1.01);
  });
});

describe("plans", () => {
  it("only honours paid plans in good standing", () => {
    expect(effectivePlan(null)).toBe("free");
    expect(effectivePlan({ plan: "pro", status: "active" })).toBe("pro");
    expect(effectivePlan({ plan: "business", status: "past_due" })).toBe("business");
    expect(effectivePlan({ plan: "pro", status: "canceled" })).toBe("free");
    expect(effectivePlan({ plan: "pro", status: "incomplete" })).toBe("free");
  });
});

const I = (o: Partial<Parameters<typeof balance>[0]> & Record<string, unknown>) => ({
  id: Math.random().toString(),
  client_id: "c1",
  invoice_number: "X",
  amount: 100,
  amount_paid: 0,
  currency: "EUR",
  issue_date: "2027-01-01",
  due_date: "2027-01-31",
  status: "pending" as const,
  paid_at: null as string | null,
  ...o,
});

describe("stats", () => {
  const invoices = [
    I({ amount: 1000, amount_paid: 1000, status: "paid", paid_at: "2027-02-05", due_date: "2027-01-31" }),
    I({ amount: 500, amount_paid: 200, status: "overdue", due_date: "2027-02-01", issue_date: "2027-01-15" }),
    I({ amount: 300, status: "pending", due_date: "2027-02-20", issue_date: "2027-02-01" }),
  ] as Parameters<typeof dashboardStats>[0];
  const payments = [
    { amount: 1000, paid_on: "2027-02-05", invoice_id: "a", currency: "EUR" },
    { amount: 200, paid_on: "2027-01-20", invoice_id: "b", currency: "EUR" },
  ];

  it("dashboard figures", () => {
    const s = dashboardStats(invoices, payments, "2027-02-10");
    expect(s.totalInvoiced).toBe(1800);
    expect(s.totalPaid).toBe(1200);
    expect(s.outstanding).toBe(600);
    expect(s.overdueAmount).toBe(300);
    expect(s.overdueCount).toBe(1);
    expect(s.receivedThisMonth).toBe(1000);
    expect(s.upcoming).toHaveLength(1);
  });

  it("monthly series", () => {
    const m = monthlySeries(invoices, payments, "2027-02-10", 2);
    expect(m).toEqual([
      { month: "2027-01", invoiced: 1500, collected: 200, outstanding: 300 },
      { month: "2027-02", invoiced: 300, collected: 1000, outstanding: 300 },
    ]);
  });

  it("report delays and aging", () => {
    const r = reportStats(invoices, payments, "2027-02-10", 2);
    expect(r.avgDelay).toBe(5);
    expect(r.onTimeRate).toBe(0);
    expect(r.aging.find((a) => a.label === "1–30 days")).toEqual({ label: "1–30 days", count: 1, amount: 300 });
  });

  it("csv escapes and neutralises formulas", () => {
    expect(toCsv([["a,b", 'q"t', "=HYPERLINK(1)", "-5", "-x", null]])).toBe(`"a,b","q""t",'=HYPERLINK(1),-5,'-x,`);
  });
});

describe("validation", () => {
  const base = { invoice_number: "INV-1", client_id: "new", new_client_name: "A", new_client_email: "a@b.co", amount: "1.250,50", currency: "eur", issue_date: "2027-01-01", due_date: "2027-01-15" };
  it("accepts European decimal comma and normalises currency", () => {
    const r = invoiceSchema.safeParse(base);
    expect(r.success && r.data.amount).toBe(1250.5);
    expect(r.success && r.data.currency).toBe("EUR");
  });
  it("rejects due before issue, bad amounts and missing client email", () => {
    expect(invoiceSchema.safeParse({ ...base, due_date: "2026-12-01" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, amount: "0" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, amount: "12.3456" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, new_client_email: "nope" }).success).toBe(false);
    expect(invoiceSchema.safeParse({ ...base, client_id: "not-a-uuid" }).success).toBe(false);
  });
  it("payments", () => {
    expect(paymentSchema.safeParse({ amount: "10", paid_on: "2027-01-01" }).success).toBe(true);
    expect(paymentSchema.safeParse({ amount: "-10", paid_on: "2027-01-01" }).success).toBe(false);
  });
  it("maps database errors to plain language", () => {
    expect(friendlyDbError({ message: "PLAN_LIMIT: The Free plan allows up to 5 active invoices." })).toMatch(/^The Free plan/);
    expect(friendlyDbError({ code: "23505", message: 'duplicate key "invoices_user_id_invoice_number_key"' })).toMatch(/already have an invoice/);
  });
});

describe("invoice numbering", () => {
  it("continues the user's sequence and ignores demo numbers", () => {
    expect(suggestInvoiceNumber([])).toBe("INV-0001");
    expect(suggestInvoiceNumber(["2027-009", "2027-010"])).toBe("2027-011");
    expect(suggestInvoiceNumber(["DEMO-1014", "INV-0003"])).toBe("INV-0004");
  });
});

import { normalizeAmount } from "@/lib/validation";
describe("normalizeAmount", () => {
  it.each([
    ["1250", "1250"],
    ["1250.5", "1250.5"],
    ["1,250.50", "1250.50"],
    ["1.250,50", "1250.50"],
    ["1250,5", "1250.5"],
    ["1.250", "1250"],
    ["1,250", "1250"],
    ["€ 1 250,00", "1250.00"],
    ["12.345.678,9", "12345678.9"],
  ])("%s -> %s", (a, b) => expect(normalizeAmount(a)).toBe(b));
});
