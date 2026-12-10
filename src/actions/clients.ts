"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getActionContext } from "@/lib/auth";
import type { ActionState } from "@/lib/types";
import { clientSchema, fieldErrors, friendlyDbError } from "@/lib/validation";
import { refreshAll, SESSION_EXPIRED } from "./util";

const uuid = z.uuid();

export async function saveClient(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const id = formData.get("id");
  const editing = typeof id === "string" && id.length > 0;
  if (editing && !uuid.safeParse(id).success) return { error: "Client not found." };

  const parsed = clientSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error) };

  let clientId: string;
  if (editing) {
    const { data, error } = await ctx.supabase.from("clients").update(parsed.data).eq("id", id).select("id").maybeSingle();
    if (error) return { error: friendlyDbError(error) };
    if (!data) return { error: "Client not found." };
    clientId = data.id;
  } else {
    const { data, error } = await ctx.supabase.from("clients").insert({ ...parsed.data, user_id: ctx.userId }).select("id").single();
    if (error) return { error: friendlyDbError(error) };
    clientId = data.id;
  }
  refreshAll();
  redirect(`/clients/${clientId}`);
}

export async function deleteClient(_: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await getActionContext();
  if (!ctx) return SESSION_EXPIRED;
  const id = String(formData.get("id"));
  if (!uuid.safeParse(id).success) return { error: "Client not found." };
  const { error } = await ctx.supabase.from("clients").delete().eq("id", id);
  if (error) return { error: friendlyDbError(error) };
  refreshAll();
  redirect("/clients");
}
