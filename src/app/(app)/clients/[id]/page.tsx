import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, CardHeader, cn, LinkButton, SampleBadge, Stat, StatusBadge, Table, td, th } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { delayLabel, formatDate } from "@/lib/dates";
import { formatMoney, sum } from "@/lib/money";
import { num } from "@/lib/queries";
import { balance, paymentDelay } from "@/lib/stats";
import { createClient } from "@/lib/supabase/server";
import type { Client, Invoice, Payment } from "@/lib/types";
import { DeleteClientButton } from "../client-form";

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: PageProps<"/clients/[id]">) {
  const { id } = await params;
  const account = await requireAccount();
  const supabase = await createClient();
  const { data: client } = await supabase.from("clients").select("*").eq("id", id).maybeSingle<Client>();
  if (!client) notFound();
  const [{ data: invRaw }, { data: payRaw }] = await Promise.all([
    supabase.from("invoices").select("*").eq("client_id", id).order("due_date", { ascending: false }),
    supabase.from("payments").select("*, invoice:invoices!inner(invoice_number, currency, client_id)").eq("invoice.client_id", id).order("paid_on", { ascending: false }),
  ]);
  const invoices = ((invRaw ?? []) as Invoice[]).map(num);
  const payments = (payRaw ?? []) as (Payment & { invoice: { invoice_number: string; currency: string } })[];

  const currency = invoices[0]?.currency ?? account.profile.default_currency;
  const same = invoices.filter((i) => i.currency === currency);
  const mixed = invoices.some((i) => i.currency !== currency);
  const delays = invoices.map(paymentDelay).filter((d): d is number => d !== null);
  const avgDelay = delays.length ? Math.round(delays.reduce((a, b) => a + b, 0) / delays.length) : null;

  return (
    <>
      <div className="mb-6">
        <Link href="/clients" className="text-sm text-ink-500 hover:text-navy-900">
          ← Clients
        </Link>
        <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h1 className="flex items-center gap-3 text-2xl font-semibold tracking-tight">
              {client.name} {client.is_sample ? <SampleBadge /> : null}
            </h1>
            <p className="mt-1 text-sm text-ink-500">
              {client.company ? `${client.company} · ` : ""}
              {client.email}
            </p>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            <LinkButton href={`/invoices/new?client=${client.id}`}>New invoice</LinkButton>
            <LinkButton href={`/clients/${client.id}/edit`} variant="secondary">
              Edit
            </LinkButton>
            {invoices.length === 0 ? <DeleteClientButton id={client.id} name={client.name} /> : null}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat label={`Outstanding${mixed ? ` (${currency})` : ""}`} value={formatMoney(sum(same.filter((i) => i.status !== "paid").map(balance)), currency)} />
        <Stat
          label="Overdue invoices"
          value={invoices.filter((i) => i.status === "overdue").length}
          tone={invoices.some((i) => i.status === "overdue") ? "danger" : undefined}
        />
        <Stat label={`Total paid${mixed ? ` (${currency})` : ""}`} value={formatMoney(sum(same.map((i) => i.amount_paid)), currency)} />
        <Stat
          label="Average payment timing"
          value={delayLabel(avgDelay)}
          sub={delays.length ? `Across ${delays.length} paid invoice${delays.length === 1 ? "" : "s"}` : "No paid invoices yet"}
        />
      </div>

      {client.notes ? (
        <Card className="mt-6 p-5">
          <p className="text-xs text-ink-500">Notes</p>
          <p className="mt-1 whitespace-pre-wrap text-sm">{client.notes}</p>
        </Card>
      ) : null}

      <Card className="mt-6">
        <CardHeader title="Invoices" />
        {invoices.length ? (
          <Table>
            <thead>
              <tr>
                <th className={th}>Invoice</th>
                <th className={th}>Issued</th>
                <th className={th}>Due</th>
                <th className={cn(th, "text-right")}>Amount</th>
                <th className={cn(th, "text-right")}>Balance</th>
                <th className={th}>Status</th>
              </tr>
            </thead>
            <tbody>
              {invoices.map((i) => (
                <tr key={i.id} className="group hover:bg-canvas/60">
                  <td className={td}>
                    <Link href={`/invoices/${i.id}`} className="font-medium group-hover:text-brand-700">
                      {i.invoice_number}
                    </Link>
                  </td>
                  <td className={td}>{formatDate(i.issue_date)}</td>
                  <td className={td}>{formatDate(i.due_date)}</td>
                  <td className={cn(td, "tabular text-right")}>{formatMoney(i.amount, i.currency)}</td>
                  <td className={cn(td, "tabular text-right font-medium")}>{formatMoney(balance(i), i.currency)}</td>
                  <td className={td}>
                    <StatusBadge status={i.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <p className="px-5 py-6 text-sm text-ink-500">No invoices for this client yet.</p>
        )}
      </Card>

      <Card className="mt-6">
        <CardHeader title="Payment history" />
        {payments.length ? (
          <ul className="divide-y divide-line">
            {payments.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium">{p.invoice.invoice_number}</p>
                  <p className="text-xs text-ink-500">
                    {formatDate(p.paid_on)}
                    {p.method ? ` · ${p.method}` : ""}
                  </p>
                </div>
                <span className="tabular font-medium">{formatMoney(Number(p.amount), p.invoice.currency)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="px-5 py-6 text-sm text-ink-500">No payments received yet.</p>
        )}
      </Card>
    </>
  );
}
