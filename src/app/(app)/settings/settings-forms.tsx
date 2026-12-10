"use client";

import { useActionState } from "react";
import { changePassword, saveProfile } from "@/actions/settings";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, CardHeader, Field, Input, Select, Textarea } from "@/components/ui";
import { CURRENCIES } from "@/lib/money";
import type { ActionState, Profile } from "@/lib/types";

export function ProfileForm({ profile, timezones, canBrand }: { profile: Profile; timezones: string[]; canBrand: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(saveProfile, {});
  const fe = state.fieldErrors ?? {};
  const currencies = CURRENCIES.includes(profile.default_currency as never) ? CURRENCIES : [profile.default_currency, ...CURRENCIES];
  return (
    <form action={action} noValidate>
      <Card>
        <CardHeader title="Business details" description="Used in your reminder emails." />
        <div className="grid gap-4 p-5 sm:grid-cols-2">
          {state.error ? <Alert tone="error" className="sm:col-span-2">{state.error}</Alert> : null}
          {state.ok ? <Alert tone="success" className="sm:col-span-2">{state.message}</Alert> : null}
          <Field label="Business name" htmlFor="business_name" hint="Emails are sent from this name." error={fe.business_name}>
            <Input id="business_name" name="business_name" defaultValue={profile.business_name} />
          </Field>
          <Field label="Your name" htmlFor="full_name" error={fe.full_name}>
            <Input id="full_name" name="full_name" defaultValue={profile.full_name} />
          </Field>
          <Field label="Reply-to email" htmlFor="reply_to_email" hint={`Client replies go here. Defaults to ${profile.email}.`} error={fe.reply_to_email}>
            <Input id="reply_to_email" name="reply_to_email" type="email" defaultValue={profile.reply_to_email ?? ""} placeholder={profile.email} />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Default currency" htmlFor="default_currency" error={fe.default_currency}>
              <Select id="default_currency" name="default_currency" defaultValue={profile.default_currency}>
                {currencies.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </Select>
            </Field>
            <Field label="Timezone" htmlFor="timezone" error={fe.timezone}>
              <Select id="timezone" name="timezone" defaultValue={profile.timezone}>
                {timezones.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </Select>
            </Field>
          </div>
          <Field
            label="Payment instructions"
            htmlFor="payment_instructions"
            hint="Included in every reminder via {{payment_instructions}} — e.g. bank details or a payment link."
            error={fe.payment_instructions}
            className="sm:col-span-2"
          >
            <Textarea id="payment_instructions" name="payment_instructions" rows={4} defaultValue={profile.payment_instructions} placeholder={"Please pay by bank transfer to:\nIBAN: NL00 BANK 0123 4567 89\nReference: your invoice number"} />
          </Field>
          <Field
            label="Brand colour"
            htmlFor="brand_color"
            hint={canBrand ? "Accent colour in your emails. Business plan also removes the PayFollow footer." : "Custom branding is available on the Business plan."}
            error={fe.brand_color}
          >
            <div className="flex items-center gap-2">
              <Input id="brand_color" name="brand_color" type="color" defaultValue={profile.brand_color} disabled={!canBrand} className="h-10 w-14 cursor-pointer p-1" />
              <span className="text-xs text-ink-500">{profile.brand_color}</span>
            </div>
          </Field>
        </div>
        <div className="flex justify-end border-t border-line px-5 py-3">
          <SubmitButton>Save settings</SubmitButton>
        </div>
      </Card>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState<ActionState, FormData>(changePassword, {});
  return (
    <form action={action} noValidate>
      <Card>
        <CardHeader title="Password" />
        <div className="space-y-4 p-5">
          {state.error ? <Alert tone="error">{state.error}</Alert> : null}
          {state.ok ? <Alert tone="success">{state.message}</Alert> : null}
          <Field label="New password" htmlFor="password" error={state.fieldErrors?.password}>
            <Input id="password" name="password" type="password" autoComplete="new-password" />
          </Field>
          <SubmitButton variant="secondary">Change password</SubmitButton>
        </div>
      </Card>
    </form>
  );
}
