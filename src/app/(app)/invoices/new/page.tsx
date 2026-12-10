import type { Metadata } from "next";
import { Alert, LinkButton, PageHeader } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { todayInTz } from "@/lib/dates";
import { loadClients } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import { InvoiceForm } from "../invoice-form";
import { suggestInvoiceNumber } from "../next-number";

export const metadata: Metadata = { title: "New invoice" };

export default async function NewInvoicePage({ searchParams }: PageProps<"/invoices/new">) {
  const account = await requireAccount();
  const sp = await searchParams;
  const supabase = await createClient();
  const [clients, { data: numbers }, { count: active }] = await Promise.all([
    loadClients(supabase),
    supabase.from("invoices").select("invoice_number"),
    supabase.from("invoices").select("id", { count: "exact", head: true }).neq("status", "paid").eq("is_sample", false),
  ]);
  const limit = account.limits.activeInvoices;
  const atLimit = limit !== null && (active ?? 0) >= limit;
  const clientId = typeof sp.client === "string" && clients.some((c) => c.id === sp.client) ? sp.client : undefined;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title="New invoice" description="Add an invoice you've sent. PayFollow will track it and follow up until it's paid." />
      {atLimit ? (
        <Alert tone="warning" className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <span>You&apos;ve reached the Free plan&apos;s limit of {limit} active invoices. Mark one as paid or upgrade to add more.</span>
          <LinkButton href="/billing" size="sm">
            Upgrade
          </LinkButton>
        </Alert>
      ) : null}
      <InvoiceForm
        clients={clients.map(({ id, name, email }) => ({ id, name, email }))}
        defaults={{
          invoiceNumber: suggestInvoiceNumber((numbers ?? []).map((n) => n.invoice_number)),
          currency: account.profile.default_currency,
          today: todayInTz(account.profile.timezone),
          clientId,
        }}
      />
    </div>
  );
}
