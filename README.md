# PayFollow

**Get paid faster. Stop chasing invoices.**
PayFollow tracks your invoices and automatically emails polite payment reminders to clients who haven't paid, and stops the moment you record the payment.

Stack: Next.js 16 (App Router, server actions) · Tailwind CSS 4 · Supabase (Postgres, Auth, Storage, row-level security) · Resend · Stripe · Recharts.

---

## Features

| Area | What works |
|---|---|
| Auth | Sign up, log in, email confirmation, password reset, sign out. Protected routes. |
| Dashboard | Total invoiced / paid / outstanding / overdue, received this month, due in 14 days, 6-month chart (with table view), overdue and upcoming lists. Per-currency switch: amounts are never summed across currencies. |
| Invoices | Create / edit / delete, client picker or inline new client, due-date shortcuts, private PDF upload (10 MB), statuses *Pending / Partially paid / Overdue / Paid*, record partial payments, mark as paid, filters and search. |
| Reminders | Editable sequence (default −3, 0, +3, +7, +14 days), on/off per step, global on/off, pause per invoice, manual "send now" with email preview, per-invoice timeline and activity log. |
| Templates | Five editable templates with placeholders (`{{client_name}}`, `{{invoice_number}}`, `{{amount_due}}`, `{{due_date}}`, `{{days_overdue}}`, `{{business_name}}`, `{{payment_instructions}}`) and a live preview. |
| Clients | List, detail with outstanding balance, invoices, payment history and average payment timing. |
| Reports | Collected, outstanding, overdue, average payment delay, on-time rate, 12-month performance, clients with most overdue invoices, aging and per-client behaviour (Business). CSV exports. |
| Billing | Free / Pro / Business via Stripe Checkout + Customer Portal, synced by webhook. |
| Sample data | One click loads realistic demo data, labelled **Sample**. It is never emailed, doesn't count toward limits, and can be removed in one click. |

### Plans
Edit display prices and features in `src/lib/plans.ts`. The amount actually charged is the Stripe Price in `STRIPE_PRICE_PRO` / `STRIPE_PRICE_BUSINESS`.
The Free limit (5 active invoices) is enforced in the database, so it can't be bypassed. *Multiple team members* (Business) is listed as "coming soon" and is **not implemented** in this MVP.

---

## How the reminder automation works

- `GET /api/cron/reminders` is called **hourly** by a real scheduler (Vercel Cron via `vercel.json`, or Supabase `pg_cron`: see `supabase/cron-alternative.sql`). No browser timers are involved.
- Each run: (1) flips past-due invoices to **Overdue** in each user's timezone; (2) for users on Pro/Business with reminders on, during 08:00–20:00 *their* local time, decides which step is due for each unpaid invoice and sends it.
- **No duplicates, by construction.** Every send must first *claim* it in the database (`claim_reminder`), which locks the invoice row and:
  - refuses if the invoice is paid, paused or sample data;
  - allows each (invoice, step) only once ever (unique index);
  - allows at most one email per invoice per day, and one manual reminder per invoice per day;
  - retries a failed send at most 3 times; Resend's `Idempotency-Key` guards against a crash between "sent" and "recorded".
- Recording a payment updates the invoice through a database trigger, so status, dashboard, reports and client history are always consistent, and no further reminder can be claimed.
- If several steps are due at once (scheduler was down), only the most recent is sent. Steps dated before the invoice was added are skipped, and so are steps more than 3 days late.

## Security
- Every table has row-level security: users can only read and write their own rows. Invoices can't reference another user's client (composite foreign keys).
- Plan/subscription rows and reminder logs are **read-only** for users and written only by the server.
- Invoice status and amounts paid are computed by triggers, so client-sent values are ignored.
- PDFs live in a private bucket under `<user_id>/…` and are served through 60-second signed URLs.
- Inputs are validated server-side (zod) and by database constraints. Email content is HTML-escaped and subjects can't inject headers. CSV exports neutralise spreadsheet formulas.

---

## Setup

1. **Supabase**: create a project, then run `supabase/migrations/20261210000000_init.sql` in the SQL editor (or `supabase db push`).
   - Auth → URL configuration: set *Site URL* to your app URL and add `https://YOUR-APP/auth/confirm` to redirect URLs.
   - Auth → Email templates: in *Confirm signup* and *Reset password*, use the link
     `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type={{ .Type }}&next=/dashboard`.
2. **Resend**: verify your sending domain, create an API key, and set `EMAIL_FROM`.
3. **Stripe**: create two monthly Prices (Pro €12, Business €29) and enable the Customer Portal. Add a webhook to `https://YOUR-APP/api/stripe/webhook` with events `checkout.session.completed` and `customer.subscription.created|updated|deleted|paused|resumed`.
4. Copy `.env.example` to `.env.local` and fill it in.
5. `npm install && npm run dev`, then open http://localhost:3000.
6. Deploy (e.g. Vercel). `vercel.json` schedules the hourly reminder run. Set `CRON_SECRET` in the project's env vars.

Without `RESEND_API_KEY`, development logs emails to the console instead of sending them.

## Testing

```bash
npm run typecheck && npm run lint
npm test                  # unit tests: scheduling rules, templates, dates, stats, validation
PGURL=postgresql://postgres@localhost:5432 npm run test:db
                          # creates a throwaway DB, applies a Supabase stub + the migration, then tests
                          # RLS isolation, status triggers, plan limits, duplicate-proof claiming, sample data,
                          # and runs the real scheduled job end-to-end (emails mocked), including concurrent runs
```

## Project layout
```
src/app/                 pages (landing, (auth), (app) dashboard/invoices/clients/reminders/templates/reports/settings/billing)
src/app/api/             cron, Stripe checkout/portal/webhook, CSV export
src/actions/             server actions (all writes)
src/lib/reminders/       schedule.ts (pure rules) · process.ts (scheduled job)
src/lib/                 templates, stats, validation, plans, email, supabase clients
supabase/migrations/     schema, RLS, triggers, functions
tests/                   unit + database tests
```
