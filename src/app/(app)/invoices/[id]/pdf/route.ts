import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// Opens the invoice PDF via a short-lived signed URL. RLS ensures only the owner gets one.
export async function GET(request: NextRequest, ctx: RouteContext<"/invoices/[id]/pdf">) {
  const { id } = await ctx.params;
  const supabase = await createClient();
  const { data: inv } = await supabase.from("invoices").select("pdf_path").eq("id", id).maybeSingle();
  if (!inv?.pdf_path) return new NextResponse("Not found", { status: 404 });
  const { data, error } = await supabase.storage.from("invoice-pdfs").createSignedUrl(inv.pdf_path, 60);
  if (error || !data) return new NextResponse("Not found", { status: 404 });
  return NextResponse.redirect(data.signedUrl);
}
