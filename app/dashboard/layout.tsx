import { requireAuth } from "@/lib/auth/require-user";
import { syncCurrentUser } from "@/lib/auth/sync-user";
import { DashboardHeader } from "@/components/layout/dashboard-header";
import { DashboardSidebar } from "@/components/layout/dashboard-sidebar";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  await requireAuth();

  // Keep the local user record in sync on every dashboard entry. A failure
  // here (e.g. database briefly unreachable) should not take down the whole
  // shell — pages degrade to placeholder data instead.
  try {
    await syncCurrentUser();
  } catch {
    console.error("[dashboard] User sync failed; continuing with degraded data.");
  }

  return (
    <div className="flex min-h-screen">
      <DashboardSidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <DashboardHeader />
        <main className="flex-1 px-4 py-8 sm:px-6 lg:px-8">{children}</main>
      </div>
    </div>
  );
}
