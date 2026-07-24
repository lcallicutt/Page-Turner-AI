import { Logo } from "@/components/shared/logo";
import { DashboardNav } from "@/components/layout/dashboard-nav";
import { SignOutButton } from "@clerk/nextjs";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";

export function DashboardSidebar() {
  return (
    <aside className="bg-sidebar hidden w-64 shrink-0 flex-col border-r lg:flex">
      <div className="flex h-16 items-center border-b px-6">
        <Logo href="/dashboard" />
      </div>
      <div className="flex flex-1 flex-col justify-between p-4">
        <DashboardNav />
        <SignOutButton redirectUrl="/">
          <Button variant="ghost" className="text-muted-foreground w-full justify-start gap-3">
            <LogOut className="size-4" aria-hidden="true" />
            Sign Out
          </Button>
        </SignOutButton>
      </div>
    </aside>
  );
}
