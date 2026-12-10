"use client";

import { useActionState } from "react";
import { clearSampleData, loadSampleData } from "@/actions/settings";
import type { ActionState } from "@/lib/types";
import { SubmitButton } from "./submit-button";

export function SampleDataButton({ mode, variant = "secondary" }: { mode: "load" | "clear"; variant?: "primary" | "secondary" | "danger" }) {
  const [state, action] = useActionState<ActionState>(mode === "load" ? loadSampleData : clearSampleData, {});
  return (
    <form action={action} className="inline-flex flex-col gap-1">
      <SubmitButton variant={variant} pendingText={mode === "load" ? "Adding…" : "Removing…"}>
        {mode === "load" ? "Explore with sample data" : "Remove sample data"}
      </SubmitButton>
      {state.error ? <span className="text-xs text-red-700">{state.error}</span> : null}
    </form>
  );
}
