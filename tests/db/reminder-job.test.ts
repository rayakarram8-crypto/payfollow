/**
 * Runs the real scheduled reminder job against the real schema (see pg-supabase.ts) with the
 * email provider mocked. Set TEST_DATABASE_URL to enable.
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { pgSupabase } from "./pg-supabase";

const sent: { to: string; subject: string; key: string; text: string }[] = [];
let failNext = false;
vi.mock("@/lib/email", () => ({
  EmailError: class EmailError extends Error {},
  sendEmail: vi.fn(async (m: { to: string; subject: string; idempotencyKey: string; text: string }) => {
    if (failNext) {
      failNext = false;
      const { EmailError } = await import("@/lib/email");
      throw new EmailError("Email provider error (500): boom");
    }
    sent.push({ to: m.to, subject: m.subject, key: m.idempotencyKey, text: m.text });
    return { id: `msg-${sent.length}`, dryRun: false };
  }),
}));

const { runReminderJob } = await import("@/lib/reminders/process");

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;
let db: Client;

// Fixed "now": 10:00 UTC, inside the 08:00-20:00 send window for UTC users.
const day = (iso: string) => new Date(`${iso}T10:00:00Z`);

async function setupUser(plan: "free" | "pro" = "pro") {
  const uid = randomUUID();
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    uid,
    `${uid.slice(0, 8)}@biz.test`,
    JSON.stringify({ business_name: "Studio North" }),
  ]);
  await db.query("update profiles set payment_instructions = 'IBAN NL00 TEST' where id = $1", [uid]);
  if (plan !== "free") await db.query("update subscriptions set plan = $2, status = 'active' where user_id = $1", [uid, plan]);
  const c = await db.query("insert into clients (user_id, name, email) values ($1, 'Ana Client', $2) returning id", [uid, `ap-${uid.slice(0, 6)}@client.test`]);
  return { uid, clientId: c.rows[0].id as string, clientEmail: `ap-${uid.slice(0, 6)}@client.test` };
}

/** Creates an invoice "as of" a given creation date with a due date. */
async function invoice(uid: string, clientId: string, due: string, createdAt: string, amount = 1000) {
  const r = await db.query(
    `insert into invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, created_at)
     values ($1, $2, $3, $4, 'EUR', least($5::date, $6::date), $5, $6::timestamptz) returning id`,
    [uid, clientId, `INV-${randomUUID().slice(0, 6)}`, amount, due, `${createdAt}T09:00:00Z`],
  );
  return r.rows[0].id as string;
}

const sentFor = (email: string) => sent.filter((s) => s.to === email);

beforeAll(async () => {
  if (!url) return;
  db = new Client({ connectionString: url });
  await db.connect();
  // Only this suite's users should be processed: make other test users free.
  await db.query("update subscriptions set plan = 'free'");
});
afterAll(async () => {
  await db?.end();
});
beforeEach(() => {
  sent.length = 0;
});

d("scheduled reminder job", () => {
  it("walks an invoice through the full default sequence exactly once per step", async () => {
    const u = await setupUser();
    await invoice(u.uid, u.clientId, "2030-03-20", "2030-03-01");
    const job = (iso: string) => runReminderJob(pgSupabase(db) as never, day(iso));

    // nothing yet
    await job("2030-03-16");
    expect(sentFor(u.clientEmail)).toHaveLength(0);

    // -3 days: friendly; running twice the same day sends nothing extra
    await job("2030-03-17");
    await job("2030-03-17");
    expect(sentFor(u.clientEmail).map((s) => s.subject)).toEqual(["Friendly reminder: invoice " + (await num(u.uid)) + " is due on 20 Mar 2030"]);

    await job("2030-03-18");
    await job("2030-03-20");
    await job("2030-03-20");
    await job("2030-03-23");
    await job("2030-03-27");
    await job("2030-04-03");
    await job("2030-04-04");
    await job("2030-05-01");
    const subjects = sentFor(u.clientEmail).map((s) => s.subject);
    expect(subjects).toHaveLength(5);
    expect(subjects[1]).toMatch(/is due today/);
    expect(subjects[2]).toMatch(/is now overdue/);
    expect(subjects[3]).toMatch(/Second reminder: .* is 7 days overdue/);
    expect(subjects[4]).toMatch(/^Final reminder/);
    expect(sentFor(u.clientEmail)[4].text).toContain("IBAN NL00 TEST");
    // every send used a distinct idempotency key
    expect(new Set(sentFor(u.clientEmail).map((s) => s.key)).size).toBe(5);
    // (the overdue status flip uses the database clock and is covered in schema.test.ts)
  });

  async function num(uid: string) {
    return (await db.query("select invoice_number from invoices where user_id = $1", [uid])).rows[0].invoice_number;
  }

  it("stops all reminders once the invoice is paid", async () => {
    const u = await setupUser();
    const inv = await invoice(u.uid, u.clientId, "2030-03-20", "2030-03-01");
    const job = (iso: string) => runReminderJob(pgSupabase(db) as never, day(iso));
    await job("2030-03-17");
    expect(sentFor(u.clientEmail)).toHaveLength(1);
    await db.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1, $2, 1000, '2030-03-18')", [u.uid, inv]);
    for (const dte of ["2030-03-20", "2030-03-23", "2030-03-27", "2030-04-03"]) await job(dte);
    expect(sentFor(u.clientEmail)).toHaveLength(1);
  });

  it("respects pause, the global switch, the plan and sample data", async () => {
    const paused = await setupUser();
    const i1 = await invoice(paused.uid, paused.clientId, "2030-03-20", "2030-03-01");
    await db.query("update invoices set reminders_paused = true where id = $1", [i1]);

    const off = await setupUser();
    await invoice(off.uid, off.clientId, "2030-03-20", "2030-03-01");
    await db.query("update profiles set reminders_enabled = false where id = $1", [off.uid]);

    const free = await setupUser("free");
    await invoice(free.uid, free.clientId, "2030-03-20", "2030-03-01");

    const sample = await setupUser();
    await db.query(
      "insert into invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date, is_sample, created_at) values ($1,$2,'S-1',10,'EUR','2030-03-01','2030-03-20',true,'2030-03-01')",
      [sample.uid, sample.clientId],
    );

    await runReminderJob(pgSupabase(db) as never, day("2030-03-17"));
    expect(sentFor(paused.clientEmail)).toHaveLength(0);
    expect(sentFor(off.clientEmail)).toHaveLength(0);
    expect(sentFor(free.clientEmail)).toHaveLength(0);
    expect(sentFor(sample.clientEmail)).toHaveLength(0);
  });

  it("only sends during the user's local daytime", async () => {
    const u = await setupUser();
    await db.query("update profiles set timezone = 'Asia/Tokyo' where id = $1", [u.uid]);
    await invoice(u.uid, u.clientId, "2030-03-20", "2030-03-01");
    // 22:00 UTC = 07:00 next day in Tokyo -> outside window
    await runReminderJob(pgSupabase(db) as never, new Date("2030-03-16T22:00:00Z"));
    expect(sentFor(u.clientEmail)).toHaveLength(0);
    // 01:00 UTC = 10:00 Tokyo on the 17th -> friendly reminder
    await runReminderJob(pgSupabase(db) as never, new Date("2030-03-17T01:00:00Z"));
    expect(sentFor(u.clientEmail)).toHaveLength(1);
  });

  it("does not blast a backlog for an invoice added late", async () => {
    const u = await setupUser();
    // invoice added 20 days after its due date: past steps are skipped, nothing is sent
    await invoice(u.uid, u.clientId, "2030-03-01", "2030-03-21");
    await runReminderJob(pgSupabase(db) as never, day("2030-03-21"));
    await runReminderJob(pgSupabase(db) as never, day("2030-03-22"));
    expect(sentFor(u.clientEmail)).toHaveLength(0);
    const logs = await db.query("select status from reminder_logs where user_id = $1", [u.uid]);
    expect(logs.rows.every((r) => r.status === "skipped")).toBe(true);
    expect(logs.rowCount).toBe(5);
  });

  it("retries a failed send on the next run without duplicating", async () => {
    const u = await setupUser();
    await invoice(u.uid, u.clientId, "2030-03-20", "2030-03-01");
    failNext = true;
    const s1 = await runReminderJob(pgSupabase(db) as never, day("2030-03-17"));
    expect(s1.failed).toBeGreaterThanOrEqual(1);
    expect(sentFor(u.clientEmail)).toHaveLength(0);
    await runReminderJob(pgSupabase(db) as never, new Date("2030-03-17T11:00:00Z"));
    await runReminderJob(pgSupabase(db) as never, new Date("2030-03-17T12:00:00Z"));
    expect(sentFor(u.clientEmail)).toHaveLength(1);
    const logs = await db.query("select status, attempts from reminder_logs where user_id = $1", [u.uid]);
    expect(logs.rows).toEqual([{ status: "sent", attempts: 2 }]);
  });

  it("concurrent job runs cannot double-send", async () => {
    const u = await setupUser();
    await invoice(u.uid, u.clientId, "2030-03-20", "2030-03-01");
    const clients = await Promise.all(
      [0, 1, 2].map(async () => {
        const c = new Client({ connectionString: url });
        await c.connect();
        return c;
      }),
    );
    await Promise.all(clients.map((c) => runReminderJob(pgSupabase(c) as never, day("2030-03-17"))));
    await Promise.all(clients.map((c) => c.end()));
    expect(sentFor(u.clientEmail)).toHaveLength(1);
  });
});
