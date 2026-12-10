import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "@/lib/env";
import { priceIdFor, stripe, stripeConfigured } from "@/lib/stripe";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: NextRequest) {
  const origin = publicEnv.siteUrl();
  const back = (q: string) => NextResponse.redirect(new URL(`/billing?${q}`, origin), { status: 303 });

  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.redirect(new URL("/login?next=/billing", origin), { status: 303 });

  const form = await request.formData();
  const plan = form.get("plan");
  if (plan !== "pro" && plan !== "business") return back("error=plan");
  if (!stripeConfigured()) return back("error=not_configured");
  const price = priceIdFor(plan)!;

  const admin = createAdminClient();
  const { data: sub } = await admin.from("subscriptions").select("*").eq("user_id", auth.user.id).maybeSingle();

  try {
    // Existing paying customers change plans in the billing portal (handles proration).
    if (sub?.stripe_subscription_id && ["active", "trialing", "past_due"].includes(sub.status)) {
      const portal = await stripe().billingPortal.sessions.create({ customer: sub.stripe_customer_id!, return_url: `${origin}/billing` });
      return NextResponse.redirect(portal.url, { status: 303 });
    }

    let customerId = sub?.stripe_customer_id ?? null;
    if (!customerId) {
      const customer = await stripe().customers.create({ email: auth.user.email, metadata: { user_id: auth.user.id } });
      customerId = customer.id;
      await admin.from("subscriptions").upsert({ user_id: auth.user.id, stripe_customer_id: customerId }, { onConflict: "user_id" });
    }

    const session = await stripe().checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      client_reference_id: auth.user.id,
      line_items: [{ price, quantity: 1 }],
      subscription_data: { metadata: { user_id: auth.user.id } },
      allow_promotion_codes: true,
      success_url: `${origin}/billing?success=1`,
      cancel_url: `${origin}/billing?canceled=1`,
    });
    return NextResponse.redirect(session.url!, { status: 303 });
  } catch (e) {
    console.error("stripe checkout failed", e);
    return back("error=stripe");
  }
}
