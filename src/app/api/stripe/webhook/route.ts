import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { serverEnv } from "@/lib/env";
import { planForPrice, stripe } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";

// Stripe is the source of truth for plans: this endpoint mirrors subscription state into
// public.subscriptions. Events may arrive out of order or more than once, so we always
// re-fetch the subscription and write its current state (idempotent).
export async function POST(request: NextRequest) {
  const body = await request.text();
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new NextResponse("Missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(body, signature, serverEnv.stripeWebhookSecret());
  } catch {
    return new NextResponse("Invalid signature", { status: 400 });
  }

  try {
    let subscriptionId: string | null = null;
    let userHint: string | null = null;
    switch (event.type) {
      case "checkout.session.completed": {
        const s = event.data.object;
        subscriptionId = typeof s.subscription === "string" ? s.subscription : s.subscription?.id ?? null;
        userHint = s.client_reference_id;
        break;
      }
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.deleted":
      case "customer.subscription.paused":
      case "customer.subscription.resumed":
        subscriptionId = event.data.object.id;
        break;
      default:
        return NextResponse.json({ received: true, ignored: event.type });
    }
    if (subscriptionId) await syncSubscription(subscriptionId, userHint);
    return NextResponse.json({ received: true });
  } catch (e) {
    console.error("stripe webhook failed", e);
    // 500 => Stripe retries later
    return new NextResponse("Webhook handler failed", { status: 500 });
  }
}

async function syncSubscription(subscriptionId: string, userHint: string | null) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const admin = createAdminClient();

  let userId = sub.metadata?.user_id || userHint;
  if (!userId) {
    const { data } = await admin.from("subscriptions").select("user_id").eq("stripe_customer_id", customerId).maybeSingle();
    userId = data?.user_id ?? null;
  }
  if (!userId) throw new Error(`No user for Stripe customer ${customerId}`);

  const item = sub.items.data[0];
  const ended = sub.status === "canceled" || sub.status === "incomplete_expired";

  // A late event about an old, ended subscription must not override a newer one.
  const { data: current } = await admin.from("subscriptions").select("stripe_subscription_id").eq("user_id", userId).maybeSingle();
  if (current?.stripe_subscription_id && current.stripe_subscription_id !== sub.id && ended) return;
  const { error } = await admin.from("subscriptions").upsert(
    {
      user_id: userId,
      plan: ended ? "free" : planForPrice(item?.price.id),
      status: sub.status,
      stripe_customer_id: customerId,
      stripe_subscription_id: ended ? null : sub.id,
      stripe_price_id: item?.price.id ?? null,
      current_period_end: item?.current_period_end ? new Date(item.current_period_end * 1000).toISOString() : null,
      cancel_at_period_end: sub.cancel_at_period_end,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" },
  );
  if (error) throw new Error(error.message);
}
