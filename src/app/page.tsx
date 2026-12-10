import Link from "next/link";
import { Logo } from "@/components/logo";
import { buttonClass, cn, StatusBadge } from "@/components/ui";
import { formatMoney } from "@/lib/money";
import { PLAN_ORDER, PLANS } from "@/lib/plans";
import type { InvoiceStatus } from "@/lib/types";

const BENEFITS = [
  {
    title: "Automatic follow-ups",
    body: "Polite, professional reminders go out before and after the due date — in your voice, from your business name. You never have to write an awkward “just checking in” email again.",
    icon: "M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0",
  },
  {
    title: "Know who owes you, instantly",
    body: "One dashboard shows what's outstanding, what's overdue and what's due this week. No spreadsheets, no accounting knowledge needed.",
    icon: "M3 3v18h18M7 15l4-4 3 3 5-6",
  },
  {
    title: "Stops the moment you're paid",
    body: "Mark an invoice paid and every scheduled reminder stops. PayFollow never sends duplicates and never chases a client who's already paid.",
    icon: "M20 6L9 17l-5-5",
  },
];

const STEPS = [
  ["Add your invoices", "Enter the invoice number, client, amount and due date — or attach the PDF you already sent. Takes under a minute."],
  ["Choose your reminder schedule", "Start with our proven sequence (3 days before, on the day, then 3, 7 and 14 days after) or tailor timing and wording."],
  ["Get paid, and relax", "Clients get timely nudges. When the money arrives, mark it paid and PayFollow updates your dashboard and stops reminding."],
];

const FAQ = [
  ["Do my clients know the reminders are automated?", "Reminders are sent from your business name, reply directly to your inbox, and use your own wording. They read like a personal follow-up."],
  ["Do I need accounting experience?", "No. If you can fill in an invoice number, an amount and a due date, you can use PayFollow. Everything else is automatic."],
  ["Will a client ever get a reminder after they've paid?", "No. As soon as you record the payment, all future reminders for that invoice are cancelled. Every reminder is also checked against the invoice status right before sending."],
  ["Can I pause reminders for a specific client or invoice?", "Yes. Pause and resume reminders on any invoice with one click — handy when you've agreed a payment plan."],
  ["Does PayFollow create or send my invoices?", "PayFollow tracks invoices you've already sent from your accounting tool, Word or anywhere else. You can attach the PDF for reference."],
  ["Can I cancel anytime?", "Yes. Plans are month-to-month. Downgrade to Free whenever you like and keep your data."],
];

const PREVIEW_ROWS: { client: string; number: string; amount: number; status: InvoiceStatus; due: string }[] = [
  { client: "Northwind Studio", number: "INV-1042", amount: 2400, status: "paid", due: "Paid 2 Mar" },
  { client: "Carter Architects", number: "INV-1043", amount: 5200, status: "overdue", due: "8 days late" },
  { client: "Bluepeak Marketing", number: "INV-1044", amount: 1800, status: "partially_paid", due: "Due in 6 days" },
  { client: "Fjord Goods", number: "INV-1045", amount: 980, status: "pending", due: "Due in 12 days" },
];

function DashboardPreview() {
  const bars = [
    [62, 20],
    [48, 26],
    [75, 18],
    [58, 30],
    [83, 14],
    [70, 22],
  ];
  return (
    <div className="rounded-2xl border border-line bg-white p-2 shadow-pop" aria-label="Preview of the PayFollow dashboard" role="img">
      <div className="rounded-xl bg-canvas p-4 sm:p-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Outstanding", "€9,980"],
            ["Overdue", "€5,200"],
            ["Paid this month", "€6,450"],
            ["Due this week", "€1,800"],
          ].map(([k, v], i) => (
            <div key={k} className="rounded-lg border border-line bg-white p-3">
              <p className="text-[11px] text-ink-500">{k}</p>
              <p className={cn("tabular mt-1 text-base font-semibold sm:text-lg", i === 1 && "text-red-700")}>{v}</p>
            </div>
          ))}
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-5">
          <div className="rounded-lg border border-line bg-white p-4 lg:col-span-2">
            <p className="text-xs font-medium">Collected vs outstanding</p>
            <div className="mt-4 flex h-28 items-end gap-3">
              {bars.map(([a, b], i) => (
                <div key={i} className="flex h-full flex-1 items-end gap-[2px]">
                  <div className="flex-1 rounded-t-[4px] bg-[#257de0]" style={{ height: `${a}%` }} />
                  <div className="flex-1 rounded-t-[4px] bg-[#f47230]" style={{ height: `${b}%` }} />
                </div>
              ))}
            </div>
          </div>
          <div className="rounded-lg border border-line bg-white lg:col-span-3">
            <ul className="divide-y divide-line">
              {PREVIEW_ROWS.map((r) => (
                <li key={r.number} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium">{r.client}</p>
                    <p className="text-[11px] text-ink-500">
                      {r.number} · {r.due}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="tabular text-xs font-medium">{formatMoney(r.amount, "EUR").replace(/\.00$/, "")}</span>
                    <StatusBadge status={r.status} />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  return (
    <div className="bg-white">
      <header className="sticky top-0 z-30 border-b border-line/70 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Logo />
          <nav className="hidden items-center gap-8 text-sm text-ink-600 md:flex" aria-label="Main">
            <a href="#how-it-works" className="hover:text-navy-900">How it works</a>
            <a href="#pricing" className="hover:text-navy-900">Pricing</a>
            <a href="#faq" className="hover:text-navy-900">FAQ</a>
          </nav>
          <div className="flex items-center gap-2">
            <Link href="/login" className={buttonClass("ghost", "sm")}>
              Log in
            </Link>
            <Link href="/signup" className={buttonClass("primary", "sm")}>
              Start free
            </Link>
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-6xl px-4 pb-16 pt-16 sm:px-6 sm:pt-24">
          <div className="mx-auto max-w-3xl text-center">
            <p className="inline-flex items-center gap-2 rounded-full border border-line bg-canvas px-3 py-1 text-xs font-medium text-ink-600">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden /> Get paid faster. Stop chasing invoices.
            </p>
            <h1 className="mt-6 text-4xl font-semibold tracking-tight text-navy-900 sm:text-6xl">Stop Chasing Payments. Start Getting Paid.</h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-ink-600">
              PayFollow automatically reminds clients about unpaid invoices, so you can focus on running your business.
            </p>
            <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
              <Link href="/signup" className={buttonClass("primary", "md", "h-12 px-6 text-base")}>
                Start Free
              </Link>
              <a href="#how-it-works" className={buttonClass("secondary", "md", "h-12 px-6 text-base")}>
                See How It Works
              </a>
            </div>
            <p className="mt-4 text-sm text-ink-500">Free for up to 5 active invoices · No credit card required</p>
          </div>
          <div className="mx-auto mt-14 max-w-5xl">
            <DashboardPreview />
          </div>
        </section>

        <section className="border-y border-line bg-canvas py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <h2 className="text-3xl font-semibold tracking-tight">Built for people who&apos;d rather do the work than chase the money</h2>
              <p className="mt-3 text-ink-600">Freelancers, agencies, consultants, designers and architects use PayFollow to get paid on time without the awkward emails.</p>
            </div>
            <div className="mt-10 grid gap-6 md:grid-cols-3">
              {BENEFITS.map((b) => (
                <div key={b.title} className="rounded-xl border border-line bg-white p-6 shadow-card">
                  <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-600" aria-hidden>
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d={b.icon} />
                    </svg>
                  </span>
                  <h3 className="mt-4 font-semibold">{b.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-600">{b.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section id="how-it-works" className="scroll-mt-20 py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold tracking-tight">How it works</h2>
            <p className="mx-auto mt-3 max-w-xl text-center text-ink-600">Set it up once in five minutes. PayFollow handles the follow-ups from then on.</p>
            <ol className="mt-12 grid gap-8 md:grid-cols-3">
              {STEPS.map(([t, d], i) => (
                <li key={t} className="relative">
                  <span className="flex h-9 w-9 items-center justify-center rounded-full bg-navy-900 text-sm font-semibold text-white">{i + 1}</span>
                  <h3 className="mt-4 font-semibold">{t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-600">{d}</p>
                </li>
              ))}
            </ol>
            <div className="mx-auto mt-14 max-w-3xl rounded-xl border border-line bg-white p-6 shadow-card">
              <p className="text-sm font-semibold">The default reminder sequence</p>
              <ol className="mt-4 grid gap-3 text-sm sm:grid-cols-5">
                {[
                  ["−3 days", "Friendly reminder"],
                  ["Due date", "Payment due today"],
                  ["+3 days", "First overdue notice"],
                  ["+7 days", "Second overdue notice"],
                  ["+14 days", "Final reminder"],
                ].map(([when, what]) => (
                  <li key={when} className="rounded-lg bg-canvas p-3">
                    <p className="text-xs font-medium text-brand-700">{when}</p>
                    <p className="mt-1 text-ink-600">{what}</p>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </section>

        <section id="pricing" className="scroll-mt-20 border-t border-line bg-canvas py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold tracking-tight">Simple pricing</h2>
            <p className="mx-auto mt-3 max-w-xl text-center text-ink-600">Start free. Upgrade when reminders are paying for themselves — usually after the first late invoice.</p>
            <div className="mt-12 grid gap-6 lg:grid-cols-3">
              {PLAN_ORDER.map((id) => {
                const p = PLANS[id];
                const featured = id === "pro";
                return (
                  <div key={id} className={cn("flex flex-col rounded-xl border bg-white p-7 shadow-card", featured ? "border-brand-600 ring-1 ring-brand-600" : "border-line")}>
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">{p.name}</h3>
                      {featured ? <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">Most popular</span> : null}
                    </div>
                    <p className="mt-1 text-sm text-ink-500">{p.tagline}</p>
                    <p className="mt-6">
                      <span className="text-4xl font-semibold tracking-tight">{formatMoney(p.priceMonthly, p.currency).replace(/\.00$/, "")}</span>
                      <span className="text-sm text-ink-500"> / month</span>
                    </p>
                    <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                      {p.features.map((f) => (
                        <li key={f} className="flex gap-2">
                          <span className="text-brand-600" aria-hidden>✓</span>
                          {f}
                        </li>
                      ))}
                    </ul>
                    <Link href="/signup" className={buttonClass(featured ? "primary" : "secondary", "md", "mt-8 w-full")}>
                      {id === "free" ? "Start free" : `Start with ${p.name}`}
                    </Link>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <section id="faq" className="scroll-mt-20 py-20">
          <div className="mx-auto max-w-3xl px-4 sm:px-6">
            <h2 className="text-center text-3xl font-semibold tracking-tight">Frequently asked questions</h2>
            <div className="mt-10 divide-y divide-line rounded-xl border border-line">
              {FAQ.map(([q, a]) => (
                <details key={q} className="group px-5 py-4">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                    {q}
                    <span className="text-ink-400 transition-transform group-open:rotate-45" aria-hidden>+</span>
                  </summary>
                  <p className="mt-3 text-sm leading-relaxed text-ink-600">{a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 pb-20 sm:px-6">
          <div className="mx-auto max-w-5xl rounded-2xl bg-navy-900 px-6 py-14 text-center text-white">
            <h2 className="text-3xl font-semibold tracking-tight">Your next late invoice can chase itself.</h2>
            <p className="mx-auto mt-3 max-w-xl text-white/70">Set up PayFollow in five minutes and let reminders do the uncomfortable part.</p>
            <Link href="/signup" className="mt-8 inline-flex h-12 items-center justify-center rounded-lg bg-white px-6 text-base font-medium text-navy-900 shadow-sm transition-colors hover:bg-brand-50">
              Start Free
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 md:flex-row md:items-center md:justify-between">
          <div>
            <Logo />
            <p className="mt-2 text-sm text-ink-500">Get paid faster. Stop chasing invoices.</p>
          </div>
          <nav className="flex flex-wrap gap-6 text-sm text-ink-600" aria-label="Footer">
            <a href="#how-it-works" className="hover:text-navy-900">How it works</a>
            <a href="#pricing" className="hover:text-navy-900">Pricing</a>
            <a href="#faq" className="hover:text-navy-900">FAQ</a>
            <Link href="/login" className="hover:text-navy-900">Log in</Link>
            <Link href="/signup" className="hover:text-navy-900">Sign up</Link>
          </nav>
          <p className="text-sm text-ink-400">© {new Date().getFullYear()} PayFollow</p>
        </div>
      </footer>
    </div>
  );
}
