import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { serverEnv } from "@/lib/env";
import { runReminderJob } from "@/lib/reminders/process";
import { createAdminClient } from "@/lib/supabase/admin";

export const maxDuration = 300;

function authorized(request: NextRequest): boolean {
  const expected = `Bearer ${serverEnv.cronSecret()}`;
  const got = request.headers.get("authorization") ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// Called by the scheduler (Vercel Cron, Supabase pg_cron, or any cron service) every hour.
export async function GET(request: NextRequest) {
  if (!authorized(request)) return new NextResponse("Unauthorized", { status: 401 });
  const started = Date.now();
  try {
    const summary = await runReminderJob(createAdminClient());
    console.info("[cron:reminders]", JSON.stringify(summary));
    return NextResponse.json({ ok: true, ms: Date.now() - started, ...summary });
  } catch (e) {
    console.error("[cron:reminders] failed", e);
    return NextResponse.json({ ok: false, error: (e as Error).message }, { status: 500 });
  }
}

export const POST = GET;
