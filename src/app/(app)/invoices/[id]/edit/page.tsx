import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { todayInTz } from "@/lib/dates";
import { loadClients, num } from "@/lib/queries";
import { createClient } from "@/lib/supabase/server";
import type { Invoice } from "@/lib/types";
import { InvoiceForm } from "../../invoice-form";

export const metadata: Metadata = { title: "Edit invoice" };

export default async function EditInvoicePage({ params }: PageProps<"/invoices/[id]/edit">) {
  const { id } = await params;
  const account = await requireAccount();
  const supabase = await createClient();
  const { data: invoice } = await supabase.from("invoices").select("*").eq("id", id).maybeSingle<Invoice>();
  if (!invoice) notFound();
  const clients = await loadClients(supabase);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={`Edit ${invoice.invoice_number}`} />
      <InvoiceForm
        invoice={num(invoice)}
        clients={clients.map(({ id, name, email }) => ({ id, name, email }))}
        defaults={{ invoiceNumber: invoice.invoice_number, currency: invoice.currency, today: todayInTz(account.profile.timezone) }}
      />
    </div>
  );
}
