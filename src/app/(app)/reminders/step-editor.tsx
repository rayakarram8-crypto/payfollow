"use client";

import { useActionState, useState } from "react";
import { deleteStep, saveStep, toggleStep } from "@/actions/reminders";
import { ConfirmSubmit, SubmitButton } from "@/components/submit-button";
import { Alert, Button, cn, Field, Input, Select } from "@/components/ui";
import { describeOffset } from "@/lib/reminders/schedule";
import { TEMPLATE_META } from "@/lib/templates";
import type { ActionState, ReminderStep, TemplateKind } from "@/lib/types";
import { TEMPLATE_KINDS } from "@/lib/types";

function TimingFields({ step, errors }: { step?: ReminderStep; errors: Record<string, string[] | undefined> }) {
  const initial = step?.offset_days ?? 3;
  const [when, setWhen] = useState<"before" | "on" | "after">(initial < 0 ? "before" : initial === 0 ? "on" : "after");
  const [days, setDays] = useState(Math.abs(initial) || 3);
  const offset = when === "on" ? 0 : when === "before" ? -days : days;
  return (
    <>
      <input type="hidden" name="offset_days" value={offset} />
      <div className="grid grid-cols-[5.5rem_1fr] gap-2">
        <Field label="Days" htmlFor={`days-${step?.id ?? "new"}`} error={errors.offset_days}>
          <Input
            id={`days-${step?.id ?? "new"}`}
            type="number"
            min={1}
            max={when === "before" ? 30 : 120}
            value={when === "on" ? "" : days}
            disabled={when === "on"}
            onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
          />
        </Field>
        <Field label="When" htmlFor={`when-${step?.id ?? "new"}`}>
          <Select id={`when-${step?.id ?? "new"}`} value={when} onChange={(e) => setWhen(e.target.value as typeof when)}>
            <option value="before">days before due date</option>
            <option value="on">on the due date</option>
            <option value="after">days after due date</option>
          </Select>
        </Field>
      </div>
    </>
  );
}

export function StepRow({ step, editable }: { step: ReminderStep; editable: boolean }) {
  const [editing, setEditing] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await saveStep(prev, fd);
    if (r.ok) setEditing(false);
    return r;
  }, {});

  return (
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold", step.enabled ? "bg-brand-50 text-brand-700" : "bg-canvas text-ink-400")}>
            {step.offset_days > 0 ? `+${step.offset_days}` : step.offset_days}
          </span>
          <div className="min-w-0">
            <p className={cn("text-sm font-medium", !step.enabled && "text-ink-400")}>{TEMPLATE_META[step.template_kind].label}</p>
            <p className="text-xs text-ink-500">{describeOffset(step.offset_days)}</p>
          </div>
        </div>
        {editable ? (
          <div className="flex items-center gap-1">
            <form action={toggleStep}>
              <input type="hidden" name="id" value={step.id} />
              <input type="hidden" name="enabled" value={String(!step.enabled)} />
              <SubmitButton variant="ghost" size="sm" pendingText="…">
                {step.enabled ? "Turn off" : "Turn on"}
              </SubmitButton>
            </form>
            <Button variant="ghost" size="sm" onClick={() => setEditing((v) => !v)} aria-expanded={editing}>
              {editing ? "Close" : "Edit"}
            </Button>
            <form action={deleteStep}>
              <input type="hidden" name="id" value={step.id} />
              <ConfirmSubmit variant="ghost" size="sm" confirmText="Remove this reminder from your sequence?">
                Remove
              </ConfirmSubmit>
            </form>
          </div>
        ) : (
          <span className="text-xs text-ink-500">{step.enabled ? "On" : "Off"}</span>
        )}
      </div>
      {editing ? (
        <form action={action} className="mt-4 grid gap-3 rounded-lg bg-canvas p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="id" value={step.id} />
          {state.error ? <Alert tone="error" className="sm:col-span-3">{state.error}</Alert> : null}
          <TimingFields step={step} errors={state.fieldErrors ?? {}} />
          <Field label="Email" htmlFor={`tpl-${step.id}`}>
            <Select id={`tpl-${step.id}`} name="template_kind" defaultValue={step.template_kind}>
              {TEMPLATE_KINDS.map((k) => (
                <option key={k} value={k}>
                  {TEMPLATE_META[k as TemplateKind].label}
                </option>
              ))}
            </Select>
          </Field>
          <SubmitButton>Save</SubmitButton>
        </form>
      ) : null}
    </li>
  );
}

export function AddStep() {
  const [open, setOpen] = useState(false);
  const [state, action] = useActionState<ActionState, FormData>(async (prev, fd) => {
    const r = await saveStep(prev, fd);
    if (r.ok) setOpen(false);
    return r;
  }, {});
  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Add reminder
      </Button>
    );
  }
  return (
    <form action={action} className="grid w-full gap-3 rounded-lg bg-canvas p-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
      {state.error ? <Alert tone="error" className="sm:col-span-4">{state.error}</Alert> : null}
      <TimingFields errors={state.fieldErrors ?? {}} />
      <Field label="Email" htmlFor="tpl-new">
        <Select id="tpl-new" name="template_kind" defaultValue="overdue_1">
          {TEMPLATE_KINDS.map((k) => (
            <option key={k} value={k}>
              {TEMPLATE_META[k as TemplateKind].label}
            </option>
          ))}
        </Select>
      </Field>
      <SubmitButton>Add</SubmitButton>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
        Cancel
      </Button>
    </form>
  );
}
