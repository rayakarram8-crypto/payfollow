import type { Metadata } from "next";
import Link from "next/link";
import { Card, cn, EmptyState, Input, LinkButton, PageHeader, SampleBadge, Table, td, th } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { formatMoney } from "@/lib/money";
import { loadClients, loadInvoices, num } from "@/lib/queries";
import { balance } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clients" };

function moneyByCurrency(entries: { amount: number; currency: string }[]): string {
  const m = new Map<string, number>();
  for (const e of entries) if (e.amount > 0) m.set(e.currency, (m.get(e.currency) ?? 0) + e.amount);
  if (!m.size) return "—";
  return [...m].map(([c, a]) => formatMoney(a, c)).join(" + ");
}

export default async function ClientsPage({ searchParams }: PageProps<"/clients">) {
  await requireAccount();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase().slice(0, 100) : "";
  const supabase = await createClient();
  const [clients, invoices] = await Promise.all([loadClients(supabase), loadInvoices(supabase)]);
  const inv = invoices.map(num);

  const rows = clients
    .filter((c) => (q ? [c.name, c.email, c.company].some((v) => v?.toLowerCase().includes(q)) : true))
    .map((c) => {
      const mine = inv.filter((i) => i.client_id === c.id);
      return {
        c,
        count: mine.length,
        overdue: mine.filter((i) => i.status === "overdue").length,
        outstanding: moneyByCurrency(mine.filter((i) => i.status !== "paid").map((i) => ({ amount: balance(i), currency: i.currency }))),
      };
    });

  return (
    <>
      <PageHeader title="Clients" description="Who you work with, and what each of them owes." actions={<LinkButton href="/clients/new">Add client</LinkButton>} />
      <Card>
        <div className="border-b border-line p-4">
          <form role="search" className="sm:w-72">
            <Input name="q" defaultValue={q} placeholder="Search clients…" aria-label="Search clients" />
          </form>
        </div>
        {rows.length === 0 ? (
          <EmptyState
            title={clients.length ? "No clients match" : "No clients yet"}
            description={clients.length ? "Try a different search." : "Add a client, or create one while adding an invoice."}
            action={clients.length ? undefined : <LinkButton href="/clients/new">Add client</LinkButton>}
          />
        ) : (
          <>
            <ul className="divide-y divide-line md:hidden">
              {rows.map(({ c, count, overdue, outstanding }) => (
                <li key={c.id}>
                  <Link href={`/clients/${c.id}`} className="block px-4 py-3 hover:bg-canvas/60">
                    <p className="flex items-center gap-2 text-sm font-medium">
                      {c.name} {c.is_sample ? <SampleBadge /> : null}
                    </p>
                    <p className="text-xs text-ink-500">{c.email}</p>
                    <p className="mt-1 text-xs text-ink-600">
                      {count} invoice{count === 1 ? "" : "s"} · Outstanding {outstanding}
                      {overdue ? <span className="text-red-700"> · {overdue} overdue</span> : null}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
            <div className="hidden md:block">
              <Table>
                <thead>
                  <tr>
                    <th className={th}>Client</th>
                    <th className={th}>Email</th>
                    <th className={cn(th, "text-right")}>Invoices</th>
                    <th className={cn(th, "text-right")}>Overdue</th>
                    <th className={cn(th, "text-right")}>Outstanding</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(({ c, count, overdue, outstanding }) => (
                    <tr key={c.id} className="group hover:bg-canvas/60">
                      <td className={td}>
                        <Link href={`/clients/${c.id}`} className="font-medium group-hover:text-brand-700">
                          {c.name}
                        </Link>
                        {c.is_sample ? <span className="ml-2"><SampleBadge /></span> : null}
                        {c.company ? <span className="block text-xs text-ink-500">{c.company}</span> : null}
                      </td>
                      <td className={cn(td, "text-ink-600")}>{c.email}</td>
                      <td className={cn(td, "tabular text-right")}>{count}</td>
                      <td className={cn(td, "tabular text-right", overdue ? "text-red-700" : "text-ink-400")}>{overdue}</td>
                      <td className={cn(td, "tabular text-right font-medium")}>{outstanding}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
