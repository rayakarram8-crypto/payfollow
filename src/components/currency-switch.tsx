import Link from "next/link";
import { cn } from "./ui";

/** Totals are never summed across currencies; this switches which currency is shown. */
export function CurrencySwitch({ currencies, current, basePath }: { currencies: string[]; current: string; basePath: string }) {
  if (currencies.length < 2) return null;
  return (
    <div className="inline-flex rounded-lg border border-line bg-white p-0.5 text-xs shadow-sm" role="group" aria-label="Currency">
      {currencies.map((c) => (
        <Link
          key={c}
          href={`${basePath}?currency=${c}`}
          aria-current={c === current ? "true" : undefined}
          className={cn("rounded-md px-2.5 py-1", c === current ? "bg-brand-50 font-medium text-brand-700" : "text-ink-500 hover:text-navy-900")}
        >
          {c}
        </Link>
      ))}
    </div>
  );
}
