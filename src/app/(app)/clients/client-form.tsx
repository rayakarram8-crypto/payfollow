"use client";

import Link from "next/link";
import { useActionState } from "react";
import { deleteClient, saveClient } from "@/actions/clients";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input, Textarea } from "@/components/ui";
import type { ActionState, Client } from "@/lib/types";

export function ClientForm({ client }: { client?: Client }) {
  const [state, action] = useActionState<ActionState, FormData>(saveClient, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-6" noValidate>
      {client ? <input type="hidden" name="id" value={client.id} /> : null}
      {state.error ? <Alert tone="error">{state.error}</Alert> : null}
      <Card className="grid gap-4 p-5 sm:grid-cols-2 sm:p-6">
        <Field label="Contact name" htmlFor="name" error={fe.name}>
          <Input id="name" name="name" defaultValue={client?.name} required />
        </Field>
        <Field label="Email" htmlFor="email" hint="Payment reminders are sent to this address." error={fe.email}>
          <Input id="email" name="email" type="email" defaultValue={client?.email} required />
        </Field>
        <Field label="Company (optional)" htmlFor="company" error={fe.company} className="sm:col-span-2">
          <Input id="company" name="company" defaultValue={client?.company ?? ""} />
        </Field>
        <Field label="Notes (optional)" htmlFor="notes" error={fe.notes} className="sm:col-span-2">
          <Textarea id="notes" name="notes" rows={3} defaultValue={client?.notes ?? ""} />
        </Field>
      </Card>
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={client ? `/clients/${client.id}` : "/clients"} className="inline-flex h-10 items-center justify-center rounded-lg px-4 text-sm font-medium text-ink-600 hover:bg-white">
          Cancel
        </Link>
        <SubmitButton>{client ? "Save changes" : "Add client"}</SubmitButton>
      </div>
    </form>
  );
}

export function DeleteClientButton({ id, name }: { id: string; name: string }) {
  const [state, action] = useActionState<ActionState, FormData>(deleteClient, {});
  return (
    <form action={action} className="flex flex-col items-end gap-1">
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit variant="danger" confirmText={`Delete ${name}? This can't be undone.`}>
        Delete client
      </ConfirmSubmit>
      {state.error ? <span className="max-w-xs text-right text-xs text-red-700">{state.error}</span> : null}
    </form>
  );
}
