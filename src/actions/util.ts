import "server-only";
import { revalidatePath } from "next/cache";

/** Drops cached pages so every screen reflects the change immediately. */
export function refreshAll() {
  revalidatePath("/", "layout");
}

export const SESSION_EXPIRED = { error: "Your session has expired. Please log in again." };
