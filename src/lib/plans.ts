import type { PlanId } from "./types";

/**
 * Plan catalogue. Prices here are what the website displays; the amount actually charged
 * comes from the Stripe Price configured in STRIPE_PRICE_PRO / STRIPE_PRICE_BUSINESS.
 * To change pricing: create a new Price in Stripe, update the env var, then update the
 * display price below.
 */
export interface PlanDef {
  id: PlanId;
  name: string;
  priceMonthly: number;
  currency: string;
  tagline: string;
  features: string[];
  limits: {
    activeInvoices: number | null; // null = unlimited
    automatedReminders: boolean;
    customTemplates: boolean;
    reports: boolean;
    advancedReports: boolean;
    customBranding: boolean;
  };
}

export const PLANS: Record<PlanId, PlanDef> = {
  free: {
    id: "free",
    name: "Free",
    priceMonthly: 0,
    currency: "EUR",
    tagline: "For trying PayFollow with a few invoices.",
    features: ["Up to 5 active invoices", "Manual invoice tracking", "Basic dashboard", "Manual reminders"],
    limits: {
      activeInvoices: 5,
      automatedReminders: false,
      customTemplates: false,
      reports: false,
      advancedReports: false,
      customBranding: false,
    },
  },
  pro: {
    id: "pro",
    name: "Pro",
    priceMonthly: 12,
    currency: "EUR",
    tagline: "For freelancers who want reminders on autopilot.",
    features: ["Unlimited invoices", "Automated reminders", "Email customization", "Client management", "Basic analytics"],
    limits: {
      activeInvoices: null,
      automatedReminders: true,
      customTemplates: true,
      reports: true,
      advancedReports: false,
      customBranding: false,
    },
  },
  business: {
    id: "business",
    name: "Business",
    priceMonthly: 29,
    currency: "EUR",
    tagline: "For agencies and growing teams.",
    features: ["Everything in Pro", "Advanced reports", "Multiple team members (coming soon)", "Custom branding", "Priority support"],
    limits: {
      activeInvoices: null,
      automatedReminders: true,
      customTemplates: true,
      reports: true,
      advancedReports: true,
      customBranding: true,
    },
  },
};

export const PLAN_ORDER: PlanId[] = ["free", "pro", "business"];

const GOOD_STANDING = new Set(["active", "trialing", "past_due"]);

/** Mirrors public.effective_plan() in the database. */
export function effectivePlan(sub: { plan: PlanId; status: string } | null | undefined): PlanId {
  if (!sub) return "free";
  if (sub.plan !== "free" && GOOD_STANDING.has(sub.status)) return sub.plan;
  return "free";
}

export function planLimits(plan: PlanId) {
  return PLANS[plan].limits;
}
