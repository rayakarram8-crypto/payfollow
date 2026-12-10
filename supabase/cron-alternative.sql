-- OPTIONAL: run the reminder scheduler from Supabase instead of Vercel Cron.
-- Requires the pg_cron and pg_net extensions (Database → Extensions).
-- Replace the URL and secret, then run once in the SQL editor.
select cron.schedule(
  'payfollow-reminders-hourly',
  '0 * * * *',
  $$
  select net.http_get(
    url := 'https://YOUR-APP-DOMAIN/api/cron/reminders',
    headers := jsonb_build_object('Authorization', 'Bearer YOUR_CRON_SECRET')
  );
  $$
);
