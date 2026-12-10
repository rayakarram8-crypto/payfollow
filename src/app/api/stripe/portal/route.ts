import { NextResponse } from "next/server";
import { publicEnv } from "@/lib/env";
import { stripe } from "@/lib/stripe";
import { createClient } from "@/lib/supabase/server";

export async function POST() {
  const origin = publicEnv.siteUrl();
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login", origin), { status: 303 });
  const { data: sub } = await supabase.from("subscriptions").select("stripe_customer_id").eq("user_id", auth.user.id).maybeSingle();
  if (!sub?.stripe_customer_id) return NextResponse.redirect(new URL("/billing", origin), { status: 303 });
  try {
    const session = await stripe().billingPortal.sessions.create({ customer: sub.stripe_customer_id, return_url: `${origin}/billing` });
    return NextResponse.redirect(session.url, { status: 303 });
  } catch (e) {
    console.error("stripe portal failed", e);
    return NextResponse.redirect(new URL("/billing?error=stripe", origin), { status: 303 });
  }
}
