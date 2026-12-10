export type InvoiceStatus = "pending" | "partially_paid" | "overdue" | "paid";
export type PlanId = "free" | "pro" | "business";
export type TemplateKind = "friendly" | "due_today" | "overdue_1" | "overdue_2" | "final";

export const TEMPLATE_KINDS: TemplateKind[] = ["friendly", "due_today", "overdue_1", "overdue_2", "final"];

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  business_name: string;
  reply_to_email: string | null;
  default_currency: string;
  timezone: string;
  payment_instructions: string;
  brand_color: string;
  reminders_enabled: boolean;
}

export interface Subscription {
  user_id: string;
  plan: PlanId;
  status: string;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
}

export interface Client {
  id: string;
  user_id: string;
  name: string;
  email: string;
  company: string | null;
  notes: string | null;
  is_sample: boolean;
  created_at: string;
}

export interface Invoice {
  id: string;
  user_id: string;
  client_id: string;
  invoice_number: string;
  amount: number;
  currency: string;
  issue_date: string; // YYYY-MM-DD
  due_date: string; // YYYY-MM-DD
  notes: string | null;
  pdf_path: string | null;
  status: InvoiceStatus;
  amount_paid: number;
  paid_at: string | null;
  reminders_paused: boolean;
  is_sample: boolean;
  created_at: string;
}

export interface InvoiceWithClient extends Invoice {
  client: Pick<Client, "id" | "name" | "email" | "company"> | null;
}

export interface Payment {
  id: string;
  user_id: string;
  invoice_id: string;
  amount: number;
  paid_on: string;
  method: string | null;
  note: string | null;
  created_at: string;
}

export interface EmailTemplate {
  id: string;
  user_id: string;
  kind: TemplateKind;
  name: string;
  subject: string;
  body: string;
  updated_at: string;
}

export interface ReminderStep {
  id: string;
  user_id: string;
  template_kind: TemplateKind;
  offset_days: number;
  enabled: boolean;
}

export interface ReminderLog {
  id: string;
  invoice_id: string;
  step_id: string | null;
  trigger: "auto" | "manual";
  template_kind: TemplateKind;
  scheduled_for: string;
  status: "sending" | "sent" | "failed" | "skipped";
  attempts: number;
  to_email: string | null;
  subject: string | null;
  error: string | null;
  created_at: string;
  sent_at: string | null;
}

export type ActionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
};
