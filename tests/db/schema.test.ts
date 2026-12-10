/**
 * Database tests: run against a disposable Postgres that has tests/db/supabase-stub.sql and
 * the migration applied. Set TEST_DATABASE_URL to enable (see README "Testing").
 */
import { randomUUID } from "node:crypto";
import { Client } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const url = process.env.TEST_DATABASE_URL;
const d = url ? describe : describe.skip;

let db: Client;

async function asUser<T>(uid: string, fn: (c: Client) => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query("set local role authenticated");
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [uid]);
    const r = await fn(db);
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}

async function asService<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  await db.query("begin");
  try {
    await db.query("set local role service_role");
    const r = await fn(db);
    await db.query("commit");
    return r;
  } catch (e) {
    await db.query("rollback");
    throw e;
  }
}

async function newUser(meta: Record<string, string> = {}) {
  const id = randomUUID();
  await db.query("insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)", [
    id,
    `${id.slice(0, 8)}@test.dev`,
    JSON.stringify(meta),
  ]);
  return id;
}

async function newClient(uid: string) {
  return asUser(uid, async (c) => {
    const r = await c.query(
      "insert into clients (user_id, name, email) values ($1, 'Acme', 'ap@acme.test') returning id",
      [uid],
    );
    return r.rows[0].id as string;
  });
}

async function newInvoice(uid: string, clientId: string, opts: { amount?: number; dueOffset?: number; number?: string } = {}) {
  return asUser(uid, async (c) => {
    const r = await c.query(
      `insert into invoices (user_id, client_id, invoice_number, amount, currency, issue_date, due_date)
       values ($1, $2, $3, $4, 'EUR', current_date - 30, current_date + $5::int) returning id, status`,
      [uid, clientId, opts.number ?? `INV-${randomUUID().slice(0, 6)}`, opts.amount ?? 1000, opts.dueOffset ?? 10],
    );
    return r.rows[0] as { id: string; status: string };
  });
}

beforeAll(async () => {
  if (!url) return;
  db = new Client({ connectionString: url });
  await db.connect();
});
afterAll(async () => {
  await db?.end();
});

d("signup defaults", () => {
  it("creates profile, free subscription, 5 templates and 5 reminder steps", async () => {
    const uid = await newUser({ business_name: "Studio North", full_name: "Ana" });
    const r = await asUser(uid, async (c) => ({
      profile: (await c.query("select business_name, full_name from profiles")).rows,
      sub: (await c.query("select plan from subscriptions")).rows,
      templates: (await c.query("select kind from email_templates order by kind")).rows.length,
      steps: (await c.query("select offset_days from reminder_steps order by offset_days")).rows.map((x) => x.offset_days),
    }));
    expect(r.profile).toEqual([{ business_name: "Studio North", full_name: "Ana" }]);
    expect(r.sub).toEqual([{ plan: "free" }]);
    expect(r.templates).toBe(5);
    expect(r.steps).toEqual([-3, 0, 3, 7, 14]);
  });
});

d("tenant isolation (RLS)", () => {
  it("users cannot see or touch each other's data", async () => {
    const a = await newUser();
    const b = await newUser();
    const bClient = await newClient(b);
    await newInvoice(b, bClient);

    const seen = await asUser(a, async (c) => ({
      clients: (await c.query("select * from clients")).rowCount,
      invoices: (await c.query("select * from invoices")).rowCount,
      profiles: (await c.query("select * from profiles")).rowCount,
      subs: (await c.query("select * from subscriptions")).rowCount,
      templates: (await c.query("select * from email_templates")).rowCount,
      updated: (await c.query("update clients set name = 'hacked' where id = $1", [bClient])).rowCount,
      deleted: (await c.query("delete from invoices where client_id = $1", [bClient])).rowCount,
    }));
    expect(seen).toEqual({ clients: 0, invoices: 0, profiles: 1, subs: 1, templates: 5, updated: 0, deleted: 0 });
  });

  it("cannot attach an invoice to another user's client", async () => {
    const a = await newUser();
    const b = await newUser();
    const bClient = await newClient(b);
    await expect(newInvoice(a, bClient)).rejects.toThrow(/foreign key/);
  });

  it("cannot insert rows for another user", async () => {
    const a = await newUser();
    const b = await newUser();
    await expect(
      asUser(a, (c) => c.query("insert into clients (user_id, name, email) values ($1, 'x', 'x@y.zz')", [b])),
    ).rejects.toThrow(/row-level security/);
  });

  it("cannot upgrade own plan or write reminder logs or call server functions", async () => {
    const a = await newUser();
    const upd = await asUser(a, (c) => c.query("update subscriptions set plan = 'business'"));
    expect(upd.rowCount).toBe(0);
    const cl = await newClient(a);
    const inv = await newInvoice(a, cl);
    await expect(
      asUser(a, (c) =>
        c.query(
          "insert into reminder_logs (user_id, invoice_id, trigger, template_kind, scheduled_for, status) values ($1,$2,'manual','friendly',current_date,'sent')",
          [a, inv.id],
        ),
      ),
    ).rejects.toThrow(/row-level security/);
    await expect(
      asUser(a, (c) => c.query("select claim_reminder($1, null, 'manual', 'friendly', current_date, 'x@y.z', 's')", [inv.id])),
    ).rejects.toThrow(/permission denied/);
    await expect(asUser(a, (c) => c.query("select refresh_overdue_statuses()"))).rejects.toThrow(/permission denied/);
  });

  it("storage policies restrict PDFs to the owner's folder", async () => {
    const a = await newUser();
    const b = await newUser();
    await asService((c) => c.query("insert into storage.objects (bucket_id, name) values ('invoice-pdfs', $1)", [`${b}/x.pdf`]));
    const n = await asUser(a, async (c) => (await c.query("select * from storage.objects")).rowCount);
    expect(n).toBe(0);
    await expect(
      asUser(a, (c) => c.query("insert into storage.objects (bucket_id, name) values ('invoice-pdfs', $1)", [`${b}/y.pdf`])),
    ).rejects.toThrow(/row-level security/);
    await asUser(a, (c) => c.query("insert into storage.objects (bucket_id, name) values ('invoice-pdfs', $1)", [`${a}/y.pdf`]));
  });
});

d("invoice status logic", () => {
  it("computes pending / partially paid / paid and stops at overpayment", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl, { amount: 1000, dueOffset: 5 });
    expect(inv.status).toBe("pending");

    const st = (id: string) =>
      asUser(u, async (c) => (await c.query("select status, amount_paid::float, paid_at from invoices where id=$1", [id])).rows[0]);

    await asUser(u, (c) => c.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1,$2,400,current_date)", [u, inv.id]));
    expect(await st(inv.id)).toMatchObject({ status: "partially_paid", amount_paid: 400, paid_at: null });

    await expect(
      asUser(u, (c) => c.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1,$2,700,current_date)", [u, inv.id])),
    ).rejects.toThrow(/OVERPAYMENT/);

    const pay = await asUser(u, async (c) =>
      (await c.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1,$2,600,current_date) returning id", [u, inv.id])).rows[0].id,
    );
    const paid = await st(inv.id);
    expect(paid.status).toBe("paid");
    expect(paid.paid_at).not.toBeNull();

    await asUser(u, (c) => c.query("delete from payments where id=$1", [pay]));
    expect((await st(inv.id)).status).toBe("partially_paid");
  });

  it("marks past-due invoices overdue and ignores client-supplied status", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl, { dueOffset: -2 });
    expect(inv.status).toBe("overdue");
    const r = await asUser(u, async (c) =>
      (await c.query("update invoices set status='paid', amount_paid=999999 where id=$1 returning status, amount_paid::float", [inv.id])).rows[0],
    );
    expect(r).toEqual({ status: "overdue", amount_paid: 0 });
  });

  it("refresh_overdue_statuses flips invoices whose due date has passed", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl, { dueOffset: 1 });
    // simulate the passage of time: move the due date back without running the trigger
    await db.query("alter table invoices disable trigger invoices_status");
    await db.query("update invoices set due_date = current_date - 1 where id = $1", [inv.id]);
    await db.query("alter table invoices enable trigger invoices_status");
    const n = await asService(async (c) => (await c.query("select refresh_overdue_statuses() n")).rows[0].n);
    expect(n).toBeGreaterThanOrEqual(1);
    const s = await asUser(u, async (c) => (await c.query("select status from invoices where id=$1", [inv.id])).rows[0].status);
    expect(s).toBe("overdue");
  });

  it("cannot lower the amount below what has been paid", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl, { amount: 500 });
    await asUser(u, (c) => c.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1,$2,300,current_date)", [u, inv.id]));
    await expect(asUser(u, (c) => c.query("update invoices set amount = 200 where id=$1", [inv.id]))).rejects.toThrow(/already paid/);
  });
});

d("plan limits", () => {
  it("free plan allows 5 active invoices; paid and sample invoices don't count; pro is unlimited", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await newInvoice(u, cl)).id);
    await expect(newInvoice(u, cl)).rejects.toThrow(/PLAN_LIMIT/);

    await asUser(u, (c) => c.query("select load_sample_data()"));

    await asUser(u, (c) => c.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1,$2,1000,current_date)", [u, ids[0]]));
    await newInvoice(u, cl);
    await expect(newInvoice(u, cl)).rejects.toThrow(/PLAN_LIMIT/);

    await asService((c) => c.query("update subscriptions set plan='pro', status='active' where user_id=$1", [u]));
    await newInvoice(u, cl);

    await asService((c) => c.query("update subscriptions set status='canceled' where user_id=$1", [u]));
    await expect(newInvoice(u, cl)).rejects.toThrow(/PLAN_LIMIT/);
  });
});

d("reminder claiming (no duplicates)", () => {
  const claim = (inv: string, step: string | null, trigger = "auto", day = "current_date") =>
    asService(async (c) =>
      (await c.query(`select claim_reminder($1, $2, $3, 'friendly', ${day}, 'ap@acme.test', 'Subject') id`, [inv, step, trigger])).rows[0].id as
        | string
        | null,
    );

  it("claims a step exactly once", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl);
    const step = randomUUID();
    const first = await claim(inv.id, step);
    expect(first).toBeTruthy();
    expect(await claim(inv.id, step)).toBeNull();
    // a concurrent "sending" row also blocks
    await asService((c) => c.query("update reminder_logs set status='sent', sent_at=now() where id=$1", [first]));
    expect(await claim(inv.id, step)).toBeNull();
  });

  it("allows a limited retry after a failure", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl);
    const step = randomUUID();
    const id = await claim(inv.id, step);
    await asService((c) => c.query("update reminder_logs set status='failed' where id=$1", [id]));
    expect(await claim(inv.id, step)).toBe(id);
    await asService((c) => c.query("update reminder_logs set status='failed' where id=$1", [id]));
    expect(await claim(inv.id, step)).toBe(id);
    await asService((c) => c.query("update reminder_logs set status='failed' where id=$1", [id]));
    expect(await claim(inv.id, step)).toBeNull(); // 3 attempts max
  });

  it("only one automated reminder per invoice per day", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl);
    expect(await claim(inv.id, randomUUID())).toBeTruthy();
    expect(await claim(inv.id, randomUUID())).toBeNull();
    expect(await claim(inv.id, randomUUID(), "auto", "current_date + 1")).toBeTruthy();
  });

  it("never claims for paid, paused or sample invoices", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const paid = await newInvoice(u, cl, { amount: 100 });
    await asUser(u, (c) => c.query("insert into payments (user_id, invoice_id, amount, paid_on) values ($1,$2,100,current_date)", [u, paid.id]));
    expect(await claim(paid.id, randomUUID())).toBeNull();
    expect(await claim(paid.id, null, "manual")).toBeNull();

    const paused = await newInvoice(u, cl);
    await asUser(u, (c) => c.query("update invoices set reminders_paused = true where id=$1", [paused.id]));
    expect(await claim(paused.id, randomUUID())).toBeNull();
    expect(await claim(paused.id, null, "manual")).toBeTruthy(); // manual sends are an explicit user action

    await asUser(u, (c) => c.query("select load_sample_data()"));
    const sample = await asUser(u, async (c) => (await c.query("select id from invoices where is_sample and status <> 'paid' limit 1")).rows[0].id);
    expect(await claim(sample, randomUUID())).toBeNull();
  });

  it("manual reminders are limited to one per invoice per day", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl);
    expect(await claim(inv.id, null, "manual")).toBeTruthy();
    expect(await claim(inv.id, null, "manual")).toBeNull();
  });

  it("skipped steps never fire later", async () => {
    const u = await newUser();
    const cl = await newClient(u);
    const inv = await newInvoice(u, cl);
    const step = randomUUID();
    await asService((c) => c.query("select skip_reminder($1, $2, 'friendly', current_date - 5)", [inv.id, step]));
    expect(await claim(inv.id, step)).toBeNull();
  });
});

d("sample data", () => {
  it("loads once, is flagged, and is fully removable", async () => {
    const u = await newUser();
    await asUser(u, (c) => c.query("select load_sample_data()"));
    await asUser(u, (c) => c.query("select load_sample_data()")); // idempotent
    const counts = await asUser(u, async (c) => (await c.query(
      `select (select count(*) from invoices)::int inv, (select count(*) from invoices where not is_sample)::int real,
              (select count(*) from clients)::int cl,
              (select count(*) from invoices where status='overdue')::int overdue,
              (select count(*) from invoices where status='paid')::int paid,
              (select count(*) from invoices where status='partially_paid')::int partial`,
    )).rows[0]);
    expect(counts).toEqual({ inv: 14, real: 0, cl: 5, overdue: 3, paid: 7, partial: 1 });

    const realClient = await newClient(u);
    await newInvoice(u, realClient);
    await asUser(u, (c) => c.query("select clear_sample_data()"));
    const after = await asUser(u, async (c) => (await c.query("select (select count(*) from invoices)::int inv, (select count(*) from clients)::int cl")).rows[0]);
    expect(after).toEqual({ inv: 1, cl: 1 });
  });
});
