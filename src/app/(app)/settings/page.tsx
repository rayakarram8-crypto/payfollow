import type { Metadata } from "next";
import { SampleDataButton } from "@/components/sample-data-button";
import { Card, CardHeader, PageHeader } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { PasswordForm, ProfileForm } from "./settings-forms";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const account = await requireAccount();
  const supabase = await createClient();
  const { count } = await supabase.from("invoices").select("id", { count: "exact", head: true }).eq("is_sample", true);
  const zones = Intl.supportedValuesOf("timeZone");
  const timezones = zones.includes(account.profile.timezone) ? zones : [account.profile.timezone, ...zones];
  if (!timezones.includes("UTC")) timezones.unshift("UTC");

  return (
    <>
      <PageHeader title="Settings" description={`Signed in as ${account.email}`} />
      <div className="space-y-6">
        <ProfileForm profile={account.profile} timezones={timezones} canBrand={account.limits.customBranding} />
        <Card>
          <CardHeader
            title="Sample data"
            description="Realistic demo invoices and clients to explore PayFollow. Sample records are labelled, never emailed, and don't count toward plan limits."
          />
          <div className="flex flex-wrap items-center gap-3 p-5">
            {count ? <SampleDataButton mode="clear" variant="danger" /> : <SampleDataButton mode="load" />}
            <span className="text-sm text-ink-500">{count ? `${count} sample invoices loaded.` : "No sample data loaded."}</span>
          </div>
        </Card>
        <PasswordForm />
      </div>
    </>
  );
}
