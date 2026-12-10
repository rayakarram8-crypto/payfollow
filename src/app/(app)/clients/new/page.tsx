import type { Metadata } from "next";
import { PageHeader } from "@/components/ui";
import { requireAccount } from "@/lib/auth";
import { ClientForm } from "../client-form";

export const metadata: Metadata = { title: "Add client" };

export default async function NewClientPage() {
  await requireAccount();
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Add client" />
      <ClientForm />
    </div>
  );
}
