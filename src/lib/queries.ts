import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Client, InvoiceWithClient, Payment } from "./types";
import type { PaymentWithCurrency } from "./stats";

const PAGE = 1000;

/** Fetches every row of a query, page by page (PostgREST caps responses). */
async function fetchAll<T>(build: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return out;
}

export async function loadInvoices(db: SupabaseClient): Promise<InvoiceWithClient[]> {
  return fetchAll((a, b) =>
    db
      .from("invoices")
      .select("*, client:clients(id, name, email, company)")
      .order("due_date", { ascending: false })
      .order("id")
      .range(a, b),
  );
}

export async function loadPaymentsWithCurrency(db: SupabaseClient): Promise<(PaymentWithCurrency & Pick<Payment, "id" | "method">)[]> {
  const rows = await fetchAll<Pick<Payment, "id" | "amount" | "paid_on" | "invoice_id" | "method"> & { invoice: { currency: string } | null }>((a, b) =>
    db.from("payments").select("id, amount, paid_on, invoice_id, method, invoice:invoices(currency)").order("paid_on").order("id").range(a, b),
  );
  return rows.map((p) => ({ id: p.id, amount: Number(p.amount), paid_on: p.paid_on, invoice_id: p.invoice_id, method: p.method, currency: p.invoice?.currency ?? "EUR" }));
}

export async function loadClients(db: SupabaseClient): Promise<Client[]> {
  return fetchAll((a, b) => db.from("clients").select("*").order("name").order("id").range(a, b));
}

export function num<T extends { amount: number | string; amount_paid?: number | string }>(r: T): T {
  return { ...r, amount: Number(r.amount), ...(r.amount_paid !== undefined ? { amount_paid: Number(r.amount_paid) } : {}) };
}
