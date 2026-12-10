import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import type { InvoiceStatus } from "@/lib/types";

export function cn(...classes: (string | false | null | undefined)[]) {
  return classes.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md";

const base =
  "inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap";
const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 shadow-sm",
  secondary: "bg-white text-navy-900 border border-line-strong hover:bg-canvas shadow-sm",
  ghost: "text-ink-600 hover:bg-canvas hover:text-navy-900",
  danger: "bg-white text-red-700 border border-red-200 hover:bg-red-50",
};
const sizes: Record<Size, string> = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm" };

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: Size }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}

export function Card({ className, ...props }: ComponentProps<"div">) {
  return <div className={cn("rounded-xl border border-line bg-white shadow-card", className)} {...props} />;
}

export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-line px-5 py-4">
      <div>
        <h2 className="text-sm font-semibold text-navy-900">{title}</h2>
        {description ? <p className="mt-0.5 text-sm text-ink-500">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-navy-900">{title}</h1>
        {description ? <p className="mt-1 text-sm text-ink-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

const STATUS: Record<InvoiceStatus, { label: string; cls: string; icon: string }> = {
  paid: { label: "Paid", cls: "bg-emerald-50 text-emerald-800 ring-emerald-200", icon: "✓" },
  pending: { label: "Pending", cls: "bg-slate-50 text-slate-700 ring-slate-200", icon: "○" },
  partially_paid: { label: "Partially paid", cls: "bg-amber-50 text-amber-800 ring-amber-200", icon: "◐" },
  overdue: { label: "Overdue", cls: "bg-red-50 text-red-700 ring-red-200", icon: "!" },
};

export function StatusBadge({ status }: { status: InvoiceStatus }) {
  const s = STATUS[status];
  return (
    <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", s.cls)}>
      <span aria-hidden className="text-[10px] leading-none">{s.icon}</span>
      {s.label}
    </span>
  );
}

export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "brand" | "sample" }) {
  const tones = {
    neutral: "bg-canvas text-ink-600 ring-line",
    brand: "bg-brand-50 text-brand-700 ring-brand-100",
    sample: "bg-violet-50 text-violet-700 ring-violet-200",
  };
  return (
    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset", tones[tone])}>
      {children}
    </span>
  );
}

export function SampleBadge() {
  return <Badge tone="sample">Sample</Badge>;
}

export function Label({ className, ...props }: ComponentProps<"label">) {
  return <label className={cn("mb-1.5 block text-sm font-medium text-navy-900", className)} {...props} />;
}

const field =
  "block w-full rounded-lg border border-line-strong bg-white px-3 text-sm text-navy-900 shadow-sm placeholder:text-ink-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-canvas";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input className={cn(field, "h-10", className)} {...props} />;
}

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn(field, "h-10 pr-8", className)} {...props} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea className={cn(field, "py-2 leading-relaxed", className)} {...props} />;
}

export function Field({
  label,
  htmlFor,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  htmlFor: string;
  hint?: ReactNode;
  error?: string[] | string;
  children: ReactNode;
  className?: string;
}) {
  const msg = Array.isArray(error) ? error[0] : error;
  return (
    <div className={className}>
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {msg ? (
        <p className="mt-1.5 text-sm text-red-700" role="alert">
          {msg}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-xs text-ink-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function Alert({ tone = "info", children, className }: { tone?: "info" | "error" | "success" | "warning"; children: ReactNode; className?: string }) {
  const tones = {
    info: "bg-brand-50 text-navy-900 border-brand-100",
    error: "bg-red-50 text-red-800 border-red-200",
    success: "bg-emerald-50 text-emerald-900 border-emerald-200",
    warning: "bg-amber-50 text-amber-900 border-amber-200",
  };
  return (
    <div role={tone === "error" ? "alert" : "status"} className={cn("rounded-lg border px-4 py-3 text-sm", tones[tone], className)}>
      {children}
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-14 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-brand-50 text-brand-600" aria-hidden>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6" />
        </svg>
      </div>
      <h3 className="text-sm font-semibold text-navy-900">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-500">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "danger" }) {
  return (
    <Card className="p-4 sm:p-5">
      <p className="text-xs text-ink-500 sm:text-sm">{label}</p>
      <p className={cn("tabular mt-1.5 text-lg font-semibold tracking-tight sm:mt-2 sm:text-2xl", tone === "danger" ? "text-red-700" : "text-navy-900")}>{value}</p>
      {sub ? <p className="mt-1 text-xs text-ink-500">{sub}</p> : null}
    </Card>
  );
}

export function UpgradeNotice({ feature, plan = "Pro" }: { feature: string; plan?: string }) {
  return (
    <Alert tone="info" className="flex flex-wrap items-center justify-between gap-3">
      <span>
        <strong className="font-semibold">{feature}</strong> is available on the {plan} plan.
      </span>
      <LinkButton href="/billing" size="sm">
        View plans
      </LinkButton>
    </Alert>
  );
}

export function Table({ children, compact }: { children: ReactNode; compact?: boolean }) {
  return (
    <div className="overflow-x-auto">
      <table className={cn("w-full text-left text-sm", !compact && "min-w-[640px]")}>{children}</table>
    </div>
  );
}

export const th = "px-5 py-2.5 text-xs font-medium uppercase tracking-wide text-ink-500 bg-canvas/60 border-b border-line";
export const td = "px-5 py-3 border-b border-line text-navy-900";
