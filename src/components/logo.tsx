import Link from "next/link";

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="inline-flex items-center gap-2 font-semibold tracking-tight text-navy-900">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-600 text-white" aria-hidden>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12h10" />
          <path d="M11 6l6 6-6 6" />
        </svg>
      </span>
      PayFollow
    </Link>
  );
}
