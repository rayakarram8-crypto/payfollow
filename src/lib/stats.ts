import { addDays, diffDays, lastMonths, monthKey } from "./dates";
import { round2, sum } from "./money";
import type { Invoice, Payment } from "./types";

export type PaymentWithCurrency = Pick<Payment, "amount" | "paid_on" | "invoice_id"> & { currency: string };
type Inv = Pick<
  Invoice,
  "id" | "client_id" | "amount" | "amount_paid" | "currency" | "issue_date" | "due_date" | "status" | "paid_at" | "invoice_number"
>;

export function balance(i: Pick<Invoice, "amount" | "amount_paid">): number {
  return round2(Number(i.amount) - Number(i.amount_paid));
}

export function currenciesInUse(invoices: Pick<Invoice, "currency">[], fallback: string): string[] {
  const set = new Set(invoices.map((i) => i.currency));
  set.add(fallback);
  return [...set].sort((a, b) => (a === fallback ? -1 : b === fallback ? 1 : a.localeCompare(b)));
}

export interface MonthPoint {
  month: string;
  invoiced: number;
  collected: number;
  outstanding: number;
}

export function monthlySeries(invoices: Inv[], payments: PaymentWithCurrency[], today: string, months = 6): MonthPoint[] {
  const keys = lastMonths(today, months);
  return keys.map((k) => {
    const issued = invoices.filter((i) => monthKey(i.issue_date) === k);
    return {
      month: k,
      invoiced: sum(issued.map((i) => i.amount)),
      collected: sum(payments.filter((p) => monthKey(p.paid_on) === k).map((p) => p.amount)),
      outstanding: sum(issued.filter((i) => i.status !== "paid").map(balance)),
    };
  });
}

export function dashboardStats(invoices: Inv[], payments: PaymentWithCurrency[], today: string) {
  const open = invoices.filter((i) => i.status !== "paid");
  const overdue = invoices.filter((i) => i.status === "overdue");
  const thisMonth = monthKey(today);
  const horizon = addDays(today, 14);
  return {
    totalInvoiced: sum(invoices.map((i) => i.amount)),
    totalPaid: sum(invoices.map((i) => i.amount_paid)),
    outstanding: sum(open.map(balance)),
    openCount: open.length,
    overdueAmount: sum(overdue.map(balance)),
    overdueCount: overdue.length,
    receivedThisMonth: sum(payments.filter((p) => monthKey(p.paid_on) === thisMonth).map((p) => p.amount)),
    upcoming: open
      .filter((i) => i.status !== "overdue" && i.due_date >= today && i.due_date <= horizon)
      .sort((a, b) => a.due_date.localeCompare(b.due_date)),
    overdueList: [...overdue].sort((a, b) => a.due_date.localeCompare(b.due_date)),
  };
}

/** Days between due date and full payment (negative = paid early). */
export function paymentDelay(i: Pick<Invoice, "due_date" | "paid_at">): number | null {
  return i.paid_at ? diffDays(i.due_date, i.paid_at) : null;
}

export function reportStats(invoices: Inv[], payments: PaymentWithCurrency[], today: string, months = 12) {
  const paid = invoices.filter((i) => i.status === "paid" && i.paid_at);
  const delays = paid.map((i) => paymentDelay(i)!);
  const late = delays.filter((d) => d > 0);
  const avgDelay = delays.length ? round2(delays.reduce((a, b) => a + b, 0) / delays.length) : null;
  const avgLateness = late.length ? round2(late.reduce((a, b) => a + b, 0) / late.length) : null;
  const onTimeRate = delays.length ? Math.round((delays.filter((d) => d <= 0).length / delays.length) * 100) : null;

  const series = monthlySeries(invoices, payments, today, months).map((m) => {
    const paidThatMonth = paid.filter((i) => monthKey(i.paid_at!) === m.month);
    const d = paidThatMonth.map((i) => paymentDelay(i)!);
    return { ...m, avgDelay: d.length ? round2(d.reduce((a, b) => a + b, 0) / d.length) : null, paidCount: paidThatMonth.length };
  });

  const open = invoices.filter((i) => i.status !== "paid");
  const aging = [
    { label: "Not yet due", min: -Infinity, max: 0 },
    { label: "1–30 days", min: 1, max: 30 },
    { label: "31–60 days", min: 31, max: 60 },
    { label: "61–90 days", min: 61, max: 90 },
    { label: "90+ days", min: 91, max: Infinity },
  ].map((b) => {
    const items = open.filter((i) => {
      const late = diffDays(i.due_date, today);
      return late >= b.min && late <= b.max;
    });
    return { label: b.label, count: items.length, amount: sum(items.map(balance)) };
  });

  return {
    collected: sum(payments.map((p) => p.amount)),
    outstanding: sum(open.map(balance)),
    overdue: sum(invoices.filter((i) => i.status === "overdue").map(balance)),
    overdueCount: invoices.filter((i) => i.status === "overdue").length,
    avgDelay,
    avgLateness,
    onTimeRate,
    paidCount: paid.length,
    series,
    aging,
  };
}

export interface ClientRow {
  id: string;
  name: string;
  email: string;
  company: string | null;
}

export function clientLeaderboard(invoices: Inv[], clients: ClientRow[], today: string) {
  return clients
    .map((c) => {
      const mine = invoices.filter((i) => i.client_id === c.id);
      const overdue = mine.filter((i) => i.status === "overdue");
      const paid = mine.filter((i) => i.status === "paid" && i.paid_at);
      const delays = paid.map((i) => paymentDelay(i)!);
      return {
        client: c,
        invoiceCount: mine.length,
        overdueCount: overdue.length,
        overdueAmount: sum(overdue.map(balance)),
        outstanding: sum(mine.filter((i) => i.status !== "paid").map(balance)),
        oldestOverdueDays: overdue.length ? Math.max(...overdue.map((i) => diffDays(i.due_date, today))) : 0,
        avgDelay: delays.length ? round2(delays.reduce((a, b) => a + b, 0) / delays.length) : null,
      };
    })
    .filter((r) => r.invoiceCount > 0);
}

export function toCsv(rows: (string | number | null | undefined)[][]): string {
  return rows
    .map((r) =>
      r
        .map((v) => {
          let s = v === null || v === undefined ? "" : String(v);
          // neutralise spreadsheet formula injection
          if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
          return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(","),
    )
    .join("\r\n");
}
