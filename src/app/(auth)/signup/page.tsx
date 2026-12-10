import type { Metadata } from "next";
import { SignupForm } from "../forms";

export const metadata: Metadata = { title: "Sign up" };

export default function Page() {
  return <SignupForm />;
}
