"use client";

import { useActionState, useState } from "react";
import { recordPayment, sendManualReminder } from "@/actions/invoices";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Button, Field, Input, Select } from "@/components/ui";
import type { ActionState, TemplateKind } from "@/lib/types";

export function PaymentForm({ invoiceId, remaining, currency, today }: { invoiceId: string; remaining: number; currency: string; today: string }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await recordPayment(prev, fd);
    if (r.ok) setOpen(false);
    return r;
  }, {});
  const fe = state.fieldErrors ?? {};
  if (!open) {
    return (
      <div>
        {state.ok ? <Alert tone="success" className="mb-3">{state.message}</Alert> : null}
        <Button variant="secondary" onClick={() => setOpen(true)} className="w-full">
          Record a partial payment
        </Button>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-3" noValidate>
      <input type="hidden" name="invoice_id" value={invoiceId} />
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      <div className="grid grid-cols-2 gap-3">
        <Field label={`Amount (${currency})`} htmlFor="pay_amount" error={fe.amount}>
          <Input id="pay_amount" name="amount" inputMode="decimal" defaultValue={remaining.toFixed(2)} />
        </Field>
        <Field label="Date received" htmlFor="paid_on" error={fe.paid_on}>
          <Input id="paid_on" name="paid_on" type="date" defaultValue={today} max={today} />
        </Field>
      </div>
      <Field label="Method (optional)" htmlFor="method" error={fe.method}>
        <Input id="method" name="method" placeholder="Bank transfer, card…" />
      </Field>
      <div className="flex gap-2">
        <SubmitButton className="flex-1">Save payment</SubmitButton>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

export interface Preview {
  kind: TemplateKind;
  label: string;
  subject: string;
  html: string;
}

export function ManualReminder({ invoiceId, previews, defaultKind, to, disabledReason }: { invoiceId: string; previews: Preview[]; defaultKind: TemplateKind; to: string; disabledReason?: string }) {
  const [state, action] = useActionState<ActionState, FormData>(sendManualReminder, {});
  const [kind, setKind] = useState<TemplateKind>(defaultKind);
  const [showPreview, setShowPreview] = useState(false);
  const p = previews.find((x) => x.kind === kind) ?? previews[0];

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={invoiceId} />
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      {state.ok ? <Alert tone="success">{state.message}</Alert> : null}
      <Field label="Email to send" htmlFor="kind">
        <Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as TemplateKind)}>
          {previews.map((x) => (
            <option key={x.kind} value={x.kind}>
              {x.label}
            </option>
          ))}
        </Select>
      </Field>
      <button type="button" className="text-sm font-medium text-brand-600 hover:underline" onClick={() => setShowPreview((v) => !v)} aria-expanded={showPreview}>
        {showPreview ? "Hide preview" : "Preview email"}
      </button>
      {showPreview ? (
        <div className="overflow-hidden rounded-lg border border-line">
          <div className="border-b border-line bg-canvas px-3 py-2 text-xs text-ink-600">
            <p>
              <span className="text-ink-400">To:</span> {to}
            </p>
            <p className="mt-0.5">
              <span className="text-ink-400">Subject:</span> <span className="font-medium text-navy-900">{p.subject}</span>
            </p>
          </div>
          <iframe title="Email preview" srcDoc={p.html} sandbox="" className="h-96 w-full bg-white" />
        </div>
      ) : null}
      {disabledReason ? <p className="text-xs text-ink-500">{disabledReason}</p> : null}
      <SubmitButton variant="secondary" className="w-full" pendingText="Sending…" disabled={Boolean(disabledReason)}>
        Send reminder now
      </SubmitButton>
    </form>
  );
}
