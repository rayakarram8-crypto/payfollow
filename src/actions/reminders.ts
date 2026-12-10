"use server";

import { z } from "zod";
import { getActionContext } from "@/lib/auth";
import { effectivePlan, planLimits } from "@/lib/plans";
import { unknownPlaceholders } from "@/lib/templates";
import type { ActionState } from "@/lib/types";
import { fieldErrors, friendlyDbError, stepSchema, templateSchema } from "@/lib/validation";
import { refreshAll, SESSION_EXPIRED } from "./util";

const uuid = z.uuid();

async function requireFeature(feature: "automatedReminders" | "customTemplates") {
  const ctx = await getActionContext();
  if (!ctx) return { ctx: null, denied: SESSION_EXPIRED };
  const { data: sub } = await ctx.supabase.from("subscriptions").select("plan, status").eq("user_id", ctx.userId).maybeSingle();
  if (!planLimits(effectivePlan(sub))[feature]) {
    return { ctx: null, denied: { error: "Upgrade to Pro to use this feature." } };
  }
  return { ctx, denied: null };
}

export async function setRemindersEnabled(formData: FormData) {
  const { ctx } = await requireFeature("automatedReminders");
  if (!ctx) return;
  await ctx.supabase.from("profiles").update({ reminders_enabled: formData.get("enabled") === "true" }).eq("id", ctx.userId);
  refreshAll();
}

export async function saveStep(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, denied } = await requireFeature("automatedReminders");
  if (!ctx) return denied!;
  const parsed = stepSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const id = formData.get("id");
  const q =
    typeof id === "string" && id
      ? uuid.safeParse(id).success
        ? ctx.supabase.from("reminder_steps").update(parsed.data).eq("id", id)
        : null
      : ctx.supabase.from("reminder_steps").insert({ ...parsed.data, user_id: ctx.userId });
  if (!q) return { error: "Reminder not found." };
  const { error } = await q;
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  return { ok: true, message: "Reminder saved." };
}

export async function toggleStep(formData: FormData) {
  const { ctx } = await requireFeature("automatedReminders");
  if (!ctx) return;
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) return;
  await ctx.supabase.from("reminder_steps").update({ enabled: formData.get("enabled") === "true" }).eq("id", id);
  refreshAll();
}

export async function deleteStep(formData: FormData) {
  const { ctx } = await requireFeature("automatedReminders");
  if (!ctx) return;
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) return;
  await ctx.supabase.from("reminder_steps").delete().eq("id", id);
  refreshAll();
}

export async function saveTemplate(_: ActionState, formData: FormData): Promise<ActionState> {
  const { ctx, denied } = await requireFeature("customTemplates");
  if (!ctx) return denied!;
  const parsed = templateSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };
  const bad = unknownPlaceholders(`${parsed.data.subject}\n${parsed.data.body}`);
  if (bad.length) {
    return { error: `Unknown placeholder${bad.length > 1 ? "s" : ""}: ${bad.map((b) => `{{${b}}}`).join(", ")}. Use the list on the right.` };
  }
  const { error } = await ctx.supabase
    .from("email_templates")
    .update({ subject: parsed.data.subject, body: parsed.data.body })
    .eq("kind", parsed.data.kind)
    .eq("user_id", ctx.userId);
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  return { ok: true, message: "Template saved." };
}
