import { NextResponse, type NextRequest } from "next/server";
import { formatMonth, todayInTz } from "@/lib/dates";
import { effectivePlan, planLimits } from "@/lib/plans";
import { loadClients, loadInvoices, loadPaymentsWithCurrency, num } from "@/lib/queries";
import { balance, paymentDelay, reportStats, toCsv } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return new NextResponse("Unauthorized", { status: 401 });
  const [{ data: sub }, { data: profile }] = await Promise.all([
    supabase.from("subscriptions").select("plan, status").eq("user_id", auth.user.id).maybeSingle(),
    supabase.from("profiles").select("timezone, default_currency").eq("id", auth.user.id).single(),
  ]);
  if (!planLimits(effectivePlan(sub)).reports) return new NextResponse("Reports require the Pro plan", { status: 403 });

  const type = request.nextUrl.searchParams.get("type") ?? "invoices";
  const currencyParam = request.nextUrl.searchParams.get("currency");
  const currency = currencyParam && /^[A-Z]{3}$/.test(currencyParam) ? currencyParam : profile?.default_currency ?? "EUR";
  const today = todayInTz(profile?.timezone ?? "UTC");
  let rows: (string | number | null)[][];

  if (type === "invoices") {
    const [invoices] = await Promise.all([loadInvoices(supabase)]);
    rows = [["Invoice number", "Client", "Client email", "Currency", "Amount", "Paid", "Balance", "Status", "Issue date", "Due date", "Paid on", "Days late", "Sample"]];
    for (const i of invoices.map(num)) {
      rows.push([
        i.invoice_number,
        i.client?.name ?? "",
        i.client?.email ?? "",
        i.currency,
        i.amount.toFixed(2),
        i.amount_paid.toFixed(2),
        balance(i).toFixed(2),
        i.status,
        i.issue_date,
        i.due_date,
        i.paid_at,
        paymentDelay(i),
        i.is_sample ? "yes" : "no",
      ]);
    }
  } else if (type === "payments") {
    const [payments, invoices] = await Promise.all([loadPaymentsWithCurrency(supabase), loadInvoices(supabase)]);
    const byId = new Map(invoices.map((i) => [i.id, i]));
    rows = [["Date", "Invoice number", "Client", "Currency", "Amount", "Method"]];
    for (const p of payments) {
      const i = byId.get(p.invoice_id);
      rows.push([p.paid_on, i?.invoice_number ?? "", i?.client?.name ?? "", p.currency, p.amount.toFixed(2), p.method ?? ""]);
    }
  } else if (type === "monthly") {
    const [invoices, payments] = await Promise.all([loadInvoices(supabase), loadPaymentsWithCurrency(supabase)]);
    const r = reportStats(
      invoices.map(num).filter((i) => i.currency === currency),
      payments.filter((p) => p.currency === currency),
      today,
      12,
    );
    rows = [["Month", "Currency", "Invoiced", "Collected", "Outstanding from month", "Invoices paid", "Average delay (days)"]];
    for (const m of r.series) rows.push([formatMonth(m.month), currency, m.invoiced.toFixed(2), m.collected.toFixed(2), m.outstanding.toFixed(2), m.paidCount, m.avgDelay]);
  } else if (type === "clients") {
    const clients = await loadClients(supabase);
    rows = [["Name", "Email", "Company", "Sample"]];
    for (const c of clients) rows.push([c.name, c.email, c.company, c.is_sample ? "yes" : "no"]);
  } else {
    return new NextResponse("Unknown export", { status: 400 });
  }

  return new NextResponse("﻿" + toCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="payfollow-${type}-${today}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
