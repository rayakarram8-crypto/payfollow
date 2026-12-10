import type { Metadata } from "next";
import { Alert, Button, Card, cn, PageHeader } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import { PLAN_ORDER, PLANS } from "@/lib/plans";
import { stripeConfigured } from "@/lib/stripe";

export const metadata: Metadata = { title: "Plan & billing" };

const MESSAGES: Record<string, { tone: "success" | "info" | "error"; text: string }> = {
  success: { tone: "success", text: "Thanks! Your subscription is being activated — this usually takes a few seconds. Refresh if your plan hasn't updated yet." },
  canceled: { tone: "info", text: "Checkout was cancelled. You haven't been charged." },
  not_configured: { tone: "error", text: "Payments aren't configured on this server yet (missing Stripe keys)." },
  stripe: { tone: "error", text: "We couldn't reach the payment provider. Please try again." },
  plan: { tone: "error", text: "Unknown plan." },
};

export default async function BillingPage({ searchParams }: PageProps<"/billing">) {
  const account = await requireAccount();
  const sp = await searchParams;
  const msgKey = sp.success ? "success" : sp.canceled ? "canceled" : typeof sp.error === "string" ? sp.error : null;
  const msg = msgKey ? MESSAGES[msgKey] : null;
  const sub = account.subscription;
  const hasCustomer = Boolean(sub?.stripe_customer_id);

  return (
    <>
      <PageHeader title="Plan & billing" description="Upgrade, downgrade or cancel at any time." />
      {msg ? <Alert tone={msg.tone} className="mb-6">{msg.text}</Alert> : null}
      {sub?.status === "past_due" ? (
        <Alert tone="warning" className="mb-6">
          Your last payment failed. Please update your payment method to keep your plan.
        </Alert>
      ) : null}

      <Card className="mb-6 flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-sm text-ink-500">Current plan</p>
          <p className="mt-1 text-lg font-semibold">{PLANS[account.plan].name}</p>
          {sub?.current_period_end && account.plan !== "free" ? (
            <p className="mt-1 text-sm text-ink-500">
              {sub.cancel_at_period_end ? "Ends" : "Renews"} on {formatDate(sub.current_period_end.slice(0, 10))}
            </p>
          ) : null}
        </div>
        {hasCustomer ? (
          <form action="/api/stripe/portal" method="post">
            <Button variant="secondary" type="submit">
              Manage billing & invoices
            </Button>
          </form>
        ) : null}
      </Card>

      <div className="grid gap-4 lg:grid-cols-3">
        {PLAN_ORDER.map((id) => {
          const p = PLANS[id];
          const current = id === account.plan;
          const rank = PLAN_ORDER.indexOf(id) - PLAN_ORDER.indexOf(account.plan);
          return (
            <Card key={id} className={cn("flex flex-col p-6", id === "pro" && "ring-2 ring-brand-600")}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{p.name}</h2>
                {current ? <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">Current</span> : null}
              </div>
              <p className="mt-1 text-sm text-ink-500">{p.tagline}</p>
              <p className="mt-4">
                <span className="text-3xl font-semibold tracking-tight">{formatMoney(p.priceMonthly, p.currency).replace(/\.00$/, "")}</span>
                <span className="text-sm text-ink-500"> / month</span>
              </p>
              <ul className="mt-5 flex-1 space-y-2 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <span className="text-brand-600" aria-hidden>
                      ✓
                    </span>
                    {f}
                  </li>
                ))}
              </ul>
              <div className="mt-6">
                {current ? (
                  <Button variant="secondary" disabled className="w-full">
                    Your plan
                  </Button>
                ) : id === "free" ? (
                  hasCustomer ? (
                    <form action="/api/stripe/portal" method="post">
                      <Button variant="secondary" type="submit" className="w-full">
                        Cancel subscription
                      </Button>
                    </form>
                  ) : null
                ) : (
                  <form action="/api/stripe/checkout" method="post">
                    <input type="hidden" name="plan" value={id} />
                    <Button type="submit" variant={id === "pro" ? "primary" : "secondary"} className="w-full" disabled={!stripeConfigured()}>
                      {rank > 0 ? `Upgrade to ${p.name}` : `Switch to ${p.name}`}
                    </Button>
                  </form>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <p className="mt-4 text-xs text-ink-500">Prices exclude VAT where applicable. Payments are processed securely by Stripe.</p>
    </>
  );
}
