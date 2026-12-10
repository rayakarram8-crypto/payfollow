import type { Metadata } from "next";
import Link from "next/link";
import { CurrencySwitch } from "@/components/currency-switch";
import { MonthlyChart } from "@/components/monthly-chart";
import { SampleDataButton } from "@/components/sample-data-button";
import { Alert, Card, CardHeader, EmptyState, LinkButton, PageHeader, SampleBadge, Stat, StatusBadge } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { diffDays, formatDate, plural, relativeDays, todayInTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { loadInvoices, loadPaymentsWithCurrency, num } from "@/lib/queries";
import { balance, currenciesInUse, dashboardStats, monthlySeries } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Dashboard" };

export default async function DashboardPage({ searchParams }: PageProps<"/dashboard">) {
  const account = await requireAccount();
  const sp = await searchParams;
  const supabase = await createClient();
  const [allInvoices, allPayments] = await Promise.all([loadInvoices(supabase), loadPaymentsWithCurrency(supabase)]);
  const invoices = allInvoices.map(num);

  const currencies = currenciesInUse(invoices, account.profile.default_currency);
  const currency = typeof sp.currency === "string" && currencies.includes(sp.currency) ? sp.currency : currencies[0];
  const inv = invoices.filter((i) => i.currency === currency);
  const pay = allPayments.filter((p) => p.currency === currency);
  const today = todayInTz(account.profile.timezone);
  const s = dashboardStats(inv, pay, today);
  const series = monthlySeries(inv, pay, today, 6);
  const hasSample = invoices.some((i) => i.is_sample);
  const firstName = account.profile.full_name.split(" ")[0];

  if (invoices.length === 0) {
    return (
      <>
        <PageHeader title={firstName ? `Welcome, ${firstName}` : "Welcome to PayFollow"} description="Let's get your first invoice in so PayFollow can start following up for you." />
        <Card>
          <EmptyState
            title="No invoices yet"
            description="Add an invoice you're waiting on. PayFollow tracks its due date and reminds your client automatically."
            action={
              <div className="flex flex-wrap justify-center gap-2">
                <LinkButton href="/invoices/new">Add your first invoice</LinkButton>
                <SampleDataButton mode="load" />
              </div>
            }
          />
        </Card>
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {[
            ["1. Add invoices", "Enter the invoice number, client, amount and due date. Attach the PDF if you like."],
            ["2. Reminders go out", "Friendly emails before and after the due date, sent from your business name."],
            ["3. Mark as paid", "Record payments and reminders stop instantly. Your dashboard updates."],
          ].map(([t, d]) => (
            <Card key={t} className="p-5">
              <p className="text-sm font-semibold">{t}</p>
              <p className="mt-1 text-sm text-ink-500">{d}</p>
            </Card>
          ))}
        </div>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={`Your payments at a glance · ${formatDate(today)}`}
        actions={
          <>
            <CurrencySwitch currencies={currencies} current={currency} basePath="/dashboard" />
            <LinkButton href="/invoices/new">New invoice</LinkButton>
          </>
        }
      />

      {hasSample ? (
        <Alert tone="info" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span>
            You&apos;re looking at <strong className="font-semibold">sample data</strong>. Sample invoices are labelled and never email anyone.
          </span>
          <SampleDataButton mode="clear" />
        </Alert>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3">
        <Stat label="Total invoiced" value={formatMoney(s.totalInvoiced, currency)} sub={`${inv.length} invoice${inv.length === 1 ? "" : "s"}`} />
        <Stat label="Total paid" value={formatMoney(s.totalPaid, currency)} />
        <Stat label="Outstanding" value={formatMoney(s.outstanding, currency)} sub={`${s.openCount} unpaid invoice${s.openCount === 1 ? "" : "s"}`} />
        <Stat
          label="Overdue"
          value={formatMoney(s.overdueAmount, currency)}
          sub={`${s.overdueCount} invoice${s.overdueCount === 1 ? "" : "s"} past due`}
          tone={s.overdueCount > 0 ? "danger" : undefined}
        />
        <Stat label="Received this month" value={formatMoney(s.receivedThisMonth, currency)} />
        <Stat label="Due in the next 14 days" value={formatMoney(s.upcoming.reduce((a, i) => a + balance(i), 0), currency)} sub={`${s.upcoming.length} invoice${s.upcoming.length === 1 ? "" : "s"}`} />
      </div>

      <Card className="mt-6">
        <CardHeader title="Payments collected and amounts outstanding, last 6 months" description={`Outstanding = unpaid balance of invoices issued that month (${currency}).`} />
        <div className="p-5">
          <MonthlyChart data={series} currency={currency} />
        </div>
      </Card>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Overdue"
            description="Clients who are late. Reminders follow up automatically."
            action={<Link href="/invoices?status=overdue" className="text-sm font-medium text-brand-600 hover:underline">View all</Link>}
          />
          <InvoiceMiniList items={s.overdueList.slice(0, 6)} currency={currency} today={today} empty="Nothing overdue. Nice." overdue />
        </Card>
        <Card>
          <CardHeader
            title="Upcoming payment deadlines"
            description="Due in the next 14 days."
            action={<Link href="/invoices?status=open" className="text-sm font-medium text-brand-600 hover:underline">View all</Link>}
          />
          <InvoiceMiniList items={s.upcoming.slice(0, 6)} currency={currency} today={today} empty="No payments due in the next two weeks." />
        </Card>
      </div>
    </>
  );
}

function InvoiceMiniList({
  items,
  currency,
  today,
  empty,
  overdue,
}: {
  items: ReturnType<typeof dashboardStats>["upcoming"];
  currency: string;
  today: string;
  empty: string;
  overdue?: boolean;
}) {
  if (!items.length) return <p className="px-5 py-8 text-center text-sm text-ink-500">{empty}</p>;
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => {
        const days = diffDays(today, i.due_date);
        const full = i as (typeof items)[number] & { client?: { name: string } | null; is_sample?: boolean };
        return (
          <li key={i.id}>
            <Link href={`/invoices/${i.id}`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-canvas/60">
              <div className="min-w-0">
                <p className="flex items-center gap-2 truncate text-sm font-medium">
                  {full.client?.name ?? "—"} {full.is_sample ? <SampleBadge /> : null}
                </p>
                <p className="text-xs text-ink-500">
                  {i.invoice_number} · {overdue ? `${plural(-days, "day")} overdue` : `due ${relativeDays(days)}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <span className="tabular text-sm font-medium">{formatMoney(balance(i), currency)}</span>
                <span className="hidden sm:inline">
                  <StatusBadge status={i.status} />
                </span>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
