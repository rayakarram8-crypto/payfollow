import type { Metadata } from "next";
import { LoginForm } from "../forms";

export const metadata: Metadata = { title: "Log in" };

const NOTICES: Record<string, string> = {
  confirm_failed: "That confirmation link is invalid or has expired. Log in or request a new link.",
  signed_out: "You've been signed out.",
};

export default async function Page({ searchParams }: PageProps<"/login">) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  const notice = typeof sp.notice === "string" ? NOTICES[sp.notice] : undefined;
  return <LoginForm next={next} notice={notice} />;
}
