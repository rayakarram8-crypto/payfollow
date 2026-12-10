"use client";

import { useActionState, useMemo, useRef, useState } from "react";
import { saveTemplate } from "@/actions/reminders";
import { SubmitButton } from "@/components/submit-button";
import { Alert, Card, Field, Input, Textarea } from "@/components/ui";
import { PLACEHOLDERS, renderEmail, SAMPLE_VARS, type TemplateVars } from "@/lib/templates";
import type { ActionState, EmailTemplate } from "@/lib/types";

export function TemplateEditor({ template, editable, businessName, paymentInstructions, brandColor, showPoweredBy }: { template: EmailTemplate; editable: boolean; businessName: string; paymentInstructions: string; brandColor?: string; showPoweredBy: boolean }) {
  const [state, action] = useActionState<ActionState, FormData>(saveTemplate, {});
  const [subject, setSubject] = useState(template.subject);
  const [body, setBody] = useState(template.body);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const fe = state.fieldErrors ?? {};

  const vars: TemplateVars = { ...SAMPLE_VARS, business_name: businessName || SAMPLE_VARS.business_name, payment_instructions: paymentInstructions || SAMPLE_VARS.payment_instructions };
  const preview = useMemo(() => renderEmail({ subject, body }, vars, { brandColor, showPoweredBy }), [subject, body, brandColor, showPoweredBy]); // eslint-disable-line react-hooks/exhaustive-deps

  function insert(key: string) {
    const el = bodyRef.current;
    const token = `{{${key}}}`;
    if (!el) return setBody((b) => b + token);
    const start = el.selectionStart ?? body.length;
    const end = el.selectionEnd ?? body.length;
    const next = body.slice(0, start) + token + body.slice(end);
    setBody(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form action={action} className="space-y-4">
        <input type="hidden" name="kind" value={template.kind} />
        {state.error ? <Alert tone="error">{state.error}</Alert> : null}
        {state.ok ? <Alert tone="success">{state.message}</Alert> : null}
        <Card className="space-y-4 p-5">
          <Field label="Subject" htmlFor="subject" error={fe.subject}>
            <Input id="subject" name="subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={!editable} maxLength={200} />
          </Field>
          <Field label="Message" htmlFor="body" error={fe.body} hint="Plain text. Leave a blank line between paragraphs.">
            <Textarea id="body" name="body" ref={bodyRef} rows={14} value={body} onChange={(e) => setBody(e.target.value)} disabled={!editable} maxLength={5000} />
          </Field>
          {editable ? (
            <div>
              <p className="mb-2 text-xs font-medium text-ink-500">Insert a placeholder</p>
              <div className="flex flex-wrap gap-1.5">
                {PLACEHOLDERS.map((p) => (
                  <button key={p.key} type="button" onClick={() => insert(p.key)} className="rounded-md border border-line bg-canvas px-2 py-1 text-xs text-ink-600 hover:border-brand-500 hover:text-brand-700" title={`Inserts {{${p.key}}}`}>
                    {p.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </Card>
        {editable ? (
          <div className="flex justify-end">
            <SubmitButton>Save template</SubmitButton>
          </div>
        ) : null}
      </form>

      <div>
        <p className="mb-2 text-sm font-medium">Preview with example data</p>
        <Card className="overflow-hidden">
          <div className="border-b border-line bg-canvas px-4 py-3 text-sm">
            <p className="text-xs text-ink-500">Subject</p>
            <p className="font-medium">{preview.subject}</p>
          </div>
          <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="h-[560px] w-full bg-white" />
        </Card>
      </div>
    </div>
  );
}
