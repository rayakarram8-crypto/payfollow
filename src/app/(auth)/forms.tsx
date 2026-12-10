"use client";

import Link from "next/link";
import { useActionState } from "react";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input } from "@/components/ui";
import type { ActionState } from "@/lib/types";
import { requestPasswordReset, signIn, signUp, updatePassword } from "./actions";

const initial: ActionState = {};

function Shell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: React.ReactNode; footer?: React.ReactNode }) {
  return (
    <>
      <Card className="p-6 sm:p-8">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-ink-500">{subtitle}</p>
        <div className="mt-6">{children}</div>
      </Card>
      {footer ? <p className="mt-6 text-center text-sm text-ink-500">{footer}</p> : null}
    </>
  );
}

export function SignupForm() {
  const [state, action] = useActionState(signUp, initial);
  if (state.ok) {
    return (
      <Shell title="Check your inbox" subtitle="One more step to activate your account.">
        <Alert tone="success">{state.message}</Alert>
      </Shell>
    );
  }
  const fe = state.fieldErrors ?? {};
  return (
    <Shell
      title="Create your PayFollow account"
      subtitle="Free forever for up to 5 active invoices. No card required."
      footer={
        <>
          Already have an account?{" "}
          <Link className="font-medium text-brand-600 hover:underline" href="/login">
            Log in
          </Link>
        </>
      }
    >
      <form action={action} className="space-y-4" noValidate>
        {state.error ? <Alert tone="error">{state.error}</Alert> : null}
        <Field label="Your name" htmlFor="full_name" error={fe.full_name}>
          <Input id="full_name" name="full_name" autoComplete="name" required />
        </Field>
        <Field label="Business name" htmlFor="business_name" hint="Shown to your clients in reminder emails." error={fe.business_name}>
          <Input id="business_name" name="business_name" autoComplete="organization" required />
        </Field>
        <Field label="Work email" htmlFor="email" error={fe.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" hint="At least 8 characters." error={fe.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
        </Field>
        <SubmitButton className="w-full" pendingText="Creating account…">
          Create account
        </SubmitButton>
      </form>
    </Shell>
  );
}

export function LoginForm({ next, notice }: { next?: string; notice?: string }) {
  const [state, action] = useActionState(signIn, initial);
  const fe = state.fieldErrors ?? {};
  return (
    <Shell
      title="Welcome back"
      subtitle="Log in to see who owes you money."
      footer={
        <>
          New to PayFollow?{" "}
          <Link className="font-medium text-brand-600 hover:underline" href="/signup">
            Start free
          </Link>
        </>
      }
    >
      <form action={action} className="space-y-4" noValidate>
        {notice ? <Alert tone="info">{notice}</Alert> : null}
        {state.error ? <Alert tone="error">{state.error}</Alert> : null}
        <input type="hidden" name="next" value={next ?? "/dashboard"} />
        <Field label="Email" htmlFor="email" error={fe.email}>
          <Input id="email" name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Password" htmlFor="password" error={fe.password}>
          <Input id="password" name="password" type="password" autoComplete="current-password" required />
        </Field>
        <div className="flex justify-end">
          <Link href="/forgot-password" className="text-sm text-brand-600 hover:underline">
            Forgot password?
          </Link>
        </div>
        <SubmitButton className="w-full" pendingText="Logging in…">
          Log in
        </SubmitButton>
      </form>
    </Shell>
  );
}

export function ForgotForm() {
  const [state, action] = useActionState(requestPasswordReset, initial);
  return (
    <Shell
      title="Reset your password"
      subtitle="We'll email you a secure link."
      footer={
        <Link className="font-medium text-brand-600 hover:underline" href="/login">
          Back to log in
        </Link>
      }
    >
      {state.ok ? (
        <Alert tone="success">{state.message}</Alert>
      ) : (
        <form action={action} className="space-y-4" noValidate>
          <Field label="Email" htmlFor="email" error={state.fieldErrors?.email}>
            <Input id="email" name="email" type="email" autoComplete="email" required />
          </Field>
          <SubmitButton className="w-full" pendingText="Sending…">
            Send reset link
          </SubmitButton>
        </form>
      )}
    </Shell>
  );
}

export function ResetForm() {
  const [state, action] = useActionState(updatePassword, initial);
  const fe = state.fieldErrors ?? {};
  return (
    <Shell title="Choose a new password" subtitle="You'll be signed in afterwards.">
      <form action={action} className="space-y-4" noValidate>
        {state.error ? <Alert tone="error">{state.error}</Alert> : null}
        <Field label="New password" htmlFor="password" error={fe.password}>
          <Input id="password" name="password" type="password" autoComplete="new-password" required />
        </Field>
        <Field label="Confirm password" htmlFor="confirm" error={fe.confirm}>
          <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </Field>
        <SubmitButton className="w-full">Update password</SubmitButton>
      </form>
    </Shell>
  );
}
