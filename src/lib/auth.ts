import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { effectivePlan, planLimits } from "./plans";
import { createClient } from "./supabase/server";
import type { PlanId, Profile, Subscription } from "./types";

export interface Account {
  userId: string;
  email: string;
  profile: Profile;
  subscription: Subscription | null;
  plan: PlanId;
  limits: ReturnType<typeof planLimits>;
}

/** Loads the signed-in user's account once per request; redirects to /login when signed out. */
export const requireAccount = cache(async (): Promise<Account> => {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  const user = auth.user;
  if (!user) redirect("/login");

  const [{ data: profile }, { data: subscription }] = await Promise.all([
    supabase.from("profiles").select("*").eq("id", user.id).single<Profile>(),
    supabase.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle<Subscription>(),
  ]);
  if (!profile) {
    // Profile is created by a database trigger at signup; if it is missing the account is broken.
    throw new Error("Your account profile could not be loaded. Please contact support.");
  }
  const plan = effectivePlan(subscription);
  return { userId: user.id, email: user.email ?? profile.email, profile, subscription, plan, limits: planLimits(plan) };
});

/** For server actions: returns the client and user id, or null when the session expired. */
export async function getActionContext() {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return null;
  return { supabase, userId: data.user.id };
}
