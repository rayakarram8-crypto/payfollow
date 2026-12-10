import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader, UpgradeNotice } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TEMPLATE_META } from "@/lib/templates";
import type { EmailTemplate } from "@/lib/types";
import { TEMPLATE_KINDS } from "@/lib/types";

export const metadata: Metadata = { title: "Email templates" };

export default async function TemplatesPage() {
  const account = await requireAccount();
  const supabase = await createClient();
  const { data } = await supabase.from("email_templates").select("*");
  const templates = ((data ?? []) as EmailTemplate[]).sort((a, b) => TEMPLATE_KINDS.indexOf(a.kind) - TEMPLATE_KINDS.indexOf(b.kind));

  return (
    <>
      <PageHeader title="Email templates" description="The wording of your reminder emails. Client name, amount and due date are filled in automatically." />
      {!account.limits.customTemplates ? (
        <div className="mb-6">
          <UpgradeNotice feature="Editing email templates" />
        </div>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2">
        {templates.map((t) => (
          <Link key={t.id} href={`/templates/${t.kind}`} className="group">
            <Card className="h-full p-5 transition-shadow group-hover:shadow-pop">
              <p className="text-xs font-medium uppercase tracking-wide text-ink-400">{TEMPLATE_META[t.kind].description}</p>
              <h2 className="mt-1 font-semibold group-hover:text-brand-700">{TEMPLATE_META[t.kind].label}</h2>
              <p className="mt-2 truncate text-sm text-ink-600">{t.subject}</p>
              <p className="mt-1 line-clamp-2 text-sm text-ink-500">{t.body}</p>
            </Card>
          </Link>
        ))}
      </div>
    </>
  );
}
