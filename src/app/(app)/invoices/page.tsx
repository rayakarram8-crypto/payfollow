import type { Metadata } from "next";
import Link from "next/link";
import { Alert, Card, cn, EmptyState, Input, LinkButton, PageHeader, SampleBadge, StatusBadge, Table, td, th } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { diffDays, formatDate, plural, todayInTz } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { loadInvoices, num } from "@/lib/queries";
import { balance } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Invoices" };

const FILTERS = [
  { id: "all", label: "All" },
  { id: "open", label: "Unpaid" },
  { id: "overdue", label: "Overdue" },
  { id: "pending", label: "Pending" },
  { id: "partially_paid", label: "Partially paid" },
  { id: "paid", label: "Paid" },
] as const;

export default async function InvoicesPage({ searchParams }: PageProps<"/invoices">) {
  const account = await requireAccount();
  const sp = await searchParams;
  const status = FILTERS.some((f) => f.id === sp.status) ? (sp.status as (typeof FILTERS)[number]["id"]) : "all";
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase().slice(0, 100) : "";
  const supabase = await createClient();
  const all = (await loadInvoices(supabase)).map(num);
  const today = todayInTz(account.profile.timezone);

  const counts = Object.fromEntries(
    FILTERS.map((f) => [f.id, all.filter((i) => (f.id === "all" ? true : f.id === "open" ? i.status !== "paid" : i.status === f.id)).length]),
  );
  const rows = all
    .filter((i) => (status === "all" ? true : status === "open" ? i.status !== "paid" : i.status === status))
    .filter((i) =>
      q ? [i.invoice_number, i.client?.name, i.client?.email, i.client?.company].some((v) => v?.toLowerCase().includes(q)) : true,
    );

  const activeCount = all.filter((i) => i.status !== "paid" && !i.is_sample).length;
  const limit = account.limits.activeInvoices;

  return (
    <>
      <PageHeader
        title="Invoices"
        description="Everything you've billed, and who still owes you."
        actions={<LinkButton href="/invoices/new">New invoice</LinkButton>}
      />
      {sp.deleted ? <Alert tone="success" className="mb-4">Invoice deleted.</Alert> : null}
      {limit !== null ? (
        <Alert tone={activeCount >= limit ? "warning" : "info"} className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <span>
            {activeCount} of {limit} active invoices used on the Free plan.
          </span>
          <Link href="/billing" className="font-medium text-brand-700 hover:underline">
            Upgrade for unlimited
          </Link>
        </Alert>
      ) : null}

      <Card>
        <div className="flex flex-col gap-3 border-b border-line p-4 md:flex-row md:items-center md:justify-between">
          <nav className="-mx-1 flex gap-1 overflow-x-auto px-1" aria-label="Filter by status">
            {FILTERS.map((f) => (
              <Link
                key={f.id}
                href={`/invoices?status=${f.id}${q ? `&q=${encodeURIComponent(q)}` : ""}`}
                aria-current={status === f.id ? "page" : undefined}
                className={cn(
                  "whitespace-nowrap rounded-lg px-3 py-1.5 text-sm",
                  status === f.id ? "bg-brand-50 font-medium text-brand-700" : "text-ink-600 hover:bg-canvas",
                )}
              >
                {f.label} <span className="tabular text-xs text-ink-400">{counts[f.id]}</span>
              </Link>
            ))}
          </nav>
          <form className="md:w-64" role="search">
            <input type="hidden" name="status" value={status} />
            <Input name="q" defaultValue={q} placeholder="Search client or number…" aria-label="Search invoices" />
          </form>
        </div>

        {rows.length === 0 ? (
          <EmptyState
            title={all.length === 0 ? "No invoices yet" : "No invoices match"}
            description={all.length === 0 ? "Add an invoice and PayFollow will track it until it's paid." : "Try a different filter or search."}
            action={all.length === 0 ? <LinkButton href="/invoices/new">New invoice</LinkButton> : undefined}
          />
        ) : (
          <>
            {/* Mobile list */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((i) => (
                <li key={i.id}>
                  <Link href={`/invoices/${i.id}`} className="block px-4 py-3 hover:bg-canvas/60">
                    <div className="flex items-center justify-between gap-3">
                      <p className="truncate text-sm font-medium">{i.client?.name ?? "—"}</p>
                      <p className="tabular text-sm font-medium">{formatMoney(i.status === "paid" ? i.amount : balance(i), i.currency)}</p>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <p className="text-xs text-ink-500">
                        {i.invoice_number} · due {formatDate(i.due_date)}
                      </p>
                      <span className="flex items-center gap-1.5">
                        {i.is_sample ? <SampleBadge /> : null}
                        <StatusBadge status={i.status} />
                      </span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
            {/* Desktop table */}
            <div className="hidden md:block">
              <Table>
                <thead>
                  <tr>
                    <th className={th}>Invoice</th>
                    <th className={th}>Client</th>
                    <th className={th}>Due</th>
                    <th className={cn(th, "text-right")}>Amount</th>
                    <th className={cn(th, "text-right")}>Balance</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((i) => {
                    const late = diffDays(i.due_date, today);
                    return (
                      <tr key={i.id} className="group hover:bg-canvas/60">
                        <td className={td}>
                          <Link href={`/invoices/${i.id}`} className="font-medium text-navy-900 group-hover:text-brand-700">
                            {i.invoice_number}
                          </Link>
                          {i.is_sample ? <span className="ml-2"><SampleBadge /></span> : null}
                          {i.reminders_paused && i.status !== "paid" ? <span className="ml-2 text-xs text-ink-400">reminders paused</span> : null}
                        </td>
                        <td className={td}>
                          <span className="block max-w-[220px] truncate">{i.client?.name ?? "—"}</span>
                        </td>
                        <td className={td}>
                          {formatDate(i.due_date)}
                          {i.status === "overdue" ? <span className="block text-xs text-red-700">{plural(late, "day")} late</span> : null}
                        </td>
                        <td className={cn(td, "tabular text-right")}>{formatMoney(i.amount, i.currency)}</td>
                        <td className={cn(td, "tabular text-right font-medium")}>{formatMoney(balance(i), i.currency)}</td>
                        <td className={td}>
                          <StatusBadge status={i.status} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
