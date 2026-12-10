import { describe, expect, it } from "vitest";
import { buildVars, escapeHtml, fillPlaceholders, renderEmail, unknownPlaceholders } from "@/lib/templates";

const vars = buildVars({
  clientName: "Sofia <script>",
  invoiceNumber: "INV-7",
  amount: 1250,
  amountPaid: 250,
  currency: "EUR",
  dueDate: "2027-01-10",
  businessName: "Studio North",
  paymentInstructions: "IBAN NL00 BANK 0123",
  today: "2027-01-15",
});

describe("templates", () => {
  it("builds variables with remaining balance and days overdue", () => {
    expect(vars.amount_due).toBe("€1,000.00");
    expect(vars.days_overdue).toBe("5");
    expect(vars.due_date).toBe("10 Jan 2027");
  });

  it("fills known placeholders (whitespace tolerant) and keeps unknown ones", () => {
    expect(fillPlaceholders("Hi {{client_name}}, {{ invoice_number }} {{nope}}", vars)).toBe("Hi Sofia <script>, INV-7 {{nope}}");
    expect(unknownPlaceholders("{{client_name}} {{nope}} {{bad_one}}")).toEqual(["nope", "bad_one"]);
  });

  it("escapes HTML so client data cannot inject markup", () => {
    const r = renderEmail({ subject: "Invoice {{invoice_number}}", body: "Hi {{client_name}}\n\n{{payment_instructions}}" }, vars);
    expect(r.html).toContain("Sofia &lt;script&gt;");
    expect(r.html).not.toContain("<script>");
    expect(r.text).toContain("Sofia <script>");
    expect(r.subject).toBe("Invoice INV-7");
  });

  it("strips newlines from subjects (header injection)", () => {
    const r = renderEmail({ subject: "A\r\nBcc: x@y.z {{invoice_number}}", body: "x" }, vars);
    expect(r.subject).not.toMatch(/[\r\n]/);
  });

  it("collapses blank lines left by empty placeholders", () => {
    const v = { ...vars, payment_instructions: "" };
    const r = renderEmail({ subject: "s", body: "Hello\n\n{{payment_instructions}}\n\nBye" }, v);
    expect(r.text).toBe("Hello\n\nBye");
  });

  it("applies branding only when asked", () => {
    expect(renderEmail({ subject: "s", body: "b" }, vars, { brandColor: "#ff0000" }).html).toContain("#ff0000");
    expect(renderEmail({ subject: "s", body: "b" }, vars, { brandColor: "red;evil" }).html).not.toContain("evil");
    expect(renderEmail({ subject: "s", body: "b" }, vars, { showPoweredBy: false }).html).not.toContain("Sent with PayFollow");
  });

  it("escapeHtml covers quotes", () => {
    expect(escapeHtml(`"'&`)).toBe("&quot;&#39;&amp;");
  });
});
