import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader, UpgradeNotice } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { TEMPLATE_META } from "@/lib/templates";
import type { EmailTemplate, TemplateKind } from "@/lib/types";
import { TEMPLATE_KINDS } from "@/lib/types";
import { TemplateEditor } from "./template-editor";

export const metadata: Metadata = { title: "Edit template" };

export default async function TemplatePage({ params }: PageProps<"/templates/[kind]">) {
  const { kind } = await params;
  if (!TEMPLATE_KINDS.includes(kind as TemplateKind)) notFound();
  const account = await requireAccount();
  const supabase = await createClient();
  const { data: template } = await supabase.from("email_templates").select("*").eq("kind", kind).maybeSingle<EmailTemplate>();
  if (!template) notFound();
  const meta = TEMPLATE_META[template.kind];

  return (
    <>
      <Link href="/templates" className="text-sm text-ink-500 hover:text-navy-900">
        ← Email templates
      </Link>
      <div className="mt-2">
        <PageHeader title={meta.label} description={meta.description} />
      </div>
      {!account.limits.customTemplates ? (
        <div className="mb-6">
          <UpgradeNotice feature="Editing email templates" />
        </div>
      ) : null}
      <TemplateEditor
        template={template}
        editable={account.limits.customTemplates}
        businessName={account.profile.business_name}
        paymentInstructions={account.profile.payment_instructions}
        brandColor={account.limits.customBranding ? account.profile.brand_color : undefined}
        showPoweredBy={!account.limits.customBranding}
      />
    </>
  );
}
