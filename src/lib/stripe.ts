import "server-only";
import Stripe from "stripe";
import { serverEnv } from "./env";
import type { PlanId } from "./types";

let client: Stripe | null = null;

export function stripe(): Stripe {
  if (!client) client = new Stripe(serverEnv.stripeSecretKey());
  return client;
}

export function stripeConfigured(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_PRO && process.env.STRIPE_PRICE_BUSINESS);
}

export function priceIdFor(plan: PlanId): string | null {
  if (plan === "pro") return serverEnv.stripePricePro() || null;
  if (plan === "business") return serverEnv.stripePriceBusiness() || null;
  return null;
}

export function planForPrice(priceId: string | null | undefined): PlanId {
  if (priceId && priceId === serverEnv.stripePriceBusiness()) return "business";
  if (priceId && priceId === serverEnv.stripePricePro()) return "pro";
  return "free";
}
