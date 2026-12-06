import { requireAdminPage } from "@/lib/commerce/admin";
import { AdminCommerceNav } from "@/components/commerce/admin-nav";

/**
 * Shared chrome for the commerce admin dashboard. The layout gates on
 * admin authorization, and every page underneath re-checks it — defense
 * in depth, since layouts and pages render independently.
 */
export default async function AdminCommerceLayout({ children }: { children: React.ReactNode }) {
  await requireAdminPage();
  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Admin · Commerce</h1>
        <p className="text-muted-foreground mt-1">
          Purchases, entitlements, and provider health. Every mutation requires a reason and is
          audited.
        </p>
      </div>
      <AdminCommerceNav />
      {children}
    </div>
  );
}
