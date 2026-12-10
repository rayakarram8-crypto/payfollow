import { AppNav } from "@/components/app-nav";
import { requireAccount } from "@/lib/auth";
import { PLANS } from "@/lib/plans";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const account = await requireAccount();
  return (
    <div className="min-h-screen bg-canvas">
      <AppNav businessName={account.profile.business_name} email={account.email} planName={PLANS[account.plan].name} />
      <main className="lg:pl-60">
        <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">{children}</div>
      </main>
    </div>
  );
}
