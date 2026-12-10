-- PayFollow initial schema
-- Every business table carries user_id and is protected by row level security so a user
-- can only ever read or change their own data. Plan/subscription data and reminder logs
-- are read-only for users: they are written by the server (service role) only.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Profiles (business settings)
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text not null default '',
  business_name text not null default '',
  reply_to_email text,
  default_currency char(3) not null default 'EUR' check (default_currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'UTC',
  payment_instructions text not null default '',
  brand_color text not null default '#2563eb' check (brand_color ~ '^#[0-9a-fA-F]{6}$'),
  reminders_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_timezone_len check (char_length(timezone) between 1 and 64),
  constraint profiles_business_name_len check (char_length(business_name) <= 120),
  constraint profiles_payment_instructions_len check (char_length(payment_instructions) <= 2000)
);

-- ---------------------------------------------------------------------------
-- Subscriptions (written only by the Stripe webhook / server)
-- ---------------------------------------------------------------------------
create table public.subscriptions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  plan text not null default 'free' check (plan in ('free', 'pro', 'business')),
  status text not null default 'active',
  stripe_customer_id text unique,
  stripe_subscription_id text unique,
  stripe_price_id text,
  current_period_end timestamptz,
  cancel_at_period_end boolean not null default false,
  updated_at timestamptz not null default now()
);

-- Effective plan: a paid plan only counts while the Stripe subscription is in good standing.
create or replace function public.effective_plan(p_user_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select case
              when s.plan <> 'free' and s.status in ('active', 'trialing', 'past_due') then s.plan
              else 'free'
            end
       from public.subscriptions s
      where s.user_id = p_user_id),
    'free');
$$;

-- ---------------------------------------------------------------------------
-- Clients
-- ---------------------------------------------------------------------------
create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  company text,
  notes text check (notes is null or char_length(notes) <= 2000),
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id)
);
create index clients_user_idx on public.clients (user_id, name);

-- ---------------------------------------------------------------------------
-- Invoices
-- ---------------------------------------------------------------------------
create table public.invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null,
  invoice_number text not null check (char_length(invoice_number) between 1 and 60),
  amount numeric(14, 2) not null check (amount > 0 and amount < 1000000000),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  issue_date date not null,
  due_date date not null,
  notes text check (notes is null or char_length(notes) <= 4000),
  pdf_path text,
  status text not null default 'pending' check (status in ('pending', 'partially_paid', 'overdue', 'paid')),
  amount_paid numeric(14, 2) not null default 0,
  paid_at date,
  reminders_paused boolean not null default false,
  is_sample boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  unique (user_id, invoice_number),
  constraint invoices_due_after_issue check (due_date >= issue_date),
  -- the client must belong to the same user
  constraint invoices_client_fk foreign key (client_id, user_id)
    references public.clients (id, user_id) on delete restrict
);
create index invoices_user_status_idx on public.invoices (user_id, status);
create index invoices_user_due_idx on public.invoices (user_id, due_date);
create index invoices_client_idx on public.invoices (client_id);
create index invoices_open_idx on public.invoices (due_date) where status <> 'paid';

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create table public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  invoice_id uuid not null,
  amount numeric(14, 2) not null check (amount > 0),
  paid_on date not null,
  method text check (method is null or char_length(method) <= 60),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  constraint payments_invoice_fk foreign key (invoice_id, user_id)
    references public.invoices (id, user_id) on delete cascade
);
create index payments_invoice_idx on public.payments (invoice_id);
create index payments_user_date_idx on public.payments (user_id, paid_on);

-- ---------------------------------------------------------------------------
-- Email templates and reminder sequence
-- ---------------------------------------------------------------------------
create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('friendly', 'due_today', 'overdue_1', 'overdue_2', 'final')),
  name text not null check (char_length(name) between 1 and 80),
  subject text not null check (char_length(subject) between 1 and 200),
  body text not null check (char_length(body) between 1 and 5000),
  updated_at timestamptz not null default now(),
  unique (user_id, kind)
);

create table public.reminder_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  template_kind text not null check (template_kind in ('friendly', 'due_today', 'overdue_1', 'overdue_2', 'final')),
  -- days relative to the due date: negative = before, 0 = on the due date, positive = after
  offset_days integer not null check (offset_days between -30 and 120),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, offset_days)
);
create index reminder_steps_user_idx on public.reminder_steps (user_id, offset_days);

-- ---------------------------------------------------------------------------
-- Reminder log: the source of truth for "was this email sent?"
-- step_id deliberately has no foreign key: deleting a step must not erase the fact
-- that it was already sent for an invoice.
-- ---------------------------------------------------------------------------
create table public.reminder_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  invoice_id uuid not null references public.invoices (id) on delete cascade,
  step_id uuid,
  trigger text not null check (trigger in ('auto', 'manual')),
  template_kind text not null,
  scheduled_for date not null,
  status text not null check (status in ('sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  to_email text,
  subject text,
  provider_message_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sent_at timestamptz
);
-- one email per automated step per invoice, ever
create unique index reminder_logs_step_once on public.reminder_logs (invoice_id, step_id) where step_id is not null;
-- at most one manual reminder per invoice per day (protects against double clicks)
create unique index reminder_logs_manual_daily on public.reminder_logs (invoice_id, scheduled_for) where trigger = 'manual';
create index reminder_logs_user_idx on public.reminder_logs (user_id, created_at desc);
create index reminder_logs_invoice_idx on public.reminder_logs (invoice_id, created_at desc);

-- ---------------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create trigger profiles_touch before update on public.profiles for each row execute function public.touch_updated_at();
create trigger clients_touch before update on public.clients for each row execute function public.touch_updated_at();
create trigger invoices_touch before update on public.invoices for each row execute function public.touch_updated_at();
create trigger templates_touch before update on public.email_templates for each row execute function public.touch_updated_at();
create trigger reminder_logs_touch before update on public.reminder_logs for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Invoice status logic (single source of truth)
-- ---------------------------------------------------------------------------
create or replace function public.user_today(p_user_id uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (now() at time zone coalesce(
            (select p.timezone from public.profiles p
              where p.id = p_user_id and p.timezone in (select name from pg_timezone_names)),
            'UTC'))::date;
$$;

create or replace function public.compute_invoice_status(p_amount numeric, p_paid numeric, p_due date, p_today date)
returns text
language sql
immutable
as $$
  select case
    when p_paid >= p_amount then 'paid'
    when p_due < p_today then 'overdue'
    when p_paid > 0 then 'partially_paid'
    else 'pending'
  end;
$$;

-- Keeps amount_paid / paid_at / status consistent whenever an invoice is written.
create or replace function public.invoices_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_paid numeric;
  v_last date;
begin
  if tg_op = 'INSERT' then
    v_paid := 0;
    v_last := null;
  else
    select coalesce(sum(amount), 0), max(paid_on) into v_paid, v_last
      from public.payments where invoice_id = new.id;
  end if;

  if v_paid > new.amount then
    raise exception 'Invoice amount cannot be lower than the % already paid', v_paid
      using errcode = 'check_violation';
  end if;

  new.amount_paid := v_paid;
  new.status := public.compute_invoice_status(new.amount, v_paid, new.due_date, public.user_today(new.user_id));
  new.paid_at := case when new.status = 'paid' then v_last else null end;
  return new;
end $$;

create trigger invoices_status before insert or update on public.invoices
  for each row execute function public.invoices_before_write();

-- Free plan: at most 5 active (unpaid) real invoices.
create or replace function public.enforce_invoice_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_active integer;
begin
  if new.is_sample then
    return new;
  end if;
  if public.effective_plan(new.user_id) = 'free' then
    select count(*) into v_active
      from public.invoices
     where user_id = new.user_id and status <> 'paid' and not is_sample;
    if v_active >= 5 then
      raise exception 'PLAN_LIMIT: The Free plan allows up to 5 active invoices. Upgrade to Pro for unlimited invoices.'
        using errcode = 'P0001';
    end if;
  end if;
  return new;
end $$;

create trigger invoices_limit before insert on public.invoices
  for each row execute function public.enforce_invoice_limit();

-- Payments: reject overpayment, then refresh the parent invoice.
create or replace function public.payments_validate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_amount numeric;
  v_paid numeric;
begin
  select amount into v_amount from public.invoices where id = new.invoice_id for update;
  select coalesce(sum(amount), 0) into v_paid
    from public.payments
   where invoice_id = new.invoice_id and (tg_op = 'INSERT' or id <> new.id);
  if v_paid + new.amount > v_amount then
    raise exception 'OVERPAYMENT: Payment exceeds the remaining balance of %', v_amount - v_paid
      using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger payments_validate before insert or update on public.payments
  for each row execute function public.payments_validate();

create or replace function public.payments_after_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- a no-op update re-runs invoices_before_write, which recomputes everything
  update public.invoices set updated_at = now()
   where id = coalesce(new.invoice_id, old.invoice_id);
  return null;
end $$;

create trigger payments_refresh after insert or update or delete on public.payments
  for each row execute function public.payments_after_change();

-- Called by the scheduler: flips invoices to overdue in each user's own timezone.
create or replace function public.refresh_overdue_statuses()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  update public.invoices i
     set updated_at = now()
   where i.status in ('pending', 'partially_paid')
     and i.due_date < public.user_today(i.user_id);
  get diagnostics v_count = row_count;
  return v_count;
end $$;

-- ---------------------------------------------------------------------------
-- Reminder claiming: the only way an automated email gets permission to send.
-- Returns the log id if (and only if) this caller now owns the send.
-- ---------------------------------------------------------------------------
create or replace function public.claim_reminder(
  p_invoice_id uuid,
  p_step_id uuid,
  p_trigger text,
  p_template_kind text,
  p_scheduled_for date,
  p_to_email text,
  p_subject text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inv public.invoices%rowtype;
  v_id uuid;
begin
  -- lock the invoice so a concurrent payment or claim waits for us
  select * into v_inv from public.invoices where id = p_invoice_id for update;
  if not found or v_inv.status = 'paid' or v_inv.amount_paid >= v_inv.amount then
    return null;
  end if;
  if p_trigger = 'auto' then
    if v_inv.reminders_paused or v_inv.is_sample then
      return null;
    end if;
    -- never two reminders for the same invoice on the same day
    if exists (select 1 from public.reminder_logs
                where invoice_id = p_invoice_id and scheduled_for = p_scheduled_for
                  and status in ('sending', 'sent')
                  and step_id is distinct from p_step_id) then
      return null;
    end if;
  end if;

  if p_trigger = 'auto' then
    insert into public.reminder_logs
      (user_id, invoice_id, step_id, trigger, template_kind, scheduled_for, status, attempts, to_email, subject)
    values
      (v_inv.user_id, p_invoice_id, p_step_id, 'auto', p_template_kind, p_scheduled_for, 'sending', 1, p_to_email, p_subject)
    on conflict (invoice_id, step_id) where step_id is not null
    do update set status = 'sending',
                  attempts = public.reminder_logs.attempts + 1,
                  error = null,
                  to_email = excluded.to_email,
                  subject = excluded.subject
      -- retry only failed sends, or sends that crashed mid-flight, a limited number of times
      where (public.reminder_logs.status = 'failed'
             or (public.reminder_logs.status = 'sending' and public.reminder_logs.updated_at < now() - interval '15 minutes'))
        and public.reminder_logs.attempts < 3
        and public.reminder_logs.created_at > now() - interval '20 hours'
    returning id into v_id;
  else
    insert into public.reminder_logs
      (user_id, invoice_id, step_id, trigger, template_kind, scheduled_for, status, attempts, to_email, subject)
    values
      (v_inv.user_id, p_invoice_id, null, 'manual', p_template_kind, p_scheduled_for, 'sending', 1, p_to_email, p_subject)
    on conflict (invoice_id, scheduled_for) where trigger = 'manual'
    do update set status = 'sending', attempts = public.reminder_logs.attempts + 1, error = null
      where public.reminder_logs.status = 'failed' and public.reminder_logs.attempts < 3
    returning id into v_id;
  end if;
  return v_id;
end $$;

-- Records steps that were passed over (e.g. the invoice was created late) so they never fire later.
create or replace function public.skip_reminder(p_invoice_id uuid, p_step_id uuid, p_template_kind text, p_scheduled_for date)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.reminder_logs (user_id, invoice_id, step_id, trigger, template_kind, scheduled_for, status)
  select i.user_id, i.id, p_step_id, 'auto', p_template_kind, p_scheduled_for, 'skipped'
    from public.invoices i where i.id = p_invoice_id
  on conflict (invoice_id, step_id) where step_id is not null do nothing;
$$;

-- These functions are for the server (service role) only.
revoke all on function public.claim_reminder(uuid, uuid, text, text, date, text, text) from public, anon, authenticated;
revoke all on function public.skip_reminder(uuid, uuid, text, date) from public, anon, authenticated;
revoke all on function public.refresh_overdue_statuses() from public, anon, authenticated;
revoke all on function public.user_today(uuid) from public, anon, authenticated;
revoke all on function public.effective_plan(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Defaults for new users
-- ---------------------------------------------------------------------------
create or replace function public.install_defaults(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.email_templates (user_id, kind, name, subject, body) values
  (p_user_id, 'friendly', 'Friendly reminder',
   'Friendly reminder: invoice {{invoice_number}} is due on {{due_date}}',
   E'Hi {{client_name}},\n\nI hope you''re doing well. This is a friendly reminder that invoice {{invoice_number}} for {{amount_due}} is due on {{due_date}}.\n\n{{payment_instructions}}\n\nIf you''ve already arranged payment, thank you, and please ignore this message.\n\nBest regards,\n{{business_name}}'),
  (p_user_id, 'due_today', 'Payment due today',
   'Invoice {{invoice_number}} is due today',
   E'Hi {{client_name}},\n\nJust a quick note that invoice {{invoice_number}} for {{amount_due}} is due today ({{due_date}}).\n\n{{payment_instructions}}\n\nThank you for your business.\n\nBest regards,\n{{business_name}}'),
  (p_user_id, 'overdue_1', 'First overdue notice',
   'Invoice {{invoice_number}} is now overdue',
   E'Hi {{client_name}},\n\nOur records show that invoice {{invoice_number}} for {{amount_due}} was due on {{due_date}} and is now {{days_overdue}} days overdue.\n\n{{payment_instructions}}\n\nIf payment is already on its way, please disregard this email. Otherwise, could you let me know when we can expect it?\n\nKind regards,\n{{business_name}}'),
  (p_user_id, 'overdue_2', 'Second overdue notice',
   'Second reminder: invoice {{invoice_number}} is {{days_overdue}} days overdue',
   E'Hi {{client_name}},\n\nI''m following up on invoice {{invoice_number}} for {{amount_due}}, which was due on {{due_date}} and remains unpaid.\n\n{{payment_instructions}}\n\nPlease let me know if there is any issue with the invoice that I can help resolve.\n\nKind regards,\n{{business_name}}'),
  (p_user_id, 'final', 'Final payment reminder',
   'Final reminder: invoice {{invoice_number}} ({{amount_due}})',
   E'Hi {{client_name}},\n\nThis is a final reminder that invoice {{invoice_number}} for {{amount_due}} was due on {{due_date}} and is now {{days_overdue}} days overdue.\n\n{{payment_instructions}}\n\nPlease arrange payment as soon as possible, or reply to this email so we can agree on a solution.\n\nRegards,\n{{business_name}}')
  on conflict (user_id, kind) do nothing;

  insert into public.reminder_steps (user_id, template_kind, offset_days) values
    (p_user_id, 'friendly', -3),
    (p_user_id, 'due_today', 0),
    (p_user_id, 'overdue_1', 3),
    (p_user_id, 'overdue_2', 7),
    (p_user_id, 'final', 14)
  on conflict (user_id, offset_days) do nothing;
end $$;
revoke all on function public.install_defaults(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, business_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'business_name', '')
  )
  on conflict (id) do nothing;
  insert into public.subscriptions (user_id) values (new.id) on conflict (user_id) do nothing;
  perform public.install_defaults(new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Sample (demo) data: flagged is_sample, uses example.com addresses, never emailed,
-- never counted toward plan limits, removable in one click.
-- ---------------------------------------------------------------------------
create or replace function public.load_sample_data()
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_today date;
  v_cur char(3);
  c1 uuid; c2 uuid; c3 uuid; c4 uuid; c5 uuid;
  i uuid;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  if exists (select 1 from public.invoices where user_id = v_uid and is_sample) then
    return;
  end if;
  select (now() at time zone case when p.timezone in (select name from pg_timezone_names) then p.timezone else 'UTC' end)::date,
         p.default_currency
    into v_today, v_cur
    from public.profiles p where p.id = v_uid;
  v_today := coalesce(v_today, current_date);
  v_cur := coalesce(v_cur, 'EUR');

  insert into public.clients (user_id, name, email, company, is_sample) values
    (v_uid, 'Sofia Martins', 'sofia@northwind-studio.example.com', 'Northwind Studio', true) returning id into c1;
  insert into public.clients (user_id, name, email, company, is_sample) values
    (v_uid, 'James Carter', 'james@carter-architects.example.com', 'Carter Architects', true) returning id into c2;
  insert into public.clients (user_id, name, email, company, is_sample) values
    (v_uid, 'Lena Vogel', 'lena@bluepeak.example.com', 'Bluepeak Marketing', true) returning id into c3;
  insert into public.clients (user_id, name, email, company, is_sample) values
    (v_uid, 'Omar Haddad', 'omar@haddad-consulting.example.com', 'Haddad Consulting', true) returning id into c4;
  insert into public.clients (user_id, name, email, company, is_sample) values
    (v_uid, 'Emma Lindqvist', 'emma@fjord-goods.example.com', 'Fjord Goods', true) returning id into c5;

  -- Paid invoices across the last six months (some late, some on time)
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c1, 'DEMO-1001', 2400, v_cur, v_today - 170, v_today - 140, 'Brand identity package', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 2400, v_today - 138, 'Bank transfer');

  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c2, 'DEMO-1002', 5200, v_cur, v_today - 150, v_today - 120, 'Concept design phase', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 5200, v_today - 105, 'Bank transfer');

  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c3, 'DEMO-1003', 1800, v_cur, v_today - 120, v_today - 90, 'Social media campaign, March', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 1800, v_today - 91, 'Card');

  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c4, 'DEMO-1004', 3600, v_cur, v_today - 100, v_today - 70, 'Strategy workshop (2 days)', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 3600, v_today - 52, 'Bank transfer');

  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c1, 'DEMO-1005', 1250, v_cur, v_today - 75, v_today - 45, 'Website copy edits', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 1250, v_today - 44, 'Bank transfer');

  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c5, 'DEMO-1006', 980, v_cur, v_today - 50, v_today - 20, 'Product photography', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 980, v_today - 12, 'PayPal');

  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c2, 'DEMO-1007', 4100, v_cur, v_today - 35, v_today - 5, 'Planning permission drawings', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 4100, v_today - 2, 'Bank transfer');

  -- Partially paid, not yet due
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c3, 'DEMO-1008', 3000, v_cur, v_today - 10, v_today + 20, 'Quarterly retainer', true) returning id into i;
  insert into public.payments (user_id, invoice_id, amount, paid_on, method) values (v_uid, i, 1000, v_today - 3, 'Bank transfer');

  -- Overdue
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c4, 'DEMO-1009', 2750, v_cur, v_today - 40, v_today - 10, 'Market research report', true);
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c4, 'DEMO-1010', 1400, v_cur, v_today - 25, v_today - 4, 'Follow-up interviews', true);
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c5, 'DEMO-1011', 620, v_cur, v_today - 45, v_today - 15, 'Lookbook retouching', true);

  -- Pending, upcoming
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c1, 'DEMO-1012', 1900, v_cur, v_today - 5, v_today + 2, 'Landing page design', true);
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c2, 'DEMO-1013', 6500, v_cur, v_today - 2, v_today + 28, 'Technical drawings phase 2', true);
  insert into public.invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, notes, is_sample)
  values (v_uid, c5, 'DEMO-1014', 840, v_cur, v_today, v_today + 14, 'Seasonal catalogue shoot', true);
end $$;

create or replace function public.clear_sample_data()
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;
  delete from public.invoices where user_id = v_uid and is_sample;
  delete from public.clients c where c.user_id = v_uid and c.is_sample
    and not exists (select 1 from public.invoices i where i.client_id = c.id);
end $$;

revoke all on function public.load_sample_data() from public, anon;
revoke all on function public.clear_sample_data() from public, anon;
grant execute on function public.load_sample_data() to authenticated;
grant execute on function public.clear_sample_data() to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.subscriptions enable row level security;
alter table public.clients enable row level security;
alter table public.invoices enable row level security;
alter table public.payments enable row level security;
alter table public.email_templates enable row level security;
alter table public.reminder_steps enable row level security;
alter table public.reminder_logs enable row level security;

create policy "own profile: read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile: update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own subscription: read" on public.subscriptions for select to authenticated using (user_id = (select auth.uid()));

create policy "own clients" on public.clients for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own invoices" on public.invoices for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own payments" on public.payments for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own templates: read" on public.email_templates for select to authenticated using (user_id = (select auth.uid()));
create policy "own templates: update" on public.email_templates for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own steps" on public.reminder_steps for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "own reminder logs: read" on public.reminder_logs for select to authenticated using (user_id = (select auth.uid()));

-- Users may not change stored status/amount_paid/paid_at directly: those are computed by the
-- trigger above regardless of what is sent. Users also cannot touch the subscription row or
-- write reminder logs (no policies => denied).

-- ---------------------------------------------------------------------------
-- Storage: private bucket for invoice PDFs, files live under "<user_id>/..."
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoice-pdfs', 'invoice-pdfs', false, 10485760, array['application/pdf'])
on conflict (id) do nothing;

create policy "own invoice pdfs: read" on storage.objects for select to authenticated
  using (bucket_id = 'invoice-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own invoice pdfs: insert" on storage.objects for insert to authenticated
  with check (bucket_id = 'invoice-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own invoice pdfs: update" on storage.objects for update to authenticated
  using (bucket_id = 'invoice-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy "own invoice pdfs: delete" on storage.objects for delete to authenticated
  using (bucket_id = 'invoice-pdfs' and (storage.foldername(name))[1] = (select auth.uid())::text);
