import { UserButton } from "@clerk/nextjs";

import { DashboardMobileNav } from "@/components/layout/dashboard-mobile-nav";
import { Logo } from "@/components/shared/logo";

export function DashboardHeader() {
  return (
    <header className="bg-background sticky top-0 z-40 flex h-16 items-center justify-between border-b px-4 sm:px-6">
      <div className="flex items-center gap-2">
        <DashboardMobileNav />
        <div className="lg:hidden">
          <Logo href="/dashboard" />
        </div>
      </div>
      <div className="flex items-center gap-4">
        <UserButton appearance={{ elements: { userButtonAvatarBox: "size-8" } }} />
      </div>
    </header>
  );
}
