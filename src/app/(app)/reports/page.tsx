import type { Metadata } from "next";
import Link from "next/link";
import { CurrencySwitch } from "@/components/currency-switch";
import { MonthlyChart } from "@/components/monthly-chart";
import { buttonClass, Card, CardHeader, cn, PageHeader, Stat, Table, td, th, UpgradeNotice } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { delayLabel, formatMonth, plural, todayInTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { loadClients, loadInvoices, loadPaymentsWithCurrency, num } from "@/lib/queries";
import { clientLeaderboard, currenciesInUse, reportStats } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Reports" };

const delayText = delayLabel;

export default async function ReportsPage({ searchParams }: PageProps<"/reports">) {
  const account = await requireAccount();
  if (!account.limits.reports) {
    return (
      <>
        <PageHeader title="Reports" description="See how quickly you get paid and who's holding things up." />
        <UpgradeNotice feature="Reports and CSV exports" />
      </>
    );
  }
  const sp = await searchParams;
  const supabase = await createClient();
  const [rawInv, payments, clients] = await Promise.all([loadInvoices(supabase), loadPaymentsWithCurrency(supabase), loadClients(supabase)]);
  const all = rawInv.map(num);
  const currencies = currenciesInUse(all, account.profile.default_currency);
  const currency = typeof sp.currency === "string" && currencies.includes(sp.currency) ? sp.currency : currencies[0];
  const inv = all.filter((i) => i.currency === currency);
  const pay = payments.filter((p) => p.currency === currency);
  const today = todayInTz(account.profile.timezone);
  const r = reportStats(inv, pay, today, 12);
  const board = clientLeaderboard(inv, clients, today)
    .filter((c) => c.overdueCount > 0)
    .sort((a, b) => b.overdueCount - a.overdueCount || b.overdueAmount - a.overdueAmount)
    .slice(0, 8);
  const advanced = account.limits.advancedReports;
  const exp = (type: string) => `/api/reports/export?type=${type}&currency=${currency}`;

  return (
    <>
      <PageHeader
        title="Reports"
        description={`How you're getting paid, in ${currency}.`}
        actions={
          <>
            <CurrencySwitch currencies={currencies} current={currency} basePath="/reports" />
            <a href={exp("invoices")} className={buttonClass("secondary")} download>
              Export invoices CSV
            </a>
            <a href={exp("payments")} className={buttonClass("secondary")} download>
              Export payments CSV
            </a>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label="Total collected" value={formatMoney(r.collected, currency)} />
        <Stat label="Outstanding" value={formatMoney(r.outstanding, currency)} />
        <Stat label="Overdue" value={formatMoney(r.overdue, currency)} sub={`${r.overdueCount} invoice${r.overdueCount === 1 ? "" : "s"}`} tone={r.overdueCount ? "danger" : undefined} />
        <Stat
          label="Average payment delay"
          value={delayText(r.avgDelay)}
          sub={r.onTimeRate === null ? "No paid invoices yet" : `${r.onTimeRate}% paid on time · ${r.paidCount} paid`}
        />
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Monthly payment performance, last 12 months"
          description="Collected = payments received that month. Outstanding = unpaid balance of invoices issued that month."
          action={
            <a href={exp("monthly")} className="text-sm font-medium text-brand-600 hover:underline" download>
              Export CSV
            </a>
          }
        />
        <div className="p-5">
          <MonthlyChart data={r.series} currency={currency} height={280} />
        </div>
        <Table>
          <thead>
            <tr>
              <th className={th}>Month</th>
              <th className={cn(th, "text-right")}>Invoiced</th>
              <th className={cn(th, "text-right")}>Collected</th>
              <th className={cn(th, "text-right")}>Invoices paid</th>
              <th className={cn(th, "text-right")}>Avg. delay</th>
            </tr>
          </thead>
          <tbody>
            {[...r.series].reverse().map((m) => (
              <tr key={m.month}>
                <td className={td}>{formatMonth(m.month)}</td>
                <td className={cn(td, "tabular text-right")}>{formatMoney(m.invoiced, currency)}</td>
                <td className={cn(td, "tabular text-right")}>{formatMoney(m.collected, currency)}</td>
                <td className={cn(td, "tabular text-right")}>{m.paidCount}</td>
                <td className={cn(td, "text-right")}>{delayText(m.avgDelay)}</td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Clients with the most overdue invoices" />
          {board.length ? (
            <ul className="divide-y divide-line">
              {board.map((b) => (
                <li key={b.client.id}>
                  <Link href={`/clients/${b.client.id}`} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-canvas/60">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{b.client.name}</p>
                      <p className="text-xs text-ink-500">Oldest is {plural(b.oldestOverdueDays, "day")} overdue</p>
                    </div>
                    <div className="text-right">
                      <p className="tabular text-sm font-medium text-red-700">{b.overdueCount} overdue</p>
                      <p className="tabular text-xs text-ink-500">{formatMoney(b.overdueAmount, currency)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="px-5 py-8 text-center text-sm text-ink-500">No clients are overdue. 🎉</p>
          )}
        </Card>

        <Card>
          <CardHeader title="Unpaid balance by age" description="How long unpaid invoices have been past their due date." />
          {advanced ? (
            <Table compact>
              <thead>
                <tr>
                  <th className={th}>Days past due</th>
                  <th className={cn(th, "text-right")}>Invoices</th>
                  <th className={cn(th, "text-right")}>Amount</th>
                </tr>
              </thead>
              <tbody>
                {r.aging.map((a) => (
                  <tr key={a.label}>
                    <td className={td}>{a.label}</td>
                    <td className={cn(td, "tabular text-right")}>{a.count}</td>
                    <td className={cn(td, "tabular text-right")}>{formatMoney(a.amount, currency)}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <div className="p-5">
              <UpgradeNotice feature="Aging and per-client payment reports" plan="Business" />
            </div>
          )}
        </Card>
      </div>

      {advanced ? (
        <Card className="mt-6">
          <CardHeader title="Payment behaviour by client" description="Average days between due date and full payment." />
          <Table>
            <thead>
              <tr>
                <th className={th}>Client</th>
                <th className={cn(th, "text-right")}>Invoices</th>
                <th className={cn(th, "text-right")}>Outstanding</th>
                <th className={cn(th, "text-right")}>Avg. timing</th>
              </tr>
            </thead>
            <tbody>
              {clientLeaderboard(inv, clients, today)
                .sort((a, b) => (b.avgDelay ?? -999) - (a.avgDelay ?? -999))
                .map((b) => (
                  <tr key={b.client.id}>
                    <td className={td}>
                      <Link href={`/clients/${b.client.id}`} className="font-medium hover:text-brand-700">
                        {b.client.name}
                      </Link>
                    </td>
                    <td className={cn(td, "tabular text-right")}>{b.invoiceCount}</td>
                    <td className={cn(td, "tabular text-right")}>{formatMoney(b.outstanding, currency)}</td>
                    <td className={cn(td, "text-right")}>{delayText(b.avgDelay)}</td>
                  </tr>
                ))}
            </tbody>
          </Table>
        </Card>
      ) : null}
    </>
  );
}
