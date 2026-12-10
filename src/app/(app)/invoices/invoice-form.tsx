"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { saveInvoice } from "@/actions/invoices";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input, Select, Textarea } from "@/components/ui";
import { addDays } from "@/lib/dates";
import { CURRENCIES } from "@/lib/money";
import type { ActionState, Client, Invoice } from "@/lib/types";

export function InvoiceForm({
  clients,
  invoice,
  defaults,
}: {
  clients: Pick<Client, "id" | "name" | "email">[];
  invoice?: Invoice;
  defaults: { invoiceNumber: string; currency: string; today: string; clientId?: string };
}) {
  const [state, action] = useActionState<ActionState, FormData>(saveInvoice, {});
  const [clientId, setClientId] = useState(invoice?.client_id ?? defaults.clientId ?? (clients.length ? "" : "new"));
  const [issue, setIssue] = useState(invoice?.issue_date ?? defaults.today);
  const [due, setDue] = useState(invoice?.due_date ?? addDays(defaults.today, 14));
  const fe = state.fieldErrors ?? {};
  const currencies = CURRENCIES.includes(defaults.currency as never) ? CURRENCIES : [defaults.currency, ...CURRENCIES];

  return (
    <form action={action} className="space-y-6" noValidate>
      {invoice ? <input type="hidden" name="id" value={invoice.id} /> : null}
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}

      <Card className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Client</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Bill to" htmlFor="client_id" error={fe.client_id} className="sm:col-span-2">
            <Select id="client_id" name="client_id" value={clientId} onChange={(e) => setClientId(e.target.value)}>
              <option value="" disabled>
                Choose a client…
              </option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
              <option value="new">+ Add a new client</option>
            </Select>
          </Field>
          {clientId === "new" ? (
            <>
              <Field label="Client name" htmlFor="new_client_name" error={fe.new_client_name}>
                <Input id="new_client_name" name="new_client_name" placeholder="e.g. Sofia Martins" autoComplete="off" />
              </Field>
              <Field label="Client email" htmlFor="new_client_email" hint="Reminders are sent here." error={fe.new_client_email}>
                <Input id="new_client_email" name="new_client_email" type="email" placeholder="accounts@client.com" autoComplete="off" />
              </Field>
            </>
          ) : null}
        </div>
      </Card>

      <Card className="p-5 sm:p-6">
        <h2 className="text-sm font-semibold">Invoice details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Invoice number" htmlFor="invoice_number" error={fe.invoice_number}>
            <Input id="invoice_number" name="invoice_number" defaultValue={invoice?.invoice_number ?? defaults.invoiceNumber} required />
          </Field>
          <div className="grid grid-cols-[1fr_7rem] gap-3">
            <Field label="Amount" htmlFor="amount" error={fe.amount}>
              <Input id="amount" name="amount" inputMode="decimal" placeholder="0.00" defaultValue={invoice ? String(invoice.amount) : ""} required />
            </Field>
            <Field label="Currency" htmlFor="currency" error={fe.currency}>
              <Select id="currency" name="currency" defaultValue={invoice?.currency ?? defaults.currency}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Issue date" htmlFor="issue_date" error={fe.issue_date}>
            <Input id="issue_date" name="issue_date" type="date" value={issue} onChange={(e) => setIssue(e.target.value)} required />
          </Field>
          <Field
            label="Payment due date"
            htmlFor="due_date"
            error={fe.due_date}
            hint={
              <span className="flex flex-wrap gap-2">
                Quick set:
                {[7, 14, 30].map((d) => (
                  <button key={d} type="button" className="font-medium text-brand-600 hover:underline" onClick={() => issue && setDue(addDays(issue, d))}>
                    {d} days
                  </button>
                ))}
              </span>
            }
          >
            <Input id="due_date" name="due_date" type="date" value={due} min={issue} onChange={(e) => setDue(e.target.value)} required />
          </Field>
          <Field label="Notes (optional)" htmlFor="notes" hint="Private — not included in emails." error={fe.notes} className="sm:col-span-2">
            <Textarea id="notes" name="notes" rows={3} defaultValue={invoice?.notes ?? ""} />
          </Field>
          <Field
            label={invoice?.pdf_path ? "Replace invoice PDF (optional)" : "Invoice PDF (optional)"}
            htmlFor="pdf"
            hint="PDF up to 10 MB. Stored privately — only you can open it."
            error={fe.pdf}
            className="sm:col-span-2"
          >
            <Input id="pdf" name="pdf" type="file" accept="application/pdf" className="h-auto py-2 file:mr-3 file:rounded-md file:border-0 file:bg-canvas file:px-3 file:py-1 file:text-sm" />
          </Field>
        </div>
      </Card>

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={invoice ? `/invoices/${invoice.id}` : "/invoices"} className="inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-medium text-ink-600 hover:bg-white">
          Cancel
        </Link>
        <SubmitButton pendingText="Saving…">{invoice ? "Save changes" : "Create invoice"}</SubmitButton>
      </div>
    </form>
  );
}
