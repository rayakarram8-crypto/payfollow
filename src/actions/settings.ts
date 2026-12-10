"use server";

import { getActionContext } from "@/lib/auth";
import { effectivePlan, planLimits } from "@/lib/plans";
import type { ActionState } from "@/lib/types";
import { fieldErrors, friendlyDbError, profileSchema } from "@/lib/validation";
import { refreshAll, SESSION_EXPIRED } from "./util";

export async function saveProfile(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const parsed = profileSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Please fix the highlighted fields.", fieldErrors: fieldErrors(parsed.error) };

  const { data: sub } = await ctx.supabase.from("subscriptions").select("plan, status").eq("user_id", ctx.userId).maybeSingle();
  const { brand_color, ...rest } = parsed.data;
  const update = planLimits(effectivePlan(sub)).customBranding && brand_color ? { ...rest, brand_color } : rest;

  const { error } = await ctx.supabase.from("profiles").update(update).eq("id", ctx.userId);
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  return { ok: true, message: "Settings saved." };
}

export async function loadSampleData(): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const { error } = await ctx.supabase.rpc("load_sample_data");
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  return { ok: true, message: "Sample data added. It's marked “Sample” and never emails anyone." };
}

export async function clearSampleData(): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const { error } = await ctx.supabase.rpc("clear_sample_data");
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  return { ok: true, message: "Sample data removed." };
}

export async function changePassword(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const password = String(formData.get("password") ?? "");
  if (password.length < 8 || password.length > 72) return { fieldErrors: { password: ["Use 8–72 characters"] } };
  const { error } = await ctx.supabase.auth.updateUser({ password });
  if (error) return { error: error.message.includes("different") ? "Choose a password you haven't used before." : "Couldn't update your password." };
  return { ok: true, message: "Password updated." };
}
